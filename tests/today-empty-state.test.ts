// Owner decision (6 Dec. 2026, after #144) — the empty « Aujourd'hui »: no external link, an internal count for the
// organization's own department (nothing when it is unknown), the new title / subtitle / button opening « Votre cible » on
// the website field, and the morning recap hidden until the target is confirmed (always in the settings). No jargon.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleOnboarding,HOME_EVENTS} from '../src/onboarding/api.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const JARGON=/\b(ICP|NAF|APE|SIREN)\b|poids|pond[ée]ration|score/i;
const emptyBlock=()=>{const ui=read('src/ui/v2/today/TodayV2.tsx');const i=ui.indexOf('data-testid="today-no-contact"');assert.ok(i>0);
 return ui.slice(i,ui.indexOf('</div>}',i))};

test('the empty state has no external link',()=>{
 const block=emptyBlock();
 assert.doesNotMatch(block,/<a\b|href=|target="_blank"|https?:\/\//);
 assert.doesNotMatch(read('src/ui/v2/today/TodayV2.tsx'),/creations-entreprises/);
});

test('the owner’s words, without jargon',()=>{
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 const fr=['noContactTitle:\'Collez l’adresse de votre site, on vous montre vos premières entreprises\'',
  'noContactBody:\'En quelques secondes : les entreprises qui viennent de déménager, d’être reprises ou de fusionner autour de vous, et que vous pouvez contacter.\'',
  'noContactAction:\'Voir mes entreprises\'',
  "preview:n=>n===1?'1 entreprise contactable dans votre département ce mois-ci':`${n.toLocaleString('fr-FR')} entreprises contactables dans votre département ce mois-ci`"];
 for(const t of fr)assert.ok(ui.includes(t),t);
 // Every empty-day sentence, FR and EN, without jargon.
 const said=[...ui.matchAll(/(?:noContactTitle|noContactBody|noContactAction|preview):([^\n]*?)(?=,\n|,noContact|,preview|,\s*identifyHint|$)/gm)].map(m=>m[1]!);
 assert.ok(said.length>=8,`FR and EN sentences found: ${said.length}`);
 for(const t of said)assert.doesNotMatch(t,JARGON,t);
});

test('the button opens « Votre cible » on the website field; the count shows only when known',()=>{
 const block=emptyBlock();
 assert.match(block,/\{preview!==null&&preview>0&&<p className="pos-empty__preview" data-testid="today-home-preview">\{t\.preview\(preview\)\}<\/p>\}/);
 assert.match(read('src/ui/v2/today/TodayV2.tsx'),/if\(live&&typeof r\?\.contactable==='number'&&r\?\.department\)setPreview\(r\.contactable\)/);
 assert.match(read('app/page.tsx'),/onTarget=\{\(\)=>\{v2\.requestSiteFocus\(\);v2Navigate\('settings'\)\}\}/);
 const w=read('src/ui/v2/onboarding/WatchSetup.tsx');
 assert.match(w,/useEffect\(\(\)=>\{if\(!focusSiteNext\)return;focusSiteNext=false;/,'one-shot: only the next mount focuses');
 assert.match(w,/<input ref=\{siteField\} type="url"/);
});

test('the morning recap waits for a confirmed target on « Aujourd’hui », and stays in the settings',()=>{
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 assert.match(ui,/\{hasTarget&&<MorningDigestToggle api=\{api\} locale=\{locale\}\/>\}/);
 assert.match(ui,/api\(`projects\/\$\{projectId\}\/watch-profile`\)\.then\(r=>\{if\(live\)setHasTarget\(!!r\?\.profile\)\}\)/);
 // Owner decision (2026-12-07): on « Votre cible », only after « C'est bon » (or a saved profile).
 assert.match(read('src/ui/v2/onboarding/TargetScreen.tsx'),/\{live&&phase==='saved'&&<MorningDigestToggle api=\{api\} locale=\{locale\}\/>\}/);
});

// A fake database: just what the home preview reads.
function fakeDb(o:{orgOf?:string|null;siren?:string|null;events?:Record<string,{contactable:number}>;calls?:unknown[]}){
 const q=(table:string)=>{const b:any={select:()=>b,eq:()=>b,not:()=>b,order:()=>b,limit:()=>b,
  maybeSingle:async()=>table==='projects'?{data:o.orgOf===null?null:{organization_id:o.orgOf??'org'},error:null}:{data:o.siren?{client_siren:o.siren}:null,error:null}};return b};
 return {from:q,rpc:async(name:string,args:unknown)=>{o.calls?.push({name,args});return {data:{days:30,events:o.events??{}},error:null}}} as any;
}
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s});
const P='11111111-1111-4111-8111-111111111111';
const deps=(dep:string|null)=>({readPages:async()=>[],readWords:async()=>'',communes:async()=>[],
 fetch:(async()=>new Response(JSON.stringify({results:dep?[{siren:'123456789',nom_complet:'X',siege:{departement:dep,libelle_commune:'Meaux',code_postal:'77100'},activite_principale:'43.21A',matching_etablissements:[]}]:[]}),{status:200})) as any});

test('home preview: the organization’s department from its confirmed SIREN, three events summed; unknown → nothing',async()=>{
 assert.deepEqual(HOME_EVENTS,['TRANSFERT','REPRISE','FUSION']);
 const calls:unknown[]=[];
 const r=await handleOnboarding(new Request('http://x'),['projects',P,'home-preview'],fakeDb({siren:'123456789',events:{TRANSFERT:{contactable:5},REPRISE:{contactable:2},CREATION:{contactable:99}},calls}),json,deps('77'));
 const body=await r!.json();
 assert.equal(body.department,'77');assert.equal(body.contactable,7,'creations are not counted');
 assert.deepEqual((calls[0] as any).args,{p_project:P,p_naf:[],p_departments:['77'],p_communes:[],p_postal_codes:[],p_events:['TRANSFERT','REPRISE','FUSION'],p_days:30});
 const none=await (await handleOnboarding(new Request('http://x'),['projects',P,'home-preview'],fakeDb({siren:null}),json,deps('77')))!.json();
 assert.deepEqual(none,{department:null,contactable:null},'no confirmed SIREN: nothing, never a guess');
 const nodep=await (await handleOnboarding(new Request('http://x'),['projects',P,'home-preview'],fakeDb({siren:'123456789'}),json,deps(null)))!.json();
 assert.deepEqual(nodep,{department:null,contactable:null});
 const gone=await handleOnboarding(new Request('http://x'),['projects',P,'home-preview'],fakeDb({orgOf:null}),json,deps('77'));
 assert.equal(gone!.status,404);
});
