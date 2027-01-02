// Company-creation barometer pages (/creations-entreprises for France, /creations-entreprises/<region|department>): the monthly BODACC
// totals of src/domain/company-creations.ts rendered inside the standard public SEO article (PublicSeoPage), so header,
// footer, FAQ, structured data and call to action are the site's own. Server component, no client JavaScript: every number
// is in the HTML, the chart is plain markup with a text equivalent (table) for screen readers and search engines.
import Link from 'next/link';
import {CreationsMap} from './CreationsMap';
import type {Metadata} from 'next';
import {SITE_URL,socialImage,type SeoPage} from '../domain/seo';
import {TRIAL_SIGNUP_HREF} from './PricingPage';
import {neighborsOf} from '../domain/department-neighbors';
import {enrichDepartments} from '../collect/config';
import {ACTIVITY_RULES,BODACC_LICENSE,prospectingTitle,BODACC_PUBLIC_PAGE,CREATIONS_DEPARTMENTS,CREATIONS_HUB,CREATIONS_REGIONS,MIN_COMMUNE_NOTICES,ofDepartment,creationsPath,creationsTitle,last12Months,monthLabel,percentChange,regionOf,shortMonthLabel,
 type CreationsDepartment,type CreationsRegion,watchCtaHref,watchCtaText,watchPriceText,regionOpeningText,regionSoonText,regionsOpeningText,regionsSoonText,regionOnQuote,regionQuoteText,QUOTE_ASK,QUOTE_LABEL,departmentSaleState,regionSaleState,WATCH_EXAMPLE_HREF,type RegionSaleState,type DepartmentCreations,type MonthCount,type Purchases,type Recent,type ZoneCreations} from '../domain/company-creations';
import {mapHref} from '../home/map-link';
import {DepartmentMapButton} from './DepartmentMapButton';

const nf=new Intl.NumberFormat('fr-FR');
const n=(v:number)=>nf.format(v);
// French typography: a narrow no-break space before % and :, never "0 %" for a share that exists.
const pct=(v:number)=>v>0&&v<.005?'<1\u202f%':`${Math.round(v*100)}\u202f%`;
const signed=(v:number|null)=>v===null?'':`${v>0?'+':v<0?'−':''}${Math.abs(v)}\u202f%`;
const RELATED=['prospection-b2b','prospection-restaurants','qualifier-un-prospect-b2b'];
const dayLabel=(iso:string)=>new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${iso}T12:00:00Z`));
// Pages for B2B prospectors (11 nov. 2026): the call to action opens the trial sign-up. ProspectOS does not send a weekly
// list of new companies by e-mail, so the page never promises one: it says what the product actually does.
const prospectingCta=(where:string):SeoPage['cta']=>({title:`Suivez les nouvelles entreprises ${where} avec ProspectOS`,
 text:'ProspectOS cherche les entreprises de votre zone dans le registre officiel, par secteur et par effectif, et rattache chaque information à sa source. Essai gratuit de 7 jours, sans carte bancaire.',
 href:TRIAL_SIGNUP_HREF,label:'Démarrer mon essai gratuit'});
// Owner decision (2 Jan. 2027): where the watch is sold on quote only, the page offers the quote and nothing else.
const quoteCta=(region:string,where:string,href:string):SeoPage['cta']=>({title:`Suivez les nouvelles entreprises ${where} avec ProspectOS`,text:regionQuoteText(region),href,label:QUOTE_LABEL});
const recentSentence=(r:Recent|null,where:string)=>r?`${n(r.count)} entreprises ont publié leur création au BODACC ${where} ces ${r.days} derniers jours. `:'';
// Neighbouring regions: the regions of the departments that border this one, itself excluded.
export function neighborRegions(region:CreationsRegion):CreationsRegion[]{
 const codes=new Set(region.departments.flatMap(d=>neighborsOf(d.code)));
 return CREATIONS_REGIONS.filter(r=>r.slug!==region.slug&&r.departments.some(d=>codes.has(d.code)));
}

export function creationsMetadata(page:SeoPage):Metadata{
 const url=`${SITE_URL}/${page.slug}`;
 return {title:{absolute:page.title},description:page.description,alternates:{canonical:url},
  openGraph:{title:page.title,description:page.description,url,type:'article',locale:'fr_FR',siteName:'ProspectOS',images:[socialImage],modifiedTime:page.updated},
  twitter:{card:'summary_large_image',title:page.title,description:page.description,images:[socialImage]}};
}

const METHOD_BLOCKS:SeoPage['sections'][number]['blocks']=[
 {type:'p',text:'Les chiffres comptent les annonces de la famille « Créations » publiées au BODACC (Bulletin officiel des annonces civiles et commerciales, édité par la DILA), lues dans ses données ouvertes sous Licence Ouverte 2.0. Une annonce correspond à une immatriculation au registre du commerce et des sociétés (RCS) à la suite d’une création. Le mois retenu est celui de la publication, en général une à deux semaines après l’immatriculation.'},
 {type:'p',text:'Le BODACC ne couvre que le RCS : les sociétés et les commerçants, y compris les micro-entrepreneurs commerçants. Les artisans qui ne sont pas inscrits au RCS, les professions libérales et les associations n’y figurent pas. Ces chiffres ne sont donc pas le total officiel des créations d’entreprises publié par l’INSEE : ils mesurent les nouvelles entreprises commerciales, mois après mois.'},
 {type:'p',text:'La répartition par activité est indicative. Chaque annonce est classée automatiquement d’après les mots de l’activité déclarée de son premier établissement, dans la première catégorie qui correspond, ou dans « Autres activités ». Ce n’est pas le code NAF officiel, attribué plus tard par l’INSEE.'},
 {type:'ul',items:ACTIVITY_RULES.map(r=>`${r.label} : ${r.words}.`)},
 {type:'p',text:'Les reprises comptent les rachats annoncés dans les annonces initiales de la famille « Ventes et cessions » du BODACC : l’achat d’un fonds ou d’un établissement (fonds de commerce, établissement principal ou secondaire, achat par le locataire-gérant), la mise en activité d’une société créée pour racheter un fonds, et les autres annonces dont l’origine du fonds ou le texte de l’acte indique une vente. Les apports, restructurations de groupe, donations, attributions et transformations ne sont pas comptés, ni les cessions ordonnées dans une procédure collective, ni un rachat annulé par un avis d’annulation publié le même mois. Une même société n’est comptée qu’une fois sur 30 jours, même si son rachat est annoncé deux fois. Une annonce incomplète peut manquer : ce total mesure l’activité des cessions, ce n’est pas un nombre exact d’entreprises reprises.'},
 {type:'p',text:`Aucune entreprise n’est nommée ici : la page ne publie que des totaux. Une commune n’apparaît que si elle compte au moins ${MIN_COMMUNE_NOTICES} annonces dans le mois ; Paris, Lyon et Marseille sont détaillées par arrondissement d’après le code postal de l’annonce. Une société est comptée à l’adresse de son siège : les quartiers où se trouvent des sociétés de domiciliation (à Paris, le 2e et le 8e par exemple) en concentrent donc beaucoup. Les pages se mettent à jour seules chaque jour, et le mois affiché est le dernier mois complet.`},
];

const PROSPECTING_BLOCKS=(where:string):SeoPage['sections'][number]['blocks']=>[
 {type:'p',text:`Pour une entreprise qui vient de se créer ${where}, beaucoup reste souvent à mettre en place : site internet, comptabilité, assurance, banque, locaux, outils, fournisseurs. C’est le moment où, souvent, elle choisit ses prestataires, avant que ses habitudes ne soient prises.`},
 {type:'ul',items:[
  'Choisissez une activité plutôt que tout le volume : une agence web ne vise pas les mêmes créations qu’un expert-comptable ou un installateur de cuisines professionnelles.',
  'Vérifiez chaque entreprise sur sa fiche officielle (SIREN, adresse, activité) avant de la contacter : une annonce donne le point de départ, pas la preuve que l’entreprise correspond à votre cible.',
  'Pour un entrepreneur individuel, l’entreprise et la personne se confondent : contactez-le sur son adresse professionnelle, présentez-vous clairement et proposez toujours de ne plus le recontacter.',
  'Préparez un message qui cite un fait précis et vérifiable (l’activité déclarée, la date de création) plutôt qu’un argumentaire générique.',
 ]},
 {type:'p',text:'ProspectOS cherche les entreprises du registre public par secteur (codes NAF), zone et effectif, rattache chaque observation à sa source et vous laisse confirmer chaque fait avant de [prioriser votre liste de prospects](/prioriser-liste-prospects). Pour les entreprises que vous suivez, il signale les annonces BODACC (création, reprise, transfert de siège).'},
];

// "How many businesses a year?" is what people search; the annual reports (INSEE, Bpifrance) count more than the register.
// French elision: « d’octobre », « d’avril », « d’août », but « de mars ».
export const fromMonth=(label:string)=>/^[aeiouyàâéèêëîïôûüœ]/i.test(label)?`d’${label}`:`de ${label}`;
const span=(y:{from:string;to:string})=>`${fromMonth(monthLabel(y.from))} à ${monthLabel(y.to)}`;
function yearlyFaq(trend:readonly MonthCount[],where:string):SeoPage['faq']{
 const y=last12Months(trend);if(!y)return [];
 return [{q:`Combien d’entreprises sont créées chaque année ${where} ?`,
  a:`Sur les 12 derniers mois (${span(y)}), ${n(y.total)} annonces de création d’entreprise ont été publiées au BODACC ${where}. Ce total ne compte que les immatriculations au registre du commerce et des sociétés : les bilans annuels de l’INSEE et de Bpifrance, qui incluent les micro-entrepreneurs non commerçants, les artisans et les professions libérales, sont plus élevés.`}];
}

// Purchases of a business: the reprise figure, when the register answered it.
function purchasesFaq(p:Purchases|null,where:string):SeoPage['faq']{
 if(!p)return [];
 const month=monthLabel(p.month);
 return [{q:`Combien de commerces ont été repris ${where} en ${month} ?`,
  a:`${n(p.count)} rachats de fonds de commerce ou d’établissement ont été annoncés au BODACC ${where} en ${month} (famille « Ventes et cessions », hors apports, restructurations de groupe et cessions judiciaires). Un repreneur reprend le plus souvent un commerce existant avec ses clients, et revoit souvent ses contrats, ses fournisseurs et ses outils : c’est un moment où il choisit souvent de nouveaux prestataires.`}];
}

export function departmentSeoPage(d:DepartmentCreations):SeoPage{
 const dep=d.department,month=monthLabel(d.month);
 const change=percentChange(d.total,d.previous?.count),yoy=percentChange(d.total,d.lastYear?.count);
 const top=d.activities.find(a=>a.key!=='OTHER'&&a.key!=='NO_ACTIVITY');
 const capital=d.communes[0];
 return {
  slug:creationsPath(dep),navLabel:`Créations ${dep.in}`,updated:d.source.retrievedAt.slice(0,10),
  keywords:{primary:`créations d'entreprises ${dep.name}`,secondary:[`nouvelles entreprises ${dep.prefecture}`,`entreprises créées récemment ${dep.name}`]},
  title:prospectingTitle(dep.in,dep.code),
  description:`BODACC ${dep.code} : entreprises créées ${dep.in}${d.recent?`, ${n(d.recent.count)} en 30 jours`:''}, par secteur et par commune. Mise à jour quotidienne depuis le BODACC. Repérez vos prospects au bon moment.`,
  eyebrow:`Nouvelles entreprises · ${dep.name} (${dep.code})`,
  h1:`Nouvelles entreprises ${dep.in} (BODACC ${dep.code})`,
  intro:recentSentence(d.recent,dep.in)+`Sur le dernier mois complet (${month}), ${n(d.total)} annonces de création d’entreprise ont été publiées au BODACC ${dep.in}`
   +(change!==null?`, soit ${signed(change)} par rapport au mois précédent`:'')
   +(yoy!==null?` et ${signed(yoy)} sur un an`:'')+'.'
   +(top?` La première activité est « ${top.label.toLowerCase()} » (${pct(top.share)} des annonces).`:'')
   +(capital?` ${capital.label} en concentre ${pct(capital.share)}.`:''),
  sections:[
   {h2:`Prospecter les entreprises qui viennent de se créer ${dep.in}`,blocks:PROSPECTING_BLOCKS(dep.in)},
   {h2:'Méthode et sources',blocks:METHOD_BLOCKS},
  ],
  faq:[
   {q:`Combien d’entreprises ont été créées ${dep.in} en ${month} ?`,a:`${n(d.total)} annonces de création ont été publiées au BODACC ${dep.in} en ${month} : ${n(d.kinds.company+d.kinds.companyNoActivity)} sociétés et ${n(d.kinds.individual)} entrepreneurs individuels inscrits au registre du commerce. Les artisans hors RCS et les professions libérales ne sont pas comptés.`},
   ...yearlyFaq(d.trend,dep.in),
   ...purchasesFaq(d.purchases,dep.in),
   {q:`Où trouver la liste des nouvelles entreprises ${dep.in} ?`,a:'Les annonces nominatives sont publiques sur bodacc.fr, et chaque entreprise a sa fiche officielle sur l’Annuaire des entreprises (annuaire-entreprises.data.gouv.fr). Cette page ne publie que des totaux. Pour constituer une liste ciblée et vérifiée, ProspectOS cherche dans le registre public par secteur et par zone : voir [la prospection B2B fondée sur des preuves](/prospection-b2b).'},
   {q:'Pourquoi ces chiffres diffèrent-ils de ceux de l’INSEE ?',a:'L’INSEE compte toutes les créations, y compris les micro-entrepreneurs non commerçants, les artisans et les professions libérales. Le BODACC ne publie que les immatriculations au registre du commerce et des sociétés, datées de leur publication. Les deux séries ne se comparent pas directement.'},
   {q:'Les activités sont-elles des codes NAF officiels ?',a:'Non. Elles sont classées par mots-clés d’après l’activité déclarée dans l’annonce, selon les règles listées dans la méthode. C’est une répartition indicative, utile pour repérer les secteurs qui créent le plus.'},
  ],
  cta:regionOnQuote(dep.region)?quoteCta(dep.region,dep.in,watchCtaHref(dep)):prospectingCta(dep.in),
  related:RELATED,
 };
}

// A region or the whole country: same structure, only the place and the breakdown change.
export function zoneSeoPage(z:ZoneCreations|null,place:{slug:string;name:string;in:string;parts:string},updated:string):SeoPage{
 const month=z?monthLabel(z.month):null,first=z?.rows[0];
 const change=z?percentChange(z.total,z.previous?.count):null,yoy=z?percentChange(z.total,z.lastYear?.count):null;
 const france=place.slug===CREATIONS_HUB;
 return {
  slug:place.slug,navLabel:france?'Créations d’entreprises en France':`Créations ${place.in}`,updated,
  keywords:{primary:`créations d’entreprises ${place.name}`,secondary:['nouvelles entreprises par département','entreprises créées récemment']},
  title:france?creationsTitle(place.in,null,month):prospectingTitle(place.in),
  description:!france?`Entreprises créées ${place.in}${z?.recent?` : ${n(z.recent.count)} en 30 jours`:''}, par département. Mise à jour quotidienne depuis le BODACC. Repérez vos prospects au bon moment.`
   :z&&month?`${n(z.total)} créations d’entreprises publiées au BODACC ${place.in} en ${month}, ${place.parts}. Baromètre mensuel tiré du registre officiel, sans aucun nom.`
   :`Le baromètre mensuel des créations d’entreprises ${place.in}, ${place.parts}, tiré des annonces officielles du BODACC. Totaux uniquement, sans aucun nom.`,
  eyebrow:france?'Baromètre des créations d’entreprises':`Nouvelles entreprises · ${place.name}`,
  h1:!france?`Nouvelles entreprises ${place.in}`:month?`Créations d’entreprises ${place.in}\u202f: ${month}`:`Créations d’entreprises ${place.in}`,
  intro:(france?'':recentSentence(z?.recent??null,place.in))+(z&&month&&first?(france?`${n(z.total)} annonces de création d’entreprise ont été publiées au BODACC ${place.in} en ${month}`:`Sur le dernier mois complet (${month}), ${n(z.total)} annonces de création d’entreprise ont été publiées au BODACC ${place.in}`)
   +(change!==null?`, soit ${signed(change)} par rapport au mois précédent`:'')+(yoy!==null?` et ${signed(yoy)} sur un an`:'')
   +`. Le département le plus actif est ${first.department.name} (${first.department.code}), avec ${n(first.count)} annonces. Choisissez votre département pour voir les activités et les communes.`
   :`Chaque mois, le nombre d’annonces de création d’entreprise publiées au BODACC ${place.in}, ${place.parts}. Choisissez votre département pour voir l’évolution sur 13 mois, les activités et les communes.`),
  sections:[
   {h2:'Prospecter les entreprises qui viennent de se créer',blocks:PROSPECTING_BLOCKS('dans votre zone')},
   {h2:'Méthode et sources',blocks:METHOD_BLOCKS},
  ],
  faq:[
   {q:`Quel département crée le plus d’entreprises ${place.in} ?`,a:z&&month&&first?`En ${month}, le département qui compte le plus d’annonces de création au BODACC ${place.in} est ${first.department.name} (${first.department.code}), avec ${n(first.count)} annonces.`:'Le classement est recalculé chaque mois à partir des annonces du BODACC.'},
   ...(z?yearlyFaq(z.trend,place.in):[]),
   ...(z?purchasesFaq(z.purchases,place.in):[]),
   {q:'D’où viennent ces chiffres ?',a:'Des annonces de la famille « Créations » du BODACC, publiées par la DILA en données ouvertes sous Licence Ouverte 2.0, comptées par département et par mois de publication.'},
   {q:'Pourquoi ces chiffres diffèrent-ils de ceux de l’INSEE ?',a:'L’INSEE compte toutes les créations, y compris les micro-entrepreneurs non commerçants, les artisans et les professions libérales. Le BODACC ne publie que les immatriculations au registre du commerce et des sociétés, datées de leur publication.'},
  ],
  cta:!france?regionOnQuote(place.name)?quoteCta(place.name,place.in,'/demande-veille'):prospectingCta(place.in):{title:'Recevez 3 entreprises de votre zone à contacter maintenant',text:'Dites-moi ce que vous vendez et où : je vous envoie 3 entreprises qui ont une raison concrète d’être contactées, chacune avec sa source officielle. Sans compte.',href:'/prospects-de-votre-zone',label:'Recevoir mes 3 prospects'},
  related:RELATED,
 };
}
export const regionSeoPage=(z:ZoneCreations,r:CreationsRegion)=>zoneSeoPage(z,{slug:creationsPath(r),name:r.name,in:r.in,parts:`dans ses ${r.departments.length} départements`},z.source.retrievedAt.slice(0,10));
export const franceSeoPage=(z:ZoneCreations|null,updated:string)=>zoneSeoPage(z,{slug:CREATIONS_HUB,name:'France',in:'en France',parts:'région par région et département par département'},updated);

// ── Data blocks (rendered right after the hero) ─────────────────────────────────────────────────────────────────────────
// The homepage's style (owner request, 27 Dec. 2026: one style for the whole site): parts separated by a line, large condensed
// figures, no card. The green palette of these pages (3 Dec. 2026) is gone. Pink marks one figure: the companies just created.
const CSS=`
.pos-creations{display:grid;gap:var(--pos-space-8)}
.pos-creations>*{min-width:0}
.pos-creations__card{padding-top:var(--pos-space-5);border-top:2px solid var(--pos-text-1)}
.pos-creations>section:first-of-type{padding-top:0;border-top:0}
.pos-creations .pos-creations__card h2{margin:0 0 var(--pos-space-3);font-size:clamp(34px,8.6vw,46px)}
.pos-creations .pos-creations__card h3{margin:var(--pos-space-6) 0 var(--pos-space-1);font-family:var(--pos-font-ui);font-size:var(--pos-text-lg);font-weight:650;line-height:1.3}
.pos-creations__card p{margin:0;max-width:40em}
.pos-ui.pos-public .pos-creations a{text-underline-offset:3px}
.pos-creations__sub{color:var(--pos-text-2)}
.pos-creations__card>.pos-creations__sub{margin-bottom:var(--pos-space-4)}
.pos-creations__grid{display:grid;gap:var(--pos-space-8);grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))}
.pos-creations__facts{display:grid;gap:var(--pos-space-6) var(--pos-space-7);margin:0;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}
.pos-creations__facts>div:first-of-type{grid-column:1/-1}
.pos-creations__facts dt,.pos-creations__kpi dt{color:var(--pos-text-2)}
.pos-creations__facts dd{margin:var(--pos-space-1) 0 0}
.pos-creations__facts small{display:block;color:var(--pos-text-3)}
.pos-creations__facts ol{margin:0;padding:0;list-style:none}
.pos-creations__facts li{display:flex;justify-content:space-between;align-items:baseline;gap:var(--pos-space-4);padding:10px 0;border-top:1px solid var(--pos-border)}
.pos-creations__facts li b{font-weight:600;font-variant-numeric:tabular-nums}
.pos-creations__facts dd.pos-creations__big{width:fit-content;margin-top:var(--pos-space-2);padding:6px 12px 2px;background:var(--pos-hot);color:var(--pos-on-hot);font-family:var(--pos-font-display);font-size:clamp(64px,19vw,112px);line-height:1}
.pos-creations__kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:0 var(--pos-space-8);margin:0;border-top:2px solid var(--pos-text-1)}
.pos-creations__kpi{display:flex;align-items:baseline;justify-content:space-between;gap:var(--pos-space-4);padding:var(--pos-space-4) 0;border-bottom:1px solid var(--pos-border)}
.pos-creations__kpi dt{max-width:11em}
.pos-creations__kpi dd{margin:0;text-align:right;font-family:var(--pos-font-display);font-size:clamp(36px,9.5vw,48px);line-height:1;color:var(--pos-text-1)}
.pos-creations__kpi dd small{display:block;margin-top:6px;font-family:var(--pos-font-ui);font-size:var(--pos-text-sm);line-height:1.35;color:var(--pos-text-3)}
.pos-creations__watch{display:grid;gap:var(--pos-space-3)}
.pos-creations .pos-creations__watch :is(h2,h3){margin:0}
.pos-creations__actions{display:flex;flex-wrap:wrap;align-items:center;gap:var(--pos-space-2) var(--pos-space-5);margin-top:var(--pos-space-2)}
.pos-ui.pos-public .pos-creations__watch a.secondary{display:inline-flex;align-items:center;min-height:44px;color:var(--pos-accent);font-weight:600;text-decoration:underline}
.pos-creations__price{font-weight:600}
.pos-creations__regions{display:grid;gap:var(--pos-space-8);margin-bottom:var(--pos-space-5)}
.pos-creations__regions h3{font-family:var(--pos-font-display);font-size:clamp(30px,7.6vw,38px);font-weight:var(--pos-weight-regular);line-height:1}
.pos-creations__sale{display:grid;gap:0 var(--pos-space-8);margin:0;padding:0;border-top:1px solid var(--pos-border);list-style:none;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
.pos-creations__sale li{margin:0;padding:var(--pos-space-2) 0 var(--pos-space-3);border-bottom:1px solid var(--pos-border)}
.pos-creations__sale p.pos-creations__price{margin:0;font-weight:var(--pos-weight-regular)}
.pos-ui.pos-public :is(.pos-creations__links,.pos-creations__pills){display:flex;flex-wrap:wrap;gap:0 var(--pos-space-5);margin:0;padding:0;list-style:none}
.pos-ui.pos-public :is(.pos-creations__links,.pos-creations__pills) li{margin:0}
.pos-ui.pos-public :is(.pos-creations__links,.pos-creations__pills,.pos-creations__sale) a{display:inline-flex;align-items:center;min-height:44px;color:var(--pos-text-1);font-weight:600;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.pos-ui.pos-public .pos-creations__links a{font-weight:var(--pos-weight-regular)}
.pos-ui.pos-public .pos-creations__links a[aria-current]{font-weight:650;text-decoration:none}
.pos-creations__chart{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:3px;align-items:end;height:200px;margin-top:var(--pos-space-5);padding-top:26px;border-bottom:1px solid var(--pos-text-1)}
.pos-creations__bar{position:relative;display:flex;align-items:flex-end;height:100%}
.pos-creations__bar span{display:block;width:100%;background:var(--pos-border);min-height:2px;border-top:2px solid var(--pos-text-1)}
.pos-creations__bar--current span{background:var(--pos-text-1)}
.pos-creations__bar b{position:absolute;left:50%;transform:translateX(-50%);font-size:var(--pos-text-xs);font-weight:650;color:var(--pos-text-1);white-space:nowrap}
.pos-creations__bar--current b{left:auto;right:0;transform:none}
.pos-creations__axis{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:3px;margin-top:6px;font-size:12px;color:var(--pos-text-3);text-align:center}
.pos-creations__table{width:100%;border-collapse:collapse}
.pos-creations__table th,.pos-creations__table td{padding:11px 0 11px 10px;border-top:1px solid var(--pos-border);text-align:left;vertical-align:top}
.pos-creations__table :is(th,td):first-child{padding-left:0}
.pos-creations__table th{border-top:0;font-size:var(--pos-text-sm);font-weight:600;color:var(--pos-text-2)}
.pos-creations__table td{color:var(--pos-text-1)}
.pos-creations__table .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
/* Links in a line: 44 px to the finger, without moving the line. */
.pos-ui.pos-public .pos-creations :is(.pos-creations__table td,.pos-creations__facts li)>a{display:inline-block;margin-block:-11px;padding-block:11px}
.pos-ui.pos-public :is(.pos-creations__more,.pos-creations__sub)>a{display:inline-block;margin-block:-11px;padding-block:11px}
.pos-map+p{margin-top:var(--pos-space-3)}
.pos-creations__share{display:block;height:4px;margin-top:6px}
.pos-creations__share i{display:block;height:100%;background:var(--pos-text-1)}
.pos-creations__picker{display:grid;gap:var(--pos-space-2);max-width:640px}
.pos-creations__card>*+.pos-creations__picker{margin-top:var(--pos-space-6)}
.pos-ui.pos-public .pos-creations__picker label{margin:0;font-size:var(--pos-text-base);font-weight:600;color:var(--pos-text-1)}
.pos-creations__picker div{display:flex;flex-wrap:wrap;gap:var(--pos-space-2)}
.pos-creations__picker select{flex:1 1 240px;min-width:0;min-height:50px;padding:0 12px;border:1px solid var(--pos-border-strong);border-radius:var(--pos-radius-md);background:var(--pos-surface-card);color:var(--pos-text-1);font:inherit;font-size:16px}
.pos-ui.pos-public .pos-creations__picker button{min-height:50px}
.pos-creations__group+.pos-creations__group{margin-top:var(--pos-space-4);padding-top:var(--pos-space-2);border-top:1px solid var(--pos-border)}
.pos-creations .pos-creations__group h3{display:flex;align-items:center;min-height:44px;margin:0}
.pos-ui.pos-public .pos-creations__group h3 a{display:inline-flex;align-items:center;min-height:44px}
.pos-creations__source{margin:0;font-size:var(--pos-text-sm);color:var(--pos-text-3);max-width:48em}
.pos-ui.pos-public .pos-creations__source a{color:inherit}
.pos-creations details summary{display:flex;align-items:center;min-height:44px;margin-top:var(--pos-space-3);width:fit-content;color:var(--pos-text-1);font-weight:600;cursor:pointer}
.pos-creations__sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (min-width:1100px){.pos-creations,.pos-creations__regions{gap:var(--pos-space-9)}.pos-creations__facts{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (forced-colors:active){.pos-creations__bar span,.pos-creations__share i{background:CanvasText}.pos-creations__bar--current span{background:Highlight}}
`;
const Styles=()=><style href="pos-creations" precedence="default">{CSS}</style>;

function datasetJsonLd(name:string,description:string,url:string,updated:string,spatial:string){
 return JSON.stringify({'@context':'https://schema.org','@type':'Dataset',name,description,url,inLanguage:'fr-FR',dateModified:updated,
  spatialCoverage:{'@type':'Place',name:spatial},license:BODACC_LICENSE,isAccessibleForFree:true,
  creator:{'@type':'Organization',name:'ProspectOS',url:SITE_URL},
  // Google validates the nested source as a Dataset too: it needs its own description, and a publisher typed
  // Organization (GovernmentOrganization is refused for that field — Search Console, 2 nov. 2026).
  isBasedOn:{'@type':'Dataset',name:'BODACC — annonces commerciales',url:BODACC_PUBLIC_PAGE,license:BODACC_LICENSE,
   description:'Bulletin officiel des annonces civiles et commerciales : annonces de créations, ventes et cessions, modifications et radiations d’entreprises inscrites au registre du commerce et des sociétés, publiées en données ouvertes par la DILA.',
   publisher:{'@type':'Organization',name:'Direction de l’information légale et administrative (DILA)',url:'https://www.dila.premier-ministre.gouv.fr/'}}}).replace(/</g,'\\u003c');
}

// Pick any zone: a plain GET form (works without JavaScript) answered by app/creations-entreprises/aller/route.ts.
// The main button on the France page only: elsewhere the page's action is the demo.
export function ZonePicker({current}:{current?:string}){
 const singles=CREATIONS_DEPARTMENTS.filter(d=>!regionOf(d));
 return <form className="pos-creations__picker" action={`/${CREATIONS_HUB}/aller`} method="get">
  <label htmlFor="creations-zone">Votre région ou votre département</label>
  <div>
   <select id="creations-zone" name="zone" defaultValue={current??''} required>
    <option value="" disabled>Choisir une zone…</option>
    {CREATIONS_REGIONS.map(r=><optgroup key={r.slug} label={r.name}>
     <option value={r.slug}>{r.name}, toute la région</option>
     {r.departments.map(d=><option key={d.code} value={d.slug}>{d.name} ({d.code})</option>)}
    </optgroup>)}
    <optgroup label="Outre-mer">{singles.map(d=><option key={d.code} value={d.slug}>{d.name} ({d.code})</option>)}</optgroup>
   </select>
   <button type="submit" className={current?'pos-pbtn pos-pbtn--secondary':'pos-pbtn pos-pbtn--primary'}>Voir les chiffres</button>
  </div>
 </form>;
}

export function DepartmentLinks({departments,current}:{departments:readonly CreationsDepartment[];current?:CreationsDepartment}){
 return <ul className="pos-creations__links">
  {departments.map(d=><li key={d.code}><Link href={`/${creationsPath(d)}`} aria-current={d.code===current?.code?'page':undefined}>{d.name} ({d.code})</Link></li>)}
 </ul>;
}


// The block shown first: the last 30 days, the top 5 activities and communes of the last complete month, and the date of
// the newest notice. Totals only (rule: no name of a person on a public page). A figure the register did not answer is
// left out, never shown as zero.
function QuickFacts({recent,month,activities,communes,departments,updated}:{recent:Recent|null;month:string;
 activities?:{key:string;label:string;count:number}[];communes?:{key:string;label:string;count:number}[];
 departments?:{department:CreationsDepartment;count:number}[];updated:string}){
 const top5=<T,>(xs:T[]|undefined)=>(xs??[]).slice(0,5);
 const acts=top5(activities?.filter(a=>a.key!=='OTHER'&&a.key!=='NO_ACTIVITY'));
 return <section className="pos-creations__card" aria-labelledby="creations-facts">
  <h2 id="creations-facts">En bref</h2>
  <dl className="pos-creations__facts">
   {recent&&<div><dt>Créations publiées ces {recent.days} derniers jours</dt><dd className="pos-creations__big">{n(recent.count)}</dd></div>}
   {acts.length>0&&<div><dt>Top 5 des secteurs ({monthLabel(month)})</dt><dd><ol>{acts.map(a=><li key={a.key}><span>{a.label}</span> <b>{n(a.count)}</b></li>)}</ol></dd></div>}
   {communes&&communes.length>0&&<div><dt>Top 5 des communes ({monthLabel(month)})</dt><dd><ol>{top5(communes).map(c=><li key={c.key}><span>{c.label}</span> <b>{n(c.count)}</b></li>)}</ol></dd></div>}
   {departments&&departments.length>0&&<div><dt>Top 5 des départements ({monthLabel(month)})</dt><dd><ol>{top5(departments).map(r=><li key={r.department.code}><Link href={`/${creationsPath(r.department)}`}>{r.department.name}</Link> <b>{n(r.count)}</b></li>)}</ol></dd></div>}
   <div><dt>Dernière mise à jour</dt><dd>{dayLabel(recent?.lastPublished??updated)}<small>{recent?.lastPublished?'date de la dernière annonce publiée':'date de lecture du registre'}</small></dd></div>
  </dl>
 </section>;
}

function NeighborLinks({department}:{department:CreationsDepartment}){
 const near=neighborsOf(department.code).map(c=>CREATIONS_DEPARTMENTS.find(d=>d.code===c)).filter((d):d is CreationsDepartment=>!!d);
 if(!near.length)return null;
 return <><h3>Départements voisins</h3><nav aria-label={`Départements voisins de ${department.name}`}><DepartmentLinks departments={near}/></nav></>;
}
function OtherZones({department}:{department:CreationsDepartment}){
 const region=regionOf(department);
 return <section className="pos-creations__card" aria-labelledby="creations-zones">
  <h2 id="creations-zones">Prospecter aussi les zones voisines</h2>
  <p className="pos-creations__sub">{region&&<><Link href={`/${creationsPath(region)}`}>Voir toute la région {region.name}</Link> · </>}<Link href={`/${CREATIONS_HUB}`}>Voir la France entière</Link></p>
  <NeighborLinks department={department}/>
  {region&&<><h3>Région {region.name}</h3><nav aria-label={`Départements ${region.in}`}><DepartmentLinks departments={region.departments} current={department}/></nav></>}
  <ZonePicker current={department.slug}/>
 </section>;
}

function Trend({trend,place}:{trend:MonthCount[];place:string}){
 const max=Math.max(1,...trend.map(t=>t.count));
 return <section className="pos-creations__card" aria-labelledby="creations-trend">
  <h2 id="creations-trend">Annonces de création publiées chaque mois</h2>
  <p className="pos-creations__sub">Les 13 derniers mois complets, {place}.</p>
  <div className="pos-creations__chart" aria-hidden="true">
   {trend.map((t,i)=>{const last=i===trend.length-1,peak=t.count===max,h=Math.round(t.count/max*100);
    return <div key={t.month} className={`pos-creations__bar${last?' pos-creations__bar--current':''}`} title={`${monthLabel(t.month)} : ${n(t.count)} annonces`}>
     <span style={{height:`${h}%`}}/>
     {(last||peak)&&<b style={{bottom:`calc(${h}% + 4px)`}}>{n(t.count)}</b>}
    </div>})}
  </div>
  <div className="pos-creations__axis" aria-hidden="true">{trend.map(t=><span key={t.month}>{shortMonthLabel(t.month)}</span>)}</div>
  <details><summary>Voir les chiffres mois par mois</summary>
   <table className="pos-creations__table"><caption className="pos-creations__sr">Annonces de création par mois, {place}</caption>
    <thead><tr><th scope="col">Mois</th><th scope="col" className="num">Annonces</th></tr></thead>
    <tbody>{trend.map(t=><tr key={t.month}><td>{monthLabel(t.month)}</td><td className="num">{n(t.count)}</td></tr>)}</tbody>
   </table>
  </details>
 </section>;
}

function YearTile({trend}:{trend:readonly MonthCount[]}){
 const y=last12Months(trend);if(!y)return null;
 return <div className="pos-creations__kpi"><dt>Sur les 12 derniers mois</dt><dd>{n(y.total)}<small>{span(y)}</small></dd></div>;
}

// Left out when there is nothing to compare with, never shown as a dash.
function Change({label,total,from}:{label:string;total:number;from:MonthCount|null|undefined}){
 const v=from?percentChange(total,from.count):null;
 if(!from||v===null)return null;
 return <div className="pos-creations__kpi"><dt>{label}</dt><dd>{signed(v)}<small>{n(from.count)} en {monthLabel(from.month)}</small></dd></div>;
}
function Kpis({total,month,previous,lastYear,trend}:{total:number;month:string;previous:MonthCount|null;lastYear:MonthCount|null;trend:readonly MonthCount[]}){
 return <>
  <div className="pos-creations__kpi"><dt>Annonces de création, {monthLabel(month)}</dt><dd>{n(total)}</dd></div>
  <Change label="Par rapport au mois précédent" total={total} from={previous}/>
  <Change label="Sur un an" total={total} from={lastYear}/>
  <YearTile trend={trend}/>
 </>;
}

// Absent (null) when the register did not answer: the tile is left out, never shown as zero.
function PurchasesTile({p}:{p:Purchases|null}){
 if(!p)return null;
 return <div className="pos-creations__kpi"><dt>Reprises de fonds, {monthLabel(p.month)}</dt><dd>{n(p.count)}<small>rachats de fonds ou d’établissement annoncés</small></dd></div>;
}

const Source=({month,sales}:{month?:string;sales?:boolean})=><p className="pos-creations__source">Source : <a href={BODACC_PUBLIC_PAGE} rel="noopener">BODACC</a>, DILA, données ouvertes sous <a href={BODACC_LICENSE} rel="noopener">Licence Ouverte 2.0</a>.{month&&<> Annonces de{sales?<>{'s familles «\u00a0Créations\u00a0» et «\u00a0Ventes et cessions\u00a0»'}</>:<>{' la famille «\u00a0Créations\u00a0»'}</>} publiées en {monthLabel(month)}.</>} Totaux calculés par ProspectOS.</p>;

// Owner decision (19 Dec. 2026): each department page offers the weekly watch, with the validated wording, towards the
// quote form with the department preselected (every department, covered or not). It moves to /veille once the
// self-service watch is live.
// Owner decision (20 Dec. 2026): one component for the sale state, used by the department pages and /alerte-bodacc,
// so the two never drift apart. The price shows only in the OPEN branch. Without a region (the grouped parts of
// /alerte-bodacc), the sentence speaks of « ces régions ».
// Owner request (27 Dec. 2026, one main button per screen): /alerte-bodacc lists the prices without a button each
// (action={false}), and only its first group keeps the main button (main={false} for the two others).
export function RegionSaleOffer({region,state,href,example=true,action=true,main=true}:{region?:string;state:RegionSaleState;href:string;example?:boolean;action?:boolean;main?:boolean}){
 const button=main?'pos-pbtn pos-pbtn--primary':'pos-pbtn pos-pbtn--secondary';
 return state==='OPEN'?<>
   {region&&<p className="pos-creations__price">{watchPriceText(region)}</p>}
   {action&&<div className="pos-creations__actions">
    <a className={button} href={href}>Recevoir une démo de ma zone</a>
    {example&&<a className="secondary" href={WATCH_EXAMPLE_HREF}>Voir un exemple</a>}
   </div>}
  </>:state==='QUOTE'?<>
   <p>{region?regionQuoteText(region):QUOTE_ASK}</p>
   <div className="pos-creations__actions"><a className={button} href={href}>{QUOTE_LABEL}</a></div>
  </>:state==='OPENING'?<>
   <p>{region?regionOpeningText(region):regionsOpeningText}</p>
   <div className="pos-creations__actions">
    <a className={button} href={href}>Recevoir une démo de ma zone</a>
    {example&&<a className="secondary" href={WATCH_EXAMPLE_HREF}>Voir un exemple</a>}
   </div>
  </>:<>
   <p>{region?regionSoonText(region):regionsSoonText}</p>
   <div className="pos-creations__actions"><a className={button} href={href}>Être prévenu</a></div>
  </>;
}
// /alerte-bodacc (owner decision, 20 Dec. 2026): three parts by state instead of one card per region — « Disponible
// maintenant » (each region on sale with its price, one button), « Ouverture en cours » and « Bientôt » (the regions as links
// to their departments, one button; the request form asks for the department). Same component as the department pages.
const SALE_CARD_TITLE:Record<RegionSaleState,string>={OPEN:'Disponible maintenant',OPENING:'Ouverture en cours',SOON:'Bientôt',QUOTE:'Sur devis'};
export function RegionSaleList({read}:{read:readonly string[]}){
 const of=(state:RegionSaleState)=>CREATIONS_REGIONS.filter(r=>regionSaleState(r,read)===state);
 const pills=(rs:readonly CreationsRegion[])=><ul className="pos-creations__pills">{rs.map(r=><li key={r.slug}><a href={`/${creationsPath(r)}`}>{r.name}</a></li>)}</ul>;
 const open=of('OPEN'),opening=of('OPENING'),soon=of('SOON'),quote=of('QUOTE');
 return <><Styles/>
  <div className="pos-creations__regions">
   {open.length>0&&<section data-state="OPEN" className="pos-creations__card pos-creations__watch" aria-labelledby="sale-open">
    <h3 id="sale-open">{SALE_CARD_TITLE.OPEN}</h3>
    <ul className="pos-creations__sale">{open.map(r=><li key={r.slug}>
     <a href={`/${creationsPath(r)}`}>{r.name}</a>
     <RegionSaleOffer region={r.name} state="OPEN" href="/demande-veille" action={false}/>
    </li>)}</ul>
    <RegionSaleOffer state="OPEN" href="/demande-veille" example={false}/>
   </section>}
   {opening.length>0&&<section data-state="OPENING" className="pos-creations__card pos-creations__watch" aria-labelledby="sale-opening">
    <h3 id="sale-opening">{SALE_CARD_TITLE.OPENING}</h3>
    {pills(opening)}
    <RegionSaleOffer state="OPENING" href="/demande-veille" example={false} main={open.length===0}/>
   </section>}
   {soon.length>0&&<section data-state="SOON" className="pos-creations__card pos-creations__watch" aria-labelledby="sale-soon">
    <h3 id="sale-soon">{SALE_CARD_TITLE.SOON}</h3>
    {pills(soon)}
    <RegionSaleOffer state="SOON" href="/demande-veille" example={false} main={false}/>
   </section>}
   {quote.length>0&&<section data-state="QUOTE" className="pos-creations__card pos-creations__watch" aria-labelledby="sale-quote">
    <h3 id="sale-quote">{SALE_CARD_TITLE.QUOTE}</h3>
    {pills(quote)}
    <RegionSaleOffer state="QUOTE" href="/demande-veille" example={false} main={false}/>
   </section>}
  </div>
  <p className="pos-creations__more"><a href={WATCH_EXAMPLE_HREF}>Voir un exemple</a></p>
 </>;
}
// Owner request (28 Dec. 2026): at the very top, « Voir la carte de la Haute-Garonne » opens the homepage map set on the
// department. No button where the map has no region for it: it appears by itself the day the region opens. It is the main button of the
// screen, so the one of the watch, just below, becomes secondary.
export function DepartmentMapFirst({department}:{department:CreationsDepartment}){
 const href=mapHref(department.code);
 return href?<DepartmentMapButton code={department.code} href={href} label={`Voir la carte ${ofDepartment(department)}`}/>:null;
}
function WatchCta({department,state}:{department:CreationsDepartment;state:RegionSaleState}){
 return <section className="pos-creations__card pos-creations__watch" aria-labelledby="creations-watch">
  <h2 id="creations-watch">Veille chaque lundi</h2>
  {state!=='SOON'&&<p>{watchCtaText(department)}</p>}
  <RegionSaleOffer region={department.region} state={state} href={watchCtaHref(department)} main={!mapHref(department.code)}/>
 </section>;
}
export function DepartmentCreationsBlock({d,page}:{d:DepartmentCreations;page:SeoPage}){
 const month=monthLabel(d.month);
 const companies=d.kinds.company+d.kinds.companyNoActivity;
 return <div className="pos-creations">
  <Styles/>
  <script type="application/ld+json" dangerouslySetInnerHTML={{__html:datasetJsonLd(page.h1,page.description,`${SITE_URL}/${page.slug}`,page.updated,`${d.department.name}, France`)}}/>
  <QuickFacts recent={d.recent} month={d.month} activities={d.activities} communes={d.communes} updated={page.updated}/>
  <WatchCta department={d.department} state={departmentSaleState(d.department,enrichDepartments(process.env))}/>
  <dl className="pos-creations__kpis">
   <div className="pos-creations__kpi"><dt>Annonces de création, {month}</dt><dd>{n(d.total)}</dd></div>
   <Change label="Par rapport au mois précédent" total={d.total} from={d.previous}/>
   <Change label="Sur un an" total={d.total} from={d.lastYear}/>
   {d.total>0&&<div className="pos-creations__kpi"><dt>Part des sociétés</dt><dd>{pct(companies/d.total)}<small>{n(companies)} sociétés, {n(d.kinds.individual)} entrepreneurs individuels</small></dd></div>}
   <YearTile trend={d.trend}/>
   <PurchasesTile p={d.purchases}/>
  </dl>
  <Trend trend={d.trend} place={d.department.name}/>
  <div className="pos-creations__grid">
   <section className="pos-creations__card" aria-labelledby="creations-activities">
    <h2 id="creations-activities">Activités</h2>
    <p className="pos-creations__sub">Répartition indicative des annonces de {month}, d’après l’activité déclarée (voir la méthode).</p>
    <table className="pos-creations__table"><thead><tr><th scope="col">Activité</th><th scope="col" className="num">Annonces</th><th scope="col" className="num">Part</th></tr></thead>
     <tbody>{d.activities.map(a=><tr key={a.key}><td>{a.label}<span className="pos-creations__share" aria-hidden="true"><i style={{width:`${Math.max(1,Math.round(a.share*100))}%`}}/></span></td><td className="num">{n(a.count)}</td><td className="num">{pct(a.share)}</td></tr>)}</tbody>
    </table>
   </section>
   <section className="pos-creations__card" aria-labelledby="creations-communes">
    <h2 id="creations-communes">Communes</h2>
    <p className="pos-creations__sub">Les communes qui comptent au moins {MIN_COMMUNE_NOTICES} annonces en {month}.</p>
    {d.communes.length?<table className="pos-creations__table"><thead><tr><th scope="col">Commune</th><th scope="col" className="num">Annonces</th><th scope="col" className="num">Part</th></tr></thead>
     <tbody>{d.communes.map(c=><tr key={c.key}><td>{c.label}</td><td className="num">{n(c.count)}</td><td className="num">{pct(c.share)}</td></tr>)}</tbody>
    </table>:<p>Aucune commune n’atteint {MIN_COMMUNE_NOTICES} annonces ce mois-ci.</p>}
    {d.communesHidden>0&&<p className="pos-creations__sub">{n(d.communesHidden)} autres communes, non détaillées.</p>}
   </section>
  </div>
  <OtherZones department={d.department}/>
  <p className="pos-creations__source">Source : <a href={BODACC_PUBLIC_PAGE} rel="noopener">BODACC</a>, DILA, données ouvertes sous <a href={BODACC_LICENSE} rel="noopener">Licence Ouverte 2.0</a>. Annonces des familles {'«\u00a0Créations\u00a0»'}{d.purchases&&<> et {'«\u00a0Ventes et cessions\u00a0»'}</>} publiées en {month}. Totaux calculés par ProspectOS, données lues le {new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'Europe/Paris'}).format(new Date(d.source.retrievedAt))}.</p>
 </div>;
}

// A row of the France table: a region (its departments summed) or an overseas department on its own.
type Area={key:string;label:string;href:string;count:number;previous:number};
function franceAreas(z:ZoneCreations):Area[]{
 const by=new Map(z.rows.map(r=>[r.department.code,r]));
 const sum=(ds:readonly CreationsDepartment[],k:'count'|'previous')=>ds.reduce((s,d)=>s+(by.get(d.code)?.[k]??0),0);
 return [...CREATIONS_REGIONS.map(r=>({key:r.slug,label:r.name,href:`/${creationsPath(r)}`,count:sum(r.departments,'count'),previous:sum(r.departments,'previous')})),
  ...CREATIONS_DEPARTMENTS.filter(d=>!regionOf(d)).map(d=>({key:d.slug,label:d.name,href:`/${creationsPath(d)}`,count:by.get(d.code)?.count??0,previous:by.get(d.code)?.previous??0}))]
  .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'fr'));
}

export function ZoneCreationsBlock({z,page,region}:{z:ZoneCreations|null;page:SeoPage;region?:CreationsRegion}){
 const place=region?region.name:'France';
 const areas=z&&!region?franceAreas(z):null;
 return <div className="pos-creations">
  <Styles/>
  {z&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:datasetJsonLd(page.h1,page.description,`${SITE_URL}/${page.slug}`,page.updated,`${place}${region?', France':''}`)}}/>}
  {z&&region&&<QuickFacts recent={z.recent} month={z.month} departments={z.rows} updated={page.updated}/>}
  <section className="pos-creations__card"><ZonePicker current={region?.slug}/></section>
  {z&&<><dl className="pos-creations__kpis"><Kpis total={z.total} month={z.month} previous={z.previous} lastYear={z.lastYear} trend={z.trend}/><PurchasesTile p={z.purchases}/></dl>
   <Trend trend={z.trend} place={region?region.name:'France entière'}/></>}
  {z&&!region&&<section className="pos-creations__card" aria-labelledby="creations-map">
   <h2 id="creations-map">La carte, {monthLabel(z.month)}</h2>
   <p className="pos-creations__sub">Survolez un département pour ses chiffres, cliquez pour son baromètre détaillé.</p>
   <CreationsMap month={monthLabel(z.month)} departments={z.rows.map(r=>({code:r.department.code,name:r.department.name,slug:r.department.slug,creations:r.count,
    sales:z.purchases?z.purchases.byDepartment[r.department.code]??0:null}))}/>
   <p className="pos-creations__sub">Fond de carte : IGN Admin Express (Licence Ouverte), contours simplifiés par france-geojson. Outre-mer : voir le tableau par région.</p>
  </section>}
  {z&&areas&&<section className="pos-creations__card" aria-labelledby="creations-areas">
   <h2 id="creations-areas">Par région, {monthLabel(z.month)}</h2>
   <p className="pos-creations__sub">Évolution par rapport au mois précédent.</p>
   <table className="pos-creations__table"><thead><tr><th scope="col">Région</th><th scope="col" className="num">Annonces</th><th scope="col" className="num">Évolution</th><th scope="col" className="num">Part</th></tr></thead>
    <tbody>{areas.map(a=><tr key={a.key}><td><Link href={a.href}>{a.label}</Link></td><td className="num">{n(a.count)}</td><td className="num">{signed(percentChange(a.count,a.previous))}</td><td className="num">{pct(a.count/z.total)}</td></tr>)}</tbody>
   </table>
  </section>}
  {z&&region&&<section className="pos-creations__card" aria-labelledby="creations-departments">
   <h2 id="creations-departments">Par département, {monthLabel(z.month)}</h2>
   <p className="pos-creations__sub">Évolution par rapport au mois précédent et sur un an.</p>
   <table className="pos-creations__table"><thead><tr><th scope="col">Département</th><th scope="col" className="num">Annonces</th><th scope="col" className="num">1 mois</th><th scope="col" className="num">1 an</th></tr></thead>
    <tbody>{z.rows.map(r=><tr key={r.department.code}><td><Link href={`/${creationsPath(r.department)}`}>{r.department.name} ({r.department.code})</Link></td><td className="num">{n(r.count)}</td><td className="num">{signed(percentChange(r.count,r.previous))}</td><td className="num">{signed(percentChange(r.count,r.lastYear))}</td></tr>)}</tbody>
   </table>
  </section>}
  {!region&&<section className="pos-creations__card" aria-labelledby="creations-all">
   <h2 id="creations-all">Tous les départements</h2>
   {CREATIONS_REGIONS.map(r=><div key={r.slug} className="pos-creations__group"><h3><Link href={`/${creationsPath(r)}`}>{r.name}</Link></h3><DepartmentLinks departments={r.departments}/></div>)}
   <div className="pos-creations__group"><h3>Outre-mer</h3><DepartmentLinks departments={CREATIONS_DEPARTMENTS.filter(d=>!regionOf(d))}/></div>
  </section>}
  {region&&<section className="pos-creations__card" aria-labelledby="creations-neighbors">
   <h2 id="creations-neighbors">Régions voisines</h2>
   <ul className="pos-creations__links">{neighborRegions(region).map(r=><li key={r.slug}><Link href={`/${creationsPath(r)}`}>{r.name}</Link></li>)}</ul>
   <p className="pos-creations__sub"><Link href={`/${CREATIONS_HUB}`}>Voir la France entière</Link></p>
  </section>}
  <Source month={z?.month} sales={!!z?.purchases}/>
 </div>;
}
