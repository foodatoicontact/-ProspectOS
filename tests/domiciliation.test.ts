// C1-bis, migration 073 (owner decisions of 6 Dec. 2026): the address fingerprint and the backfill of the last 35 days.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {addressKey,DOMICILIATION_THRESHOLD} from '../src/domain/address-key.ts';
import {runAddressBackfill,addressWindow,ADDRESS_HISTORY_DAYS} from '../src/collect/address-backfill.ts';
import {parseBodacc} from '../src/collect/bodacc.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');

test('the fingerprint: same address, same key, whatever the accents and case; no postal code or street, no key',()=>{
 const a=addressKey({numeroVoie:'12',typeVoie:'RUE',nomVoie:'de la Paix',codePostal:'75002',ville:'Paris'});
 assert.match(a!,/^[0-9a-f]{64}$/);
 assert.equal(addressKey({numeroVoie:'12',typeVoie:'rue',nomVoie:'DE LA PAIX',codePostal:'75002',ville:'PARIS 2'}),a);
 assert.notEqual(addressKey({numeroVoie:'14',typeVoie:'rue',nomVoie:'de la Paix',codePostal:'75002'}),a);
 assert.notEqual(addressKey({numeroVoie:'12',indiceRepetition:'bis',typeVoie:'rue',nomVoie:'de la Paix',codePostal:'75002'}),a);
 assert.equal(addressKey({nomVoie:'de la Paix'}),null);
 assert.equal(addressKey({codePostal:'75002'}),null);
 assert.equal(addressKey(null),null);
 assert.equal(DOMICILIATION_THRESHOLD,5);
 assert.match(read('db/migrations/073_domiciliation.sql'),/published_on between p_day-30 and p_day\)>=5/,'the SQL threshold is the owner\'s');
});

test('a creation and a move carry the fingerprint, never the address',()=>{
 const adresse={numeroVoie:'3',typeVoie:'avenue',nomVoie:'des Tilleuls',codePostal:'77100',ville:'Meaux'};
 const row=(familleavis:string,extra:Record<string,unknown>)=>({id:`A${familleavis}`,dateparution:'2026-12-01',typeavis:'annonce',familleavis,registre:['552100554'],
  url_complete:'https://www.bodacc.fr/x',numerodepartement:'77',ville:'Meaux',cp:'77100',
  listepersonnes:JSON.stringify({personne:{typePersonne:'pm',denomination:'SAS EXEMPLE',numeroImmatriculation:{numeroIdentification:'552 100 554'},adresseSiegeSocial:adresse}}),...extra});
 const {events}=parseBodacc([row('creation',{})],'creation');
 for(const e of events){
  assert.equal((e as {address_key?:string}).address_key,addressKey(adresse));
  assert.doesNotMatch(JSON.stringify(e),/Tilleuls|avenue/i,'the address left the parser');
 }
});

test('the backfill reads again the listed days of the last 35 days, marks each one, and stops before the deadline',async()=>{
 assert.equal(ADDRESS_HISTORY_DAYS,35);
 assert.deepEqual(addressWindow(new Date('2026-12-06T10:00:00Z')),{since:'2026-11-01',until:'2026-12-03'});
 const calls:[string,Record<string,unknown>][]=[];
 const rpc=async(name:string,args:Record<string,unknown>)=>{calls.push([name,args]);
  if(name==='address_days_to_backfill')return [{day:'2026-12-02',family:'creation'},{day:'2026-12-02',family:'modification'},{day:'2026-12-01',family:'vente'}];
  if(name==='ingest_public_events')return {inserted:0};return null};
 const urls:string[]=[];
 const r=await runAddressBackfill(rpc,async url=>{urls.push(url);return []},{at:new Date('2026-12-06T10:00:00Z'),limit:8,deadline:Date.now()+60000,now:Date.now});
 assert.deepEqual(r.days.map(d=>d.family),['creation','modification'],'an unknown family is never read');
 assert.deepEqual(calls.filter(c=>c[0]==='mark_address_backfill_day').map(c=>c[1]),[{p_day:'2026-12-02',p_family:'creation',p_fetched:0},{p_day:'2026-12-02',p_family:'modification',p_fetched:0}]);
 assert.equal(urls.length,2);
 const late=await runAddressBackfill(rpc,async()=>{throw Error('no')},{at:new Date(),limit:8,deadline:Date.now()+1000,now:Date.now});
 assert.equal(late.days.length,0,'no day starts with less than 8 s left');
 const failed=await runAddressBackfill(rpc,async()=>{throw Error('HTTP_429')},{at:new Date(),limit:8,deadline:Date.now()+60000,now:Date.now});
 assert.ok(failed.days.every(d=>d.error==='HTTP_429'));
});

test('the sales-backfill runs also fill the fingerprints, in the time left',()=>{
 const route=read('app/api/cron/sales-backfill/[slot]/route.ts');
 assert.match(route,/runAddressBackfill\(rpc,fetchJson,\{at:new Date\(\),limit:8,deadline:started\+55000,now:Date\.now\}\)/);
});
