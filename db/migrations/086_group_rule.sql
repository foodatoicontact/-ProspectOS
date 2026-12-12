-- 086 — A : règle de groupe et domiciliation sur l'écran Aujourd'hui et le récap (owner decisions of 12 Dec. 2026).
--
-- 1. prospectos_private.group_name_key(name): the start of a company's name used to tell a group's administrative move —
--    lower case, accents folded, « & » and punctuation as spaces, the legal forms removed at the start and at the end
--    (SAS, SASU, SARL, EURL, SA, SNC, SELARL, SELAS, SCP, « société ») and, as the owner asked, « Société civile
--    immobilière », « S.C.I. » and « SCI »; then the first two words. Fewer than 2 letters left → null (never a group).
-- 2. prospectos_private.group_transfer(event): a head-office move is « regroupement administratif de groupe » when at
--    least one OTHER company (another SIREN) moved its head office the same day to the same address fingerprint with the
--    same start of name — even under the domiciliation threshold (5). Measured in production on 30 days (7 751 moves):
--    28 groups, 76 companies.
-- 3. public.address_flags(notice ids): for each official notice (creation or head-office move) the person may see — a
--    signal of their own organisation quotes it — 'GROUP' (moves only) or 'DOMICILIATION' (073: 5 companies or more at
--    that address in 30 days), else nothing. Read-only, like public.transfer_origins (079): the address itself is never
--    returned, only the flag. The engine (src/nba/address-flags.ts) then moves a flagged move to « à surveiller » with the
--    explanation in place of the « pourquoi maintenant », and puts a flagged creation at the end of its section.
-- Nothing is ever excluded. Nothing else changes: no table, column, policy, entitlement, billing or evidence object, and
-- no stored row is written.
-- Rollback: drop function public.address_flags(text[]); drop function prospectos_private.group_transfer(bigint);
--   drop function prospectos_private.group_name_key(text).
begin;

create or replace function prospectos_private.group_name_key(p_name text) returns text
language sql immutable set search_path='' as $$
 with f as (select ' '||btrim(regexp_replace(translate(lower(coalesce(p_name,'')),'àâäáãéèêëíîïìóôöòõúûüùçœæ&','aaaaaeeeeiiiiooooouuuucoa '),'[^a-z0-9]+',' ','g'))||' ' s),
 s as (select btrim(regexp_replace(regexp_replace(regexp_replace(s,
   '^ (societe civile immobiliere|s c i|sci|sasu|sas|sarl|eurl|sa|snc|selarl|selas|scp|societe)( |$)',' '),
   ' (societe civile immobiliere|s c i|sci|sasu|sas|sarl|eurl|sa|snc|selarl|selas|scp) $',' '),'\s+',' ','g')) k from f)
 select case when length(regexp_replace(k2,'[^a-z]','','g'))>=2 then k2 end
 from (select nullif(array_to_string((string_to_array(k,' '))[1:2],' '),'') k2 from s) t
$$;
revoke all on function prospectos_private.group_name_key(text) from public,anon,authenticated;

create or replace function prospectos_private.group_transfer(p_event bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.public_events e join public.public_events o
   on o.address_key=e.address_key and o.published_on=e.published_on and o.kind='TRANSFERT_SIEGE' and o.status='ACTIVE'
   and o.siren is not null and o.siren<>e.siren
  where e.id=p_event and e.kind='TRANSFERT_SIEGE' and e.address_key is not null and e.siren is not null
   and prospectos_private.group_name_key(e.name) is not null
   and prospectos_private.group_name_key(o.name)=prospectos_private.group_name_key(e.name))
$$;
revoke all on function prospectos_private.group_transfer(bigint) from public,anon,authenticated;

create or replace function public.address_flags(p_notice_ids text[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare server boolean:=coalesce(current_setting('role',true),'')='service_role';
begin
 if not server and auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 if p_notice_ids is null or cardinality(p_notice_ids)>500
    or exists(select 1 from unnest(p_notice_ids) x where x !~ '^[A-Z]{1,2}\d{6,14}$') then
  raise exception 'address_flags_invalid' using errcode='22023'; end if;
 return coalesce((select jsonb_object_agg(source_id,flag) from (
  select e.source_id,
   case when e.kind='TRANSFERT_SIEGE' and prospectos_private.group_transfer(e.id) then 'GROUP'
        when prospectos_private.domiciliation_probable(e.address_key,e.published_on) then 'DOMICILIATION' end flag
  from public.public_events e
  where e.source='bodacc' and e.kind in ('CREATION','TRANSFERT_SIEGE') and e.address_key is not null
   and e.source_id=any(p_notice_ids)
   and (server or exists(select 1 from public.signals s where s.provider='bodacc'
    and prospectos_private.notice_id_of(s.source_url)=e.source_id and prospectos_private.is_member(s.organization_id)))) t
  where flag is not null),'{}'::jsonb);
end $$;
revoke all on function public.address_flags(text[]) from public,anon;
grant execute on function public.address_flags(text[]) to authenticated,service_role;

commit;
