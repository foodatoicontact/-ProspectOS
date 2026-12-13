-- 088 — Espace partenaire (contrat d'apport d'affaires v3 du 13/12/2026 ; décisions du propriétaire du 13 déc. 2026).
--
-- Builds on 052 (programme partenaires). What changes:
--  1. Statut « résilié » (TERMINATED), définitif, distinct de « suspendu » (SUSPENDED, réversible) : il ferme l'espace
--     partenaire et l'accès Pro offert, interdit toute nouvelle attribution ; les commissions des clients déjà attribués
--     courent jusqu'au terme de leurs 12 mois et leurs relevés restent établis et payables depuis le cockpit.
--  2. Accès Pro offert au partenaire (sans Stripe) : plan PRO jusqu'au 1er janvier 2100 (la marque de l'accès partenaire),
--     accordé et retiré par l'administrateur, retiré d'office à la résiliation. Jamais par-dessus un plan payé ou manuel.
--  3. Autocommission bloquée jusqu'à la structure du partenaire : une organisation dont le compte du partenaire est
--     propriétaire ou membre, dont un membre a l'e-mail du partenaire, ou dont le SIREN (« Votre cible ») est celui du
--     SIRET du partenaire, n'est jamais attribuée (code ou à la main) et ne génère aucune commission. Chaque blocage est
--     écrit au journal avec son motif et visible dans le cockpit — jamais silencieux.
--  4. Attribution à la main d'un client présenté par écrit, avec la date de présentation : refusée si l'organisation a
--     été créée (début de l'essai) avant cette date, ou si son propriétaire avait déjà une autre organisation.
--  5. Veille sur devis : la saisie « encaissé le … » d'un relevé de veille dédiée crée la commission (30 % du HT du
--     relevé), dans la même fenêtre de 12 mois depuis le premier paiement ; la saisie d'un remboursement (cumulé) crée la
--     ligne négative proportionnelle.
--  6. Versement sans seuil : tout relevé au solde positif est à payer ; « en attente de facture » tant que la date de
--     réception de la facture du partenaire n'est pas saisie, puis « à payer avant le » réception + 30 jours. Le virement
--     ne peut être marqué qu'après la réception de la facture. Le reste à payer d'un relevé est son solde moins les
--     virements faits depuis son établissement : un relevé facturé reste payable même si le relevé du mois suivant est
--     déjà établi, et rien n'est jamais payé deux fois.
--  7. L'espace partenaire montre, pour chaque client attribué : nom de l'organisation, date d'inscription, statut (essai,
--     abonné, résilié), offre, montants HT encaissés, fin de la période de commission. Jamais d'e-mail, de téléphone ni de
--     nom de personne, ni aucun autre client, ni aucune donnée de prospection. partner_statement_lines : les lignes d'un
--     relevé, pour le CSV.
-- Les nouvelles tables sont en ajout seul (UPDATE, DELETE, TRUNCATE refusés) et lisibles par l'administrateur seul.
-- Rollback: the functions of 052 can be restored from 052_partner_program.sql (create or replace); then
--  drop table public.partner_statement_invoices, public.dedicated_cash_events;
--  alter table public.organizations drop column partner_presented_on; alter table public.partners drop column terminated_at,
--  drop column pro_access_granted_at; and restore the 052 constraints (status, thresholds, ledger checks).
begin;

-- ── 1. Statut résilié, accès Pro ─────────────────────────────────────────────────────────────────────────────────────
alter table public.partners add column if not exists terminated_at timestamptz;
alter table public.partners add column if not exists pro_access_granted_at timestamptz;
do $$ declare c record; begin
 for c in select conname from pg_constraint where conrelid='public.partners'::regclass and contype='c'
   and pg_get_constraintdef(oid) like '%status%' loop
  execute format('alter table public.partners drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.partners add constraint partners_status_check check(status in ('ACTIVE','SUSPENDED','TERMINATED'));
alter table public.partners add constraint partners_terminated_pair check((status='TERMINATED')=(terminated_at is not null));

alter table public.organizations add column if not exists partner_presented_on date;

-- ── Journal: new kinds ────────────────────────────────────────────────────────────────────────────────────────────────
do $$ declare c record; begin
 for c in select conname from pg_constraint where conrelid='public.partner_journal'::regclass and contype='c'
   and pg_get_constraintdef(oid) like '%PARTNER_CREATED%' loop
  execute format('alter table public.partner_journal drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.partner_journal add constraint partner_journal_kind_check check(kind in ('PARTNER_CREATED','PARTNER_STATUS',
 'ATTRIBUTED','ATTRIBUTION_REFUSED','REFERRAL_CHANGED','STATEMENT_GENERATED','PAYOUT','APPLICATION_RECEIVED',
 'PRO_ACCESS','COMMISSION_BLOCKED','INVOICE_RECEIVED','DEDICATED_CASHED','DEDICATED_REFUND'));

-- ── Ledger: Stripe or quoted dedicated watch ──────────────────────────────────────────────────────────────────────────
alter table public.partner_commissions add column if not exists source text not null default 'STRIPE';
alter table public.partner_commissions add column if not exists dedicated_statement_id uuid references public.dedicated_statements(id);
alter table public.partner_commissions alter column stripe_invoice_id drop not null;
alter table public.partner_commissions alter column stripe_event_id drop not null;
do $$ declare c record; begin
 for c in select conname from pg_constraint where conrelid='public.partner_commissions'::regclass and contype='c'
   and pg_get_constraintdef(oid) like '%stripe_charge_id IS NULL%' loop
  execute format('alter table public.partner_commissions drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.partner_commissions drop constraint if exists partner_commissions_source_check;
alter table public.partner_commissions add constraint partner_commissions_source_check check(
 (source='STRIPE' and stripe_invoice_id is not null and stripe_event_id is not null and dedicated_statement_id is null
   and ((kind='COMMISSION' and amount_cents>=0 and stripe_charge_id is null) or (kind='REFUND' and amount_cents<0 and stripe_charge_id is not null)))
 or (source='DEDICATED' and dedicated_statement_id is not null and stripe_invoice_id is null and stripe_event_id is null and stripe_charge_id is null
   and ((kind='COMMISSION' and amount_cents>=0) or (kind='REFUND' and amount_cents<0))));
create unique index if not exists partner_commissions_dedicated_uq on public.partner_commissions(dedicated_statement_id) where kind='COMMISSION' and source='DEDICATED';
create unique index if not exists partner_commissions_dedicated_refund_uq on public.partner_commissions(dedicated_statement_id,paid_amount_cents) where kind='REFUND' and source='DEDICATED';

alter table public.partner_first_payments add column if not exists dedicated_statement_id uuid references public.dedicated_statements(id);
alter table public.partner_first_payments alter column stripe_invoice_id drop not null;
alter table public.partner_first_payments drop constraint if exists partner_first_payments_source_check;
alter table public.partner_first_payments add constraint partner_first_payments_source_check check((stripe_invoice_id is null)<>(dedicated_statement_id is null));

-- ── Statements without threshold; payouts of any positive amount ──────────────────────────────────────────────────────
do $$ declare c record; begin
 for c in select conname from pg_constraint where conrelid='public.partner_statements'::regclass and contype='c'
   and (pg_get_constraintdef(oid) like '%threshold_cents%') loop
  execute format('alter table public.partner_statements drop constraint %I',c.conname);
 end loop;
 for c in select conname from pg_constraint where conrelid='public.partner_payouts'::regclass and contype='c'
   and pg_get_constraintdef(oid) like '%amount_cents >= 5000%' loop
  execute format('alter table public.partner_payouts drop constraint %I',c.conname);
 end loop;
end $$;
-- 052's rule (5 000) stays readable for any statement written under it; from 088 on: threshold 0, payable when positive.
alter table public.partner_statements add constraint partner_statements_threshold_check check(
 (threshold_cents=0 and payable=(balance_cents>0)) or (threshold_cents=5000 and payable=(balance_cents>=5000)));
alter table public.partner_payouts drop constraint if exists partner_payouts_amount_check;
alter table public.partner_payouts add constraint partner_payouts_amount_check check(amount_cents>0);

-- The date the partner's invoice for a statement was received (article 5): due on that date + 30 days.
create table if not exists public.partner_statement_invoices (
 statement_id uuid primary key references public.partner_statements(id),
 received_on date not null,
 created_by uuid not null,
 created_at timestamptz not null default now()
);
-- Cash events of a quoted dedicated watch statement, whether or not the client was referred (the audit of what was keyed).
create table if not exists public.dedicated_cash_events (
 id bigint generated always as identity primary key,
 statement_id uuid not null references public.dedicated_statements(id),
 organization_id uuid not null references public.organizations(id),
 kind text not null check(kind in ('CASHED','REFUNDED')),
 occurred_on date not null,
 amount_ht_cents bigint not null check(amount_ht_cents>=0),
 created_by uuid not null,
 created_at timestamptz not null default now()
);
create unique index if not exists dedicated_cash_events_cashed_uq on public.dedicated_cash_events(statement_id) where kind='CASHED';
do $$ declare tbl text; begin
 foreach tbl in array array['partner_statement_invoices','dedicated_cash_events'] loop
  execute format('drop trigger if exists %I on public.%I',tbl||'_immutable',tbl);
  execute format('create trigger %I before update or delete on public.%I for each row execute function prospectos_private.deny_partner_mutation()',tbl||'_immutable',tbl);
  execute format('drop trigger if exists %I on public.%I',tbl||'_no_truncate',tbl);
  execute format('create trigger %I before truncate on public.%I for each statement execute function prospectos_private.deny_partner_mutation()',tbl||'_no_truncate',tbl);
  execute format('alter table public.%I enable row level security',tbl);
  execute format('drop policy if exists partner_admin_read on public.%I',tbl);
  execute format('create policy partner_admin_read on public.%I for select to authenticated using (prospectos_private.is_internal_admin())',tbl);
  execute format('revoke all on public.%I from public,anon,authenticated',tbl);
  execute format('grant select on public.%I to authenticated',tbl);
 end loop;
end $$;

-- ── Helpers ───────────────────────────────────────────────────────────────────────────────────────────────────────────
-- The partner-granted Pro access is the PRO plan ending on this date: nothing else writes it (Stripe periods are real).
create or replace function prospectos_private.partner_pro_until() returns timestamptz
language sql immutable set search_path='' as $$ select timestamptz '2100-01-01 00:00:00+00' $$;

-- Why an organization belongs to the partner's own structure (null: it does not). Never a guess: the partner's account
-- (owner or member), the partner's e-mail on a member's account, or the client's own SIREN confirmed in « Votre cible ».
create or replace function prospectos_private.partner_structure_conflict(p_partner uuid,p_org uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare p public.partners;
begin
 select * into p from public.partners where id=p_partner;
 if not found then return null; end if;
 if p.user_id is not null and (exists(select 1 from public.organizations o where o.id=p_org and o.owner_id=p.user_id)
    or exists(select 1 from public.memberships m where m.organization_id=p_org and m.user_id=p.user_id)) then return 'partner_account_member'; end if;
 if exists(select 1 from public.organizations o join auth.users u on u.id=o.owner_id where o.id=p_org and lower(u.email)=p.email)
    or exists(select 1 from public.memberships m join auth.users u on u.id=m.user_id where m.organization_id=p_org and lower(u.email)=p.email) then
  return 'partner_email_member'; end if;
 if exists(select 1 from public.watch_profiles w where w.organization_id=p_org and w.client_siren=left(p.siret,9)) then return 'partner_same_siren'; end if;
 return null;
end $$;
revoke all on function prospectos_private.partner_structure_conflict(uuid,uuid) from public,anon,authenticated;

-- What is still due on a statement: its balance minus the transfers made since it was established (a later statement's
-- balance already counts what an earlier one owed; whichever is paid first, nothing is paid twice).
create or replace function prospectos_private.partner_statement_due(p_statement uuid) returns bigint
language sql stable security definer set search_path='' as $$
 select s.balance_cents-coalesce((select sum(x.amount_cents) from public.partner_payouts x where x.partner_id=s.partner_id and x.created_at>s.created_at),0)
 from public.partner_statements s where s.id=p_statement
$$;
revoke all on function prospectos_private.partner_statement_due(uuid) from public,anon,authenticated;

-- ── Attribution by code (replaces 052): + structure of the partner ────────────────────────────────────────────────────
create or replace function prospectos_private.partner_attribute() returns trigger
language plpgsql security definer set search_path='' as $$
declare meta jsonb; v_code text; p public.partners; owner_email text; reason text;
begin
 select to_jsonb(u) into meta from auth.users u where u.id=new.owner_id;
 v_code:=upper(trim(coalesce(meta->'raw_user_meta_data'->>'partner_code','')));
 if v_code='' then return null; end if;
 if v_code !~ '^[A-Z0-9]{3,20}$' then return null; end if;
 select * into p from public.partners where partners.code=v_code;
 if not found then return null; end if;
 owner_email:=lower(trim(coalesce(meta->>'email','')));
 if p.status='TERMINATED' then reason:='partner_terminated';
 elsif p.status<>'ACTIVE' then reason:='partner_suspended';
 elsif owner_email=p.email or p.user_id=new.owner_id then reason:='self_referral';
 elsif exists(select 1 from public.organizations o where o.id<>new.id and o.owner_id=new.owner_id)
    or exists(select 1 from public.memberships m where m.user_id=new.owner_id and m.organization_id<>new.id) then reason:='existing_organization';
 else reason:=prospectos_private.partner_structure_conflict(p.id,new.id);
 end if;
 if reason is not null then
  perform prospectos_private.partner_log(p.id,new.id,'ATTRIBUTION_REFUSED',jsonb_build_object('reason',reason,'code',v_code,'mode','CODE'));
  return null;
 end if;
 perform set_config('prospectos.partner_referral_change','on',true);
 update public.organizations set referred_by=p.id,referred_at=now() where id=new.id;
 perform set_config('prospectos.partner_referral_change','',true);
 perform prospectos_private.partner_log(p.id,new.id,'ATTRIBUTED',jsonb_build_object('code',v_code,'mode','CODE'));
 return null;
end $$;
revoke all on function prospectos_private.partner_attribute() from public,anon,authenticated;

-- ── Administrator ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- Status: ACTIVE ↔ SUSPENDED; → TERMINATED is final (closes the space and the partner-granted Pro access).
create or replace function public.set_partner_status(p_partner_id uuid,p_status text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.partners; revoked int:=0;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_status not in ('ACTIVE','SUSPENDED','TERMINATED') then raise exception 'partner_status_invalid' using errcode='22023'; end if;
 select * into p from public.partners where id=p_partner_id for update;
 if not found then raise exception 'partner_not_found' using errcode='P0002'; end if;
 if p.status=p_status then return jsonb_build_object('status',p_status,'changed',false); end if;
 if p.status='TERMINATED' then raise exception 'partner_terminated_final' using errcode='P0001'; end if;
 update public.partners set status=p_status,terminated_at=case when p_status='TERMINATED' then now() end where id=p.id;
 if p_status='TERMINATED' and p.user_id is not null then
  update public.account_entitlements set status='REVOKED',updated_at=now()
   where user_id=p.user_id and plan='PRO' and status='ACTIVE' and expires_at=prospectos_private.partner_pro_until();
  get diagnostics revoked=row_count;
 end if;
 perform prospectos_private.partner_log(p.id,null,'PARTNER_STATUS',jsonb_build_object('from',p.status,'to',p_status,'pro_access_revoked',revoked>0));
 return jsonb_build_object('status',p_status,'changed',true,'pro_access_revoked',revoked>0);
end $$;
revoke all on function public.set_partner_status(uuid,text) from public,anon;
grant execute on function public.set_partner_status(uuid,text) to authenticated;

-- The partner's Pro access, without Stripe. Needs the partner's account (they signed in once with their e-mail).
create or replace function public.set_partner_pro_access(p_partner_id uuid,p_grant boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.partners; e public.account_entitlements; n int;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 select * into p from public.partners where id=p_partner_id for update;
 if not found then raise exception 'partner_not_found' using errcode='P0002'; end if;
 if p.user_id is null then raise exception 'partner_no_account' using errcode='P0001'; end if;
 select * into e from public.account_entitlements where user_id=p.user_id for update;
 if coalesce(p_grant,false) then
  if p.status<>'ACTIVE' then raise exception 'partner_not_active' using errcode='P0001'; end if;
  if found and e.plan in ('INTERNAL','ENTERPRISE') then raise exception 'partner_has_manual_plan' using errcode='P0001'; end if;
  if found and e.plan in ('PAID','PRO','TEAM') and e.status='ACTIVE' and e.expires_at>now() and e.expires_at<>prospectos_private.partner_pro_until() then
   raise exception 'partner_has_paid_plan' using errcode='P0001'; end if;
  insert into public.account_entitlements(user_id,plan,status,starts_at,expires_at,seats,updated_at)
  values(p.user_id,'PRO','ACTIVE',now(),prospectos_private.partner_pro_until(),null,now())
  on conflict (user_id) do update set plan='PRO',status='ACTIVE',starts_at=now(),expires_at=prospectos_private.partner_pro_until(),seats=null,updated_at=now();
  update public.partners set pro_access_granted_at=now() where id=p.id;
 else
  update public.account_entitlements set status='REVOKED',updated_at=now()
   where user_id=p.user_id and plan='PRO' and status='ACTIVE' and expires_at=prospectos_private.partner_pro_until();
  get diagnostics n=row_count;
  if n=0 then return jsonb_build_object('pro_access',false,'changed',false); end if;
 end if;
 perform prospectos_private.partner_log(p.id,null,'PRO_ACCESS',jsonb_build_object('granted',coalesce(p_grant,false)));
 return jsonb_build_object('pro_access',coalesce(p_grant,false),'changed',true);
end $$;
revoke all on function public.set_partner_pro_access(uuid,boolean) from public,anon;
grant execute on function public.set_partner_pro_access(uuid,boolean) to authenticated;

-- Correction of a referral (052): never towards a partner who is not active or whose structure owns the organization.
-- A refusal is journaled and returned (no exception: the journal line must stay).
create or replace function public.set_organization_referral(p_organization_id uuid,p_partner_id uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.organizations; p public.partners; why text;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if length(trim(coalesce(p_reason,'')))<5 then raise exception 'partner_reason_required' using errcode='22023'; end if;
 select * into o from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'partner_organization_not_found' using errcode='P0002'; end if;
 if p_partner_id is not null then
  select * into p from public.partners where id=p_partner_id;
  if not found then raise exception 'partner_not_found' using errcode='P0002'; end if;
  why:=case when p.status<>'ACTIVE' then 'partner_not_active' else prospectos_private.partner_structure_conflict(p.id,o.id) end;
  if why is not null then
   perform prospectos_private.partner_log(p.id,o.id,'ATTRIBUTION_REFUSED',jsonb_build_object('reason',why,'mode','CORRECTION'));
   return jsonb_build_object('changed',false,'refused',why);
  end if;
 end if;
 if o.referred_by is not distinct from p_partner_id then return jsonb_build_object('changed',false); end if;
 perform set_config('prospectos.partner_referral_change','on',true);
 update public.organizations set referred_by=p_partner_id,referred_at=case when p_partner_id is null then null else now() end,
  partner_presented_on=case when p_partner_id is null then null else partner_presented_on end where id=o.id;
 perform set_config('prospectos.partner_referral_change','',true);
 perform prospectos_private.partner_log(coalesce(p_partner_id,o.referred_by),o.id,'REFERRAL_CHANGED',
  jsonb_build_object('from',o.referred_by,'to',p_partner_id,'reason',left(trim(p_reason),300)));
 return jsonb_build_object('changed',true);
end $$;
revoke all on function public.set_organization_referral(uuid,uuid,text) from public,anon;
grant execute on function public.set_organization_referral(uuid,uuid,text) to authenticated;

-- Article 3: a client presented in writing by the partner BEFORE signing up. The referral starts at the organization's
-- creation (its sign-up), so every payment of the client counts from its first one.
create or replace function public.attribute_presented_client(p_organization_id uuid,p_partner_id uuid,p_presented_on date,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.organizations; p public.partners; why text;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_presented_on is null or p_presented_on>prospectos_private.paris_today() then raise exception 'partner_presented_on_invalid' using errcode='22023'; end if;
 if length(trim(coalesce(p_note,'')))<5 then raise exception 'partner_reason_required' using errcode='22023'; end if;
 select * into o from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'partner_organization_not_found' using errcode='P0002'; end if;
 select * into p from public.partners where id=p_partner_id;
 if not found then raise exception 'partner_not_found' using errcode='P0002'; end if;
 if o.referred_by is not null then why:='already_attributed';
 elsif p.status<>'ACTIVE' then why:='partner_not_active';
 elsif (o.created_at at time zone 'Europe/Paris')::date<p_presented_on then why:='signed_up_before_presentation';
 elsif exists(select 1 from public.organizations x where x.id<>o.id and x.owner_id=o.owner_id and x.created_at<o.created_at) then why:='existing_organization';
 else why:=prospectos_private.partner_structure_conflict(p.id,o.id);
 end if;
 if why is not null then
  perform prospectos_private.partner_log(p.id,o.id,'ATTRIBUTION_REFUSED',jsonb_build_object('reason',why,'mode','PRESENTATION','presented_on',p_presented_on));
  return jsonb_build_object('attributed',false,'refused',why);
 end if;
 perform set_config('prospectos.partner_referral_change','on',true);
 update public.organizations set referred_by=p.id,referred_at=o.created_at,partner_presented_on=p_presented_on where id=o.id;
 perform set_config('prospectos.partner_referral_change','',true);
 perform prospectos_private.partner_log(p.id,o.id,'ATTRIBUTED',jsonb_build_object('mode','PRESENTATION','presented_on',p_presented_on,'note',left(trim(p_note),300)));
 return jsonb_build_object('attributed',true);
end $$;
revoke all on function public.attribute_presented_client(uuid,uuid,date,text) from public,anon;
grant execute on function public.attribute_presented_client(uuid,uuid,date,text) to authenticated;

-- Article 5: the day the partner's invoice for a statement arrived. Once per statement.
create or replace function public.record_partner_statement_invoice(p_statement_id uuid,p_received_on date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.partner_statements;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 select * into s from public.partner_statements where id=p_statement_id for update;
 if not found then raise exception 'partner_statement_not_found' using errcode='P0002'; end if;
 if exists(select 1 from public.partner_payouts where statement_id=s.id) then raise exception 'partner_statement_already_paid' using errcode='P0001'; end if;
 if not s.payable or prospectos_private.partner_statement_due(s.id)<=0 then raise exception 'partner_statement_nothing_due' using errcode='P0001'; end if;
 if exists(select 1 from public.partner_statement_invoices where statement_id=s.id) then raise exception 'partner_invoice_already_recorded' using errcode='P0001'; end if;
 if p_received_on is null or p_received_on>prospectos_private.paris_today() or p_received_on<(s.created_at at time zone 'Europe/Paris')::date then
  raise exception 'partner_invoice_date_invalid' using errcode='22023'; end if;
 insert into public.partner_statement_invoices(statement_id,received_on,created_by) values(s.id,p_received_on,auth.uid());
 perform prospectos_private.partner_log(s.partner_id,null,'INVOICE_RECEIVED',jsonb_build_object('statement_id',s.id,'month',s.month,'received_on',p_received_on));
 return jsonb_build_object('received_on',p_received_on,'due_on',p_received_on+30);
end $$;
revoke all on function public.record_partner_statement_invoice(uuid,date) from public,anon;
grant execute on function public.record_partner_statement_invoice(uuid,date) to authenticated;

-- « Payé » (replaces 052): what is still due on the statement (no threshold), only once the partner's invoice was received.
create or replace function public.mark_partner_statement_paid(p_statement_id uuid,p_paid_on date,p_reference text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.partner_statements; pay public.partner_payouts; inv public.partner_statement_invoices; due bigint;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 select * into s from public.partner_statements where id=p_statement_id for update;
 if not found then raise exception 'partner_statement_not_found' using errcode='P0002'; end if;
 -- One partner at a time: two transfers for the same partner are recorded one after the other.
 perform 1 from public.partners where id=s.partner_id for update;
 if exists(select 1 from public.partner_payouts where statement_id=s.id) then raise exception 'partner_statement_already_paid' using errcode='P0001'; end if;
 due:=prospectos_private.partner_statement_due(s.id);
 if not s.payable or due<=0 then raise exception 'partner_statement_nothing_due' using errcode='P0001'; end if;
 select * into inv from public.partner_statement_invoices where statement_id=s.id;
 if not found then raise exception 'partner_invoice_missing' using errcode='P0001'; end if;
 if p_paid_on is null or p_paid_on>prospectos_private.paris_today() or p_paid_on<inv.received_on then raise exception 'partner_paid_on_invalid' using errcode='22023'; end if;
 if length(trim(coalesce(p_reference,''))) not between 3 and 80 then raise exception 'partner_reference_invalid' using errcode='22023'; end if;
 insert into public.partner_payouts(partner_id,statement_id,amount_cents,paid_on,transfer_reference,created_by)
 values(s.partner_id,s.id,due,p_paid_on,trim(p_reference),auth.uid()) returning * into pay;
 perform prospectos_private.partner_log(s.partner_id,null,'PAYOUT',jsonb_build_object('statement_id',s.id,'month',s.month,'amount_cents',pay.amount_cents,
  'paid_on',p_paid_on,'reference',pay.transfer_reference));
 return jsonb_build_object('id',pay.id,'amount_cents',pay.amount_cents);
end $$;
revoke all on function public.mark_partner_statement_paid(uuid,date,text) from public,anon;
grant execute on function public.mark_partner_statement_paid(uuid,date,text) to authenticated;

-- A commission blocked by the structure rule: journaled once per payment, never silent.
create or replace function prospectos_private.partner_block_commission(p_partner uuid,p_org uuid,p_reason text,p_ref text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.partner_journal j where j.kind='COMMISSION_BLOCKED' and j.partner_id=p_partner and j.detail->>'payment'=p_ref) then
  perform prospectos_private.partner_log(p_partner,p_org,'COMMISSION_BLOCKED',jsonb_build_object('reason',p_reason,'payment',p_ref));
 end if;
end $$;
revoke all on function prospectos_private.partner_block_commission(uuid,uuid,text,text) from public,anon,authenticated;

-- invoice.paid (replaces 052): + the structure rule at every commission.
create or replace function public.record_partner_invoice(p_event_id text,p_invoice_id text,p_customer_id text,p_paid_at timestamptz,
 p_amount_paid_cents bigint,p_amount_paid_ht_cents bigint,p_currency text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid; o public.organizations; p public.partners; first_at timestamptz; amount bigint; why text;
begin
 if p_event_id !~ '^evt_[A-Za-z0-9]+$' or p_invoice_id !~ '^in_[A-Za-z0-9]+$' or p_paid_at is null
    or p_amount_paid_cents<0 or p_amount_paid_ht_cents<0 or p_amount_paid_ht_cents>p_amount_paid_cents then raise exception 'partner_invoice_invalid' using errcode='22023'; end if;
 if exists(select 1 from public.partner_commissions where stripe_invoice_id=p_invoice_id and kind='COMMISSION') then return jsonb_build_object('outcome','duplicate'); end if;
 if lower(coalesce(p_currency,''))<>'eur' then return jsonb_build_object('outcome','other_currency'); end if;
 select user_id into uid from prospectos_private.billing_accounts where stripe_customer_id=p_customer_id;
 if uid is null then return jsonb_build_object('outcome','unknown_customer'); end if;
 select * into o from public.organizations where owner_id=uid and referred_by is not null order by created_at limit 1;
 if not found then return jsonb_build_object('outcome','not_referred'); end if;
 select * into p from public.partners where id=o.referred_by;
 if p_amount_paid_cents=0 then return jsonb_build_object('outcome','nothing_paid'); end if;
 insert into public.partner_first_payments(organization_id,first_paid_at,stripe_invoice_id) values(o.id,p_paid_at,p_invoice_id) on conflict (organization_id) do nothing;
 select first_paid_at into first_at from public.partner_first_payments where organization_id=o.id;
 if p_paid_at>=first_at+interval '12 months' then return jsonb_build_object('outcome','outside_window'); end if;
 if p_paid_at<o.referred_at then return jsonb_build_object('outcome','before_referral'); end if;
 why:=prospectos_private.partner_structure_conflict(p.id,o.id);
 if why is not null then
  perform prospectos_private.partner_block_commission(p.id,o.id,why,p_invoice_id);
  return jsonb_build_object('outcome','blocked_structure','reason',why);
 end if;
 amount:=round(p_amount_paid_ht_cents*p.rate_percent/100);
 insert into public.partner_commissions(partner_id,organization_id,kind,source,stripe_invoice_id,stripe_event_id,paid_amount_cents,paid_amount_ht_cents,rate_percent,amount_cents,occurred_at)
 values(p.id,o.id,'COMMISSION','STRIPE',p_invoice_id,p_event_id,p_amount_paid_cents,p_amount_paid_ht_cents,p.rate_percent,amount,p_paid_at)
 on conflict do nothing;
 if not found then return jsonb_build_object('outcome','duplicate'); end if;
 return jsonb_build_object('outcome','recorded','amount_cents',amount,'partner_id',p.id);
end $$;
revoke all on function public.record_partner_invoice(text,text,text,timestamptz,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.record_partner_invoice(text,text,text,timestamptz,bigint,bigint,text) to service_role;

-- charge.refunded (replaces 052): unchanged rule, the line now carries its source.
create or replace function public.record_partner_refund(p_event_id text,p_charge_id text,p_invoice_id text,p_refunded_total_cents bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.partner_commissions; target bigint; already bigint; delta bigint;
begin
 if p_event_id !~ '^evt_[A-Za-z0-9]+$' or p_charge_id !~ '^(ch|py)_[A-Za-z0-9]+$' or p_invoice_id !~ '^in_[A-Za-z0-9]+$' or p_refunded_total_cents is null or p_refunded_total_cents<0 then
  raise exception 'partner_refund_invalid' using errcode='22023'; end if;
 if exists(select 1 from public.partner_commissions where stripe_event_id=p_event_id) then return jsonb_build_object('outcome','duplicate'); end if;
 select * into c from public.partner_commissions where stripe_invoice_id=p_invoice_id and kind='COMMISSION' for update;
 if not found or c.amount_cents=0 or c.paid_amount_cents=0 then return jsonb_build_object('outcome','no_commission'); end if;
 target:=-round(c.amount_cents::numeric*least(p_refunded_total_cents,c.paid_amount_cents)/c.paid_amount_cents);
 select coalesce(sum(amount_cents),0) into already from public.partner_commissions where stripe_invoice_id=p_invoice_id and kind='REFUND';
 delta:=target-already;
 if delta>=0 then return jsonb_build_object('outcome','duplicate'); end if;
 insert into public.partner_commissions(partner_id,organization_id,kind,source,stripe_invoice_id,stripe_charge_id,stripe_event_id,paid_amount_cents,paid_amount_ht_cents,rate_percent,amount_cents,occurred_at)
 values(c.partner_id,c.organization_id,'REFUND','STRIPE',p_invoice_id,p_charge_id,p_event_id,least(p_refunded_total_cents,c.paid_amount_cents),0,c.rate_percent,delta,now())
 on conflict do nothing;
 if not found then return jsonb_build_object('outcome','duplicate'); end if;
 return jsonb_build_object('outcome','recorded','amount_cents',delta);
end $$;
revoke all on function public.record_partner_refund(text,text,text,bigint) from public,anon,authenticated;
grant execute on function public.record_partner_refund(text,text,text,bigint) to service_role;

-- Quoted dedicated watch: « encaissé le … » on a VALIDATED statement → 30 % of its HT for the referring partner, in the
-- 12-month window from the client's first payment (Stripe or dedicated). The cash event is kept whatever the outcome.
create or replace function public.record_dedicated_cashed(p_statement_id uuid,p_cashed_on date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.dedicated_statements; o public.organizations; p public.partners; at timestamptz; first_at timestamptz; amount bigint; why text;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 select * into s from public.dedicated_statements where id=p_statement_id for update;
 if not found then raise exception 'dedicated_statement_not_found' using errcode='P0002'; end if;
 if s.validated_at is null then raise exception 'dedicated_statement_not_validated' using errcode='P0001'; end if;
 if p_cashed_on is null or p_cashed_on>prospectos_private.paris_today() or p_cashed_on<(s.generated_at at time zone 'Europe/Paris')::date then
  raise exception 'dedicated_cashed_on_invalid' using errcode='22023'; end if;
 if exists(select 1 from public.dedicated_cash_events where statement_id=s.id and kind='CASHED') then raise exception 'dedicated_already_cashed' using errcode='P0001'; end if;
 insert into public.dedicated_cash_events(statement_id,organization_id,kind,occurred_on,amount_ht_cents,created_by)
 values(s.id,s.organization_id,'CASHED',p_cashed_on,s.amount_ht_cents,auth.uid());
 at:=(p_cashed_on::timestamp+interval '12 hours') at time zone 'Europe/Paris';
 select * into o from public.organizations where id=s.organization_id;
 if o.referred_by is null then return jsonb_build_object('outcome','not_referred'); end if;
 select * into p from public.partners where id=o.referred_by;
 perform prospectos_private.partner_log(p.id,o.id,'DEDICATED_CASHED',jsonb_build_object('statement_id',s.id,'cashed_on',p_cashed_on,'amount_ht_cents',s.amount_ht_cents));
 if s.amount_ht_cents=0 then return jsonb_build_object('outcome','nothing_paid'); end if;
 insert into public.partner_first_payments(organization_id,first_paid_at,dedicated_statement_id) values(o.id,at,s.id) on conflict (organization_id) do nothing;
 select first_paid_at into first_at from public.partner_first_payments where organization_id=o.id;
 if at>=first_at+interval '12 months' then return jsonb_build_object('outcome','outside_window'); end if;
 if at<o.referred_at then return jsonb_build_object('outcome','before_referral'); end if;
 why:=prospectos_private.partner_structure_conflict(p.id,o.id);
 if why is not null then
  perform prospectos_private.partner_block_commission(p.id,o.id,why,'dedicated:'||s.id);
  return jsonb_build_object('outcome','blocked_structure','reason',why);
 end if;
 amount:=round(s.amount_ht_cents*p.rate_percent/100);
 insert into public.partner_commissions(partner_id,organization_id,kind,source,dedicated_statement_id,paid_amount_cents,paid_amount_ht_cents,rate_percent,amount_cents,occurred_at)
 values(p.id,o.id,'COMMISSION','DEDICATED',s.id,s.amount_ht_cents,s.amount_ht_cents,p.rate_percent,amount,at);
 return jsonb_build_object('outcome','recorded','amount_cents',amount,'partner_id',p.id);
end $$;
revoke all on function public.record_dedicated_cashed(uuid,date) from public,anon;
grant execute on function public.record_dedicated_cashed(uuid,date) to authenticated;

-- A refund on a cashed dedicated statement: the CUMULATIVE HT refunded so far; the negative lines reach
-- −commission × refunded / cashed, each entry adding only what is missing.
create or replace function public.record_dedicated_refund(p_statement_id uuid,p_refunded_total_ht_cents bigint,p_refunded_on date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.dedicated_statements; cashed public.dedicated_cash_events; c public.partner_commissions; target bigint; already bigint; delta bigint; at timestamptz;
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 select * into s from public.dedicated_statements where id=p_statement_id for update;
 if not found then raise exception 'dedicated_statement_not_found' using errcode='P0002'; end if;
 select * into cashed from public.dedicated_cash_events where statement_id=s.id and kind='CASHED';
 if not found then raise exception 'dedicated_not_cashed' using errcode='P0001'; end if;
 if p_refunded_total_ht_cents is null or p_refunded_total_ht_cents<=0 or p_refunded_total_ht_cents>cashed.amount_ht_cents then raise exception 'dedicated_refund_invalid' using errcode='22023'; end if;
 if p_refunded_on is null or p_refunded_on>prospectos_private.paris_today() or p_refunded_on<cashed.occurred_on then raise exception 'dedicated_refund_invalid' using errcode='22023'; end if;
 if exists(select 1 from public.dedicated_cash_events where statement_id=s.id and kind='REFUNDED' and amount_ht_cents>=p_refunded_total_ht_cents) then
  return jsonb_build_object('outcome','duplicate'); end if;
 insert into public.dedicated_cash_events(statement_id,organization_id,kind,occurred_on,amount_ht_cents,created_by)
 values(s.id,s.organization_id,'REFUNDED',p_refunded_on,p_refunded_total_ht_cents,auth.uid());
 select * into c from public.partner_commissions where dedicated_statement_id=s.id and kind='COMMISSION' and source='DEDICATED';
 if not found or c.amount_cents=0 then return jsonb_build_object('outcome','no_commission'); end if;
 target:=-round(c.amount_cents::numeric*p_refunded_total_ht_cents/c.paid_amount_ht_cents);
 select coalesce(sum(amount_cents),0) into already from public.partner_commissions where dedicated_statement_id=s.id and kind='REFUND';
 delta:=target-already;
 if delta>=0 then return jsonb_build_object('outcome','duplicate'); end if;
 at:=(p_refunded_on::timestamp+interval '12 hours') at time zone 'Europe/Paris';
 insert into public.partner_commissions(partner_id,organization_id,kind,source,dedicated_statement_id,paid_amount_cents,paid_amount_ht_cents,rate_percent,amount_cents,occurred_at)
 values(c.partner_id,c.organization_id,'REFUND','DEDICATED',s.id,p_refunded_total_ht_cents,0,c.rate_percent,delta,at);
 perform prospectos_private.partner_log(c.partner_id,c.organization_id,'DEDICATED_REFUND',jsonb_build_object('statement_id',s.id,'refunded_total_ht_cents',p_refunded_total_ht_cents,'amount_cents',delta));
 return jsonb_build_object('outcome','recorded','amount_cents',delta);
end $$;
revoke all on function public.record_dedicated_refund(uuid,bigint,date) from public,anon;
grant execute on function public.record_dedicated_refund(uuid,bigint,date) to authenticated;

-- Monthly statements (replaces 052): threshold 0, payable when the balance is positive. Every partner, terminated included.
create or replace function public.generate_partner_statements(p_month date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m date:=date_trunc('month',p_month)::date; e timestamptz; n int:=0; p record; s public.partner_statements; bal bigint;
begin
 if p_month is null or m>=prospectos_private.paris_month_start(now()) then raise exception 'partner_month_invalid' using errcode='22023'; end if;
 e:=((m+interval '1 month')::timestamp at time zone 'Europe/Paris');
 for p in select x.id from public.partners x where exists(select 1 from public.organizations o where o.referred_by=x.id and o.referred_at<e)
   or exists(select 1 from public.partner_commissions c where c.partner_id=x.id and c.occurred_at<e) loop
  if exists(select 1 from public.partner_statements where partner_id=p.id and month=m) then continue; end if;
  bal:=(select coalesce(sum(amount_cents),0) from public.partner_commissions where partner_id=p.id and occurred_at<e)
      -(select coalesce(sum(amount_cents),0) from public.partner_payouts where partner_id=p.id);
  insert into public.partner_statements(partner_id,month,referred_count,paying_clients,payments_count,month_commissions_cents,balance_cents,threshold_cents,payable)
  select p.id,m,
   (select count(*) from public.organizations o where o.referred_by=p.id and o.referred_at<e),
   (select count(distinct organization_id) from public.partner_commissions where partner_id=p.id and kind='COMMISSION' and amount_cents>0 and prospectos_private.paris_month_start(occurred_at)=m),
   (select count(*) from public.partner_commissions where partner_id=p.id and kind='COMMISSION' and prospectos_private.paris_month_start(occurred_at)=m),
   (select coalesce(sum(amount_cents),0) from public.partner_commissions where partner_id=p.id and prospectos_private.paris_month_start(occurred_at)=m),
   bal,0,bal>0
  on conflict (partner_id,month) do nothing returning * into s;
  if s.id is not null then
   n:=n+1;
   perform prospectos_private.partner_log(p.id,null,'STATEMENT_GENERATED',jsonb_build_object('statement_id',s.id,'month',m,'balance_cents',s.balance_cents,'payable',s.payable));
  end if;
 end loop;
 return jsonb_build_object('month',m,'generated',n);
end $$;
revoke all on function public.generate_partner_statements(date) from public,anon,authenticated;
grant execute on function public.generate_partner_statements(date) to service_role;

-- ── What a partner may see of a client: closed list, never a person ──────────────────────────────────────────────────
-- Status: ESSAI (trial running), ESSAI_TERMINE (trial over, never paid), ABONNE (paid plan or dedicated watch running),
-- RESILIE (paid once, nothing running now). Offer: Solo / Pro / Équipe (+ mensuel or annuel from the paid period) and
-- « Veille dédiée ». Amount: the HT taken into account for the commission.
create or replace function prospectos_private.partner_client_view(p_partner uuid,p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.organizations; e public.account_entitlements; b record; ded boolean; paid boolean; first_at timestamptz; ht bigint; offer text; status text; period text;
begin
 select * into o from public.organizations where id=p_org and referred_by=p_partner;
 if not found then return null; end if;
 select * into e from public.account_entitlements where user_id=o.owner_id;
 select current_period_start,current_period_end into b from prospectos_private.billing_accounts where user_id=o.owner_id;
 ded:=exists(select 1 from public.dedicated_contracts d where d.organization_id=o.id and d.status='ACTIVE');
 paid:=exists(select 1 from public.partner_first_payments f where f.organization_id=o.id)
       or exists(select 1 from public.partner_commissions c where c.organization_id=o.id and c.kind='COMMISSION');
 select first_paid_at into first_at from public.partner_first_payments where organization_id=o.id;
 select coalesce(sum(paid_amount_ht_cents),0) into ht from public.partner_commissions where organization_id=o.id and partner_id=p_partner and kind='COMMISSION';
 period:=case when b.current_period_end is not null and b.current_period_start is not null
  then case when b.current_period_end-b.current_period_start>interval '40 days' then 'annuel' else 'mensuel' end end;
 offer:=case when e.plan='PAID' then 'Solo' when e.plan='PRO' then 'Pro' when e.plan='TEAM' then 'Équipe' end;
 if offer is not null and period is not null then offer:=offer||' ('||period||')'; end if;
 if ded then offer:=coalesce(offer||' + ','')||'Veille dédiée'; end if;
 status:=case
  when ded or (e.plan in ('PAID','PRO','TEAM') and e.status='ACTIVE' and e.expires_at>now()) then 'ABONNE'
  when paid then 'RESILIE'
  when e.plan='BETA' and e.status='ACTIVE' and e.expires_at>now() then 'ESSAI'
  else 'ESSAI_TERMINE' end;
 return jsonb_build_object('organization',o.name,'signed_up_on',(o.created_at at time zone 'Europe/Paris')::date,'status',status,'offer',offer,
  'ht_cents',ht,'commission_until',case when first_at is not null then ((first_at+interval '12 months') at time zone 'Europe/Paris')::date end);
end $$;
revoke all on function prospectos_private.partner_client_view(uuid,uuid) from public,anon,authenticated;

-- The state of a statement for the partner and the cockpit: PAID, AWAITING_INVOICE, TO_PAY (with due_on), NOTHING_DUE.
create or replace function prospectos_private.partner_statement_view(p_statement uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'month',s.month,'referred_count',s.referred_count,'paying_clients',s.paying_clients,
  'payments_count',s.payments_count,'month_commissions_cents',s.month_commissions_cents,'balance_cents',s.balance_cents,
  'superseded',exists(select 1 from public.partner_statements l where l.partner_id=s.partner_id and l.month>s.month),
  'due_cents',greatest(prospectos_private.partner_statement_due(s.id),0),
  'state',case when x.id is not null then 'PAID' when not s.payable or prospectos_private.partner_statement_due(s.id)<=0 then 'NOTHING_DUE'
   when i.statement_id is null then 'AWAITING_INVOICE' else 'TO_PAY' end,
  'invoice_received_on',i.received_on,'due_on',i.received_on+30,
  'paid',case when x.id is not null then jsonb_build_object('paid_on',x.paid_on,'reference',x.transfer_reference,'amount_cents',x.amount_cents) end)
 from public.partner_statements s
 left join public.partner_statement_invoices i on i.statement_id=s.id
 left join public.partner_payouts x on x.statement_id=s.id
 where s.id=p_statement
$$;
revoke all on function prospectos_private.partner_statement_view(uuid) from public,anon,authenticated;

-- The partner's space (replaces 052). Closed when the contract is terminated.
create or replace function public.partner_space() returns jsonb
language plpgsql security definer set search_path='' as $$
declare pid uuid; p public.partners; m date:=prospectos_private.paris_month_start(now());
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 pid:=prospectos_private.my_partner_id();
 if pid is null then raise exception 'partner_not_found' using errcode='P0002'; end if;
 select * into p from public.partners where id=pid;
 if p.status='TERMINATED' then raise exception 'partner_terminated' using errcode='P0001'; end if;
 return jsonb_build_object(
  'partner',jsonb_build_object('name',p.name,'company',p.company,'code',p.code,'rate_percent',p.rate_percent,'status',p.status),
  'signups',(select count(*) from public.organizations o where o.referred_by=p.id),
  'paying_clients',(select count(distinct c.organization_id) from public.partner_commissions c where c.partner_id=p.id and c.kind='COMMISSION' and c.amount_cents>0),
  'month',m,
  'month_commissions_cents',(select coalesce(sum(c.amount_cents),0) from public.partner_commissions c where c.partner_id=p.id and prospectos_private.paris_month_start(c.occurred_at)=m),
  'balance_cents',(select coalesce(sum(c.amount_cents),0) from public.partner_commissions c where c.partner_id=p.id)-(select coalesce(sum(x.amount_cents),0) from public.partner_payouts x where x.partner_id=p.id),
  'threshold_cents',0,
  'clients',coalesce((select jsonb_agg(prospectos_private.partner_client_view(p.id,o.id) order by o.created_at desc)
   from (select id,created_at from public.organizations where referred_by=p.id order by created_at desc limit 500) o),'[]'::jsonb),
  'lines',coalesce((select jsonb_agg(jsonb_build_object('organization',org.name,'kind',c.kind,'source',c.source,
    'amount_cents',c.amount_cents,'base_ht_cents',case when c.kind='COMMISSION' then c.paid_amount_ht_cents end,'occurred_at',c.occurred_at) order by c.occurred_at desc,c.id desc)
   from (select * from public.partner_commissions where partner_id=p.id order by occurred_at desc,id desc limit 200) c join public.organizations org on org.id=c.organization_id),'[]'::jsonb),
  'statements',coalesce((select jsonb_agg(prospectos_private.partner_statement_view(s.id) order by s.month desc) from public.partner_statements s where s.partner_id=p.id),'[]'::jsonb)
 );
end $$;
revoke all on function public.partner_space() from public,anon;
grant execute on function public.partner_space() to authenticated;

-- The lines of one statement (its month), for the CSV: the partner (own statement, space open) or the administrator.
create or replace function public.partner_statement_lines(p_statement_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.partner_statements; p public.partners; e timestamptz;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 -- Neither the administrator nor a partner: refused before anything is read (tests/admin-refusals-db.mjs).
 if not prospectos_private.is_internal_admin() and prospectos_private.my_partner_id() is null then
  raise exception 'Admin access required' using errcode='42501'; end if;
 select * into s from public.partner_statements where id=p_statement_id;
 if not found then raise exception 'partner_statement_not_found' using errcode='P0002'; end if;
 select * into p from public.partners where id=s.partner_id;
 if not prospectos_private.is_internal_admin() then
  if prospectos_private.my_partner_id() is distinct from p.id then raise exception 'partner_statement_not_found' using errcode='P0002'; end if;
  if p.status='TERMINATED' then raise exception 'partner_terminated' using errcode='P0001'; end if;
 end if;
 return jsonb_build_object('partner',jsonb_build_object('company',p.company,'code',p.code),'statement',prospectos_private.partner_statement_view(s.id),
  'lines',coalesce((select jsonb_agg(jsonb_build_object('organization',org.name,'occurred_at',c.occurred_at,'kind',c.kind,'source',c.source,
    'base_ht_cents',case when c.kind='COMMISSION' then c.paid_amount_ht_cents end,'rate_percent',c.rate_percent,'amount_cents',c.amount_cents) order by c.occurred_at,c.id)
   from public.partner_commissions c join public.organizations org on org.id=c.organization_id
   where c.partner_id=p.id and prospectos_private.paris_month_start(c.occurred_at)=s.month),'[]'::jsonb));
end $$;
revoke all on function public.partner_statement_lines(uuid) from public,anon;
grant execute on function public.partner_statement_lines(uuid) to authenticated;

-- The cockpit (replaces 052): + status/termination, Pro access, clients, blocks with their reason, statement states,
-- dedicated statements of referred clients to key « encaissé le … ».
create or replace function public.partner_admin_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 return jsonb_build_object(
  'partners',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'company',p.company,'siret',p.siret,'email',p.email,'code',p.code,
    'rate_percent',p.rate_percent,'status',p.status,'terminated_at',p.terminated_at,'has_account',p.user_id is not null,'created_at',p.created_at,
    'pro_access',exists(select 1 from public.account_entitlements e where e.user_id=p.user_id and e.plan='PRO' and e.status='ACTIVE' and e.expires_at=prospectos_private.partner_pro_until()),
    'signups',(select count(*) from public.organizations o where o.referred_by=p.id),
    'paying_clients',(select count(distinct c.organization_id) from public.partner_commissions c where c.partner_id=p.id and c.kind='COMMISSION' and c.amount_cents>0),
    'earned_cents',(select coalesce(sum(c.amount_cents),0) from public.partner_commissions c where c.partner_id=p.id),
    'paid_cents',(select coalesce(sum(x.amount_cents),0) from public.partner_payouts x where x.partner_id=p.id),
    'balance_cents',(select coalesce(sum(c.amount_cents),0) from public.partner_commissions c where c.partner_id=p.id)-(select coalesce(sum(x.amount_cents),0) from public.partner_payouts x where x.partner_id=p.id),
    'clients',coalesce((select jsonb_agg(prospectos_private.partner_client_view(p.id,o.id)||jsonb_build_object('organization_id',o.id,'presented_on',o.partner_presented_on) order by o.created_at desc)
      from public.organizations o where o.referred_by=p.id),'[]'::jsonb),
    'blocks',coalesce((select jsonb_agg(jsonb_build_object('at',j.created_at,'kind',j.kind,'organization_id',j.organization_id,
      'organization',(select name from public.organizations x where x.id=j.organization_id),'reason',j.detail->>'reason','mode',j.detail->>'mode') order by j.created_at desc)
      from (select * from public.partner_journal where partner_id=p.id and kind in ('ATTRIBUTION_REFUSED','COMMISSION_BLOCKED') order by created_at desc limit 100) j),'[]'::jsonb))
   order by p.created_at desc) from public.partners p),'[]'::jsonb),
  'to_pay',coalesce((select jsonb_agg(prospectos_private.partner_statement_view(s.id)||jsonb_build_object('partner_id',s.partner_id,'partner',p.company,'code',p.code) order by s.month,p.company)
   from public.partner_statements s join public.partners p on p.id=s.partner_id
   where s.payable and not exists(select 1 from public.partner_payouts x where x.statement_id=s.id)
    and prospectos_private.partner_statement_due(s.id)>0),'[]'::jsonb),
  'statements',coalesce((select jsonb_agg(prospectos_private.partner_statement_view(s.id)||jsonb_build_object('partner_id',s.partner_id) order by s.month desc)
   from (select * from public.partner_statements order by month desc limit 200) s),'[]'::jsonb),
  'dedicated',coalesce((select jsonb_agg(jsonb_build_object('statement_id',d.id,'organization_id',d.organization_id,'organization',o.name,'partner_id',o.referred_by,
    'month',d.month,'amount_ht_cents',d.amount_ht_cents,'validated',d.validated_at is not null,
    'cashed_on',(select occurred_on from public.dedicated_cash_events c where c.statement_id=d.id and c.kind='CASHED'),
    'refunded_ht_cents',(select max(amount_ht_cents) from public.dedicated_cash_events c where c.statement_id=d.id and c.kind='REFUNDED')) order by d.month desc)
   from public.dedicated_statements d join public.organizations o on o.id=d.organization_id where o.referred_by is not null),'[]'::jsonb),
  'applications',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'company',a.company,'siret',a.siret,'email',a.email,'pitch',a.pitch,'created_at',a.created_at,
    'is_partner',exists(select 1 from public.partners p where p.email=a.email)) order by a.created_at desc) from (select * from public.partner_applications order by created_at desc limit 100) a),'[]'::jsonb)
 );
end $$;
revoke all on function public.partner_admin_overview() from public,anon;
grant execute on function public.partner_admin_overview() to authenticated;

-- Organizations the administrator may attribute by hand: search by name (cockpit), never referred ones.
create or replace function public.partner_find_organizations(p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q text:=trim(coalesce(p_query,''));
begin
 if not prospectos_private.is_internal_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if length(q)<2 then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'created_on',(o.created_at at time zone 'Europe/Paris')::date) order by o.created_at desc)
  from (select * from public.organizations where referred_by is null and name ilike '%'||replace(replace(q,'%',''),'_','')||'%' order by created_at desc limit 20) o),'[]'::jsonb);
end $$;
revoke all on function public.partner_find_organizations(text) from public,anon;
grant execute on function public.partner_find_organizations(text) to authenticated;

commit;
