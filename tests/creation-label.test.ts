// Owner decision (27 Dec. 2026). « Nouvelle implantation » becomes « Création annoncée il y a X jours », with the trade's reason,
// ONLY when the source is an official creation notice. When the information comes from a website, « Création » is never said:
// the text keeps saying what the page announces. One test per case, on every screen, in the recap and on the demo links.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isCreationNotice} from '../src/domain/creation-notice.ts';
import {heroView} from '../src/ux/cockpit-view.ts';
import {asCreation,unnamed} from '../src/nba/creation-rows.ts';
import {buildOpportunity,classifySignal,type NbaSignal} from '../src/nba/engine.ts';
import {entryOf} from '../src/nba/registry.ts';
import {handleNextBestActions} from '../src/nba/api.ts';
import {cardOf} from '../src/nba/today.ts';
import {leadOf,v2CardOf} from '../src/ui/v2/today/model.ts';
import {confirmedSince} from '../src/ui/v2/fresh.ts';
import {demoTodayView} from '../src/demo-share/today.ts';
import {demoEventOf,demoCompanies,DemoViewSchema} from '../src/demo-share/view.ts';
import {digestEmail,type DigestSignal} from '../src/digest/morning.ts';
import {withLeads} from '../src/digest/send.ts';
import {TABLE} from '../src/onboarding/target-table.ts';

const NOW=new Date('2026-12-27T10:00:00Z');
const NOTICE='https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A202600011111',PAGE='https://exemple-fictif.fr/actualites/creation';
const PROJECT='11111111-1111-4111-8111-111111111111',PROSPECT='22222222-2222-4222-8222-222222222222',SIGNAL='33333333-3333-4333-8333-333333333333';
const COLLECTED='Création d’entreprise publiée au BODACC';
const signal=(o:Partial<NbaSignal>={}):NbaSignal=>({id:SIGNAL,signal_type:'new_site',source_type:'legal_announcement',status:'PENDING_REVIEW',title:COLLECTED,excerpt:'commerce de détail',
 source_url:NOTICE,source_domain:'www.bodacc.fr',confidence:1,event_date:null,published_at:'2026-12-24T00:00:00Z',observed_at:'2026-12-24T08:00:00Z',matched_terms:[],provider:'bodacc',raw_metadata:{},...o} as unknown as NbaSignal);
// A page of a website whose words look like a creation: its title even starts with the word.
const page=(o:Partial<NbaSignal>={})=>signal({source_type:'official_website',provider:'site',source_url:PAGE,source_domain:'exemple-fictif.fr',title:'Création de notre nouvelle agence',
 excerpt:'Nous ouvrons une nouvelle agence à Toulouse.',...o} as Partial<NbaSignal>);
const lead=(o:Record<string,unknown>={})=>({naf:'47.11F',trade_key:'securite-incendie',verified_at:null,...o});
function row(s:NbaSignal,o:Record<string,unknown>={}):any{
 const x=buildOpportunity({prospect:{id:PROSPECT,project_id:PROJECT,name:'EXEMPLE FICTIF',status:'À qualifier'},criteria:[{key:'activite',label:'Activité dans vos cibles',weight:100}],evidence:[],signals:[s],publicContent:[],profile:null,
  now:NOW,tradeEvents:['TRANSFERT','REPRISE','CREATION']} as never);
 const p=x.primary?.kind==='signal'?x.primary:null;
 return {id:'44444444-4444-4444-8444-444444444444',project_id:PROJECT,prospect_id:PROSPECT,state:'PENDING',recommended_action:x.recommended_action,rule:x.rule,opportunity_score:x.scores.opportunity.score,fit_score:null,fit_basis:'unknown',
  intent_score:0,timing_score:0,freshness_score:0,evidence_quality_score:0,scores:x.scores,primary_kind:'signal',primary_signal_type:p?.commercial_type??null,primary_evidence_status:p?.evidence_status??null,
  signal_age_days:p?.age_days??null,primary_detail:p,target:x.target,explanation:x.explanation,computed_at:x.computed_at,expires_at:x.expires_at,config_version:'nba-v1.6-2026-12',prospects:{name:'EXEMPLE FICTIF',siren:'known',city:'Toulouse'},...o};
}
// The same row as it was stored before the type existed: the general label, everywhere it was written.
function before(s:NbaSignal,type:'NEW_LOCATION'|'NEW_MARKET'='NEW_LOCATION',titled=true):any{
 const r=row(s),old=entryOf(type).label.fr;
 const explanation=JSON.parse(JSON.stringify(r.explanation).replaceAll('Création d’entreprise : «',`${old} : «`).replaceAll('« Création d’entreprise »',`« ${old} »`).replaceAll('(Création d’entreprise, ',`(${old}, `));
 return {...r,primary_signal_type:type,explanation,scores:{...r.scores,intent:{...r.scores.intent,lines:titled?[{label:s.title,value:5,ref:{kind:'signal',id:s.id}}]:[]}}};
}
const said=(r:any)=>JSON.stringify(v2CardOf(cardOf(r),r,'fr'));

test('the rule: an official creation notice, and nothing else',()=>{
 const n=(o:object)=>isCreationNotice({title:COLLECTED,excerpt:'conseil',source_url:NOTICE,source_type:'legal_announcement',...o});
 assert.equal(n({}),true);
 assert.equal(n({title:'Créations — EXEMPLE FICTIF',excerpt:'Créations — Immatriculation d’une personne morale suite à création d’un établissement principal'}),true);
 // The family « Immatriculations » is not one: nearly all of it is companies that moved in from another registry.
 assert.equal(n({title:'Immatriculations — EXEMPLE FICTIF',excerpt:'Immatriculations — conseil'}),false);
 assert.equal(n({title:'Immatriculations — EXEMPLE FICTIF',excerpt:'Immatriculations — Immatriculation d’une personne morale suite à transfert de son siège social'}),false);
 // Published in the same family, but not a new company.
 assert.equal(n({title:'Créations — EXEMPLE FICTIF',excerpt:'Créations — Création d’un établissement secondaire'}),false);
 for(const why of ['Immatriculation d’une personne morale suite à transfert de son siège hors ressort','Immatriculation d’une personne physique suite à transfert de l’établissement principal','Transformation d’un GAEC'])
  assert.equal(n({title:'Créations — EXEMPLE FICTIF',excerpt:`Créations — ${why}`}),false,why);
 // Another notice.
 for(const title of ['Modifications diverses — EXEMPLE FICTIF','Transfert de siège publié au BODACC','Ventes et cessions — EXEMPLE FICTIF','',undefined])assert.equal(n({title}),false,String(title));
 // Not the official site: a website, a look-alike address, a link a person typed.
 for(const source_url of [PAGE,'https://www.bodacc.fr.exemple-fictif.fr/x','https://exemple-fictif.fr/?u=https://www.bodacc.fr/','http://www.bodacc.fr/x','www.bodacc.fr',null])assert.equal(n({source_url}),false,String(source_url));
 for(const source_type of ['official_website','news','search_snippet','user_provided'])assert.equal(n({source_type}),false,source_type);
});

test('official source: « Création annoncée il y a 3 jours » and the reason of the trade, verified or not',()=>{
 for(const status of ['PENDING_REVIEW','VERIFIED']){
  const r=row(signal({status} as never),{lead:lead(status==='VERIFIED'?{verified_at:'2026-12-25T06:00:00Z',event:'CREATION'}:{})});
  assert.equal(r.primary_signal_type,'CREATION');
  const c=v2CardOf(cardOf(r),r,'fr');
  assert.equal(c.fresh?.event,'Création annoncée il y a 3 jours',status);assert.equal(c.fresh?.place,'Toulouse');
  assert.match(c.lead!.whyNow!,/^Elle vient d’être créée : une jeune entreprise a souvent des locaux à équiper/);
  assert.equal(!!c.lead!.verified,status==='VERIFIED','« Vérifiée dans les registres… » still needs the verification');
  assert.doesNotMatch(JSON.stringify(c),/implantation/i);
 }
 // Every trade that calls after a creation says its own reason; the others say none.
 for(const t of TABLE){
  const why=leadOf(row(signal(),{lead:lead({trade_key:t.key})}),'fr')!.whyNow;
  assert.equal(why,t.events.find(e=>e.key==='CREATION')?.why??null,t.key);
 }
 assert.equal(confirmedSince('CREATION',3),'Création annoncée il y a 3 jours','Activité');
});

test('website: never « Création », the text keeps saying what the page announces',()=>{
 const r=row(page(),{lead:lead()}),c=v2CardOf(cardOf(r),r,'fr');
 assert.equal(r.primary_signal_type,'NEW_LOCATION');
 assert.equal(c.fresh?.event,'Nouvelle implantation, il y a 3 jours');assert.equal(c.lead,null,'no reason of an official event');
 assert.match(c.explanation+said(r),/Nouvelle implantation/);
 // « Création » appears nowhere of our own; the page's words stay quoted as they are.
 assert.doesNotMatch(said(r).replace(/« [^»]*»/g,''),/Création/);
 assert.match(JSON.stringify(r.explanation),/Nous ouvrons une nouvelle agence à Toulouse/);
 assert.equal(asCreation(r),r);assert.equal(confirmedSince('NEW_LOCATION',3),null);
});

test('a name only: the score, the decision, the limit and the role are those of before',()=>{
 // The same notice without the proof of its address is what the engine made of it before: only the name may differ.
 const old=(s:NbaSignal)=>({...s,source_url:s.source_url.replace('https://www.','https://')}) as NbaSignal;
 const fit=[{id:'66666666-6666-4666-8666-666666666666',criterion:'activite',value:true,status:'VERIFIED',source_url:NOTICE,excerpt:'conseil',observed_at:'2026-12-24T08:00:00Z',verified_by:'u'}];
 const decide=(signals:NbaSignal[])=>{const x=buildOpportunity({prospect:{id:PROSPECT,project_id:PROJECT,name:'EXEMPLE FICTIF',status:'À qualifier'},criteria:[{key:'activite',label:'Activité dans vos cibles',weight:100}],evidence:fit,signals,publicContent:[],
   profile:null,now:NOW,tradeEvents:['TRANSFERT','REPRISE','CREATION']} as never);
  return {type:x.primary?.kind==='signal'?x.primary.commercial_type:null,rest:{action:x.recommended_action,rule:x.rule,scores:[x.scores.opportunity.score,x.scores.timing.score,x.scores.freshness.score],timing:x.scores.timing.lines.map(l=>[l.value,l.label.replace(/^.* ×/,'×')]),
   expires:x.expires_at,target:x.target,fingerprint:(x as {fingerprint?:string}).fingerprint}}};
 let contact=0;
 for(const days of [1,5,13,15,22,31,60,170])for(const status of ['VERIFIED','PENDING_REVIEW'])for(const excerpt of ['commerce de détail','import, export de textile']){
  const at=new Date(NOW.getTime()-days*864e5).toISOString(),s=signal({status,excerpt,published_at:at,observed_at:at} as never);
  for(const more of [[],[page({id:'77777777-7777-4777-8777-777777777777',published_at:'2026-12-22T00:00:00Z'} as never)],[page({id:'77777777-7777-4777-8777-777777777777',status:'VERIFIED'} as never)]]){
   const a=decide([s,...more]),b=decide([old(s),...more]);
   assert.deepEqual(a.rest,b.rest,`${days} days, ${status}, ${excerpt}, ${more.length} page`);
   if(b.type&&!more.length)assert.deepEqual([a.type,b.type],['CREATION',excerpt.startsWith('import')?'NEW_MARKET':'NEW_LOCATION']);
   if(a.rest.action==='CONTACT')contact++;
  }}
 assert.ok(contact>0,'the comparison covers direct approaches too');
 assert.deepEqual(entryOf('CREATION').base,[],'no word leads to it: the name is given last');
 assert.equal(classifySignal(page({excerpt:'Nous ouvrons à l’export'} as never),NOW)!.commercial_type,'NEW_MARKET','a page that announces a market keeps it');
 assert.equal(classifySignal(signal({title:'Créations — EXEMPLE FICTIF',excerpt:'Créations — Création d’un établissement secondaire'} as never),NOW)!.commercial_type,'NEW_LOCATION');
 assert.equal(classifySignal(signal({title:'Créations — EXEMPLE FICTIF',excerpt:'Créations — nouveau siège'} as never),NOW,undefined,null,['TRANSFERT'])!.commercial_type,classifySignal(old(signal({title:'Créations — EXEMPLE FICTIF',excerpt:'Créations — nouveau siège'} as never)),NOW,undefined,null,['TRANSFERT'])!.commercial_type);
});

test('recommendations stored before: renamed when read, only with the proof of the notice, and nothing else changes',()=>{
 const old=before(signal()),now=asCreation(old);
 assert.match(JSON.stringify(old.explanation),/Nouvelle implantation : «/);
 assert.deepEqual(now,{...row(signal()),scores:old.scores,explanation:now.explanation});
 assert.match(now.explanation.why_now[0].text,/^Création d’entreprise : « commerce de détail »/);assert.doesNotMatch(JSON.stringify(now.explanation),/implantation/);
 // « Nouveau marché », because the activity said « export ».
 const market=asCreation(before(signal({excerpt:'import, export de textile'} as never),'NEW_MARKET'));
 assert.equal(market.primary_signal_type,'CREATION');assert.doesNotMatch(JSON.stringify(market.explanation),/Nouveau marché|déduit des mots/);
 // Five old rows are head-office moves: their notice says so, or the row does not know. Never renamed.
 const move=signal({title:'Transfert du siège social (BODACC B)',excerpt:'commerce de détail'} as never);
 for(const titled of [true,false]){const r=before(move,'NEW_LOCATION',titled);assert.equal(asCreation(r),r);
  assert.equal(asCreation(r,{[SIGNAL]:{title:move.title,excerpt:move.excerpt,source_url:move.source_url,source_type:'legal_announcement'}}),r)}
 // The row does not carry the title: its notice is read.
 const bare=before(signal(),'NEW_LOCATION',false);
 assert.equal(asCreation(bare),bare);assert.deepEqual(unnamed([old,bare,before(page(),'NEW_LOCATION',false),row(signal())]),[SIGNAL]);
 assert.equal(asCreation(bare,{[SIGNAL]:{title:COLLECTED,excerpt:'conseil',source_url:NOTICE,source_type:'legal_announcement'}}).primary_signal_type,'CREATION');
 // The page's own quoted words are never touched.
 const quoting=before(signal({excerpt:'conseil en « Nouvelle implantation »'} as never));
 assert.match(asCreation(quoting).explanation.why_now[0].text,/^Création d’entreprise : « conseil en « Nouvelle implantation » »/);
});

test('stored rows, sentence by sentence: a page mentioned beside the notice keeps its words; a past notice is renamed too',()=>{
 const OTHER='77777777-7777-4777-8777-777777777777',ref=(id:string,source_url:string)=>[{kind:'signal',id,source_url}],notice={title:COLLECTED,excerpt:'conseil',source_url:NOTICE,source_type:'legal_announcement'};
 // The action names a page, 10 days old; the row rests on a creation of 48 days.
 const mixed={primary_signal_type:'NEW_LOCATION',signal_age_days:48,explanation:{why_now:[{text:'Nouvelle implantation : « conseil » (www.bodacc.fr, publié il y a 48 jours).',refs:ref(SIGNAL,NOTICE)}],
  why_this_action:[{text:'Un signal récent existe (Nouvelle implantation, il y a 10 jours). À documenter.',refs:[]}],inferred:[{text:'Type « Nouvelle implantation » déduit du type de signal « new_site ».',refs:ref(OTHER,PAGE)}],unknown:[]}};
 const m=asCreation(mixed as never,{[SIGNAL]:notice}) as unknown as typeof mixed;
 assert.equal(m.primary_signal_type,'CREATION');assert.match(m.explanation.why_now[0]!.text,/^Création d’entreprise : /);
 assert.equal(m.explanation.why_this_action[0]!.text,mixed.explanation.why_this_action[0]!.text);assert.equal(m.explanation.inferred[0]!.text,mixed.explanation.inferred[0]!.text);
 // No reason to call any more: the row only mentions the notice.
 const past={primary_signal_type:null,signal_age_days:null,explanation:{why_now:[{text:'Le signal le plus récent (Nouvelle implantation, il y a 190 jours) ne compte plus : sa durée de vie est de 180 jours.',refs:ref(SIGNAL,NOTICE)},
   {text:'Signal non compté : Nouvelle implantation, il y a 12 jours, à Lyon, hors de Toulouse.',refs:ref(OTHER,PAGE)}],
  why_this_action:[{text:'Aucune raison datée. Le signal le plus récent (Nouvelle implantation, il y a 190 jours) est trop ancien pour compter.',refs:[]}]}};
 assert.deepEqual(unnamed([past as never]),[SIGNAL]);assert.equal(asCreation(past as never),past);
 const p=asCreation(past as never,{[SIGNAL]:notice}) as unknown as typeof past;
 assert.equal(p.primary_signal_type,null);assert.match(p.explanation.why_now[0]!.text,/\(Création d’entreprise, il y a 190 jours\)/);
 assert.match(p.explanation.why_this_action[0]!.text,/\(Création d’entreprise, il y a 190 jours\)/);assert.match(p.explanation.why_now[1]!.text,/^Signal non compté : Nouvelle implantation, /);
 // The notice was read and is not a creation: nothing moves.
 assert.equal(asCreation(past as never,{[SIGNAL]:{...notice,title:'Immatriculations — EXEMPLE FICTIF'}}),past);
});

test('Today, the queue and its filter: the notice is read when the row does not say; a failed read changes nothing',async()=>{
 const bare=before(signal(),'NEW_LOCATION',false),site={...before(page(),'NEW_LOCATION',false),id:'55555555-5555-4555-8555-555555555555'};
 const open=async(path:string,fail=false)=>{
  const asked:string[]=[];
  const db={rpc:async()=>({data:{},error:null}),from:(t:string)=>{
   const q:any={then:(ok:any)=>Promise.resolve(t==='signals'&&fail?{data:null,error:{message:'x'}}:{data:t==='nba_actions'?[bare,site]:t==='prospects'?[{id:PROSPECT,siren:null,registry_exclusion:null}]
    :t==='signals'?[{id:SIGNAL,title:COLLECTED,excerpt:'conseil',source_url:NOTICE,source_type:'legal_announcement'}]:[],error:null}).then(ok)};
   for(const m of ['select','gte','order','limit'])q[m]=()=>q;
   for(const m of ['eq','in'])q[m]=(k:string,v:unknown)=>{asked.push(`${t}.${k}=${v}`);return q};
   for(const m of ['insert','update','upsert','delete'])q[m]=()=>{throw Error('no write')};return q}};
  const [p,query]=path.split('?');
  const r=await handleNextBestActions(new Request(`https://x/api/v1/projects/${PROJECT}/next-best-actions${p}${query?`?${query}`:''}`),['projects',PROJECT,'next-best-actions',...(p?[p.slice(1)]:[])],undefined,db as never,
   (v,status=200)=>Response.json(v,{status}),{enabled:true,now:()=>NOW,requireEntitlement:async()=>{}});
  const j=await r!.json();return {types:(j.items??j).map((x:any)=>x.primary_signal_type).sort(),asked};
 };
 for(const path of ['/home','/today',''])assert.deepEqual((await open(path)).types,['CREATION','NEW_LOCATION'],path||'queue');
 assert.deepEqual((await open('/home',true)).types,['NEW_LOCATION','NEW_LOCATION']);
 const only=await open('?signal_type=CREATION');
 assert.deepEqual(only.types,['CREATION']);assert.ok(only.asked.includes('nba_actions.primary_signal_type=CREATION,NEW_LOCATION,NEW_MARKET'));
 assert.deepEqual((await open('?signal_type=NEW_LOCATION')).types,['NEW_LOCATION'],'the creation has left « Nouvelle implantation »');
});

test('morning recap: « Création d’entreprise » and the trade’s reason for the notice, the page’s own kind of news otherwise',async()=>{
 const sig=(o:Partial<DigestSignal>):DigestSignal=>({project_name:'Exemple',prospect_name:'EXEMPLE FICTIF',signal_type:'new_site',title:COLLECTED,excerpt:'conseil',source_url:NOTICE,published_at:'2026-12-24T00:00:00Z',signal_id:SIGNAL,...o});
 const mail=async(o:Partial<DigestSignal>)=>digestEmail(await withLeads(async()=>({[SIGNAL]:lead()}) as never,[sig(o)],NOW),{siteUrl:'https://prospectos.fr',unsubscribe:'https://prospectos.fr/x',contact:'c@exemple-fictif.fr'})!;
 const official=await mail({});
 assert.match(official.text,/1\. EXEMPLE FICTIF · Création d’entreprise · il y a 3 jours\n   Elle vient d’être créée : /);
 assert.match(official.subject,/à regarder/,'not confirmed: never « à appeler »');
 assert.match((await mail({title:'Créations — EXEMPLE FICTIF',excerpt:'Créations — conseil'})).text,/ · Création d’entreprise · il y a 3 jours/);
 const web=await mail({source_url:PAGE,title:'Création de notre nouvelle agence',excerpt:'Nous ouvrons une nouvelle agence.'});
 assert.match(web.text,/1\. EXEMPLE FICTIF · Nouvelle implantation · il y a 3 jours\n   Voir la source/);assert.doesNotMatch(web.text,/Création|vient d’être créée/);
 assert.match((await mail({title:'Modifications diverses — EXEMPLE FICTIF',excerpt:'Modifications diverses — Adresse du siège'})).text,/ · Changement d’adresse · /);
 assert.match((await mail({title:'Créations — EXEMPLE FICTIF',excerpt:'Créations — Création d’un établissement secondaire'})).text,/ · Nouvelle implantation · /);
});

test('« Vérifiée dans les registres… » follows the verification of the creation itself',()=>{
 // Its confirmation was withdrawn, or only the activity is verified: the date alone proves nothing about this event.
 const said=(o:object)=>leadOf(row(signal(),{lead:lead(o)}),'fr')!.verified;
 assert.ok(said({verified_at:'2026-12-25T06:00:00Z',event:'CREATION'}));
 for(const o of [{verified_at:'2026-12-25T06:00:00Z'},{verified_at:'2026-12-25T06:00:00Z',event:'TRANSFERT'},{}])assert.ok(!said(o),JSON.stringify(o));
});

test('demo links: the creation notice with its reason, never « Création » for a page',()=>{
 const view=(r:any)=>demoTodayView({project:{name:'Démo'},expires_at:'2027-01-05T00:00:00Z',trade_key:'securite-incendie',rows:[r],evidence:[],transfers:{}},NOW)!;
 const cards=(r:any)=>{const v=view(r);return [...v.contact,...v.confirm,...v.watch]};
 const [official]=cards(before(signal()));
 assert.equal(official!.lead?.event,'Création d’entreprise');assert.match(official!.lead!.whyNow!,/^Elle vient d’être créée/);
 assert.doesNotMatch(JSON.stringify(cards(before(page()))).replace(/« [^»]*»/g,''),/Création|créée/);
 assert.equal(demoEventOf({signal_type:'new_site',title:COLLECTED,source_url:NOTICE}),'CREATION');
 assert.equal(demoEventOf({signal_type:'new_site',title:'Création de notre nouvelle agence',source_url:PAGE,source_type:'official_website'}),null);
 const list=DemoViewSchema.parse({project:{name:'Démo'},prospects:[{name:'A',signals:[{signal_type:'new_site',title:'Création de notre agence',excerpt:'x',source_url:PAGE,published_at:'2026-12-24'}]}]});
 assert.notEqual(demoCompanies(list)[0]!.signalLabel,'Création');
});

test('the record’s list of public facts uses the same rule',()=>{
 const panel=readFileSync(new URL('../src/components/SignalsPanel.tsx',import.meta.url),'utf8');
 assert.match(panel,/isCreationNotice\(r\)\?CREATION\[locale\]:typeLabel\(r\.signal_type\)/);
 assert.match(panel,/isCreationNotice\(l\)\?CREATION\[locale\]:typeLabel\(l\.signal_type\)/);
 const line=(o:object)=>({signal_id:SIGNAL,signal_type:'new_site',title:COLLECTED,source_url:NOTICE,source_domain:'www.bodacc.fr',age_days:3,points:12,verified:true,...o});
 const hero=(o:object)=>heroView({score:12,lines:[line(o)],archived:[],pending:{count:0,potential:0},estimated:{score:12,lines:[],to_verify:0}} as never) as {creation?:true};
 assert.equal(hero({}).creation,true);assert.equal(hero({title:'Création de notre nouvelle agence',source_url:PAGE}).creation,undefined);
 assert.match(readFileSync(new URL('../src/components/ProspectDetailB.tsx',import.meta.url),'utf8'),/h\.creation\?CREATION\[locale\]:tr\(`signals\.type\.\$\{h\.signal_type\}` as TKey\)/);
});
