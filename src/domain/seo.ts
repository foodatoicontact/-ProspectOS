import type {Metadata} from 'next';
import {seoPages} from './seo-content.ts';
import {OFFERS} from './offers.ts';
import {EDITOR} from './legal.ts';
// The production domain is the default: a deployment without NEXT_PUBLIC_SITE_URL (a preview) still points its canonical
// URLs at prospectos.fr, never at a vercel.app address.
export const SITE_URL=(process.env.NEXT_PUBLIC_SITE_URL??'https://prospectos.fr').replace(/\/$/,'');

export const siteMetadata={
  title:'ProspectOS — Qui appeler cette semaine dans votre zone, et pourquoi',
  description:'Créations, transferts de siège, reprises : ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant. Essai gratuit de 7 jours.',
  canonical:SITE_URL,
};

// Inline text: plain string; `[anchor](/path)` marks an internal link (see renderRich in PublicSeoPage).
export type SeoBlock=
  |{type:'p';text:string}
  |{type:'h3';text:string}
  |{type:'ul'|'ol';items:string[]}
  |{type:'callout';title:string;text:string}
  // A small comparison table (header row + rows of cells; cells take inline links like a paragraph).
  |{type:'table';caption:string;head:string[];rows:string[][]};

export type SeoPage={
  slug:string;
  navLabel:string;
  updated:string;
  keywords:{primary:string;secondary:string[]};
  title:string;
  description:string;
  eyebrow:string;
  h1:string;
  intro:string;
  sections:{h2:string;blocks:SeoBlock[]}[];
  faq:{q:string;a:string}[];
  // href/label: the final call to action; by default the public demonstration on the home page.
  cta:{title:string;text:string;href?:string;label?:string};
  related:string[];
};

export {seoPages};

// Product images (owner decision, 19 Dec. 2026): AI answers illustrated ProspectOS with another product's picture. The site
// now gives a real, blurred capture of the Today screen (demo 77: company names, communes and dates blurred, no executive
// name) and the official green « P » logo, in public/.
export const PRODUCT_CAPTURE_ALT='Capture de ProspectOS : liste hebdomadaire des entreprises à contacter, avec la raison et la source officielle';
export const productCapture={url:`${SITE_URL}/prospectos-veille-entreprises-capture.png`,width:1200,height:630,alt:PRODUCT_CAPTURE_ALT};
export const productCapturePortrait={url:`${SITE_URL}/prospectos-veille-entreprises-capture-portrait.png`,width:1200,height:1500,alt:PRODUCT_CAPTURE_ALT};
export const logoImage={url:`${SITE_URL}/prospectos-logo.png`,width:512,height:512,alt:'Logo ProspectOS'};
// The self-service watch price for one region, as shown on /tarifs (monthly, no VAT charged: franchise en base).
export const WATCH_REGION_PRICE_EUR=179;

// Social image shared by every public page: the root app/opengraph-image.tsx route (1200×630), which serves the product
// capture since 19 Dec. 2026. The home page and /veille-entreprises also give the green logo as a fallback image.
export const socialImage={url:`${SITE_URL}/opengraph-image`,width:1200,height:630,alt:PRODUCT_CAPTURE_ALT};
const PRODUCT_PAGES=new Set(['veille-entreprises']);

export function seoPageMetadata(page:SeoPage):Metadata{
  const url=`${SITE_URL}/${page.slug}`;
  return {
    title:{absolute:page.title},
    description:page.description,
    alternates:{canonical:url},
    openGraph:{title:page.title,description:page.description,url,type:'article',locale:'fr_FR',siteName:'ProspectOS',images:PRODUCT_PAGES.has(page.slug)?[socialImage,logoImage]:[socialImage],modifiedTime:page.updated},
    twitter:{card:'summary_large_image',title:page.title,description:page.description,images:[socialImage]},
  };
}

// Last real change of the homepage content (landing copy in app/page.tsx + src/i18n, commit 1b02521).
// Update by hand when the landing copy changes.
export const HOME_LAST_MODIFIED='2026-10-03';

// Public pages are open; the API, the sign-in callbacks, the connected space and the technical routes are closed.
// The connected space is served on "/" itself (the home page shows the app after sign-in), so it has no path of its own
// to block: what a logged-in person sees is never in the HTML a crawler receives.
export const robotsPolicy={
  allow:'/',
  disallow:['/api/','/auth/','/app/','/ui-v2/','/creations-entreprises/aller','/d/'],
  sitemap:`${SITE_URL}/sitemap.xml`,
};

export const sitemapEntries=[
  {url:SITE_URL,lastModified:HOME_LAST_MODIFIED,changeFrequency:'weekly' as const,priority:1,images:[productCapture.url,productCapturePortrait.url,logoImage.url]},
  ...seoPages.map(page=>({url:`${SITE_URL}/${page.slug}`,lastModified:page.updated,changeFrequency:'monthly' as const,priority:.8,
   ...(PRODUCT_PAGES.has(page.slug)?{images:[productCapture.url,productCapturePortrait.url,logoImage.url]}:{})})),
];

export const softwareApplicationJsonLd={
  '@context':'https://schema.org',
  '@type':'SoftwareApplication',
  name:'ProspectOS',
  url:SITE_URL,
  applicationCategory:'BusinessApplication',
  operatingSystem:'Web',
  inLanguage:['fr-FR','en'],
  description:siteMetadata.description,
  image:productCapture.url,
  screenshot:[productCapture,productCapturePortrait].map(i=>({'@type':'ImageObject',url:i.url,width:i.width,height:i.height,caption:i.alt})),
  // What the product does, as it works today (src/domain/geo.ts tells the same in plain text).
  featureList:[
    'Découverte d’entreprises dans le registre public des entreprises françaises et sur le web',
    'Observations sourcées (URL, extrait, date) pour chaque critère du profil client idéal',
    'Vérification humaine : une observation ne devient une preuve qu’après confirmation',
    'Score de 0 à 100 explicable critère par critère : estimé automatiquement selon la fiabilité des sources, puis vérifié par une personne',
    'Approche commerciale préparée à partir des faits vérifiés, sans envoi automatique',
    'Travail en équipe de 2 à 5 comptes avec base de données et quotas partagés (offre Équipe)',
    'Export CSV et export complet des données du compte',
  ],
  // The real self-service prices (OFFERS ← CHECKOUT_PRICES / TEAM_PRICING), monthly. No VAT is charged (franchise en base):
  // the price is the price paid, so the schema states no VAT inclusion flag either way. Never a rating or a review.
  offers:OFFERS.filter(o=>o.priceEurExclVatPerMonth!==null).map(o=>({
    '@type':'Offer',
    name:o.id==='PRO'?'ProspectOS Pro':o.id==='TEAM'?'ProspectOS Équipe':'ProspectOS Solo',
    price:String(o.priceEurExclVatPerMonth),
    priceCurrency:'EUR',
    url:`${SITE_URL}/tarifs`,
    priceSpecification:{'@type':'UnitPriceSpecification',price:String(o.priceEurExclVatPerMonth),priceCurrency:'EUR',unitCode:'MON'},
    ...(o.team?{description:`${o.priceEurExclVatPerMonth} € par mois pour ${o.team.includedSeats} comptes, + ${o.team.extraSeatEur} € par compte supplémentaire, jusqu’à ${o.team.maxSeats} comptes`}:{}),
  })).concat([{
    '@type':'Offer',
    name:'Veille entreprises — 1 région',
    price:String(WATCH_REGION_PRICE_EUR),
    priceCurrency:'EUR',
    url:`${SITE_URL}/veille-entreprises`,
    priceSpecification:{'@type':'UnitPriceSpecification',price:String(WATCH_REGION_PRICE_EUR),priceCurrency:'EUR',unitCode:'MON'},
    description:`${WATCH_REGION_PRICE_EUR} € par mois pour une région : chaque lundi, les entreprises créées, reprises ou ayant transféré leur siège dans la zone.`,
  } as any]),
  publisher:{'@type':'Organization',name:'ProspectOS',url:SITE_URL,logo:logoImage.url},
};

// Official profiles (schema.org sameAs), given by the owner on 11 nov. 2026, without tracking parameters: the LinkedIn page
// of ProspectOS for the Organization, the founder's own LinkedIn profile for the founder.
export const ORGANIZATION_SAME_AS:readonly string[]=['https://www.linkedin.com/company/prospectos-app/'];
export const FOUNDER_SAME_AS:readonly string[]=['https://www.linkedin.com/in/kevincardia'];

// The publisher as stated in the legal notice (src/domain/legal.ts EDITOR).
export const organizationJsonLd={
  '@context':'https://schema.org',
  '@type':'Organization',
  name:'ProspectOS',
  url:SITE_URL,
  logo:{'@type':'ImageObject',url:logoImage.url,width:logoImage.width,height:logoImage.height},
  image:productCapture.url,
  email:EDITOR.legalEmail,
  founder:{'@type':'Person',name:EDITOR.name,...(FOUNDER_SAME_AS.length?{sameAs:[...FOUNDER_SAME_AS]}:{})},
  address:{'@type':'PostalAddress',addressLocality:'Toulouse',addressCountry:'FR'},
  ...(ORGANIZATION_SAME_AS.length?{sameAs:[...ORGANIZATION_SAME_AS]}:{}),
};

export const webSiteJsonLd={
  '@context':'https://schema.org',
  '@type':'WebSite',
  name:'ProspectOS',
  url:SITE_URL,
  description:siteMetadata.description,
  inLanguage:'fr-FR',
};

export function getSeoPage(slug:string){
  const page=seoPages.find(item=>item.slug===slug);
  if(!page)throw new Error(`Unknown SEO page: ${slug}`);
  return page;
}

// "À découvrir" links: the page's own related list, never the current page, unknown slugs dropped.
export function relatedPages(page:SeoPage):SeoPage[]{
  return page.related.filter(slug=>slug!==page.slug).flatMap(slug=>seoPages.filter(other=>other.slug===slug));
}

const plain=(text:string)=>text.replace(/\[([^\]]+)\]\((\/[^)]*)\)/g,'$1');
export function faqJsonLd(page:SeoPage){
  return {'@context':'https://schema.org','@type':'FAQPage',
    mainEntity:page.faq.map(f=>({'@type':'Question',name:f.q,acceptedAnswer:{'@type':'Answer',text:plain(f.a)}}))};
}
export function breadcrumbJsonLd(page:SeoPage){
  return {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
    {'@type':'ListItem',position:1,name:'ProspectOS',item:SITE_URL},
    {'@type':'ListItem',position:2,name:page.navLabel,item:`${SITE_URL}/${page.slug}`},
  ]};
}
