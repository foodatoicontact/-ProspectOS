// Owner decision (22 Dec. 2026): our texts never present a need as certain. A company is never said to « chercher »,
// « avoir besoin de », « aller » faire or « devoir » faire something: it « revoit », « choisit », « met en place »
// souvent. Whole words only (« recherche », « avant » pass); a quoted counter-example (« … ») and our method's sentences
// are allowed. The trade table is read at every display, so a change to it reaches the demos already sent: the guard
// covers EVERY sentence of EVERY event of the table.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TABLE} from '../src/onboarding/target-table.ts';
import {HOME_TRADES,WHY_EN} from '../src/ui/v2/home/trades.ts';
import {seoPages} from '../src/domain/seo-content.ts';

export const NEED_CERTAIN=/(?<!\p{L})(?:(?:cherche|cherchent|chercher|(?:a|ont)\s+(?:souvent\s+)?besoin|va|vont|doit|doivent|devra|devront|il\s+faut)(?!\p{L})|besoin\s+d(?:e|’|'))/iu;
const NEED_CERTAIN_EN=/\b(looks?\s+for|needs?|will|must|has\s+to|have\s+to)\b/i;
const unquoted=(s:string)=>s.replace(/«[^»]*»/g,' ').replace(/“[^”]*”/g,' ');
const hit=(s:string)=>{const t=unquoted(s);const m=NEED_CERTAIN.exec(t);if(!m)return null;
 // « ProspectOS cherche… », « vous cherchez »: our method or our reader, never the prospected company.
 return /(?:ProspectOS|le logiciel|vous|nous)\s+(?:\p{L}+\s+)?$/iu.test(t.slice(0,m.index))?null:m[0]};
// Our method's sentences are allowed (owner, 22 Dec. 2026): a sentence whose subject is ProspectOS, the software, « vous » or « nous ».
const OURS=/^\s*(?:\[?ProspectOS|Le logiciel|Vous|Nous)\b/;
const pageHit=(text:string)=>text.replace(/\$\{[^}]*\}/g,'…').split(/(?<=[.!?])\s+/).map(x=>x.replace(/^[^\p{L}\[]*(?:\w+:\s*['`])?/u,'')).filter(x=>!OURS.test(x)).map(hit).find(Boolean)??null;
// Pending the owner's decision on mergers (22 Dec. 2026): this one merger sentence is left as it is, and only it.
// A sentence about OUR client (the agency, consultant or freelance reading the page), not about a prospected company.
const ABOUT_OUR_CLIENT=new Set(['Une agence, un consultant ou un freelance n’a pas besoin de mille prospects, mais de quelques PME au bon moment : celles qui viennent de changer. ProspectOS les repère dans les annonces officielles, chaque fiche avec sa source.']);
const PENDING_MERGER=new Set(['Elle a absorbé une autre société : les sites regroupés ont souvent besoin d’une remise à niveau.']);

test('need wording: whole words only — « recherche », « avant » and a quoted « doivent-ils » pass; the certain forms fail',()=>{
 assert.equal(hit('Une recherche par secteur et par zone.'),null);
 assert.equal(hit('Elle choisit souvent son expert-comptable avant son premier bilan.'),null);
 assert.equal(hit('La question « doivent-ils changer de cabinet ? » revient souvent.'),null);
 assert.equal(pageHit('ProspectOS cherche les entreprises de votre zone. Elle revoit souvent ses outils.'),null,'a sentence about our method is allowed');
 assert.notEqual(pageHit('ProspectOS les repère. Elle doit équiper ses locaux.'),null,'only that sentence');
 assert.equal(hit('Pour constituer une liste, ProspectOS cherche dans le registre public.'),null);
 for(const bad of ['Elle cherche souvent des locaux.','Elle a souvent besoin d’un site.','Un repreneur a besoin de renforcer l’équipe.',
  'Elle va recruter.','Ils vont déménager.','Elle doit équiper ses locaux.','Ils doivent revoir leurs contrats.','Il faut un expert-comptable.'])
  assert.notEqual(hit(bad),null,bad);
});
test('need wording: every sentence of every event of the trade table',()=>{
 let n=0;for(const t of TABLE)for(const e of t.events){n++;if(PENDING_MERGER.has(e.why))continue;assert.equal(hit(e.why),null,`${t.key} ${e.key}: ${e.why}`)}
 assert.ok(n>=40);
 assert.equal([...PENDING_MERGER].filter(s=>TABLE.some(t=>t.events.some(e=>e.why===s))).length,1,'the pending exception names a real sentence');
});
test('need wording: the home page (French and English)',()=>{
 for(const t of HOME_TRADES)for(const w of t.why)if(w)assert.equal(hit(w),null,`${t.key}: ${w}`);
 for(const w of WHY_EN)assert.doesNotMatch(w,NEED_CERTAIN_EN,w);
});
test('need wording: the public pages about creations, takeovers and transfers',()=>{
 const texts=(o:unknown):string[]=>typeof o==='string'?[o]:Array.isArray(o)?o.flatMap(texts):o&&typeof o==='object'?Object.values(o).flatMap(texts):[];
 for(const slug of ['veille-entreprises','alerte-bodacc','prospection-agences-consultants']){
  const p=seoPages.find(x=>x.slug===slug)!;assert.ok(p,slug);
  for(const s of texts(p))if(!ABOUT_OUR_CLIENT.has(s))assert.equal(pageHit(s),null,`${slug}: ${s}`);
 }
 assert.match(readFileSync('src/components/CompanyCreations.tsx','utf8'),/et revoit souvent ses contrats, ses fournisseurs et ses outils/);
 const cc=readFileSync('src/components/CompanyCreations.tsx','utf8').replace(/\/\/[^\n]*/g,' ');
 for(const m of cc.matchAll(/>([^<>{}]{20,})</g))assert.equal(pageHit(m[1]!),null,m[1]);
 for(const m of cc.matchAll(/'([^'\n]{20,})'|`([^`\n]{20,})`/g)){const s=(m[1]??m[2])!;if(/\p{L}{3,}\s\p{L}{3,}/u.test(s))assert.equal(pageHit(s),null,s)}
});
