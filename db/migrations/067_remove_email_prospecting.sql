-- 067 — Suppression de la prospection par e-mail (owner decision of 5 Dec. 2026, after PR D1).
-- ProspectOS no longer writes to prospects by e-mail: the Self-Outreach engine (035, 037) is removed — its tables were
-- empty in production when this was decided — with its functions. Kept on purpose:
-- - public.outreach_suppressions (every refusal, as an unreadable key since 065), prospectos_private.suppression_key,
--   its trigger, prospectos_private.outreach_is_suppressed_email and public.outreach_is_suppressed (server only): a
--   refusal stays recorded and checkable;
-- - public.outreach and public.outreach_style_profiles (027, « Préparer le message »: drafts a person copies), untouched;
-- - the transactional e-mail to ProspectOS's own users (morning recap, notifications), which uses no table here.
-- 1. public.purge_inactive_contacts (048) keeps its signature and its rule for channels; it no longer reads the removed
--    contacts and candidates (its report loses the « contacts » count).
-- 2. The functions of 035/037 that worked on the removed tables are dropped, then the 8 tables.
-- 3. outreach_suppressions.source_candidate_id pointed to a removed candidate (null on every production row): dropped.
-- Not touched: billing, entitlements, quotas, policies of other tables, evidence, observations, prospects, outreach drafts.
-- Rollback: re-apply 035_self_outreach.sql and 037_outreach_booking_meetings.sql (empty tables), then restore
--   public.purge_inactive_contacts from 048_retention.sql. Rows are not restorable: there were none.
begin;

-- 1. Retention: channels only.
create or replace function public.purge_inactive_contacts(p_limit int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ids uuid[];ch int;
begin
 if p_limit is null or p_limit<1 or p_limit>20000 then raise exception 'Invalid limit' using errcode='22023'; end if;
 select coalesce(array_agg(id),'{}') into ids from (
  select p.id from public.prospects p
  where exists(select 1 from public.channels c where c.prospect_id=p.id and c.kind<>'website')
    and greatest(p.updated_at,p.created_at,
     coalesce((select max(e.created_at) from public.events e where e.prospect_id=p.id),'-infinity'),
     coalesce((select max(c.created_at) from public.channels c where c.prospect_id=p.id),'-infinity'))
     < now()-interval '3 years'
  limit p_limit) x;
 delete from public.channels where prospect_id=any(ids) and kind<>'website';get diagnostics ch=row_count;
 return jsonb_build_object('prospects',coalesce(array_length(ids,1),0),'channels',ch);
end $$;
revoke all on function public.purge_inactive_contacts(int) from public,anon,authenticated;
grant execute on function public.purge_inactive_contacts(int) to service_role;

-- 2. The engine's functions, then its tables.
drop function if exists public.add_outreach_contact(uuid,text,text,text,text,text,text,text);
drop function if exists public.claim_outreach_sends(uuid[],text,int,int,int);
drop function if exists public.complete_outreach_send(uuid,uuid,text,text,text,int);
drop function if exists public.create_outreach_booking_reply(uuid,text,text);
drop function if exists public.create_outreach_campaign(uuid,text,boolean,int);
drop function if exists public.create_outreach_candidate(uuid,uuid,uuid,uuid[],jsonb,jsonb);
drop function if exists public.create_outreach_followup(uuid,text,text,jsonb,jsonb);
drop function if exists public.outreach_followups_due(uuid[],int);
drop function if exists public.outreach_metrics(uuid);
drop function if exists public.outreach_send_permitted(uuid,uuid);
drop function if exists public.record_outreach_inbound(jsonb);
drop function if exists public.record_outreach_meeting(uuid,timestamptz);
drop function if exists public.review_outreach_message(uuid,text,text,text,text);
drop function if exists public.set_outreach_campaign_booking(uuid,text);
drop function if exists public.set_outreach_meeting_status(uuid,text);
drop function if exists public.set_outreach_outcome(uuid,text,text);
drop function if exists public.suppress_outreach_email(uuid,text,text);
drop function if exists prospectos_private.outreach_event(uuid,uuid,uuid,uuid,text,text,text,jsonb);
drop function if exists prospectos_private.outreach_stop_email(text,text);
drop function if exists prospectos_private.outreach_stop_followups(uuid,text);
drop function if exists prospectos_private.outreach_text_refused(text);

drop table if exists public.outreach_meetings;
drop table if exists public.outreach_events;
drop table if exists public.outreach_inbound;
drop table if exists public.outreach_messages;
drop table if exists public.outreach_candidates;
drop table if exists public.outreach_contacts;
drop table if exists public.outreach_daily_counters;
drop table if exists public.outreach_campaigns;
-- The access helpers last: the removed tables' read policies used them.
drop function if exists prospectos_private.require_self_outreach_org(uuid);
drop function if exists prospectos_private.self_outreach_member(uuid);
drop function if exists prospectos_private.self_outreach_org_allowed(uuid);

-- 3. The suppression list stays; its link to a removed candidate goes.
alter table public.outreach_suppressions drop column if exists source_candidate_id;

commit;
