-- 077 — « Votre cible » : total sans doublon, lien de démo en lecture seule, audit du profil, tuile du cockpit
-- (décisions du propriétaire, 7 déc. 2026).
--
-- 1. watch_preview gains `total`: the companies to contact around the client this month, EACH COMPANY ONCE — a company that
--    moved AND was taken over counts once. Method: distinct SIREN, contactable (active, not a sole trader, no opposition), in
--    the zone and the targets chosen, touched by at least one of the chosen events in the last p_days days. The per-event
--    counts are unchanged. The counting itself moves to prospectos_private.watch_counts, executable by nobody but its owner:
--    watch_preview (members of the project's organization) and read_demo_target (the public demo link) call it.
-- 2. public.read_demo_target(token hash): the shared demo link (/d/…) shows « Votre cible » read-only. Anonymous access ONLY
--    through the link's token — same checks as read_demo_share (hash, not revoked, not expired): it expires with the link.
--    It returns the saved profile's trade, targets, events and zone LABEL (departments, radius, centre) and the counts per
--    event and total — never a list of companies, a SIREN or a name. No profile → null. Executable by the server only.
-- 3. Audit of the watch profile: every creation or change writes public.events « watch_profile.saved », in the author's name
--    (auth.uid()), with the old and the new version of the profile.
-- 4. Cockpit (admin_activation): « Cibles proposées / confirmées sur la période » — accounts that saw the confirmation
--    screen with figures (product.cible_proposee) and accounts that saved their target (product.cible_confirmee), test
--    accounts left out like the other indicators.
--
-- Untouched: evidence, billing, entitlements, policies, read_demo_share, the per-event figures of watch_preview.
-- Rollback: restore watch_preview and admin_activation from 073 / 071; drop function public.read_demo_target(text),
--   prospectos_private.watch_counts(text[],text[],text[],text[],text[],int); drop trigger watch_profile_audit on
--   public.watch_profiles; drop function prospectos_private.audit_watch_profile().
begin;

-- 1. The counting, shared (owner only).
create or replace function prospectos_private.watch_counts(p_naf text[],p_departments text[],p_communes text[],p_postal_codes text[],p_events text[],p_days int)
returns jsonb language sql stable security definer set search_path='' as $$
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
 select jsonb_build_object(
  'events',coalesce((select jsonb_object_agg(x.k,jsonb_build_object('contactable',x.contactable,'opposed_hidden',x.opposed,'domiciliation',x.dom)) from (
   select k,count(distinct lead) filter (where active and not individual and not opposition) contactable,
    count(distinct lead) filter (where opposition) opposed,
    count(distinct lead) filter (where dom and active and not individual and not opposition) dom
   from z group by k) x),'{}'::jsonb),
  -- Each company once, whatever the number of events it appears in.
  'total',(select count(distinct lead) from z where active and not individual and not opposition))
$$;
revoke all on function prospectos_private.watch_counts(text[],text[],text[],text[],text[],int) from public,anon,authenticated,service_role;

create or replace function public.watch_preview(p_project uuid,p_naf text[],p_departments text[],p_communes text[],p_postal_codes text[],p_events text[],p_days int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare org uuid; c jsonb;
begin
 select organization_id into org from public.projects where id=p_project;
 if org is null or not prospectos_private.is_member(org) then raise exception 'Project access required' using errcode='42501'; end if;
 if p_days is null or p_days<1 or p_days>90 or p_events is null or cardinality(p_events) not between 1 and 6
  or not (p_events <@ array['REPRISE','CEDANT','FUSION','TRANSFERT','ETABLISSEMENT','CREATION']::text[])
  or cardinality(coalesce(p_naf,'{}'))>200 or cardinality(coalesce(p_departments,'{}'))>20 or cardinality(coalesce(p_communes,'{}'))>3000
  or cardinality(coalesce(p_postal_codes,'{}'))>60 or exists(select 1 from unnest(coalesce(p_postal_codes,'{}')) x where x !~ '^[0-9]{5}$')
  or (cardinality(coalesce(p_departments,'{}'))=0 and cardinality(coalesce(p_communes,'{}'))=0 and cardinality(coalesce(p_postal_codes,'{}'))=0)
 then raise exception 'watch_preview_invalid' using errcode='22023'; end if;
 c:=prospectos_private.watch_counts(p_naf,p_departments,p_communes,p_postal_codes,p_events,p_days);
 return jsonb_build_object('days',p_days,'events',c->'events','total',(c->>'total')::int);
end $$;
revoke all on function public.watch_preview(uuid,text[],text[],text[],text[],text[],int) from public,anon;
grant execute on function public.watch_preview(uuid,text[],text[],text[],text[],text[],int) to authenticated;

-- 2. The public demo link, read-only « Votre cible » (the server only, after checking the token).
create or replace function public.read_demo_target(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s public.demo_shares; w public.watch_profiles; naf text[]; c jsonb;
begin
 if p_token_hash is null then return null; end if;
 select * into s from public.demo_shares d where d.token_hash=p_token_hash and d.revoked_at is null and d.expires_at>now();
 if not found then return null; end if;
 select * into w from public.watch_profiles p where p.project_id=s.project_id and p.organization_id=s.organization_id;
 if not found then return null; end if;
 -- The targets' activity prefixes; a target without any (« toutes ») means every activity.
 naf:=case when exists(select 1 from jsonb_array_elements(w.targets) t where jsonb_array_length(coalesce(t->'naf','[]'::jsonb))=0) then '{}'::text[]
  else array(select distinct n from jsonb_array_elements(w.targets) t,jsonb_array_elements_text(t->'naf') n) end;
 c:=prospectos_private.watch_counts(naf,array(select jsonb_array_elements_text(coalesce(w.zone->'departments','[]'::jsonb))),
  array(select jsonb_array_elements_text(coalesce(w.zone->'communes','[]'::jsonb))),array(select jsonb_array_elements_text(coalesce(w.zone->'postal_codes','[]'::jsonb))),
  w.events,30);
 -- Counts only: never a company, a SIREN or a name.
 return jsonb_build_object('trade_key',w.trade_key,'table_version',w.table_version,
  'targets',(select coalesce(jsonb_agg(t->>'key'),'[]'::jsonb) from jsonb_array_elements(w.targets) t),
  'events',to_jsonb(w.events),
  'zone',jsonb_build_object('departments',coalesce(w.zone->'departments','[]'::jsonb),'radius_km',coalesce((w.zone->>'radius_km')::int,0),'centre_label',w.zone->>'centre_label'),
  'days',30,'total',(c->>'total')::int,
  'counts',coalesce((select jsonb_object_agg(k,(v->>'contactable')::int) from jsonb_each(c->'events') e(k,v)),'{}'::jsonb));
end $$;
revoke all on function public.read_demo_target(text) from public,anon,authenticated;
grant execute on function public.read_demo_target(text) to service_role;

-- 3. Audit of the watch profile, in the author's name, old and new version.
create or replace function prospectos_private.audit_watch_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.events(organization_id,prospect_id,actor_id,kind,payload)
 values(new.organization_id,null,auth.uid(),'watch_profile.saved',jsonb_build_object('project_id',new.project_id,'operation',lower(tg_op),
  'old',case when tg_op='UPDATE' then to_jsonb(old)-'organization_id' else null end,'new',to_jsonb(new)-'organization_id'));
 return null;
end $$;
revoke all on function prospectos_private.audit_watch_profile() from public,anon,authenticated;
drop trigger if exists watch_profile_audit on public.watch_profiles;
create trigger watch_profile_audit after insert or update on public.watch_profiles for each row execute function prospectos_private.audit_watch_profile();

-- 4. Cockpit: the targets proposed / confirmed in the period (accounts, test accounts left out).
create or replace function public.admin_activation(p_days int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare since timestamptz; measure_from timestamptz; list_from timestamptz; target_from timestamptz; r jsonb;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_days is null or p_days not in (7,30,90) then raise exception 'admin_query_invalid' using errcode='22023'; end if;
 since:=now()-make_interval(days=>p_days);
 -- Each measure starts with its first recorded event (a record opened: 5 Dec. 2026 in production, PR #125; a list shown:
 -- the deployment of this step): an organization created before is « not measured », never a zero.
 select min(e.created_at) into measure_from from public.events e where e.kind='product.prospect_opened';
 select min(e.created_at) into list_from from public.events e where e.kind='product.list_viewed';
 select min(e.created_at) into target_from from public.events e where e.kind in ('product.cible_proposee','product.cible_confirmee');
 measure_from:=coalesce(measure_from,'infinity'::timestamptz);
 with created as (
  select o.id,o.created_at,prospectos_private.measured_org(o.id) measured from public.organizations o where o.created_at>=since
 ), cohort as (
  select c.*,
   exists(select 1 from public.events e where e.organization_id=c.id and e.kind='product.prospect_opened' and e.created_at<c.created_at+interval '48 hours') opened,
   exists(select 1 from public.events e where e.organization_id=c.id and e.kind='product.list_viewed' and e.created_at<c.created_at+interval '48 hours') listed
  from created c where c.measured
 ), targets as (
  select e.organization_id,e.kind from public.events e
  where e.kind in ('product.cible_proposee','product.cible_confirmee') and e.created_at>=since and prospectos_private.measured_org(e.organization_id)
 )
 select jsonb_build_object(
  'days',p_days,
  'measure_from',measure_from,
  'list_measure_from',list_from,
  'created',(select count(*) from created),
  'excluded',(select count(*) from created where not measured),
  'not_measured',(select count(*) from cohort where created_at<measure_from),
  'in_progress',(select count(*) from cohort where created_at>=measure_from and created_at>now()-interval '48 hours'),
  'eligible',(select count(*) from cohort where created_at>=measure_from and created_at<=now()-interval '48 hours'),
  'opened_48h',(select count(*) from cohort where created_at>=measure_from and created_at<=now()-interval '48 hours' and opened),
  'list_eligible',(select count(*) from cohort where list_from is not null and created_at>=greatest(measure_from,list_from) and created_at<=now()-interval '48 hours'),
  'listed_48h',(select count(*) from cohort where list_from is not null and created_at>=greatest(measure_from,list_from) and created_at<=now()-interval '48 hours' and listed),
  'target_measure_from',target_from,
  'targets_proposed',(select count(distinct organization_id) from targets where kind='product.cible_proposee'),
  'targets_confirmed',(select count(distinct organization_id) from targets where kind='product.cible_confirmee'),
  'targets_proposed_not_confirmed',(select count(*) from (select organization_id from targets where kind='product.cible_proposee'
    except select organization_id from targets where kind='product.cible_confirmee') x)
 ) into r;
 return r;
end $$;
revoke all on function public.admin_activation(int) from public,anon;
grant execute on function public.admin_activation(int) to authenticated;

commit;
