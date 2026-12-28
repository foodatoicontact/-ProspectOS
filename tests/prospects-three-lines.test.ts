// Owner decisions (22-23 Dec. 2026) — the record in three lines (« l'événement avec la preuve, la raison d'appeler
// maintenant, l'action. Le reste est replié »), the Prospects cards, and the name each company is shown under:
// « registre (SIREN) uniquement. Sinon, l'adresse du site et « Entreprise à identifier ». Jamais le titre d'une page. »
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import './helpers/tsx.ts';
import {ownSite,shownName} from '../src/domain/shown-name.ts';
import {registerFacts,shownNow} from '../src/server/opposition.ts';
import {handleWhyCall,handleWhyCalls} from '../src/whycall/api.ts';
import {prospectRows,hasAnswers,prospectsCsv,matchesName} from '../src/ui/v2/prospects/model.ts';
import {BENCH_CRITERIA,BENCH_EVENTS,benchProspects} from '../src/ui/v2/prospects/fixture.ts';
import {addressFlagSentence} from '../src/nba/address-flags.ts';
import {csv,scoreProspect,type Prospect} from '../src/domain/core.ts';
import {estimateFit} from '../src/domain/fit-estimate.ts';
import {fitDisplay} from '../src/domain/score-display.ts';
import {STATUSES} from '../src/domain/statuses.ts';

const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const NOW=new Date('2026-12-26T08:00:00Z');
const json=(d:unknown,s=200)=>new Response(JSON.stringify(d),{status:s});
const A='123456782',B='000000002';

test('the name — the register’s for an identified company, else the site’s address, never the title of a page',()=>{
 const title='Plombier Paris 15 | Devis gratuit - Martin Plomberie';
 assert.equal(shownName({name:title,website:'https://www.martin-plomberie.fr/contact',siren:A},'MARTIN PLOMBERIE'),'MARTIN PLOMBERIE');
 assert.equal(shownName({name:title,website:'https://www.martin-plomberie.fr/contact',siren:null}),'martin-plomberie.fr');
 // A page of a directory, of a register or of a social network is not the company's site.
 for(const website of ['https://www.pagesjaunes.fr/pros/123','https://annuaire-entreprises.data.gouv.fr/entreprise/x','https://www.facebook.com/martin','https://www.tripadvisor.com/x','https://www.118712.fr/x','https://fr.mappy.com/x','https://linktr.ee/martin','https://www.planity.com/martin','https://actu.fr/x','','pas une adresse'])
  assert.equal(shownName({name:title,website,siren:null}),'Entreprise à identifier',website);
 assert.equal(ownSite('martin.business.site'),'martin.business.site');assert.equal(ownSite('https://martin.wixsite.com/accueil'),'martin.wixsite.com');assert.equal(ownSite('https://www.wixsite.com/'),null);
 // Identified, but its register name is not read yet: it stays a known company.
 assert.equal(shownName({name:'Martin Plomberie',website:'https://martin-plomberie.fr',siren:A},null),'Martin Plomberie');
});
test('the list and the export — names and marks from one reading; a silent register changes nothing; a set apart company keeps its name',async()=>{
 const rows=[{id:'1',name:'Titre | Page',website:'https://a.fr',siren:A},{id:'2',name:'Vue sur une page',website:'https://www.b.fr/x',siren:null},{id:'3',name:'Opposée SARL',website:'https://c.fr',siren:B}];
 const asked:string[][]=[];
 const facts=async(s:string[])=>{asked.push(s);return new Map([[A,{reason:null,fetched_at:'2026-12-26T01:00:00Z',name:'ALPHA'}],[B,{reason:'OPPOSED' as const,fetched_at:'2026-12-26T01:00:00Z',name:'AUTRE NOM'}]])};
 const out=await shownNow(rows,facts) as any[];
 assert.deepEqual(out.map(p=>p.name),['ALPHA','b.fr','Opposée SARL']);assert.equal(out[2].registry_exclusion,'OPPOSED');assert.deepEqual(out.map(p=>p.stored_name),['Titre | Page','Vue sur une page',undefined]);
assert.deepEqual(asked,[[A,B]]);
 assert.deepEqual((await shownNow(rows,async()=>{throw Error('down')})).map(p=>p.name),['Titre | Page','b.fr','Opposée SARL'],'the screen still opens, with the names it had');
 assert.equal(rows[0]!.name,'Titre | Page','the rows read are never written over');
 // A sole trader's register name would be a person's name: it is never read from the register's record.
 const db={from:()=>({select:()=>({in:async()=>({data:[{siren:A,name:'JEAN DUPONT',opposition:false,individual:true,active:true,fetched_at:'x'}],error:null})})})} as any;
 assert.equal((await registerFacts(()=>db)([A])).get(A)!.name,undefined);
 const route=read('app/api/v1/[...path]/route.ts');assert.equal(route.match(/await shownNow\(/g)!.length,3,'the list, the export and the message');
 assert.match(route,/const \[p\]=await shownNow\(withSystemVerifier\(/,'a message never greets « l’équipe » of a page title');
 assert.doesNotMatch(route,/update\(\{[^}]*\bname:/,'the stored name is never changed');
});

// ── The confirmed events of a project ──────────────────────────────────────────────────────────────────────────────
const PJ='22222222-2222-4222-8222-222222222222',id=(n:number)=>`11111111-1111-4111-8111-11111111111${n}`;
const url=(n:string)=>`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${n}`;
const NOTICE=['B202612100002','A202612110003','A202612120004','A202612130005','A202612140006'];
const sig=(p:number,n:number,date='2026-12-10')=>({id:`s${p}${n}`,project_id:PJ,provider:'bodacc',prospect_id:id(p),source_url:url(NOTICE[n]!),event_date:date,published_at:null});
const rv=(p:number,n:number,action:string,event:string,seq=1)=>({signal_id:`s${p}${n}`,prospect_id:id(p),action,seq,registry:{event},notice:{source_url:url(NOTICE[n]!)}});
function projectDb(o:{excluded?:string[];signals:any[];reviews:any[];trade?:string;flags?:Record<string,string>}){
 const calls:string[]=[];
 const from=(t:string)=>{let w:any[]=t==='prospects'?(o.excluded??[]).map(x=>({id:x,project_id:PJ})):t==='signals'?o.signals:t==='notice_reviews'?o.reviews:t==='watch_profiles'?[{project_id:'autre',trade_key:'agence-ia'},{project_id:PJ,trade_key:o.trade??'securite-incendie'}]:[];
  const b:any={select:()=>b,eq:(c:string,v:unknown)=>{w=w.filter(x=>x[c]===v);return b},not:()=>b,order:()=>b,limit:()=>b,in:(c:string,v:string[])=>{w=w.filter(x=>v.includes(x[c]));return b},range:(a:number,z:number)=>{w=w.slice(a,z+1);return b},then:(r:any)=>{calls.push(t);return r({data:w,error:null})}};return b};
 return {db:{from,rpc:async(n:string,a:any)=>{calls.push(n);return n==='address_flags'?{data:o.flags??{},error:null}:{data:Object.fromEntries(a.p_notice_ids.map((x:string)=>[x,{status:'FOUND',former:{commune:'Blagnac',postal_code:'31700',department:'31'},new:{commune:'Toulouse',postal_code:'31000',department:'31'}}])),error:null}}} as any,calls};
}
const list=async(db:any,project=PJ,method='GET')=>handleWhyCalls(new Request(`https://x/api/v1/projects/${project}/why-calls`,{method}),['projects',project,'why-calls'],db,json);

test('the cards — only an event the verification confirmed, for a company that may be prospected; nothing about a person',async()=>{
 const {db}=projectDb({excluded:[id(3)],signals:[sig(1,0),sig(2,1),sig(3,2),sig(4,3),sig(5,4)],
  reviews:[rv(1,0,'CONFIRMED','REPRISE'),rv(3,2,'CONFIRMED','CREATION'),rv(4,3,'CONFIRMED','CREATION'),rv(4,3,'REVOKED','CREATION',2),rv(5,4,'CONFIRMED','INCONNU')]});
 const {events}=await (await list(db))!.json();
 assert.deepEqual(Object.keys(events),[id(1)],'not reviewed, excluded, revoked and unknown events say nothing');
 assert.deepEqual(Object.keys(events[id(1)]).sort(),['date','days','event','move','why_now']);
 assert.equal(events[id(1)].event,'Reprise d’un fonds (repreneur)');assert.equal(events[id(1)].date,'10 décembre 2026');assert.equal(typeof events[id(1)].days,'number');assert.match(events[id(1)].why_now,/^Elle vient de reprendre un fonds de commerce/);
 assert.equal((await list(db,'x'))!.status,404);assert.equal(await list(db,PJ,'POST'),null);
});
test('the cards — a hundred companies cost a handful of readings, and say the same thing as the record',async()=>{
 const many=Array.from({length:100},(_,i)=>i).map(i=>({s:{...sig(1,0),id:`m${i}`,prospect_id:`p${i}`},r:{...rv(1,0,'CONFIRMED','REPRISE'),signal_id:`m${i}`}}));
 const {db,calls}=projectDb({signals:many.map(m=>m.s),reviews:many.map(m=>m.r)});
 assert.equal(Object.keys((await (await list(db))!.json()).events).length,100);assert.ok(calls.length<=6,calls.join());
 const rows:any={prospects:{data:{id:id(1),project_id:PJ,registry_exclusion:null},error:null},signals:{data:[sig(1,0)],error:null},notice_reviews:{data:[rv(1,0,'CONFIRMED','REPRISE')],error:null},evidence:{data:[],error:null},watch_profiles:{data:[{project_id:PJ,trade_key:'securite-incendie'}],error:null}};
 const one=(t:string)=>{const b:any={select:()=>b,eq:()=>b,in:()=>b,limit:()=>b,maybeSingle:async()=>rows[t],then:(r:any)=>r(rows[t])};return b};
 const {why}=await (await handleWhyCall(new Request('https://x'),['prospects',id(1),'why-call'],{from:one,rpc:async()=>({data:{},error:null})} as any,json))!.json();
 const {db:d1}=projectDb({signals:[sig(1,0)],reviews:[rv(1,0,'CONFIRMED','REPRISE')]});const e=(await (await list(d1))!.json()).events[id(1)];
 assert.deepEqual([e.event,e.date,e.why_now],[why.event,why.date,why.why_now]);
});
test('the cards — this project and the official notices only; a move said with its two places, never « new premises » for a domiciliation or a group',async()=>{
 const other={...sig(6,0),project_id:'autre'},press={...sig(7,0),provider:'web'};
 const signals=[sig(1,0),sig(2,1),sig(3,2),other,press],reviews=[rv(1,0,'CONFIRMED','TRANSFERT'),rv(2,1,'CONFIRMED','TRANSFERT'),rv(3,2,'CONFIRMED','CREATION'),rv(6,0,'CONFIRMED','REPRISE'),rv(7,0,'CONFIRMED','REPRISE')];
 const {db}=projectDb({signals,reviews,flags:{[NOTICE[1]!]:'DOMICILIATION',[NOTICE[2]!]:'GROUPE'}});
 const {events}=await (await list(db))!.json();assert.deepEqual(Object.keys(events).sort(),[id(1),id(2),id(3)]);
 assert.equal(events[id(1)].move,'A transféré son siège de Blagnac (31) à Toulouse (31)');assert.match(events[id(1)].why_now,/^Quand une entreprise transfère son siège, /,'the trade of THIS project');
 assert.equal(events[id(2)].why_now,addressFlagSentence('DOMICILIATION',true));assert.equal(events[id(3)].move,null);assert.match(events[id(3)].why_now,/^Elle vient d’être créée|^Elle vient d'être créée/,'the flag of a move is not asked for a creation');
 // The record says the same.
 const rec=projectDb({signals:[{...sig(2,1)}],reviews:[rv(2,1,'CONFIRMED','TRANSFERT')],flags:{[NOTICE[1]!]:'DOMICILIATION'}}).db;
 const from=(t:string)=>t==='prospects'?{select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:id(2),project_id:PJ,registry_exclusion:null},error:null})})})}:rec.from(t);
 const {why}=await (await handleWhyCall(new Request('https://x'),['prospects',id(2),'why-call'],{from,rpc:rec.rpc} as any,json))!.json();
 assert.equal(why.why_now,addressFlagSentence('DOMICILIATION',true));assert.equal(why.move,events[id(2)].move);
});
test('the cards — a failed reading is an error, never an empty « nothing happened »',async()=>{
 const db={from:()=>{const b:any={select:()=>b,eq:()=>b,not:()=>b,order:()=>b,range:()=>b,then:(r:any)=>r({data:null,error:{message:'x'}})};return b}} as any;
 assert.equal((await list(db))!.status,400);
 const ui=read('src/ui/v2/prospects/ProspectsV2.tsx');
 assert.match(ui,/\.catch\(\(\)=>\{if\(live\)setRead\(\{project,events:null\}\)\}\)/);assert.match(ui,/return \(\)=>\{live=false\}\},\[key,project\]\);/,'read once per project, not at every render');
 assert.match(ui,/const events=read&&read\.project===project\?read\.events:null;/,'never the events of the project just left');
 assert.match(read('app/page.tsx'),/events=\{mode==='live'&&project&&locale==='fr'&&all\.length\?\{project:project\.id,key:`\$\{project\.id\}:\$\{all\.length\}`,load:\(\)=>api\(`projects\/\$\{project\.id\}\/why-calls`\)/);
});

// ── The screens ────────────────────────────────────────────────────────────────────────────────────────────────────
const all=benchProspects(NOW);const node=(s:string)=>createElement('p',null,s);
async function screen(record:Prospect|null,o:{whyCall?:any;locale?:'fr'|'en';draft?:string;visible?:Prospect[];history?:any[]}={}){
 const {ProspectsV2}=await import('../src/ui/v2/prospects/ProspectsV2.tsx');const visible=o.visible??all.filter(p=>p.id!=='primeur');
 return renderToStaticMarkup(createElement(ProspectsV2,{locale:o.locale??'fr',busy:false,visible,total:visible.length,apart:[],criteria:BENCH_CRITERIA,statuses:STATUSES,query:'',onQuery(){},filter:'Tous',onFilter(){},onOpen(){},
  focusId:null,hasProject:true,onAdd(){},onExport(){},activation:null,top:null,notice:'',onDismissNotice(){},paywall:null,listFooter:null,events:null,
  record:record&&{prospect:record,criteria:BENCH_CRITERIA,scored:scoreProspect(BENCH_CRITERIA,record.evidence,NOW),estimate:estimateFit(BENCH_CRITERIA,record.evidence,NOW),fit:fitDisplay(estimateFit(BENCH_CRITERIA,record.evidence,NOW)),
   summary:{criteria:{},linkedEvidenceIds:[],contextEvidenceIds:[]} as never,intent:null,back:{label:'Retour',onBack(){}},badge:null,note:null,statuses:STATUSES,onStatus(){},onAddEvidence(){},onAnalyze(){},onAddChannel(){},onVerify(){},onReview(){},
   observations:node('OBSERVATIONS'),signals:node('SIGNAUX'),publicContent:node('CONTENU'),contact:node('FICHE CONTACT'),whyCall:o.whyCall===undefined?node('TROIS LIGNES'):o.whyCall,notices:null,
   outreach:{draft:o.draft??'',status:'DRAFT',description:'',angle:null,hint:null,note:null,error:'',ai:null,canSave:true,linkedin:null,style:null,onChange(){},onGenerate(){},onSave(){},onApprove(){},onCopy(){}},history:o.history??[]}} as never));
}
// What a person sees without opening anything.
const seen=(html:string)=>{let h=html;for(let n=0;n<9;n++)h=h.replace(/<details(?![^>]* open)[^>]*><summary>((?:(?!<\/summary>)[^])*)<\/summary>(?:(?!<details|<\/details>)[^])*<\/details>/g,'<p>$1</p>');return h.replace(/<select[^]*?<\/select>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')};

test('the record — three lines and the follow-up; everything else folded, and still there',async()=>{
 const cantine=all.find(p=>p.id==='cantine')!;const html=await screen(cantine);const top=seen(html);
 // Owner request (27 Dec. 2026): two buttons and « Plus »; one link for the rest, « D'où vient l'information ».
 assert.match(top,/Cantine Exemple.*Toulouse Voir son site.*TROIS LIGNES.*Suivi Je l’ai contactée Pas pour moi Plus.*Préparer un message.*D’où vient l’information/);assert.doesNotMatch(top,/Toulouse ,|En savoir plus|Voir les preuves/);
 for(const hidden of ['Situation','critère','OBSERVATIONS','SIGNAUX','CONTENU','FICHE CONTACT','Estimé','À documenter','Non documenté','Canaux','Historique','/100'])assert.ok(!top.includes(hidden),hidden);
 for(const kept of ['OBSERVATIONS','SIGNAUX','CONTENU','FICHE CONTACT','Ajouter une preuve','Ajouter un canal','record-history','record-advanced','message_prepare_clicked'])assert.ok(html.includes(kept),kept);
 // A draft is waiting: the message is open. Without the three lines (demo without an account, English) nothing is hidden.
 assert.match(await screen(cantine,{draft:'Bonjour'}),/data-testid="record-message-fold" open=""/);
 for(const h of [await screen(cantine,{whyCall:null}),await screen(cantine,{locale:'en'})])for(const f of ['record-message-fold','record-proof-fold'])assert.ok(h.includes(`data-testid="${f}" open=""`),f);
});
test('the three lines — the event with its proof, the reason, one action; the rest in the record’s one fold',async()=>{
 const {WhyCallView,factsOf}=await import('../src/ui/v2/prospects/WhyCallBlock.tsx');
 const w={event:'Transfert de siège',date:'18 décembre 2026',days:9,source_url:'https://www.bodacc.fr/x',why_now:'Quand une entreprise transfère son siège, elle revoit souvent ses prestataires.',activity:'Restauration traditionnelle',move:'A transféré son siège de Blagnac à Toulouse',verified:'Vérifiée dans les registres officiels le 22 décembre 2026'};
 const html=renderToStaticMarkup(createElement(WhyCallView,{w,maps:'https://www.google.com/maps/search/?api=1&query=x'}));
 assert.equal(seen(html).trim().replace(/\s+/g,' '),'Pourquoi l’appeler Transfert de siège annoncé il y a 9 jours De Blagnac à Toulouse Quand une entreprise transfère son siège, elle revoit souvent ses prestataires. Trouver le numéro Annonce officielle du 18 décembre 2026');
 // The official name of the activity and the date of the verification: said in « D'où vient l'information », nowhere else.
 assert.deepEqual(factsOf(w),['Activité au registre : Restauration traditionnelle.','Vérifiée dans les registres officiels le 22 décembre 2026.']);assert.deepEqual(factsOf(null),[]);
 assert.match(read('src/ui/v2/prospects/ProspectsV2.tsx'),/id="record-proof-fold"[^\n]*\n\s*\{facts\.length>0&&/);
 // Owner request (27 Dec. 2026, one style for ProspectOS): the event and its date before anything else, the only pink; the title for screen readers.
 assert.ok(html.includes('class="pos-visually-hidden">Pourquoi l’appeler'));assert.equal(html.match(/<mark>/g)!.length,1);assert.ok(html.indexOf('<mark>')<html.indexOf('data-testid="record-why-now"'));
 assert.equal(html.match(/pos-btn--primary/g)!.length,1);assert.ok(!html.includes('Restauration')&&!html.includes('Vérifiée dans les registres')&&!html.includes('<details'));
 // No event: one action, and no sentence about what is missing.
 const none=renderToStaticMarkup(createElement(WhyCallView,{w:null,maps:'https://www.google.com/maps/search/?api=1&query=x'}));
 assert.equal(seen(none).trim(),'Trouver le numéro');
 const lost=renderToStaticMarkup(createElement(WhyCallView,{w:null,maps:null,identify:createElement('button',null,'Identifier l’entreprise')}));
 assert.equal(seen(lost).trim(),'Identifier l’entreprise');assert.ok(!lost.includes('google.com'));
 assert.equal(renderToStaticMarkup(createElement(WhyCallView,{w:null,maps:null})),'');
 const b=read('src/ui/v2/prospects/WhyCallBlock.tsx');assert.match(b,/if\(w===undefined\|\|w==='excluded'\)return null;/,'nothing at all for an excluded company, nor while it is read');
 for(const f of ['src/ui/v2/prospects/WhyCallBlock.tsx','src/ui/v2/prospects/ProspectsV2.tsx'])assert.doesNotMatch(read(f).replace(/^\s*(\/\/|\{\/\*).*$/gm,''),/Il manque l/);
 assert.match(read('app/page.tsx'),/identify=\{v2\.isUnidentified\(current\)\?\{disabled:busy,/);
});
test('an unidentified company — its site’s address, one action, no message nor contact',async()=>{
 const burger={...all.find(p=>p.id==='burger')!,name:'burger.example'} as Prospect;const top=seen(await screen(burger));
 assert.match(top,/burger\.example.*Entreprise à identifier/);for(const no of ['Préparer un message','Je l’ai contactée','FICHE CONTACT','Ajouter un canal'])assert.ok(!(await screen(burger)).includes(no),no);
 // Found on a directory: no name to show yet; where it was found tells two of them apart, and the label is not said twice.
 const dir={...burger,name:'Entreprise à identifier',website:'https://www.pagesjaunes.fr/pros/1',city:'Lyon'} as Prospect;const list=await screen(null,{visible:[dir]});
 assert.ok(list.includes('Lyon, trouvée sur pagesjaunes.fr')&&!list.includes('prospect-row-to-identify'));
});
test('the default status is never shown as a label; the menu and the filter keep every status',async()=>{
 const brasserie=all.find(p=>p.id==='brasserie')!;const list=await screen(null),record=await screen(brasserie);
 assert.doesNotMatch(seen(list),/À analyser|À documenter|Aucune information/);assert.ok(seen(list).includes('Vous avez noté : intéressée.'));
 // Owner request (27 Dec. 2026, one style for ProspectOS): « Un état ne s'affiche que s'il change ce que le client doit faire. »
 assert.doesNotMatch(list,/pos-pstatus/);
 assert.match(list,/<option value="À analyser">À analyser<\/option>/,'the filter is unchanged');
 // Owner request (27 Dec. 2026): « Les autres états restent dans un menu « Plus » » — every state is reachable, two by their button.
 const menu=[...record.slice(record.indexOf('data-testid="record-status"')).split('</select>')[0]!.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual([...menu,'Contacté','Ignoré'].sort(),[...STATUSES].sort());assert.match(record,/<option value="À analyser">Pas encore contactée<\/option>/);
 assert.doesNotMatch(seen(record),/À analyser|Vous avez noté/);assert.match(seen(await screen({...brasserie,status:'Contacté'} as Prospect)),/Vous avez noté : contactée\./);
 assert.match(await screen({...brasserie,status:'Contacté'} as Prospect),/aria-pressed="true"[^>]*class="[^"]*"[^>]*><span class="pos-btn__label">Je l’ai contactée/);assert.match(seen(await screen({...brasserie,status:'RDV'} as Prospect)),/Vous avez noté : RDV\./);
});
test('« Ce qui produit des réponses » — hidden until a listed company has answered',()=>{
 assert.equal(hasAnswers([{status:'À analyser'},{status:'Contacté'},{status:'Ignoré'}]),false);for(const s of ['Réponse','Intéressé','RDV','Gagné'])assert.equal(hasAnswers([{status:s}]),true,s);
 assert.match(read('app/page.tsx'),/\{v2\.hasAnswers\(kept\.listed\)&&<FeedbackPanel /);
});
test('the export says the names of the screen',()=>{
 const p={...all.find(x=>x.id==='burger')!,name:'burger.example'} as Prospect;assert.match(prospectsCsv([p],BENCH_CRITERIA,'fr',scoreProspect,csv),/burger\.example.*Entreprise à identifier/);
 assert.equal(prospectRows([p],'fr',BENCH_EVENTS)[0]!.todo,'Identifier l’entreprise');
});
test('another record never opens with the message of the previous one; a search finds the name the team typed; English says it in English',()=>{
 assert.match(read('app/page.tsx'),/onOpen=\{id=>\{revision\.current\+\+;if\(v2DraftFor\.current&&v2DraftFor\.current!==id\)clearDraft\(\);setSelected\(id\)/);
 // Opened from « Aujourd'hui » or the actions: that element is the legacy one, frozen; the effect below clears the draft.
 assert.match(read('app/page.tsx'),/useEffect\(\(\)=>\{if\(!v2\|\|!v2Record\)return;if\(v2DraftFor\.current&&v2DraftFor\.current!==v2Record\)clearDraft\(\);v2DraftFor\.current=v2Record\},\[v2,v2Record\]\);/);
 const p={...all.find(x=>x.id==='burger')!,name:'pizzeria.fr',stored_name:'Pizzeria Exemple'} as any;
 for(const q of ['pizzeria ','PIZZERIA EXEMPLE','pizzeria.fr',''])assert.ok(matchesName(p,q),q);assert.ok(!matchesName(p,'autre'));assert.ok(!matchesName({...p,stored_name:undefined},'pizzeria exemple'));
 const none={...p,name:'Entreprise à identifier'} as Prospect;assert.equal(prospectRows([none],'en',null)[0]!.name,'Company to identify');assert.match(prospectsCsv([none],BENCH_CRITERIA,'en',scoreProspect,csv),/\n"?Company to identify/);
 const b=read('src/ui/v2/prospects/WhyCallBlock.tsx');assert.match(b,/aria-label=\{identify\?t\.identify:FIND_PHONE_TEXT\.fr\.label\}/);assert.match(b,/<IdentifiedNote asking=\{!!identify\} text=\{WHY_CALL_TEXT\.identified\}\/>/);assert.match(read('src/ui/v2/prospects/IdentifiedNote.tsx'),/if\(done\)said\.current\?\.focus\(\)/);
});
