// PR C, step C1 — the API of the client's entry (src/onboarding/api.ts), with the site, the register, the communes and the
// database faked. Owner decisions (6 Dec. 2026): the client's own site first; candidates when no number (the person
// chooses, never chosen for them); the confirmation screen never says ICP, NAF nor poids; counts only from the database.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {handleOnboarding,readPhrase,type OnboardingDeps} from '../src/onboarding/api.ts';
import {FORBIDDEN_WORDS} from '../src/onboarding/proposal.ts';

const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
const DETEC={siren:'989875547',nom_raison_sociale:'DETEC INCENDIE',activite_principale:'46.69B',statut_diffusion:'O',
 siege:{libelle_commune:'ANNET-SUR-MARNE',code_postal:'77410',departement:'77',latitude:'48.9247',longitude:'2.7203'}};
const PROTEC={siren:'523383396',nom_raison_sociale:'PROTEC-MINERAL',activite_principale:'81.29B',statut_diffusion:'O',siege:{libelle_commune:'MARTILLAC',code_postal:'33650',departement:'33'}};
const registry=(rows:unknown[])=>(async(url:string)=>{const q=new URL(url).searchParams.get('q')??'';return json({results:rows.filter((r:any)=>/^\d{9}$/.test(q)?r.siren===q:true)})}) as unknown as typeof fetch;
const deps=(pages:{url:string;html:string}[],rows:unknown[]):OnboardingDeps=>({readPages:async()=>pages,fetch:registry(rows),
 communes:async()=>[{nom:'Meaux',codeDepartement:'77',centre:{coordinates:[2.8877,48.9601]}},{nom:'Noisy-le-Grand',codeDepartement:'93',centre:{coordinates:[2.5532,48.8366]}},{nom:'Provins',codeDepartement:'77',centre:{coordinates:[3.2995,48.5594]}}]});
const post=(path:string,body:unknown,method='POST')=>new Request(`https://x/api/v1/${path}`,{method,body:JSON.stringify(body)});
const nodb={} as never;
const run=async(path:string,body:unknown,d:OnboardingDeps,db:unknown=nodb,method='POST')=>{const r=await handleOnboarding(post(path,body,method),path.split('/'),db as never,json,d);return {status:r!.status,body:await r!.json() as any}};

test('site with its legal number: identified, trade agreed, plain-words proposal, zone of 30 km',async()=>{
 const html='<title>Détec Incendie – sécurité incendie</title><meta name="description" content="Extincteurs, désenfumage, alarme incendie"><p>SIRET 989 875 547 00014</p>';
 const r=await run('onboarding/site',{website:'https://detec-incendie.com'},deps([{url:'https://detec-incendie.com/',html}],[DETEC]));
 assert.equal(r.status,200);assert.equal(r.body.outcome,'IDENTIFIED');assert.equal(r.body.client.siren,'989875547');
 assert.equal(r.body.trade.decision,'AGREED');assert.deepEqual(r.body.proposals.map((p:any)=>p.trade_key),['securite-incendie']);
 const p=r.body.proposals[0];
 assert.deepEqual(p.zone.communes,['77|meaux','93|noisy le grand']);assert.equal(p.zone.radius_km,30);
 assert.match(p.sentence,/^Vous êtes dans la sécurité incendie à Annet-sur-Marne\. On vous propose les entreprises \(restaurants et bars, hôtels/);
 assert.doesNotMatch(JSON.stringify({s:p.sentence,e:p.events,t:p.targets.map((x:any)=>x.label)}),FORBIDDEN_WORDS);
 assert.deepEqual(p.events.map((e:any)=>e.key),['TRANSFERT','REPRISE','CREATION']); // Owner decision (22 Dec. 2026): v8 no « nouvel établissement », v9 no merger.
});
test('site without a number: 2–3 candidates from the name and the postal code it shows — never chosen for the person',async()=>{
 const html='<title>Protec Minéral | nettoyage et traitement des minéraux</title><p>Zone artisanale 33650 MARTILLAC</p>';
 const r=await run('onboarding/site',{website:'https://protec-mineral.fr'},deps([{url:'https://protec-mineral.fr/',html}],[PROTEC]));
 assert.equal(r.body.outcome,'CANDIDATES');assert.equal(r.body.reason,'NAME_ONLY');
 assert.deepEqual(r.body.candidates.map((c:any)=>c.siren),['523383396']);assert.equal(r.body.proposals,undefined);
 const chosen=await run('onboarding/candidate',{siren:'523383396'},deps([],[PROTEC]));
 assert.equal(chosen.body.client.name,'PROTEC-MINERAL');assert.equal(chosen.body.trade.decision,'UNKNOWN');
});
test('a register or directory site is never read as the client\'s own',async()=>{
 const r=await run('onboarding/site',{website:'https://www.pappers.fr/entreprise/x'},deps([],[]));
 assert.deepEqual(r.body,{outcome:'NOT_FOUND',reason:'DIRECTORY_SITE'});
});
test('secours n°1: the free phrase goes through the same dictionary',()=>{
 const r=readPhrase('Je vends des extincteurs à des restaurants dans le Rhône');
 assert.deepEqual(r.trades.map(t=>t.key),['securite-incendie']);assert.equal(r.department,'69');
 assert.deepEqual(r.named(r.trades[0]!),['restaurants']);
 assert.deepEqual(readPhrase('je fais du jardinage').trades,[]);
});
import {EVERY_ACTIVITY} from '../src/onboarding/preview-naf.ts';
test('preview: the targets\' activity codes and the zone go to the database; counts come back as they are',async()=>{
 let args:any=null;const calls:any[]=[];const db={rpc:async(fn:string,a:unknown)=>{args={fn,...(a as object)};calls.push(args);return {data:{days:30,events:{TRANSFERT:{contactable:3,opposed_hidden:1}}},error:null}}};
 const id='00000000-0000-4000-8000-000000000001';
 const r=await run(`projects/${id}/watch-preview`,{trade_key:'securite-incendie',targets:['restaurants','hotels'],departments:['77'],communes:['93|noisy le grand'],events:['TRANSFERT']},deps([],[]),db);
 assert.equal(r.status,200);assert.equal(args.fn,'watch_preview');assert.deepEqual(args.p_naf,['56.10','56.30','55.10']);assert.equal(args.p_days,30);
 const all=await run(`projects/${id}/watch-preview`,{trade_key:'expert-comptable',targets:['toutes'],departments:['77'],communes:[],events:['CEDANT']},deps([],[]),db);
 // Owner decision (7 Dec. 2026): « toutes » counts every company; its priority count leaves distance selling out (47.91A /
 // 47.91B are never a priority target, for every trade) — a second, explicit list. Owner request (26 Dec. 2026): holdings
 // and property companies are left out, so that the count and the trial are the same list (EVERY_ACTIVITY).
 assert.equal(all.status,200);assert.deepEqual(calls.at(-2).p_naf,[...EVERY_ACTIVITY]);
 assert.ok(!args.p_naf.some((p:string)=>'47.91A'.startsWith(p)||'47.91B'.startsWith(p)));assert.ok(args.p_naf.includes('47.99'));
 const bad=await run(`projects/${id}/watch-preview`,{trade_key:'securite-incendie',targets:['restaurants'],departments:[],communes:[],events:['TRANSFERT']},deps([],[]),db);
 assert.equal(bad.status,422);
});
test('profile: the events the trade does not use are dropped, the table version is the server\'s',async()=>{
 let row:any=null;const id='00000000-0000-4000-8000-000000000001';
 const db={from:(t:string)=>t==='projects'?{select:()=>({eq:()=>({maybeSingle:async()=>({data:{id,organization_id:'org'},error:null})})})}
  // Owner decision (2026-12-07, migration 076): saving the profile also writes the project's criteria 40 / 30 / 30 when it
  // has none (or the starter ones) — the ICP table is answered here.
  :t==='icps'?{select:()=>({eq:()=>({maybeSingle:async()=>({data:icp,error:null})})}),insert:async(r:unknown)=>{written=r;return {error:null}},
   update:(r:unknown)=>({eq:async()=>{written=r;return {error:null}}})}
  :{upsert:async(r:unknown)=>{row=r;return {error:null}}}};
 let icp:unknown=null,written:any=null;
 const body={source:'SITE',client_siren:'989875547',trade_key:'securite-incendie',targets:['restaurants','inconnu'],departments:['77'],
  communes:['77|meaux'],events:['TRANSFERT','CEDANT'],radius_km:30,centre_label:'Annet-sur-Marne'};
 const r=await run(`projects/${id}/watch-profile`,body,deps([],[]),db,'PUT');
 assert.equal(r.status,200);assert.deepEqual(row.events,['TRANSFERT']);assert.deepEqual(row.targets,[{key:'restaurants',naf:['56.10','56.30']}]);
 // Owner decision (12 Dec. 2026): table v3 (sentences « pourquoi maintenant »). The organisation check, swallowed by a
 // comment since v2, is restored.
 // Owner decision (23 Dec. 2026): table v10 (ten new trades).
 // Owner request (27 Dec. 2026): table v11 (a transfer is never a change of premises).
 // Owner request (2 Jan. 2027): table v12 (forklifts and handling equipment).
 assert.equal(row.table_version,'v12-2027-01-02'); // Owner decision (22 Dec. 2026): table v8 (wording; establishment sentences removed).
assert.equal(row.organization_id,'org');
 assert.equal(r.body.criteria,'set');assert.deepEqual(written.criteria.map((c:any)=>[c.key,c.weight]),[['zone',40],['event',30],['activity',30]]);
 // Criteria a person wrote are never replaced.
 icp={project_id:id,criteria:[{key:'mine',label:'Mon critère',weight:100}]};written=null;
 const kept=await run(`projects/${id}/watch-profile`,body,deps([],[]),db,'PUT');
 assert.equal(kept.body.criteria,'kept');assert.equal(written,null);
});
// Owner decision (20 Dec. 2026, migration 093): « C'est bon » fills the trial only with TRIAL_AUTOFILL_ENABLED.
test('trial fill at « C\'est bon »: only with TRIAL_AUTOFILL_ENABLED; without it, no call and the save still succeeds',async()=>{
 const id='00000000-0000-4000-8000-000000000001';const calls:string[]=[];
 const db={rpc:async(n:string)=>{calls.push(n);return {data:{state:'done',added:3},error:null}},
  from:(t:string)=>t==='projects'?{select:()=>({eq:()=>({maybeSingle:async()=>({data:{id,organization_id:'org'},error:null})})})}
  :t==='icps'?{select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})}),insert:async()=>({error:null})}
  :{upsert:async()=>({error:null})}};
 const body={source:'SITE',client_siren:'989875547',trade_key:'securite-incendie',targets:['restaurants'],departments:['77'],
  communes:['77|meaux'],events:['TRANSFERT'],radius_km:30,centre_label:'Annet-sur-Marne'};
 const before=process.env.TRIAL_AUTOFILL_ENABLED;
 try{
  delete process.env.TRIAL_AUTOFILL_ENABLED;
  const off=await run(`projects/${id}/watch-profile`,body,deps([],[]),db,'PUT');
  assert.equal(off.status,200);assert.equal(off.body.trial_fill,null);assert.deepEqual(calls,[],'no fill without the switch');
  process.env.TRIAL_AUTOFILL_ENABLED='true';
  const on=await run(`projects/${id}/watch-profile`,body,deps([],[]),db,'PUT');
  assert.equal(on.status,200);assert.deepEqual(calls,['fill_trial_today']);assert.deepEqual(on.body.trial_fill,{state:'done',added:3});
 }finally{if(before===undefined)delete process.env.TRIAL_AUTOFILL_ENABLED;else process.env.TRIAL_AUTOFILL_ENABLED=before}
});
test('C1-bis: priority targets before the secondary ones — the counts say how many of each',async()=>{
 const calls:any[]=[];const id='00000000-0000-4000-8000-000000000001';
 const db={rpc:async(_fn:string,a:any)=>{calls.push(a);const first=a.p_naf.length===2;
  return {data:{days:30,events:{TRANSFERT:{contactable:first?60:266,opposed_hidden:first?55:206}}},error:null}}};
 const r=await run(`projects/${id}/watch-preview`,{trade_key:'securite-incendie',targets:['restaurants','tertiaire'],departments:['77'],communes:[],postal_codes:['75020'],events:['TRANSFERT']},deps([],[]),db);
 assert.equal(r.status,200);assert.equal(calls.length,2);assert.deepEqual(calls[1].p_naf,['56.10','56.30']);assert.deepEqual(calls[0].p_postal_codes,['75020']);
 assert.deepEqual(r.body.events.TRANSFERT,{contactable:266,opposed_hidden:206,first:60,second:206});
});
