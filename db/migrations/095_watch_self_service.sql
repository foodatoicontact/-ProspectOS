-- 095 — Veille en libre-service (owner decisions, 12-14 Dec. 2026; docs/WATCH_SELF_SERVICE.md).
--
-- A customer can subscribe to the weekly company watch by themselves (Stripe Checkout), without a quote: one region,
-- additional regions, or the whole of France, monthly or annual. Without exclusivity (exclusivity stays quote-only, 043),
-- at most 50 companies per region and per week (150 for the whole of France), sorted by priority; no minimum promised.
--
--  * public.watch_subscriptions: one per organization at a time. The regions and the trade are stored HERE, by the
--    server, before the payment (status PENDING): the webhook only ever activates what the database already holds, and
--    checks that the number of regions paid for is the number stored. A watch never grants a Solo/Pro/Équipe plan.
--  * public.watch_deliveries: the Monday list. While VEILLE_DELIVERY_DIRECT is absent (owner decision: the first
--    weeks), it is prepared as TO_VALIDATE and nothing reaches the customer until the administrator clicks
--    « Valider l'envoi » (admin_validate_watch_delivery). The customer reads only SENT deliveries (RLS).
--  * Money safety (review of 21 Dec. 2026): an earlier unpaid choice stays payable (an old Stripe tab still activates what it
--    sold); a payment that activates nothing is announced to the administrator (record_watch_payment_issue); a suspension or
--    an end is applied whatever the lines; a canceled watch never comes back; an account whose watch still renews cannot be
--    deleted (delete_own_account: body of 018, plus the watch check).
--  * Rules unchanged: exclusion 068 (opposition, sole traders, closed companies — company_cache), events still ACTIVE,
--    no person's name, phone or e-mail stored (a delivery item is a company: SIREN, legal name, activity, place, event).
--
-- Rollback: restore delete_own_account from 018, drop the functions below, then drop table public.watch_deliveries, public.watch_subscriptions and
-- prospectos_private.watch_stripe_events (no other object depends on them).
begin;

create table if not exists public.watch_subscriptions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 owner_user_id uuid not null,
 scope text not null check (scope in ('REGIONS','FRANCE')),
 regions text[] not null default '{}' check (cardinality(regions)<=18 and array_to_string(regions,',') ~ '^((\d{2}),)*(\d{2})?$'),
 trade_key text not null check (trade_key ~ '^[a-z0-9-]{1,40}$'),
 billing_interval text not null check (billing_interval in ('month','year')),
 status text not null default 'PENDING' check (status in ('PENDING','ACTIVE','PAST_DUE','CANCELED')),
 stripe_customer_id text check (stripe_customer_id is null or stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
 stripe_subscription_id text unique check (stripe_subscription_id is null or stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
 current_period_end timestamptz,
 cancel_at_period_end boolean not null default false,
 first_delivery_on date,
 created_at timestamptz not null default now(),
 activated_at timestamptz,
 canceled_at timestamptz,
 check ((scope='FRANCE')=(cardinality(regions)=0)),
 check (status='PENDING' or stripe_subscription_id is not null)
);
-- One live watch per organization (a canceled one, or an abandoned PENDING one replaced, does not count).
create unique index if not exists watch_subscriptions_one_live on public.watch_subscriptions(organization_id)
 where status in ('ACTIVE','PAST_DUE');
create index if not exists watch_subscriptions_org on public.watch_subscriptions(organization_id);

create table if not exists public.watch_deliveries (
 id uuid primary key default gen_random_uuid(),
 subscription_id uuid not null references public.watch_subscriptions(id) on delete cascade,
 week_start date not null check (extract(isodow from week_start)=1),
 status text not null check (status in ('TO_VALIDATE','SENT')),
 items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items)<=900),
 item_count int generated always as (jsonb_array_length(items)) stored,
 prepared_at timestamptz not null default now(),
 validated_at timestamptz,
 validated_by uuid,
 sent_at timestamptz,
 reminded_at timestamptz,
 unique (subscription_id,week_start),
 check ((status='SENT')=(sent_at is not null))
);

create table if not exists prospectos_private.watch_stripe_events (
 event_id text primary key check (event_id ~ '^evt_[A-Za-z0-9]+$'),
 subscription_id text not null,
 received_at timestamptz not null default now()
);

alter table public.watch_subscriptions enable row level security;
alter table public.watch_deliveries enable row level security;
revoke all on public.watch_subscriptions, public.watch_deliveries from anon, authenticated;
grant select on public.watch_subscriptions, public.watch_deliveries to authenticated;
drop policy if exists watch_subscriptions_member_read on public.watch_subscriptions;
create policy watch_subscriptions_member_read on public.watch_subscriptions for select to authenticated
 using (prospectos_private.is_member(organization_id) or prospectos_private.is_internal_admin());
drop policy if exists watch_deliveries_member_read on public.watch_deliveries;
-- The customer reads a delivery only once it is SENT; the administrator reads them all.
create policy watch_deliveries_member_read on public.watch_deliveries for select to authenticated
 using (prospectos_private.is_internal_admin() or (status='SENT' and exists (select 1 from public.watch_subscriptions s
  where s.id=subscription_id and prospectos_private.is_member(s.organization_id))));

-- 1. Before the payment: the caller records WHAT they are about to pay for (their own organization only).
create or replace function public.create_watch_intent(p_organization_id uuid,p_scope text,p_regions text[],p_trade_key text,p_interval text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();r public.watch_subscriptions;
begin
 if uid is null or p_organization_id is null or not prospectos_private.is_member(p_organization_id) then
  raise exception 'Organization access required' using errcode='42501'; end if;
 if p_scope not in ('REGIONS','FRANCE') or p_interval not in ('month','year') or p_trade_key !~ '^[a-z0-9-]{1,40}$' then
  raise exception 'Invalid watch request' using errcode='22023'; end if;
 if p_scope='REGIONS' and (p_regions is null or cardinality(p_regions) not between 1 and 18
   or (select count(distinct x) from unnest(p_regions) x)<>cardinality(p_regions)) then
  raise exception 'Invalid regions' using errcode='22023'; end if;
 if exists (select 1 from public.watch_subscriptions s where s.organization_id=p_organization_id and s.status in ('ACTIVE','PAST_DUE')) then
  raise exception 'watch_exists' using errcode='P0001'; end if;
 -- An earlier unpaid intent is KEPT while its Stripe page can still be paid (it expires within the hour): a payment made
 -- from an older tab activates what that tab sold. Only intents older than 2 days that Stripe never confirmed are removed.
 delete from public.watch_subscriptions s where s.organization_id=p_organization_id and s.status='PENDING'
  and s.stripe_subscription_id is null and s.created_at<now()-interval '2 days';
 insert into public.watch_subscriptions(organization_id,owner_user_id,scope,regions,trade_key,billing_interval)
 values (p_organization_id,uid,p_scope,case when p_scope='FRANCE' then '{}'::text[] else (select array_agg(x order by x) from unnest(p_regions) x) end,
  p_trade_key,p_interval) returning * into r;
 return jsonb_build_object('id',r.id,'scope',r.scope,'regions',to_jsonb(r.regions),'interval',r.billing_interval);
end $$;
revoke all on function public.create_watch_intent(uuid,text,text[],text,text) from public,anon;
grant execute on function public.create_watch_intent(uuid,text,text[],text,text) to authenticated;

-- 2. The webhook (server only): applies Stripe's current state to the watch it already holds. Idempotent per event: an
--    event is recorded only once it has been handled, so a refused one can be replayed after a correction.
--    p_region_count / p_france: what Stripe bills. An activation is refused unless it is exactly what was stored before the
--    payment; a suspension or an end (past due, unpaid, canceled) always applies — a delivery is never free by accident.
create or replace function public.apply_watch_subscription(p_watch_id uuid,p_event_id text,p_subscription_id text,p_customer_id text,
 p_status text,p_interval text,p_france boolean,p_region_count int,p_period_end timestamptz,p_cancel_at_period_end boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare w public.watch_subscriptions;next_status text;stops boolean:=p_status in ('past_due','unpaid','canceled','incomplete_expired');
begin
 select * into w from public.watch_subscriptions where id=p_watch_id for update;
 if not found then return jsonb_build_object('outcome','unknown_watch'); end if;
 if exists (select 1 from prospectos_private.watch_stripe_events e where e.event_id=p_event_id) then return jsonb_build_object('outcome','duplicate'); end if;
 if w.stripe_subscription_id is not null and w.stripe_subscription_id<>p_subscription_id then return jsonb_build_object('outcome','other_subscription'); end if;
 -- Stripe never revives a canceled subscription: a late event read before the end changes nothing.
 if w.status='CANCELED' then return jsonb_build_object('outcome','already_canceled'); end if;
 if not stops then
  if (w.scope='FRANCE')<>coalesce(p_france,false) or (w.scope='REGIONS' and cardinality(w.regions) is distinct from p_region_count) then
   return jsonb_build_object('outcome','scope_mismatch'); end if;
  if p_interval is null or p_interval not in ('month','year') then return jsonb_build_object('outcome','invalid_interval'); end if;
 end if;
 next_status:=case when p_status in ('active','trialing') then 'ACTIVE' when p_status in ('past_due','unpaid') then 'PAST_DUE'
  when p_status in ('canceled','incomplete_expired') then 'CANCELED' else w.status end;
 -- A PENDING watch whose checkout never completed stays PENDING (incomplete): nothing is delivered.
 if w.status='PENDING' and next_status not in ('ACTIVE','CANCELED') then next_status:='PENDING'; end if;
 if next_status='ACTIVE' and w.status<>'ACTIVE' and exists (select 1 from public.watch_subscriptions s
   where s.organization_id=w.organization_id and s.id<>w.id and s.status in ('ACTIVE','PAST_DUE')) then
  return jsonb_build_object('outcome','watch_exists'); end if;
 insert into prospectos_private.watch_stripe_events(event_id,subscription_id) values (p_event_id,p_subscription_id) on conflict do nothing;
 update public.watch_subscriptions set stripe_subscription_id=p_subscription_id,stripe_customer_id=p_customer_id,status=next_status,
  billing_interval=case when p_interval in ('month','year') then p_interval else billing_interval end,
  current_period_end=coalesce(p_period_end,current_period_end),cancel_at_period_end=coalesce(p_cancel_at_period_end,false),
  activated_at=case when next_status='ACTIVE' and activated_at is null then now() else activated_at end,
  -- First delivery: the Monday after activation (Paris).
  first_delivery_on=case when next_status='ACTIVE' and first_delivery_on is null
   then ((now() at time zone 'Europe/Paris')::date+(8-extract(isodow from (now() at time zone 'Europe/Paris')::date))::int) else first_delivery_on end,
  canceled_at=case when next_status='CANCELED' and canceled_at is null then now() else canceled_at end
 where id=w.id;
 return jsonb_build_object('outcome','applied','status',next_status);
end $$;
revoke all on function public.apply_watch_subscription(uuid,text,text,text,text,text,boolean,int,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.apply_watch_subscription(uuid,text,text,text,text,text,boolean,int,timestamptz,boolean) to service_role;

-- A subscription Stripe bills and that activates nothing (unknown or second watch, unexpected lines): one line per
-- subscription and day in the administrator's cockpit, with the push of a failed payment. Never a customer message.
create or replace function public.record_watch_payment_issue(p_subscription_id text,p_watch_id uuid,p_outcome text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d date:=(now() at time zone 'Europe/Paris')::date;w public.watch_subscriptions;v bigint;
begin
 if coalesce(p_subscription_id,'') !~ '^sub_[A-Za-z0-9]{1,80}$' or coalesce(p_outcome,'') !~ '^[a-z_]{2,40}$' then
  raise exception 'Invalid payment issue' using errcode='22023'; end if;
 select * into w from public.watch_subscriptions where id=p_watch_id;
 v:=prospectos_private.admin_emit('PAYMENT_FAILED',now(),w.organization_id,w.owner_user_id,'cron',p_subscription_id,
  jsonb_build_object('code','WATCH_NOT_ACTIVATED','reason',p_outcome),'watch_not_activated:'||p_subscription_id||':'||d,true);
 return jsonb_build_object('recorded',v is not null);
end $$;
revoke all on function public.record_watch_payment_issue(text,uuid,text) from public,anon,authenticated;
grant execute on function public.record_watch_payment_issue(text,uuid,text) to service_role;

-- 3. The Monday job (server only): the watches to deliver this week, and the candidates of one of them.
create or replace function public.watches_to_deliver(p_week_start date) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'organization_id',s.organization_id,'owner_user_id',s.owner_user_id,'scope',s.scope,
  'regions',to_jsonb(s.regions),'trade_key',s.trade_key) order by s.created_at),'[]')
 from public.watch_subscriptions s
 where s.status='ACTIVE' and s.first_delivery_on<=p_week_start
  and not exists (select 1 from public.watch_deliveries d where d.subscription_id=s.id and d.week_start=p_week_start);
$$;
revoke all on function public.watches_to_deliver(date) from public,anon,authenticated;
grant execute on function public.watches_to_deliver(date) to service_role;

-- Candidates: events of the zone and the trade's event kinds since p_since, companies of the trade's targets (NAF
-- prefixes), exclusion 068, never a company already delivered by this watch. Ordered by priority: event kind (068 order),
-- a probable domiciliation or a group move last (073, 086 — never excluded, explained), most recent first, larger first.
create or replace function public.watch_candidates(p_watch_id uuid,p_departments text[],p_kinds text[],p_naf_prefixes text[],p_since date,p_limit int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rows jsonb;
begin
 if p_limit is null or p_limit<1 or p_limit>900 or p_since is null or cardinality(p_departments)<1 then
  raise exception 'Invalid candidates request' using errcode='22023'; end if;
 with ev as (
  select e.* from public.public_events e
  where e.published_on>=p_since and e.kind=any(p_kinds) and e.status='ACTIVE'
 ), cand as (
  select distinct on (ev.siren) ev.siren,ev.id event_id,ev.kind,ev.published_on,ev.source_url,ev.activity,
   coalesce(ev.department,c.department) department,coalesce(ev.commune,c.commune) commune,c.name,c.naf,c.employee_band,
   prospectos_private.lead_kind_rank(ev.kind) kind_rank,
   case when ev.kind='TRANSFERT_SIEGE' and prospectos_private.group_transfer(ev.id) then 'GROUP'
    when ev.kind in ('TRANSFERT_SIEGE','CREATION') and prospectos_private.domiciliation_probable(ev.address_key,ev.published_on) then 'DOMICILIATION' end address_flag
  from ev join public.company_cache c on c.siren=ev.siren
  where c.active and not c.individual and not c.opposition and coalesce(ev.department,c.department)=any(p_departments)
   and (cardinality(p_naf_prefixes)=0 or exists (select 1 from unnest(p_naf_prefixes) n where c.naf like n||'%'))
   and not exists (select 1 from public.watch_deliveries d, jsonb_array_elements(d.items) it
    where d.subscription_id=p_watch_id and it->>'siren'=ev.siren)
  order by ev.siren,prospectos_private.lead_kind_rank(ev.kind),ev.published_on desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('siren',x.siren,'event_id',x.event_id,'kind',x.kind,'event_on',x.published_on,'source_url',x.source_url,
   'name',x.name,'naf',x.naf,'employee_band',x.employee_band,'department',x.department,'commune',x.commune,'activity',x.activity,'address_flag',x.address_flag)
   order by x.address_flag is not null,x.kind_rank,x.published_on desc,nullif(x.employee_band,'NN') desc nulls last,x.siren),'[]')
 into rows from (select * from cand order by address_flag is not null,kind_rank,published_on desc,nullif(employee_band,'NN') desc nulls last,siren limit p_limit) x;
 return rows;
end $$;
revoke all on function public.watch_candidates(uuid,text[],text[],text[],date,int) from public,anon,authenticated;
grant execute on function public.watch_candidates(uuid,text[],text[],text[],date,int) to service_role;

-- The Monday list, once per watch and week. p_direct: only when VEILLE_DELIVERY_DIRECT=true (absent: always TO_VALIDATE).
create or replace function public.prepare_watch_delivery(p_watch_id uuid,p_week_start date,p_items jsonb,p_direct boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.watch_deliveries;
begin
 if extract(isodow from p_week_start)<>1 or jsonb_typeof(p_items)<>'array' then raise exception 'Invalid delivery' using errcode='22023'; end if;
 insert into public.watch_deliveries(subscription_id,week_start,status,items,validated_at,sent_at)
 select s.id,p_week_start,case when p_direct then 'SENT' else 'TO_VALIDATE' end,p_items,
  case when p_direct then now() end,case when p_direct then now() end
 from public.watch_subscriptions s where s.id=p_watch_id and s.status='ACTIVE'
 on conflict (subscription_id,week_start) do nothing returning * into d;
 if d.id is null then return jsonb_build_object('outcome','exists_or_inactive'); end if;
 return jsonb_build_object('outcome','prepared','id',d.id,'status',d.status,'count',d.item_count);
end $$;
revoke all on function public.prepare_watch_delivery(uuid,date,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.prepare_watch_delivery(uuid,date,jsonb,boolean) to service_role;

-- The 12:00 reminder (server only): deliveries still to validate, each claimed once.
create or replace function public.claim_watch_reminders(p_week_start date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rows jsonb;
begin
 with c as (update public.watch_deliveries set reminded_at=now() where status='TO_VALIDATE' and week_start=p_week_start and reminded_at is null returning id,item_count)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'count',item_count)),'[]') into rows from c;
 return rows;
end $$;
revoke all on function public.claim_watch_reminders(date) from public,anon,authenticated;
grant execute on function public.claim_watch_reminders(date) to service_role;

-- 4. The administrator: the deliveries to check, and « Valider l'envoi ». The e-mail to the customer is sent by the
--    server after this returns; the customer reads the delivery in the app as soon as it is SENT.
create or replace function public.admin_watch_deliveries() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'week_start',d.week_start,'status',d.status,'count',d.item_count,'items',d.items,
   'prepared_at',d.prepared_at,'validated_at',d.validated_at,'reminded_at',d.reminded_at,'organization',o.name,'scope',s.scope,
   'regions',to_jsonb(s.regions),'trade_key',s.trade_key) order by d.status desc,d.week_start desc,o.name)
  from public.watch_deliveries d join public.watch_subscriptions s on s.id=d.subscription_id join public.organizations o on o.id=s.organization_id
  where d.week_start>=current_date-56),'[]');
end $$;
revoke all on function public.admin_watch_deliveries() from public,anon;
grant execute on function public.admin_watch_deliveries() to authenticated;

create or replace function public.admin_validate_watch_delivery(p_delivery_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d public.watch_deliveries;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 update public.watch_deliveries set status='SENT',validated_at=now(),validated_by=auth.uid(),sent_at=now()
 where id=p_delivery_id and status='TO_VALIDATE' returning * into d;
 if d.id is null then raise exception 'delivery_not_to_validate' using errcode='P0001'; end if;
 return jsonb_build_object('id',d.id,'subscription_id',d.subscription_id,'week_start',d.week_start,'count',d.item_count,
  'owner_user_id',(select s.owner_user_id from public.watch_subscriptions s where s.id=d.subscription_id));
end $$;
revoke all on function public.admin_validate_watch_delivery(uuid) from public,anon;
grant execute on function public.admin_validate_watch_delivery(uuid) to authenticated;

-- 5. Account deletion: body of 018, plus the watch check — otherwise Stripe would keep charging a deleted account.
create or replace function public.delete_own_account() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); blocked jsonb := '[]'::jsonb; m record; other_owners int; other_members int; biz_count int;
begin
 if actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if exists(select 1 from prospectos_private.billing_accounts where user_id=actor and not cancel_at_period_end
           and subscription_status in ('active','trialing','past_due','unpaid','incomplete','paused')) then
  raise exception 'active_subscription_blocked' using errcode='P0001';
 end if;
 -- Migration 095: a self-service watch this account pays for, still renewing (or a payment being confirmed).
 if exists(select 1 from public.watch_subscriptions where owner_user_id=actor and stripe_subscription_id is not null
           and (status='PENDING' or (status in ('ACTIVE','PAST_DUE') and not cancel_at_period_end))) then
  raise exception 'active_subscription_blocked' using errcode='P0001';
 end if;
 for m in select organization_id, role from public.memberships where user_id=actor loop
  if m.role='owner' then
   select count(*) into other_owners from public.memberships where organization_id=m.organization_id and role='owner' and user_id<>actor;
   if other_owners=0 then
    select count(*) into other_members from public.memberships where organization_id=m.organization_id and user_id<>actor;
    select count(*) into biz_count from public.projects where organization_id=m.organization_id;
    if other_members>0 or biz_count>0 then blocked := blocked || jsonb_build_array(m.organization_id); end if;
   end if;
  end if;
 end loop;
 if jsonb_array_length(blocked)>0 then
  raise exception 'last_owner_blocked' using errcode='P0001', detail=blocked::text;
 end if;
 delete from prospectos_private.offer_analyses where user_id=actor;
 delete from public.memberships where user_id=actor;
 update public.account_entitlements set status='REVOKED',updated_at=now() where user_id=actor and plan='BETA' and status<>'REVOKED';
 return jsonb_build_object('memberships_removed', true);
end $$;
revoke all on function public.delete_own_account() from public,anon;
grant execute on function public.delete_own_account() to authenticated;

commit;
