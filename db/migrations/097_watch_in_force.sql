-- 097 — Self-service watch: no list during an unpaid period, none once a scheduled end has passed.
--
-- Owner decision, 23 Dec. 2026 (before production). Two gaps in 095, found by the tests asked for:
--  * a list prepared on Monday morning could still be validated, and sent, after a payment refused later in the day;
--  * a watch whose cancellation is scheduled stays ACTIVE until Stripe's confirmation: when that event is late or lost, the
--    list was prepared and sent after the end of the paid period.
-- One rule, read by the four functions of the Monday list: a watch is in force when it is ACTIVE and its scheduled end, if
-- any, has not passed. A renewal whose confirmation is late is not an end: a paying customer is not cut off.
-- Nothing else changes: no table, no column, no row rewritten, no right widened, nothing about payments or plans.
--
-- Rollback: put back watches_to_deliver, prepare_watch_delivery, claim_watch_reminders and admin_validate_watch_delivery
-- from 095, then: drop function prospectos_private.watch_in_force(public.watch_subscriptions);
begin;

create or replace function prospectos_private.watch_in_force(w public.watch_subscriptions) returns boolean
language sql stable set search_path='' as $$
 select w.status='ACTIVE' and not (w.cancel_at_period_end and w.current_period_end is not null and w.current_period_end<=now());
$$;
revoke all on function prospectos_private.watch_in_force(public.watch_subscriptions) from public,anon,authenticated;

create or replace function public.watches_to_deliver(p_week_start date) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'organization_id',s.organization_id,'owner_user_id',s.owner_user_id,'scope',s.scope,
  'regions',to_jsonb(s.regions),'trade_key',s.trade_key) order by s.created_at),'[]')
 from public.watch_subscriptions s
 where prospectos_private.watch_in_force(s) and s.first_delivery_on<=p_week_start
  and not exists (select 1 from public.watch_deliveries d where d.subscription_id=s.id and d.week_start=p_week_start);
$$;
revoke all on function public.watches_to_deliver(date) from public,anon,authenticated;
grant execute on function public.watches_to_deliver(date) to service_role;

create or replace function public.prepare_watch_delivery(p_watch_id uuid,p_week_start date,p_items jsonb,p_direct boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.watch_deliveries;
begin
 if extract(isodow from p_week_start)<>1 or jsonb_typeof(p_items)<>'array' then raise exception 'Invalid delivery' using errcode='22023'; end if;
 insert into public.watch_deliveries(subscription_id,week_start,status,items,validated_at,sent_at)
 select s.id,p_week_start,case when p_direct then 'SENT' else 'TO_VALIDATE' end,p_items,
  case when p_direct then now() end,case when p_direct then now() end
 from public.watch_subscriptions s where s.id=p_watch_id and prospectos_private.watch_in_force(s)
 on conflict (subscription_id,week_start) do nothing returning * into d;
 if d.id is null then return jsonb_build_object('outcome','exists_or_inactive'); end if;
 return jsonb_build_object('outcome','prepared','id',d.id,'status',d.status,'count',d.item_count);
end $$;
revoke all on function public.prepare_watch_delivery(uuid,date,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.prepare_watch_delivery(uuid,date,jsonb,boolean) to service_role;

-- The reminder of noon: only the lists that may be sent.
create or replace function public.claim_watch_reminders(p_week_start date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rows jsonb;
begin
 with c as (update public.watch_deliveries d set reminded_at=now() where d.status='TO_VALIDATE' and d.week_start=p_week_start and d.reminded_at is null
   and exists (select 1 from public.watch_subscriptions s where s.id=d.subscription_id and prospectos_private.watch_in_force(s)) returning d.id,d.item_count)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'count',item_count)),'[]') into rows from c;
 return rows;
end $$;
revoke all on function public.claim_watch_reminders(date) from public,anon,authenticated;
grant execute on function public.claim_watch_reminders(date) to service_role;

-- « Valider l'envoi »: refused while the watch is not in force; the list stays TO_VALIDATE and can leave once it is paid.
create or replace function public.admin_validate_watch_delivery(p_delivery_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d public.watch_deliveries;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if exists (select 1 from public.watch_deliveries x join public.watch_subscriptions s on s.id=x.subscription_id
   where x.id=p_delivery_id and x.status='TO_VALIDATE' and not prospectos_private.watch_in_force(s)) then
  raise exception 'watch_not_in_force' using errcode='P0001'; end if;
 update public.watch_deliveries set status='SENT',validated_at=now(),validated_by=auth.uid(),sent_at=now()
 where id=p_delivery_id and status='TO_VALIDATE' returning * into d;
 if d.id is null then raise exception 'delivery_not_to_validate' using errcode='P0001'; end if;
 return jsonb_build_object('id',d.id,'subscription_id',d.subscription_id,'week_start',d.week_start,'count',d.item_count,
  'owner_user_id',(select s.owner_user_id from public.watch_subscriptions s where s.id=d.subscription_id));
end $$;
revoke all on function public.admin_validate_watch_delivery(uuid) from public,anon;
grant execute on function public.admin_validate_watch_delivery(uuid) to authenticated;

commit;
