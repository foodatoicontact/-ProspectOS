// Veille en libre-service — the e-mails after a subscription (owner request, 28 Dec. 2026; migration 098). Pure: from what the
// database hands over, the subject, the text and the page of the message.
//  * to the customer, once: « Votre veille est active » — trade, zone, amount, date of the first list, where the invoices and the
//    cancellation are;
//  * to the administrator: a new watch, a refused payment, a cancellation. Zone, trade, amount: never the customer's name or address.
// Same style as the application (src/ui/v2/home/palette.ts): paper, ink, one button, no picture, nothing loaded from outside.
import {tradeByKey} from '../onboarding/target-table.ts';
import {watchAmount,euros,type BillingInterval} from '../domain/billing-catalog.ts';
import {PAPER} from '../ui/v2/home/palette.ts';
import {scopeLabel} from './model.ts';

export const WATCH_MAIL_KINDS=['CUSTOMER_ACTIVE','ADMIN_NEW','ADMIN_PAYMENT_FAILED','ADMIN_CANCELED'] as const;
export type WatchMailKind=typeof WATCH_MAIL_KINDS[number];
export type WatchMailFacts={kind:WatchMailKind;scope:'REGIONS'|'FRANCE';regions:string[];trade_key:string;interval:BillingInterval;status:string;
 first_delivery_on:string|null;current_period_end:string|null;cancel_at_period_end:boolean;subscription_id:string|null};
export type WatchMail={subject:string;text:string;html:string};

const day=(iso:string,withWeekday=false)=>new Date(`${iso.slice(0,10)}T12:00:00Z`).toLocaleDateString('fr-FR',{...(withWeekday?{weekday:'long' as const}:{}),day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).replace(/(^|\s)1 (?=\p{L})/u,'$11er ');
// The end of a paid period is an instant: its day is the one in Paris.
const parisDay=(iso:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));
const clean=(s:string)=>s.replace(/[\r\n]+/g,' ').trim();
const html=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

export function watchFacts(w:Pick<WatchMailFacts,'scope'|'regions'|'trade_key'|'interval'>){
 return {trade:tradeByKey(w.trade_key)?.label??w.trade_key,zone:clean(scopeLabel(w)),
  amount:`${euros(watchAmount(w.scope==='FRANCE'?{scope:'FRANCE'}:{scope:'REGIONS',regions:w.regions},w.interval))} ${w.interval==='year'?'par an':'par mois'}`};
}

type Parts={title:string;intro?:string;rows:[string,string][];button:{label:string;url:string};after:string[];sign:string};
function render(subject:string,p:Parts):WatchMail{
 const text=[p.title,...(p.intro?[p.intro]:[]),p.rows.map(([k,v])=>`${k} : ${v}`).join('\n'),`${p.button.label} : ${p.button.url}`,...p.after,p.sign].join('\n\n');
 const cell='font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:'+PAPER.ink;
 const para=(s:string,style='')=>`<p style="margin:0 0 16px;${cell};${style}">${html(s)}</p>`;
 return {subject:clean(subject),text,html:`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(clean(subject))}</title></head>`+
  `<body style="margin:0;padding:0;background:${PAPER.bg}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER.bg}"><tr><td align="center" style="padding:24px 12px">`+
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${PAPER.card};border-radius:4px"><tr><td style="padding:28px 24px">`+
  `<p style="margin:0 0 20px;${cell};font-weight:bold">ProspectOS</p>`+
  `<h1 style="margin:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:32px;color:${PAPER.ink}">${html(p.title)}</h1>`+
  (p.intro?para(p.intro):'')+
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-top:1px solid ${PAPER.line}">${p.rows.map(([k,v])=>`<tr><td style="padding:10px 12px 10px 0;border-bottom:1px solid ${PAPER.line};${cell};color:${PAPER.soft};vertical-align:top">${html(k)}</td><td style="padding:10px 0;border-bottom:1px solid ${PAPER.line};${cell};font-weight:bold;vertical-align:top">${html(v)}</td></tr>`).join('')}</table>`+
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="background:${PAPER.ink};border-radius:3px"><a href="${html(p.button.url)}" style="display:inline-block;padding:13px 22px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:22px;font-weight:bold;color:${PAPER.bg};text-decoration:none">${html(p.button.label)}</a></td></tr></table>`+
  p.after.map(s=>para(s)).join('')+para(p.sign,'margin-bottom:0')+
  `</td></tr></table></td></tr></table></body></html>`};
}

export function watchMail(w:WatchMailFacts,siteUrl:string,contact:string):WatchMail{
 const f=watchFacts(w);
 const rows:[string,string][]=[['Métier',f.trade],['Zone',f.zone],['Montant',f.amount]];
 const end=w.current_period_end?day(parisDay(w.current_period_end)):null;
 if(w.kind==='CUSTOMER_ACTIVE')return render('Votre veille est active',{title:'C’est fait, votre veille est active.',
  intro:'Chaque lundi, vous recevez les entreprises à appeler dans votre zone, avec la raison de les appeler et l’annonce officielle.',
  rows:[...rows,['Première liste',w.first_delivery_on?day(w.first_delivery_on,true):'le lundi qui vient']],
  button:{label:'Voir ma veille',url:`${siteUrl}/veille`},
  after:['Vos factures, votre carte et la résiliation : ouvrez « Votre veille », puis « Gérer mon abonnement ».',`Une question ? Répondez à cet e-mail ou écrivez à ${contact}.`],sign:'L’équipe ProspectOS'});
 // To the administrator: Stripe's page of this very subscription, where the customer is.
 const button={label:'Ouvrir l’abonnement dans Stripe',url:w.subscription_id&&/^sub_[A-Za-z0-9]+$/.test(w.subscription_id)?`https://dashboard.stripe.com/subscriptions/${w.subscription_id}`:'https://dashboard.stripe.com/subscriptions'};
 const about=`${clean(f.trade)}, ${f.zone}, ${f.amount}`;
 if(w.kind==='ADMIN_NEW')return render(`Nouvel abonnement : ${about}`,{title:'Nouvel abonnement',intro:'Un client vient d’activer une veille.',
  rows:[...rows,['Première liste',w.first_delivery_on?day(w.first_delivery_on,true):'le lundi qui vient']],button,
  after:[`Chaque lundi, sa liste est à valider avant l’envoi : ${siteUrl}/cockpit#veille`],sign:'ProspectOS'});
 if(w.kind==='ADMIN_PAYMENT_FAILED')return render(`Paiement refusé : ${about}`,{title:'Paiement refusé',
  intro:w.status==='ACTIVE'?'Le renouvellement d’une veille avait été refusé. Le paiement est passé depuis : rien à faire.'
   :w.status==='CANCELED'?'Le renouvellement d’une veille a été refusé, puis la veille s’est terminée. Plus aucune liste ne part.'
   :'Le renouvellement d’une veille a été refusé. Aucune liste ne part tant que le paiement n’est pas passé.',
  rows,button,after:w.status!=='PAST_DUE'?[]:['Le client le voit dans « Votre veille » et peut y changer sa carte.'],sign:'ProspectOS'});
 const over=w.status==='CANCELED',kept=!over&&!w.cancel_at_period_end;
 return render(`Résiliation : ${about}`,{title:'Résiliation',
  intro:over?'Une veille est terminée. Plus aucune liste ne part.':kept?'Un client avait résilié sa veille, puis il l’a gardée : rien à faire.'
   :w.status==='PAST_DUE'?'Un client a résilié sa veille. Son dernier paiement a été refusé : aucune liste ne part tant qu’il n’est pas passé.'
   :`Un client a résilié sa veille. Ses listes continuent jusqu’${end?`au ${end}`:'à la fin de la période payée'}, puis s’arrêtent.`,
  rows:over||kept||!end?rows:[...rows,['Fin',end]],button,after:[],sign:'ProspectOS'});
}
