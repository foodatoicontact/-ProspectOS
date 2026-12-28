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
import {CARD_WHY,CARD_WHY_EN,cardWhy} from '../src/ui/v2/home/card-why.ts';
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
// A sentence about OUR client (the agency, consultant or freelance reading the page), not about a prospected company.
const ABOUT_OUR_CLIENT=new Set(['Une agence, un consultant ou un freelance n’a pas besoin de mille prospects, mais de quelques PME au bon moment : celles qui viennent de changer. ProspectOS les repère dans les annonces officielles, chaque fiche avec sa source.']);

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
 let n=0;for(const t of TABLE)for(const e of t.events){n++;assert.equal(hit(e.why),null,`${t.key} ${e.key}: ${e.why}`)}
 assert.ok(n>=30);
 // Owner decision (22 Dec. 2026): v9 removed the merger sentences — no exception is left, every sentence is checked.
 assert.ok(TABLE.every(t=>t.events.every(e=>e.key!=='FUSION')));
});
test('need wording: the home page (French and English)',()=>{
 for(const t of HOME_TRADES)for(const w of t.why)if(w)assert.equal(hit(w),null,`${t.key}: ${w}`);
 for(const w of [...WHY_EN,...CARD_WHY_EN])assert.doesNotMatch(w,NEED_CERTAIN_EN,w);
 for(const t of Object.keys(CARD_WHY))for(const k of [0,1,2]){const w=cardWhy(t,k,'fr');if(w)assert.equal(hit(w),null,`${t}: ${w}`)}
});
test('need wording: the public pages about creations, takeovers and transfers',()=>{
 const texts=(o:unknown):string[]=>typeof o==='string'?[o]:Array.isArray(o)?o.flatMap(texts):o&&typeof o==='object'?Object.values(o).flatMap(texts):[];
 for(const slug of ['veille-entreprises','alerte-bodacc','prospection-agences-consultants']){
  const p=seoPages.find(x=>x.slug===slug)!;assert.ok(p,slug);
  // Owner decision (23 Dec. 2026): ONE sentence of /alerte-bodacc says « cherche souvent », word for word. « cherche » stays
  // refused everywhere else, and in this sentence without « souvent ».
  for(const s of texts(p))if(!ABOUT_OUR_CLIENT.has(s))assert.equal(pageHit(slug==='alerte-bodacc'?s.replace('une société qui démarre cherche souvent ses premiers fournisseurs',''):s),null,`${slug}: ${s}`);
 }
 // Owner decision (23 Dec. 2026): the introduction of /veille-entreprises, validated word for word, and its real date.
 const veille=seoPages.find(x=>x.slug==='veille-entreprises')!;
 assert.ok(veille.intro.startsWith('Une entreprise qui vient d’être créée, reprise ou de transférer son siège revoit souvent ses prestataires : contrats à renégocier, matériel à choisir, vérifications à programmer. '));
 // Owner request (27 Dec. 2026): the sentence about transfers no longer speaks of new premises; the date is that day.
 assert.equal(veille.updated,'2026-12-27');
 assert.match(readFileSync('src/components/CompanyCreations.tsx','utf8'),/et revoit souvent ses contrats, ses fournisseurs et ses outils/);
 const cc=readFileSync('src/components/CompanyCreations.tsx','utf8').replace(/\/\/[^\n]*/g,' ');
 for(const m of cc.matchAll(/>([^<>{}]{20,})</g))assert.equal(pageHit(m[1]!),null,m[1]);
 for(const m of cc.matchAll(/'([^'\n]{20,})'|`([^`\n]{20,})`/g)){const s=(m[1]??m[2])!;if(/\p{L}{3,}\s\p{L}{3,}/u.test(s))assert.equal(pageHit(s),null,s)}
});
// Owner decision (23 Dec. 2026): on every public page, a sentence about what a client does says « souvent »; the former
// assertions never come back. A transfer is a new address, never « de nouveaux locaux » as a fact.
test('need wording: what a client does is said with « souvent », on every public page',()=>{
 const texts=(o:unknown):string[]=>typeof o==='string'?[o]:Array.isArray(o)?o.flatMap(texts):o&&typeof o==='object'?Object.values(o).flatMap(texts):[];
 const creations=readFileSync('src/components/CompanyCreations.tsx','utf8').replace(/\/\/[^\n]*/g,' ');
 const all=[...seoPages.flatMap(p=>texts(p).map(t=>[p.slug,t] as const)),['creations-entreprises',creations] as const];
 const FORMER=/(?<!souvent, )elle choisit (?!souvent)|société qui démarre choisit|remet (?!souvent)(?:les contrats )?à plat|repreneur revoit (?!souvent)|tout est à mettre en place|presque tout à mettre en place|de nouveaux locaux et une organisation|où elles achètent|PME achète quand/;
 for(const [slug,t] of all)assert.doesNotMatch(t,FORMER,`${slug}: ${t.slice(0,160)}`);
 for(const bad of ['au moment précis où elle choisit ses prestataires','Un nouveau propriétaire remet les contrats à plat.','un nouveau responsable remet à plat les priorités','une société qui démarre choisit ses premiers fournisseurs','Une PME achète quand quelque chose change'])assert.match(bad,FORMER);
 // Owner's final wording (23 Dec. 2026).
 assert.equal(all.filter(([,t])=>t.includes('le moment où, souvent, elle choisit ses prestataires')||t.includes('au moment où, souvent, elle choisit ses prestataires')).length,3);
 assert.ok(all.some(([slug,t])=>slug==='alerte-bodacc'&&t.includes('une société qui démarre cherche souvent ses premiers fournisseurs')));
 assert.equal(pageHit('une société qui démarre cherche ses premiers fournisseurs'),'cherche');
 // The table of trades: one « souvent » in the sentence that introduces it.
 const section=seoPages.find(p=>p.slug==='prospection-agences-consultants')!.sections.find(x=>x.h2==='Quel signal suivre selon votre métier')!;
 assert.deepEqual(section.blocks.map(b=>b.type).slice(0,2),['p','table']);
 assert.match(texts(section.blocks[0]).join(' '),/entraînent souvent/);
});
