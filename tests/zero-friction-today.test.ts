// Zero-Friction ZF1 — "Aujourd'hui" (docs/ZERO_FRICTION.md). The flag, the destination, the automatic recomputation
// policy, the card model built from REAL engine output (src/nba/engine.ts unchanged), progressive disclosure, the
// measurement session and the copy. Fictitious companies, .example domains; no network, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execSync} from 'node:child_process';
import {withoutSelfOutreach} from './self-outreach-strip.ts';
import {zeroFrictionTodayEnabled,shouldRecompute,changesNbaInputs,TODAY_RECOMPUTE_TTL_MS} from '../src/ux/zero-friction.ts';
import {buildTodayModel,cardOf,primaryActionOf,type TodayRow} from '../src/nba/today.ts';
import {buildOpportunity,type NbaSignal} from '../src/nba/engine.ts';
import {handleNextBestActions,dropClosedUnchanged} from '../src/nba/api.ts';
import {ZfSession} from '../src/ux/zf-session.ts';
import {zfPayload,ZF_KINDS} from '../src/server/ux-events.ts';
import {fr} from '../src/i18n/fr.ts';
import {todaySummary} from '../src/i18n/format.ts';
import {en} from '../src/i18n/en.ts';

const read=(p:string)=>readFile(new URL(`../${p}`,import.meta.url),'utf8');
const NOW=new Date('2026-10-17T12:00:00Z');const daysAgo=(d:number)=>new Date(NOW.getTime()-d*86400000).toISOString();
// A stored row exactly as save_nba_actions stores it, from a real engine opportunity.
const ICP=[{key:'target_fit',label:'Restauration en Occitanie',weight:35,rules:{type:'target_fit' as const,config:{locations:['Occitanie'],match:'any_defined' as const}}},
 {key:'local_decision',label:'Décision d’achat locale',weight:25},{key:'need_fit',label:'Besoin d’un canal direct',weight:25},{key:'contactability',label:'Canal de contact documenté',weight:15}];
const TOULOUSE={text:'Toulouse',departments:['31'],regions:['Occitanie'],basis:'EVENT_MENTION'};
let n=0;
const sig=(o:Partial<NbaSignal>={}):NbaSignal=>({id:`s${++n}`,signal_type:'new_site',status:'VERIFIED',title:'Kantina ouvre un restaurant',excerpt:'Kantina vient d’ouvrir un restaurant place du Capitole.',
 source_url:`https://presse.example/k-${n}`,source_domain:'presse.example',source_type:'search_snippet',confidence:0.6,event_date:null,published_at:daysAgo(6),observed_at:daysAgo(6),matched_terms:[],
 provider:'discovery_recycled',raw_metadata:{origin:'signal_discovery',location:TOULOUSE},...o});
const ev=(criterion:string,value=true)=>({id:`e${++n}`,criterion,value,status:'VERIFIED',source_url:'https://presse.example/a',excerpt:'Restaurant à Toulouse.',observed_at:daysAgo(3),verified_by:'u'});
const rowOf=(name:string,o:{evidence?:any[];signals?:NbaSignal[];sdr?:boolean}):TodayRow=>{
 const op=buildOpportunity({prospect:{id:`p-${name}`,project_id:'proj',name,status:'À analyser'},criteria:ICP,evidence:o.evidence??[],signals:o.signals??[],publicContent:[],profile:null,now:NOW});
 const p=op.primary;
 return {id:`a-${name}`,prospect_id:op.prospect_id,recommended_action:op.recommended_action,rule:op.rule,state:'PENDING',opportunity_score:op.scores.opportunity.score,fit_score:op.scores.fit.score,
  fit_basis:op.scores.fit.basis,intent_score:op.scores.intent.score,timing_score:op.scores.timing.score,freshness_score:op.scores.freshness.score,evidence_quality_score:op.scores.evidence_quality.score,
  primary_kind:p?.kind??null,primary_signal_type:p?.kind==='signal'?p.commercial_type:null,primary_evidence_status:p?.kind==='signal'?p.evidence_status:null,signal_age_days:p?.age_days??null,
  primary_detail:p as any,scores:op.scores as any,target:op.target,explanation:op.explanation,prospects:{name}};
};
const MOJO=rowOf('Mojo',{evidence:[ev('target_fit')],signals:[sig()]});                      // INCOMPLETE FIT + verified fresh signal → WATCH
const PENDING_SIG=rowOf('Popote',{signals:[sig({status:'PENDING_REVIEW'})]});                 // unknown FIT + signal to verify → WATCH
const STRONG=rowOf('Acme',{evidence:[ev('target_fit'),ev('local_decision'),ev('need_fit')],signals:[sig({signal_type:'hiring_role',title:'Kantina recrute un SDR',excerpt:'Kantina recrute un SDR pour son pipeline.',source_type:'job_board',confidence:0.8,published_at:daysAgo(2)})]});
const NOTHING=rowOf('Vide',{});                                                                // DISMISS
const LOW=rowOf('Loin',{evidence:[ev('target_fit',false),ev('local_decision',false)],signals:[sig()]});

// ------------------------------------------------------------ 1–2 flag and destination
test('1 — flag OFF: everything as before (no Today, NBA routes only with their own flag)',async()=>{
 assert.equal(zeroFrictionTodayEnabled({}),false);assert.equal(zeroFrictionTodayEnabled({ZERO_FRICTION_TODAY_ENABLED:'false'}),false);
 assert.equal(zeroFrictionTodayEnabled({ZERO_FRICTION_TODAY_ENABLED:'true'}),true);
 const page=await read('app/page.tsx');
 assert.match(page,/\.\.\.\(mode==='live'&&zfOn\?\[\['today','☀',tr\('nav\.today'\)\]\]:\[\]\)/,'Today in the nav only with the flag');
 assert.match(page,/\{view==='today'&&mode==='live'&&zfOn&&project&&<TodayPanel/);
 assert.match(page,/const \[view,setView\]=useState\('prospects'\)/,'the historical default view is unchanged');
 const route=await read('app/api/v1/[...path]/route.ts');
 assert.match(route,/enabled:nextBestActionEnabled\(process\.env\)\|\|zeroFrictionTodayGate\(process\.env\)/);
 const off=await handleNextBestActions(new Request('http://x',{method:'POST'}),['projects','00000000-0000-4000-8000-000000000001','next-best-actions','ensure-fresh'],{reason:'open'},{} as any,
  (v,s=200)=>new Response(JSON.stringify(v),{status:s}),{enabled:false,now:()=>NOW,requireEntitlement:async()=>{}});
 assert.equal(off!.status,404);
});
test('2 — flag ON + a project with prospects: Today becomes the destination, once; every other view stays reachable',async()=>{
 const page=await read('app/page.tsx');
 assert.match(page,/if\(mode==='live'&&zfOn&&project&&prospects\.length>0&&!zfLanded\.current&&view==='prospects'&&!selected&&!showQuickStart\)\{zfLanded\.current=true;setView\('today'\)\}/);
 for(const v of ["'prospects'","'dashboard'","'icp'","'actions'"])assert.ok(page.includes(`[${v}`)||page.includes(`view===${v}`),v);
 const nav=await read('src/discovery/back-navigation.ts');assert.match(nav,/'actions', 'today'(, 'outreach')?\] as const/); // 'outreach': Self-Outreach (035), behind its own flag
});

// ------------------------------------------------------------ 3 automatic recomputation
test('3 — no manual "Recalculer" on the happy path: recompute on open only when stale, once after a data change',async()=>{
 assert.equal(shouldRecompute('open',null,NOW),true,'never computed');
 assert.equal(shouldRecompute('open',new Date(NOW.getTime()-60000).toISOString(),NOW),false,'fresh: read only');
 assert.equal(shouldRecompute('open',new Date(NOW.getTime()-TODAY_RECOMPUTE_TTL_MS).toISOString(),NOW),true,'older than the TTL');
 assert.equal(shouldRecompute('data_changed',new Date(NOW.getTime()-1000).toISOString(),NOW),true);
 assert.equal(changesNbaInputs('POST','signals/abc/review'),true);assert.equal(changesNbaInputs('POST','evidence'),true);
 assert.equal(changesNbaInputs('GET','prospects?project_id=x'),false);
 assert.equal(changesNbaInputs('POST','projects/p/next-best-actions/ensure-fresh'),false,'a recomputation never marks itself dirty (no loop)');
 assert.equal(changesNbaInputs('POST','zf-events'),false);
 const panel=await read('src/components/TodayPanel.tsx');
 assert.doesNotMatch(panel,/next-best-actions\/compute/,'Today never calls the manual compute');
 assert.match(panel,/next-best-actions\/ensure-fresh/);assert.doesNotMatch(panel,/setInterval|setTimeout/,'no polling');
 // Fresh → the server reads only (no compute, no write).
 const calls:string[]=[];
 const db:any={from:(t:string)=>({select:()=>({eq:()=>({order:()=>({limit:async()=>{calls.push(`read:${t}`);return {data:[{computed_at:new Date(NOW.getTime()-60000).toISOString()}],error:null}}})})})}),rpc:async(f:string)=>{calls.push(`rpc:${f}`);return {data:null,error:null}}};
 const r=await handleNextBestActions(new Request('http://x',{method:'POST'}),['projects','00000000-0000-4000-8000-000000000001','next-best-actions','ensure-fresh'],{reason:'open'},db,
  (v,s=200)=>new Response(JSON.stringify(v),{status:s}),{enabled:true,now:()=>NOW,requireEntitlement:async()=>{}});
 assert.deepEqual(await r!.json(),{recomputed:false,reason:'FRESH',computed_at:new Date(NOW.getTime()-60000).toISOString()});
 assert.deepEqual(calls,['read:nba_actions'],'no save_nba_actions, no refresh');
});
test('3b — the automatic recomputation never re-proposes, unchanged, what a person closed',()=>{
 const items=[{prospect_id:'p1',fingerprint:'v:WATCH:s1'},{prospect_id:'p2',fingerprint:'v:WATCH:s2'},{prospect_id:'p3',fingerprint:'v:CONTACT:s9'}];
 const history=[{prospect_id:'p1',fingerprint:'v:WATCH:s1',state:'REJECTED',created_at:'2026-10-16'},{prospect_id:'p2',fingerprint:'v:WATCH:s0',state:'DONE',created_at:'2026-10-16'},
  {prospect_id:'p3',fingerprint:'v:CONTACT:s9',state:'DONE',created_at:'2026-10-10'},{prospect_id:'p3',fingerprint:'v:CONTACT:s9',state:'EXPIRED',created_at:'2026-10-15'}];
 assert.deepEqual(dropClosedUnchanged(items,history).map(i=>i.prospect_id),['p2','p3'],'p1 rejected unchanged → dropped; p2 changed → kept; p3 latest is not closed → kept');
});

// ------------------------------------------------------------ 4–8 cards
test('4 — 0 CONTACT is a valid day: honest summary, no forced urgency',()=>{
 const m=buildTodayModel([MOJO,PENDING_SIG,NOTHING]);
 assert.equal(m.sections.contact.length,0);assert.ok(m.total>0);
 const empty=buildTodayModel([NOTHING]);assert.equal(empty.total,0);assert.deepEqual(empty.hidden,{wait:0,dismiss:0,document:1},'v1.3.x: an unknown FIT is to document, not set aside');
 assert.equal(todaySummary('fr',{contact:0,verify:0,watched:0})[0],'Aucune entreprise à contacter aujourd’hui.');assert.equal(fr['today.nothingRecent'],'Aucun signal suffisamment récent aujourd’hui.');
});
test('5 — WATCH is never presented as CONTACT; the engine’s CONTACT is',()=>{
 assert.equal(MOJO.recommended_action,'WATCH');assert.equal(STRONG.recommended_action,'CONTACT');
 const m=buildTodayModel([MOJO,PENDING_SIG,STRONG]);
 assert.deepEqual(m.sections.contact.map(c=>c.name),['Acme']);
 for(const s of ['verify','watch','engage'] as const)for(const c of m.sections[s])assert.notEqual(c.action,'CONTACT');
 assert.ok(m.sections.verify.every(c=>c.primary.kind!=='PREPARE_MESSAGE'));
});
test('6 — DISMISS and WAIT do not take space on Today (counted only)',()=>{
 const m=buildTodayModel([NOTHING,LOW,MOJO]);
 assert.equal(LOW.recommended_action,'DISMISS');
 assert.ok(Object.values(m.sections).flat().every(c=>c.action!=='DISMISS'&&c.action!=='WAIT'));
 assert.equal(m.hidden.dismiss,1,'LOW only');assert.equal(m.hidden.document,1,'NOTHING: FIT unknown, to document');
});
test('6b — one primary action, derived from the engine state',()=>{
 assert.deepEqual(primaryActionOf(STRONG),{kind:'PREPARE_MESSAGE'});
 assert.deepEqual(primaryActionOf(PENDING_SIG).kind,'VERIFY_SIGNAL','the driving signal is not reviewed yet');
 assert.ok(primaryActionOf(PENDING_SIG).signalId);
 assert.equal(primaryActionOf(MOJO).kind,'VERIFY_INFORMATION','INCOMPLETE FIT: missing ICP information');
 assert.equal(primaryActionOf({...MOJO,scores:{fit:{profile:{state:'SUFFICIENT',supporting:['x'],missing:[]}}}}).kind,'NONE','nothing useful to verify → just watched');
});
test('7 — level 1 speaks human: who, why now, why this company, what is missing — no score, no rule, no jargon',()=>{
 const c=cardOf(MOJO);
 assert.equal(c.name,'Mojo');assert.equal(c.section,'verify');
 assert.equal(c.whyNow,'Nouvelle implantation à Toulouse, il y a 6 jours.');
 assert.equal(c.whyCompany,'Correspond à votre cible sur les critères déjà vérifiés.','a partial FIT is never a full match');
 assert.equal(c.missingSummary,'Des informations manquent encore avant de décider si ce compte doit être contacté.','never a guessed "blocking" fact');
 assert.deepEqual(c.details.missing,['Décision d’achat locale','Besoin d’un canal direct','Canal de contact documenté'],'the engine’s missing criteria, in level 2');
 const level1=[c.name,c.whyNow,c.whyCompany,c.missingSummary].join(' ');
 assert.doesNotMatch(level1,/\bFIT\b|INTENT|TIMING|INCOMPLETE|WATCH|VERIFIED|INFERRED|\/100|score|règle/i);
});
test('7b — the panel renders scores only inside "Détails avancés"',async()=>{
 const panel=await read('src/components/TodayPanel.tsx');
 const advancedAt=panel.indexOf('<details className="today-advanced"');
 assert.ok(advancedAt>0);assert.ok(panel.indexOf('card.advanced.scores')>advancedAt,'scores after the advanced summary');
 assert.equal((panel.match(/card\.advanced\.scores/g)??[]).length,1);
 assert.ok(panel.indexOf('<details className="today-why"')<advancedAt,'level 2 before level 3');
});
test('8 — advanced details keep every explanation statement and its provenance',()=>{
 const c=cardOf(STRONG);
 const all=[...STRONG.explanation.why_this_account,...STRONG.explanation.why_now,...STRONG.explanation.why_this_action,...STRONG.explanation.inferred,...STRONG.explanation.unknown];
 assert.deepEqual(c.advanced.statements,all);
 assert.ok(c.advanced.statements.some(s=>s.refs.some(r=>r.source_url)),'sources kept');
 // Owner decision (5 Dec. 2026, PR D1): no « ICP » jargon — « Couverture de vos critères ».
 assert.ok(c.advanced.scores.some(s=>s.label==='FIT')&&c.advanced.scores.some(s=>s.label==='Couverture de vos critères'));
 assert.equal(c.advanced.rule,STRONG.rule);
 assert.match(c.proof!.text,/Kantina recrute un SDR/);assert.ok(c.proof!.url);
});

// ------------------------------------------------------------ 9 engine untouched
test('9 — NBA v1.3 decisions unchanged: registry, content and core identical to a54539d; configuration and rules identical but for the v1.3.x NOT_ENOUGH split',()=>{
 const at=(f:string,rev?:string)=>execSync(rev?`git show ${rev}:${f}`:`cat ${f}`,{cwd:new URL('..',import.meta.url),encoding:'utf8'});
 for(const f of ['src/geo/model.ts','src/domain/core.ts'])assert.equal(at(f),at(f,'a54539d'),f);
 // Owner decision (6 Dec. 2026, labels « Transfert de siège » / « Reprise de fonds »): the registry gains exactly two
 // entries for official BODACC notices, with the weight, decay and affinity of the entries they fell into before
 // (tests/bodacc-labels.test.ts proves no classification changes but the name). Remove exactly those and the file is
 // a54539d's, byte for byte.
 // Owner decision (27 Dec. 2026, « Création » for an official creation notice): one more entry of the same kind, with the weight,
 // decay and affinity of NEW_LOCATION, and the rule it shares with the screens (src/domain/creation-notice.ts).
 const uncreated=(t:string)=>t.replace("'REPRISE_FONDS','CREATION',","'REPRISE_FONDS',")
  .replace(/ \/\/ Owner decision \(27 Dec\. 2026\): an official creation notice[\s\S]*?label:\{fr:'Création d’entreprise',en:'New company'\}\},\n/,'');
 const unlabelled=(t:string)=>uncreated(t).replace("'NEW_EXECUTIVE','TRANSFERT_SIEGE','REPRISE_FONDS','NEW_LOCATION',","'NEW_EXECUTIVE','NEW_LOCATION',")
  .replace(/ \/\/ Owner decision \(6 Dec\. 2026\): an official BODACC notice[\s\S]*?label:\{fr:'Reprise de fonds',en:'Business takeover'\}\},\n/,'');
 assert.equal(unlabelled(at('src/nba/registry.ts')),at('src/nba/registry.ts','a54539d'),'src/nba/registry.ts');
 // NBA date fix (docs/NEXT_BEST_ACTION.md): the only change to content.ts is that a source's stored date is also given
 // spelled as the draft writes it ("6 octobre" next to "2026-10-06"), so a source dated the 1st–9th of a month is no
 // longer refused by the fact guard. Undo exactly that and the file is a54539d's, byte for byte.
 const undated=(t:string)=>t.replace(/\/\/ A stored date as the messages write it[^\n]*\n\/\/ would not cover[^\n]*\nconst datesOf=[^\n]*\n/,'')
  .replace('${datesOf(s.event_date,s.published_at)}',"${s.event_date??''} ${s.published_at??''}")
  .replace('${datesOf(c.published_at)}',"${c.published_at??''}").replace('datesOf(c.published_at)]',"c.published_at??'']");
 assert.equal(undated(at('src/nba/content.ts')),at('src/nba/content.ts','a54539d'),'src/nba/content.ts');
 // UI-4 (USER_DECLARED) changes src/domain/fit-estimate.ts and adds labels / sentences to the FIT profile and the
 // explanation: their byte pins are replaced by a behavioural one — without any declaration, every output of the
 // a54539d engine + estimate is reproduced exactly (tests/user-declared.test.ts).
 // v1.3.x (docs/NEXT_BEST_ACTION.md): only the terminal rule, its sentences and the rule lookup changed. Configuration,
 // every other rule and everything after the decision are byte-identical.
 const before=at('src/nba/engine.ts','a54539d'),now=at('src/nba/engine.ts');
 const cut=(t:string,from:string,to:string)=>t.slice(t.indexOf(from),t.indexOf(to));
 assert.equal(cut(now,'// Configuration','// 1. '),cut(before,'// Configuration','// 1. '),'configuration');
 assert.equal(cut(now,'type Ctx=',' // v1.3.x: the former terminal'),cut(before,'type Ctx='," {id:'NOT_ENOUGH'"),'rules 1–11');
 // UI-4: the only change after the rule lookup is the declaration suffix of the fingerprint (only when declarations
 // feed the estimate; tests/user-declared.test.ts proves the fingerprint is main's without any).
 // Owner decision (12 Dec. 2026, A — domiciliation and the group rule, src/nba/address-flags.ts): after the rule lookup the
 // only change is that a contact driven by a move to a flagged address becomes WATCH (rule ADMIN_MOVE) with its explanation
 // line, and the primary carries the flag. Undo exactly that and the tail is the one pinned before.
 const unflagged=(t:string)=>t.replace(/ \/\/ A \(owner decision, 12 Dec\. 2026\): a contact driven[\s\S]*?\n const explanation=explain\(\{\.\.\.ctx,primary:driver\},ruleId,target\);\n const flagLine=[^\n]*\n if\(flagLine[^\n]*\n/,' const explanation=explain({...ctx,primary:driver},rule.id,target);\n')
  .replace(',...(flag?{address_flag:flag}:{})}','}').replace(' const baseFingerprint=[config.version,action,',' const baseFingerprint=[config.version,rule.action,')
  // 27 Dec. 2026: a creation notice keeps the role of the type it was counted as; for every other signal, its own type.
  .replace('entryOf(countedAs(driver.signal)).targetRoles','entryOf(driver.signal.commercial_type).targetRoles')
  .replace('recommended_action:action,rule:ruleId,','recommended_action:rule.action,rule:rule.id,');
 const tail=(t:string)=>unflagged(t.slice(t.indexOf(' const driver:Driver|null='))).replace(/ \/\/ UI-4: a person's declaration[\s\S]*?:baseFingerprint;\n/,'').replace(' const baseFingerprint=[',' const fingerprint=[');
 assert.equal(tail(now),tail(before),'everything after the rule lookup');
 assert.ok(now.includes("version:'nba-v1.3-2026-10'"),'config_version unchanged (docs: why no bump)');
 assert.equal(MOJO.rule,'INCOMPLETE_FIT_FRESH_SIGNAL');assert.equal(STRONG.rule,'EXPLICIT_RECENT_NEED');
});

// ------------------------------------------------------------ 10 measurement
test('10 — only trusted user clicks/submits count; automatic events, renders and loads never do; one event per kind',()=>{
 const sent:[string,number,number][]=[];let t=0;
 const s=new ZfSession((k,e,i)=>sent.push([k,e,i]),'00000000-0000-4000-8000-0000000000aa',()=>t,0);
 const button={closest:(q:string)=>q.includes('button')?{}:null},div={closest:()=>null};
 assert.equal(s.observe({isTrusted:false,type:'click',target:button}),false,'programmatic click');
 assert.equal(s.observe({isTrusted:true,type:'click',target:div}),false,'a click on nothing interactive');
 assert.equal(s.observe({isTrusted:true,type:'scroll',target:button}),false);
 t=1200;s.emit('ZF_TODAY_VIEWED');
 assert.equal(s.observe({isTrusted:true,type:'click',target:button}),true);
 t=4500;assert.equal(s.emit('ZF_FIRST_MEANINGFUL_ACTION'),true);assert.equal(s.emit('ZF_FIRST_MEANINGFUL_ACTION'),false,'once per session');
 assert.deepEqual(sent,[['ZF_TODAY_VIEWED',1200,0],['ZF_FIRST_MEANINGFUL_ACTION',4500,1]]);
 assert.deepEqual([...ZF_KINDS],['ZF_SESSION_STARTED','ZF_TODAY_VIEWED','ZF_FIRST_RECOMMENDATION_VISIBLE','ZF_FIRST_MEANINGFUL_ACTION','ZF_ADVANCED_DETAILS_OPENED','ZF_WHY_OPENED']);
 const p=zfPayload({kind:'ZF_TODAY_VIEWED',sessionId:'00000000-0000-4000-8000-0000000000aa',elapsedMs:1200,interactions:0,userId:'00000000-0000-4000-8000-000000000001'});
 assert.deepEqual(Object.keys(p!).sort(),['elapsed_ms','experiment','interactions','schema','session_id','user_id'],'closed numeric payload, no text');
 assert.equal(zfPayload({kind:'ZF_HACK',sessionId:'00000000-0000-4000-8000-0000000000aa',elapsedMs:1,interactions:0,userId:'00000000-0000-4000-8000-000000000001'}),null);
});

// ------------------------------------------------------------ 11 copy
test('11 — commercial copy is NOT changed by ZF1 (the trial stays as on main until the separate NO_TRIAL_RELEASE)',async()=>{
 // Option C (owner decision): ZF1 merges without any commercial change; Production copy, flag OFF, stays exactly main's.
 // Owner decision (14 nov. 2026, /tarifs): the « Veille dédiée, sur devis » paragraph (and its comment) is the only addition to
 // the offers block; it is set aside before comparing. Prices, quotas and the trial wording stay main's.
 const withoutWatch=(t:string)=>t.replace(/  \{\/\* Owner decision \(14 nov\. 2026\): the dedicated watch[\s\S]*?Demander un devis<\/a><\/p>\n/,'')
  // Owner decision (18 nov. 2026, /prospection-agences-consultants): geo.ts learns the SEO « table » block (llms-full.txt); set aside too.
  .replace("b.type==='table'?[`**${b.caption}**`,`| ${b.head.join(' | ')} |`,`|${b.head.map(()=>' --- ').join('|')}|`,...b.rows.map(r=>`| ${r.map(abs).join(' | ')} |`)].join('\\n'):",'')
  // Owner decision (14 Dec. 2026, positioning): the llms.txt opening paragraph becomes the positioning sentence and the four
  // pillars (geoSummary, BOAMP only with its switch); that block and the two signatures that carry the switch are set aside.
  .replace(/\/\/ Owner decision \(14 Dec\. 2026\): the positioning sentence[\s\S]*?\n\}\n/,GEO_SUMMARY_MAIN+'\n')
  .replace('export function llmsTxt(o:{tenders?:boolean}={}):string{','export function llmsTxt():string{').replace('> ${geoSummary(o)}','> ${GEO_SUMMARY}')
  .replace('export function llmsFullTxt(o:{tenders?:boolean}={}):string{','export function llmsFullTxt():string{').replace('return `${llmsTxt(o)}\\n---','return `${llmsTxt()}\\n---')
  // Owner decision (19 Dec. 2026, product images): llms.txt names the product capture and the logo; set aside.
  .replace('\nCapture du produit (écran « Aujourd’hui », noms, communes et dates floutés) : ${productCapture.url} — portrait : ${productCapturePortrait.url}. Logo officiel : ${logoImage.url}\n','')
  .replace('import {SITE_URL,seoPages,productCapture,productCapturePortrait,logoImage,type SeoPage,type SeoBlock} from','import {SITE_URL,seoPages,type SeoPage,type SeoBlock} from')
  // Owner decision (20 Dec. 2026): /tarifs' trial block — the demo is the main button, the trial a secondary link; set aside.
  .replace(`   {/* Owner decision (20 Dec. 2026): the demo is the main button; the trial is a secondary link. */}
   <div><Link href="/demande-veille" className="primary large">Recevoir une démo de ma zone</Link>
   <p><Link href={TRIAL_SIGNUP_HREF}>Essai gratuit 7 jours</Link></p></div>`,'   <Link href={TRIAL_SIGNUP_HREF} className="primary large">Démarrer mon essai gratuit</Link>');
 const GEO_SUMMARY_MAIN=execSync('git show cca808c:src/domain/geo.ts',{cwd:new URL('..',import.meta.url),encoding:'utf8'}).split('\n').find(l=>l.startsWith('export const GEO_SUMMARY='))!;
 // Owner decision (13-14 Dec. 2026): the offers of /tarifs moved to PricingOffers (Monthly / Annual, the self-service watch);
 // the trial banner and its call to action stay exactly main's (the 20 Dec. 2026 demo button set aside as above).
 {const main=execSync('git show cca808c:src/components/PricingPage.tsx',{cwd:new URL('..',import.meta.url),encoding:'utf8'});const now=withoutWatch(await read('src/components/PricingPage.tsx'));
  const trial=(t:string)=>t.slice(t.indexOf('  <div className="pricing-trial">'),t.indexOf('  </div>\n',t.indexOf('<Link href={TRIAL_SIGNUP_HREF}'))+9);
  assert.ok(trial(main).length>200);assert.equal(trial(now),trial(main),'the trial banner');
  assert.match(now,/export const TRIAL_SIGNUP_HREF='\/#inscription';/);}
 for(const f of ['src/domain/geo.ts','src/components/DemoModeBanner.tsx']){
  const main=execSync(`git show cca808c:${f}`,{cwd:new URL('..',import.meta.url),encoding:'utf8'});
  assert.equal(withoutWatch(await read(f)),main,f);
 }

 // WEB-2.1 / 2.2 (owner decision): only the /a-propos wording about the demo and the score (and its date) changed. Every other page is main's text,
 // and the commercial lines of /a-propos (trial, prices, offers) are main's too.
 // Owner decision (1 nov. 2026): the contact address moved from the Gmail to contact@prospectos.fr everywhere; that change
 // alone is applied to main's text before comparing.
 {const main=execSync('git show cca808c:src/domain/seo-content.ts',{cwd:new URL('..',import.meta.url),encoding:'utf8'}).replaceAll('prospectos.contact@gmail.com','contact@prospectos.fr');const now=await read('src/domain/seo-content.ts');
  const ABOUT="slug:'a-propos'";
  // WEB-2.2: plus the closing call to action of /prospection-b2b ("score expliqué" → explained recommendation).
  // Owner decision (11 nov. 2026, SEO): the /tarifs title, description and date were rewritten; the prices they quote
  // still come from plans.ts. Those three lines alone are set aside before comparing.
  const tarifsSeo=(t:string)=>t.replace(/(slug:'tarifs',[\s\S]*?)updated:'[^']*',([\s\S]*?)title:[^\n]*\n\s*description:[^\n]*\n/,'$1TARIFS_SEO$2');
  // Owner decision (14 nov. 2026, SEO, option B): /logiciel-prospection-b2b rewritten (title, description, H1, content, FAQ,
  // date) and linked from /prospection-b2b — one sentence in its « Où intervient ProspectOS » callout and its related block.
  // That whole entry and those two lines alone are set aside before comparing; every other page stays main's text.
  // Owner decision (14 nov. 2026, /tarifs): the « Libre-service ou veille dédiée » section and two price questions added to
  // its FAQ (its date is already set aside with the title and description). Those lines alone are removed before comparing.
  const watch=(t:string)=>t.replace(/      \{h2:'Libre-service ou veille dédiée[\s\S]*?\n      \]\},\n/,'')
   // Owner request (5 Dec. 2026): the « Quelle différence avec Sales Navigator ? » question, set aside the same way.
   .replace(/      \{q:'(?:Quelle différence entre un abonnement et la veille dédiée|Comment est fixé le prix de la veille dédiée|Quelle différence avec Sales Navigator) \?'[^\n]*\n/g,'');
  const logiciel=(t:string)=>t.split("  {\n    slug:'logiciel-prospection-b2b'")[0]!
   .replace(/ Le fonctionnement du logiciel, ses sources officielles et son tarif sont détaillés sur la page \[logiciel de prospection B2B\]\(\/logiciel-prospection-b2b\)\./,'')
   .replace(/related:\['(?:logiciel-prospection-b2b','qualifier-un-prospect-b2b','lead-scoring'|qualifier-un-prospect-b2b','prioriser-liste-prospects','lead-scoring'),'prospection-ia'\]/,'RELATED_PROSPECTION_B2B');
  // Owner decision (18 nov. 2026, /prospection-agences-consultants): the page's frozen real counts (AGENCY_FIGURES, with their
  // date) and the trial length read from pricing.ts are declared at the top of the file; set aside before comparing.
  const agencies=(t:string)=>t.replace("import {BETA_OFFER} from './pricing.ts';\n",'').replace(/\/\/ Real counts quoted on \/prospection-agences-consultants[\s\S]*?const TRIAL_DAYS=BETA_OFFER\.trialDays;\n\n/,'');
  // Owner decision (14 Dec. 2026, positioning): the titles, H1 and first sentence of /prospection-b2b, /prospection-ia and
  // /lead-scoring, and the first sentence of /tarifs, carry the positioning sentence; reverted to main's text before comparing.
  const P='ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant.';
  const positioning=(t:string)=>t
   .replace("title:'Prospection B2B : appeler les bonnes entreprises au bon moment | ProspectOS',","title:'Prospection B2B : qualifier avant de contacter | ProspectOS',")
   .replace("h1:'Prospection B2B : appeler les bonnes entreprises au bon moment',","h1:'Prospection B2B : qualifier avant de contacter',")
   .replace(`intro:'${P} La plupart`,"intro:'La plupart")
   // Owner decision (19 Dec. 2026): the /prospection-ia title becomes « Prospection IA : qui appeler cette semaine et pourquoi | ProspectOS ».
   .replace("title:'Prospection IA : qui appeler cette semaine et pourquoi | ProspectOS',","title:'Prospection IA : l’IA sans supposition présentée comme fait | ProspectOS',")
   .replace("h1:'Prospection IA : savoir qui appeler cette semaine, sans supposition présentée comme fait',","h1:'Prospection IA : utiliser l’IA sans transformer une supposition en fait',")
   .replace("intro:'ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant ; l’IA n’intervient qu’ensuite, pour préparer un premier message. L’IA rend","intro:'L’IA rend")
   .replace("title:'Lead scoring explicable : un outil pour ordonner vos appels | ProspectOS',","title:'Lead scoring explicable : un score de priorité sourcé | ProspectOS',")
   .replace("h1:'Lead scoring explicable : un outil pour ordonner les entreprises à appeler, pas une probabilité de vente',","h1:'Lead scoring explicable : un score de priorité, pas une probabilité de vente',")
   .replace("intro:'Dans ProspectOS, la raison d’appeler vient d’un événement officiel (création, transfert de siège, reprise) ; le score sert seulement à ordonner ces entreprises. Un score","intro:'Un score")
   // Owner decision (26 Dec. 2026): the public demonstration shows fictional examples; /prospection-restaurants says so (its callout,
   // its closing call to action and its date).
   .replace("navLabel:'Prospecter des restaurants',\n    updated:'2026-12-26'","navLabel:'Prospecter des restaurants',\n    updated:'2026-10-06'")
   .replace('Les établissements qui y figurent sont des exemples fictifs : ils n’existent pas, et personne n’est à contacter. Les exemples de cette page utilisent aussi une entreprise fictive.','Les établissements qui y figurent sont des entreprises réelles dont les données publiques sont à vérifier : ce ne sont ni des clients, ni des partenaires de ProspectOS. Les exemples de cette page utilisent une entreprise TEST fictive.')
   // The same demonstration, on /lead-scoring, /qualifier-un-prospect-b2b and the software comparison: it shows no source link.
   .replace("chaque point du score renvoie à sa preuve.'","chaque point du score renvoie à sa preuve et à sa source.'")
   .replace("chaque critère avec son statut et sa preuve.'","chaque critère avec son statut, sa preuve et sa source.'")
   .replace('de parcourir des exemples fictifs et un score expliqué, sans créer de compte.','de parcourir des prospects de test, leurs sources et un score expliqué, sans créer de compte.')
   .replace("text:'Cinq exemples fictifs et leur analyse expliquée, accessibles sans compte.'","text:'Des établissements, leurs sources publiques et un score expliqué, accessibles sans compte.'")
   .replace(`intro:'${P} Commencez`,"intro:'ProspectOS vous aide à décider quelles entreprises contacter, pourquoi maintenant, et sur la base de quelles preuves. Commencez");
  // Owner decision (19 Dec. 2026): the two « Appels d’offres ouverts » lines are removed from the public pages (that block is
  // switched off in production); removed from main's text too before comparing.
  const tenders=(t:string)=>t.replace("          'Dans l’écran Recherche, le bloc « Appels d’offres ouverts » liste les marchés publics du BOAMP auxquels vous pouvez encore répondre, avec le mot-clé qui a fait ressortir chaque avis.',\n",'')
   .replace("          'Appel d’offres public (BOAMP) : un besoin décrit, avec une date limite. Bloc « Appels d’offres ouverts », par mots-clés et départements.',\n",'');
  const outside=(t:string)=>logiciel(tarifsSeo(watch(agencies(positioning(tenders(t))).split(ABOUT)[0]!))).replace(/cta:\{title:'Voir la méthode appliquée',text:'[^']*'\}/,'CTA');
  assert.equal(outside(now),outside(main),'seo-content.ts outside /a-propos and the /prospection-b2b call to action');
  const commercial=(t:string)=>t.split(ABOUT)[1]!.split('\n').filter(l=>/essai|€|_EUR|Solo|Pro |Équipe|tarifs|offre/.test(l)&&!/démonstration publique/.test(l));
  assert.deepEqual(commercial(now),commercial(main),'commercial lines of /a-propos');
  assert.ok(now.includes('Pour lancer de vraies recherches, l’essai gratuit dure 7 jours, sans carte bancaire, dans la limite des places ouvertes.'),'trial sentence of /a-propos');}
 for(const [lang,dict] of [['fr',fr],['en',en]] as const){
  const main=execSync(`git show cca808c:src/i18n/${lang}.ts`,{cwd:new URL('..',import.meta.url),encoding:'utf8'});
  for(const k of ['landing.trialCta','landing.trialSub','landing.trialFullSub','pricing.trialLimits','pricing.afterTrial','icp.demoAnalyzeNote','demoBanner.trial','demoBanner.full'] as const){
   // Owner rule (27 Dec. 2026): no long dash in our words; the trial button says the same thing without it.
   const line=main.split('\n').find(l=>l.startsWith(` '${k}':`))?.replace('essai gratuit — 7 jours','essai gratuit de 7 jours').replace('my free trial — 7 days','my free 7-day trial');
   if(line)assert.ok(line.includes(JSON.stringify((dict as Record<string,string>)[k]).slice(1,-1).replace(/\\'/g,"'"))||line.includes((dict as Record<string,string>)[k]),`${lang} ${k} identical to main`);
  }
 }
 const FREE=/essai gratuit|jours gratuit|gratuitement|free trial|free for 7|7-day trial|7 days/i;
 for(const k of Object.keys(fr).filter(k=>k.startsWith('today.')))assert.doesNotMatch(fr[k as keyof typeof fr],FREE,k);
});

// ------------------------------------------------------------ 12 isolation
// Self-Outreach (035) is now merged with its own dependencies and fragments of app/page.tsx: the ZF code itself still
// depends on none of it, and app/page.tsx is read without the known Self-Outreach fragments (tests/self-outreach-strip.ts).
test('12 — no Self-Outreach dependency or code',async()=>{
 for(const f of ['src/nba/today.ts','src/components/TodayPanel.tsx','src/ux/zero-friction.ts','src/ux/zf-session.ts','app/page.tsx','src/nba/api.ts'])
  assert.doesNotMatch(f==='app/page.tsx'?withoutSelfOutreach(await read(f)):await read(f),/self-outreach|nodemailer|imap|smtp/i,f);
});
