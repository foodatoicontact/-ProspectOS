import {HEAD,esc,frenchDate} from './page.ts';
import type {DemoTodayView,DemoTodayCard} from './today.ts';
import type {PresentedTender} from '../tenders/watch-api.ts';
// The public demo link « Aujourd'hui » (migration 087, owner decisions of 13 Dec. 2026) as one self-contained HTML page:
// read-only, no account, no form, no script, no export. The cards say what the Today screen says (src/demo-share/today.ts,
// same formatter); the public tenders of the zone appear only when the BOAMP block is switched on in production
// (BOAMP_WATCH_ENABLED). In place of « Créer mon compte et garder ces résultats » (the list links keep it), one button:
// « Recevoir cette liste chaque lundi », towards the watch request (or, later, its online subscription).

// The button's address: a path of this site only (DEMO_TODAY_CTA_PATH), « /demande-veille » otherwise — never another site.
export const DEMO_TODAY_CTA_DEFAULT='/demande-veille';
export function demoTodayCtaPath(env:Record<string,string|undefined>):string{
 const v=(env.DEMO_TODAY_CTA_PATH??'').trim();
 return /^\/(?!\/)[A-Za-z0-9\-_/]{0,80}(#[A-Za-z0-9\-_]{1,40})?$/.test(v)?v:DEMO_TODAY_CTA_DEFAULT;
}
const EXTRA=`.sec{margin:26px 0 10px;font-size:15px;color:#fff;font-weight:700}.sec small{color:#a8adde;font-weight:500}
.chips.top3{margin:16px 0 0}.chip.c{background:#e8f8ee;color:#12733a}.chip.v{background:#fff4e5;color:#8a4b00}.chip.w{background:#eef0fb;color:#3b3fa0}
.lead p{margin:6px 0 0;font-size:14.5px}.lead .ev{font-size:13px;color:#5b5f7d;font-weight:600}.lead .why{color:#221d5c}.lead .ok{color:#12733a;font-size:13px}
.ident{background:#141a3a;border:1px solid #262d57;border-radius:12px;padding:12px;margin:10px 0 0;color:#c9cdf0;font-size:14px}
.tender{background:#fff;color:#12152b;border-radius:14px;padding:14px;margin:0 0 10px}.tender .t{font-weight:700;overflow-wrap:anywhere}
.tender p{margin:4px 0 0;font-size:14px}.tender .s{font-size:12.5px;color:#5b5f7d}
details{margin:8px 0 0}summary{cursor:pointer;color:#c9cdf0;min-height:44px;display:flex;align-items:center}`;

const daysLeft=(iso:string,now:number)=>Math.max(0,Math.ceil((new Date(iso).getTime()-now)/86400_000));
const frDay=(iso:string)=>new Date(iso).toLocaleDateString('fr-FR',{day:'numeric',month:'long',timeZone:'Europe/Paris'});
// The Today block's own words (src/ui/v2/today/TendersBlock.tsx, deadlineText).
export function deadlineText(iso:string,now=Date.now()){const n=daysLeft(iso,now);
 return `Réponse avant le ${frDay(iso)} · ${n===0?'aujourd’hui':n===1?'demain':`dans ${n} jours`}`}

const link=(u:string|null,label:string)=>u?`<a class="src" href="${esc(u)}" target="_blank" rel="noopener noreferrer nofollow">${esc(label)} ↗</a>`:'';
function card(c:DemoTodayCard):string{
 const l=c.lead;
 const body=l?`<div class="lead"><p class="ev">${esc(l.event)}</p>${l.activity?`<p>${esc(l.activity)}</p>`:''}${l.move?`<p>${esc(l.move)}</p>`:''}${l.whyNow?`<p class="why">${esc(l.whyNow)}</p>`:''}${l.verified?`<p class="ok">${esc(l.verified)}</p>`:''}</div>`
  :`<p class="act">${esc(c.explanation)}</p>`;
 return `<article class="card" data-testid="demo-today-card" data-section="${c.section}"><div class="top"><div class="name">${esc(l?.name??c.name)}</div></div>${body}${link(c.url,'Voir l’annonce officielle')}</article>`;
}
function tender(t:PresentedTender,now:number):string{
 const lots=t.lots.length?`<p>${t.lots.slice(0,6).map(x=>esc(`${x.num?`Lot ${x.num} – `:''}${x.title||x.trades.join(', ')}`)).join('<br>')}</p>`:t.trades.length?`<p>${esc(t.trades.join(', '))}</p>`:'';
 return `<article class="tender" data-testid="demo-today-tender"><p class="t">${esc(t.title)}</p><p>${esc(t.buyer)} · ${esc(t.place)}</p><p>${esc(deadlineText(t.deadline,now))}</p>${lots}
${t.rectified?'<p class="s">Avis rectifié : vérifiez l’avis officiel</p>':''}${link(t.url,'Voir l’avis officiel')}<p class="s">${esc(t.source_line)}</p></article>`;
}
const section=(title:string,cards:DemoTodayCard[])=>cards.length?`<h2 class="sec">${esc(title)} <small>· ${cards.length}</small></h2>${cards.map(card).join('')}`:'';

// Owner decision (19 Dec. 2026): a GENERIC demo (an example shown by a partner to its network) never says « préparée pour
// vous ». Owner decision (20 Dec. 2026): the generic banner belongs to the generic demo PROJECT, not to every project of
// the trade — a personal demo of the same trade (e.g. « Démo, Outils internes et applis web, Normandie ») keeps
// « Démo préparée pour vous par Kevin, ProspectOS ». A project is generic when its trade is listed AND its name starts
// with the listed prefix.
export const EXAMPLE_BANNERS:Readonly<Record<string,{prefix:string;text:string}>>=Object.freeze({
 'agence-ia':{prefix:'Démo, Agence IA,',text:'Exemple de démo ProspectOS pour une agence IA'}});
export const exampleBanner=(tradeKey:string|null|undefined,projectName:string|null|undefined):string|null=>{
 const b=tradeKey?EXAMPLE_BANNERS[tradeKey]:undefined;return b&&(projectName??'').startsWith(b.prefix)?b.text:null};
export function renderDemoTodayPage(v:DemoTodayView,o:{author?:string;ctaPath?:string;now?:number}={}):string{
 const author=(o.author??'').trim().slice(0,60)||'Kevin';const now=o.now??Date.now();
 const cta=o.ctaPath??DEMO_TODAY_CTA_DEFAULT;const until=frenchDate(v.expiresAt);
 const title=`${v.projectName} · démo ProspectOS`;
 const chips=`<div class="chips top3"><span class="chip c">${v.contact.length} à contacter</span><span class="chip v">${v.confirm.length} à confirmer</span><span class="chip w">${v.watch.length} en veille</span></div>`;
 const tenders=v.tenders?`<h2 class="sec">Marchés publics ouverts <small>· ${v.tenders.notices.length}</small></h2>${v.tenders.notices.map(t=>tender(t,now)).join('')||'<p class="note">Aucun appel d’offres ouvert dans votre zone en ce moment.</p>'}
${v.tenders.neighbours.length?`<details><summary>Départements voisins · ${v.tenders.neighbours.length}</summary>${v.tenders.neighbours.map(t=>tender(t,now)).join('')}</details>`:''}`:'';
 const total=v.contact.length+v.confirm.length+v.watch.length;
 return `${HEAD(title).replace('</head>',`<style>${EXTRA}</style></head>`)}<body>
<div class="by">${exampleBanner(v.tradeKey,v.projectName)??`Démo préparée pour vous par <b>${esc(author)}</b>, ProspectOS`}</div>
<div class="wrap"><header><a class="logo" href="/"><span>P.</span>ProspectOS</a>
<div class="eyebrow">Démo en lecture seule · Aujourd’hui</div><h1>${esc(v.projectName)}</h1>${chips}</header>
<main>${total?`${section('À contacter',v.contact)}${section('À confirmer',v.confirm)}${section('En veille',v.watch)}`:'<p class="empty">Rien à signaler aujourd’hui dans cette démo.</p>'}
${v.identify?`<p class="ident">${v.identify===1?'1 entreprise à identifier':`${v.identify} entreprises à identifier`}</p>`:''}
${tenders}
<p class="note">Chaque fiche vient d’une annonce officielle, avec son lien. Aucun numéro de téléphone ni e-mail n’est fourni. Les entreprises inscrites contre la prospection et les entrepreneurs individuels ne sont jamais proposés.${until?` Ce lien est valable jusqu’au ${esc(until)}.`:''}</p></main></div>
<div class="cta"><a href="${esc(cta)}" data-testid="demo-today-cta">Recevoir cette liste chaque lundi</a><small>Une veille de votre zone, livrée chaque lundi.</small></div>
</body></html>`;
}
