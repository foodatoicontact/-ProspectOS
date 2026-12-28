// Owner decision (5 Dec. 2026, PR D1): a fresh analysis writes PHONE_PUBLISHED (the number masked), titled « Numéro de
// téléphone publié sur le site »; a legacy stored PHONE_RAW row is still shown the same way (context only).
// ICP evidence mapping + human-readable evidence UX. Pure unit tests (no network, no database: the SQL
// side — storage, review, re-analysis, tenant isolation — is covered by tests/icp-evidence-mapping-db.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {ObservationService,EvidenceProposalService} from '../src/discovery/observations.ts';
import {prioritizeObservations} from '../src/discovery/services.ts';
import {toStorageSafeObservation} from '../src/discovery/repository.ts';
import {ICP_SIGNAL_PREFIX,icpSignalType,icpSignalHash,conceptsForLabel} from '../src/discovery/strategies/icp-concepts.ts';
import {presentObservations,presentObservation,ICP_SIGNAL_TYPE_PREFIX,evidenceAnchorId,criterionAnchorId} from '../src/components/evidence-presentation.ts';
import {scoreProspect,type Criterion,type Evidence} from '../src/domain/core.ts';
import type {Observation,StoredObservation} from '../src/discovery/types.ts';

// Padel Tolosa regression: the project's ICP is plain data; no code knows this customer or sector.
const ICP:Criterion[]=[
 {key:'infra',label:'Infrastructure sportive physique réservable',weight:30},
 {key:'slot',label:'Réservation par créneau / à l’heure',weight:25},
 {key:'multi',label:'Capacité multi-terrains / multi-espaces',weight:20},
 {key:'hours',label:'Amplitude horaire étendue',weight:10},
 {key:'groups',label:'Offres groupes / entreprises / événements',weight:15},
];
const OBS_A='4 Terrains indoor + 1 terrain de badminton';
const OBS_B='Créneaux de 1h30 disponibles tous les jours de 7h30 à 00h.';
const URL_='https://padel.fixture.example/';
const html=(body:string)=>`<html><head><title>Padel Tolosa</title></head><body><h1>Padel Tolosa</h1>${body}</body></html>`;
const PADEL=html(`<p>${OBS_A}</p><p>${OBS_B}</p><p>Tél : 05 61 00 00 00</p>`);
const extract=(page:string,criteria=ICP)=>new ObservationService().extract(page,URL_,criteria,'official_website',new Date('2026-09-20T10:00:00Z'));
const proposalFor=(obs:Observation[],key:string)=>obs.find(o=>o.criterion===key&&o.observation_type.startsWith(ICP_SIGNAL_PREFIX));
const NOW=new Date('2026-09-21T10:00:00Z');
// What the existing review RPC does to the linked evidence (review_discovery_observation): status only,
// verified_by set by evidence_guard from the authenticated human.
const humanReview=(e:Evidence,decision:'confirm'|'contradict',user='human-1'):Evidence=>({...e,status:decision==='confirm'?'VERIFIED':'CONTRADICTED',verified_by:user});
const stored=(o:Observation,extra:Partial<StoredObservation>={}):StoredObservation=>({...toStorageSafeObservation(o),id:crypto.randomUUID(),prospect_id:'p1',organization_id:'o1',evidence_id:o.criterion&&o.value!==null&&o.status!=='UNKNOWN'?crypto.randomUUID():null,review_status:'NOT_VERIFIED',...extra});

test('1 — a relevant observation proposes an ICP criterion: the multi-terrain sentence → "Capacité multi-terrains / multi-espaces"',()=>{
 const p=proposalFor(extract(PADEL),'multi');
 assert.ok(p);
 assert.equal(p.source_excerpt,OBS_A);
 assert.equal(p.status,'INFERRED');assert.equal(p.value,true);
 assert.equal(p.observation_type,'ICP_SIGNAL:multi');
 assert.match(p.claim,/5 terrains/);assert.match(p.claim,/Capacité multi-terrains \/ multi-espaces/);assert.match(p.claim,/confirmer par un humain/);
});
test('1 — the schedule sentence → "Amplitude horaire étendue" (16,5 h a day, every day)',()=>{
 const p=proposalFor(extract(PADEL),'hours');
 assert.ok(p);assert.equal(p.source_excerpt,OBS_B);assert.match(p.claim,/16,5 h par jour, tous les jours/);
});
test('2 — a proposal never changes the score: it becomes INFERRED_UNCONFIRMED evidence, score 0',()=>{
 const obs=extract(PADEL);const evidence=new EvidenceProposalService().propose(obs,ICP);
 assert.ok(evidence.length>=3);
 assert.ok(evidence.every(e=>e.status==='INFERRED_UNCONFIRMED'&&e.verified_by===null));
 assert.equal(scoreProspect(ICP,evidence,NOW).score,0);
 assert.ok(scoreProspect(ICP,evidence,NOW).breakdown.every(b=>b.points===0&&b.state==='UNKNOWN'));
});
test('3 — a SUPPOSÉE (INFERRED_UNCONFIRMED) evidence gives no point, whatever its confidence',()=>{
 const e:Evidence={id:'e',criterion:'multi',value:true,status:'INFERRED_UNCONFIRMED',source_url:URL_,excerpt:OBS_A,observed_at:'2026-09-20T10:00:00Z',verified_by:null};
 assert.equal(scoreProspect(ICP,[e],NOW).score,0);
 // Even a (forged) verified_by without the VERIFIED status is not enough.
 assert.equal(scoreProspect(ICP,[{...e,verified_by:'someone'}],NOW).score,0);
});
test('4 — an OBSERVED, non-verified evidence gives no point',()=>{
 const e:Evidence={id:'e',criterion:'multi',value:true,status:'NOT_VERIFIED',source_url:URL_,excerpt:OBS_A,observed_at:'2026-09-20T10:00:00Z',verified_by:null};
 assert.equal(scoreProspect(ICP,[e],NOW).score,0);
});
test('5 — human validation → VERIFIED → the existing engine recomputes the score with the ICP weight (+20)',()=>{
 const evidence=new EvidenceProposalService().propose(extract(PADEL),ICP);
 const next=evidence.map(e=>e.criterion==='multi'?humanReview(e,'confirm'):e);
 const s=scoreProspect(ICP,next,NOW);
 assert.equal(s.score,20);
 assert.equal(s.breakdown.find(b=>b.key==='multi')!.state,'TRUE');
});
test('6 — human rejection → CONTRADICTED → no point',()=>{
 const evidence=new EvidenceProposalService().propose(extract(PADEL),ICP);
 assert.equal(scoreProspect(ICP,evidence.map(e=>e.criterion==='multi'?humanReview(e,'contradict'):e),NOW).score,0);
});
test('7 — ambiguous sentences stay without proposal (À CONFIRMER): negation, lone keyword, single unit, short opening hours',()=>{
 const cases=[
  'Pas de terrain couvert pour le moment : 4 terrains extérieurs en projet, sans réservation.',
  'Nos terrains sont magnifiques.',
  'Un terrain de padel.',
  'Ouvert de 9h à 18h.',
  'Horaires : 10h - 19h du lundi au vendredi.',
  'Les créneaux ne sont pas encore disponibles.',
  'Réservation impossible par téléphone.',
 ];
 for(const sentence of cases){
  const obs=extract(html(`<p>${sentence}</p>`));
  assert.ok(!obs.some(o=>o.observation_type.startsWith(ICP_SIGNAL_PREFIX)),`no proposal for: ${sentence}`);
 }
});
test('7 — a criterion whose label names no concept never receives a proposal, even when the page is rich',()=>{
 const other:Criterion[]=[{key:'budget',label:'Budget marketing élevé',weight:100}];
 assert.deepEqual(conceptsForLabel(other[0].label),[]);
 assert.ok(!extract(PADEL,other).some(o=>o.observation_type.startsWith(ICP_SIGNAL_PREFIX)));
});
test('7 — a unit the label does not name is not counted ("multi-sites" ignores "4 terrains")',()=>{
 const sites:Criterion[]=[{key:'sites',label:'Réseau multi-sites',weight:100}];
 assert.equal(proposalFor(extract(PADEL,sites),'sites'),undefined);
 assert.ok(proposalFor(extract(html('<p>Nos 3 agences à Lyon, Paris et Nantes.</p>'),sites),'sites'));
});
test('8 — one sentence can propose several criteria, each as its own row, none validated automatically',()=>{
 const obs=extract(PADEL);const hours=proposalFor(obs,'hours')!,slot=proposalFor(obs,'slot')!;
 assert.equal(hours.source_excerpt,OBS_B);assert.equal(slot.source_excerpt,OBS_B);
 assert.notEqual(hours.observation_type,slot.observation_type,'distinct storage keys: each is reviewable separately');
 assert.ok(obs.every(o=>(o.status as string)!=='VERIFIED'));
 assert.deepEqual(proposalFor(obs,'infra'),undefined);assert.deepEqual(proposalFor(obs,'groups'),undefined);
});
test('8 — group / company / event offers and bookable facilities are proposed only on explicit wording',()=>{
 const obs=extract(html('<p>Privatisation des terrains et séminaires pour les entreprises.</p><p>Réservez votre terrain en ligne.</p>'));
 assert.match(proposalFor(obs,'groups')!.claim,/offre entreprises et une offre événements/);
 assert.equal(proposalFor(obs,'infra')!.source_excerpt,'Réservez votre terrain en ligne.');
});
test('Invariant — the mapping module can only ever produce INFERRED proposals: no VERIFIED, no status other than INFERRED',async()=>{
 const src=await readFile(new URL('../src/discovery/strategies/icp-concepts.ts',import.meta.url),'utf8');
 assert.doesNotMatch(src,/'VERIFIED'|"VERIFIED"|'OBSERVED'/);
 assert.match(src,/,true,'INFERRED',/);
 for(const o of extract(PADEL).filter(o=>o.observation_type.startsWith(ICP_SIGNAL_PREFIX))){assert.equal(o.status,'INFERRED');assert.ok(o.confidence<=.6)}
});
test('Invariant — sector-agnostic: no customer, project or vertical name in the mapping or presentation code',async()=>{
 for(const f of ['../src/discovery/strategies/icp-concepts.ts','../src/components/evidence-presentation.ts']){
  const src=await readFile(new URL(f,import.meta.url),'utf8');
  assert.doesNotMatch(src,/padel|tolosa|badminton|foodatoi|fournipro|bebureau|manutan|douglas|ana[iï]s|maroc/i,f);
 }
});
test('Invariant — engine confidence is never a validation: confidence 1 on an unverified row still scores 0',()=>{
 const obs=extract(PADEL).map(o=>({...o,confidence:1}));
 assert.equal(scoreProspect(ICP,new EvidenceProposalService().propose(obs,ICP),NOW).score,0);
});

// ---------------- UX ----------------
const FORBIDDEN_PRIMARY=/PHONE_RAW|GENERIC_KEYWORD_MATCH|UNKNOWN|INFERRED|OBSERVED|NOT_VERIFIED|ICP_SIGNAL|RAW\b|_/;
function rowsForPadel(){
 const obs=prioritizeObservations(extract(PADEL));
 const keyword=stored({...obs[0],criterion:'infra',observation_type:'GENERIC_KEYWORD_MATCH',status:'INFERRED',value:null,claim:'Extrait potentiellement pertinent — correspondance avec le critère à confirmer',source_excerpt:'Terrains de sport',confidence:.2});
 return [...obs.map(o=>stored(o)),keyword];
}
test('9 — technical labels are never a primary title or status (PHONE_RAW, GENERIC_KEYWORD_MATCH, UNKNOWN, enums)',()=>{
 for(const locale of ['fr','en'] as const){
  const view=presentObservations(rowsForPadel(),ICP,locale);
  for(const c of [...view.proposals,...view.others]){
   assert.doesNotMatch(c.title,FORBIDDEN_PRIMARY,c.title);
   assert.doesNotMatch(c.subtitle??'',FORBIDDEN_PRIMARY);
   assert.doesNotMatch(c.statusLabel,FORBIDDEN_PRIMARY,c.statusLabel);
  }
  // …but stay available under the technical details.
  assert.ok(view.others.some(c=>c.technical.type==='PHONE_PUBLISHED'));
 }
 const fr=presentObservations(rowsForPadel(),ICP,'fr');
 assert.ok(fr.others.some(c=>c.title==='Numéro de téléphone publié sur le site'&&c.statusLabel==='Observé — non vérifié'));
 assert.ok(fr.others.some(c=>c.title==='Information potentiellement pertinente'));
 const unknown=presentObservation(stored({...extract(PADEL).find(o=>o.status==='UNKNOWN')!}),ICP,'fr');
 assert.equal(unknown.title,'Information à examiner');
});
test('9 — a proposal card is titled by the ICP criterion, status "À confirmer", confidence only in the technical details',()=>{
 const view=presentObservations(rowsForPadel(),ICP,'fr');
 assert.deepEqual(view.proposals.map(c=>c.title),['Réservation par créneau / à l’heure','Capacité multi-terrains / multi-espaces','Amplitude horaire étendue']);
 for(const c of view.proposals){assert.equal(c.statusLabel,'À confirmer');assert.equal(c.tone,'pending');assert.ok(c.anchorId);assert.ok(Number.isInteger(c.technical.confidencePct))}
 assert.deepEqual(view.missing,['Infrastructure sportive physique réservable','Offres groupes / entreprises / événements']);
});
test('10 — source and excerpt are visible on every card: "Padel Tolosa — site officiel" and the quoted sentence',()=>{
 const view=presentObservations(rowsForPadel(),ICP,'fr');
 const multi=view.proposals.find(c=>c.criterion?.key==='multi')!;
 assert.equal(multi.row.source_excerpt,OBS_A);
 assert.equal(multi.sourceText,'Padel Tolosa — site officiel');
 assert.equal(presentObservations(rowsForPadel(),ICP,'en').proposals[0].sourceText,'Padel Tolosa — official website');
});
test('11 — the source link is the safe, original URL; a non-HTTP(S) URL is never rendered as a link',()=>{
 const card=presentObservations(rowsForPadel(),ICP,'fr').proposals[0];
 assert.equal(card.sourceHref,URL_);
 const evil=presentObservation({...card.row,source_url:'javascript:alert(1)'},ICP,'fr');
 assert.equal(evil.sourceHref,null);
});
test('11 — the proof renders that link in a new tab without opener; the ICP section scrolls to the criterion block by its own anchor',async()=>{
 const src=await readFile(new URL('../src/components/ObservationsReview.tsx',import.meta.url),'utf8');
 assert.match(src,/<a href=\{c\.sourceHref\} target="_blank" rel="noopener noreferrer">/);
 assert.match(src,/<article key=\{g\.anchorId\} id=\{g\.anchorId\} tabIndex=\{-1\}/);
 const page=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(page,/onClick=\{\(\)=>reviewCriterion\(g\.anchorId\)\}/);
 assert.match(page,/function reviewCriterion\(anchorId:string\)\{const el=document\.getElementById\(anchorId\)/);
 // The ICP section derives its state from the review summary only — the expression mirrored by icpLine() below.
 assert.ok(page.includes("const g=reviewSummary.criteria[b.key];")&&page.includes("const pending=b.state!=='TRUE'&&!!g&&g.pending>0;"));
 assert.doesNotMatch(page,/reviewTargets/);
 assert.equal(evidenceAnchorId('abc'),'evidence-review-abc');
});
test('12 — display: a sentence already reviewed by a human is shown with its review, never replaced by a newer unreviewed copy',()=>{
 const base=rowsForPadel().find(o=>o.criterion==='multi')!;
 const verified={...base,review_status:'VERIFIED' as const,collected_at:'2026-09-01T00:00:00.000Z'};
 const newer={...base,id:'newer',evidence_id:'e-newer',source_url:'https://padel.fixture.example/tarifs',collected_at:'2026-09-25T00:00:00.000Z'};
 const view=presentObservations([newer,verified],ICP,'fr');
 const multi=view.proposals.filter(c=>c.criterion?.key==='multi');
 assert.equal(multi.length,1);assert.equal(multi[0].row.id,verified.id);assert.equal(multi[0].statusLabel,'Vérifié');
});
test('13 — no duplicate proposal: one storage key per criterion and sentence, stable when the rest of the page changes',()=>{
 const a=proposalFor(extract(PADEL),'multi')!,b=proposalFor(extract(html(`<p>Nouveau bar !</p><p>${OBS_A}</p>`)),'multi')!;
 assert.equal(a.observation_type,b.observation_type);assert.equal(a.content_hash,b.content_hash);
 assert.equal(a.content_hash,icpSignalHash(OBS_A));
 assert.ok(icpSignalType('k'.repeat(60)).length<=60);
 // Across several analyzed pages carrying the same sentence, the display keeps one card.
 const rows=rowsForPadel();const copy=rows.map(o=>({...o,id:crypto.randomUUID(),source_url:URL_+'contact'}));
 assert.equal(presentObservations([...rows,...copy],ICP,'fr').proposals.length,3);
});
test('13 — an analysis saves every proposal before the "absent" rows and lists a missing criterion once, within the 40-row bound',()=>{
 const pages=[PADEL,html('<p>Rien ici.</p>'),html('<p>Toujours rien.</p>')];
 const all=pages.flatMap(p=>extract(p));
 const saved=prioritizeObservations(all);
 assert.ok(saved.length<=40);
 assert.equal(saved.filter(o=>o.status==='UNKNOWN'&&o.criterion==='infra').length,1);
 assert.ok(!saved.some(o=>o.status==='UNKNOWN'&&o.criterion==='multi'),'a criterion informed on one page is not also listed as absent');
 const many:Criterion[]=Array.from({length:30},(_,i)=>({key:`c${i}`,label:i===29?'Amplitude horaire étendue':`Critère ${i}`,weight:i<10?4:3}));
 const bounded=prioritizeObservations([html('<p>x</p>'),html('<p>y</p>'),html(`<p>${OBS_B}</p>`)].flatMap(p=>extract(p,many)));
 assert.ok(bounded.length<=40);assert.ok(bounded.some(o=>o.criterion==='c29'&&o.status==='INFERRED'),'a page-3 proposal survives the bound');
});
test('14 — no migration was added by this bloc: the RPCs, RLS and evidence_guard are the existing ones',async()=>{
 const files=(await readdir(new URL('../db/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort();
 // This bloc stopped at 015. The only later migration is the commercial quotas one (016), which touches
 // neither evidence, observations nor RLS policies.
 // The later migrations are commercial quotas (016), Stripe billing (017) and deleted accounts' beta seat (018);
 // none touches evidence, observations nor RLS policies.
 // 027 (outreach intelligence) adds outreach columns, style profiles and public content: no evidence, observation or
 // evidence RLS change (tests/outreach-intelligence-db.mjs checks evidence rows stay untouched). 028 (AI outreach units
 // and cost operation) touches neither. 029 (provenance at the moment of use) only adds a trigger refusing APPROVED/USED
 // while a cited public content or signal is no longer verified: no evidence, observation or policy change (checked below).
 // 060 (cockpit, écran Pipeline, Owner decision (26 nov. 2026)): reviewed — its own tables (stage, append-only moves) and admin-only functions; nothing else touched.
 // 061 (pages Créations d'entreprises, Owner decision (30 nov. 2026)): reviewed — its own public table of aggregates and one server-only writer; nothing else touched.
 assert.deepEqual(files.slice(files.indexOf('015_dynamic_safe_analysis.sql')),['015_dynamic_safe_analysis.sql','016_beta_commercial_quotas.sql','017_stripe_billing.sql','018_deleted_accounts_release_beta_capacity.sql','019_discovery_registry_provider.sql','020_public_trial_availability.sql','021_discovery_failed_run_not_billed.sql','022_team_pro.sql','023_team_offer.sql','024_signals.sql','025_pipeline_feedback.sql','026_signal_monitoring.sql','027_outreach_intelligence.sql','028_outreach_ai_generation.sql','029_outreach_provenance_revalidation.sql','030_signal_discovery.sql','031_next_best_action.sql','032_signal_legacy_geo.sql','033_user_declared_evidence.sql','034_release_legacy_test_billing.sql','035_self_outreach.sql','036_outreach_evidence_revalidation.sql','037_outreach_booking_meetings.sql', '039_discovery_bodacc_sales_provider.sql', '040_morning_digest.sql', '041_icp_import.sql','042_demo_shares.sql','043_dedicated_tracking.sql','044_notification_state.sql','045_public_events.sql','046_prospect_lists.sql', '047_rate_limits.sql', '048_retention.sql', '049_lead_base.sql', '050_prospect_siren.sql', '051_bodacc_sale_signal.sql', '052_partner_program.sql', '053_partner_applications_retention.sql', '054_bodacc_sale_rule_counts.sql', '055_public_event_reclassification.sql', '056_admin_cockpit.sql', '057_pwa_push.sql', '058_bodacc_sale_sellers.sql', '059_admin_clients.sql', '060_admin_pipeline.sql', '061_creation_figures.sql','062_trial_end_read_only.sql', '063_prospecting_opposition.sql','064_phone_lookup.sql','065_no_contact_data.sql', '066_whatsapp_links_masked.sql', '067_remove_email_prospecting.sql', '068_registry_exclusion.sql', '070_purge_test_fixtures.sql', '071_measure_test_accounts.sql','072_watch_profiles.sql', '073_domiciliation.sql', '074_drop_watch_preview_relay.sql', '075_notice_confirmations.sql', '076_auto_verification.sql', '077_target_total_demo_audit.sql', '079_transfer_origins.sql', '080_reclass_v2.sql', '081_boamp_watch.sql', '085_boamp_zone.sql', '086_group_rule.sql', '087_demo_today_link.sql', '088_partner_space.sql', '089_monthly_quotas.sql', '092_discovery_results_cap.sql', '093_trial_fill.sql', '094_trial_verify.sql', '095_watch_self_service.sql', '096_watch_coverage.sql','097_watch_in_force.sql','098_watch_mails.sql','102_watch_daily_access.sql']);
 // 065 (aucune coordonnée stockée, Owner decision (5 Dec. 2026, PR D1)): reviewed — a masking trigger on observations,
 // evidence and search results, the purge of the phone numbers and e-mail addresses already stored (an evidence keeps its
 // status and who confirmed it: only its excerpt is masked), PHONE_RAW renamed PHONE_PUBLISHED, no phone/e-mail channel, the
 // suppression list keyed. No policy, no grant to a client on a table, no status or verified_by written, no score function.
 {const m065=(await readFile(new URL('../db/migrations/065_no_contact_data.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m065,/create policy|alter policy|drop policy|row level security|grant [a-z, ]+ on (table )?public\./i);
  assert.doesNotMatch(m065,/(set|:=)\s*(status|verified_by|review_status|value|criterion)\b/i,'never a status, a reviewer, a value or a criterion');
  assert.deepEqual(m065.match(/update public\.\w+/g),['update public.prospect_observations','update public.evidence','update public.discovery_results','update public.outreach_suppressions']);
  assert.deepEqual(m065.match(/delete from public\.\w+/g),['delete from public.channels']);}
 // 066 (Owner decision, 5 Dec. 2026): WhatsApp links with a number are masked like phone numbers — the same reviewed
 // purge as 065 through its trigger, never a status, a reviewer, a value, a criterion nor a policy.
 {const m066=(await readFile(new URL('../db/migrations/066_whatsapp_links_masked.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m066,/create policy|alter policy|drop policy|row level security|grant [a-z, ]+ on (table )?public\./i);
  assert.doesNotMatch(m066,/(set|:=)\s*(status|verified_by|review_status|value|criterion)\b/i);
  assert.deepEqual(m066.match(/update public\.\w+/g),['update public.prospect_observations','update public.evidence','update public.discovery_results']);
  assert.deepEqual(m066.match(/delete from public\.\w+/g),['delete from public.channels']);}
 // 071 (Owner decision, 6 Dec. 2026): the « compte de test » marker (a private table written only by the administrator's
 // function) and the cockpit's 48-hour indicator — no policy, no RLS change, no table grant, no update or delete of a public
 // table; its only inserts are the marker and the administrator's append-only note.
 {const m071=(await readFile(new URL('../db/migrations/071_measure_test_accounts.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m071,/create policy|alter policy|drop policy|row level security|grant (select|insert|update|delete|all)[a-z, ]* on|update public\.|delete from public\.|drop table|truncate|public\.(evidence|prospect_observations)\b/i);
  assert.deepEqual([...m071.matchAll(/insert into ([\w.]+)/g)].map(m=>m[1]),['prospectos_private.test_accounts','public.admin_notes']);
  assert.deepEqual([...m071.matchAll(/grant execute on function ([\w.]+)\([^)]*\) to (\w+)/g)].map(m=>m[1]+':'+m[2]),
   ['public.admin_set_test_account:authenticated','public.admin_test_accounts:authenticated','public.admin_activation:authenticated','public.beta_analytics:authenticated']);}
 // 072 (Owner decision, 6 Dec. 2026): watch profiles (PR C, C1) — one new table with its own RLS policies (members of the
 // project's organization only), a read-only counts function; no insert, update or delete of any existing table, no change to
 // an existing policy, no evidence object.
 {const m072=(await readFile(new URL('../db/migrations/072_watch_profiles.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.deepEqual([...m072.matchAll(/create policy (\w+) on ([\w.]+)/g)].map(m=>m[1]+':'+m[2]),
   ['watch_profiles_read:public.watch_profiles','watch_profiles_insert:public.watch_profiles','watch_profiles_update:public.watch_profiles','watch_profiles_delete:public.watch_profiles']);
  assert.doesNotMatch(m072,/alter policy|insert into|update public\.|delete from public\.|drop table|truncate|public\.(evidence|prospect_observations)\b/i);
  assert.deepEqual([...m072.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),['select,insert,update,delete:public.watch_profiles','execute:public.watch_preview']);}
 // 074 (Owner decision, 6 Dec. 2026): the 6-argument watch_preview relay of 073 dropped — exactly one statement.
 {const m074=(await readFile(new URL('../db/migrations/074_drop_watch_preview_relay.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n').replace(/\s+/g,' ').trim();
  assert.equal(m074,'begin; drop function if exists public.watch_preview(uuid,text[],text[],text[],text[],int); commit;');}
 // 075 (Owner decision, 6 Dec. 2026): « Confirmer l'entreprise » / « Annuler la confirmation », append-only. Evidence is
 // only ever INSERTED (VERIFIED by the person, inside confirm_official_notice); no evidence row is updated or deleted; the
 // one policy changed is evidence's tenant_read (same membership, minus the evidence a revocation withdrew), the one
 // policy created is the journal's read; the journal is append-only; grants: the journal's read and the two functions.
 {const m075=(await readFile(new URL('../db/migrations/075_notice_confirmations.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m075,/update public\.evidence|delete from|truncate|drop table|alter policy|disable trigger/i);
  assert.deepEqual([...m075.matchAll(/update public\.(\w+)/g)].map(m=>m[1]),['signals']);
  assert.deepEqual([...m075.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]),['events','evidence','evidence','notice_reviews','events','notice_reviews','events']);
  assert.deepEqual([...m075.matchAll(/drop policy if exists (\w+) on ([\w.]+)/g)].map(m=>m[1]+':'+m[2]),['notice_reviews_read:public.notice_reviews','tenant_read:public.evidence']);
  assert.deepEqual([...m075.matchAll(/create policy (\w+) on ([\w.]+)/g)].map(m=>m[1]+':'+m[2]),['notice_reviews_read:public.notice_reviews','tenant_read:public.evidence']);
  assert.match(m075,/create policy tenant_read on public\.evidence for select to authenticated\s+using \(prospectos_private\.is_member\(organization_id\) and not prospectos_private\.evidence_revoked\(id\)\);/);
  assert.deepEqual([...m075.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),
   ['select:public.notice_reviews','execute:prospectos_private.notice_revoked','execute:prospectos_private.evidence_revoked','execute:public.confirm_official_notice','execute:public.revoke_official_notice']);}
 // 076 (Owner decision, 7 Dec. 2026): vérification automatique officielle + « hors récap ». Evidence is only ever INSERTED
 // (by auto_verify_official_notice as AUTO_OFFICIAL with its rule, or by confirm_official_notice as before); no evidence
 // row is updated or deleted; no policy is created, changed or dropped; the rows updated are the 068 exclusion of a record
 // the register refuses (prospects, monitored_prospects, as 068), the person's first review of a signal (as 075) and the
 // project's recap marker; the constraints replaced are evidence_check (VERIFIED still needs a person, except an
 // automatic proof with its rule) and the two new checks; the automatic verification is granted to the server only.
 {const m076=(await readFile(new URL('../db/migrations/076_auto_verification.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m076,/create policy|alter policy|drop policy|delete from|truncate|drop table|disable trigger|update public\.evidence/i);
  assert.deepEqual([...m076.matchAll(/update public\.(\w+) set (\w+)/g)].map(m=>m[1]+'.'+m[2]),['prospects.registry_exclusion','monitored_prospects.paused_reason','signals.status','projects.digest_excluded_at']);
  assert.deepEqual([...new Set([...m076.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]))].sort(),['events','evidence','notice_reviews']);
  assert.deepEqual([...m076.matchAll(/drop constraint if exists (\w+)/g)].map(m=>m[1]),['evidence_verification_method_check','evidence_check','notice_reviews_actor_check']);
  assert.match(m076,/verified_by is not null or \(verification_method='AUTO_OFFICIAL' and status='VERIFIED' and verification_rule is not null\)/);
  assert.deepEqual([...m076.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),
   ['execute:prospectos_private.system_actor','execute:prospectos_private.notice_confirmed','execute:public.auto_verify_official_notice','execute:public.confirm_official_notice','execute:public.set_project_digest','execute:public.morning_digest_signals']);
  assert.match(m076,/grant execute on function public\.auto_verify_official_notice\([^)]*\) to service_role;/);}
 // 077 (Owner decision, 7 Dec. 2026): « Votre cible » — total without duplicates (the counting moved to a private function
 // nobody may call), the demo link's read-only target (server only, counts only), the watch profile audited in public.events,
 // the cockpit's targets tile. No evidence, no observation, no signal, no policy, no billing; the only insert is the audit event.
 {const m077=(await readFile(new URL('../db/migrations/077_target_total_demo_audit.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m077,/create policy|alter policy|drop policy|delete from|truncate|drop table|disable trigger|update public\.|evidence|observation|stripe|billing|entitlement/i);
  assert.deepEqual([...new Set([...m077.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]))],['events']);
  assert.deepEqual([...m077.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),
   ['execute:public.watch_preview','execute:public.read_demo_target','execute:public.admin_activation']);
  assert.match(m077,/revoke all on function prospectos_private\.watch_counts\([^)]*\) from public,anon,authenticated,service_role;/);
  assert.match(m077,/grant execute on function public\.read_demo_target\(text\) to service_role;/);}
 // 080 (Owner decision, 7 Dec. 2026): table v2 and the correction of automatic proofs. The journal gains the system's
 // revocation with a closed reason; revoke_auto_notice is server only and only inserts (journal + audit event); the
 // automatic verification follows table v2. No proof is updated or deleted, no policy, no billing.
 // 079 (owner decision, 12 Dec. 2026, B): its own table of former head offices — public data, server-only writes, insert
 // only; it writes no evidence, signal, billing or policy, and changes no existing table.
 {const m079=(await readFile(new URL('../db/migrations/079_transfer_origins.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m079,/create policy|alter policy|drop policy|delete from|truncate|drop table|disable trigger|update public\.|alter table public\.(?!transfer_origins)|stripe|billing|entitlement/i);
  assert.deepEqual([...new Set([...m079.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]))],['transfer_origins']);
  assert.deepEqual([...m079.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),
   ['execute:public.transfer_origins_todo','execute:public.save_transfer_origins','execute:public.transfer_origins']);
  assert.match(m079,/grant execute on function public\.save_transfer_origins\(jsonb\) to service_role;/);
  assert.match(m079,/grant execute on function public\.transfer_origins_todo\(int,int\) to service_role;/);}
 {const m080=(await readFile(new URL('../db/migrations/080_reclass_v2.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m080,/create policy|alter policy|drop policy|delete from|truncate|drop table|disable trigger|update public\.|stripe|billing|entitlement/i);
  assert.deepEqual([...new Set([...m080.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]))].sort(),['events','evidence','notice_reviews']);
  assert.deepEqual([...m080.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),
   ['execute:public.revoke_auto_notice','execute:public.auto_verify_official_notice']);
  assert.match(m080,/revoke all on function public\.revoke_auto_notice\(uuid,uuid,text\) from public,anon,authenticated;\ngrant execute on function public\.revoke_auto_notice\(uuid,uuid,text\) to service_role;/);
  assert.match(m080,/select array\['reclassement_regle_v2'\]::text\[\]/);
  assert.match(m080,/action='REVOKED' and actor_id is null and rule ~ '\^\[A-Z0-9_\]\{1,40\}\$' and reason in \('reclassement_regle_v2'\)\)\);/);}
 // 081 (Owner decision, 12 Dec. 2026): the BOAMP public tenders watch — a server-only table of public notices (no person),
 // a column on watch_profiles (the BTP client's trades of the building), two server-only writers and one members-only
 // reader. No evidence, policy, billing or entitlement object; no existing row updated except the notices themselves.
 {const m081=(await readFile(new URL('../db/migrations/081_boamp_watch.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m081,/create policy|alter policy|drop policy|truncate|drop table|disable trigger|stripe|billing|entitlement|evidence/i);
  assert.deepEqual([...new Set([...m081.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]))].sort(),['boamp_notices']);
  assert.deepEqual([...new Set([...m081.matchAll(/(?:update|delete from) public\.(\w+)/g)].map(m=>m[1]))].sort(),['boamp_notices']);
  assert.deepEqual([...m081.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),
   ['execute:public.save_boamp_notices','execute:public.mark_boamp_links','execute:public.boamp_for_project']);
  assert.match(m081,/revoke all on public\.boamp_notices from public,anon,authenticated;/);
  assert.match(m081,/grant execute on function public\.save_boamp_notices\(jsonb\) to service_role;/);
  assert.match(m081,/grant execute on function public\.mark_boamp_links\(text\[\],text\[\]\) to service_role;/);
  assert.match(m081,/not prospectos_private\.is_member\(org\) then raise exception 'Project access required'/);}
 // 085 (Owner decision, 12 Dec. 2026): the zone of the BOAMP watch — the places of performance read next to their postal
 // code, the zone by the rule of the fiches, the neighbouring departments apart. Server-only writer and reader unchanged; no
 // evidence, policy, billing or entitlement object; no row written but the notices themselves.
 {const m085=(await readFile(new URL('../db/migrations/085_boamp_zone.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m085,/create policy|alter policy|drop policy|truncate|drop table|disable trigger|stripe|billing|entitlement|evidence/i);
  assert.deepEqual([...new Set([...m085.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]))].sort(),['boamp_notices']);
  assert.deepEqual([...new Set([...m085.matchAll(/(?:update|delete from) public\.(\w+)/g)].map(m=>m[1]))].sort(),['boamp_notices']);
  assert.deepEqual([...m085.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),
   ['execute:public.save_boamp_notices','execute:public.boamp_places_to_read','execute:public.boamp_for_project']);
  assert.match(m085,/grant execute on function public\.boamp_places_to_read\(int\) to service_role;/);
  assert.match(m085,/not prospectos_private\.is_member\(org\) then raise exception 'Project access required'/);}
 // 086 (Owner decision, 12 Dec. 2026, A): the group rule and the domiciliation on Today and in the recap — two private
 // pure functions and one read-only function giving a flag per notice; no table, column, policy, evidence, billing or
 // entitlement object, and no row written anywhere.
 {const m086=(await readFile(new URL('../db/migrations/086_group_rule.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m086,/create policy|alter policy|drop policy|create table|alter table|truncate|drop table|disable trigger|stripe|billing|entitlement|evidence/i);
  assert.doesNotMatch(m086,/insert into|update public\.|delete from/i,'never a write');
  assert.deepEqual([...m086.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),['execute:public.address_flags']);
  assert.match(m086,/grant execute on function public\.address_flags\(text\[\]\) to authenticated,service_role;/);
  assert.match(m086,/prospectos_private\.is_member\(s\.organization_id\)/,'a member sees the flags of their own notices only');
  assert.match(m086,/revoke all on function prospectos_private\.group_name_key\(text\) from public,anon,authenticated;/);
  assert.match(m086,/revoke all on function prospectos_private\.group_transfer\(bigint\) from public,anon,authenticated;/);}
 // 087 (Owner decision, 13 Dec. 2026, demo link « Aujourd'hui »): a kind on demo_shares, an append-only journal of
 // openings (date and time only), a server-only read of one project's Today, three cockpit functions; it writes only demo
 // links and their openings — no policy, no evidence, recommendation, billing or entitlement object.
 {const m087=(await readFile(new URL('../db/migrations/087_demo_today_link.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m087,/create policy|alter policy|drop policy|drop table|disable trigger|stripe|billing|entitlement/i);
  assert.ok(m087.split('\n').filter(l=>/truncate/i.test(l)).every(l=>/^(drop trigger if exists|create trigger) demo_share_opens_no_truncate /.test(l)),'truncate only in the trigger that refuses it');
  assert.deepEqual([...new Set([...m087.matchAll(/(?:insert into|update|delete from) (public\.\w+)/g)].map(m=>m[1]))].sort(),['public.demo_share_opens','public.demo_shares']);
  assert.doesNotMatch(m087,/(insert into|update|delete from) public\.(evidence|nba_actions|prospects|signals)\b/i,'never a business row');
  assert.match(m087,/grant execute on function public\.read_demo_today\(text,boolean\) to service_role;/);
  assert.match(m087,/revoke all on function public\.read_demo_today\(text,boolean\) from public,anon,authenticated;/);
  for(const f of ['admin_demo_today_create','admin_demo_shares','admin_demo_share_revoke'])assert.match(m087,new RegExp(`function public\\.${f}[\\s\\S]*?is_internal_admin\\(\\)`),f);}
 // 088 (Owner decision, 13 Dec. 2026, contrat d'apport d'affaires v3): the partner programme only — its own tables and
 // functions, the partner's Pro access (account_entitlements), a column on organizations (presentation date); policies only
 // for the administrator on its two new append-only tables; never an evidence, recommendation or prospect row.
 {const m088=(await readFile(new URL('../db/migrations/088_partner_space.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m088,/drop table|disable trigger|alter policy/i);
  assert.deepEqual([...new Set([...m088.matchAll(/create policy (\w+)/g)].map(m=>m[1]))],['partner_admin_read']);
  assert.deepEqual([...new Set([...m088.matchAll(/(?:insert into|update|delete from) (public\.\w+|prospectos_private\.\w+)/g)].map(m=>m[1]))].sort(),
   ['public.account_entitlements','public.dedicated_cash_events','public.organizations','public.partner_commissions','public.partner_first_payments','public.partner_payouts','public.partner_statement_invoices','public.partner_statements','public.partners']);
  assert.doesNotMatch(m088,/(insert into|update|delete from) public\.(evidence|nba_actions|prospects|signals|projects|watch_profiles|dedicated_statements|dedicated_contracts)\b/i,'never a business row; dedicated statements only read');
  for(const f of ['set_partner_pro_access','set_partner_status','set_organization_referral','attribute_presented_client','record_partner_statement_invoice','mark_partner_statement_paid','record_dedicated_cashed','record_dedicated_refund','partner_admin_overview','partner_find_organizations'])
   assert.match(m088,new RegExp(`function public\\.${f}\\([\\s\\S]*?is_internal_admin\\(\\)`),f);}
 // 089 (Owner decision, 13 Dec. 2026): quotas stay monthly — three counting functions re-created with a monthly window and
 // two private window helpers; no table, no row, no policy, no evidence object.
 {const m089=(await readFile(new URL('../db/migrations/089_monthly_quotas.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.deepEqual([...m089.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m=>m[1]),['prospectos_private.ai_outreach_usage'],'only 028’s own reservation insert, unchanged');
  assert.doesNotMatch(m089,/create (table|policy)|alter (table|policy)|drop |disable trigger|evidence/i);}
 // 093 (Owner decision, 12-14 Dec. 2026): the self-service watch — its own tables (subscriptions, deliveries, a private
 // event ledger) and functions; reads public_events and company_cache, never writes them; no evidence object, no other policy.
 // 094 (couverture mesurée, Owner decision (14 Dec. 2026)): reviewed — writes only its own private measure table; reads
 // public_events and company_cache; no evidence object, no policy.
 {const m091=(await readFile(new URL('../db/migrations/096_watch_coverage.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.deepEqual([...new Set([...m091.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m=>m[1]).filter(t=>t!=='set'))].sort(),['prospectos_private.watch_coverage'],'only its own table');
  assert.doesNotMatch(m091,/create policy|evidence|observations/i);}
 // 097 (Owner decision, 23 Dec. 2026): no list during an unpaid period nor past a scheduled end — no evidence object, no policy.
 {const m097=(await readFile(new URL('../db/migrations/097_watch_in_force.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m097,/create (table|policy)|alter (table|policy)|drop |evidence|observations/i);}
 // 098 (Owner request, 28 Dec. 2026): the e-mails owed after a watch subscription — its own private table; no evidence object, no policy.
 {const m098=(await readFile(new URL('../db/migrations/098_watch_mails.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.deepEqual([...m098.matchAll(/create table if not exists ([\w.]+)/g)].map(m=>m[1]),['prospectos_private.watch_mails']);
  assert.doesNotMatch(m098,/create policy|evidence|observations|prospects/i);}
 // 102 (Owner decision, 28 Dec. 2026): a paid watch keeps the records open after the trial — the write rules of 062, no evidence object.
 {const m102=(await readFile(new URL('../db/migrations/102_watch_daily_access.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m102,/create table|alter table|evidence|observations/i);
  assert.deepEqual([...m102.matchAll(/drop policy if exists (\w+) on public\.([\w%]+)/g)].map(m=>`${m[2]}.${m[1]}`),['%I.tenant_insert','%I.tenant_update','%I.tenant_delete','prospects.tenant_insert','discovery_runs.discovery_runs_update']);}
 {const m090=(await readFile(new URL('../db/migrations/095_watch_self_service.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n')
  // Owner decision (21 Dec. 2026): delete_own_account (018 plus one watch check) is compared word for word with 018 in
  // tests/stripe-billing-db.mjs; the rest of 095 is reviewed here.
  .replace(/create or replace function public\.delete_own_account\(\)[\s\S]*?grant execute on function public\.delete_own_account\(\) to authenticated;/,'');
  assert.deepEqual([...new Set([...m090.matchAll(/(?:insert into|update|delete from) ([\w.]+)/gi)].map(m=>m[1]))].sort(),
   ['prospectos_private.watch_stripe_events','public.watch_deliveries','public.watch_subscriptions'],'only its own tables');
  assert.deepEqual([...new Set([...m090.matchAll(/create policy (\w+) on ([\w.]+)/g)].map(m=>m[2]))].sort(),['public.watch_deliveries','public.watch_subscriptions']);
  assert.doesNotMatch(m090,/evidence|alter table public\.(?!watch_)|drop table|disable trigger|account_entitlements|apply_stripe_subscription_state/i);}
 // 073 (Owner decision, 6 Dec. 2026): domiciliation fingerprint and arrondissements (C1-bis) — a column on public_events,
 // ingest_public_events and watch_preview replaced, a private bookkeeping table; no policy, no row of an existing table
 // rewritten, no evidence object; the backfill functions are for the server only.
 {const m073=(await readFile(new URL('../db/migrations/073_domiciliation.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m073,/create policy|alter policy|drop policy|row level security|update public\.|delete from|drop table|truncate|public\.(evidence|prospect_observations)\b/i);
  assert.deepEqual([...m073.matchAll(/insert into ([\w.]+)/g)].map(m=>m[1]),['public.public_events','public.public_event_supersessions','public.public_event_runs','prospectos_private.address_backfill_days']);
  assert.deepEqual([...m073.matchAll(/grant ([a-z, ]+) on (?:function )?([\w.]+)/g)].map(m=>m[1].trim()+':'+m[2]),['execute:public.watch_preview','execute:public.watch_preview','execute:public.address_days_to_backfill']);
  assert.match(m073,/to service_role;\s*\n\s*commit;/);}
 // 070 (Owner decision, 6 Dec. 2026, option a): purge of four synthetic TEST records — deletes limited to the purged
 // records (purge_targets), one audit event inserted; no policy, grant, update or table drop.
 {const m070=(await readFile(new URL('../db/migrations/070_purge_test_fixtures.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m070,/create policy|alter policy|drop policy|row level security|grant |update public\.|drop table|truncate/i);
  for(const m of m070.matchAll(/delete from public\.(\w+)([^;]*);/g))assert.match(m[2],/^ where (prospect_id in \(select id from purge_targets\)( or duplicate_of in \(select id from purge_targets\))?|id in \(select id from purge_targets\))$/,m[0]);
  assert.deepEqual([...m070.matchAll(/insert into public\.(\w+)/g)].map(m=>m[1]),['events']);}
 // 068 (Owner decisions, 6 Dec. 2026): the register's exclusion with its reason — two columns on prospects, register-only
 // writes; no evidence, observation, policy, grant or other table's row is written (only prospects' own marker columns).
 {const m068=(await readFile(new URL('../db/migrations/068_registry_exclusion.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m068,/create policy|alter policy|drop policy|row level security|grant (select|insert|update|delete|all)[a-z, ]* on|public\.(evidence|prospect_observations)\b|delete from|drop table/i);
  assert.deepEqual([...m068.matchAll(/update public\.(\w+) set (\w+)/g)].map(m=>m[1]+'.'+m[2]).sort(),['monitored_prospects.paused_reason','monitored_prospects.paused_reason','prospects.registry_excluded_at','prospects.registry_exclusion','prospects.registry_exclusion']);}
 // 067 (Owner decision, 5 Dec. 2026): prospecting e-mail removed — only its own tables and functions are dropped; no
 // evidence, observation, policy of another table nor any row of a kept table is written.
 {const m067=(await readFile(new URL('../db/migrations/067_remove_email_prospecting.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(m067,/create policy|alter policy|drop policy|row level security|grant [a-z, ]+ on (table )?public\.|update public\.|insert into public\.(?!x)|delete from public\.(?!channels where prospect_id=any\(ids\))/i);
  assert.deepEqual([...m067.matchAll(/drop table if exists public\.(\w+)/g)].map(m=>m[1]).sort(),['outreach_campaigns','outreach_candidates','outreach_contacts','outreach_daily_counters','outreach_events','outreach_inbound','outreach_meetings','outreach_messages']);}
 // 059 (cockpit, écran Clients, owner decision 26 nov. 2026): the administrator's append-only notes and two read functions —
 // no evidence, observation or policy of an existing table.
 // 058 (sellers of the BODACC sales, owner decision 26 nov. 2026): two columns on public_events (the seller's kind and a
 // company's SIREN), the ingestion and enrichment functions, a server-only search — no evidence, observation or policy.
 // 057 (PWA, owner decision 26 nov. 2026): push subscriptions, app settings, a push queue and four app event kinds in
 // admin_events; AFTER triggers on dedicated_deliveries and signals that only queue a notification — no evidence change.
 // 056 (admin cockpit, owner decision 26 nov. 2026): the administrator's append-only feed, the two public forms stored and the
 // push queue — AFTER triggers on organizations, billing_accounts, partner_journal and partner_statements that only insert into
 // admin_events; no evidence, observation or policy of an existing table is touched (tests/admin-cockpit-db.mjs).
 // 019 (register provider) only widens the provider checks and start_discovery's provider list.
 // 020 (public trial availability) only adds a boolean read of the beta seats; 021 ties a Discovery unit to its run.
 for(const f of ['016_beta_commercial_quotas.sql','017_stripe_billing.sql','018_deleted_accounts_release_beta_capacity.sql','019_discovery_registry_provider.sql','020_public_trial_availability.sql','021_discovery_failed_run_not_billed.sql','022_team_pro.sql','023_team_offer.sql','029_outreach_provenance_revalidation.sql']){
  const later=(await readFile(new URL(`../db/migrations/${f}`,import.meta.url),'utf8')).split('\n').filter(l=>!l.startsWith('--')).join('\n');
  assert.doesNotMatch(later,/evidence|observation|create policy|alter policy|drop policy|row level security/i,f);
 }
 // 024 (Signal Engine) adds its OWN tables with their read policies, and never writes evidence nor observations.
 const m024=(await readFile(new URL('../db/migrations/024_signals.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m024,/(insert into|update|delete from) public\.(evidence|prospect_observations)|alter policy|drop policy/i);
 for(const p of m024.match(/create policy \w+ on public\.\w+/g)??[])assert.match(p,/on public\.(signals|signal_runs|intent_profiles)$/,p);
 // 025 (pipeline feedback) only READS evidence to check that a contact snapshot cites this prospect's own rows; its
 // one policy is the read policy of its own table.
 const m025=(await readFile(new URL('../db/migrations/025_pipeline_feedback.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m025,/(insert into|update|delete from) public\.(evidence|prospect_observations)|alter policy|drop policy/i);
 assert.deepEqual(m025.match(/create policy \w+ on public\.\w+/g),['create policy contact_snapshots_read on public.contact_snapshots']);
 // 026 (monitoring) touches neither evidence nor observations; its one policy reads its own table.
 const m026=(await readFile(new URL('../db/migrations/026_signal_monitoring.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m026,/public\.(evidence|prospect_observations)|alter policy|drop policy/i);
 assert.deepEqual(m026.match(/create policy \w+ on public\.\w+/g),['create policy monitored_prospects_read on public.monitored_prospects']);
 // 030 (Signal-first Discovery) adds its OWN tables with their read policies; it never writes evidence nor observations
 // (tests/signal-discovery-db.mjs checks no evidence or observation row is created on any of its paths).
 const m030=(await readFile(new URL('../db/migrations/030_signal_discovery.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m030,/public\.(evidence|prospect_observations)|alter policy|drop policy/i);
 assert.deepEqual(m030.match(/create policy \w+ on public\.\w+/g),['create policy signal_discovery_runs_read on public.signal_discovery_runs','create policy signal_discovery_candidates_read on public.signal_discovery_candidates']);
 // 031 (Next Best Action) READS evidence only to check that a recommendation's references belong to the prospect; it
 // never writes evidence nor observations, and adds its own tables with their read policies only.
 const m031=(await readFile(new URL('../db/migrations/031_next_best_action.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m031,/(insert into|update|delete from) public\.(evidence|prospect_observations)|alter policy/i);
 assert.deepEqual(m031.match(/drop policy if exists \w+/g),['drop policy if exists nba_actions_read','drop policy if exists nba_action_events_read']);
 assert.deepEqual(m031.match(/create policy \w+ on public\.\w+/g),['create policy nba_actions_read on public.nba_actions','create policy nba_action_events_read on public.nba_action_events']);
 // 032 (legacy place backfill) only re-creates the signals guard: no evidence, observation or policy change.
 const m032=(await readFile(new URL('../db/migrations/032_signal_legacy_geo.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m032,/public\.(evidence|prospect_observations)|policy|grant /i);
 // 033 (UI-4 USER_DECLARED) is the one later migration that changes evidence, additively: one more status, the
 // declared_by / note columns, three shape checks and the evidence guard stamping the declaring person. It writes no row,
 // touches no observation table, and changes no RLS policy nor grant (tests/user-declared-evidence-db.mjs).
 const m033=(await readFile(new URL('../db/migrations/033_user_declared_evidence.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m033,/(insert into|update|delete from) public\.|prospect_observations|policy|grant |row level security/i);
 assert.deepEqual(m033.match(/alter table public\.\w+/g),Array(10).fill('alter table public.evidence'));
 // 035 (Self-Outreach) READS evidence only (an outreach cites VERIFIED evidence of its company); it never writes evidence,
 // observations or their policies.
 const m035=(await readFile(new URL('../db/migrations/035_self_outreach.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m035,/(insert into|update|delete from) public\.(evidence|prospect_observations)|on public\.(evidence|prospect_observations)/i);
 // 036 (evidence provenance at the moment of use) only redefines the outreach provenance guard: it READS evidence to
 // refuse APPROVED/USED while a cited proof is no longer VERIFIED; it writes no row and changes no policy nor grant.
 const m036=(await readFile(new URL('../db/migrations/036_outreach_evidence_revalidation.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m036,/(insert into|update|delete from) public\.|prospect_observations|policy|grant |row level security/i);
 // 037 (Self-Outreach booking link and meetings) touches its own tables and functions only: never evidence, observations
 // nor their policies.
 const m037=(await readFile(new URL('../db/migrations/037_outreach_booking_meetings.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m037,/(insert into|update|delete from) public\.(evidence|prospect_observations)|on public\.(evidence|prospect_observations)/i);
 // 039 (Discovery provider bodacc_sales: provider constraints, start_discovery, run_reusable) never touches evidence,
 // observations, their policies, nor the quota line (a launch is still one billable Discovery).
 const m039=(await readFile(new URL('../db/migrations/039_discovery_bodacc_sales_provider.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m039,/(insert into|update|delete from) public\.(evidence|prospect_observations)|on public\.(evidence|prospect_observations)|policy|grant execute/i);
 assert.match(m039,/perform prospectos_private\.consume_discovery_quota\(tenant,'discovery',p_provider<>'fixture'\);/);
 // 040 (morning recap: its own table, reads PENDING_REVIEW signals) never writes evidence, observations or signals.
 const m040=(await readFile(new URL('../db/migrations/040_morning_digest.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m040,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)/i);
 // 041 (ICP import: its own table + ICP profile columns written by validate_icp_import) never writes evidence,
 // observations or signals; the criteria it writes follow the existing rules (1–30, unique keys, weights summing to 100).
 const m041=(await readFile(new URL('../db/migrations/041_icp_import.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m041,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)/i);
 assert.match(m041,/abs\(total-100\)>0\.001/);
 // 042 (demo links: its own two tables and five functions) never writes evidence or observations and never marks
 // anything VERIFIED. Its single write to signals is the copy made by claim_demo_share into the new owner's project —
 // without a status, so the copies arrive as PENDING_REVIEW (the column default) and are reviewed again.
 const m042=(await readFile(new URL('../db/migrations/042_demo_shares.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m042,/(insert into|update|delete from) public\.(evidence|prospect_observations)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 assert.equal((m042.match(/(insert into|update|delete from) public\.signals/gi)??[]).length,1);
 assert.match(m042,/insert into public\.signals\(organization_id,project_id,prospect_id,provider,signal_type,title,excerpt,source_url,source_type,event_date,published_at,observed_at,\s*confidence,matched_terms,content_hash,event_key,raw_metadata,purge_after\)/);
 // 043 (veille dédiée, suivi au résultat): its own tables only — no evidence, observation or signal, nothing VERIFIED.
 const m043=(await readFile(new URL('../db/migrations/043_dedicated_tracking.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m043,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 // 044 (notification read state): its own table only.
 const m044=(await readFile(new URL('../db/migrations/044_notification_state.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m044,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 // 045 (national collection of public events): its own tables only.
 const m045=(await readFile(new URL('../db/migrations/045_public_events.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m045,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 // 046 (référentiel des listes): its own tables only.
 const m046=(await readFile(new URL('../db/migrations/046_prospect_lists.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m046,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 const m047=(await readFile(new URL('../db/migrations/047_rate_limits.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m047,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 const m048=(await readFile(new URL('../db/migrations/048_retention.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m048,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 const m049=(await readFile(new URL('../db/migrations/049_lead_base.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m049,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 const m050=(await readFile(new URL('../db/migrations/050_prospect_siren.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m050,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 const m051=(await readFile(new URL('../db/migrations/051_bodacc_sale_signal.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m051,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 const m052=(await readFile(new URL('../db/migrations/052_partner_program.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 const m053=(await readFile(new URL('../db/migrations/053_partner_applications_retention.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m052,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 assert.doesNotMatch(m053,/(insert into|update|delete from) public\.(evidence|prospect_observations|signals)|on public\.(evidence|prospect_observations|signals)|VERIFIED|reviewed_by/i);
 // 054 (BODACC sale rule counts, 25 nov. 2026) adds a column to its own run table and the weekly read of it: no evidence,
 // no observation, no signal, no policy.
 const m054=(await readFile(new URL('../db/migrations/054_bodacc_sale_rule_counts.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m054,/public\.(evidence|prospect_observations|signals)\b|create policy|alter policy|drop policy|VERIFIED|reviewed_by/i);
 // 055 (reclassement des reprises, 25 nov. 2026): its own event store, audit and lead functions — no evidence, no
 // observation, no signal, no policy.
 const m055=(await readFile(new URL('../db/migrations/055_public_event_reclassification.sql',import.meta.url),'utf8')).split('\n').filter(l=>!l.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(m055,/public\.(evidence|prospect_observations|signals)\b|create policy|alter policy|drop policy|VERIFIED|reviewed_by/i);
 const client=await readFile(new URL('../src/components/evidence-presentation.ts',import.meta.url),'utf8');
 assert.doesNotMatch(client,/service_role|SUPABASE_SERVICE|process\.env/);
});
test('15 — the score stays bounded and weight-based: all criteria verified → 100, duplicates never add more',()=>{
 const e=(criterion:string,id:string):Evidence=>({id,criterion,value:true,status:'VERIFIED',source_url:URL_,excerpt:'x',observed_at:'2026-09-20T10:00:00Z',verified_by:'human'});
 const all=ICP.flatMap(c=>[e(c.key,c.key+'1'),e(c.key,c.key+'2')]);
 assert.equal(scoreProspect(ICP,all,NOW).score,100);
 assert.equal(scoreProspect(ICP,[e('multi','a'),e('multi','b'),e('multi','c')],NOW).score,20);
});
test('Padel Tolosa regression — initial score 0 (nothing verified), then +20 once the multi-terrain proposal is confirmed',()=>{
 const obs=prioritizeObservations(extract(PADEL));
 const evidence=new EvidenceProposalService().propose(obs,ICP);
 assert.deepEqual(evidence.map(e=>e.criterion).sort(),['hours','multi','slot']);
 assert.equal(scoreProspect(ICP,evidence,NOW).score,0);
 const confirmed=evidence.map(e=>e.criterion==='multi'?humanReview(e,'confirm'):e);
 assert.equal(scoreProspect(ICP,confirmed,NOW).score,20);
 const view=presentObservations(obs.map(o=>stored(o)),ICP,'fr');
 const phone=view.others.find(c=>c.technical.type==='PHONE_PUBLISHED')!;
 assert.equal(phone.title,'Numéro de téléphone publié sur le site');assert.equal(phone.kind,'context');assert.equal(phone.anchorId,null);
});
test('Constant — the client-side ICP signal prefix equals the server one',()=>{assert.equal(ICP_SIGNAL_TYPE_PREFIX,ICP_SIGNAL_PREFIX)});

// ---------------- Blocker regression: the REAL Padel Tolosa ICP keys ----------------
// The production project was created from the default ICP: its keys stayed target_fit / need_fit /
// commercial_signal / contactability while the user rewrote the labels. Nothing may be mapped by key alone.
const PROD_ICP:Criterion[]=[
 {key:'target_fit',label:'Infrastructure sportive physique réservable',weight:30},
 {key:'need_fit',label:'Réservation par créneau / à l’heure',weight:25},
 {key:'commercial_signal',label:'Capacité multi-terrains / multi-espaces',weight:20},
 {key:'contactability',label:'Amplitude horaire étendue',weight:10},
 {key:'criterion_27f71a18-bb19-41f8-a113-b80762f9d61e',label:'Offres groupes / entreprises / événements',weight:15},
];
const PHONE='06 73 61 05 45';
const PROD_PAGE=html(`<p>${OBS_A}</p><p>${OBS_B}</p><p>Nous recrutons un coach !</p><p>Tél : ${PHONE}</p>`);
test('BLOCKER — PHONE_RAW + five ICP criteria (real keys): no criterion mapping, never a proposal, never a +N point',()=>{
 const obs=extract(PROD_PAGE,PROD_ICP);
 const phone=obs.find(o=>o.observation_type==='PHONE_PUBLISHED')!;
 assert.equal(phone.criterion,null);assert.equal(phone.value,null);
 // Owner decision (5 Dec. 2026, PR D1): the number never leaves the page — the excerpt is the line, masked.
 assert.equal(phone.source_excerpt,'Tél : [numéro masqué]');assert.ok(!obs.some(o=>o.source_excerpt.includes(PHONE)||o.claim.includes(PHONE)));
 assert.ok(!new EvidenceProposalService().propose(obs,PROD_ICP).some(e=>e.excerpt===phone.source_excerpt));
 const view=presentObservations(prioritizeObservations(obs).map(o=>stored(o)),PROD_ICP,'fr');
 assert.ok(!view.proposals.some(c=>c.row.source_excerpt===phone.source_excerpt));
 const card=view.others.find(c=>c.technical.type==='PHONE_PUBLISHED')!;
 assert.equal(card.title,'Numéro de téléphone publié sur le site');assert.equal(card.kind,'context');assert.equal(card.criterion,null);assert.equal(card.anchorId,null);
});
test('BLOCKER — a legacy stored PHONE_RAW attached to "contactability" (relabeled "Amplitude horaire étendue") is shown as context only',()=>{
 const legacy:StoredObservation={criterion:'contactability',observation_type:'PHONE_RAW',claim:'Numéro de téléphone professionnel public documenté',value:true,status:'OBSERVED',
  source_url:'https://www.padeltolosa.fr/',source_title:'Padel Tolosa',source_excerpt:PHONE,source_type:'official_website',confidence:.8,collected_at:'2026-09-26T12:26:55.008Z',expires_at:'2026-12-25T12:26:55.008Z',
  content_hash:'legacy',id:'f8c62ab9',prospect_id:'p',organization_id:'o',evidence_id:'955d0641',review_status:'NOT_VERIFIED'};
 for(const locale of ['fr','en'] as const){
  const view=presentObservations([legacy],PROD_ICP,locale);
  assert.equal(view.proposals.length,0,'no card under "Amplitude horaire étendue"');
  assert.equal(view.others.length,1);assert.equal(view.others[0].kind,'context');assert.equal(view.others[0].criterion,null);assert.equal(view.others[0].anchorId,null);
  assert.deepEqual(view.contextEvidenceIds,['955d0641'],'the ICP section hides its evidence under that criterion');
  assert.ok(view.missing.includes('Amplitude horaire étendue'),'the criterion is still "not found"');
 }
});
test('BLOCKER — buttons and the "+N points" line exist only in ICP proposal blocks, never on context cards (static wiring)',async()=>{
 const src=await readFile(new URL('../src/components/ObservationsReview.tsx',import.meta.url),'utf8');
 const context=src.slice(src.indexOf(' const card=(c:EvidenceCard)=>'),src.indexOf(' const proof=('));
 const proofs=src.slice(src.indexOf(' const proof=('),src.indexOf(' return <section className="observations-review">'));
 assert.ok(context.length>100&&proofs.length>100);
 assert.doesNotMatch(context,/review\(|proposalScoreNote|<button/,'a context card has no action and no score line');
 assert.equal((proofs.match(/review\(o,'confirm'\)/g)??[]).length,1);
 assert.equal((src.match(/proposalScoreNote\(/g)??[]).length,1);
 assert.match(src,/\{view\.groups\.length\?view\.groups\.map\(group\)/);
 assert.match(src,/\{view\.others\.slice\(0,othersShown\)\.map\(card\)\}/);
});
test('BLOCKER — multi-terrain sentence → only "Capacité multi-terrains / multi-espaces"; schedule → only "Amplitude" and "Réservation par créneau"',()=>{
 const obs=extract(PROD_PAGE,PROD_ICP).filter(o=>o.status!=='UNKNOWN'&&o.criterion);
 const forExcerpt=(x:string)=>obs.filter(o=>o.source_excerpt===x).map(o=>o.criterion).sort();
 assert.deepEqual(forExcerpt(OBS_A),['commercial_signal']);
 assert.deepEqual(forExcerpt(OBS_B),['contactability','need_fit']);
 assert.equal(proposalFor(obs,'commercial_signal')!.observation_type,'ICP_SIGNAL:commercial_signal');
 assert.equal(proposalFor(obs,'contactability')!.observation_type,'ICP_SIGNAL:contactability');
 // No cross-association: every mapped row is an ICP proposal, the phone and the recruiting line map to nothing.
 assert.ok(obs.every(o=>o.observation_type.startsWith(ICP_SIGNAL_PREFIX)),JSON.stringify(obs.map(o=>[o.criterion,o.observation_type])));
 assert.ok(!obs.some(o=>/recrutons/.test(o.source_excerpt)));
 const view=presentObservations(prioritizeObservations(extract(PROD_PAGE,PROD_ICP)).map(o=>stored(o)),PROD_ICP,'fr');
 assert.deepEqual(view.proposals.map(c=>[c.title,c.row.source_excerpt]),[
  ['Réservation par créneau / à l’heure',OBS_B],['Capacité multi-terrains / multi-espaces',OBS_A],['Amplitude horaire étendue',OBS_B]]);
 const s0=scoreProspect(PROD_ICP,new EvidenceProposalService().propose(obs,PROD_ICP),NOW);assert.equal(s0.score,0);
 const confirmed=new EvidenceProposalService().propose(obs,PROD_ICP).map(e=>e.criterion==='commercial_signal'?humanReview(e,'confirm'):e);
 assert.equal(scoreProspect(PROD_ICP,confirmed,NOW).score,20);
});
test('BLOCKER — key-based rules still work when the label keeps their meaning (default ICP unchanged)',()=>{
 const obs=extract(PROD_PAGE,[{key:'commercial_signal',label:'Signal commercial observable',weight:50},{key:'contactability',label:'Canal de contact professionnel documenté',weight:50}]);
 assert.equal(obs.find(o=>o.observation_type==='PHONE_PUBLISHED')!.criterion,'contactability');
 assert.equal(obs.find(o=>o.observation_type==='RECRUITING_SIGNAL')!.criterion,'commercial_signal');
});
test('BLOCKER — the UI trusts a stored criterion only through an explicit rule → criterion mapping (no fallback)',()=>{
 const base=rowsForPadel().find(o=>o.criterion==='multi')!;
 const as=(o:Partial<StoredObservation>)=>presentObservation({...base,...o},PROD_ICP,'fr').kind;
 assert.equal(as({criterion:'commercial_signal',observation_type:'ICP_SIGNAL:commercial_signal'}),'proposal');
 assert.equal(as({criterion:'contactability',observation_type:'ICP_SIGNAL:commercial_signal'}),'context','ICP_SIGNAL type and criterion disagree');
 assert.equal(as({criterion:'commercial_signal',observation_type:'RECRUITING_SIGNAL'}),'context','commercial rule on a relabeled key');
 assert.equal(as({criterion:'target_fit',observation_type:'GENERIC_KEYWORD_MATCH'}),'context');
 assert.equal(as({criterion:'target_fit',observation_type:'SOMETHING_NEW'}),'context','unknown rule type');
 assert.equal(as({criterion:'target_fit',observation_type:'TARGET_FIT_RULE_MATCH'}),'proposal','a user-authored target_fit rule');
});

// ---------------- Final pre-merge UX: the ICP summary reads the same groups as the review section ----------------
// The production shape after the second preview analysis (read-only): 5 criteria with proposals, two for
// "Infrastructure…" and two for "Amplitude…", duplicated sentences on two pages, phones as context.
function productionRows():StoredObservation[]{
 const H='https://www.padeltolosa.fr/',C=H+'contact/',G='criterion_27f71a18-bb19-41f8-a113-b80762f9d61e';
 const spec:[string,string|null,string,string][]=[
  ['ICP_SIGNAL:contactability','contactability','7h30 – 00h',C],['ICP_SIGNAL:'+G,G,'Accueil de Groupes',C],['ICP_SIGNAL:target_fit','target_fit','Réserver un terrain / Tarifs',C],['PHONE_RAW',null,PHONE,C],
  ['ICP_SIGNAL:commercial_signal','commercial_signal',OBS_A,H],['ICP_SIGNAL:contactability','contactability',OBS_B,H],['ICP_SIGNAL:'+G,G,'Accueil de Groupes',H],
  ['ICP_SIGNAL:need_fit','need_fit',OBS_B,H],['ICP_SIGNAL:target_fit','target_fit','Réserver un terrain',H],['PHONE_RAW',null,PHONE,H],
  ['GENERIC_KEYWORD_MATCH',null,'des groupes',H],['UNKNOWN','target_fit','',H]];
 return spec.map(([type,criterion,excerpt,url],i)=>{const signal=type.startsWith(ICP_SIGNAL_PREFIX);return {criterion,observation_type:type,claim:'…',value:signal?true:null,
  status:signal?'INFERRED':type==='UNKNOWN'?'UNKNOWN':type==='PHONE_RAW'?'OBSERVED':'INFERRED',source_url:url,source_title:'Padel Tolosa',source_excerpt:excerpt,source_type:'official_website',
  confidence:.55,collected_at:`2026-09-26T13:23:${String(10+i).padStart(2,'0')}.000Z`,expires_at:'2026-12-25T00:00:00.000Z',content_hash:'h'+i,id:'o'+i,prospect_id:'p',organization_id:'o',
  evidence_id:signal?'e'+i:null,review_status:'NOT_VERIFIED'} as StoredObservation});
}
// What the ICP section shows for a criterion — the same expressions as app/page.tsx, fed by the same summary.
function icpLine(b:{key:string;state:string;points:number;reason:string},summary:ReturnType<typeof presentObservations>['summary']){
 const g=summary.criteria[b.key];const pending=b.state!=='TRUE'&&!!g&&g.pending>0;
 return {state:pending?'Signal trouvé — à confirmer':b.reason,points:b.points?`Vérifié +${b.points}`:pending?'0 pt':'—',action:g?g.anchorId:null};
}
const evidenceOf=(rows:StoredObservation[]):Evidence[]=>rows.filter(o=>o.evidence_id).map(o=>({id:o.evidence_id!,criterion:o.criterion!,value:true,
 status:o.review_status==='VERIFIED'?'VERIFIED':o.review_status==='CONTRADICTED'?'CONTRADICTED':'INFERRED_UNCONFIRMED',source_url:o.source_url,excerpt:o.source_excerpt,observed_at:'2026-09-26T13:23:00.000Z',verified_by:o.review_status==='NOT_VERIFIED'?null:'human-1'}));
const summaryLines=(rows:StoredObservation[],criteria=PROD_ICP)=>{const view=presentObservations(rows,criteria,'fr');const s=scoreProspect(criteria,evidenceOf(rows),new Date('2026-09-27T00:00:00Z'));return {view,score:s.score,lines:Object.fromEntries(s.breakdown.map(b=>[b.key,icpLine(b,view.summary)]))}};

test('UX 1 — a criterion with no proposal: summary "À confirmer" / "—", no review action',()=>{
 const {lines}=summaryLines(productionRows().filter(o=>o.criterion!=='need_fit'));
 assert.deepEqual(lines.need_fit,{state:'À confirmer',points:'—',action:null});
});
test('UX 2 — one unverified ICP_SIGNAL: summary "Signal trouvé — à confirmer" / "0 pt", score stays 0',()=>{
 const {lines,score}=summaryLines(productionRows());
 assert.deepEqual(lines.commercial_signal,{state:'Signal trouvé — à confirmer',points:'0 pt',action:criterionAnchorId('commercial_signal')});
 for(const c of PROD_ICP)assert.equal(lines[c.key].state,'Signal trouvé — à confirmer',c.label);
 assert.equal(score,0);
});
test('UX 3 — several proposals for one criterion: one summary entry and one review block, every proof kept and reviewable',()=>{
 const {view,lines}=summaryLines(productionRows());
 assert.equal(Object.keys(lines).length,5);
 assert.deepEqual(view.groups.map(g=>g.criterion.key),PROD_ICP.map(c=>c.key),'one block per criterion, ICP order');
 const infra=view.groups.find(g=>g.criterion.key==='target_fit')!;
 assert.deepEqual(infra.cards.map(c=>c.row.source_excerpt).sort(),['Réserver un terrain','Réserver un terrain / Tarifs']);
 assert.ok(infra.cards.every(c=>c.kind==='proposal'&&c.anchorId&&c.sourceHref),'each proof keeps its own source and review target');
 assert.equal(view.summary.criteria.target_fit.total,2);
 // The same sentence found on two pages stays one proof (display), both evidences remain linked (none re-listed as manual).
 assert.equal(view.groups.find(g=>g.criterion.key==='criterion_27f71a18-bb19-41f8-a113-b80762f9d61e')!.cards.length,1);
 assert.equal(view.summary.linkedEvidenceIds.length,8);
});
test('UX 4 — "Examiner la preuve" targets the block of that criterion (its own anchor, never a position)',()=>{
 const {view,lines}=summaryLines(productionRows());
 for(const c of PROD_ICP){
  const g=view.groups.find(x=>x.criterion.key===c.key)!;
  assert.equal(lines[c.key].action,g.anchorId);assert.equal(g.criterion.label,c.label);
 }
 assert.equal(new Set(view.groups.map(g=>g.anchorId)).size,5);
 assert.equal(criterionAnchorId('criterion_27f71a18-bb19-41f8-a113-b80762f9d61e'),'criterion-review-criterion_27f71a18-bb19-41f8-a113-b80762f9d61e');
 assert.match(criterionAnchorId('a b"c'),/^criterion-review-a-b-c$/);
});
test('UX 5 + 6 — human confirmation: the summary becomes "Vérifié +20" (exact weight), no other criterion changes',()=>{
 const before=summaryLines(productionRows());
 const rows=productionRows().map(o=>o.observation_type==='ICP_SIGNAL:commercial_signal'?{...o,review_status:'VERIFIED' as const}:o);
 const after=summaryLines(rows);
 assert.equal(after.score,20);
 assert.equal(after.lines.commercial_signal.points,'Vérifié +20');
 assert.equal(after.view.summary.criteria.commercial_signal.statusLabel,'Vérifié');
 for(const c of PROD_ICP.filter(c=>c.key!=='commercial_signal'))assert.deepEqual(after.lines[c.key],before.lines[c.key],c.label);
});
test('UX 5b — contradicted only: never presented as verified, no point, back to the existing "À confirmer"',()=>{
 const rows=productionRows().map(o=>o.observation_type==='ICP_SIGNAL:commercial_signal'?{...o,review_status:'CONTRADICTED' as const}:o);
 const {lines,score,view}=summaryLines(rows);
 assert.deepEqual({state:lines.commercial_signal.state,points:lines.commercial_signal.points},{state:'À confirmer',points:'—'});
 assert.equal(view.summary.criteria.commercial_signal.statusLabel,'Contredit');
 assert.equal(score,0);
});
test('UX 5c — one proof confirmed while another of the same criterion is still pending: "Vérifié +30", block shows the pending one',()=>{
 const rows=productionRows().map(o=>o.observation_type==='ICP_SIGNAL:target_fit'&&o.source_excerpt==='Réserver un terrain'?{...o,review_status:'VERIFIED' as const}:o);
 const {lines,score,view}=summaryLines(rows);
 assert.equal(score,30);assert.equal(lines.target_fit.points,'Vérifié +30');
 assert.equal(view.summary.criteria.target_fit.pending,1);
});
test('UX 7 — a phone in context never creates an ICP "Signal trouvé", not even with a legacy criterion attached',()=>{
 const legacy=productionRows().filter(o=>o.observation_type==='PHONE_RAW').map(o=>({...o,criterion:'contactability',value:true,evidence_id:'legacy-'+o.id}));
 const {lines,view}=summaryLines(legacy);
 assert.deepEqual(lines.contactability,{state:'À confirmer',points:'—',action:null});
 assert.equal(view.groups.length,0);
 assert.deepEqual(view.summary.linkedEvidenceIds,[]);
 assert.equal(view.summary.contextEvidenceIds.length,2,'hidden from the ICP section as well');
});
