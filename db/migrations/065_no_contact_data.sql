-- 065 — Aucune coordonnée stockée (PR D1, owner decisions of 5 Dec. 2026).
-- ProspectOS stores no phone number and no e-mail address of a prospect. « Afficher le téléphone » (064, PR B2) is the
-- only way to see a company's number, with its checks (opposition, sole trader, daily cap), and it keeps nothing.
-- 1. prospectos_private.mask_contacts(text) / mask_contacts_json(jsonb): French phone numbers become « [numéro masqué] »,
--    e-mail addresses « [e-mail masqué] » — the same patterns as src/domain/contact-mask.ts (tests pin both).
-- 2. A trigger masks every text written to public.prospect_observations, public.evidence and public.discovery_results
--    (whatever the path: RPC, API, direct write); discovery_results.phone is always null. A former PHONE_RAW observation
--    is written as PHONE_PUBLISHED: « un numéro est publié sur le site », without the number.
-- 3. Purge of what is already stored, through the same masking. An evidence a person confirmed keeps its confirmation
--    (status, verified_by): only its excerpt is masked (owner decision 2, option a) — scores do not move.
-- 4. public.channels: the phone and e-mail channels are deleted; a channel can no longer be a phone, an e-mail, nor
--    carry one in its value.
-- 5. public.outreach_suppressions keeps every refusal, as an unreadable key (sha256 of the lower-cased address):
--    the list still blocks the address, nobody can read it back. Lookups go through prospectos_private.suppression_key.
-- Not touched: billing, entitlements, quotas, policies, memberships, scoring functions, the review of evidence, outreach.
-- Rollback (the masked texts cannot come back — that is the point): drop trigger mask_contact_data on the three tables,
--   drop trigger outreach_suppressions_key on public.outreach_suppressions; alter table public.channels drop constraint
--   channels_no_contact_data; restore outreach_is_suppressed_email from 035 (suppressions stay hashed);
--   drop function prospectos_private.mask_contact_data(), prospectos_private.mask_row(jsonb,text[],text[]),
--   prospectos_private.mask_contacts_json(jsonb),
--   prospectos_private.mask_contacts(text), prospectos_private.suppression_key(text), prospectos_private.key_suppression().
begin;

-- 1. The masking (immutable: used by a check constraint).
create or replace function prospectos_private.mask_contacts(p text) returns text
language sql immutable parallel safe set search_path='' as $$
 select case when p is null then null else
  regexp_replace(
   regexp_replace(p,'[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+','[e-mail masqué]','g'),
   '(\+33\s*(\(0\)\s*)?|(?<![0-9A-Za-z-])(0033\s*|0))[1-9]([ .-]?[0-9]{2}){4}(?![0-9])','[numéro masqué]','g') end
$$;
create or replace function prospectos_private.mask_contacts_json(p jsonb) returns jsonb
language sql immutable parallel safe set search_path='' as $$
 select case when p is null then null else prospectos_private.mask_contacts(p::text)::jsonb end
$$;
-- Pure functions, run by the masking trigger and the channels' check in the writer's own session: members and the
-- server may execute them (they read nothing); anonymous visitors may not.
revoke all on function prospectos_private.mask_contacts(text) from public,anon;
revoke all on function prospectos_private.mask_contacts_json(jsonb) from public,anon;
grant execute on function prospectos_private.mask_contacts(text) to authenticated,service_role;
grant execute on function prospectos_private.mask_contacts_json(jsonb) to authenticated,service_role;

-- 2. Every write is masked. The columns are named, read through the row's JSON form: a column a database does not have
--    (production carries a few the migrations never created) is simply skipped.
create or replace function prospectos_private.mask_row(p_row jsonb,p_text text[],p_json text[]) returns jsonb
language plpgsql immutable set search_path='' as $$
declare r jsonb:=p_row; k text;
begin
 foreach k in array p_text loop
  if r ? k and jsonb_typeof(r->k)='string' then r:=jsonb_set(r,array[k],to_jsonb(prospectos_private.mask_contacts(r->>k))); end if;
 end loop;
 foreach k in array p_json loop
  if r ? k and jsonb_typeof(r->k) in ('object','array','string') then r:=jsonb_set(r,array[k],prospectos_private.mask_contacts_json(r->k)); end if;
 end loop;
 return r;
end $$;
revoke all on function prospectos_private.mask_row(jsonb,text[],text[]) from public,anon;
grant execute on function prospectos_private.mask_row(jsonb,text[],text[]) to authenticated,service_role;
create or replace function prospectos_private.mask_contact_data() returns trigger
language plpgsql security invoker set search_path='' as $$
declare r jsonb:=to_jsonb(new);
begin
 if TG_TABLE_NAME='prospect_observations' then
  if r->>'observation_type'='PHONE_RAW' then
   r:=r||jsonb_build_object('observation_type','PHONE_PUBLISHED',
    'claim','Un numéro de téléphone est publié sur le site (non enregistré : « Afficher le téléphone » le lit sur demande).');
  end if;
  r:=prospectos_private.mask_row(r,array['claim','source_excerpt','source_title','content'],array['metadata']);
 elsif TG_TABLE_NAME='evidence' then
  r:=prospectos_private.mask_row(r,array['excerpt','note'],array[]::text[]);
 elsif TG_TABLE_NAME='discovery_results' then
  if r ? 'phone' then r:=jsonb_set(r,'{phone}','null'::jsonb); end if;
  r:=prospectos_private.mask_row(r,array['company_name','name','address','source_title','reason'],array['raw_payload','normalized_payload','raw_data']);
 end if;
 new:=jsonb_populate_record(new,r);
 return new;
end $$;
revoke all on function prospectos_private.mask_contact_data() from public,anon;
drop trigger if exists mask_contact_data on public.prospect_observations;
create trigger mask_contact_data before insert or update on public.prospect_observations for each row execute function prospectos_private.mask_contact_data();
drop trigger if exists mask_contact_data on public.evidence;
create trigger mask_contact_data before insert or update on public.evidence for each row execute function prospectos_private.mask_contact_data();
drop trigger if exists mask_contact_data on public.discovery_results;
create trigger mask_contact_data before insert or update on public.discovery_results for each row execute function prospectos_private.mask_contact_data();

-- 3. Purge. The masking trigger rewrites each row touched here (a row is touched when its JSON form changes once masked,
--    or carries a phone column, or is a former PHONE_RAW observation). Evidence: its own guard (verified_by from the
--    session) and audit trigger (a member's session) are off for this statement only, so a confirmed evidence keeps who
--    confirmed it — only its excerpt changes.
update public.prospect_observations o set observation_type=o.observation_type
 where o.observation_type='PHONE_RAW' or prospectos_private.mask_contacts((to_jsonb(o)-'id'-'content_hash')::text)<>(to_jsonb(o)-'id'-'content_hash')::text;
alter table public.evidence disable trigger evidence_guard;
alter table public.evidence disable trigger evidence_event;
update public.evidence e set excerpt=e.excerpt
 where prospectos_private.mask_contacts(concat_ws(' ',e.excerpt,to_jsonb(e)->>'note'))<>concat_ws(' ',e.excerpt,to_jsonb(e)->>'note');
alter table public.evidence enable trigger evidence_guard;
alter table public.evidence enable trigger evidence_event;
update public.discovery_results d set reason=d.reason
 where d.phone is not null or prospectos_private.mask_contacts((to_jsonb(d)-'id'-'dedupe_key'-'external_id')::text)<>(to_jsonb(d)-'id'-'dedupe_key'-'external_id')::text;

-- 4. Contact channels: no phone, no e-mail, ever.
delete from public.channels where kind in ('phone','email') or prospectos_private.mask_contacts(value)<>value;
alter table public.channels drop constraint if exists channels_no_contact_data;
alter table public.channels add constraint channels_no_contact_data
 check(kind not in ('phone','email') and prospectos_private.mask_contacts(value)=value);

-- 5. Suppression list: kept, unreadable.
create or replace function prospectos_private.suppression_key(p text) returns text
language sql immutable parallel safe set search_path='' as $$
 select case when p is null then null
  when lower(trim(p)) ~ '^sha256:[0-9a-f]{64}$' then lower(trim(p))
  else 'sha256:'||encode(sha256(convert_to(lower(trim(p)),'UTF8')),'hex') end
$$;
revoke all on function prospectos_private.suppression_key(text) from public,anon,authenticated;
grant execute on function prospectos_private.suppression_key(text) to service_role;
create or replace function prospectos_private.key_suppression() returns trigger
language plpgsql security invoker set search_path='' as $$
begin new.email:=prospectos_private.suppression_key(new.email); return new; end $$;
revoke all on function prospectos_private.key_suppression() from public,anon,authenticated;
do $$ declare c text; begin
 for c in select conname from pg_constraint where conrelid='public.outreach_suppressions'::regclass and contype='c' and pg_get_constraintdef(oid) like '%email%' loop
  execute format('alter table public.outreach_suppressions drop constraint %I',c);
 end loop;
end $$;
update public.outreach_suppressions set email=prospectos_private.suppression_key(email) where email !~ '^sha256:[0-9a-f]{64}$';
alter table public.outreach_suppressions add constraint outreach_suppressions_email_key_only check(email ~ '^sha256:[0-9a-f]{64}$');
drop trigger if exists outreach_suppressions_key on public.outreach_suppressions;
create trigger outreach_suppressions_key before insert or update on public.outreach_suppressions for each row execute function prospectos_private.key_suppression();
create or replace function prospectos_private.outreach_is_suppressed_email(p_email text) returns boolean
language sql stable set search_path='' as $$ select exists(select 1 from public.outreach_suppressions where email=prospectos_private.suppression_key(p_email)) $$;
revoke all on function prospectos_private.outreach_is_suppressed_email(text) from public,anon,authenticated;

commit;
