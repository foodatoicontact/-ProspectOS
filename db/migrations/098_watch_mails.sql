-- 098 — Self-service watch: the e-mails after a subscription, each one sent once.
--
-- Owner request, 28 Dec. 2026. Until now nothing was sent when a watch was paid.
--  * to the customer, once per subscription: « Votre veille est active »;
--  * to the administrator: a new watch, a refused payment, a cancellation.
-- The e-mail to send is written HERE, in the transaction that changes the watch (a trigger on watch_subscriptions): an e-mail
-- is owed exactly when the change is true, and a sending that fails never touches the watch. The server then claims the
-- waiting e-mails, sends them, and says what happened (src/watch/outbox.ts):
--  * SENT                      done;
--  * RETRY                     refused before anything left: tried again later, for seven days, twelve times at most;
--  * UNCERTAIN, FAILED         the message may have left, or can never leave: NEVER sent again. The administrator reads it in the
--                              cockpit (public.record_collect_failure, 056).
-- An e-mail claimed and never answered for (the server stopped in between) becomes UNCERTAIN after ten minutes, never PENDING.
-- No address, name or text is stored: the row holds the watch and the kind; everything else is read when it is sent.
-- Nothing else changes: no existing table, column, function or right; nothing about payments, access or the Monday list. A watch
-- activated before this migration owes nothing.
--
-- Rollback:
--   drop trigger if exists watch_subscriptions_mail on public.watch_subscriptions;
--   drop function if exists prospectos_private.watch_mail_owed(), public.claim_watch_mails(int), public.finish_watch_mail(bigint,text,text,int), prospectos_private.watch_mail_lost(text);
--   drop table if exists prospectos_private.watch_mails;
begin;

create table if not exists prospectos_private.watch_mails (
 id bigint generated always as identity primary key,
 watch_id uuid not null references public.watch_subscriptions(id) on delete cascade,
 kind text not null check (kind in ('CUSTOMER_ACTIVE','ADMIN_NEW','ADMIN_PAYMENT_FAILED','ADMIN_CANCELED')),
 -- What this e-mail is about, once: a replayed or doubled Stripe event never owes a second one.
 once_key text not null unique,
 status text not null default 'PENDING' check (status in ('PENDING','SENDING','SENT','UNCERTAIN','FAILED')),
 attempts int not null default 0,
 next_try_at timestamptz not null default now(),
 claimed_at timestamptz,
 sent_at timestamptz,
 last_code text check (last_code is null or last_code ~ '^[A-Z0-9_]{2,60}$'),
 created_at timestamptz not null default now(),
 check ((status='SENT')=(sent_at is not null))
);
create index if not exists watch_mails_waiting on prospectos_private.watch_mails(next_try_at) where status in ('PENDING','SENDING');
alter table prospectos_private.watch_mails enable row level security;
revoke all on prospectos_private.watch_mails from public,anon,authenticated,service_role;

create or replace function prospectos_private.watch_mail_owed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='ACTIVE' and old.status='PENDING' then
  insert into prospectos_private.watch_mails(watch_id,kind,once_key) values
   (new.id,'CUSTOMER_ACTIVE','customer_active:'||new.id),(new.id,'ADMIN_NEW','admin_new:'||new.id) on conflict (once_key) do nothing;
 end if;
 -- One alert per unpaid period: Stripe tries the card again several times for the same one.
 if new.status='PAST_DUE' and old.status='ACTIVE' then
  insert into prospectos_private.watch_mails(watch_id,kind,once_key)
  values (new.id,'ADMIN_PAYMENT_FAILED','admin_payment_failed:'||new.id||':'||coalesce(to_char(new.current_period_end at time zone 'UTC','YYYY-MM-DD'),'-'))
  on conflict (once_key) do nothing;
 end if;
 -- A cancellation is announced once: when it is asked for (end of the paid period), or when the watch ends at once.
 if old.status in ('ACTIVE','PAST_DUE') and not old.cancel_at_period_end and (new.cancel_at_period_end or new.status='CANCELED') then
  insert into prospectos_private.watch_mails(watch_id,kind,once_key)
  values (new.id,'ADMIN_CANCELED','admin_canceled:'||new.id||':'||coalesce(to_char(new.current_period_end at time zone 'UTC','YYYY-MM-DD'),'-'))
  on conflict (once_key) do nothing;
 end if;
 return null;
end $$;
revoke all on function prospectos_private.watch_mail_owed() from public,anon,authenticated;
drop trigger if exists watch_subscriptions_mail on public.watch_subscriptions;
create trigger watch_subscriptions_mail after update of status,cancel_at_period_end on public.watch_subscriptions
 for each row execute function prospectos_private.watch_mail_owed();

-- The e-mails to send now, each given to one caller only. The customer's one leaves only while the watch is active.
create or replace function public.claim_watch_mails(p_limit int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rows jsonb;gone record;
begin
 for gone in update prospectos_private.watch_mails m set status=case when m.status='SENDING' then 'UNCERTAIN' else 'FAILED' end,last_code=case when m.status='SENDING' then 'NO_ANSWER' else coalesce(m.last_code,'TOO_OLD') end
  where (m.status='SENDING' and m.claimed_at<now()-interval '10 minutes') or (m.status='PENDING' and m.created_at<now()-interval '7 days')
  returning m.kind loop
  perform prospectos_private.watch_mail_lost(gone.kind);
 end loop;
 with due as (
  select m.id from prospectos_private.watch_mails m join public.watch_subscriptions s on s.id=m.watch_id
  where m.status='PENDING' and m.next_try_at<=now() and (m.kind<>'CUSTOMER_ACTIVE' or s.status='ACTIVE')
  order by m.id limit greatest(1,least(coalesce(p_limit,10),20)) for update of m skip locked
 ), taken as (
  update prospectos_private.watch_mails m set status='SENDING',claimed_at=now(),attempts=m.attempts+1 from due where m.id=due.id returning m.id,m.kind,m.watch_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'kind',t.kind,'owner_user_id',s.owner_user_id,'subscription_id',s.stripe_subscription_id,
  'scope',s.scope,'regions',to_jsonb(s.regions),'trade_key',s.trade_key,'interval',s.billing_interval,'status',s.status,
  'first_delivery_on',s.first_delivery_on,'current_period_end',s.current_period_end,'cancel_at_period_end',s.cancel_at_period_end) order by t.id),'[]')
 into rows from taken t join public.watch_subscriptions s on s.id=t.watch_id;
 return rows;
end $$;

-- What happened to a claimed e-mail. Only the caller that holds it (SENDING) can answer, once.
create or replace function public.finish_watch_mail(p_id bigint,p_result text,p_code text,p_retry_seconds int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m prospectos_private.watch_mails;next_status text;
begin
 if p_result not in ('SENT','RETRY','FAILED','UNCERTAIN') or (p_code is not null and p_code !~ '^[A-Z0-9_]{2,60}$') then
  raise exception 'Invalid mail result' using errcode='22023'; end if;
 select * into m from prospectos_private.watch_mails where id=p_id and status='SENDING' for update;
 if not found then return jsonb_build_object('outcome','not_held'); end if;
 next_status:=case when p_result<>'RETRY' then p_result when m.attempts>=12 then 'FAILED' else 'PENDING' end;
 update prospectos_private.watch_mails set status=next_status,last_code=p_code,sent_at=case when next_status='SENT' then now() end,
  next_try_at=case when next_status='PENDING' then now()+make_interval(secs=>greatest(60,least(coalesce(p_retry_seconds,900),86400))) else next_try_at end
 where id=m.id;
 if next_status in ('FAILED','UNCERTAIN') then perform prospectos_private.watch_mail_lost(m.kind); end if;
 return jsonb_build_object('outcome','recorded','status',next_status);
end $$;

-- An e-mail that will not be sent again: one line a day in the administrator's cockpit, the customer's one apart.
create or replace function prospectos_private.watch_mail_lost(p_kind text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.record_collect_failure(case when p_kind='CUSTOMER_ACTIVE' then 'watch-mail-customer' else 'watch-mail-admin' end,
  case when p_kind='CUSTOMER_ACTIVE' then 'WATCH_MAIL_CUSTOMER' else 'WATCH_MAIL_ADMIN' end);
end $$;

revoke all on function prospectos_private.watch_mail_lost(text),public.claim_watch_mails(int),public.finish_watch_mail(bigint,text,text,int) from public,anon,authenticated;
grant execute on function public.claim_watch_mails(int),public.finish_watch_mail(bigint,text,text,int) to service_role;

commit;
