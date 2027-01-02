// Owner request (25 Dec. 2026): a creation the register does not know yet is asked for again on the days when companies do
// come in, not three times a night. Nothing is dropped, and no other region waits for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {absentRule,ABSENT_EVERY_PASS_DAYS,ABSENT_RETRY_DAYS,type EnrichSlot} from '../src/collect/absent.ts';
import {enrichConfigFrom,enrichTiers,ENRICH_KINDS} from '../src/collect/config.ts';
import {enrichCompanies} from '../src/collect/run.ts';
import {addDays} from '../src/dedicated/model.ts';
// '974': a region not on sale (La Réunion). In mainland France only Corse stays closed since January 2027.
const T='2026-12-25',OPEN=['75','50'],env={PUBLIC_EVENTS_COLLECT_ENABLED:'true',PUBLIC_EVENTS_ENRICH_DEPARTMENTS:'75,50,974'};
type Notice={siren:string;department:string;kind:string;day:string;knownFrom?:string;read?:boolean};
// The database and the register, day by day: sirens_to_enrich answers like the real function (never read, since a day,
// most recent first, at most p_limit).
function world(notices:Notice[]){
 const asked:{day:string;slot:string;siren:string}[]=[];
 const night=async(day:string,slot:EnrichSlot|undefined,limit=1800)=>{
  const at=new Date(`${day}T04:30:00Z`);
  const c=enrichConfigFrom(env,at,{deadline:1e12,now:()=>0,sleep:async()=>{}},slot)!;
  const rpc=async(name:string,a:any)=>{
   if(name==='sirens_to_enrich')return notices.filter(n=>!n.read&&n.day<day&&a.p_departments.includes(n.department)&&a.p_kinds.includes(n.kind)&&n.day>=a.p_since)
    .sort((x,y)=>y.day.localeCompare(x.day)).slice(0,a.p_limit).map(n=>n.siren);
   return 0};
  const fetchJson=async(url:string)=>{const q=new URL(url).searchParams.get('q')!;asked.push({day,slot:slot??'',siren:q});
   const n=notices.find(x=>x.siren===q)!;if(!n.knownFrom||n.knownFrom>day)return {results:[]};
   n.read=true;return {results:[{siren:q,etat_administratif:'A',nature_juridique:'5710'}]}};
  await enrichCompanies(rpc as never,fetchJson as never,{...c,enrich:{...c.enrich,limit}},{enriched:0,enrichFailed:0});
 };
 return {asked,night};
}
const slots:EnrichSlot[]=['1','2','3'];
test('absent 1 — a creation never found: asked on the chosen days only, at most once a night after two days, then no more after 30 days',async()=>{
 const w=world([{siren:'900000001',department:'75',kind:'CREATION',day:T}]);
 for(let d=1;d<=34;d++)for(const s of slots)await w.night(addDays(T,d),s,3);
 // Limit 3: the last pass has room here, so it asks once a night; the calendar itself is checked in « absent 2 ».
 const byDay=new Map<string,number>();for(const a of w.asked)byDay.set(a.day,(byDay.get(a.day)??0)+1);
 for(const [day,n] of byDay){const age=(Date.parse(day)-Date.parse(T))/864e5;assert.ok(age<=30,`asked ${age} days after the notice`);
  assert.ok(n<=(age<=ABSENT_EVERY_PASS_DAYS?3:2),`${n} times on day ${age}`)}
});
test('absent 2 — the first pass asks on days 1, 2, 3, 8 to 11, 14, 18, 21, 25 and 29; the second only on days 1 and 2',()=>{
 const ages=(slot:EnrichSlot)=>{const out:number[]=[];for(let age=1;age<=30;age++){const today=addDays(T,age);
  const hit=absentRule(enrichTiers([...OPEN,'974'],today),ENRICH_KINDS,OPEN,today,slot).some(t=>t.departments.includes('75')&&(t.kinds??ENRICH_KINDS).includes('CREATION')&&t.since<=T&&(!t.before||T<t.before));
  if(hit)out.push(age)}return out};
 assert.deepEqual(ages('1'),[1,2,3,8,9,10,11,14,18,21,25,29]);
 assert.deepEqual(ages('2'),[1,2]);
 assert.equal(ages('3').length,30,'the last pass keeps everything left, at the very end');
 for(let i=1;i<ABSENT_RETRY_DAYS.length;i++)assert.ok(ABSENT_RETRY_DAYS[i]![0]-ABSENT_RETRY_DAYS[i-1]![1]<=5,'never more than five days between two tries');
});
test('absent 3 — a company that comes in on any day from 1 to 29 is found, at most four days later, even when no pass has spare time',async()=>{
 for(let known=1;known<=29;known++){
  const w=world([{siren:'900000001',department:'75',kind:'CREATION',day:T,knownFrom:addDays(T,known)}]);let found=0;
  // The third pass is always full (other regions): only the first two passes are played.
  for(let d=1;d<=30&&!found;d++)for(const s of ['1','2'] as EnrichSlot[]){await w.night(addDays(T,d),s);if(w.asked.length&&addDays(T,d)>=addDays(T,known)&&w.asked.at(-1)!.day===addDays(T,d))found=d}
  assert.ok(found>=known&&found-known<=4,`known on day ${known}, found on day ${found}`);
 }
});
test('absent 4 — the freed reads go to the other regions, and what is left of the open regions comes last',async()=>{
 const today=addDays(T,1);
 // 40 creations of an open region missing for 5 days, 30 creations of another region never asked for; 30 reads a pass.
 const make=()=>[...Array.from({length:40},(_,i)=>({siren:String(900000000+i),department:'75',kind:'CREATION',day:addDays(today,-5)})),
  ...Array.from({length:30},(_,i)=>({siren:String(800000000+i),department:'974',kind:'CREATION',day:addDays(today,-20),knownFrom:T}))];
 const before=make(),b=world(before);await b.night(today,undefined,30);
 assert.equal(before.filter(n=>n.department==='974'&&n.read).length,0,'without the rule the other region waits');
 const after=make(),a=world(after);for(const s of slots)await a.night(today,s,30);
 assert.equal(after.filter(n=>n.department==='974'&&n.read).length,30,'with the rule the other region is read');
 const order=a.asked.map(x=>x.siren[0]);assert.ok(order.lastIndexOf('8')<order.indexOf('9'),'the missing ones come after');
 assert.ok(a.asked.some(x=>x.siren.startsWith('9')&&x.slot==='3'),'and they are asked again once there is room');
});
test('absent 5 — takeovers, head-office moves and the regions not on sale keep their order; without a pass number nothing changes',()=>{
 const base=enrichTiers([...OPEN,'974'],T);
 for(const slot of slots){const t=absentRule(base,ENRICH_KINDS,OPEN,T,slot);
  assert.ok(t.some(x=>x.departments.join()==='974'&&!x.kinds&&!x.before&&x.since===addDays(T,-30)),'other region untouched');
  assert.ok(t.some(x=>x.departments.join()==='75,50'&&x.since===addDays(T,-14)&&x.kinds?.join()==='ETABLISSEMENT,TRANSFERT_SIEGE,VENTE_FONDS'));
  assert.ok(t.some(x=>x.departments.join()==='75,50'&&x.since===addDays(T,-30)&&x.kinds?.join()==='ETABLISSEMENT,TRANSFERT_SIEGE,VENTE_FONDS'))}
 const rt={deadline:0,now:()=>0,sleep:async()=>{}};
 assert.deepEqual(enrichConfigFrom(env,new Date(`${T}T04:30:00Z`),rt)!.enrich.tiers,base);
 assert.deepEqual(absentRule([{departments:['974'],since:addDays(T,-30)}],ENRICH_KINDS,OPEN,T,'1'),[{departments:['974'],since:addDays(T,-30)}],'no open region listed: nothing changes');
});
