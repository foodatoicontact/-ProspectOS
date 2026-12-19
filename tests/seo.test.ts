import test from 'node:test';
import assert from 'node:assert/strict';
import {CHECKOUT_PRICES,TEAM_PRICING} from '../src/domain/plans.ts';
import {SITE_URL,siteMetadata,seoPages,robotsPolicy,sitemapEntries,softwareApplicationJsonLd} from '../src/domain/seo.ts';

test('site metadata targets generic B2B prospecting rather than only Foodatoi',()=>{
  assert.match(siteMetadata.title,/ProspectOS/i);
  // Owner decision (14 Dec. 2026, positioning): the description is the positioning sentence (validated word for word); the
  // generic B2B intent stays carried by the content pages (« logiciel de prospection B2B », « prospection B2B »).
  assert.match(siteMetadata.description,/ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant\./);
  assert.doesNotMatch(siteMetadata.description,/Verticale Foodatoi/i);
  assert.equal(siteMetadata.canonical,SITE_URL);
});

test('SEO landing pages cover the approved search intents and the factual pages (tarifs, logiciel, à propos)',()=>{
  assert.deepEqual(seoPages.map(p=>p.slug).sort(),[
    'a-propos','lead-scoring','logiciel-prospection-b2b','prioriser-liste-prospects','prospection-b2b','prospection-ia','prospection-restaurants','qualifier-un-prospect-b2b','tarifs',
    // Owner request (15 nov. 2026): the veille dédiée offered in search results — « veille entreprises ».
    'veille-entreprises',
    // Owner request (18 nov. 2026): agencies, independent consultants and tech freelancers who sell to SMEs — « trouver des clients agence ».
    'prospection-agences-consultants',
    // Owner decision (19 Dec. 2026, SEO PR 1): « alerte bodacc », the weekly list of creations, takeovers and transfers.
    'alerte-bodacc'
  ].sort());
  for(const page of seoPages){
    assert.ok(page.title.length>20);
    assert.ok(page.description.length>80);
    assert.ok(page.h1.length>20);
  }
});

test('robots allows public crawling and excludes APIs/private routes',()=>{
  assert.equal(robotsPolicy.allow,'/');
  assert.ok(robotsPolicy.disallow.includes('/api/'));
  assert.ok(robotsPolicy.disallow.includes('/auth/'));
  assert.equal(robotsPolicy.sitemap,`${SITE_URL}/sitemap.xml`);
});

test('sitemap includes homepage and all public SEO pages',()=>{
  const urls=sitemapEntries.map(e=>e.url);
  assert.ok(urls.includes(SITE_URL));
  for(const page of seoPages)assert.ok(urls.includes(`${SITE_URL}/${page.slug}`));
});

test('structured data identifies ProspectOS as a SoftwareApplication',()=>{
  assert.equal(softwareApplicationJsonLd['@type'],'SoftwareApplication');
  assert.equal(softwareApplicationJsonLd.name,'ProspectOS');
  assert.equal(softwareApplicationJsonLd.url,SITE_URL);
  // Owner decision (14 Dec. 2026, positioning): the same sentence as the site description.
  assert.equal(String(softwareApplicationJsonLd.description),siteMetadata.description);
});


// Prices are advertised only since the server checks them before any checkout (CHECKOUT_PRICES): the structured
// data may state exactly those amounts, monthly and excluding VAT, and nothing else.
test('structured data advertises only the prices the server validates',()=>{
  const offers=(softwareApplicationJsonLd as unknown as {offers:{price:string;priceCurrency:string}[]}).offers;
  // Équipe (023): its validated base price (the graduated tiers are checked by the server the same way).
  // Owner decision (19 Dec. 2026): plus the watch offer for one region, 179 € per month, the price shown on /tarifs.
  assert.deepEqual(offers.map(o=>[o.price,o.priceCurrency]),[...Object.values(CHECKOUT_PRICES).map(p=>p.unitAmount),TEAM_PRICING.baseAmount,17900].map(a=>[String(a/100),'EUR']));
});
