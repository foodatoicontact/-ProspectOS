// Trial PR (094, owner decisions of 20 Dec. 2026): verification at the fill with ONE run per project and ONE register limit
// shared by every caller; the town of the sentence fills the department only when it is unambiguous; Today says nothing
// about « aucune entreprise » before a target; « Pourquoi l'appeler » first on the record, never a person, never an
// excluded company; reprises and creations get their reason to call once the verification confirmed the event.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {phraseDepartment} from '../src/onboarding/phrase-place.ts';
import {trialBanner,fillState,type TrialStatus} from '../src/trial/model.ts';
import {createPace,readRegisterPaced,GATE_MAX_TRIES,type Gate} from '../src/autoverify/run.ts';
import {verifyTrialFill} from '../src/trial/verify.ts';
import {confirmedNotice,handleWhyCall} from '../src/whycall/api.ts';
import {leadFactsFrom} from '../src/transfer-origin/facts.ts';
import {leadOf} from '../src/ui/v2/today/model.ts';
import {leadItemsOf} from '../src/nba/api.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const NOW=Date.parse('2026-12-20T09:00:00Z');
const st=(o:Partial<TrialStatus>):TrialStatus=>({trial:true,trial_ends_at:new Date(NOW+5*86400_000).toISOString(),filled:20,departments:['75'],zone_notices:100,zone_read:95,...o});
const C=(nom:string,code:string,dep:string)=>({nom,code,codeDepartement:dep,codesPostaux:[],centre:null});
const COMMUNES=[C('Paris','75056','75'),C('Meaux','77284','77'),C('Saint-Denis','93066','93'),C('Saint-Denis','97411','974'),
 C('Valence','26362','26'),C('Valence','82186','82'),C('Le Mans','72181','72'),C('Toulouse','31555','31')];

test('town in the sentence — fills the department only when it names one place',()=>{
 assert.equal(phraseDepartment('Je vends des extincteurs à Paris',COMMUNES).department,'75');
 assert.equal(phraseDepartment('nettoyage de bureaux à Meaux et alentours',COMMUNES).department,'77');
 assert.equal(phraseDepartment('plombier au Mans',COMMUNES).department,'72');
 assert.equal(phraseDepartment('courtier dans le 31',COMMUNES).department,'31');
 // Homonyms in different departments: nothing is filled, never a guess.
 for(const t of ['agence web à Saint-Denis','électricien à Valence']){const r=phraseDepartment(t,COMMUNES);assert.equal(r.department,null,t);assert.equal(r.ambiguous,true,t)}
 // A region alone fills nothing; no place, nothing.
 assert.equal(phraseDepartment('Je vends des extincteurs en Île-de-France',COMMUNES).department,null);
 assert.equal(phraseDepartment('Je vends des extincteurs',COMMUNES).department,null);
});

test('Today before a target — never « aucune entreprise », never « Voici les entreprises »',()=>{
 const s=st({has_profile:false,filled:0,zone_notices:0,zone_read:0});
 assert.equal(fillState(s,['75']),'no_target');
 const b=trialBanner(s,['75'],NOW)!;
 assert.doesNotMatch(`${b.body} ${b.fill_text??''}`,/Aucune entreprise|Voici les entreprises/);
});

test('verification in progress / left for tonight — true texts, the screen reloads itself while it runs',()=>{
 const run=st({to_verify:20,verified:0,verify:{running:true,finished_at:null,remaining:20}});
 const b=trialBanner(run,['75'],NOW)!;
 assert.equal(b.fill,'verifying');assert.equal((b as any).refresh,true);
 assert.match(b.fill_text!,/Nous vérifions 20 entreprises de votre zone dans les registres officiels/);
 assert.doesNotMatch(b.body,/Voici les entreprises/,'never above an empty screen');
 const later=trialBanner(st({to_verify:18,verified:0,verify:{running:false,finished_at:'2026-12-20T08:59:00Z',remaining:18}}),['75'],NOW)!;
 assert.equal(later.fill,'verify_tonight');
 // Owner decision (21 Dec. 2026): some will be set aside (opposition…): never promise that they will all appear.
 assert.match(later.fill_text!,/la vérification reprend cette nuit ; celles qui peuvent être contactées apparaîtront ici demain matin\./);
 const one=trialBanner(st({to_verify:1,verified:0,verify:{running:false,finished_at:'2026-12-20T08:59:00Z',remaining:1}}),['75'],NOW)!;
 assert.match(one.fill_text!,/si elle peut être contactée, elle apparaîtra ici demain matin\./);
 assert.doesNotMatch(later.fill_text!+one.fill_text!,/nuit, elles? apparaîtr/,'no unconditional promise');
 const done=trialBanner(st({to_verify:0,verified:20,verify:{running:false,finished_at:'2026-12-20T08:59:00Z',remaining:0}}),['75'],NOW)!;
 assert.match(done.body,/^Voici les entreprises de votre zone à appeler/);
 assert.equal(read('../src/ui/v2/today/TrialBanner.tsx').includes('REFRESH_MAX'),true,'the reload is bounded');
});

test('« Collez l’adresse de votre site » only without a target (hidden once the target is saved)',()=>{
 const t=read('../src/ui/v2/today/TodayV2.tsx');
 assert.match(t,/hasTarget===false/);
 assert.doesNotMatch(t,/hasTarget\?null:/);
});

test('the welcome count is the one of « Votre cible » (profile activities and events), not all activities',()=>{
 const a=read('../src/onboarding/api.ts');
 assert.match(a,/previewNaf\(trade,keys,'all'\)/);
});

// A shared gate as the database implements it: N reads per second for EVERY caller together.
function sharedGate(perSecond:number,clock:{t:number}){const used=new Map<number,number>();
 const gate:Gate=async()=>{const w=Math.floor(clock.t/1000);const n=(used.get(w)??0)+1;if(n<=perSecond){used.set(w,n);return 0}return 1000-(clock.t%1000)||1};
 return {gate,used}}

test('ONE register limit shared by every caller — two trials and the night never exceed 5 reads a second together',async()=>{
 const clock={t:0};const {gate,used}=sharedGate(5,clock);
 const wait=async(ms:number)=>{clock.t+=ms};
 const ok=(async()=>({siren:'123456789'})) as any;
 const fetchOk=async()=>new Response(JSON.stringify({results:[{siren:'123456789',nom_complet:'X',activite_principale:'56.10A',etat_administratif:'A',
  nature_juridique:'5710',siege:{code_postal:'75001',libelle_commune:'PARIS',departement:'75',activite_principale:'56.10A',etat_administratif:'A'},matching_etablissements:[]}],total_results:1}),{status:200});
 void ok;
 const paces=[0,1,2].map(()=>createPace({wait,now:()=>clock.t,gate}));
 for(let i=0;i<6;i++)for(const p of paces)await readRegisterPaced('123456789',fetchOk as any,p).catch(()=>null);
 for(const [,n] of used)assert.ok(n<=5,`${n} reads in one second`);
 assert.ok(paces.reduce((a,p)=>a+p.sent,0)>=18);
});

test('a gate that never frees past the deadline → « registre indisponible », never a read beyond the limit',async()=>{
 let t=0;const p=createPace({wait:async ms=>{t+=ms},now:()=>t,deadline:3000,gate:async()=>1000});
 let reads=0;
 await assert.rejects(readRegisterPaced('123456789',(async()=>{reads++;return new Response('{}')}) as any,p),/PUBLIC_RECORDS_UNAVAILABLE/);
 assert.equal(reads,0);assert.ok(GATE_MAX_TRIES>0);
});

test('ONE verification at a time per project — a second click does not read anything',async()=>{
 let selects=0;
 const db:any={rpc:async(name:string)=>name==='claim_trial_verify'?{data:false,error:null}:{data:null,error:null},
  from:()=>{selects++;return {}}};
 const r=await verifyTrialFill(db,'00000000-0000-4000-8000-000000000001');
 assert.equal(r.claimed,false);assert.equal(r.checked,0);assert.equal(selects,0);
 assert.match(read('../db/migrations/094_trial_verify.sql'),/started_at<now\(\)-interval '3 minutes'/);
});

// « Pourquoi l'appeler »
const S=(id:string,n:string,at:string)=>({id,source_url:`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${n}`,event_date:at,published_at:at});
test('« Pourquoi l’appeler » — only an event the verification confirmed, the latest review decides',()=>{
 const sigs=[S('a','A202612010001','2026-12-01'),S('b','B202612100002','2026-12-10')];
 assert.equal(confirmedNotice(sigs,[]),null);
 assert.equal(confirmedNotice(sigs,[{signal_id:'b',action:'CONFIRMED',seq:1,registry:{event:'REPRISE'}},{signal_id:'b',action:'REVOKED',seq:2,registry:null}]),null);
 const f=confirmedNotice(sigs,[{signal_id:'a',action:'CONFIRMED',seq:1,registry:{event:'CREATION'}},{signal_id:'b',action:'CONFIRMED',seq:3,registry:{event:'REPRISE'}}])!;
 assert.equal(f.signal.id,'b');assert.equal(f.event,'REPRISE');
 assert.equal(confirmedNotice(sigs,[{signal_id:'a',action:'CONFIRMED',seq:1,registry:{event:'inconnu'}}]),null,'an unknown event is never said');
});

function whyDb(o:{exclusion?:string|null;reviews?:any[];evidence?:any[]}){
 const rows:Record<string,any>={
  prospects:{data:{id:P,project_id:PJ,registry_exclusion:o.exclusion??null},error:null},
  signals:{data:[S('s1','B202612100002','2026-12-10')],error:null},
  notice_reviews:{data:o.reviews??[{signal_id:'s1',prospect_id:P,action:'CONFIRMED',seq:1,registry:{event:'REPRISE'},notice:{source_url:S('s1','B202612100002','x').source_url}}],error:null},
  evidence:{data:o.evidence??[{prospect_id:P,excerpt:'Registre national des entreprises — SIREN 123456789 — activité principale (code NAF) : 56.10A — cible : restaurants.',source_url:'https://annuaire-entreprises.data.gouv.fr/entreprise/123456789',created_at:'2026-12-11T06:03:00Z'},
   {prospect_id:P,excerpt:'Annonce officielle BODACC du 10/12/2026 — adresse : 75011 Paris — dans la zone enregistrée du projet.',source_url:S('s1','B202612100002','x').source_url,created_at:'2026-12-11T06:03:00Z'}],error:null},
  watch_profiles:{data:[{project_id:PJ,trade_key:'securite-incendie'}],error:null}};
 const q=(t:string)=>{const b:any={select:()=>b,eq:()=>b,in:()=>b,limit:()=>b,order:()=>b,maybeSingle:async()=>rows[t],then:(r:any)=>r(rows[t]??{data:[],error:null})};return b};
 return {from:q,rpc:async()=>({data:{},error:null})} as any;
}
const P='11111111-1111-4111-8111-111111111111',PJ='22222222-2222-4222-8222-222222222222';
const json=(d:unknown,s=200)=>new Response(JSON.stringify(d),{status:s});
const get=(db:any)=>handleWhyCall(new Request('https://x/api/v1/prospects/'+P+'/why-call'),['prospects',P,'why-call'],db,json).then(r=>r!.json());

test('« Pourquoi l’appeler » — event, date, source and the trade’s reason; exactly these fields, never a person',async()=>{
 const {why}=await get(whyDb({}));
 // Owner request (27 Dec. 2026): « annoncé il y a 9 jours » — the age of the notice on the day of the visit, in Paris; the exact date stays.
 assert.deepEqual(Object.keys(why).sort(),['activity','date','days','event','move','source_url','verified','why_now']);
 assert.equal((await handleWhyCall(new Request('https://x'),['prospects',P,'why-call'],whyDb({}),json,new Date('2026-12-18T23:30:00Z')).then(r=>r!.json())).why.days,9);
 assert.equal(why.event,'Reprise d’un fonds (repreneur)');
 assert.equal(why.date,'10 décembre 2026');
 assert.match(why.source_url,/^https:\/\/www\.bodacc\.fr\//);
 assert.match(why.why_now,/^Elle vient de reprendre un fonds de commerce/);
 assert.match(why.verified,/^Vérifiée dans les registres officiels le 11 décembre 2026/);
 assert.doesNotMatch(JSON.stringify(why),/dirigeant|président|gérant|nom_complet|prenom/i);
});

test('« Pourquoi l’appeler » — nothing at all for an excluded company (opposed, sole trader, ceased, unknown)',async()=>{
 for(const x of ['OPPOSED','SOLE_TRADER','CEASED','UNKNOWN_STATUS'])assert.deepEqual(await get(whyDb({exclusion:x})),{why:null,reason:'excluded'});
 assert.deepEqual(await get(whyDb({reviews:[]})),{why:null,reason:'not_verified'});
});

test('the block is the first section of the record, live mode only, and has no person field',()=>{
 const r=read('../src/ui/v2/prospects/ProspectsV2.tsx');
 assert.ok(r.indexOf('{r.whyCall}')>0&&r.indexOf('{r.whyCall}')<r.indexOf('id="pos-prec-situation"'));
 const b=read('../src/ui/v2/prospects/WhyCallBlock.tsx');
 assert.match(b,/export type WhyCall=\{event:string;date:string\|null;days:number\|null;source_url:string;why_now:string\|null;activity:string\|null;move:string\|null;verified:string\|null\}/);
 assert.match(read('../app/page.tsx'),/whyCall:mode==='live'\?<v2\.WhyCallBlock/);
});

// Bug of 21 Dec. 2026: the page recreates `api` on every render; with `api` in the effect deps the block reset and refetched
// endlessly, and the record never showed « Pourquoi l'appeler ». The effect must depend on the record and the locale only.
test('the block fetches once per record: its effect does not depend on the page api function',()=>{
 const b=read('../src/ui/v2/prospects/WhyCallBlock.tsx');
 const deps=[...b.matchAll(/\},\[([^\]]*)\]\);/g)].map(m=>m[1].replace(/\s/g,''));
 // The second effect hands what was read to the record's fold: it never fetches (tell is the record's own stable setter).
 assert.deepEqual(deps,['prospectId,locale','w,tell']);assert.match(b,/useEffect\(\(\)=>\{tell\?\.\(w&&w!=='excluded'\?factsOf\(w\):\[\]\)\},\[w,tell\]\)/);
 assert.match(b,/apiRef\.current\(`prospects\/\$\{prospectId\}\/why-call`\)/);
});

// Today: reprises and creations get the reason to call once the verification confirmed THAT event.
const row=(type:string,lead:any)=>({id:'r1',prospect_id:P,project_id:PJ,primary_kind:'signal',primary_signal_type:type,signal_age_days:4,prospects:{name:'EXEMPLE'},
 explanation:{why_now:[{kind:'fact',text:'x',refs:[{kind:'signal',id:'s1',source_url:S('s1','B202612100002','x').source_url}]}]},lead}) as any;
test('Today — a confirmed repreneur or creation gets its reason to call; a seller or an unverified notice does not',()=>{
 const rep=leadOf(row('REPRISE_FONDS',{naf:'56.10A',trade_key:'securite-incendie',verified_at:'2026-12-11T06:03:00Z',event:'REPRISE'}),'fr')!;
 assert.equal(rep.event,'Reprise d’un fonds (repreneur)');assert.match(rep.whyNow!,/^Elle vient de reprendre un fonds de commerce/);
 assert.equal(leadOf(row('REPRISE_FONDS',{naf:null,trade_key:'securite-incendie',verified_at:'2026-12-11T06:03:00Z',event:'CEDANT'}),'fr'),null,'a seller is never said to have bought');
 assert.equal(leadOf(row('REPRISE_FONDS',{naf:null,trade_key:'securite-incendie',verified_at:null,event:null}),'fr'),null);
 const cre=leadOf(row('NEW_LOCATION',{naf:null,trade_key:'securite-incendie',verified_at:'2026-12-11T06:03:00Z',event:'CREATION'}),'fr')!;
 assert.match(cre.whyNow!,/^Elle vient d’être créée/);
 assert.equal(leadItemsOf([row('REPRISE_FONDS',undefined),row('NEW_LOCATION',undefined),row('EXPANSION',undefined)]).length,2);
 // The event comes from the LATEST review of that very notice.
 const url=S('s1','B202612100002','x').source_url;
 const f=leadFactsFrom([{key:'k',prospect_id:P,project_id:PJ,notice_id:'B202612100002'}],[],new Map([[PJ,'securite-incendie']]),
  // A revocation is written by the database without the notice (075, 080), only its signal.
  [{prospect_id:P,signal_id:'s1',action:'CONFIRMED',seq:1,notice:{source_url:url},registry:{event:'REPRISE'}},{prospect_id:P,signal_id:'s1',action:'REVOKED',seq:2,notice:null,registry:null}]);
 assert.equal(f.k!.event,undefined,'« Pas pertinent » wins over the earlier confirmation');
 const g=leadFactsFrom([{key:'k',prospect_id:P,project_id:PJ,notice_id:'B202612100002'}],[],new Map([[PJ,'securite-incendie']]),
  [{prospect_id:P,signal_id:'s1',action:'CONFIRMED',seq:1,notice:{source_url:url},registry:{event:'REPRISE'}},{prospect_id:P,signal_id:'other',action:'REVOKED',seq:2,notice:null,registry:null}]);
 assert.equal(g.k!.event,'REPRISE','another notice of the company revoked: this one stands');
});

test('trial-clock.sql — refuses any organisation without the « Compte de test » mark, runs only through a runner',()=>{
 const s=read('../scripts/test/trial-clock.sql');
 assert.match(s,/if not exists\(select 1 from prospectos_private\.test_accounts t where t\.organization_id=org\) then\s+raise exception/);
 assert.match(s,/e\.plan<>'BETA'/);
 assert.match(s,/NEVER run by hand: only through the\s+-- production « script de données » runner/);
 assert.doesNotMatch(s,/delete from|truncate|drop /i);
});

// Owner decision (20 Dec. 2026): EVERY background read of the register — trial verification, nightly enrichment, any
// future runner — takes the common limit; together never more than 6 a second.
import {enrichCompanies,REGISTER_MAX_PER_SECOND} from '../src/collect/run.ts';
test('night enrichment + trial verification at the same time: never more than 6 register reads a second together',async()=>{
 assert.equal(REGISTER_MAX_PER_SECOND,6);
 const clock={t:0};const used=new Map<number,number>();const reads:number[]=[];
 // The database's rule: grant while fewer than min(max,6) were granted in the current second.
 const take=(max:number)=>{const w=Math.floor(clock.t/1000);const n=used.get(w)??0;if(n<Math.min(max,6)){used.set(w,n+1);return 0}return 1000-(clock.t%1000)||1};
 const sleep=async(ms:number)=>{clock.t+=ms};
 const sirens=Array.from({length:40},(_,i)=>String(100000000+i));
 const rpc=async(name:string,args:any)=>name==='take_register_read'?take(args.p_max):name==='sirens_to_enrich'?(args.p_kinds[0]==='CREATION'?sirens:[]):null;
 const fetchJson=async()=>{reads.push(clock.t);clock.t+=20;return {results:[]}};
 const night=enrichCompanies(rpc as any,fetchJson as any,{enrich:{departments:['75'],kinds:['CREATION'] as any,since:'2026-11-20',limit:40},deadline:600000,now:()=>clock.t,sleep},{enriched:0,enrichFailed:0});
 const trial=createPace({wait:sleep,now:()=>clock.t,gate:async()=>take(5)});
 const trialReads=(async()=>{for(let i=0;i<15;i++)await readRegisterPaced('123456789',(async()=>{reads.push(clock.t);return new Response(JSON.stringify({results:[]}))}) as any,trial).catch(()=>null)})();
 await Promise.all([night,trialReads]);
 assert.ok(reads.length>=40,'both ran');
 // The database grants at most 6 a second (the common window), and EVERY read was granted first: no reader bypasses it.
 for(const [s,n] of used)assert.ok(n<=6,`${n} reads granted in second ${s}`);
 const granted=[...used.values()].reduce((a,n)=>a+n,0);
 assert.ok(granted>=reads.length,`${reads.length} reads for ${granted} grants: a reader went around the common limit`);
});

test('the night pass stops cleanly when the common limit stays closed — rows already read are kept',async()=>{
 let t=0;const saved:unknown[]=[];let calls=0;
 const rpc=async(name:string,args:any)=>{if(name==='take_register_read')return calls++<3?0:1000;if(name==='sirens_to_enrich')return ['111111111','222222222','333333333','444444444','555555555'];if(name==='upsert_company_cache')saved.push(...args.p_rows);return null};
 const fetchJson=async()=>({results:[{siren:'111111111',nom_complet:'X',activite_principale:'56.10A',etat_administratif:'A',nature_juridique:'5710',siege:{departement:'75',libelle_commune:'PARIS',code_postal:'75001'}}]});
 const report={enriched:0,enrichFailed:0};
 await enrichCompanies(rpc as any,fetchJson as any,{enrich:{departments:['75'],kinds:['CREATION'] as any,since:'2026-11-20',limit:5},deadline:8000,now:()=>t,sleep:async ms=>{t+=ms}},report);
 assert.ok(report.enriched+report.enrichFailed<=3,'no read once the limit is closed');
 assert.equal(saved.length,report.enriched,'what was read is saved');
});
