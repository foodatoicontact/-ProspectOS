// Owner request (27 Dec. 2026) — a day without a new company: « Rien de nouveau aujourd'hui. Nous relisons les annonces chaque
// nuit. » with the date of the last reading, then the companies of the previous days still to call; when there is none left, a
// button « Agrandir ma zone ». And the welcome after the address is confirmed: shown once.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleLastReading} from '../src/nba/last-reading.ts';
import {readOn,todayV2} from '../src/ui/v2/today/model.ts';
import {CALM_ROWS,EXAMPLE_ROWS} from '../src/ui/v2/today/fixture.ts';
import './helpers/tsx.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const P='11111111-1111-4111-8111-111111111111',NOW=new Date('2026-12-27T08:00:00Z');
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s});
type Row=Record<string,unknown>|null;
function db(tables:Record<string,{data:Row;error?:unknown}|'throw'>,calls:unknown[]=[]){
 return {from:(t:string)=>{const b:any={maybeSingle:async()=>{const r=tables[t];if(r==='throw')throw new Error('x');return {data:r?.data??null,error:r?.error??null}}};
  for(const k of ['select','eq','gte','order','limit'])b[k]=(...a:unknown[])=>{calls.push([t,k,...a]);return b};return b}} as any}
const ask=(o:{member?:any;admin?:any;path?:string[];method?:string;now?:Date;adminThrows?:boolean})=>handleLastReading(new Request('https://x',{method:o.method??'GET'}),o.path??['projects',P,'last-reading'],
 o.member??db({projects:{data:{id:P}},notice_reviews:{data:null}}),json,{admin:()=>{if(o.adminThrows)throw new Error('no key');return o.admin??db({public_event_runs:{data:{created_at:'2026-12-27T03:38:00Z'}}})},now:()=>o.now??NOW});
const body=async(r:Response|null)=>[r!.status,await r!.json()];

test('the last reading — the date of the notices, and whether a company of this project arrived since midnight in Paris',async()=>{
 assert.deepEqual(await body(await ask({})),[200,{read_at:'2026-12-27T03:38:00Z',new_today:false}]);
 const came=(at:string,now=NOW)=>ask({member:db({projects:{data:{id:P}},notice_reviews:{data:{created_at:at}}}),now}).then(r=>r!.json()).then(b=>b.new_today);
 assert.equal(await came('2026-12-27T04:10:00Z'),true);assert.equal(await came('2026-12-26T22:59:00Z'),false,'yesterday 23 h 59 in Paris');
 assert.equal(await came('2026-12-26T23:01:00Z'),true,'one minute past midnight in Paris, still the 26th in UTC');
});
test('the last reading — only a member of the project, only a confirmed company of it, and nothing said when it cannot be read',async()=>{
 assert.equal((await ask({member:db({projects:{data:null}})}))!.status,404,'the member’s own access decides');assert.equal((await ask({path:['projects','x','last-reading']}))!.status,404);
 assert.equal(await ask({method:'POST'}),null);assert.equal(await ask({path:['projects',P,'other']}),null);
 const calls:any[]=[];await ask({member:db({projects:{data:{id:P}},notice_reviews:{data:null}},calls)});
 for(const f of [['project_id',P],['action','CONFIRMED']])assert.ok(calls.some(c=>c[0]==='notice_reviews'&&c[1]==='eq'&&c[2]===f[0]&&c[3]===f[1]),f[0]);
 const seen:any[]=[];await ask({admin:db({public_event_runs:{data:null}},seen)});assert.deepEqual(seen.find(c=>c[1]==='select'),['public_event_runs','select','created_at'],'a date, nothing else');
 assert.deepEqual(await body(await ask({adminThrows:true})),[200,{read_at:null,new_today:false}]);
 assert.deepEqual(await body(await ask({member:db({projects:{data:{id:P}},notice_reviews:{data:null,error:{}}}),admin:db({public_event_runs:'throw'})})),[200,{read_at:null,new_today:null}]);
 assert.match(read('app/api/v1/[...path]/route.ts'),/await handleLastReading\(request,path,db,json,\{admin:createAdminClient,now:\(\)=>new Date\(\)\}\)/);
});
test('the date — in words, Paris time',()=>{
 assert.equal(readOn('2026-12-27T03:38:00Z','fr'),'27 décembre à 4\u00a0h\u00a038');assert.equal(readOn('2026-12-31T23:05:00Z','fr'),'1er janvier à 0\u00a0h\u00a005');
 assert.equal(readOn('2026-07-02T02:08:00Z','en'),'2 July at 4:08');assert.equal(readOn('pas une date','fr'),null);
});
test('the quiet day — the words, the companies still to call, the button; never when it is not known',()=>{
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 for(const s of ["nothingNew:'Rien de nouveau aujourd’hui.'","everyNight:'Nous relisons les annonces chaque nuit.'","`Dernière relecture : ${d}.`","widen:'Agrandir ma zone'","`${n} entreprises encore à\\u00a0appeler`"])assert.ok(ui.includes(s),s);
 // Said only when the server says that nothing arrived, and every company shown arrived before today; not while the trial’s own line
 // explains the day, nor while the list is being prepared (tests/today-list-refused.test.ts).
 assert.match(ui,/const nothingNew=reading\?\.new_today===false&&!explains&&\(calm\|\|of\('contact'\)\.every\(c=>c\.arrived!==null&&c\.arrived<parisDay\(new Date\(\)\)\)\);/);
 assert.match(ui,/calm=!!model&&!first&&!preparing&&hasTarget!==false&&hasTarget!==null&&trial!==null&&reading!==undefined&&!explains;/);
 assert.match(ui,/\{calm&&onTarget&&<p className="pos-today__widen"><Button size="lg" variant="primary" onClick=\{onTarget\}/);
 assert.match(ui,/\{first&&nothingNew&&<h3 className="pos-today__still">\{t\.stillToCall\(model!\.counts\.contact\)\}<\/h3>\}/);
 // The day a company arrived, in Paris: the evening of the 26th in UTC is already the 27th.
 const late=EXAMPLE_ROWS.map(r=>r.lead?{...r,lead:{...r.lead,verified_at:'2026-12-26T23:30:00Z'}}:r);
 assert.ok(todayV2(late,'fr').cards.filter(c=>c.section==='contact').every(c=>c.arrived==='2026-12-27'));
 assert.ok(todayV2(CALM_ROWS,'fr').cards.filter(c=>c.section==='contact').every(c=>c.arrived==='2026-12-20'));
});
test('the welcome — on the first screen only; every other notice is left alone',async()=>{
 const {welcomeStep}=await import('../src/ui/v2/shell/WelcomeOnce.tsx');
 let first:string|null=null;const step=(shown:boolean,view:string)=>{const s=welcomeStep(first,shown,view);first=s.first;return s.done};
 assert.deepEqual([step(false,'today'),step(true,'icp'),step(true,'icp'),step(true,'today')],[false,false,false,true]);
 assert.equal(step(false,'today'),false);assert.equal(first,null);
 const page=read('app/page.tsx');const v2=page.slice(page.indexOf(' if(v2){'));
 assert.match(v2,/<v2\.WelcomeOnce notice=\{notice\} welcome=\{tr\('auth\.emailConfirmed'\)\}/);
 assert.equal(page.match(/setNotice\(tr\('auth\.emailConfirmed'\)\)/g)!.length,1,'said by one line of the page');
});
