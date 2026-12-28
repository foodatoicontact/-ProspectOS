-- 102 — A paid watch keeps the daily work open after the trial (owner decision, 28 Dec. 2026).
--
-- « Tant que la veille est payée, « Aujourd'hui », les fiches et le suivi restent ouverts pour sa zone et son métier. Pas les
-- quotas des offres Solo, Pro ou Équipe. »
-- Before: 062 closes every change of the business data once the trial has ended, also for an account that pays for a watch.
--
--  1. prospectos_private.watch_access_for(user): the person belongs to an organization whose watch is in force (097: paid, and
--     its scheduled end not passed). An unpaid period closes it, a payment opens it again.
--  2. prospectos_private.plan_access_open(): the rule of 062, unchanged, under its own name: the trial or a plan.
--  3. prospectos_private.write_access_open() = 2 or 1. It guards the changes of a record that already exists: status, notes,
--     evidence, channels, messages, a notice confirmed or cancelled.
--  4. What is not daily work keeps rule 2: a project, its criteria, a new company, a search. (watch_profiles, the zone and trade, keeps
--     072's rule, membership only: the server refuses its change to a watch alone.)
--  5. public.watch_access_open(): rule 1 for the caller, read by the server, which refuses the searches, the analyses, the
--     monitoring and the AI to a watch alone (src/server/watch-access.ts). The quota functions (089) are untouched: they
--     already refuse an account without an active plan.
--  6. The end-of-trial reminder and notifications are not sent to someone who already pays for a watch.
-- Nothing else: no table, no column, no row rewritten, nothing about payments, plans, quotas, monitoring or the recap.
--
-- Rollback: put back write_access_open and the eight policies below from 062, queue_user_push and claim_trial_day6 from 093, then
-- drop function public.watch_access_open(), prospectos_private.plan_access_open(), prospectos_private.watch_access_for(uuid).
begin;

create or replace function prospectos_private.watch_access_for(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.memberships m join public.watch_subscriptions w on w.organization_id=m.organization_id
  where m.user_id=p_user and prospectos_private.watch_in_force(w))
$$;
revoke all on function prospectos_private.watch_access_for(uuid) from public,anon,authenticated;

create or replace function prospectos_private.plan_access_open() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(prospectos_private.access_open_for(auth.uid()),true)
$$;
revoke all on function prospectos_private.plan_access_open() from public,anon;
grant execute on function prospectos_private.plan_access_open() to authenticated,service_role;

create or replace function prospectos_private.write_access_open() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(prospectos_private.access_open_for(auth.uid()),true) or prospectos_private.watch_access_for(auth.uid())
$$;
revoke all on function prospectos_private.write_access_open() from public,anon;
grant execute on function prospectos_private.write_access_open() to authenticated,service_role;

do $$ declare tbl text; begin
 foreach tbl in array array['projects','icps'] loop
  execute format('drop policy if exists tenant_insert on public.%I',tbl);
  execute format('drop policy if exists tenant_update on public.%I',tbl);
  execute format('drop policy if exists tenant_delete on public.%I',tbl);
  execute format('create policy tenant_insert on public.%I for insert to authenticated with check (prospectos_private.is_member(organization_id) and (select prospectos_private.plan_access_open()))',tbl);
  execute format('create policy tenant_update on public.%I for update to authenticated using (prospectos_private.is_member(organization_id) and (select prospectos_private.plan_access_open())) with check (prospectos_private.is_member(organization_id) and (select prospectos_private.plan_access_open()))',tbl);
  execute format('create policy tenant_delete on public.%I for delete to authenticated using (prospectos_private.is_member(organization_id) and (select prospectos_private.plan_access_open()))',tbl);
 end loop;
end $$;
drop policy if exists tenant_insert on public.prospects;
create policy tenant_insert on public.prospects for insert to authenticated
 with check (prospectos_private.is_member(organization_id) and (select prospectos_private.plan_access_open()));
drop policy if exists discovery_runs_update on public.discovery_runs;
create policy discovery_runs_update on public.discovery_runs for update to authenticated
 using(prospectos_private.is_member(organization_id) and (select prospectos_private.plan_access_open()))
 with check(prospectos_private.is_member(organization_id) and (select prospectos_private.plan_access_open()));

create or replace function public.watch_access_open() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and prospectos_private.watch_access_for(auth.uid())
$$;
revoke all on function public.watch_access_open() from public,anon;
grant execute on function public.watch_access_open() to authenticated;

-- 093's function, plus its second line of refusals: the end of a trial is no news for someone whose watch goes on.
create or replace function prospectos_private.queue_user_push(p_user uuid,p_kind text,p_url text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare s public.user_app_settings; v bigint;
begin
 if p_user is null or not exists(select 1 from public.push_subscriptions where user_id=p_user) then return false; end if;
 if p_kind in ('TRIAL_ENDED','TRIAL_DAY6') and prospectos_private.watch_access_for(p_user) then return false; end if;
 select * into s from public.user_app_settings where user_id=p_user;
 if not found then return false; end if;
 if (p_kind='DELIVERY' and not s.push_delivery) or (p_kind='SIGNALS' and not s.push_signals)
  or (p_kind in ('TRIAL_ENDED','TRIAL_DAY6') and not s.push_trial) then return false; end if;
 insert into prospectos_private.user_push_queue(user_id,kind,url,dedupe_key) values(p_user,p_kind,p_url,p_key)
 on conflict (dedupe_key) do nothing returning id into v;
 return v is not null;
end $$;
revoke all on function prospectos_private.queue_user_push(uuid,text,text,text) from public,anon,authenticated;

-- 093's function, plus the same refusal: such an account is not claimed (it would be again if its watch ended in time).
create or replace function public.claim_trial_day6(p_limit int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare out jsonb:='[]'::jsonb; r record;
begin
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'Invalid limit' using errcode='22023'; end if;
 for r in
  select m.organization_id org,m.user_id uid,u.email,e.expires_at,
   (select w.zone->'departments' from public.watch_profiles w join public.projects p on p.id=w.project_id
     where w.organization_id=m.organization_id and p.digest_excluded_at is null order by w.updated_at desc limit 1) departments
  from public.memberships m join public.account_entitlements e on e.user_id=m.user_id join auth.users u on u.id=m.user_id
  where m.role='owner' and e.plan='BETA' and e.status='ACTIVE' and e.expires_at>now()+interval '24 hours' and e.expires_at<=now()+interval '48 hours'
   and prospectos_private.measured_org(m.organization_id)
   and not prospectos_private.watch_access_for(m.user_id)
   and not exists(select 1 from prospectos_private.trial_reminders t where t.organization_id=m.organization_id)
  order by e.expires_at limit p_limit
 loop
  insert into prospectos_private.trial_reminders(organization_id,user_id) values(r.org,r.uid) on conflict do nothing;
  if found then
   perform prospectos_private.queue_user_push(r.uid,'TRIAL_DAY6','/app#aujourdhui','trial_day6:'||r.uid);
   out:=out||jsonb_build_object('organization_id',r.org,'user_id',r.uid,'email',r.email,'expires_at',r.expires_at,
    'departments',coalesce(r.departments,'[]'::jsonb));
  end if;
 end loop;
 return out;
end $$;
revoke all on function public.claim_trial_day6(int) from public,anon,authenticated;
grant execute on function public.claim_trial_day6(int) to service_role;

commit;
