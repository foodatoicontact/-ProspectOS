// Migration 068 (owner decisions, 6 Dec. 2026): the API's refusal at creation, the record's label by reason, and the
// demo page's counter of the companies left out (a count, never a name). The database side: registry-exclusion-db.mjs.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {registryCreationRefusal} from '../src/discovery/registry-creation.ts';
import {registryExclusionOf} from '../src/ui/v2/prospects/model.ts';
import {renderDemoPage} from '../src/demo-share/page.ts';
import {DemoViewSchema} from '../src/demo-share/view.ts';

const ID='3f2504e0-4f89-41d3-9a0c-0305e82c3301';
test('creation refused: a SIREN already taken points to the existing record; a sole trader or a ceased company says why',()=>{
 assert.deepEqual(registryCreationRefusal({message:'siren_taken',details:ID,code:'23505'}),{error:'Cette entreprise a déjà sa fiche dans ce projet.',code:'SIREN_TAKEN',prospect_id:ID});
 assert.deepEqual(registryCreationRefusal({message:'siren_taken',details:'x; drop',code:'23505'}),{error:'Cette entreprise a déjà sa fiche dans ce projet.',code:'SIREN_TAKEN'},'only a record id is echoed');
 assert.equal(registryCreationRefusal({message:'registry_excluded',details:'SOLE_TRADER'})?.reason,'SOLE_TRADER');
 assert.equal(registryCreationRefusal({message:'registry_excluded',details:'CEASED'})?.code,'REGISTRY_EXCLUDED');
 assert.equal(registryCreationRefusal({message:'duplicate key value'}),null);
 assert.equal(registryCreationRefusal(null),null);
 const route=readFileSync(new URL('../app/api/v1/[...path]/route.ts',import.meta.url),'utf8');
 assert.match(route,/const refusal=registryCreationRefusal\(created\.error\);if\(refusal\)return json\(refusal,409\);/);
});

test('the record says which exclusion: opposition, sole trader, ceased, unknown status — contact off in every case',()=>{
 const p=(r:string|null)=>({id:'p',name:'X',status:'À analyser',registry_opposition_at:r?'2026-12-06T10:00:00Z':null,registry_exclusion:r}) as never;
 assert.equal(registryExclusionOf(p(null),'fr'),null);
 assert.equal(registryExclusionOf(p('OPPOSED'),'fr')?.label,'Opposition au registre');
 assert.equal(registryExclusionOf(p('SOLE_TRADER'),'fr')?.label,'Entreprise individuelle');
 assert.equal(registryExclusionOf(p('CEASED'),'en')?.label,'Ceased trading');
 assert.equal(registryExclusionOf(p('UNKNOWN_STATUS'),'fr')?.label,'Statut inconnu au registre');
 for(const r of ['OPPOSED','SOLE_TRADER','CEASED','UNKNOWN_STATUS'])assert.match(registryExclusionOf(p(r),'fr')!.note,/ne prépare aucun message et ne la surveille pas/);
});

test('demo page: the opposed companies are counted, never named; nothing when there are none',()=>{
 const view=(n:number)=>DemoViewSchema.parse({project:{name:'Garages 77'},prospects:[{name:'OUVERTE SAS',city:'Meaux',signals:[]}],excluded_opposed:n});
 const html=renderDemoPage(view(29),{token:'t',nonce:'n'});
 assert.match(html,/29 entreprises écartées \(inscrites contre la prospection\)/);
 assert.match(renderDemoPage(view(1),{token:'t',nonce:'n'}),/1 entreprise écartée \(inscrite contre la prospection\)/);
 assert.doesNotMatch(renderDemoPage(view(0),{token:'t',nonce:'n'}),/écartée/);
 assert.equal(DemoViewSchema.parse({project:{name:'P'}}).excluded_opposed,0,'an older answer without the count still renders');
});
