-- Trial clock for the end-to-end test of days 6 to 8 (owner decision, 20 Dec. 2026). NEVER run by hand: only through the
-- production « script de données » runner (dry run, then the owner's GitHub approval, the run's log as the journal).
--
-- Moves the 7-day trial of ONE organisation so that today is day 6, 7 or 8, or puts it back ('restore').
-- Guards (each refusal stops everything, nothing is written):
--   1. the organisation carries the « Compte de test » mark (prospectos_private.test_accounts) — any other is refused;
--   2. it has exactly one owner, whose entitlement is the BETA trial (never a paid plan, never a partner's access);
--   3. :day is one of 6, 7, 8, restore.
-- What it changes: starts_at / expires_at (and status, back to ACTIVE on restore) of that one entitlement row. Nothing else.
-- No e-mail can leave: the day-6 reminder (093 claim_trial_day6) skips test accounts (measured_org), and
-- TRIAL_REMINDER_ENABLED is not set.
-- Journal: the values before and after are printed (raise notice) and kept in the runner's log.
-- Revert: run again with day=restore (trial back to 7 days from its creation, as created).
--
-- Usage (runner): psql -v ON_ERROR_STOP=1 -v org=<organisation uuid> -v day=<6|7|8|restore> -f scripts/test/trial-clock.sql
begin;
select set_config('trial_clock.org',:'org',true),set_config('trial_clock.day',:'day',true);
do $$
declare
 org uuid:=current_setting('trial_clock.org')::uuid;
 d text:=current_setting('trial_clock.day');
 owners int; e public.account_entitlements%rowtype; new_start timestamptz; new_end timestamptz;
begin
 if d not in ('6','7','8','restore') then raise exception 'trial-clock: day must be 6, 7, 8 or restore'; end if;
 if not exists(select 1 from prospectos_private.test_accounts t where t.organization_id=org) then
  raise exception 'trial-clock: REFUSED, organisation % is not marked « Compte de test »',org; end if;
 select count(*) into owners from public.memberships m where m.organization_id=org and m.role='owner';
 if owners<>1 then raise exception 'trial-clock: REFUSED, % owners (exactly 1 expected)',owners; end if;
 select e2.* into e from public.memberships m join public.account_entitlements e2 on e2.user_id=m.user_id
  where m.organization_id=org and m.role='owner' for update of e2;
 if not found or e.plan<>'BETA' then raise exception 'trial-clock: REFUSED, the owner has no BETA trial'; end if;
 if d='restore' then new_start:=e.created_at; new_end:=e.created_at+interval '7 days';
 else
  -- Day N of 7: N-1 days already gone (day 8 = the trial ended an hour ago).
  new_start:=case d when '8' then now()-interval '7 days'-interval '1 hour' else now()-(d::int-1)*interval '1 day'-interval '1 minute' end;
  new_end:=new_start+interval '7 days';
 end if;
 raise notice 'trial-clock BEFORE org=% starts_at=% expires_at=% status=%',org,e.starts_at,e.expires_at,e.status;
 update public.account_entitlements set starts_at=new_start,expires_at=new_end,
  status=case when d='restore' then 'ACTIVE' else status end,updated_at=now() where id=e.id;
 raise notice 'trial-clock AFTER  org=% day=% starts_at=% expires_at=%',org,d,new_start,new_end;
end $$;
commit;
