-- 062 — Fin d'essai : lecture seule, données conservées, réactivation (owner decision, 5 Dec. 2026).
-- When a trial (or any plan) ends without payment, the account keeps READING its data but no longer writes, monitors or
-- receives the morning recap; the administrator can reactivate a trial for 14 days from the cockpit.
--
-- Before: the server already refused every costly action after the end date (requireActiveEntitlement), but the manual
-- writes (projects, criteria, prospects, evidence, channels, outreach) stayed open, also directly through the database
-- (their policies only checked membership); monitors started during the trial kept running; the recap kept being sent.
--
-- 1. prospectos_private.access_open_for(user): the access rule of requireActiveEntitlement (src/server/entitlement.ts) on
--    the EFFECTIVE entitlement (get_effective_entitlement, 023): true = active, false = ended (status not ACTIVE, end date
--    passed — INTERNAL never ends — or a team member whose owner is not on a team plan), NULL = no entitlement row at all.
--    prospectos_private.write_access_open() = that rule for the caller, NULL counted as open: an account without any row is
--    refused by the server already (fail-closed); the database only adds the refusal of an ENDED access.
-- 2. The write policies (insert / update / delete) of projects, icps, prospects, evidence, channels, outreach and the update
--    policy of discovery_runs also require write_access_open(). Reading is unchanged. The security-definer functions (team
--    invitation, demo copy, trial activation, Stripe state, crons) are not subject to these policies and are unchanged.
-- 3. Monitoring: monitored_prospects.paused_reason gains 'expired'; claim_signal_monitors (026, otherwise unchanged) pauses
--    the monitors of an ended access and resumes them once the access is open again.
-- 4. Morning recap: claim_morning_digests (040, otherwise unchanged) skips an ended access.
-- 5. public.admin_reactivate_trial(org, days default 14): administrator only (INTERNAL); a TRIAL (plan BETA) only, never a
--    paid plan, never a revoked trial, never Stripe; end date = the later of the current one and now + days (1..30);
--    one TRIAL_REACTIVATED event in the cockpit feed (admin_events kind list extended; nothing pushed).
-- Nothing else is touched: no data is deleted or rewritten (statuses stay as they are), no billing, quota, evidence or
-- partner object changes.
--
-- Rollback: drop function public.admin_reactivate_trial(uuid,int); restore claim_signal_monitors (026) and
--   claim_morning_digests (040) from their migrations; recreate the policies with prospectos_private.is_member(organization_id)
--   only (db/schema.sql, 002 for discovery_runs_update); update public.monitored_prospects set paused_reason=null where
--   paused_reason='expired'; restore the paused_reason and admin_events kind checks of 026 and 057;
--   drop function prospectos_private.write_access_open(), prospectos_private.access_open_for(uuid).
begin;

create or replace function prospectos_private.access_open_for(p_user uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare subj uuid; e public.account_entitlements;
begin
 if p_user is null then return null; end if;
 select p.subject into subj from prospectos_private.plan_subject(p_user) p;
 select * into e from public.account_entitlements where user_id=subj;
 if not found then return null; end if;
 if subj<>p_user and e.plan not in ('TEAM','ENTERPRISE','INTERNAL') then return false; end if;
 if e.status<>'ACTIVE' then return false; end if;
 if e.plan='INTERNAL' then return true; end if;
 return e.expires_at>now();
end $$;
revoke all on function prospectos_private.access_open_for(uuid) from public,anon,authenticated;
grant execute on function prospectos_private.access_open_for(uuid) to service_role;

create or replace function prospectos_private.write_access_open() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(prospectos_private.access_open_for(auth.uid()),true)
$$;
revoke all on function prospectos_private.write_access_open() from public,anon;
grant execute on function prospectos_private.write_access_open() to authenticated,service_role;

do $$ declare tbl text; begin
 foreach tbl in array array['projects','icps','prospects','evidence','channels','outreach'] loop
  execute format('drop policy if exists tenant_insert on public.%I',tbl);
  execute format('drop policy if exists tenant_update on public.%I',tbl);
  execute format('drop policy if exists tenant_delete on public.%I',tbl);
  execute format('create policy tenant_insert on public.%I for insert to authenticated with check (prospectos_private.is_member(organization_id) and (select prospectos_private.write_access_open()))',tbl);
  execute format('create policy tenant_update on public.%I for update to authenticated using (prospectos_private.is_member(organization_id) and (select prospectos_private.write_access_open())) with check (prospectos_private.is_member(organization_id) and (select prospectos_private.write_access_open()))',tbl);
  execute format('create policy tenant_delete on public.%I for delete to authenticated using (prospectos_private.is_member(organization_id) and (select prospectos_private.write_access_open()))',tbl);
 end loop;
end $$;
drop policy if exists discovery_runs_update on public.discovery_runs;
create policy discovery_runs_update on public.discovery_runs for update to authenticated
 using(prospectos_private.is_member(organization_id) and (select prospectos_private.write_access_open()))
 with check(prospectos_private.is_member(organization_id) and (select prospectos_private.write_access_open()));

alter table public.monitored_prospects drop constraint if exists monitored_prospects_paused_reason_check;
alter table public.monitored_prospects add constraint monitored_prospects_paused_reason_check
 check(paused_reason is null or paused_reason in ('inactive','member_left','expired'));

create or replace function public.claim_signal_monitors(p_limit int) returns table(run_id uuid, prospect_id uuid, organization_id uuid, created_by uuid)
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare m record; rid uuid; taken int:=0;
begin
 if p_limit is null or p_limit not between 1 and 50 then raise exception 'Invalid limit' using errcode='22023'; end if;
 update public.signal_runs set status='failed',error_code='LEASE_EXPIRED',completed_at=now()
  where trigger='monitor' and status='running' and lease_until<now() and attempts>=3;
 for m in select r.id,r.prospect_ids[1] pid,r.organization_id org,r.created_by who from public.signal_runs r
   where r.trigger='monitor' and r.status='running' and r.lease_until<now() and r.attempts<3
   order by r.lease_until limit p_limit for update skip locked loop
  update public.signal_runs set attempts=attempts+1,lease_until=now()+interval '10 minutes' where id=m.id;
  run_id:=m.id;prospect_id:=m.pid;organization_id:=m.org;created_by:=m.who;taken:=taken+1;return next;
 end loop;
 -- No cost without a user: the asker left the organization, or has not signed in for 30 days.
 -- A user who came back resumes their paused monitors on their own.
 update public.monitored_prospects mp set paused_reason=null,next_run_at=least(mp.next_run_at,now())
  where mp.paused_reason='inactive' and exists(select 1 from auth.users u where u.id=mp.created_by and coalesce(u.last_sign_in_at,u.created_at)>=now()-interval '30 days');
 update public.monitored_prospects mp set paused_reason='member_left'
  where mp.paused_reason is null and not exists(select 1 from public.memberships ms where ms.organization_id=mp.organization_id and ms.user_id=mp.created_by);
 update public.monitored_prospects mp set paused_reason='inactive'
  where mp.paused_reason is null and exists(select 1 from auth.users u where u.id=mp.created_by and coalesce(u.last_sign_in_at,u.created_at)<now()-interval '30 days');
 -- 062: no monitoring once the asker's access has ended (trial over, subscription ended); it resumes on its own after a
 -- payment or a reactivation. An account without any entitlement row keeps the behaviour above (the server decides).
 update public.monitored_prospects mp set paused_reason=null,next_run_at=least(mp.next_run_at,now())
  where mp.paused_reason='expired' and prospectos_private.access_open_for(mp.created_by) is distinct from false;
 update public.monitored_prospects mp set paused_reason='expired'
  where mp.paused_reason is null and prospectos_private.access_open_for(mp.created_by)=false;
 for m in select mp.* from public.monitored_prospects mp where mp.paused_reason is null and mp.next_run_at<=now()
   order by mp.next_run_at limit greatest(p_limit-taken,0) for update skip locked loop
  insert into public.signal_runs(organization_id,project_id,trigger,prospect_ids,status,idempotency_key,lease_until,attempts,created_by,started_at)
  values(m.organization_id,m.project_id,'monitor',array[m.prospect_id],'running','monitor:'||m.prospect_id::text||':'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),
   now()+interval '10 minutes',1,m.created_by,now())
  on conflict(idempotency_key) do nothing returning id into rid;
  update public.monitored_prospects set next_run_at=now()+make_interval(days=>m.frequency_days),last_run_at=now() where monitored_prospects.prospect_id=m.prospect_id;
  if rid is not null then run_id:=rid;prospect_id:=m.prospect_id;organization_id:=m.organization_id;created_by:=m.created_by;return next;end if;
  rid:=null;
 end loop;
end $$;
revoke all on function public.claim_signal_monitors(int) from public,anon,authenticated;
grant execute on function public.claim_signal_monitors(int) to service_role;

create or replace function public.claim_morning_digests(p_limit int,p_day_start timestamptz)
returns table(user_id uuid,email text,since timestamptz,claimed_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if p_limit is null or p_limit not between 1 and 500 or p_day_start is null or p_day_start>now() then raise exception 'Invalid claim' using errcode='22023'; end if;
 return query
 with due as (
  select s.user_id from public.morning_digest_subscriptions s
  join auth.users u on u.id=s.user_id
  where s.enabled and (s.claimed_at is null or s.claimed_at<p_day_start)
   -- A closed account (delete_own_account + anonymization: email deleted+<id>@deleted.invalid, memberships removed)
   -- is never claimed, nor an account that belongs to no organization any more.
   and u.email is not null and u.email not like '%@deleted.invalid'
   and exists(select 1 from public.memberships m where m.user_id=s.user_id)
   -- 062: no recap once the member's access has ended (owner decision, 5 Dec. 2026); it resumes with the access.
   and prospectos_private.access_open_for(s.user_id) is distinct from false
  order by s.claimed_at nulls first limit p_limit for update of s skip locked
 ), claimed as (
  update public.morning_digest_subscriptions s set claimed_at=now(),updated_at=now() from due where s.user_id=due.user_id
  returning s.user_id,coalesce(s.last_checked_at,s.consented_at) since,s.claimed_at
 )
 select c.user_id,u.email::text,c.since,c.claimed_at from claimed c join auth.users u on u.id=c.user_id where u.email is not null;
end $$;
revoke all on function public.claim_morning_digests(int,timestamptz) from public,anon,authenticated;
grant execute on function public.claim_morning_digests(int,timestamptz) to service_role;

alter table public.admin_events drop constraint if exists admin_events_kind_check;
alter table public.admin_events add constraint admin_events_kind_check check(kind in ('SIGNUP','TRIAL_ENDED','INVOICE_PAID','PAYMENT_FAILED',
 'PLAN_CHANGED','CANCELLATION','WATCH_REQUEST','PROSPECT_REQUEST','PARTNER_APPLIED','PARTNER_CREATED','COMMISSION_DUE','COLLECT_FAILED',
 'INSTALL_PROMPT_SHOWN','INSTALL_PROMPT_REFUSED','APP_INSTALLED','PUSH_ENABLED','TRIAL_REACTIVATED'));

create or replace function public.admin_reactivate_trial(p_org uuid,p_days int default 14) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner uuid; e public.account_entitlements; until timestamptz; was_open boolean;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_days is null or p_days not between 1 and 30 then raise exception 'trial_reactivation_days' using errcode='22023'; end if;
 select o.owner_id into owner from public.organizations o where o.id=p_org;
 if owner is null then raise exception 'admin_client_not_found' using errcode='P0002'; end if;
 select * into e from public.account_entitlements where user_id=owner for update;
 if not found or e.plan<>'BETA' then raise exception 'trial_reactivation_not_trial' using errcode='P0001'; end if;
 if e.status='REVOKED' then raise exception 'trial_reactivation_revoked' using errcode='P0001'; end if;
 was_open:=e.status='ACTIVE' and e.expires_at>now();
 until:=greatest(case when was_open then e.expires_at else now() end,now()+make_interval(days=>p_days));
 update public.account_entitlements set status='ACTIVE',starts_at=case when was_open then e.starts_at else now() end,expires_at=until,updated_at=now()
  where user_id=owner;
 perform prospectos_private.admin_emit('TRIAL_REACTIVATED',now(),p_org,owner,'account_entitlements',owner::text,
  jsonb_build_object('days',p_days,'expires_at',until),'trial_reactivated:'||owner||':'||extract(epoch from clock_timestamp())::text,false);
 return jsonb_build_object('organization_id',p_org,'expires_at',until,'extended',was_open);
end $$;
revoke all on function public.admin_reactivate_trial(uuid,int) from public,anon;
grant execute on function public.admin_reactivate_trial(uuid,int) to authenticated;

commit;
