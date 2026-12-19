import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeNafGroups} from '../src/discovery/registry/naf.ts';
import {registryZoneFor,resolveRegistryZone,isWholeFrance,inZone,zoneDepartments} from '../src/discovery/registry/zone.ts';
import {registryUrl} from '../src/discovery/providers/registry.ts';
import {employeeTranchesFor} from '../src/discovery/registry/admission.ts';
import {summarizeRuns} from '../src/discovery/run-history.ts';
// Owner decision (14 Dec. 2026, partner feedback « PME du BTP de 20 à 199 salariés partout en France → 0 résultat »):
// the building trades and the whole country are read by the register search; an unreadable zone or activity is said.
// Owner decision (19 Dec. 2026): filter rather than remove — BTP without real-estate development (41.10) by default,
// development on its own words, each trade family searchable alone (the most precise group wins).
test('BTP words map to the construction work of section F, without real-estate development, never guessed from a trade word',()=>{
 for(const w of ['bâtiment','BTP','Bâtiments','construction']){const r=proposeNafGroups([w]);assert.deepEqual(r.groups.map(g=>g.key),['btp'],w);
  const codes=r.groups[0]!.codes;assert.ok(codes.includes('41.20A')&&codes.includes('42.11Z')&&codes.includes('43.32A'));assert.ok(!codes.some(c=>c.startsWith('41.10')),'no real-estate development by default')}
 const fam=(t:string)=>proposeNafGroups([t]).groups.map(g=>g.key);
 assert.deepEqual(fam('gros-oeuvre'),['gros_oeuvre']);assert.deepEqual(fam('gros œuvre'),['gros_oeuvre']);assert.deepEqual(fam('maçonnerie'),['gros_oeuvre']);
 assert.deepEqual(fam('second-oeuvre'),['second_oeuvre']);assert.deepEqual(fam('second œuvre'),['second_oeuvre']);
 assert.deepEqual(fam('génie civil'),['genie_civil']);assert.deepEqual(fam('travaux publics'),['genie_civil']);
 assert.deepEqual(fam('promotion immobilière'),['promotion_immobiliere']);assert.deepEqual(fam('promoteurs immobiliers'),['promotion_immobiliere']);
 assert.deepEqual(proposeNafGroups(['BTP','second œuvre']).groups.map(g=>g.key),['second_oeuvre'],'the most precise wins');
 assert.deepEqual(proposeNafGroups(['BTP','promotion immobilière']).groups.map(g=>g.key),['btp','promotion_immobiliere'],'development added on request');
 assert.deepEqual(proposeNafGroups(['construction de bâtiments']).groups.map(g=>g.key),['gros_oeuvre']);
 assert.deepEqual(proposeNafGroups(['plâtrerie']).groups,[]);assert.deepEqual(proposeNafGroups(['plâtrerie']).unmapped,['plâtrerie']);
 assert.deepEqual(proposeNafGroups(['industriel','agroalimentaire']).groups.map(g=>g.key),['agroalimentaire'],'existing narrowing unchanged');
 assert.deepEqual(proposeNafGroups(['industriel','bâtiment']).groups.map(g=>g.key),['industriel','btp'],'C and F are disjoint: both kept');
});
test('« France » is the whole country for the register only; other sources unchanged',()=>{
 for(const l of ['France','france','Toute la France','partout en France','France entière'])assert.ok(isWholeFrance(l),l);
 assert.ok(!isWholeFrance('Hérault'));assert.ok(!isWholeFrance('Île-de-France'));
 assert.deepEqual(registryZoneFor('France'),{kind:'country',label:'France entière'});
 assert.equal(resolveRegistryZone('France'),null,'BODACC sales / public records keep their behaviour');
 assert.equal(zoneDepartments('France'),null);
 assert.deepEqual(registryZoneFor('Hérault'),resolveRegistryZone('Hérault'));
 assert.equal(inZone({kind:'country',label:'France entière'},{region:'76',commune:'34172'}),true);
});
test('the register query: section F, 20–199 employees, no geographic parameter for the whole country',()=>{
 const [g]=proposeNafGroups(['bâtiment']).groups;const tr=employeeTranchesFor({min:20,max:199});
 assert.deepEqual(tr,['12','21','22']);
 const u=registryUrl(g!,{kind:'country',label:'France entière'},tr,1);
 assert.equal(u.searchParams.get('section_activite_principale'),null);assert.ok(!(u.searchParams.get('activite_principale')??'').includes('41.10'));assert.ok((u.searchParams.get('activite_principale')??'').includes('43.32A'));assert.equal(u.searchParams.get('tranche_effectif_salarie'),'12,21,22');
 assert.equal(u.searchParams.get('region'),null);assert.equal(u.searchParams.get('departement'),null);
 assert.equal(registryUrl(g!,resolveRegistryZone('Hérault')!,tr,1).searchParams.get('departement'),'34');
});
test('a search that could not start says why (zone / activity), never a silent 0',()=>{
 const row=(codes:string)=>({id:'00000000-0000-4000-8000-000000000001',query:'',location:'x',categories:[],provider:'registry',filters_json:{},status:'completed',started_at:'2026-12-14T21:00:00Z',result_count:0,metrics:{search_failure_codes:codes}});
 const s=summarizeRuns as unknown as (rows:unknown[])=>Array<{not_covered?:string|null}>;
 assert.equal(s([row('REGISTRY_ZONE_UNMAPPED')])[0]!.not_covered,'zone');
 assert.equal(s([row('REGISTRY_SECTOR_UNMAPPED')])[0]!.not_covered,'sector');
 assert.equal(s([row('')])[0]!.not_covered,null);
});
