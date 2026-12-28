// Owner decision (12 Dec. 2026, PR cockpit): every administrator API route refuses an ordinary account (403) and a visitor
// who is not signed in, without exception. The database decides (tests/admin-refusals-db.mjs: every administrator function
// raises « Admin access required » for an ordinary account); here, each route is called with a valid request and a
// database answering exactly that, and must answer 403 ADMIN_ACCESS_REQUIRED — never data, never a 500. The list of routes
// is checked against the administrator functions the four modules call: a new admin route without a case here fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleCockpit} from '../src/cockpit/api.ts';
import {handleLeads} from '../src/leads/api.ts';
import {handlePartners} from '../src/partners/api.ts';
import {handleDedicated} from '../src/dedicated/api.ts';
import {handleWatch} from '../src/watch/api.ts';
import {siretValid} from '../src/partners/model.ts';
import {authenticatedDb} from '../src/server/db.ts';

const ADMIN_FUNCTIONS:string[]=JSON.parse(readFileSync(new URL('./admin-functions.json',import.meta.url),'utf8'));
const ID='11111111-1111-4111-8111-111111111111';
const called=new Set<string>();
// The database as an ordinary account meets it: every administrator function refuses; tables (RLS) show nothing.
const db={rpc:async(fn:string)=>{called.add(fn);return ADMIN_FUNCTIONS.includes(fn)?{data:null,error:{message:'Admin access required',code:'P0001'}}:{data:[],error:null}},
 from:()=>{const q:any={select:()=>q,in:()=>q,eq:()=>q,is:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data:null,error:null}),single:async()=>({data:null,error:null}),then:(r:any)=>r({data:[],error:null,count:0})};return q}} as never;
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
const req=(method:string,path:string,body?:unknown)=>new Request(`https://prospectos.fr/api/v1/${path}`,{method,...(body===undefined?{}:{body:JSON.stringify(body),headers:{'content-type':'application/json'}})});
const siret=(()=>{for(let d=0;d<10;d++){const s=`7328293200007${d}`;if(siretValid(s))return s}throw Error('no SIRET')})();
const PDF='JVBERi0xLjQK'+'A'.repeat(120);
const ITEM={siren:'123456789',name:'Une société',city:'Serris',department:'77',event_date:'2026-12-01',event_label:'Transfert',badge:'Transfert',chips:[],fact:'f',why_now:'w',hook:'h',
 source_url:'https://www.bodacc.fr/x',source_label:'BODACC',section_key:'transferts'};
type Case=[string,string,unknown?];
const ROUTES:Record<string,{handle:(r:Request,p:string[])=>Promise<Response|null>;cases:Case[]}>={
 cockpit:{handle:(r,p)=>handleCockpit(r,p,db,json,{invoices:async()=>{throw Error('never read before the database said yes')},testAlert:async()=>{throw Error('never sent before the database said yes')}}),cases:[
  ['GET','cockpit/activation?days=30'],['GET','cockpit/test-accounts'],['GET','cockpit/clients'],[`GET`,`cockpit/clients/${ID}`],
  ['POST',`cockpit/clients/${ID}/notes`,{body:'Une note'}],['POST',`cockpit/clients/${ID}/test-account`,{test:true}],['POST',`cockpit/clients/${ID}/reactivate-trial`,{}],
  ['GET','cockpit/pipeline'],['POST',`cockpit/pipeline/${ID}`,{stage:'CONTACTED',version:1}],['GET','cockpit/feed'],
  // Owner decision (13 Dec. 2026, demo link 087): the cockpit's demo links refuse an ordinary account like every admin route.
  ['GET','cockpit/demo-links'],['POST','cockpit/demo-links',{project_id:ID}],['POST',`cockpit/demo-links/${ID}/revoke`,{}],
  // Owner request (27 Dec. 2026): the test alert is sent by the administrator only.
  ['POST','cockpit/test-alert']]},
 leads:{handle:(r,p)=>handleLeads(r,p,db,json,{enabled:true}),cases:[
  ['GET',`leads/contracts/${ID}/pool`],['POST',`leads/contracts/${ID}/profile`,{trade_label:'Sécurité incendie',departments:['77'],kinds:['TRANSFERT_SIEGE'],naf_prefixes:[]}],
  ['POST',`leads/contracts/${ID}/deliver`,{client_name:'Client'}],['POST',`leads/contracts/${ID}/reserve`,{sirens:['123456789']}],
  ['POST',`leads/assignments/${ID}/release`,{}],['GET','leads/companies/123456789'],['GET','leads/review']]},
 partners:{handle:(r,p)=>handlePartners(r,p,db,json,{enabled:true,origin:'https://prospectos.fr'}),cases:[
  ['GET','partners/admin'],['POST','partners/admin/partners',{name:'Partenaire',company:'Société',siret,email:'partenaire@exemple.test',code:'PART2026'}],
  ['POST',`partners/admin/partners/${ID}/status`,{status:'ACTIVE'}],['POST',`partners/admin/statements/${ID}/paid`,{paid_on:'2026-12-01',reference:'VIR-001'}],
  ['POST',`partners/admin/organizations/${ID}/referral`,{partner_id:null,reason:'Raison du changement'}],
  // Owner decision (13 Dec. 2026, partner space 088): the new partner routes of the cockpit refuse an ordinary account too —
  // the statement lines included (an account that is neither the administrator nor a partner is refused before any read).
  ['GET','partners/admin/organizations?q=boulangerie'],['GET',`partners/admin/statements/${ID}/lines`],['GET',`partners/me/statements/${ID}/lines`],
  ['POST',`partners/admin/partners/${ID}/status`,{status:'TERMINATED'}],['POST',`partners/admin/partners/${ID}/pro-access`,{grant:true}],
  ['POST',`partners/admin/statements/${ID}/invoice`,{received_on:'2026-12-01'}],
  ['POST',`partners/admin/organizations/${ID}/presented`,{partner_id:ID,presented_on:'2026-12-01',note:'Présenté par courriel'}],
  ['POST',`partners/admin/dedicated/${ID}/cashed`,{cashed_on:'2026-12-01'}],['POST',`partners/admin/dedicated/${ID}/refund`,{refunded_total_ht_cents:1000,refunded_on:'2026-12-01'}]]},
 // Owner decision (14 Dec. 2026, migration 095): the self-service watch's lists and « Valider l'envoi » are the administrator's only.
 watch:{handle:(r,p)=>handleWatch(r,p,db,json,{user:{id:ID,email:null},checkout:async()=>{throw Error('never')},annual:async()=>{throw Error('never')},
  availability:()=>({month:false,year:false}),notifyCustomer:async()=>{throw Error('never told before the database said yes')}}),cases:[
  ['GET','watch/admin/deliveries'],['POST',`watch/admin/deliveries/${ID}/validate`,{}]]},
 dedicated:{handle:(r,p)=>handleDedicated(r,p,db,json,{enabled:true,now:()=>new Date('2026-12-12T12:00:00Z')}),cases:[
  ['GET','dedicated/admin'],['GET','dedicated/admin/organizations?q=boulangerie'],
  ['POST','dedicated/admin/proposals',{organization_id:ID,label:'Veille',minimum_eur:100,commission_eur:50,trial_starts_on:'2026-12-01',first_statement_month:'2027-01-01',file_name:'proposition.pdf',pdf_base64:PDF}],
  ['POST',`dedicated/admin/contracts/${ID}/proposal`,{file_name:'proposition.pdf',pdf_base64:PDF}],['POST',`dedicated/admin/contracts/${ID}/terminate`,{}],
  ['POST','dedicated/admin/deliveries',{contract_id:ID,scope:'Semaine',lines:'123456789;Une société;Serris;BODACC;https://www.bodacc.fr/x'}],
  ['POST','dedicated/admin/deliveries',{contract_id:ID,scope:'Semaine',import:{header:{prepared_for:'Client',eyebrow:'e',lead:'l',title_count:1},
   sections:[{key:'transferts',title:'Transferts',subtitle:'s',source:'BODACC',color:'#123456',badge:'b'}],items:[ITEM]},pdf_base64:PDF,pdf_file_name:'livraison.pdf'}]]},
};

test('ordinary account — every administrator API route answers 403 ADMIN_ACCESS_REQUIRED, never data',async()=>{
 const wrong:string[]=[];
 for(const [name,{handle,cases}] of Object.entries(ROUTES))for(const [method,path,body] of cases){
  const r=await handle(req(method,path,body),path.split('?')[0].split('/'));
  const out=r?await r.json() as {code?:string}:null;
  if(r?.status!==403||out?.code!=='ADMIN_ACCESS_REQUIRED')wrong.push(`${name} ${method} ${path} → ${r?.status} ${JSON.stringify(out)}`);
 }
 assert.deepEqual(wrong,[]);
});

test('inventory — every administrator function the API modules call is reached by a case above',()=>{
 const files=['src/cockpit/api.ts','src/leads/api.ts','src/partners/api.ts','src/dedicated/api.ts','src/watch/api.ts'];
 const named=new Set(files.flatMap(f=>[...readFileSync(new URL(`../${f}`,import.meta.url),'utf8').matchAll(/(?:rpc|call)\('([a-z_]+)'/g)].map(m=>m[1])));
 const adminCalled=[...named].filter(n=>ADMIN_FUNCTIONS.includes(n)).sort();
 assert.ok(adminCalled.length>=25,String(adminCalled.length));
 assert.deepEqual(adminCalled.filter(n=>!called.has(n)),[],'an administrator function no case reaches');
});

test('the beta measure route maps the database refusal to 403 as well',()=>{
 const route=readFileSync(new URL('../app/api/v1/[...path]/route.ts',import.meta.url),'utf8');
 const block=route.slice(route.indexOf("if(resource==='admin'&&id==='beta-analytics'"),route.indexOf("if(resource==='export'"));
 assert.match(block,/rpc\('beta_analytics'\)/);
 assert.match(block,/Admin access required'\)\)return json\(\{error:'Accès administrateur requis\.',code:'ADMIN_ACCESS_REQUIRED'\},403\)/);
});

test('visitor not signed in — refused before any route: no session, no database call (401 « Connexion requise »)',async()=>{
 const env={url:process.env.NEXT_PUBLIC_SUPABASE_URL,key:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY};
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.supabase.co';process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';
 try{
  for(const h of [undefined,'','Bearer','Basic abc','Bearer a b'])
   await assert.rejects(authenticatedDb(new Request('https://prospectos.fr/api/v1/cockpit/feed',{headers:h===undefined?{}:{authorization:h}})),/UNAUTHORIZED/,String(h));
 }finally{process.env.NEXT_PUBLIC_SUPABASE_URL=env.url;process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=env.key;if(env.url===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_URL;if(env.key===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
 const route=readFileSync(new URL('../app/api/v1/[...path]/route.ts',import.meta.url),'utf8');
 const handler=route.slice(route.indexOf('async function handler('));
 const first=handler.indexOf('await authenticatedDb(request)');
 for(const h of ['handleDedicated(','handleLeads(','handlePartners(','handleCockpit(','handleWatch(',"rpc('beta_analytics')"])
  assert.ok(first>0&&first<handler.indexOf(h),`${h} is reached only after the session check`);
 assert.match(route,/code==='UNAUTHORIZED'\?401/);
});
