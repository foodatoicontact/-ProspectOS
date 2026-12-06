-- 071 — Étape 1 (mesure) : comptes de test et indicateur des 48 heures (décision du propriétaire du 6 déc. 2026).
--
-- 1. prospectos_private.test_accounts — the « compte de test » marker of an organization. Set and removed by the
--    administrator only, from the cockpit (public.admin_set_test_account); each change also leaves a timestamped admin note
--    (public.admin_notes is append-only), so the marker's history is kept. A private table: no client role reads or writes it.
-- 2. prospectos_private.measured_org(org) — the one rule every measure uses: an organization counts unless it is marked as a
--    test account or one of its members holds the administrator's entitlement (INTERNAL, excluded as before).
-- 3. public.admin_activation(p_days) — the 48-hour indicator of the cockpit, for the organizations created in the last 7, 30
--    or 90 days: how many were created, how many are measured, how many opened a record and how many saw a first list within
--    48 hours of their creation. Counts only: no organization, no person, no name. Each measure starts with its first recorded
--    event (records opened: 5 Dec. 2026, PR #125; lists shown: this step): an organization created before is « not
--    measured », never counted as a zero; one created less than 48 hours ago is « in progress », never counted as a failure.
-- 4. public.admin_test_accounts() — the marked organizations (ids and dates), for the cockpit's list and sheet.
-- 5. public.beta_analytics() — body of 018, test accounts left out like the INTERNAL ones.
-- Nothing else changes: no policy, no entitlement, no billing, quota, partner or evidence object; no existing row is changed.
-- Rollback: re-create public.beta_analytics() from 018; drop function public.admin_activation(int), public.admin_test_accounts(),
--   public.admin_set_test_account(uuid,boolean), prospectos_private.measured_org(uuid); drop table prospectos_private.test_accounts.
begin;

create table if not exists prospectos_private.test_accounts (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 marked_at timestamptz not null default now(),
 marked_by uuid references auth.users(id) on delete set null
);
revoke all on prospectos_private.test_accounts from public,anon,authenticated;

create or replace function prospectos_private.measured_org(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select p_org is not null
  and not exists(select 1 from prospectos_private.test_accounts t where t.organization_id=p_org)
  and not exists(select 1 from public.memberships m join public.account_entitlements e on e.user_id=m.user_id
   where m.organization_id=p_org and e.plan='INTERNAL' and e.status='ACTIVE')
$$;
revoke all on function prospectos_private.measured_org(uuid) from public,anon,authenticated;

create or replace function public.admin_set_test_account(p_org uuid,p_test boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare changed int;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_test is null then raise exception 'admin_query_invalid' using errcode='22023'; end if;
 if not exists(select 1 from public.organizations where id=p_org) then raise exception 'admin_client_not_found' using errcode='P0002'; end if;
 if p_test then
  insert into prospectos_private.test_accounts(organization_id,marked_by) values(p_org,auth.uid()) on conflict (organization_id) do nothing;
 else
  delete from prospectos_private.test_accounts where organization_id=p_org;
 end if;
 get diagnostics changed=row_count;
 if changed>0 then
  insert into public.admin_notes(organization_id,author_id,body)
  values(p_org,auth.uid(),case when p_test then 'Marqué comme compte de test : exclu des mesures.' else 'Retiré des comptes de test : de nouveau compté dans les mesures.' end);
 end if;
 return jsonb_build_object('organization_id',p_org,'test_account',p_test,'changed',changed>0);
end $$;
revoke all on function public.admin_set_test_account(uuid,boolean) from public,anon;
grant execute on function public.admin_set_test_account(uuid,boolean) to authenticated;

create or replace function public.admin_test_accounts() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('organization_id',t.organization_id,'marked_at',t.marked_at) order by t.marked_at)
  from prospectos_private.test_accounts t),'[]'::jsonb);
end $$;
revoke all on function public.admin_test_accounts() from public,anon;
grant execute on function public.admin_test_accounts() to authenticated;

create or replace function public.admin_activation(p_days int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare since timestamptz; measure_from timestamptz; list_from timestamptz; r jsonb;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_days is null or p_days not in (7,30,90) then raise exception 'admin_query_invalid' using errcode='22023'; end if;
 since:=now()-make_interval(days=>p_days);
 -- Each measure starts with its first recorded event (a record opened: 5 Dec. 2026 in production, PR #125; a list shown:
 -- the deployment of this step): an organization created before is « not measured », never a zero.
 select min(e.created_at) into measure_from from public.events e where e.kind='product.prospect_opened';
 select min(e.created_at) into list_from from public.events e where e.kind='product.list_viewed';
 measure_from:=coalesce(measure_from,'infinity'::timestamptz);
 with created as (
  select o.id,o.created_at,prospectos_private.measured_org(o.id) measured from public.organizations o where o.created_at>=since
 ), cohort as (
  select c.*,
   exists(select 1 from public.events e where e.organization_id=c.id and e.kind='product.prospect_opened' and e.created_at<c.created_at+interval '48 hours') opened,
   exists(select 1 from public.events e where e.organization_id=c.id and e.kind='product.list_viewed' and e.created_at<c.created_at+interval '48 hours') listed
  from created c where c.measured
 )
 select jsonb_build_object(
  'days',p_days,
  'measure_from',measure_from,
  'list_measure_from',list_from,
  'created',(select count(*) from created),
  'excluded',(select count(*) from created where not measured),
  'not_measured',(select count(*) from cohort where created_at<measure_from),
  'in_progress',(select count(*) from cohort where created_at>=measure_from and created_at>now()-interval '48 hours'),
  'eligible',(select count(*) from cohort where created_at>=measure_from and created_at<=now()-interval '48 hours'),
  'opened_48h',(select count(*) from cohort where created_at>=measure_from and created_at<=now()-interval '48 hours' and opened),
  'list_eligible',(select count(*) from cohort where list_from is not null and created_at>=greatest(measure_from,list_from) and created_at<=now()-interval '48 hours'),
  'listed_48h',(select count(*) from cohort where list_from is not null and created_at>=greatest(measure_from,list_from) and created_at<=now()-interval '48 hours' and listed)
 ) into r;
 return r;
end $$;
revoke all on function public.admin_activation(int) from public,anon;
grant execute on function public.admin_activation(int) to authenticated;

create or replace function public.beta_analytics() returns jsonb
language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid(); is_admin boolean; cap int; used int;
begin
 if caller is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select exists(select 1 from public.account_entitlements where user_id=caller and plan='INTERNAL' and status='ACTIVE') into is_admin;
 if not is_admin then raise exception 'Admin access required' using errcode='42501'; end if;

 select capacity into cap from prospectos_private.beta_program where singleton;
 used := prospectos_private.beta_seats_used();

 return jsonb_build_object(
  'capacity', cap,
  'beta_used', used,
  'users', (
   select coalesce(jsonb_agg(u order by u->>'user_created_at'), '[]'::jsonb) from (
    select jsonb_build_object(
     'user_id', au.id,
     'email', au.email,
     'user_created_at', au.created_at,
     'email_confirmed_at', au.email_confirmed_at,
     'last_sign_in_at', au.last_sign_in_at,
     'plan', ae.plan,
     'status', ae.status,
     'entitlement_starts_at', ae.starts_at,
     'expires_at', ae.expires_at,
     'organization_id', m.organization_id,
     'organization_created_at', o.created_at,
     'project_count', (select count(*) from public.projects p where p.organization_id=m.organization_id),
     'first_project_at', (select min(p.created_at) from public.projects p where p.organization_id=m.organization_id),
     'discovery_run_count', (select count(*) from public.discovery_runs d where d.organization_id=m.organization_id),
     'first_discovery_at', (select min(d.started_at) from public.discovery_runs d where d.organization_id=m.organization_id),
     'prospect_count', (select count(*) from public.prospects pr where pr.organization_id=m.organization_id),
     'last_business_activity_at', (select max(e.created_at) from public.events e where e.actor_id=au.id)
    ) as u
    from auth.users au
    left join public.account_entitlements ae on ae.user_id=au.id
    left join lateral (
     select m2.organization_id from public.memberships m2 where m2.user_id=au.id order by m2.created_at asc limit 1
    ) m on true
    left join public.organizations o on o.id=m.organization_id
    where coalesce(ae.plan,'') <> 'INTERNAL'
     and not exists(select 1 from prospectos_private.test_accounts t where t.organization_id=m.organization_id)
   ) x
  )
 );
end $$;
revoke all on function public.beta_analytics() from public,anon;
grant execute on function public.beta_analytics() to authenticated;

commit;
