-- 066 — Les liens WhatsApp sont des numéros (owner decision of 5 Dec. 2026, after PR D1 / migration 065).
-- A WhatsApp link that carries a number (wa.me/33612345678, wa.me/+33…, wa.me/0612…, api.whatsapp.com/send?phone=…,
-- whatsapp://send?phone=…, with or without the country code) is a phone number: it is masked like one, everywhere 065
-- masks — prospect_observations, evidence, discovery_results — and a contact channel can no longer carry one.
-- « Afficher le téléphone » (064, PR B2) is the only way to see the number, with its checks; it keeps nothing.
-- 1. prospectos_private.mask_contacts(text) also masks these links (the same pattern as WHATSAPP_RE in
--    src/domain/contact-mask.ts; tests pin both). The masking trigger of 065 uses it unchanged.
-- 2. What is already stored is masked through the same trigger; a confirmed evidence keeps its confirmation (status,
--    verified_by) — only its excerpt changes (owner decision 2 of D1, option a).
-- 3. A channel whose value carries such a link is deleted; the channels' check is validated again.
-- Not touched: billing, entitlements, quotas, policies, memberships, scoring, outreach, suppressions, identifiers.
-- Rollback (masked texts cannot come back — that is the point): restore prospectos_private.mask_contacts from 065.
begin;

create or replace function prospectos_private.mask_contacts(p text) returns text
language sql immutable parallel safe set search_path='' as $$
 select case when p is null then null else
  regexp_replace(
   regexp_replace(
    regexp_replace(p,'(https?:\/\/)?(www\.)?(wa\.me\/|(api\.whatsapp\.com\/send\/?|whatsapp:\/\/send\/?)\?([^\s"''<>&]*&)*phone=)(\+|%2[Bb])?[0-9]{6,15}(?![0-9])','[numéro masqué]','gi'),
    '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+','[e-mail masqué]','g'),
   '(\+33\s*(\(0\)\s*)?|(?<![0-9A-Za-z-])(0033\s*|0))[1-9]([ .-]?[0-9]{2}){4}(?![0-9])','[numéro masqué]','g') end
$$;
revoke all on function prospectos_private.mask_contacts(text) from public,anon;
grant execute on function prospectos_private.mask_contacts(text) to authenticated,service_role;

-- 2. What is already stored (the 065 trigger rewrites each touched row).
update public.prospect_observations o set observation_type=o.observation_type
 where prospectos_private.mask_contacts((to_jsonb(o)-'id'-'content_hash')::text)<>(to_jsonb(o)-'id'-'content_hash')::text;
alter table public.evidence disable trigger evidence_guard;
alter table public.evidence disable trigger evidence_event;
update public.evidence e set excerpt=e.excerpt
 where prospectos_private.mask_contacts(concat_ws(' ',e.excerpt,to_jsonb(e)->>'note'))<>concat_ws(' ',e.excerpt,to_jsonb(e)->>'note');
alter table public.evidence enable trigger evidence_guard;
alter table public.evidence enable trigger evidence_event;
update public.discovery_results d set reason=d.reason
 where prospectos_private.mask_contacts((to_jsonb(d)-'id'-'dedupe_key'-'external_id')::text)<>(to_jsonb(d)-'id'-'dedupe_key'-'external_id')::text;

-- 3. Channels: a WhatsApp link with a number is a phone.
delete from public.channels where prospectos_private.mask_contacts(value)<>value or prospectos_private.mask_contacts(source_url)<>source_url;
alter table public.channels drop constraint if exists channels_no_contact_data;
alter table public.channels add constraint channels_no_contact_data
 check(kind not in ('phone','email') and prospectos_private.mask_contacts(value)=value);

commit;
