// Owner decision (19 Dec. 2026): no source of new establishments is wired. Public copy (site pages, department pages,
// llms.txt, llms-full.txt) may only promise what exists: creations, takeovers, head-office transfers (and public tenders
// behind their switch). This guard fails if an establishment-opening claim comes back before that source exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {llmsTxt,llmsFullTxt,geoSummary} from '../src/domain/geo.ts';
const CLAIM=/nouvel établissement|nouveaux établissements|ouvr\w*\s+(?:un|d.un|de nouveaux|des|son|ses)\s+(?:nouvel?\s+)?établissement|ouvertures?\s+d.établissement|nouvelles?\s+implantations?|new (?:establishment|location)s?/i;
const PUBLIC_SOURCES=['src/domain/seo-content.ts','src/components/CompanyCreations.tsx','src/domain/company-creations.ts','src/domain/geo.ts','app/veille-entreprises/page.tsx','app/tarifs/page.tsx'];
test('no public source file promises establishment openings',()=>{
 for(const f of PUBLIC_SOURCES){let s='';try{s=readFileSync(f,'utf8')}catch{continue}
  const m=s.match(CLAIM);assert.equal(m,null,`${f}: « ${m?.[0]} »`)}
});
test('llms.txt, llms-full.txt and the GEO summary never promise establishment openings (tenders on and off)',()=>{
 for(const tenders of [false,true])for(const t of [llmsTxt({tenders}),llmsFullTxt({tenders}),geoSummary({tenders})]){
  const m=t.match(CLAIM);assert.equal(m,null,`« ${m?.[0]} »`)}
});
test('the watch page promises only creations, takeovers and head-office transfers',()=>{
 const s=readFileSync('src/domain/seo-content.ts','utf8');
 assert.ok(s.includes('Une entreprise qui vient d’être créée, de transférer son siège ou d’être reprise revoit'));
 assert.ok(readFileSync('src/components/CompanyCreations.tsx','utf8').includes('annonces BODACC (création, reprise, transfert de siège)'));
});
