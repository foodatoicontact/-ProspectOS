-- 087 — Lien de démo « Aujourd'hui » (owner decisions of 13 Dec. 2026, src/demo-share/today.ts, app/d/[token]).
-- The administrator hands a prospect a read-only link to ONE project's « Aujourd'hui »: the companies to contact, to
-- confirm and kept on watch, as the engine stored them, plus the open public tenders of the zone when the server says the
-- BOAMP block is on. No account, no write, no export. The existing list links (042) keep working exactly as before.
--
-- 1. public.demo_shares gains a kind: 'list' (every existing link, the default) or 'today'. A 'today' link lasts 7 days at
--    most — a CHECK on the table, whatever creates it.
-- 2. public.demo_share_opens — the opening history: the link and the date and time of each human opening, nothing else. No
--    column exists for an address, a browser or any identifier. No browser role reads it; append-only (no UPDATE).
--    record_demo_share_view (042) is re-created identical, plus one row here per counted opening. Preview robots and
--    prefetches are never passed to it (src/demo-share/bots.ts).
-- 3. A 'today' link is never a 'list' link: read_demo_share (068) is re-created identical plus « kind='list' », and a claim
--    (« Créer mon compte et garder ces résultats », 042/068) of a 'today' link is refused by a trigger on
--    demo_share_claims — the whole copy is rolled back. read_demo_target (077) is left as it is (counts only).
-- 4. public.read_demo_today(token_hash, with_tenders) — server only (service_role). NULL when the hash is unknown, expired,
--    revoked or of a 'list' link (never told apart). Otherwise what the page needs to build the Today cards with the SAME
--    code as the application (src/nba/today.ts, src/ui/v2/today/model.ts, src/transfer-origin/lead.ts):
--      - the project's name, the link's expiry, the watch profile's trade;
--      - the PENDING recommendations as the engine stored them (refresh_nba_states is NOT called: nothing is written; a
--        row whose time has passed is left out, a snoozed row whose time has come is shown as PENDING — what the refresh
--        would do), each with its company's name and whether its SIREN is known (never the SIREN itself);
--      - the automatic official proofs (AUTO_OFFICIAL, VERIFIED) of those companies — excerpt, source URL and date only —
--        from which the card reads the activity code and the date of verification;
--      - the head-office moves' former and new place (079), for this project's notices only;
--      - when with_tenders: the BOAMP feed of the project (085), through the same private function as boamp_for_project.
--    No phone, no e-mail, no person's name, no note, no message, nothing of another project or organization. The scores
--    and statements the engine stored reach the server only: the page shows the card's words, never a score.
-- 5. boamp_for_project (085) is split without any change of result: prospectos_private.boamp_feed(project) holds the body,
--    the public function keeps its membership check and calls it.
-- 6. Administrator (INTERNAL entitlement, like every cockpit function):
--      admin_demo_today_create(project, token_hash) — a 'today' link of 7 days; the token is drawn by the server and shown
--        once; at most 20 active links per project (042's rule);
--      admin_demo_shares(limit) — every link (both kinds) with its project and organization names, dates, view count and
--        the date and time of its last 50 openings; and the projects that have a watch profile (the creation menu);
--      admin_demo_share_revoke(id) — revokes a link at once (the page is never cached: « Lien expiré ou invalide »).
-- Nothing else changes: no existing column, policy, quota, entitlement, billing object, evidence or recommendation is
-- touched; the owner functions of 042 (create, revoke, claim of a 'list' link) are unchanged.
--
-- Rollback: drop function public.admin_demo_share_revoke(uuid), public.admin_demo_shares(int),
--  public.admin_demo_today_create(uuid,text), public.read_demo_today(text,boolean);
--  restore public.boamp_for_project from 085 and drop function prospectos_private.boamp_feed(uuid);
--  restore public.read_demo_share from 068 and public.record_demo_share_view from 042;
--  drop trigger demo_share_claims_list_only on public.demo_share_claims; drop function prospectos_private.demo_claim_list_only();
--  drop table public.demo_share_opens; delete the 'today' links (delete from public.demo_shares where kind='today');
--  alter table public.demo_shares drop column kind.
begin;

-- 1. The kind of a link.
alter table public.demo_shares add column if not exists kind text not null default 'list';
do $$ begin
 if not exists(select 1 from pg_constraint where conname='demo_shares_kind_check') then
  alter table public.demo_shares add constraint demo_shares_kind_check check(kind in ('list','today'));
 end if;
 if not exists(select 1 from pg_constraint where conname='demo_shares_today_7_days') then
  alter table public.demo_shares add constraint demo_shares_today_7_days check(kind<>'today' or expires_at<=created_at+interval '7 days');
 end if;
end $$;
grant select(kind) on public.demo_shares to authenticated;

-- 2. The opening history: a link and a date and time.
create table if not exists public.demo_share_opens (
 id bigint generated always as identity primary key,
 share_id uuid not null references public.demo_shares(id) on delete cascade,
 opened_at timestamptz not null default now()
);
create index if not exists demo_share_opens_share_idx on public.demo_share_opens(share_id,opened_at desc);
alter table public.demo_share_opens enable row level security;
revoke all on public.demo_share_opens from public,anon,authenticated;
create or replace function prospectos_private.deny_demo_open_update() returns trigger
language plpgsql set search_path='' as $$
begin raise exception 'demo_share_opens is append-only' using errcode='42501'; end $$;
drop trigger if exists demo_share_opens_no_update on public.demo_share_opens;
create trigger demo_share_opens_no_update before update on public.demo_share_opens for each row execute function prospectos_private.deny_demo_open_update();
drop trigger if exists demo_share_opens_no_truncate on public.demo_share_opens;
create trigger demo_share_opens_no_truncate before truncate on public.demo_share_opens for each statement execute function prospectos_private.deny_demo_open_update();

create or replace function public.record_demo_share_view(p_token_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare row public.demo_shares; first boolean:=false; mail text; project text;
begin
 update public.demo_shares set view_count=view_count+1,last_viewed_at=now()
  where token_hash=p_token_hash and revoked_at is null and expires_at>now() returning * into row;
 if not found then return null; end if;
 -- 087: one line per counted opening — the link and the date and time, nothing else.
 insert into public.demo_share_opens(share_id,opened_at) values(row.id,row.last_viewed_at);
 -- The first human view is announced once, whatever the number of concurrent openings.
 update public.demo_shares set notified_at=now() where id=row.id and notified_at is null;
 first:=found;
 if first then
  select u.email into mail from auth.users u where u.id=row.created_by;
  select p.name into project from public.projects p where p.id=row.project_id;
 end if;
 return jsonb_build_object('first',first,'view_count',row.view_count,'viewed_at',row.last_viewed_at,'project_name',project,'owner_email',mail);
end $$;
revoke all on function public.record_demo_share_view(text) from public,anon,authenticated;
grant execute on function public.record_demo_share_view(text) to service_role;

-- 3. A 'today' link is never read as, nor copied like, a list link.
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
 where p_token_hash is not null and s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now() and s.kind='list'
$$;
revoke all on function public.read_demo_share(text) from public,anon,authenticated;
grant execute on function public.read_demo_share(text) to service_role;

create or replace function prospectos_private.demo_claim_list_only() returns trigger
language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.demo_shares s where s.id=new.share_id and s.kind<>'list') then
  raise exception 'demo_share_invalid' using errcode='P0001';
 end if;
 return new;
end $$;
drop trigger if exists demo_share_claims_list_only on public.demo_share_claims;
create trigger demo_share_claims_list_only before insert on public.demo_share_claims for each row execute function prospectos_private.demo_claim_list_only();

-- 5. The BOAMP feed of a project, without the membership check (085's body, unchanged); the public function keeps it.
create or replace function prospectos_private.boamp_feed(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w record; depts text[]; main text[]; want text[]; zone_rows jsonb; near_rows jsonb;
begin
 select trade_key,zone,boamp_corps into w from public.watch_profiles where project_id=p_project;
 if not found then return jsonb_build_object('supported',false,'reason','NO_PROFILE'); end if;
 if w.trade_key not in ('securite-incendie','nettoyage','courtage-assurance','btp-second-oeuvre') then
  return jsonb_build_object('supported',false,'reason','TRADE'); end if;
 if w.trade_key='btp-second-oeuvre' and coalesce(cardinality(w.boamp_corps),0)=0 then
  return jsonb_build_object('supported',true,'needs_corps',true,'notices','[]'::jsonb,'neighbours','[]'::jsonb); end if;
 want:=case when w.trade_key='btp-second-oeuvre' then w.boamp_corps else null end;
 select coalesce(array(select jsonb_array_elements_text(coalesce(w.zone->'departments','[]'))),'{}') into main;
 select array(select distinct d from (
   select unnest(main) d
   union all select split_part(c,'|',1) from jsonb_array_elements_text(coalesce(w.zone->'communes','[]')) c
   union all select prospectos_private.boamp_postal_department(pc) from jsonb_array_elements_text(coalesce(w.zone->'postal_codes','[]')) pc
  ) z where d is not null and d<>'') into depts;
 with open as (
  select b.*,prospectos_private.boamp_place_in_zone(b.exec_places,b.departments,b.place_source,b.pub_departments,main,w.zone) as in_zone
  from public.boamp_notices b
  where b.cancelled_on is null and b.deadline>now() and w.trade_key=any(b.trades)
   and (want is null or b.corps && want)
   and (b.departments && depts or (b.departments='{}' and b.pub_departments && depts))
 ), card as (
  select o.in_zone,(o.departments='{}') as unplaced,o.deadline,o.idweb,jsonb_build_object('idweb',o.idweb,'title',o.title,'buyer_org',o.buyer_org,
   'published_on',o.published_on,'deadline',o.deadline,'departments',o.departments,'place_known',o.departments<>'{}',
   'place_source',o.place_source,'exec_places',coalesce(o.exec_places,'[]'::jsonb),'pub_departments',o.pub_departments,
   'contract_types',o.contract_types,'corps',o.corps,'lots',o.lots,'source_url',o.source_url,'rectified',o.rectified_on is not null) j
  from open o
 )
 select coalesce((select jsonb_agg(j order by unplaced,deadline,idweb) from (select * from card where in_zone order by unplaced,deadline,idweb limit 30) z),'[]'::jsonb),
        coalesce((select jsonb_agg(j order by unplaced,deadline,idweb) from (select * from card where not in_zone order by unplaced,deadline,idweb limit 30) n),'[]'::jsonb)
 into zone_rows,near_rows;
 return jsonb_build_object('supported',true,'needs_corps',false,'trade',w.trade_key,'corps',to_jsonb(want),'notices',zone_rows,'neighbours',near_rows);
end $$;
revoke all on function prospectos_private.boamp_feed(uuid) from public,anon,authenticated;

create or replace function public.boamp_for_project(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare org uuid;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 return prospectos_private.boamp_feed(p_project);
end $$;
revoke all on function public.boamp_for_project(uuid) from public,anon;
grant execute on function public.boamp_for_project(uuid) to authenticated,service_role;

-- 4. What the « Aujourd'hui » page of a 'today' link needs — read only, server only.
create or replace function public.read_demo_today(p_token_hash text,p_with_tenders boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s public.demo_shares; pname text; trade text; rows jsonb; prospect_ids uuid[]; notices text[];
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;
 select * into s from public.demo_shares d where d.token_hash=p_token_hash and d.revoked_at is null and d.expires_at>now() and d.kind='today';
 if not found then return null; end if;
 select p.name into pname from public.projects p where p.id=s.project_id and p.organization_id=s.organization_id;
 select w.trade_key into trade from public.watch_profiles w where w.project_id=s.project_id and w.organization_id=s.organization_id;
 -- The recommendations « Aujourd'hui » shows, without the write refresh_nba_states would make: a row whose time has passed is
 -- left out; a snoozed row whose time has come is PENDING again.
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'project_id',a.project_id,'prospect_id',a.prospect_id,'recommended_action',a.recommended_action,
   'rule',a.rule,'state','PENDING','opportunity_score',a.opportunity_score,'fit_score',a.fit_score,'fit_basis',a.fit_basis,'intent_score',a.intent_score,
   'timing_score',a.timing_score,'freshness_score',a.freshness_score,'evidence_quality_score',a.evidence_quality_score,'primary_kind',a.primary_kind,
   'primary_signal_type',a.primary_signal_type,'primary_evidence_status',a.primary_evidence_status,'signal_age_days',a.signal_age_days,
   'primary_detail',a.primary_detail,'scores',a.scores,'explanation',a.explanation,'computed_at',a.computed_at,
   'prospects',jsonb_build_object('name',q.name,'siren',case when q.siren is null then null else 'known' end))
   order by a.opportunity_score desc,a.prospect_id),'[]'::jsonb),
  coalesce(array_agg(distinct a.prospect_id),'{}')
 into rows,prospect_ids
 from (select * from public.nba_actions x where x.project_id=s.project_id and x.organization_id=s.organization_id
        and (x.state='PENDING' or (x.state='SNOOZED' and x.snoozed_until<=now())) and (x.expires_at is null or x.expires_at>now())
       order by x.opportunity_score desc limit 500) a
 join public.prospects q on q.id=a.prospect_id and q.organization_id=s.organization_id and q.registry_excluded_at is null;
 select coalesce(array_agg(distinct prospectos_private.notice_id_of(g.source_url)) filter (where prospectos_private.notice_id_of(g.source_url) is not null),'{}')
 into notices from public.signals g where g.project_id=s.project_id and g.organization_id=s.organization_id and g.provider='bodacc' and g.prospect_id=any(prospect_ids);
 return jsonb_build_object(
  'project',jsonb_build_object('name',pname),'expires_at',s.expires_at,'trade_key',trade,'rows',rows,
  'evidence',coalesce((select jsonb_agg(jsonb_build_object('prospect_id',e.prospect_id,'excerpt',e.excerpt,'source_url',e.source_url,'created_at',e.created_at) order by e.created_at,e.id)
    from public.evidence e where e.organization_id=s.organization_id and e.prospect_id=any(prospect_ids) and e.status='VERIFIED' and e.verification_method='AUTO_OFFICIAL'),'[]'::jsonb),
  'transfers',coalesce((select jsonb_object_agg(e.source_id,jsonb_build_object(
    'status',o.status,'source',o.source,
    'former',case when o.status='FOUND' then jsonb_build_object('commune',o.commune,'postal_code',o.postal_code,'department',o.department) end,
    'new',jsonb_build_object('commune',e.commune,'postal_code',e.postal_code,'department',e.department),
    'source_url',o.source_url,'source_published_on',o.source_published_on))
   from public.public_events e join public.transfer_origins o on o.public_event_id=e.id
   where e.source='bodacc' and e.kind='TRANSFERT_SIEGE' and e.source_id=any(notices)),'{}'::jsonb),
  'tenders',case when p_with_tenders then prospectos_private.boamp_feed(s.project_id) else null end);
end $$;
revoke all on function public.read_demo_today(text,boolean) from public,anon,authenticated;
grant execute on function public.read_demo_today(text,boolean) to service_role;

-- 6. The cockpit's three functions.
create or replace function public.admin_demo_today_create(p_project_id uuid,p_token_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare tenant uuid; row public.demo_shares;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid demo share' using errcode='22023'; end if;
 select organization_id into tenant from public.projects where id=p_project_id;
 if tenant is null then raise exception 'Project not found' using errcode='P0002'; end if;
 if (select count(*) from public.demo_shares s where s.project_id=p_project_id and s.revoked_at is null and s.expires_at>now())>=20 then
  raise exception 'demo_share_limit' using errcode='P0001';
 end if;
 insert into public.demo_shares(organization_id,project_id,created_by,token_hash,target,expires_at,kind)
 values(tenant,p_project_id,auth.uid(),p_token_hash,null,now()+interval '7 days','today') returning * into row;
 return jsonb_build_object('id',row.id,'project_id',row.project_id,'kind',row.kind,'expires_at',row.expires_at,'created_at',row.created_at);
end $$;
revoke all on function public.admin_demo_today_create(uuid,text) from public,anon;
grant execute on function public.admin_demo_today_create(uuid,text) to authenticated;

create or replace function public.admin_demo_shares(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 return jsonb_build_object('links',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'kind',s.kind,'project_id',s.project_id,'project',p.name,'organization',o.name,
   'created_at',s.created_at,'expires_at',s.expires_at,'revoked_at',s.revoked_at,'view_count',s.view_count,'last_viewed_at',s.last_viewed_at,
   'active',s.revoked_at is null and s.expires_at>now(),
   'opens',coalesce((select jsonb_agg(x.opened_at order by x.opened_at desc) from (select v.opened_at from public.demo_share_opens v where v.share_id=s.id order by v.opened_at desc limit 50) x),'[]'::jsonb))
   order by s.created_at desc)
  from (select * from public.demo_shares order by created_at desc limit least(greatest(coalesce(p_limit,100),1),200)) s
  join public.projects p on p.id=s.project_id join public.organizations o on o.id=s.organization_id),'[]'::jsonb),
  -- The projects a 'today' link can be made for: those with a watch profile (« Votre cible »), for the cockpit's menu.
  'projects',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'organization',o.name,'trade_key',w.trade_key) order by o.name,p.name)
   from public.watch_profiles w join public.projects p on p.id=w.project_id and p.organization_id=w.organization_id
   join public.organizations o on o.id=p.organization_id),'[]'::jsonb));
end $$;
revoke all on function public.admin_demo_shares(int) from public,anon;
grant execute on function public.admin_demo_shares(int) to authenticated;

create or replace function public.admin_demo_share_revoke(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare at timestamptz;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 update public.demo_shares set revoked_at=coalesce(revoked_at,now()) where id=p_id returning revoked_at into at;
 if not found then raise exception 'Demo share not found' using errcode='P0002'; end if;
 return jsonb_build_object('id',p_id,'revoked_at',at);
end $$;
revoke all on function public.admin_demo_share_revoke(uuid) from public,anon;
grant execute on function public.admin_demo_share_revoke(uuid) to authenticated;

commit;
