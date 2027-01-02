// A zone of several regions, or the whole of metropolitan France, is searched in full (owner request, 2 Jan. 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import {registryZoneFor,resolveRegistryZone} from '../src/discovery/registry/zone.ts';
import {DEPARTMENTS} from '../src/discovery/geo-fr.ts';
import {WATCH_REGIONS} from '../src/domain/billing-catalog.ts';
import {salesZoneClause} from '../src/discovery/providers/bodacc-sales.ts';

test('two, five or every region: each department of each region is searched, none is left out',()=>{
 for(const n of [2,5,WATCH_REGIONS.length]){const regions=WATCH_REGIONS.slice(0,n),z=resolveRegistryZone(regions.map(r=>r.name).join(', '));
  assert.ok(z?.kind==='departments',`${n} regions`);if(z?.kind!=='departments')return;
  const names=new Set(regions.map(r=>r.name.replace(/['’]/g,"'"))),expected=DEPARTMENTS.filter(d=>names.has(d.region.replace(/['’]/g,"'"))).map(d=>d.code);
  assert.deepEqual([...z.codes].sort(),expected.sort());for(const c of z.codes)assert.ok(salesZoneClause(z).includes(`"${c}"`),c)}
});
test('« France métropolitaine »: the 96 departments, Corse included, never the overseas ones; « France » stays the whole country',()=>{
 for(const text of ['France métropolitaine','toute la France métropolitaine','en France metropolitaine']){const z=registryZoneFor(text);
  assert.ok(z?.kind==='departments',text);if(z?.kind!=='departments')return;
  assert.equal(z.codes.length,96);assert.ok(z.codes.includes('2A')&&z.codes.includes('2B'));assert.ok(z.codes.every(c=>c.length===2));assert.equal(z.label,'France métropolitaine')}
 assert.deepEqual(registryZoneFor('France'),{kind:'country',label:'France entière'});
 assert.equal(registryZoneFor('Atlantide'),null);assert.equal(registryZoneFor('Occitanie, Atlantide'),null,'an unknown place is never skipped in silence');
});
