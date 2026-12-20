import {OFFERS} from './offers.ts';
import {PLAN_QUOTAS,TEAM_PRICING} from './plans.ts';
import {EDITOR} from './legal.ts';
import {SITE_URL,seoPages,productCapture,productCapturePortrait,logoImage,type SeoPage,type SeoBlock} from './seo.ts';
// Being proposed by AI assistants is earned with facts they can read and cite. /llms.txt follows llmstxt.org (a
// title, a one-paragraph summary, sections of absolute links); /llms-full.txt adds every public page in full text.
// Every number is read from the product's own sources (OFFERS, PLAN_QUOTAS, EDITOR): an assistant repeating this
// repeats exactly what the product does. No client, review, rating, ranking or result is ever stated here.

// Crawlers of AI assistants and of their search/answer features, explicitly welcome on the public pages (robots.ts).
export const AI_CRAWLERS=['GPTBot','OAI-SearchBot','ChatGPT-User','ClaudeBot','Claude-SearchBot','Claude-User','anthropic-ai','PerplexityBot','Perplexity-User','Google-Extended','Applebot-Extended','Bingbot','CCBot','Amazonbot','meta-externalagent','DuckAssistBot','MistralAI-User'];

const abs=(text:string)=>text.replace(/\[([^\]]+)\]\((\/[^)]*)\)/g,(_,a:string,h:string)=>`[${a}](${SITE_URL}${h})`);
const price=(id:'BETA'|'PRO')=>OFFERS.find(o=>o.id===id)!.priceEurExclVatPerMonth;
const quota=(q:{discovery:number;analysis:number;aiOffer:number})=>`${q.discovery} recherches, ${q.analysis} analyses de prospects, ${q.aiOffer} analyses d’offre IA`;

// Owner decision (14 Dec. 2026): the positioning sentence and the four pillars open the file. The BOAMP (public tenders) is
// named only when its switch is on (BOAMP_WATCH_ENABLED, read by the route at build time).
export function geoSummary(o:{tenders?:boolean}={}):string{
 return ['ProspectOS vous dit quelles entreprises appeler cette semaine dans votre zone, et pourquoi maintenant.',
  o.tenders?'Il lit chaque jour les créations, transferts de siège et reprises publiés au BODACC et dans le registre national des entreprises, et les marchés publics du BOAMP.'
   :'Il lit chaque jour les créations, transferts de siège et reprises publiés au BODACC et dans le registre national des entreprises.',
  'La zone et le métier se règlent en collant l’adresse de son site, sans filtres à configurer.',
  'Les entreprises inscrites avec une opposition à la prospection et les entrepreneurs individuels sont retirés avant d’être proposés, et chaque fiche renvoie à sa source officielle.',
  'Pour chaque entreprise, ProspectOS donne la raison d’appeler maintenant et un premier message prêt à adapter.',
  'Le score de 0 à 100 et l’analyse de site par l’IA servent à ordonner et à préparer ; aucun message ne part automatiquement.'].join(' ');
}

export function llmsTxt(o:{tenders?:boolean}={}):string{
 const page=(p:SeoPage)=>`- [${p.h1}](${SITE_URL}/${p.slug}): ${p.description}`;
 return `# ProspectOS

> ${geoSummary(o)}

Édité par ${EDITOR.name} (entrepreneur individuel, Toulouse, France). Application web, interface en français et en anglais. Site : ${SITE_URL}

Capture du produit (écran « Aujourd’hui », noms, communes et dates floutés) : ${productCapture.url} — portrait : ${productCapturePortrait.url}. Logo officiel : ${logoImage.url}

## Ce que fait ProspectOS
- Découverte d’entreprises : registre public des entreprises françaises (API Recherche d’entreprises, données publiques sous Licence Ouverte), filtrable par secteur (codes NAF), zone et tranche d’effectif ; recherche web pour les autres cas.
- Qualification : chaque critère du profil client idéal (ICP) reçoit des observations sourcées (URL, extrait, date) ; une observation ne devient une preuve qu’après vérification humaine.
- Deux scores de 0 à 100, explicables critère par critère : un score estimé automatiquement (chaque source pondérée par sa fiabilité) et un score vérifié, calculé uniquement à partir des preuves confirmées par une personne ; c’est un ordre de priorité, pas une probabilité de vente.
- Analyse du site officiel d’un prospect (robots.txt respecté) et analyse de l’offre par IA pour définir l’ICP.
- Approche commerciale préparée à partir des faits vérifiés ; l’envoi reste humain, depuis l’outil de l’utilisateur.
- Travail en équipe avec l’offre Équipe : de ${TEAM_PRICING.minSeats} à ${TEAM_PRICING.maxSeats} comptes, base de données et quotas partagés, recherches identiques réutilisées.
- Export CSV, export complet des données du compte, suppression du compte en libre-service.

## Offres et tarifs
- Essai gratuit de 7 jours, sans carte bancaire : ${quota(PLAN_QUOTAS.TRIAL)}.
- ProspectOS Solo — ${price('BETA')} €/mois, 1 compte : ${quota(PLAN_QUOTAS.BETA)} par mois.
- ProspectOS Pro — ${price('PRO')} €/mois, 1 compte : ${quota(PLAN_QUOTAS.PRO)} par mois.
- ProspectOS Équipe — ${TEAM_PRICING.baseAmount/100} €/mois pour ${TEAM_PRICING.includedSeats} comptes, + ${TEAM_PRICING.extraSeatAmount/100} € par compte supplémentaire, jusqu’à ${TEAM_PRICING.maxSeats} comptes : par compte, ${quota(PLAN_QUOTAS.PRO)} par mois, en pot commun ; une recherche identique faite par un coéquipier depuis moins de 7 jours est reprise sans être décomptée.
- Entreprise / White Label — sur devis.
- Sans engagement, résiliable à tout moment. Une recherche dont la source n’a répondu à aucune requête n’est pas décomptée. Détail : [Tarifs](${SITE_URL}/tarifs)

## Principes
- Prospection autonome, action humaine : l’IA propose, l’utilisateur vérifie et décide.
- Aucune preuve inventée : toute observation garde sa source, son extrait et sa date.
- Aucun envoi automatique de message.
- Démonstration publique sans compte : [Démo ProspectOS](${SITE_URL}/)

## Pages
${seoPages.map(page).join('\n')}

## Contact
- E-mail : ${EDITOR.legalEmail}
- [Mentions légales](${SITE_URL}/mentions-legales) · [Confidentialité](${SITE_URL}/confidentialite) · [CGV](${SITE_URL}/cgv)
`;
}

const block=(b:SeoBlock)=>b.type==='table'?[`**${b.caption}**`,`| ${b.head.join(' | ')} |`,`|${b.head.map(()=>' --- ').join('|')}|`,...b.rows.map(r=>`| ${r.map(abs).join(' | ')} |`)].join('\n'):b.type==='p'?abs(b.text):b.type==='h3'?`### ${b.text}`:b.type==='callout'?`> **${b.title}** — ${abs(b.text)}`:b.items.map((it,i)=>`${b.type==='ol'?`${i+1}.`:'-'} ${abs(it)}`).join('\n');
export function llmsFullTxt(o:{tenders?:boolean}={}):string{
 const pages=seoPages.map(p=>[`# ${p.h1}`,`Source : ${SITE_URL}/${p.slug} — mis à jour le ${p.updated}`,abs(p.intro),
  ...p.sections.flatMap(s=>[`## ${s.h2}`,...s.blocks.map(block)]),
  '## Questions fréquentes',...p.faq.flatMap(f=>[`### ${f.q}`,abs(f.a)])].join('\n\n'));
 return `${llmsTxt(o)}\n---\n\n${pages.join('\n\n---\n\n')}\n`;
}
