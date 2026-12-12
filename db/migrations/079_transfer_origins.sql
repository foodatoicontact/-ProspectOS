-- 079 — The former head office of a move (owner decisions, 7 and 12 Dec. 2026, plan B).
--
-- A BODACC notice of a head-office move publishes the NEW address only. The former one is read, once per move, by the
-- server (src/transfer-origin), in this order — never a guess:
--   1. BODACC_HISTORY: the notices of the same SIREN on the official BODACC API, published BEFORE the move: the head-office
--      address (adresseSiegeSocial, never an establishment's address) of the most recent one whose head office differs
--      from the new one;
--   2. REGISTRY_CLOSED_HEAD_OFFICE, only when 1 found nothing and the register answers: the establishment the register
--      marks as the FORMER head office (ancien_siege), closed — never any other establishment;
--   3. otherwise NOT_FOUND: the card and the email say « a transféré son siège à … », nothing more.
-- Only the commune, its postal code and department are kept (never the street), with the notice it comes from.
-- The answer is stored ONCE per move and never asked again (insert only, never updated).
--
-- 1. public.transfer_origins: one row per head-office move (public_events, kind TRANSFERT_SIEGE). Public data, read by the
--    server only (RLS on, no policy, no grant to a browser role), like public_events (045).
-- 2. public.transfer_origins_todo(limit, days): the moves still to look up — only those a watched project's notice cites
--    (a signal of a project with a watch profile), the most recent first. Server only.
-- 3. public.save_transfer_origins(rows): stores the answers, insert only (an existing row is never changed). Server only.
-- 4. public.transfer_origins(notice ids): the former and the new place of the moves a member's notices cite — nothing for a
--    notice no signal of the caller's organizations cites; the server (service role) reads any.
-- Nothing else changes: no existing table, row, policy, evidence, billing or entitlement object.
-- Rollback: drop function public.transfer_origins(text[]), public.save_transfer_origins(jsonb),
--   public.transfer_origins_todo(int,int); drop table public.transfer_origins.
begin;

create table if not exists public.transfer_origins (
 public_event_id bigint primary key references public.public_events(id) on delete cascade,
 siren text not null check (siren ~ '^\d{9}$'),
 status text not null check (status in ('FOUND','NOT_FOUND')),
 source text check (source in ('BODACC_HISTORY','REGISTRY_CLOSED_HEAD_OFFICE')),
 commune text check (length(commune) between 1 and 120),
 postal_code text check (postal_code ~ '^\d{5}$'),
 department text check (department ~ '^(\d{2,3}|2[AB])$'),
 source_notice_id text check (source_notice_id ~ '^[A-Z]{1,2}\d{6,14}$'),
 source_url text check (source_url ~ '^https://' and length(source_url)<=500),
 source_published_on date,
 looked_up_at timestamptz not null default now(),
 check ((status='FOUND' and source is not null and commune is not null and postal_code is not null and source_url is not null)
     or (status='NOT_FOUND' and source is null and commune is null and postal_code is null and department is null
         and source_notice_id is null and source_url is null and source_published_on is null)),
 check (source is distinct from 'BODACC_HISTORY' or (source_notice_id is not null and source_published_on is not null))
);
alter table public.transfer_origins enable row level security;
revoke all on public.transfer_origins from public,anon,authenticated;

-- Insert only: a stored answer is never changed nor removed (except with its move, by the cascade of the retention).
create or replace function prospectos_private.transfer_origins_insert_only() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 raise exception 'transfer_origins_insert_only' using errcode='P0001';
end $$;
revoke all on function prospectos_private.transfer_origins_insert_only() from public,anon,authenticated;
drop trigger if exists transfer_origins_insert_only on public.transfer_origins;
create trigger transfer_origins_insert_only before update on public.transfer_origins
 for each row execute function prospectos_private.transfer_origins_insert_only();

-- The BODACC id of a notice, as the signals' links carry it (…/annonce/detail/…id:B202602299789…).
create or replace function prospectos_private.notice_id_of(p_url text) returns text
language sql immutable set search_path='' as $$
 select substring(coalesce(p_url,'') from 'id:([A-Z]{1,2}[0-9]{6,14})')
$$;
revoke all on function prospectos_private.notice_id_of(text) from public,anon,authenticated;

create or replace function public.transfer_origins_todo(p_limit int,p_days int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_limit is null or p_limit<1 or p_limit>200 or p_days is null or p_days<1 or p_days>90 then
  raise exception 'transfer_origins_todo_invalid' using errcode='22023'; end if;
 return coalesce((select jsonb_agg(x order by x->>'published_on' desc,x->>'source_id') from (
  select jsonb_build_object('public_event_id',e.id,'source_id',e.source_id,'siren',e.siren,'published_on',e.published_on,
   'commune',e.commune,'postal_code',e.postal_code,'department',e.department) x
  from public.public_events e
  where e.source='bodacc' and e.kind='TRANSFERT_SIEGE' and e.status='ACTIVE' and e.published_on>=current_date-p_days
   and not exists(select 1 from public.transfer_origins o where o.public_event_id=e.id)
   and exists(select 1 from public.signals s join public.watch_profiles w on w.project_id=s.project_id
    where s.provider='bodacc' and prospectos_private.notice_id_of(s.source_url)=e.source_id)
  order by e.published_on desc,e.source_id limit p_limit) t),'[]'::jsonb);
end $$;
revoke all on function public.transfer_origins_todo(int,int) from public,anon,authenticated;
grant execute on function public.transfer_origins_todo(int,int) to service_role;

create or replace function public.save_transfer_origins(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb; e public.public_events; n int:=0; kept int:=0;
begin
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>200 then
  raise exception 'save_transfer_origins_invalid' using errcode='22023'; end if;
 for r in select * from jsonb_array_elements(p_rows) loop
  select * into e from public.public_events where source='bodacc' and source_id=r->>'source_id' and kind='TRANSFERT_SIEGE';
  if not found then raise exception 'save_transfer_origins_unknown_move' using errcode='22023'; end if;
  insert into public.transfer_origins(public_event_id,siren,status,source,commune,postal_code,department,source_notice_id,source_url,source_published_on)
  values(e.id,e.siren,r->>'status',r->>'source',nullif(r->>'commune',''),nullif(r->>'postal_code',''),nullif(r->>'department',''),
   nullif(r->>'source_notice_id',''),nullif(r->>'source_url',''),nullif(r->>'source_published_on','')::date)
  on conflict (public_event_id) do nothing;
  if found then n:=n+1; else kept:=kept+1; end if;
 end loop;
 return jsonb_build_object('saved',n,'already_stored',kept);
end $$;
revoke all on function public.save_transfer_origins(jsonb) from public,anon,authenticated;
grant execute on function public.save_transfer_origins(jsonb) to service_role;

create or replace function public.transfer_origins(p_notice_ids text[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare server boolean:=coalesce(current_setting('role',true),'')='service_role';
begin
 if not server and auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 if p_notice_ids is null or cardinality(p_notice_ids)>500
    or exists(select 1 from unnest(p_notice_ids) x where x !~ '^[A-Z]{1,2}\d{6,14}$') then
  raise exception 'transfer_origins_invalid' using errcode='22023'; end if;
 return coalesce((select jsonb_object_agg(e.source_id,jsonb_build_object(
   'status',o.status,'source',o.source,
   'former',case when o.status='FOUND' then jsonb_build_object('commune',o.commune,'postal_code',o.postal_code,'department',o.department) end,
   'new',jsonb_build_object('commune',e.commune,'postal_code',e.postal_code,'department',e.department),
   'source_url',o.source_url,'source_published_on',o.source_published_on))
  from public.public_events e join public.transfer_origins o on o.public_event_id=e.id
  where e.source='bodacc' and e.kind='TRANSFERT_SIEGE' and e.source_id=any(p_notice_ids)
   and (server or exists(select 1 from public.signals s where s.provider='bodacc'
    and prospectos_private.notice_id_of(s.source_url)=e.source_id and prospectos_private.is_member(s.organization_id)))),'{}'::jsonb);
end $$;
revoke all on function public.transfer_origins(text[]) from public,anon;
grant execute on function public.transfer_origins(text[]) to authenticated,service_role;

commit;
