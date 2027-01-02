-- 103 — Data scripts: the role data_runner and the mark is_demo (owner decisions of 22-23 Dec. 2026).
-- Number 103 (2 Jan. 2027): 099 went to the watch, 100 to 102 to the demo link, the trial and the watch access. Never applied under 099.
-- « données de prod = script versionné + runner + mon approbation, sans exception ». The runner of data scripts
-- (.github/workflows/production-data.yml, scripts/data-runner.sh) connects as data_runner and as nobody else.
--
--   1. public.projects.is_demo: false by default. A demo is never recognised by its name. Only data_runner and the
--      administrator may set it: the column is not granted to the members of the app, and a trigger refuses any other role,
--      the public API and the app's server role included.
--   2. data_runner: no login here (the owner gives it a password, by hand, once), member of no role, no right on auth nor
--      storage, on accounts, payment, access, quotas, commissions; no structure right; NO deletion.
--        read     official notices and register facts (named columns: never the name a notice carries);
--        write    projects, watch_profiles, prospects — only a project marked is_demo of ONE organization, by policy;
--        signals  and the audit trail have no direct right: the functions of the schema data_runner below, reserved to it.
--   3. The four demos of the owner's list are marked.
--
-- What it does not touch: no existing policy, no evidence, quota, plan, billing, partner nor watch object. The members keep
-- on projects exactly the rights they had, column by column, minus is_demo.
--
-- Rollback: db/rollbacks/103_data_runner.down.sql.
begin;

-- 1. The mark ---------------------------------------------------------------------------------------------------------
alter table public.projects add column if not exists is_demo boolean not null default false;
comment on column public.projects.is_demo is 'Demo project (owner decision, 22 Dec. 2026): set by data_runner or the administrator only; the scope of the data scripts.';
revoke insert,update on public.projects from authenticated;
grant insert(id,organization_id,name,offer,website,created_at,digest_excluded_at),update(id,organization_id,name,offer,website,created_at,digest_excluded_at) on public.projects to authenticated;

create or replace function prospectos_private.guard_project_demo() returns trigger
language plpgsql set search_path='' as $$
begin
 -- current_user: the role that writes (this function is not security definer on purpose).
 if (case when tg_op='INSERT' then new.is_demo else new.is_demo is distinct from old.is_demo end)
  and current_user not in ('postgres','supabase_admin','data_runner') then
  raise exception 'is_demo_locked' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function prospectos_private.guard_project_demo() from public,anon,authenticated;
drop trigger if exists project_demo_guard on public.projects;
create trigger project_demo_guard before insert or update on public.projects for each row execute function prospectos_private.guard_project_demo();

-- 2. The role ---------------------------------------------------------------------------------------------------------
do $$ begin
 if not exists(select 1 from pg_catalog.pg_roles where rolname='data_runner') then create role data_runner nologin noinherit connection limit 2; end if;
end $$;
alter role data_runner set statement_timeout='120s';
alter role data_runner set lock_timeout='5s';
alter role data_runner set idle_in_transaction_session_timeout='60s';

-- Its own schema: not exposed by the public API, reachable by no other role of the app.
create schema if not exists data_runner;
revoke all on schema data_runner from public,anon,authenticated,service_role;
grant usage on schema data_runner to data_runner;
grant usage on schema public to data_runner;

-- The ONE organization of the data scripts.
create or replace function data_runner.org() returns uuid language sql immutable set search_path='' as $$ select '4ea4f313-557b-4bfb-84ac-ea106a06e97b'::uuid $$;

grant select(source,source_id,kind,siren,published_on,department,commune,postal_code,activity,source_url,status,sale_rule,seller_kind,address_key) on public.public_events to data_runner;
grant select(siren,name,naf,employee_band,active,individual,opposition,department,commune) on public.company_cache to data_runner;
grant select(id,organization_id,name,offer,is_demo,digest_excluded_at,created_at),insert(organization_id,name,offer,is_demo),update(name,offer) on public.projects to data_runner;
grant select(project_id,organization_id,source,table_version,trade_key,targets,zone,events,boamp_corps,updated_by),
 insert(project_id,organization_id,source,table_version,trade_key,targets,zone,events,updated_by),
 update(source,table_version,trade_key,targets,zone,events,updated_at,updated_by) on public.watch_profiles to data_runner;
grant select(id,organization_id,project_id,name,siren,city,status,discovery_dedupe_key,registry_excluded_at,registry_exclusion,created_at),
 insert(organization_id,project_id,name,siren,city),update(name,city) on public.prospects to data_runner;

drop policy if exists data_runner_read on public.public_events;
create policy data_runner_read on public.public_events for select to data_runner using (true);
drop policy if exists data_runner_read on public.company_cache;
create policy data_runner_read on public.company_cache for select to data_runner using (true);

drop policy if exists data_runner_read on public.projects;
create policy data_runner_read on public.projects for select to data_runner using (is_demo and organization_id=data_runner.org());
drop policy if exists data_runner_insert on public.projects;
create policy data_runner_insert on public.projects for insert to data_runner with check (is_demo and organization_id=data_runner.org());
drop policy if exists data_runner_update on public.projects;
create policy data_runner_update on public.projects for update to data_runner using (is_demo and organization_id=data_runner.org()) with check (is_demo and organization_id=data_runner.org());

do $$ declare t text; inside constant text:='organization_id=data_runner.org() and exists(select 1 from public.projects p where p.id=project_id and p.organization_id=data_runner.org() and p.is_demo)';
begin
 foreach t in array array['watch_profiles','prospects'] loop
  execute format('drop policy if exists data_runner_read on public.%I',t);
  execute format('create policy data_runner_read on public.%I for select to data_runner using (%s)',t,inside);
  execute format('drop policy if exists data_runner_insert on public.%I',t);
  execute format('create policy data_runner_insert on public.%I for insert to data_runner with check (%s)',t,inside);
  execute format('drop policy if exists data_runner_update on public.%I',t);
  execute format('create policy data_runner_update on public.%I for update to data_runner using (%s) with check (%s)',t,inside,inside);
 end loop;
end $$;

-- 3. The functions reserved to the role --------------------------------------------------------------------------------
-- The start of a run: one run at a time, in the name of the organization's owner. This identity is NOT an authentication:
-- it only says who the app's functions and the audit trail name; the barrier is the rights and the policies above.
create or replace function data_runner.start_run() returns void
language plpgsql security definer set search_path='' as $$
declare who uuid;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('prospectos:data-runner',0)) then raise exception 'data_run_in_progress' using errcode='55P03'; end if;
 select o.owner_id into who from public.organizations o where o.id=data_runner.org();
 if who is null then raise exception 'data_run_no_organization' using errcode='P0002'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',who,'role','authenticated')::text,true);
 perform set_config('request.jwt.claim.sub',who::text,true);
end $$;
-- The author of everything a run writes: always the owner of that organization, whatever the session says.
create or replace function data_runner.actor() returns uuid language sql stable security definer set search_path='' as $$ select o.owner_id from public.organizations o where o.id=data_runner.org() $$;

create or replace function data_runner.demo_project(p_project uuid) returns uuid
language plpgsql stable security definer set search_path='' as $$
declare id uuid;
begin
 select p.id into id from public.projects p where p.id=p_project and p.organization_id=data_runner.org() and p.is_demo;
 if id is null then raise exception 'not_a_demo_project' using errcode='42501'; end if;
 return id;
end $$;

create or replace function data_runner.domiciliation_probable(p_key text,p_day date) returns boolean
language sql stable security definer set search_path='' as $$ select prospectos_private.domiciliation_probable(p_key,p_day) $$;

-- public.save_signals for a demo record: only official BODACC notices ProspectOS collected, still in force, of this very
-- company, quoted to the letter.
create or replace function data_runner.save_signals(p_prospect uuid,p_signals jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare q record; item jsonb;
begin
 select x.id,x.project_id,x.siren into q from public.prospects x where x.id=p_prospect and x.organization_id=data_runner.org();
 if q.id is null then raise exception 'not_a_demo_project' using errcode='42501'; end if;
 perform data_runner.demo_project(q.project_id);
 perform prospectos_private.require_member(data_runner.org());
 if jsonb_typeof(p_signals) is distinct from 'array' then raise exception 'not_an_official_notice' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_signals) loop
  if item->>'provider' is distinct from 'bodacc' or not exists(select 1 from public.public_events e where e.source='bodacc' and e.status='ACTIVE'
    and e.source_id=item->'raw_metadata'->>'notice_id' and e.siren=q.siren and e.source_url=item->>'source_url' and trim(e.activity)=item->>'excerpt') then
   raise exception 'not_an_official_notice' using errcode='22023';
  end if;
 end loop;
 return prospectos_private.save_signals_core(data_runner.org(),q.project_id,q.id,null,p_signals,data_runner.actor());
end $$;

-- A demo never sends the morning recap: this one way only.
create or replace function data_runner.exclude_from_digest(p_project uuid) returns void
language plpgsql security definer set search_path='' as $$
declare pj uuid:=data_runner.demo_project(p_project);
begin
 perform prospectos_private.require_member(data_runner.org());
 update public.projects set digest_excluded_at=coalesce(digest_excluded_at,now()) where id=pj;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload) values(data_runner.org(),null,data_runner.actor(),'project.digest_excluded',jsonb_build_object('project_id',pj));
end $$;

-- What a run shows in the journal: numbers, project by project. No name, no company.
create or replace function data_runner.counts() returns table(project_id uuid,what text,n bigint)
language sql stable security definer set search_path='' as $$
 with d as (select p.id,p.digest_excluded_at from public.projects p where p.organization_id=data_runner.org() and p.is_demo)
 select d.id,'recap_off',case when d.digest_excluded_at is null then 0 else 1 end::bigint from d
 union all select d.id,'watch_profiles',(select count(*) from public.watch_profiles w where w.project_id=d.id) from d
 union all select d.id,'prospects',(select count(*) from public.prospects x where x.project_id=d.id) from d
 union all select d.id,'set_apart',(select count(*) from public.prospects x where x.project_id=d.id and x.registry_excluded_at is not null) from d
 union all select d.id,'notices_'||e.k,(select count(*) from public.signals s join public.public_events v on v.source='bodacc' and v.source_id=prospectos_private.notice_id_of(s.source_url)
   where s.project_id=d.id and s.provider='bodacc' and v.kind=e.kind) from d cross join (values('creation','CREATION'),('vente','VENTE_FONDS'),('transfert','TRANSFERT_SIEGE')) e(k,kind)
$$;

-- One line per run in the audit trail, next to the owner's name: which script, which commit, which numbers, which role. ONE:
-- a script that writes a line of its own makes the runner's line fail, and the whole run with it.
create or replace function data_runner.log_run(p_script text,p_sha text,p_mode text,p_counts jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform prospectos_private.require_member(data_runner.org());
 if p_script is null or p_script !~ '^scripts/(demo|data)/[a-z0-9-]{1,80}\.sql$' or p_sha is null or p_sha !~ '^[0-9a-f]{40}$' or p_mode is null or p_mode not in ('dry-run','apply')
  or jsonb_typeof(p_counts) is distinct from 'array' or length(p_counts::text)>20000 then raise exception 'invalid_run' using errcode='22023'; end if;
 if exists(select 1 from public.events e where e.organization_id=data_runner.org() and e.prospect_id is null and e.kind='data_script.run' and e.created_at=now()) then
  raise exception 'data_run_already_logged' using errcode='42501'; end if;
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(data_runner.org(),null,data_runner.actor(),'data_script.run',jsonb_build_object('script',p_script,'sha',p_sha,'mode',p_mode,'counts',p_counts,'role',session_user));
end $$;

revoke all on all functions in schema data_runner from public,anon,authenticated,service_role;
grant execute on all functions in schema data_runner to data_runner;

-- 4. The four demos of the owner's list (by id, in the organization of the scripts) --------------------------------------
update public.projects set is_demo=true where organization_id=data_runner.org() and id in (
 '07f01451-6a76-4429-8b8e-7dbc01a06bc2','a90037e5-bfac-481f-9c02-717ad6ca8853','61ea6a2f-82ba-4b39-bda8-54841b39508f','96ef25c2-859a-4b8f-aa1a-eddcec40f865');

commit;
