-- 089 — Quotas stay monthly, whatever the billing interval (owner decision, 13 Dec. 2026).
--
-- Until now every quota (Discovery, analysis, AI offer, AI outreach) was counted over the entitlement period
-- (account_entitlements.starts_at → expires_at), i.e. the period Stripe bills. With an annual price (PR 2, 090) that period
-- is a year: the monthly volumes would become yearly ones. 089 counts them over a MONTHLY WINDOW inside that period:
--   - a period of one month at most (monthly subscription, 7-day trial; Stripe's months run 28 to 31 days, so « at most »
--     is « ends no later than starts_at + 1 month + 3 days ») is ONE window, exactly as before — nothing changes for them;
--   - a longer period (annual, an operator's long grant such as a partner's Pro access, ENTERPRISE) is cut into windows
--     that start on the anniversary day of starts_at: starts_at + n months (computed from starts_at each time, so a
--     31st stays the 31st, clamped to the month's last day by PostgreSQL), the last one ending at expires_at.
-- The limits themselves are unchanged (discovery_quota_settings, enterprise_limits, ai_outreach_limits): only the window.
-- get_commercial_usage keeps period_start/period_end (the paid period: « active », the billing screen) and adds
-- usage_period_start/usage_period_end, the window its counters cover (« remis à zéro le … »).
-- Re-created from their latest bodies, with ONLY the window changed: prospectos_private.enforce_plan_limit (023),
-- public.reserve_ai_outreach (028), public.get_commercial_usage (028). No table, no row, no grant changed.
--
-- Rollback: re-create the three functions from 023/028; drop function prospectos_private.quota_window_start(timestamptz,
-- timestamptz,timestamptz), prospectos_private.quota_window_end(timestamptz,timestamptz,timestamptz).
begin;

-- The start of the window holding p_at (clamped into [p_start, p_end)).
create or replace function prospectos_private.quota_window_start(p_start timestamptz, p_end timestamptz, p_at timestamptz) returns timestamptz
language plpgsql immutable set search_path='' as $$
declare at_ timestamptz; n int;
begin
 if p_start is null or p_end is null or p_end<=p_start then return p_start; end if;
 if p_end<=p_start+interval '1 month'+interval '3 days' then return p_start; end if;   -- one month at most: one window
 at_:=greatest(p_start,least(p_at,p_end-interval '1 microsecond'));
 n:=(extract(year from at_)::int-extract(year from p_start)::int)*12+(extract(month from at_)::int-extract(month from p_start)::int);
 if p_start+make_interval(months=>n)>at_ then n:=n-1; end if;
 return p_start+make_interval(months=>greatest(n,0));
end $$;
revoke all on function prospectos_private.quota_window_start(timestamptz,timestamptz,timestamptz) from public,anon,authenticated;

-- Its end: one month later (from starts_at, the anniversary day), never after the period.
create or replace function prospectos_private.quota_window_end(p_start timestamptz, p_end timestamptz, p_at timestamptz) returns timestamptz
language plpgsql immutable set search_path='' as $$
declare ws timestamptz; n int;
begin
 if p_start is null or p_end is null or p_end<=p_start then return p_end; end if;
 if p_end<=p_start+interval '1 month'+interval '3 days' then return p_end; end if;
 ws:=prospectos_private.quota_window_start(p_start,p_end,p_at);
 n:=(extract(year from ws)::int-extract(year from p_start)::int)*12+(extract(month from ws)::int-extract(month from p_start)::int);
 if p_start+make_interval(months=>n)<>ws then n:=n-1; end if;   -- a clamped day (31 → 28) still belongs to month n
 return least(p_start+make_interval(months=>n+1),p_end);
end $$;
revoke all on function prospectos_private.quota_window_end(timestamptz,timestamptz,timestamptz) from public,anon,authenticated;

-- 023's commercial check, counted over the monthly window.
create or replace function prospectos_private.enforce_plan_limit(actor uuid, action_name text) returns void
language plpgsql security definer set search_path='' as $$
declare e public.account_entitlements; lim int; used int; subj uuid; tm uuid;
begin
 if actor is null or action_name not in ('discovery','analysis','ai_offer') then return; end if;
 select p.subject,p.team into subj,tm from prospectos_private.plan_subject(actor) p;
 -- One pool for the whole team: serialized per team (after the caller's per-user lock, always in that order).
 if tm is not null then perform pg_advisory_xact_lock(hashtextextended('team:'||tm::text||':'||action_name,0)); end if;
 select * into e from public.account_entitlements where user_id=subj;
 -- A member works on the owner's team plan only: once it is not an active team plan, the team is read-only.
 if subj<>actor and (not found or e.plan not in ('TEAM','ENTERPRISE','INTERNAL') or e.status<>'ACTIVE' or e.expires_at<=now()) then
  raise exception 'plan_limit_reached' using errcode='P0001';
 end if;
 if not found or e.plan not in ('BETA','PAID','PRO','TEAM','ENTERPRISE') then return; end if;
 if e.status<>'ACTIVE' or e.expires_at<=now() then raise exception 'plan_limit_reached' using errcode='P0001'; end if;
 if e.plan='ENTERPRISE' then
  select case action_name when 'discovery' then discovery_limit when 'analysis' then analysis_limit else ai_offer_limit end
    into lim from prospectos_private.enterprise_limits where user_id=subj;
  if lim is null then raise exception 'plan_limit_reached' using errcode='P0001'; end if;
 else
  select case e.plan
          when 'PAID' then case action_name when 'discovery' then paid_discovery_limit when 'analysis' then paid_analysis_limit else paid_ai_offer_limit end
          when 'PRO' then case action_name when 'discovery' then pro_discovery_limit when 'analysis' then pro_analysis_limit else pro_ai_offer_limit end
          when 'TEAM' then coalesce(e.seats,0)*case action_name when 'discovery' then pro_discovery_limit when 'analysis' then pro_analysis_limit else pro_ai_offer_limit end
          else case action_name when 'discovery' then trial_discovery_limit when 'analysis' then trial_analysis_limit else trial_ai_offer_limit end end
    into lim from prospectos_private.discovery_quota_settings where singleton;
 end if;
 if tm is not null then
  select count(*) into used from prospectos_private.discovery_quota_usage
   where organization_id=tm and action=action_name and billable and used_at>=prospectos_private.quota_window_start(e.starts_at,e.expires_at,now()) and used_at<prospectos_private.quota_window_end(e.starts_at,e.expires_at,now());
 else
  select count(*) into used from prospectos_private.discovery_quota_usage
   where user_id=actor and action=action_name and billable and used_at>=prospectos_private.quota_window_start(e.starts_at,e.expires_at,now()) and used_at<prospectos_private.quota_window_end(e.starts_at,e.expires_at,now());
 end if;
 if used>=lim then raise exception '%', case action_name when 'ai_offer' then 'offer_limit_reached' else 'plan_limit_reached' end using errcode='P0001'; end if;
end $$;
revoke all on function prospectos_private.enforce_plan_limit(uuid,text) from public,anon,authenticated;

-- 028's AI outreach reservation, counted over the monthly window.
create or replace function public.reserve_ai_outreach(p_prospect_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); tenant uuid; subj uuid; e public.account_entitlements; lim prospectos_private.ai_outreach_limits; used int; row_id uuid;
begin
 if actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select organization_id into tenant from public.prospects where id=p_prospect_id;
 if tenant is null then raise exception 'Prospect not found' using errcode='P0002'; end if;
 perform prospectos_private.require_member(tenant);
 select p.subject into subj from prospectos_private.plan_subject(actor) p;
 select * into e from public.account_entitlements where user_id=subj;
 -- Same access rule as get_effective_entitlement (023): a team member only rides a team / enterprise / internal plan.
 if not found or e.status<>'ACTIVE' or e.expires_at<=now() or (subj<>actor and e.plan not in ('TEAM','ENTERPRISE','INTERNAL')) then
  raise exception 'ai_outreach_not_available' using errcode='P0001';
 end if;
 select * into lim from prospectos_private.ai_outreach_limits where plan=e.plan;
 if not found then raise exception 'ai_outreach_not_configured' using errcode='P0001'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ai-outreach:'||subj::text,0));
 select count(*) into used from prospectos_private.ai_outreach_usage where subject_id=subj and created_at>=prospectos_private.quota_window_start(e.starts_at,e.expires_at,now()) and created_at<prospectos_private.quota_window_end(e.starts_at,e.expires_at,now());
 if used>=lim.period_limit then raise exception 'ai_outreach_limit_reached' using errcode='P0001'; end if;
 select count(*) into used from prospectos_private.ai_outreach_usage where user_id=actor and created_at>now()-interval '1 hour';
 if used>=lim.per_hour then raise exception 'quota_exceeded' using errcode='P0001'; end if;
 insert into prospectos_private.ai_outreach_usage(organization_id,prospect_id,user_id,subject_id) values(tenant,p_prospect_id,actor,subj) returning id into row_id;
 return row_id;
end $$;
revoke all on function public.reserve_ai_outreach(uuid) from public,anon;
grant execute on function public.reserve_ai_outreach(uuid) to authenticated;

-- 028's counters, over the monthly window, with that window in the answer.
create or replace function public.get_commercial_usage() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid(); e public.account_entitlements; s prospectos_private.discovery_quota_settings; x prospectos_private.enterprise_limits; d int; a int; o int; dl int; al int; ol int; subj uuid; tm uuid; rl int; ru int;
begin
 if actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select p.subject,p.team into subj,tm from prospectos_private.plan_subject(actor) p;
 select * into e from public.account_entitlements where user_id=subj;
 -- 'team' is added for a team only: a lone account reads exactly 017's answer.
 if not found then return jsonb_build_object('plan',null)||case when tm is not null then jsonb_build_object('team',true) else '{}'::jsonb end; end if;
 if e.plan='INTERNAL' then return jsonb_build_object('plan','INTERNAL','status',e.status)||case when tm is not null then jsonb_build_object('team',true) else '{}'::jsonb end; end if;
 select * into s from prospectos_private.discovery_quota_settings where singleton;
 if e.plan='ENTERPRISE' then
  select * into x from prospectos_private.enterprise_limits where user_id=subj;
  dl:=coalesce(x.discovery_limit,0); al:=coalesce(x.analysis_limit,0); ol:=coalesce(x.ai_offer_limit,0);
 elsif e.plan='TEAM' then dl:=s.pro_discovery_limit*coalesce(e.seats,0); al:=s.pro_analysis_limit*coalesce(e.seats,0); ol:=s.pro_ai_offer_limit*coalesce(e.seats,0);
 elsif e.plan='PRO' then dl:=s.pro_discovery_limit; al:=s.pro_analysis_limit; ol:=s.pro_ai_offer_limit;
 elsif e.plan='PAID' then dl:=s.paid_discovery_limit; al:=s.paid_analysis_limit; ol:=s.paid_ai_offer_limit;
 else dl:=s.trial_discovery_limit; al:=s.trial_analysis_limit; ol:=s.trial_ai_offer_limit;
 end if;
 select count(*) filter(where action='discovery'),count(*) filter(where action='analysis'),count(*) filter(where action='ai_offer') into d,a,o
  from prospectos_private.discovery_quota_usage
  where (case when tm is not null then organization_id=tm else user_id=actor end) and billable and used_at>=prospectos_private.quota_window_start(e.starts_at,e.expires_at,now()) and used_at<prospectos_private.quota_window_end(e.starts_at,e.expires_at,now());
 -- AI outreach: counted on the plan subject exactly as reserve_ai_outreach counts it.
 select period_limit into rl from prospectos_private.ai_outreach_limits where plan=e.plan;
 select count(*) into ru from prospectos_private.ai_outreach_usage where subject_id=subj and created_at>=prospectos_private.quota_window_start(e.starts_at,e.expires_at,now()) and created_at<prospectos_private.quota_window_end(e.starts_at,e.expires_at,now());
 return jsonb_build_object(
  'plan',e.plan,'status',e.status,'period_start',e.starts_at,'period_end',e.expires_at,
  'active',e.status='ACTIVE' and e.expires_at>now(),
  -- 089: the window the counters cover (a month at most); period_start/period_end stay the paid period.
  'usage_period_start',prospectos_private.quota_window_start(e.starts_at,e.expires_at,now()),'usage_period_end',prospectos_private.quota_window_end(e.starts_at,e.expires_at,now()),
  'discovery_used',d,'discovery_limit',dl,'analysis_used',a,'analysis_limit',al,'ai_offer_used',o,'ai_offer_limit',ol)
  ||case when rl is not null then jsonb_build_object('ai_outreach_used',ru,'ai_outreach_limit',rl) else '{}'::jsonb end
  ||case when tm is not null then jsonb_build_object('team',true) else '{}'::jsonb end
  ||case when e.plan='TEAM' then jsonb_build_object('seats',e.seats) else '{}'::jsonb end;
end $$;
revoke all on function public.get_commercial_usage() from public,anon;
grant execute on function public.get_commercial_usage() to authenticated;

commit;
