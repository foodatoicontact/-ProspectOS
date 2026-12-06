-- 068 — Exclusion au registre avec motif, et SIREN écrit dès la création (owner decisions, 6 Dec. 2026).
-- 063 marked only the companies OPPOSED to prospecting. The register also excludes sole traders and companies that
-- ceased trading, and a record created from the register's own address (annuaire-entreprises) did not keep the SIREN it
-- carries. From now on:
--
-- 1. public.prospects.registry_exclusion ('OPPOSED' | 'SOLE_TRADER' | 'CEASED' | 'UNKNOWN_STATUS') and
--    registry_excluded_at — set together or not at all. Contact tools are off for EVERY reason (outreach refused,
--    monitoring paused, morning recap and demo link leave the record out). The 36 records 063 marked are carried over as
--    'OPPOSED' with their own date, nothing lost. registry_opposition_at stays as a compatibility column, always equal to
--    registry_excluded_at (whatever the reason), so the code already deployed keeps cutting the contact tools; it is
--    dropped once no code reads it.
-- 2. The columns are written only by the register (public.sync_registry_opposition, the creation trigger below, the demo
--    copy): a member can neither set nor clear them (trigger, as 063).
-- 3. At creation (trigger prospects_zz_registry_identity, after every other before-insert trigger):
--    - a record whose website is the register's address https://annuaire-entreprises.data.gouv.fr/entreprise/<SIREN>
--      gets that SIREN; if the project already has a record with it, the creation is REFUSED (errcode 23505, message
--      siren_taken, detail = the existing record's id): never a second record, never a record without its SIREN;
--    - rule 063 at the same moment, from public.company_cache (written by the server only): opposed → the record is
--      created excluded ('OPPOSED'), contact off; sole trader or ceased → the creation is REFUSED (errcode P0001,
--      message registry_excluded, detail = the reason). In the register's own flows (sync, demo copy: setting
--      prospectos.registry_sync) the record is marked excluded with its reason instead of refused.
-- 4. public.sync_registry_opposition (same name and signature, called by the deployed code): opposed, sole trader or
--    ceased → excluded with that reason; prospectable → cleared, only for the record whose SIREN it is (as 063).
-- 5. Demo link: read_demo_share leaves every excluded record out and answers excluded_opposed (a count, never a name);
--    claim_demo_share copies the SIREN and the exclusion of each record (an excluded record stays excluded in the copy).
-- Nothing else is touched: no policy, entitlement, billing, quota, evidence or partner object changes; no data deleted.
--
-- Rollback: drop trigger prospects_zz_registry_identity on public.prospects; drop function
--   prospectos_private.registry_identity_at_creation(); restore lock_registry_opposition, pause_opposed_monitor,
--   refuse_opposed_outreach, sync_registry_opposition, morning_digest_signals, read_demo_share and claim_demo_share from
--   063; alter table public.prospects drop constraint prospects_registry_exclusion_check, drop column registry_exclusion,
--   drop column registry_excluded_at.
begin;

-- 1. The marker and its reason.
alter table public.prospects add column if not exists registry_excluded_at timestamptz;
alter table public.prospects add column if not exists registry_exclusion text;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='prospects_registry_exclusion_check') then
  alter table public.prospects add constraint prospects_registry_exclusion_check check(
   (registry_exclusion is null)=(registry_excluded_at is null)
   and (registry_exclusion is null or registry_exclusion in ('OPPOSED','SOLE_TRADER','CEASED','UNKNOWN_STATUS')));
 end if;
end $$;

-- Carry over the records 063 marked (as the table owner: the audit trigger needs a member, so the user triggers are off
-- for this statement only, as 050 and 063).
alter table public.prospects disable trigger user;
update public.prospects set registry_excluded_at=registry_opposition_at,registry_exclusion='OPPOSED'
 where registry_opposition_at is not null and registry_excluded_at is null;
alter table public.prospects enable trigger user;

-- 2. Written by the register only; the compatibility column always follows the marker.
create or replace function prospectos_private.lock_registry_opposition() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if coalesce(current_setting('prospectos.registry_sync',true),'')='on' then
  new.registry_opposition_at:=new.registry_excluded_at; return new;
 end if;
 if TG_OP='INSERT' then
  new.registry_opposition_at:=null;new.registry_excluded_at:=null;new.registry_exclusion:=null; return new;
 end if;
 if new.registry_opposition_at is distinct from old.registry_opposition_at or new.registry_excluded_at is distinct from old.registry_excluded_at
  or new.registry_exclusion is distinct from old.registry_exclusion then
  raise exception 'registry_opposition_locked' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.lock_registry_opposition() from public,anon,authenticated;

-- 3. At creation: the SIREN of the register's address, then rule 063.
create or replace function prospectos_private.registry_identity_at_creation() returns trigger language plpgsql security definer set search_path='' as $$
declare s text; other uuid; c public.company_cache; reason text; in_sync boolean:=coalesce(current_setting('prospectos.registry_sync',true),'')='on';
begin
 if new.siren is null and new.website ~ '^https://annuaire-entreprises\.data\.gouv\.fr/entreprise/[0-9]{9}/?$' then
  s:=substring(new.website from '([0-9]{9})/?$');
  select p.id into other from public.prospects p where p.project_id=new.project_id and p.siren=s and p.id<>new.id order by p.created_at,p.id limit 1;
  if other is not null then
   raise exception 'siren_taken' using errcode='23505',detail=other::text,hint='Cette entreprise a déjà sa fiche dans ce projet.';
  end if;
  new.siren:=s;
 end if;
 if new.siren is not null and new.registry_excluded_at is null then
  select * into c from public.company_cache where siren=new.siren;
  if found then
   reason:=case when c.opposition then 'OPPOSED' when c.individual then 'SOLE_TRADER' when not c.active then 'CEASED' end;
   if reason in ('SOLE_TRADER','CEASED') and not in_sync then
    raise exception 'registry_excluded' using errcode='P0001',detail=reason,
     hint=case reason when 'SOLE_TRADER' then 'Entreprise individuelle : jamais un prospect.' else 'Entreprise cessée au registre.' end;
   end if;
   if reason is not null then
    new.registry_exclusion:=reason;new.registry_excluded_at:=now();new.registry_opposition_at:=new.registry_excluded_at;
   end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function prospectos_private.registry_identity_at_creation() from public,anon,authenticated;
drop trigger if exists prospects_zz_registry_identity on public.prospects;
create trigger prospects_zz_registry_identity before insert on public.prospects for each row execute function prospectos_private.registry_identity_at_creation();

-- Contact tools off for every reason.
create or replace function prospectos_private.pause_opposed_monitor() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.prospects p where p.id=new.prospect_id and p.registry_excluded_at is not null) then
  new.paused_reason:='registry_opposition';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.pause_opposed_monitor() from public,anon,authenticated;

create or replace function prospectos_private.refuse_opposed_outreach() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (TG_OP='INSERT' or (new.status is distinct from old.status and new.status in ('APPROVED','USED')))
  and exists(select 1 from public.prospects p where p.id=new.prospect_id and p.registry_excluded_at is not null) then
  raise exception 'registry_opposition' using errcode='P0001';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.refuse_opposed_outreach() from public,anon,authenticated;

-- 4. The register's verdict, with its reason.
create or replace function public.sync_registry_opposition(p_prospect_id uuid,p_siren text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pr public.prospects; c public.company_cache; reason text; after_row public.prospects;
begin
 if auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 if p_prospect_id is null or p_siren is null or p_siren !~ '^[0-9]{9}$' then raise exception 'Invalid request' using errcode='22023'; end if;
 select * into pr from public.prospects where id=p_prospect_id;
 if not found or not prospectos_private.is_member(pr.organization_id) then raise exception 'Prospect not found' using errcode='42501'; end if;
 if not coalesce((select prospectos_private.write_access_open()),true) then raise exception 'Access ended' using errcode='42501'; end if;
 select * into c from public.company_cache where siren=p_siren and fetched_at>now()-interval '1 day';
 if not found then
  return jsonb_build_object('verdict','UNKNOWN','opposed',pr.registry_exclusion='OPPOSED','excluded',pr.registry_excluded_at is not null,'reason',pr.registry_exclusion);
 end if;
 reason:=case when c.opposition then 'OPPOSED' when c.individual then 'SOLE_TRADER' when not c.active then 'CEASED' end;
 perform set_config('prospectos.registry_sync','on',true);
 if reason is not null then
  update public.prospects set registry_exclusion=reason,registry_excluded_at=coalesce(registry_excluded_at,now()) where id=pr.id;
  update public.monitored_prospects set paused_reason='registry_opposition' where prospect_id=pr.id and paused_reason is distinct from 'registry_opposition';
 elsif pr.siren=p_siren and pr.registry_excluded_at is not null then
  update public.prospects set registry_exclusion=null,registry_excluded_at=null where id=pr.id;
  update public.monitored_prospects set paused_reason=null,next_run_at=least(next_run_at,now()) where prospect_id=pr.id and paused_reason='registry_opposition';
 end if;
 perform set_config('prospectos.registry_sync','',true);
 select * into after_row from public.prospects where id=pr.id;
 return jsonb_build_object('verdict',case when c.opposition then 'OPPOSED' when reason is not null then 'EXCLUDED' else 'PROSPECTABLE' end,
  'opposed',after_row.registry_exclusion='OPPOSED','excluded',after_row.registry_excluded_at is not null,'reason',after_row.registry_exclusion);
end $$;
revoke all on function public.sync_registry_opposition(uuid,text) from public,anon;
grant execute on function public.sync_registry_opposition(uuid,text) to authenticated;

-- Morning recap (063, the marker instead of the opposition flag).
create or replace function public.morning_digest_signals(p_user uuid,p_since timestamptz,p_limit int)
returns table(signal_id uuid,project_name text,prospect_name text,signal_type text,title text,excerpt text,source_url text,published_at timestamptz,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select s.id,pr.name,p.name,s.signal_type,s.title,s.excerpt,s.source_url,s.published_at,s.created_at
 from public.signals s
 join public.prospects p on p.id=s.prospect_id
 join public.projects pr on pr.id=s.project_id
 where p_user is not null and p_since is not null
  and s.organization_id in (select m.organization_id from public.memberships m where m.user_id=p_user)
  and exists(select 1 from public.morning_digest_subscriptions d where d.user_id=p_user and d.enabled)
  and s.status='PENDING_REVIEW' and s.created_at>p_since
  and p.registry_excluded_at is null
 order by s.created_at desc
 limit least(greatest(coalesce(p_limit,20),1),30)
$$;
revoke all on function public.morning_digest_signals(uuid,timestamptz,int) from public,anon,authenticated;
grant execute on function public.morning_digest_signals(uuid,timestamptz,int) to service_role;

-- 5. Demo link: every excluded record left out; the opposed ones counted, never named.
create or replace function public.read_demo_share(p_token_hash text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'project',jsonb_build_object('name',p.name),
  'target',s.target,
  'expires_at',s.expires_at,
  'excluded_opposed',(select count(*) from public.prospects q where q.project_id=s.project_id and q.organization_id=s.organization_id and q.registry_exclusion='OPPOSED'),
  'prospects',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'city',x.city,
     'signals',coalesce((select jsonb_agg(jsonb_build_object('signal_type',g.signal_type,'title',g.title,'excerpt',g.excerpt,'source_url',g.source_url,
        'source_type',g.source_type,'event_date',g.event_date,'published_at',g.published_at,'demo',coalesce(g.raw_metadata->'demo','{}'::jsonb))
        order by coalesce(g.event_date,g.published_at::date,g.observed_at::date) desc,g.id)
       from public.signals g where g.prospect_id=x.id and g.project_id=s.project_id and g.organization_id=s.organization_id and g.status<>'REJECTED'),'[]'::jsonb))
     order by x.created_at,x.id)
    from (select * from public.prospects q where q.project_id=s.project_id and q.organization_id=s.organization_id and q.registry_excluded_at is null order by q.created_at,q.id limit 500) x),'[]'::jsonb))
 from public.demo_shares s join public.projects p on p.id=s.project_id and p.organization_id=s.organization_id
 where p_token_hash is not null and s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now()
$$;
revoke all on function public.read_demo_share(text) from public,anon,authenticated;
grant execute on function public.read_demo_share(text) to service_role;

create or replace function public.claim_demo_share(p_token_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); s public.demo_shares; src public.projects; tenant uuid; target_project uuid; known public.demo_share_claims; copied int:=0;
 p record; new_prospect uuid;
begin
 if actor is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 select * into s from public.demo_shares where p_token_hash is not null and token_hash=p_token_hash and revoked_at is null and expires_at>now();
 if not found then raise exception 'demo_share_invalid' using errcode='P0001'; end if;
 if exists(select 1 from public.memberships m where m.organization_id=s.organization_id and m.user_id=actor) then
  raise exception 'demo_share_own' using errcode='P0001';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('demo-claim:'||s.id::text||':'||actor::text,0));
 select * into known from public.demo_share_claims where share_id=s.id and user_id=actor;
 if found then return jsonb_build_object('project_id',known.project_id,'copied',false,'prospects',0); end if;
 select m.organization_id into tenant from public.memberships m where m.user_id=actor and m.role='owner' order by m.created_at,m.organization_id limit 1;
 if tenant is null then tenant:=prospectos_private.bootstrap_organization('Mon espace'); end if;
 select * into src from public.projects where id=s.project_id and organization_id=s.organization_id;
 insert into public.projects(organization_id,name,offer) values(tenant,src.name,src.offer) returning id into target_project;
 insert into public.icps(organization_id,project_id,name,criteria)
  select tenant,target_project,i.name,i.criteria from public.icps i where i.project_id=s.project_id and i.organization_id=s.organization_id;
 -- The register's flow: the SIREN and the exclusion are copied as they are (an excluded record stays excluded).
 perform set_config('prospectos.registry_sync','on',true);
 for p in select * from public.prospects q where q.project_id=s.project_id and q.organization_id=s.organization_id order by q.created_at,q.id limit 500 loop
  insert into public.prospects(organization_id,project_id,name,website,city,status,siren,registry_exclusion,registry_excluded_at)
   values(tenant,target_project,p.name,p.website,p.city,'À analyser',p.siren,p.registry_exclusion,p.registry_excluded_at) returning id into new_prospect;
  insert into public.signals(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,event_date,published_at,observed_at,
    confidence,matched_terms,content_hash,event_key,raw_metadata,purge_after)
   select tenant,target_project,new_prospect,g.provider,g.signal_type,g.title,g.excerpt,g.source_url,g.source_type,g.event_date,g.published_at,g.observed_at,
    g.confidence,g.matched_terms,g.content_hash,g.event_key,g.raw_metadata,now()+interval '60 days'
   from public.signals g where g.prospect_id=p.id and g.organization_id=s.organization_id and g.status<>'REJECTED';
  copied:=copied+1;
 end loop;
 perform set_config('prospectos.registry_sync','',true);
 insert into public.demo_share_claims(share_id,user_id,project_id) values(s.id,actor,target_project);
 return jsonb_build_object('project_id',target_project,'copied',true,'prospects',copied);
end $$;
revoke all on function public.claim_demo_share(text) from public,anon;
grant execute on function public.claim_demo_share(text) to authenticated;

commit;
