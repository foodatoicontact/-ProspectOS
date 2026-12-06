-- 073 — Domiciliation probable et arrondissements (C1-bis ; owner decisions of 6 Dec. 2026).
--
-- 1. public.public_events.address_key: the SHA-256 fingerprint of the head-office address of a creation or a head-office move
--    (src/domain/address-key.ts) — « adresse en empreinte »: the address itself is never stored. Filled by the nightly
--    collection, and for the last 35 days by the sales-backfill runs (src/collect/address-backfill.ts), which read those
--    BODACC days again: a stored notice only gains its fingerprint, once.
-- 2. prospectos_private.domiciliation_probable(key, day): 5 companies or more (threshold chosen by the owner from the
--    measured distribution: 30 days, 8 376 moves, 11.8 % at 5 or more) settled at that address — created or moved there —
--    in the 30 days up to that day. A move there is « domiciliation probable »: its score is lowered, it is never excluded.
-- 3. public.watch_preview gains p_postal_codes (Paris, Lyon and Marseille taken by arrondissement, compared by postal code)
--    and, per event, how many of the contactable companies settled in a probable domiciliation. Counts only, as in 072.
-- 4. public.address_days_to_backfill / mark_address_backfill_day and their table: which (day, family) were read again.
-- Nothing else changes: no policy, entitlement, billing or evidence object; no existing value of a stored row is modified.
-- Rollback: restore ingest_public_events from 058 and watch_preview from 072 (drop the 7-argument one, then re-run 072's);
--   drop function prospectos_private.domiciliation_probable(text,date), public.address_days_to_backfill(date,date,int),
--   public.mark_address_backfill_day(date,text,int); drop table prospectos_private.address_backfill_days;
--   alter table public.public_events drop column address_key.
begin;

alter table public.public_events add column if not exists address_key text;
alter table public.public_events drop constraint if exists public_events_address_key_check;
alter table public.public_events add constraint public_events_address_key_check check(
 address_key is null or (address_key ~ '^[0-9a-f]{64}$' and kind in ('CREATION','TRANSFERT_SIEGE')));
create index if not exists public_events_address_idx on public.public_events(address_key,published_on) where address_key is not null;

create or replace function public.ingest_public_events(p_source text,p_day date,p_events jsonb,p_fetched int,p_skipped_persons int,
 p_sale_rules jsonb default '{}'::jsonb,p_supersessions jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n int; rules jsonb:=coalesce(p_sale_rules,'{}'::jsonb); sup jsonb:=coalesce(p_supersessions,'[]'::jsonb); applied int:=0;
begin
 if p_events is null or jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_events)>20000 then raise exception 'Invalid events' using errcode='22023'; end if;
 if jsonb_typeof(rules)<>'object' or (select count(*) from jsonb_object_keys(rules))>32
  or exists(select 1 from jsonb_each(rules) r where r.key !~ '^[a-z_]{1,40}$' or jsonb_typeof(r.value)<>'number'
   or (r.value)::numeric<0 or (r.value)::numeric>100000 or (r.value)::numeric<>trunc((r.value)::numeric))
 then raise exception 'Invalid sale rules' using errcode='22023'; end if;
 if jsonb_typeof(sup)<>'array' or jsonb_array_length(sup)>5000 or exists(select 1 from jsonb_array_elements(sup) r
   where not (r->>'status')=any(array['ANNULEE','RECTIFIEE']) or coalesce(r->>'target_source_id','')='' or coalesce(r->>'by_source_id','')=''
   or length(r->>'target_source_id')>80 or length(r->>'by_source_id')>80 or coalesce(r->>'by_url','https://x') !~ '^https://[^\s]+$')
 then raise exception 'Invalid supersessions' using errcode='22023'; end if;
 with rows as (
  insert into public.public_events(source,source_id,kind,siren,name,published_on,department,commune,postal_code,activity,source_url,sale_rule,seller_kind,seller_siren,address_key)
  select p_source,e->>'source_id',e->>'kind',e->>'siren',nullif(left(e->>'name',200),''),(e->>'published_on')::date,nullif(e->>'department',''),
   nullif(left(e->>'commune',120),''),nullif(e->>'postal_code',''),nullif(left(e->>'activity',500),''),e->>'source_url',nullif(e->>'sale_rule',''),
   nullif(e->>'seller_kind',''),case when e->>'seller_kind'='PM' then nullif(e->>'seller_siren','') end,
   case when e->>'kind' in ('CREATION','TRANSFERT_SIEGE') and e->>'address_key' ~ '^[0-9a-f]{64}$' then e->>'address_key' end
  from jsonb_array_elements(p_events) e
  -- A sale read again (the backfill below) gives its seller to the row already stored, once; a creation or a move read again
  -- (073) gives its address fingerprint, once; nothing else is changed.
  on conflict(source,source_id) do update set
   seller_kind=case when public.public_events.seller_kind is null then excluded.seller_kind else public.public_events.seller_kind end,
   seller_siren=case when public.public_events.seller_kind is null then excluded.seller_siren else public.public_events.seller_siren end,
   address_key=case when public.public_events.kind in ('CREATION','TRANSFERT_SIEGE')
    then coalesce(public.public_events.address_key,excluded.address_key) else public.public_events.address_key end
   where (public.public_events.seller_kind is null and excluded.seller_kind is not null)
    or (public.public_events.address_key is null and excluded.address_key is not null and public.public_events.kind in ('CREATION','TRANSFERT_SIEGE'))
  returning (xmax=0) inserted)
 select count(*) filter (where inserted) into n from rows;
 insert into public.public_event_supersessions(source,target_source_id,status,by_source_id,by_url)
 select p_source,r->>'target_source_id',r->>'status',r->>'by_source_id',nullif(r->>'by_url','') from jsonb_array_elements(sup) r
 on conflict(source,target_source_id,by_source_id) do update set status=excluded.status,by_url=excluded.by_url,reverted_at=null
  where public.public_event_supersessions.reverted_at is not null;
 applied:=prospectos_private.apply_public_event_supersessions(p_source,'collect',null);
 insert into public.public_event_runs(source,day,fetched,inserted,skipped_persons,sale_rules)
  values(p_source,p_day,coalesce(p_fetched,0),n,coalesce(p_skipped_persons,0),rules);
 return jsonb_build_object('inserted',n,'superseded',applied);
end $$;

create or replace function prospectos_private.domiciliation_probable(p_key text,p_day date) returns boolean
language sql stable security definer set search_path='' as $$
 select p_key is not null and p_day is not null and (
  select count(distinct e.siren) from public.public_events e
  where e.address_key=p_key and e.kind in ('CREATION','TRANSFERT_SIEGE') and e.status='ACTIVE'
   and e.published_on between p_day-30 and p_day)>=5
$$;
revoke all on function prospectos_private.domiciliation_probable(text,date) from public,anon,authenticated;

create or replace function public.watch_preview(p_project uuid,p_naf text[],p_departments text[],p_communes text[],p_postal_codes text[],p_events text[],p_days int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare org uuid; r jsonb;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 if p_days is null or p_days<1 or p_days>90 or p_events is null or cardinality(p_events) not between 1 and 6
  or not (p_events <@ array['REPRISE','CEDANT','FUSION','TRANSFERT','ETABLISSEMENT','CREATION']::text[])
  or cardinality(coalesce(p_naf,'{}'))>200 or cardinality(coalesce(p_departments,'{}'))>20 or cardinality(coalesce(p_communes,'{}'))>3000
  or cardinality(coalesce(p_postal_codes,'{}'))>60 or exists(select 1 from unnest(coalesce(p_postal_codes,'{}')) c where c !~ '^[0-9]{5}$')
  or (cardinality(coalesce(p_departments,'{}'))=0 and cardinality(coalesce(p_communes,'{}'))=0 and cardinality(coalesce(p_postal_codes,'{}'))=0)
 then raise exception 'watch_preview_invalid' using errcode='22023'; end if;
 with ev as (
  select e.* from public.public_events e where e.status='ACTIVE' and e.published_on>=current_date-p_days
 ), absorbed as (
  select distinct e.seller_siren s from public.public_events e where e.kind in ('FUSION','APPORT') and e.seller_siren is not null
 ), leads as (
  select 'REPRISE'::text k,ev.siren lead,ev.department,ev.commune,ev.postal_code,false dom from ev where ev.kind='VENTE_FONDS'
  union all
  select 'CEDANT',ev.seller_siren,ev.department,ev.commune,ev.postal_code,false from ev
   where ev.kind='VENTE_FONDS' and ev.seller_kind='PM' and ev.seller_siren is not null and ev.seller_siren<>ev.siren
  union all
  select 'FUSION',ev.siren,ev.department,ev.commune,ev.postal_code,false from ev
   where ev.kind='FUSION' and ev.seller_kind='PM' and ev.seller_siren is not null and ev.seller_siren<>ev.siren
    and not exists(select 1 from absorbed a where a.s=ev.siren)
  union all
  select case ev.kind when 'TRANSFERT_SIEGE' then 'TRANSFERT' else ev.kind end,ev.siren,ev.department,ev.commune,ev.postal_code,
   ev.kind='TRANSFERT_SIEGE' and prospectos_private.domiciliation_probable(ev.address_key,ev.published_on) from ev
   where ev.kind in ('TRANSFERT_SIEGE','ETABLISSEMENT','CREATION')
 ), z as (
  select l.k,l.lead,l.dom,c.active,c.individual,c.opposition from leads l
  join public.company_cache c on c.siren=l.lead
  where l.k=any(p_events)
   and (cardinality(coalesce(p_naf,'{}'))=0 or exists(select 1 from unnest(p_naf) n where c.naf like n||'%'))
   and (coalesce(l.department,c.department)=any(coalesce(p_departments,'{}'))
    or coalesce(l.department,c.department)||'|'||prospectos_private.fold_commune(coalesce(l.commune,c.commune))=any(coalesce(p_communes,'{}'))
    or l.postal_code=any(coalesce(p_postal_codes,'{}')))
 )
 select coalesce(jsonb_object_agg(x.k,jsonb_build_object('contactable',x.contactable,'opposed_hidden',x.opposed,'domiciliation',x.dom)),'{}'::jsonb) into r from (
  select k,count(distinct lead) filter (where active and not individual and not opposition) contactable,
   count(distinct lead) filter (where opposition) opposed,
   count(distinct lead) filter (where dom and active and not individual and not opposition) dom
  from z group by k
 ) x;
 return jsonb_build_object('days',p_days,'events',r);
end $$;
revoke all on function public.watch_preview(uuid,text[],text[],text[],text[],text[],int) from public,anon;
grant execute on function public.watch_preview(uuid,text[],text[],text[],text[],text[],int) to authenticated;
-- The 6-argument version of 072 stays, as a relay without postal codes: the code deployed before this migration's merge
-- calls it; it can be dropped once the new code is live.
create or replace function public.watch_preview(p_project uuid,p_naf text[],p_departments text[],p_communes text[],p_events text[],p_days int)
returns jsonb language sql stable security invoker set search_path='' as $$
 select public.watch_preview(p_project,p_naf,p_departments,p_communes,'{}'::text[],p_events,p_days)
$$;
revoke all on function public.watch_preview(uuid,text[],text[],text[],text[],int) from public,anon;
grant execute on function public.watch_preview(uuid,text[],text[],text[],text[],int) to authenticated;

create table if not exists prospectos_private.address_backfill_days (
 day date not null,
 family text not null check (family in ('creation','modification')),
 fetched int not null check (fetched>=0),
 done_at timestamptz not null default now(),
 primary key (day,family)
);
revoke all on prospectos_private.address_backfill_days from public,anon,authenticated;
create or replace function public.address_days_to_backfill(p_since date,p_until date,p_limit int) returns table(day date,family text)
language sql stable security definer set search_path='' as $$
 select d::date,f from generate_series(p_until,p_since,interval '-1 day') d cross join unnest(array['creation','modification']) f
 where p_since>=current_date-60 and p_until<current_date and extract(isodow from d) between 1 and 5
   and not exists(select 1 from prospectos_private.address_backfill_days b where b.day=d::date and b.family=f)
 order by d desc,f limit greatest(0,least(coalesce(p_limit,0),40))
$$;
create or replace function public.mark_address_backfill_day(p_day date,p_family text,p_fetched int) returns void
language sql security definer set search_path='' as $$
 insert into prospectos_private.address_backfill_days(day,family,fetched) values(p_day,p_family,greatest(coalesce(p_fetched,0),0))
 on conflict(day,family) do update set fetched=excluded.fetched,done_at=now()
$$;
revoke all on function public.address_days_to_backfill(date,date,int),public.mark_address_backfill_day(date,text,int) from public,anon,authenticated;
grant execute on function public.address_days_to_backfill(date,date,int),public.mark_address_backfill_day(date,text,int) to service_role;

commit;
