// Demo link « Aujourd'hui » (migration 087, owner decisions of 13 Dec. 2026): the page says what the Today screen says, with
// the SAME formatter as the card and the morning email (« A transféré son siège de X à Y »); it has no form, no script, no
// export; its one button is « Recevoir cette liste chaque lundi » (a path of this site only); it is noindex; a revoked link
// shows « Lien expiré ou invalide » at once (read from the database on every load, never cached); link-preview robots of
// LinkedIn, WhatsApp, Slack and the other messaging apps never count as an opening.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {demoTodayView as viewAt} from '../src/demo-share/today.ts';
import {renderDemoTodayPage,demoTodayCtaPath,deadlineText,DEMO_TODAY_CTA_DEFAULT} from '../src/demo-share/today-page.ts';
import {renderDemoUnavailable} from '../src/demo-share/page.ts';
import {isPreviewBot} from '../src/demo-share/bots.ts';
import {todayV2} from '../src/ui/v2/today/model.ts';
import {leadLines,leadText} from '../src/transfer-origin/lead.ts';
import {attachTransfers,attachLeadFacts,leadItemsOf} from '../src/nba/api.ts';
import {readLeadFacts} from '../src/transfer-origin/facts.ts';

// Owner decision (23 Dec. 2026): the age is the one of the day the link is opened (tests/age-at-opening.test.ts). These tests
// open it the day the rows were computed.
const demoTodayView=(raw:unknown,now=new Date('2026-12-13T09:00:00Z'))=>viewAt(raw,now);
const P='07f01451-0000-4000-8000-000000000077';
const url=(n:string)=>`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${n}`;
const row=(id:string,name:string,notice:string,o:{action?:string;rule?:string;state?:string;siren?:string|null;unknown?:boolean}={})=>({id,project_id:P,prospect_id:`p-${id}`,
 recommended_action:o.action??'CONTACT',rule:o.rule??'CONTACT_RULE',state:'PENDING',opportunity_score:80,fit_score:70,fit_basis:'verified',intent_score:60,timing_score:60,
 freshness_score:60,evidence_quality_score:60,primary_kind:'signal',primary_signal_type:'TRANSFERT_SIEGE',primary_evidence_status:'VERIFIED',signal_age_days:3,
 primary_detail:{place:'77 · Serris',geo_relevance:'MATCH'},scores:{fit:{profile:o.unknown?{state:'UNKNOWN',supporting:[],missing:['Activité dans vos cibles']}:{state:'SUFFICIENT',supporting:['Dans votre zone'],missing:[]}}},
 explanation:{why_this_account:[],why_now:[{kind:'fact',text:'Transfert',refs:[{kind:'signal',source_url:url(notice)}]}],why_this_action:[],inferred:[],unknown:[]},
 computed_at:'2026-12-13T08:00:00Z',prospects:{name,siren:o.siren===undefined?'known':o.siren}});
const RAW={project:{name:'Démo incendie 77'},expires_at:'2026-12-21T09:00:00Z',trade_key:'securite-incendie',
 rows:[row('a','LTG SUPPLY','B2026000001'),row('b','SECONDE SAS','B2026000002',{action:'WATCH',rule:'WATCH_RULE',unknown:true}),row('c','EN VEILLE SAS','B2026000003',{rule:'ADMIN_MOVE'}),
  row('d','INCONNUE','B2026000004',{siren:null})],
 evidence:[{prospect_id:'p-a',excerpt:'activité principale (code NAF) : 56.10A — Restauration',source_url:url('B2026000001'),created_at:'2026-12-10T07:00:00Z'}],
 transfers:{B2026000001:{status:'FOUND',former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Serris',postal_code:'77700',department:'77'}},
  B2026000002:{status:'NOT_FOUND',former:null,new:{commune:'Meaux',postal_code:'77100',department:'77'}},B2026000003:{bogus:true}},
 tenders:null};

test('the cards say what Today says — three sections, the companies to identify counted, never listed',()=>{
 const v=demoTodayView(RAW)!;
 assert.ok(v);
 assert.deepEqual(v.contact.map(c=>c.name),['LTG SUPPLY']);
 assert.deepEqual(v.confirm.map(c=>c.name),['SECONDE SAS']);
 assert.deepEqual(v.watch.map(c=>c.name),['EN VEILLE SAS']);
 assert.equal(v.identify,1);
 assert.equal(v.contact[0]!.url,url('B2026000001'));
 assert.equal(v.contact[0]!.lead!.move,'A transféré son siège de Drancy (93) à Serris (77) · il y a 3 jours');
 assert.equal(demoTodayView({nope:1}),null,'an unexpected answer is « Lien expiré ou invalide », never a broken page');
});

test('SAME formatter as the Today card and the morning email — identical lines for the same lead',async()=>{
 const v=demoTodayView(RAW)!;
 // The Today card: the app's own path (transfer_origins + readLeadFacts as the member), then todayV2.
 const db={from:(t:string)=>{const q:any={select:()=>q,in:()=>q,eq:()=>q,then:(r:any)=>r(t==='evidence'?{data:RAW.evidence,error:null}:{data:[{project_id:P,trade_key:'securite-incendie'}],error:null})};return q}};
 const app=attachLeadFacts(attachTransfers(RAW.rows as any[],RAW.transfers as any),await readLeadFacts(db,leadItemsOf(RAW.rows as any[])));
 const card=todayV2(app as any,'fr').cards.find(c=>c.name==='LTG SUPPLY')!;
 assert.deepEqual(v.contact[0]!.lead,card.lead);
 // The email: the same facts through leadLines / leadText.
 const email=leadText(leadLines({name:'LTG SUPPLY',eventLabel:card.lead!.event,naf:'56.10A',move:RAW.transfers.B2026000001 as any,ageDays:3,
  tradeKey:'securite-incendie',eventKey:'TRANSFERT',verifiedAt:'2026-12-10T07:00:00Z'}));
 const page=renderDemoTodayPage(v,{now:Date.parse('2026-12-13T09:00:00Z')});
 for(const line of email.slice(1))assert.ok(page.includes(line.replace(/’/g,'’')),line);
 assert.match(page,/A transféré son siège de Drancy \(93\) à Serris \(77\)/);
 assert.ok(card.lead!.verified&&page.includes(card.lead!.verified));
});

test('the page: no form, no script, no export, one button « Recevoir cette liste chaque lundi », noindex, « à confirmer »',()=>{
 const page=renderDemoTodayPage(demoTodayView(RAW)!,{author:'Kevin'});
 assert.doesNotMatch(page,/<form|<script|<input|<button|onclick/i);
 assert.doesNotMatch(page,/csv|\.pdf|télécharger|exporter|download/i);
 assert.doesNotMatch(page,/Créer mon compte et garder ces résultats|prospectos-demo-claim/);
 assert.match(page,/<a href="\/demande-veille" data-testid="demo-today-cta">Recevoir cette liste chaque lundi<\/a>/);
 assert.match(page,/<meta name="robots" content="noindex,nofollow,noarchive">/);
 assert.match(page,/1 à contacter<\/span><span class="chip v">1 à confirmer<\/span><span class="chip w">1 en veille/);
 assert.doesNotMatch(page,/à vérifier/i);
 assert.doesNotMatch(page,/[\w.-]+@[\w-]+\.[a-z]|tel:|mailto:/i,'no e-mail, no phone');
 assert.match(page,/1 entreprise à identifier/);
 assert.doesNotMatch(page,/INCONNUE/,'a company to identify is counted, never named');
});

test('the button goes to a path of this site only (DEMO_TODAY_CTA_PATH), the request form otherwise',()=>{
 assert.equal(DEMO_TODAY_CTA_DEFAULT,'/demande-veille');
 assert.equal(demoTodayCtaPath({}),'/demande-veille');
 assert.equal(demoTodayCtaPath({DEMO_TODAY_CTA_PATH:'/veille-entreprises#souscrire'}),'/veille-entreprises#souscrire');
 for(const bad of ['https://evil.example','//evil.example','/x"><script>','javascript:alert(1)','/a b'])assert.equal(demoTodayCtaPath({DEMO_TODAY_CTA_PATH:bad}),'/demande-veille',bad);
});

test('public tenders: shown only when given, with the DILA mention, the zone and the folded neighbours',()=>{
 const notice=(id:string,deps:string[])=>({idweb:id,title:`Vérification des extincteurs ${id}`,buyer_org:'Commune de Serris',published_on:'2026-12-10',deadline:'2027-01-15T12:00:00Z',
  departments:deps,place_known:deps.length>0,exec_places:[],pub_departments:['77'],contract_types:['SERVICES'],corps:[],lots:[],source_url:`https://www.boamp.fr/avis/detail/${id}`,rectified:false});
 const v=demoTodayView({...RAW,tenders:{supported:true,needs_corps:false,trade:'securite-incendie',notices:[notice('26-1',['77'])],neighbours:[notice('26-2',['93'])]}})!;
 const page=renderDemoTodayPage(v,{now:Date.parse('2026-12-13T09:00:00Z')});
 assert.match(page,/Marchés publics ouverts <small>· 1<\/small>/);
 assert.match(page,/Source : BOAMP – DILA, avis publié le 10\/12\/2026/);
 assert.match(page,/<details><summary>Départements voisins · 1<\/summary>/);
 assert.equal(deadlineText('2027-01-15T12:00:00Z',Date.parse('2026-12-13T09:00:00Z')),'Réponse avant le 15 janvier · dans 34 jours');
 // The Today block's own words: the same sentence in src/ui/v2/today/TendersBlock.tsx.
 const words='`Réponse avant le ${frDay(iso)} · ${n===0?\'aujourd’hui\':n===1?\'demain\':`dans ${n} jours`}`';
 assert.ok(readFileSync(new URL('../src/ui/v2/today/TendersBlock.tsx',import.meta.url),'utf8').includes(words));
 assert.ok(readFileSync(new URL('../src/demo-share/today-page.ts',import.meta.url),'utf8').includes(words));
 assert.doesNotMatch(renderDemoTodayPage(demoTodayView(RAW)!),/Marchés publics/,'switch off: no tender section');
});

test('link-preview robots never count as an opening — real user agents of LinkedIn, WhatsApp, Slack and messaging apps',()=>{
 const robots=[
  'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
  'WhatsApp/2.23.20.0 A','WhatsApp/2.2350.52 i',
  'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)','Slack-ImgProxy (+https://api.slack.com/robots)',
  'TelegramBot (like TwitterBot)','Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)','meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
  'Mozilla/5.0 (Windows NT 6.1; WOW64) SkypeUriPreview Preview/0.5 skype-url-preview@microsoft.com',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.114 Safari/537.36 Edg/91.0.864.54 TeamsBot',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  'Twitterbot/1.0','Mozilla/5.0 (compatible; Google-InspectionTool/1.0)','Mastodon/4.2.0 (http.rb/5.1.1; +https://mastodon.social/)','',
 ];
 for(const ua of robots)assert.equal(isPreviewBot(ua),true,ua||'(no user agent)');
 for(const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.29.6360'])
  assert.equal(isPreviewBot(ua),false,`a person: ${ua}`);
});

test('revocation shows « Lien expiré ou invalide » at once: read on every load, never cached; HEAD counts nothing',()=>{
 const route=readFileSync(new URL('../app/d/[token]/route.ts',import.meta.url),'utf8');
 assert.match(route,/export const dynamic='force-dynamic'/);
 assert.match(route,/'cache-control':'private, no-store'/);
 assert.doesNotMatch(route,/unstable_cache|'use cache'|revalidate|cacheLife/);
 const get=route.slice(route.indexOf('export async function GET'),route.indexOf('export async function HEAD'));
 assert.ok(get.indexOf("rpc('read_demo_today'")>0&&get.indexOf("rpc('read_demo_today'")<get.indexOf("rpc('read_demo_share'"),'the today link is read first, on every load');
 assert.ok(get.indexOf('isPreviewBot(')<get.indexOf("rpc('record_demo_share_view'"),'robots are filtered before an opening is recorded');
 assert.doesNotMatch(route.slice(route.indexOf('export async function HEAD')),/rpc\(/);
 assert.match(renderDemoUnavailable('invalid'),/Lien expiré ou invalide/);
});

// Owner decision (13 Dec. 2026): the fixed "Recevoir cette liste chaque lundi" bar must never cover the end of the last card
// or of the tenders, including on iPhones with a home bar. The page's bottom space follows the same safe area as the bar
// and stays larger than the bar itself (50 px button + 2×10 px padding + note line + 6 px margin ≈ 95 px, up to ~110 px
// when the note wraps at 360 px), so ~40 px of air remain whatever the device.
test('the bottom bar never covers the last content: bottom space includes the iPhone safe area', () => {
 const css=readFileSync(new URL('../src/demo-share/page.ts',import.meta.url),'utf8');
 const wrap=/\.wrap\{[^}]*padding:0 16px calc\((\d+)px \+ env\(safe-area-inset-bottom\)\)\}/.exec(css);
 assert.ok(wrap,'the page bottom space adds env(safe-area-inset-bottom)');
 assert.ok(Number(wrap[1])>=150,'at least 150 px above the safe area');
 assert.match(css,/\.cta\{position:fixed;[^}]*padding:10px 16px calc\(10px \+ env\(safe-area-inset-bottom\)\)\}/,'the bar itself sits above the home bar');
 assert.match(css,/viewport-fit=cover/,'the safe area is exposed to the page');
});

// Owner decision (19 Dec. 2026): a generic example demo (agence IA, shown by a partner to its network) never says
// « préparée pour vous »; every other trade keeps the personal banner.
test('banner: generic example for agence-ia, personal for the other trades',()=>{
 const ia=renderDemoTodayPage(demoTodayView({...RAW,trade_key:'agence-ia',project:{name:'Démo, Agence IA, Paris et petite couronne'}})!,{author:'Kevin'});
 assert.match(ia,/<div class="by">Exemple de démo ProspectOS pour une agence IA<\/div>/);
 assert.doesNotMatch(ia,/préparée pour vous/);
 const fire=renderDemoTodayPage(demoTodayView(RAW)!,{author:'Kevin'});
 assert.match(fire,/Démo préparée pour vous par <b>Kevin<\/b>, ProspectOS/);
});

// Owner decision (20 Dec. 2026): the generic banner belongs to the generic demo project only; a personal demo of the
// same trade keeps the personal banner.
test('banner: a personal demo of the agence-ia trade keeps « préparée pour vous »',()=>{
 const n=renderDemoTodayPage(demoTodayView({...RAW,trade_key:'agence-ia',project:{name:'Démo, Outils internes et applis web, Normandie'}})!,{author:'Kevin'});
 assert.match(n,/<div class="by">Démo préparée pour vous par <b>Kevin<\/b>, ProspectOS<\/div>/);
 assert.doesNotMatch(n,/Exemple de démo/);
});
