-- 063 — Opposition à la prospection : jamais un prospect (owner rule, 5 Dec. 2026).
-- A company the register marks as OPPOSED to commercial prospecting (opposition_diffusion_commerciale, or partial diffusion
-- 'P': public.company_cache.opposition, 045) is never proposed as a prospect — lists, records, monitoring, public pages. It may
-- only enter the aggregate figures of the public pages. The server applies the same rule (src/domain/prospecting-consent.ts).
--
-- 1. public.prospects.registry_opposition_at: set when the public registers identify a prospect someone added by hand and
--    the register says it refused prospecting. The record stays visible to its team, marked « opposition au registre »;
--    the contact tools are off. Only public.sync_registry_opposition writes it: a direct update is refused (trigger), so a
--    member can neither set nor clear it by hand.
-- 2. public.sync_registry_opposition(prospect, siren): called by the member who ran the registers (audit and RLS rules
--    of that member: membership and open access checked here). It never trusts the caller with the verdict: it reads
--    public.company_cache, which only the server writes (upsert_company_cache, service_role), right after reading the
--    register. Opposed → flag set, monitoring paused (paused_reason 'registry_opposition'). Not opposed → flag cleared,
--    only for the prospect whose SIREN it is, and monitoring resumed. No cache row → nothing changes.
-- 3. Monitoring: paused_reason gains 'registry_opposition'; a monitor of a flagged prospect is always paused (trigger);
--    claim_signal_monitors (062) resumes 'inactive' and 'expired' only, so it never resumes these.
-- 4. Morning recap: morning_digest_signals (040, otherwise unchanged) skips the signals of a flagged prospect.
-- 5. Outreach: no draft is created, approved or used for a flagged prospect (trigger, errcode P0001 'registry_opposition').
-- 6. Demo link: read_demo_share and claim_demo_share (042, otherwise unchanged) leave flagged prospects out.
-- 7. « Entreprises ayant cédé un fonds »: sale_sellers (058) also requires an ACTIVE company (the owner's definition of a
--    prospectable company); sale_sellers_opposed(...) counts the zone's sellers left out because they refused prospecting.
-- 8. public.prospecting_consent(sirens): the cache verdict per SIREN (PROSPECTABLE / OPPOSED / EXCLUDED; unknown SIRENs are
--    absent) for the BODACC buyers' search — service_role only, nothing but a verdict.
-- 9. admin_lead_pool (055, otherwise unchanged) also answers opposed_hidden: how many companies of the profile's zone were
--    left out because they refused prospecting — a count, never a name.
-- 10. Backfill: prospects whose SIREN the cache knows as opposed are flagged and their monitors paused (as the table owner:
--    the audit trigger of prospects needs a member, so the user triggers are switched off for that statement only, as 050).
-- Nothing else is touched: no data is deleted, no policy, entitlement, billing, quota, evidence or partner object changes.
--
-- Rollback: drop trigger prospects_registry_opposition_lock on public.prospects; drop trigger monitored_prospects_registry_opposition
--   on public.monitored_prospects; drop trigger outreach_registry_opposition on public.outreach; drop function
--   prospectos_private.lock_registry_opposition(), prospectos_private.pause_opposed_monitor(), prospectos_private.refuse_opposed_outreach(),
--   public.sync_registry_opposition(uuid,text), public.sale_sellers_opposed(text[],date,text[]), public.prospecting_consent(text[]);
--   update public.monitored_prospects set paused_reason=null where paused_reason='registry_opposition'; restore the paused_reason
--   check of 062; restore morning_digest_signals (040), read_demo_share and claim_demo_share (042), sale_sellers (058) and
--   admin_lead_pool (055) from their migrations; alter table public.prospects drop column registry_opposition_at.
begin;

alter table public.prospects add column if not exists registry_opposition_at timestamptz;

-- 1. Only sync_registry_opposition changes the flag (it sets prospectos.registry_sync for its own statements).
create or replace function prospectos_private.lock_registry_opposition() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if coalesce(current_setting('prospectos.registry_sync',true),'')='on' then return new; end if;
 if TG_OP='INSERT' then new.registry_opposition_at:=null; return new; end if;
 if new.registry_opposition_at is distinct from old.registry_opposition_at then
  raise exception 'registry_opposition_locked' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.lock_registry_opposition() from public,anon,authenticated;
drop trigger if exists prospects_registry_opposition_lock on public.prospects;
create trigger prospects_registry_opposition_lock before insert or update on public.prospects for each row execute function prospectos_private.lock_registry_opposition();

-- 3. Monitoring.
alter table public.monitored_prospects drop constraint if exists monitored_prospects_paused_reason_check;
alter table public.monitored_prospects add constraint monitored_prospects_paused_reason_check
 check(paused_reason is null or paused_reason in ('inactive','member_left','expired','registry_opposition'));
create or replace function prospectos_private.pause_opposed_monitor() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.prospects p where p.id=new.prospect_id and p.registry_opposition_at is not null) then
  new.paused_reason:='registry_opposition';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.pause_opposed_monitor() from public,anon,authenticated;
drop trigger if exists monitored_prospects_registry_opposition on public.monitored_prospects;
create trigger monitored_prospects_registry_opposition before insert or update on public.monitored_prospects for each row execute function prospectos_private.pause_opposed_monitor();

-- 2. The flag, from the cache verdict only.
create or replace function public.sync_registry_opposition(p_prospect_id uuid,p_siren text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pr public.prospects; c public.company_cache;
begin
 if auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 if p_prospect_id is null or p_siren is null or p_siren !~ '^[0-9]{9}$' then raise exception 'Invalid request' using errcode='22023'; end if;
 select * into pr from public.prospects where id=p_prospect_id;
 if not found or not prospectos_private.is_member(pr.organization_id) then raise exception 'Prospect not found' using errcode='42501'; end if;
 if not coalesce((select prospectos_private.write_access_open()),true) then raise exception 'Access ended' using errcode='42501'; end if;
 select * into c from public.company_cache where siren=p_siren and fetched_at>now()-interval '1 day';
 if not found then return jsonb_build_object('verdict','UNKNOWN','opposed',pr.registry_opposition_at is not null); end if;
 perform set_config('prospectos.registry_sync','on',true);
 if c.opposition then
  update public.prospects set registry_opposition_at=coalesce(registry_opposition_at,now()) where id=pr.id;
  update public.monitored_prospects set paused_reason='registry_opposition' where prospect_id=pr.id and paused_reason is distinct from 'registry_opposition';
 elsif pr.siren=p_siren and pr.registry_opposition_at is not null then
  update public.prospects set registry_opposition_at=null where id=pr.id;
  update public.monitored_prospects set paused_reason=null,next_run_at=least(next_run_at,now()) where prospect_id=pr.id and paused_reason='registry_opposition';
 end if;
 perform set_config('prospectos.registry_sync','',true);
 return jsonb_build_object('verdict',case when c.opposition then 'OPPOSED' when c.individual or not c.active then 'EXCLUDED' else 'PROSPECTABLE' end,
  'opposed',(select registry_opposition_at is not null from public.prospects where id=pr.id));
end $$;
revoke all on function public.sync_registry_opposition(uuid,text) from public,anon;
grant execute on function public.sync_registry_opposition(uuid,text) to authenticated;

-- 5. Outreach.
create or replace function prospectos_private.refuse_opposed_outreach() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (TG_OP='INSERT' or (new.status is distinct from old.status and new.status in ('APPROVED','USED')))
  and exists(select 1 from public.prospects p where p.id=new.prospect_id and p.registry_opposition_at is not null) then
  raise exception 'registry_opposition' using errcode='P0001';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.refuse_opposed_outreach() from public,anon,authenticated;
drop trigger if exists outreach_registry_opposition on public.outreach;
create trigger outreach_registry_opposition before insert or update on public.outreach for each row execute function prospectos_private.refuse_opposed_outreach();

-- 4. Morning recap (040, plus the flag).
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
  and p.registry_opposition_at is null
 order by s.created_at desc
 limit least(greatest(coalesce(p_limit,20),1),30)
$$;
revoke all on function public.morning_digest_signals(uuid,timestamptz,int) from public,anon,authenticated;
grant execute on function public.morning_digest_signals(uuid,timestamptz,int) to service_role;

-- 6. Demo link (042, plus the flag).
create or replace function public.read_demo_share(p_token_hash text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'project',jsonb_build_object('name',p.name),
  'target',s.target,
  'expires_at',s.expires_at,
  'prospects',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'city',x.city,
     'signals',coalesce((select jsonb_agg(jsonb_build_object('signal_type',g.signal_type,'title',g.title,'excerpt',g.excerpt,'source_url',g.source_url,
        'source_type',g.source_type,'event_date',g.event_date,'published_at',g.published_at,'demo',coalesce(g.raw_metadata->'demo','{}'::jsonb))
        order by coalesce(g.event_date,g.published_at::date,g.observed_at::date) desc,g.id)
       from public.signals g where g.prospect_id=x.id and g.project_id=s.project_id and g.organization_id=s.organization_id and g.status<>'REJECTED'),'[]'::jsonb))
     order by x.created_at,x.id)
    from (select * from public.prospects q where q.project_id=s.project_id and q.organization_id=s.organization_id and q.registry_opposition_at is null order by q.created_at,q.id limit 500) x),'[]'::jsonb))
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
 for p in select * from public.prospects q where q.project_id=s.project_id and q.organization_id=s.organization_id and q.registry_opposition_at is null order by q.created_at,q.id limit 500 loop
  insert into public.prospects(organization_id,project_id,name,website,city,status) values(tenant,target_project,p.name,p.website,p.city,'À analyser') returning id into new_prospect;
  insert into public.signals(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,event_date,published_at,observed_at,
    confidence,matched_terms,content_hash,event_key,raw_metadata,purge_after)
   select tenant,target_project,new_prospect,g.provider,g.signal_type,g.title,g.excerpt,g.source_url,g.source_type,g.event_date,g.published_at,g.observed_at,
    g.confidence,g.matched_terms,g.content_hash,g.event_key,g.raw_metadata,now()+interval '60 days'
   from public.signals g where g.prospect_id=p.id and g.organization_id=s.organization_id and g.status<>'REJECTED';
  copied:=copied+1;
 end loop;
 insert into public.demo_share_claims(share_id,user_id,project_id) values(s.id,actor,target_project);
 return jsonb_build_object('project_id',target_project,'copied',true,'prospects',copied);
end $$;
revoke all on function public.claim_demo_share(text) from public,anon;
grant execute on function public.claim_demo_share(text) to authenticated;

-- 7. Sellers (058, plus active) and the count of the opposed ones.
create or replace function public.sale_sellers(p_departments text[],p_since date,p_naf_prefixes text[],p_limit int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare lim int:=greatest(1,least(coalesce(p_limit,100),500)); r jsonb;
begin
 if p_departments is null or cardinality(p_departments) not between 1 and 130 or exists(select 1 from unnest(p_departments) d where d !~ '^([0-9]{2,3}|2[AB])$')
  or p_since is null or p_since<current_date-400 or p_since>current_date
  or exists(select 1 from unnest(coalesce(p_naf_prefixes,'{}'::text[])) n where n !~ '^[0-9]{2}(\.[0-9]{1,2}[A-Z]?)?$') or cardinality(coalesce(p_naf_prefixes,'{}'::text[]))>20
 then raise exception 'Invalid seller search' using errcode='22023'; end if;
 with sales as (
  select distinct on (e.seller_siren) e.seller_siren,e.source_id,e.published_on,e.source_url,e.activity,e.department sale_department,e.commune sale_commune
  from public.public_events e
  where e.kind='VENTE_FONDS' and e.status='ACTIVE' and e.seller_kind='PM' and e.published_on>=p_since and e.department=any(p_departments)
  order by e.seller_siren,e.published_on desc,e.id desc
 )
 select coalesce(jsonb_agg(x order by (x->'sale'->>'published') desc,x->>'siren'),'[]'::jsonb) into r from (
  select jsonb_build_object('siren',s.seller_siren,'name',c.name,'naf',c.naf,'department',c.department,'commune',c.commune,'active',c.active,
   'sale',jsonb_build_object('notice_id',s.source_id,'published',s.published_on,'url',s.source_url,'activity',s.activity,'department',s.sale_department,'commune',s.sale_commune)) x
  from sales s join public.company_cache c on c.siren=s.seller_siren
  where not c.individual and not c.opposition and c.active and c.name is not null
    and (cardinality(coalesce(p_naf_prefixes,'{}'::text[]))=0 or exists(select 1 from unnest(p_naf_prefixes) n where c.naf like n||'%'))
  order by s.published_on desc,s.seller_siren limit lim) t;
 return r;
end $$;
revoke all on function public.sale_sellers(text[],date,text[],int) from public,anon,authenticated;
grant execute on function public.sale_sellers(text[],date,text[],int) to service_role;

create or replace function public.sale_sellers_opposed(p_departments text[],p_since date,p_naf_prefixes text[]) returns int
language plpgsql stable security definer set search_path='' as $$
declare total int;
begin
 if p_departments is null or cardinality(p_departments) not between 1 and 130 or exists(select 1 from unnest(p_departments) d where d !~ '^([0-9]{2,3}|2[AB])$')
  or p_since is null or p_since<current_date-400 or p_since>current_date
  or exists(select 1 from unnest(coalesce(p_naf_prefixes,'{}'::text[])) n where n !~ '^[0-9]{2}(\.[0-9]{1,2}[A-Z]?)?$') or cardinality(coalesce(p_naf_prefixes,'{}'::text[]))>20
 then raise exception 'Invalid seller search' using errcode='22023'; end if;
 select count(distinct e.seller_siren) into total from public.public_events e join public.company_cache c on c.siren=e.seller_siren
 where e.kind='VENTE_FONDS' and e.status='ACTIVE' and e.seller_kind='PM' and e.published_on>=p_since and e.department=any(p_departments)
  and c.opposition and not c.individual
  and (cardinality(coalesce(p_naf_prefixes,'{}'::text[]))=0 or exists(select 1 from unnest(p_naf_prefixes) x where c.naf like x||'%'));
 return total;
end $$;
revoke all on function public.sale_sellers_opposed(text[],date,text[]) from public,anon,authenticated;
grant execute on function public.sale_sellers_opposed(text[],date,text[]) to service_role;

-- 8. The cache verdict per SIREN.
create or replace function public.prospecting_consent(p_sirens text[]) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(c.siren,case when c.opposition then 'OPPOSED' when c.individual or not c.active then 'EXCLUDED' else 'PROSPECTABLE' end),'{}'::jsonb)
 from public.company_cache c
 where p_sirens is not null and cardinality(p_sirens)<=500 and c.siren=any(p_sirens) and c.expires_at>now()
$$;
revoke all on function public.prospecting_consent(text[]) from public,anon,authenticated;
grant execute on function public.prospecting_consent(text[]) to service_role;

-- 9. Lead pool (055, plus opposed_hidden).
create or replace function public.admin_lead_pool(p_contract_id uuid,p_days int,p_limit int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.lead_profiles;rows jsonb;waiting int;opposed int;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 select * into p from public.lead_profiles where contract_id=p_contract_id;
 if not found then raise exception 'lead_profile_missing' using errcode='P0001'; end if;
 if p_days is null or p_days<1 or p_days>400 or p_limit is null or p_limit<1 or p_limit>500 then raise exception 'Invalid pool request' using errcode='22023'; end if;
 with ev as (
  select e.* from public.public_events e
  where e.published_on>=current_date-p_days and e.kind=any(p.kinds) and e.status='ACTIVE'
 ), cand as (
  select ev.siren,min(prospectos_private.lead_kind_rank(ev.kind)) best_rank,max(ev.published_on) last_on,count(*) events,
   (array_agg(ev.kind order by prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc))[1] kind,
   (array_agg(ev.source_url order by prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc))[1] source_url,
   (array_agg(ev.published_on order by prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc))[1] event_on,
   (array_agg(coalesce(ev.department,c.department) order by prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc))[1] department,
   (array_agg(coalesce(ev.commune,c.commune) order by prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc))[1] commune,
   (array_agg(ev.activity order by prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc))[1] activity
  from ev join public.company_cache c on c.siren=ev.siren
  where c.active and not c.individual and not c.opposition and coalesce(ev.department,c.department)=any(p.departments)
    and (cardinality(p.naf_prefixes)=0 or exists(select 1 from unnest(p.naf_prefixes) n where c.naf like n||'%'))
    and not exists(select 1 from public.dedicated_items i where i.contract_id=p.contract_id and i.siren=ev.siren)
    and not exists(select 1 from public.lead_assignments a where a.siren=ev.siren and a.trade_key=p.trade_key and a.released_at is null and a.contract_id<>p.contract_id)
  group by ev.siren
 )
 select coalesce(jsonb_agg(jsonb_build_object('siren',x.siren,'name',c.name,'naf',c.naf,'employee_band',c.employee_band,'department',x.department,'commune',x.commune,
   'kind',x.kind,'event_on',x.event_on,'source_url',x.source_url,'activity',x.activity,'events',x.events,
   'reserved',exists(select 1 from public.lead_assignments a where a.siren=x.siren and a.trade_key=p.trade_key and a.released_at is null and a.contract_id=p.contract_id),
   'other_trades',(select count(distinct a.trade_key) from public.lead_assignments a where a.siren=x.siren and a.released_at is null and a.trade_key<>p.trade_key),
   'lists',(select count(distinct i.list_id) from public.prospect_list_items i where i.siren=x.siren))
   order by x.best_rank,x.last_on desc,c.employee_band desc nulls last,x.siren),'[]')
 into rows from (select * from cand order by best_rank,last_on desc,siren limit p_limit) x join public.company_cache c on c.siren=x.siren;
 select count(distinct e.siren) into waiting from public.public_events e left join public.company_cache c on c.siren=e.siren
 where e.published_on>=current_date-p_days and e.kind=any(p.kinds) and e.status='ACTIVE' and e.department=any(p.departments) and c.siren is null;
 -- 063: how many companies of the profile's zone were left out because they refused prospecting (a count, never a name).
 select count(distinct e.siren) into opposed from public.public_events e join public.company_cache c on c.siren=e.siren
 where e.published_on>=current_date-p_days and e.kind=any(p.kinds) and e.status='ACTIVE' and c.opposition
  and coalesce(e.department,c.department)=any(p.departments);
 return jsonb_build_object('profile',to_jsonb(p)-'updated_by','leads',rows,'waiting_enrichment',waiting,'opposed_hidden',opposed);
end $$;
revoke all on function public.admin_lead_pool(uuid,int,int) from public,anon;
grant execute on function public.admin_lead_pool(uuid,int,int) to authenticated;

-- 10. Backfill.
alter table public.prospects disable trigger user;
update public.prospects p set registry_opposition_at=now()
 from public.company_cache c where c.siren=p.siren and c.opposition and p.registry_opposition_at is null;
alter table public.prospects enable trigger user;
update public.monitored_prospects mp set paused_reason='registry_opposition'
 where exists(select 1 from public.prospects p where p.id=mp.prospect_id and p.registry_opposition_at is not null);

commit;
