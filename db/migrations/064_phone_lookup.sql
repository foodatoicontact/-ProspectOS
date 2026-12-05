-- 064 — Téléphone de l'entreprise (PR B2, owner decisions of 5 Dec. 2026).
-- « Afficher le téléphone » reads the company's official site (time 1) and, once the owner provides a key, Google Places
-- (time 2). The number itself is NEVER stored. This migration only adds what must outlive a request:
-- 1. public.phone_quota_daily — how many numbers an account was SHOWN today (Paris day). A click without a number costs
--    nothing. Limit decided here from the account's plan, never by the caller: 20 a day on a trial (or once access has
--    ended), 100 for an active paid plan (PAID, PRO, TEAM, ENTERPRISE) or INTERNAL. A team member counts on their own row
--    with the owner's plan. Rows older than 30 days are purged on the way.
--    public.phone_quota_status() and public.phone_quota_consume() (authenticated; the subject is auth.uid()).
-- 2. public.company_places — the Google place ID of a company (by SIREN), the only Google datum the terms allow to keep;
--    server only. public.google_places_daily + public.google_places_take(p_max) — the platform-wide daily ceiling of Google
--    calls (server only), so the bill stays within the free monthly allowance.
-- Nothing else is touched: no existing table, policy, entitlement, billing or evidence object changes.
-- Rollback: drop function public.phone_quota_status(), public.phone_quota_consume(), public.google_places_take(int),
--   prospectos_private.phone_quota_limit(uuid); drop table public.phone_quota_daily, public.company_places, public.google_places_daily.
begin;

create table if not exists public.phone_quota_daily (
 subject uuid not null references auth.users(id) on delete cascade,
 day date not null,
 shown int not null default 0 check(shown between 0 and 1000),
 primary key(subject,day)
);
alter table public.phone_quota_daily enable row level security;
revoke all on public.phone_quota_daily from public,anon,authenticated;

create or replace function prospectos_private.phone_quota_limit(p_user uuid) returns int
language plpgsql stable security definer set search_path='' as $$
declare subj uuid; e public.account_entitlements;
begin
 if p_user is null then return 0; end if;
 select p.subject into subj from prospectos_private.plan_subject(p_user) p;
 select * into e from public.account_entitlements where user_id=subj;
 if found and e.plan in ('PAID','PRO','TEAM','ENTERPRISE','INTERNAL') and coalesce(prospectos_private.access_open_for(p_user),false) then return 100; end if;
 return 20;
end $$;
revoke all on function prospectos_private.phone_quota_limit(uuid) from public,anon,authenticated;

create or replace function public.phone_quota_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Paris')::date; n int;
begin
 if u is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 select q.shown into n from public.phone_quota_daily q where q.subject=u and q.day=today;
 return jsonb_build_object('limit',prospectos_private.phone_quota_limit(u),'used',coalesce(n,0));
end $$;
revoke all on function public.phone_quota_status() from public,anon;
grant execute on function public.phone_quota_status() to authenticated;

-- Counts one number SHOWN; refuses (allowed=false) once the day's limit is reached, atomically.
create or replace function public.phone_quota_consume() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Paris')::date; lim int; n int;
begin
 if u is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 lim:=prospectos_private.phone_quota_limit(u);
 insert into public.phone_quota_daily as q(subject,day,shown) values(u,today,1)
  on conflict(subject,day) do update set shown=q.shown+1 where q.shown<lim
  returning q.shown into n;
 if random()<0.02 then delete from public.phone_quota_daily where day<today-30; end if;
 if n is null or n>lim then
  return jsonb_build_object('allowed',false,'limit',lim,'used',coalesce((select q.shown from public.phone_quota_daily q where q.subject=u and q.day=today),0));
 end if;
 return jsonb_build_object('allowed',true,'limit',lim,'used',n);
end $$;
revoke all on function public.phone_quota_consume() from public,anon;
grant execute on function public.phone_quota_consume() to authenticated;

create table if not exists public.company_places (
 siren text primary key check(siren ~ '^[0-9]{9}$'),
 place_id text not null check(length(place_id) between 1 and 300),
 checked_at timestamptz not null default now()
);
alter table public.company_places enable row level security;
revoke all on public.company_places from public,anon,authenticated;
-- The server reads and records place IDs with its privileged client (explicit, not left to default privileges).
grant select,insert,update on public.company_places to service_role;

create table if not exists public.google_places_daily (
 day date primary key,
 calls int not null default 0 check(calls>=0)
);
alter table public.google_places_daily enable row level security;
revoke all on public.google_places_daily from public,anon,authenticated;

-- One Google call taken from today's platform-wide ceiling (p_max), or refused.
create or replace function public.google_places_take(p_max int) returns boolean
language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Europe/Paris')::date; n int;
begin
 if p_max is null or p_max<1 or p_max>10000 then raise exception 'Invalid ceiling' using errcode='22023'; end if;
 insert into public.google_places_daily as g(day,calls) values(today,1)
  on conflict(day) do update set calls=g.calls+1 where g.calls<p_max
  returning g.calls into n;
 if random()<0.02 then delete from public.google_places_daily where day<today-60; end if;
 return n is not null;
end $$;
revoke all on function public.google_places_take(int) from public,anon,authenticated;
grant execute on function public.google_places_take(int) to service_role;

commit;
