// Étape 1 (mesure, owner decision of 6 Dec. 2026; migration 071, tests/measure-test-accounts-db.mjs for the database):
// the cockpit's 48-hour indicator (counts only, raw numbers always next to a percentage) and the « compte de test » switch
// on a client's sheet. The database decides who may read or change them; the API only shapes the requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleCockpit,ACTIVATION_DAYS} from '../src/cockpit/api.ts';
import {activationLines,activationNote,type Activation} from '../src/cockpit/activation.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status});
const ID='00000000-0000-4000-8000-0000000000c1';
const recorder=(data:unknown)=>{const calls:[string,unknown][]=[];return {calls,db:{rpc:async(fn:string,a?:unknown)=>{calls.push([fn,a]);return {data,error:null}}} as any}};
const refuse=(message:string,code='P0001')=>({rpc:async()=>({data:null,error:{message,code}})}) as any;
const A:Activation={days:30,measure_from:'2026-12-05T08:00:00Z',list_measure_from:null,created:7,excluded:2,not_measured:1,in_progress:1,eligible:3,opened_48h:1,list_eligible:0,listed_48h:0};

test('indicator — GET cockpit/activation, 7, 30 or 90 days only; the database refuses anyone but the administrator',async()=>{
 assert.deepEqual([...ACTIVATION_DAYS],[7,30,90]);
 const get=(db:any,q='')=>handleCockpit(new Request(`https://x/api/v1/cockpit/activation${q}`),['cockpit','activation'],db,json,{});
 const r=recorder(A);
 assert.equal((await get(r.db,'?days=7'))!.status,200);assert.equal((await get(r.db))!.status,200,'30 days by default');
 assert.deepEqual(r.calls,[['admin_activation',{p_days:7}],['admin_activation',{p_days:30}]]);
 for(const q of ['?days=5','?days=abc','?days=365'])assert.equal((await get(r.db,q))!.status,422,q);
 assert.equal(r.calls.length,2,'an invalid period never reaches the database');
 assert.equal((await get(refuse('Admin access required','42501'),'?days=30'))!.status,403);
});

test('test accounts — GET the list, POST {test} on a sheet; anything else refused before the database',async()=>{
 const list=recorder([{organization_id:ID,marked_at:'2026-12-06T10:00:00Z'}]);
 const res=await handleCockpit(new Request('https://x/api/v1/cockpit/test-accounts'),['cockpit','test-accounts'],list.db,json,{});
 assert.deepEqual(await res!.json(),{accounts:[{organization_id:ID,marked_at:'2026-12-06T10:00:00Z'}]});
 const post=(db:any,body:string,id=ID)=>handleCockpit(new Request(`https://x/api/v1/cockpit/clients/${id}/test-account`,{method:'POST',body}),['cockpit','clients',id,'test-account'],db,json,{});
 const r=recorder({organization_id:ID,test_account:true,changed:true});
 assert.equal((await post(r.db,'{"test":true}'))!.status,200);assert.equal((await post(r.db,'{"test":false}'))!.status,200);
 assert.deepEqual(r.calls,[['admin_set_test_account',{p_org:ID,p_test:true}],['admin_set_test_account',{p_org:ID,p_test:false}]]);
 for(const b of ['{}','{"test":"yes"}','{"test":true,"org":"x"}'])assert.equal((await post(r.db,b))!.status,422,b);
 assert.equal((await post(r.db,'not json'))!.status,400);
 assert.equal((await post(r.db,'{"test":true}','nope'))!.status,404,'an organization id is a UUID');
 assert.equal(r.calls.length,2);
 assert.equal((await post(refuse('Admin access required','42501'),'{"test":true}'))!.status,403);
 assert.equal((await post(refuse('admin_client_not_found','P0002'),'{"test":true}'))!.status,404);
});

test('tile — raw numbers next to the percentage; what is left aside said plainly; no percentage over nothing',()=>{
 const l=activationLines(A);
 assert.deepEqual(l.map(x=>[x.label,x.value]),[['Comptes créés','7'],['Fiche ouverte en moins de 48 h','1 / 3'],['Première liste en moins de 48 h','0 / 0']]);
 assert.equal(l[0].detail,'sur 30 jours · 2 exclus (test ou administrateur)');
 assert.equal(l[1].detail,'33 %');
 assert.equal(l[2].detail,'aucun compte mesurable sur la période');
 assert.equal(activationNote(A),'1 compte de moins de 48 h, en cours · 1 compte créé avant le début de la mesure, non mesuré');
 assert.equal(activationNote({...A,in_progress:0,not_measured:2}),'2 comptes créés avant le début de la mesure, non mesurés');
 assert.equal(activationNote({...A,in_progress:0,not_measured:0}),'');
});

test('screen — the tile sits on the Clients screen; the switch is on the sheet, its state from the database',()=>{
 const ui=read('../src/ui/v2/cockpit/CockpitClients.tsx');
 assert.match(ui,/<CockpitActivation api=\{api\} refresh=\{refresh\}\/>/);
 assert.match(ui,/api\(`cockpit\/clients\/\$\{sheet\.organization\.id\}\/test-account`,'POST',\{test\}\)/);
 assert.match(ui,/testAccount=\{tests\.has\(sheet\.organization\.id\)\}/);
 assert.match(ui,/api\('cockpit\/test-accounts'\)/);
 const tile=read('../src/ui/v2/cockpit/CockpitActivation.tsx');
 assert.match(tile,/api\(`cockpit\/activation\?days=\$\{days\}`\)/);
 assert.doesNotMatch(tile+ui,/\.from\(|service_role|SUPABASE_SERVICE/,'the browser only calls the API');
});
