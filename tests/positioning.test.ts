// Owner decision (14 Dec. 2026, positioning): « ProspectOS vous dit quelles entreprises appeler cette semaine dans votre
// zone, et pourquoi maintenant. » is applied everywhere; the homepage H1 drops « ProspectOS vous dit » (the logo says it).
// The score and the AI site analysis are never the main promise; BOAMP is named only with its switch.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {siteMetadata,seoPages} from '../src/domain/seo.ts';
import {llmsTxt} from '../src/domain/geo.ts';
import {HOME_COPY} from '../src/ui/v2/home/copy.ts';

const P='ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant';
const page=(slug:string)=>seoPages.find(p=>p.slug===slug)!;

test('positioning — the full sentence in the meta description, llms.txt, /tarifs and the content pages',()=>{
 assert.ok(siteMetadata.description.includes(P));
 assert.equal(siteMetadata.title,'ProspectOS — Qui appeler cette semaine dans votre zone, et pourquoi');
 assert.ok(llmsTxt().includes(`> ${P}.`));
 for(const slug of ['tarifs','logiciel-prospection-b2b','prospection-b2b','prospection-ia'])assert.ok(page(slug).intro.startsWith(P),slug);
 assert.match(page('lead-scoring').intro,/^Dans ProspectOS, la raison d’appeler vient d’un événement officiel .* le score sert seulement à ordonner/);
 assert.match(page('lead-scoring').h1,/un outil pour ordonner les entreprises à appeler, pas une probabilité de vente/);
});
// Owner decision (21 Dec. 2026): the H1 speaks like a salesperson (tests/web-v2-home.test.ts); the full positioning sentence
// is the line right under it, so the page still says it word for word.
test('positioning — the homepage says the full sentence, right under its title',()=>{
 assert.equal(HOME_COPY.fr.hero.subtitle,`${P}.`);
});
test('positioning — no BOAMP, no score promise and no « HT » in the homepage texts',()=>{
 for(const l of ['fr','en'] as const){
  const c=HOME_COPY[l];const t=[c.hero.title,c.hero.subtitle,...c.sources.promises.flatMap(p=>[p.name,p.body]),...c.faq.items.flatMap(x=>[x.q,x.a]),c.morning.title,c.morning.body,c.signup.title,c.signup.body].join(' ');
  assert.doesNotMatch(t,/BOAMP|marchés publics|public tenders|score|\bHT\b|hors taxes/i,l);
 }
 for(const slug of ['tarifs','prospection-b2b','prospection-ia','lead-scoring'])assert.doesNotMatch(page(slug).intro.split('.')[0]!,/BOAMP/,slug);
});
