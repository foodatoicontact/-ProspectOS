'use client';
// « Votre veille » (/veille, migration 095): subscribe to the weekly company watch by yourself, then find each Monday's
// list (with its PDF and CSV). The signed-in session of ProspectOS (the same Supabase session as the application) calls
// /api/v1/watch/…; the server builds the Stripe lines from what it stored — the browser never names a price or a quantity.
// Owner request (28 Dec. 2026): the common menu and style; right after the payment, « C'est fait, votre veille est active. », the
// date of the first list, and the companies to call today instead of waiting for Monday.
import {useCallback,useEffect,useMemo,useState} from 'react';
import {WATCH_REGIONS,WATCH_PRICES,WATCH_FRANCE_NAME,WATCH_FRANCE_QUOTE_HREF,franceQuote,franceCompared,ANNUAL_BADGE,watchAmount,watchWeeklyLimit,euros,type BillingInterval} from '../../../domain/billing-catalog.ts';
import {TABLE} from '../../../onboarding/target-table.ts';
import {VAT_PRICE_NOTE} from '../../../domain/legal.ts';
import {DEFAULT_CRITERIA} from '../../../domain/core.ts';
import {authReturnFromUrl} from '../../../domain/auth-ux.ts';
import {sirenTyped,sirenValid,sirenShown,companyName,COMPANY_NAME_MAX,type Company,type CompanyAnswer} from '../../../domain/company.ts';
import {FIND_PHONE_TEXT} from '../../../contact/maps.ts';
import {WATCH_PROJECT,projectForWatch,todayTarget,type StarterCompany} from '../../../watch/starter.ts';
import {AccountPage,said,type PageContext} from '../account/AccountPage.tsx';
import {WATCH_SIGN_UP,appAddress} from '../shell/address.ts';
import {Button} from '../primitives.tsx';
const TRADES=TABLE.filter(t=>t.status==='VALIDE');
type Watch={id:string;scope:'REGIONS'|'FRANCE';regions:string[];trade_key:string;billing_interval:BillingInterval;status:string;
 current_period_end:string|null;cancel_at_period_end:boolean;first_delivery_on:string|null;scope_label:string;payer:boolean};
type Data={organization_id:string|null;watch:Watch|null;deliveries:{id:string;week_start:string;item_count:number}[];
 prefill:{trade_key:string|null;regions:string[];siren:string|null}|null;offers:{month:boolean;year:boolean};covered_regions:string[];soon_regions?:string[]};
const day=(iso:string,o:Intl.DateTimeFormatOptions={day:'numeric',month:'long',year:'numeric'})=>new Date(`${iso.slice(0,10)}T12:00:00Z`).toLocaleDateString('fr-FR',{...o,timeZone:'UTC'}).replace(/(^|\s)1 (?=\p{L})/u,'$11er ').replace(/(\d(?:er)?) (?=\p{L})/u,'$1\u00a0');
const monday=(iso:string)=>day(iso,{weekday:'long',day:'numeric',month:'long'});
// The end of a paid period is an instant: its day is the one in Paris.
const instantDay=(iso:string)=>day(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso)));
const per=(i:BillingInterval)=>i==='year'?'par an':'par mois';
const scopeOf=(w:Pick<Watch,'scope'|'regions'>)=>w.scope==='FRANCE'?{scope:'FRANCE' as const}:{scope:'REGIONS' as const,regions:w.regions};
const companies=(n:number)=>`${n} entreprise${n>1?'s':''}`;

// An expired confirmation link that was to lead here: the sign-up page knows how to say it and to send another one.
const opened=typeof window==='undefined'?'':window.location.href;
export function WatchApp(){
 useEffect(()=>{if(authReturnFromUrl(opened)==='LINK_INVALID')window.location.replace(WATCH_SIGN_UP.replace('#inscription',new URL(opened).hash||'#inscription'))},[]);
 return <AccountPage title="Votre veille" signedOut={<><h2>Votre veille</h2>
  <p className="pos-page__lead">Créez votre compte ou connectez-vous, puis choisissez votre métier et votre zone.</p>
  <p className="pos-page__soft">Vous reviendrez ici juste après.</p>
  <a className="pos-btn pos-btn--primary pos-btn--lg pos-page__go" href={WATCH_SIGN_UP}>Créer mon compte ou me connecter</a></>}>
  {c=><WatchScreen {...c}/>}
 </AccountPage>;
}

function WatchScreen({api,file,account,projects}:PageContext){
 const [data,setData]=useState<Data|null>(null);const [error,setError]=useState('');const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setData(await api('watch'));setError('')}catch(e){setError(said(e))}},[api]);
 useEffect(()=>{void load()},[load]);
 // Back from the Stripe page: until the webhook has activated the watch, never show the payment form again (a second
 // payment would be a second subscription). Re-read every 3 seconds, for one minute at most.
 const [paid,setPaid]=useState(false);const [reads,setReads]=useState(0);const [justPaid,setJustPaid]=useState(false);
 useEffect(()=>{setPaid(new URLSearchParams(window.location.search).get('souscription')==='ok')},[]);
 const live=!!data?.watch&&data.watch.status!=='CANCELED';
 // Only a trial fills « Aujourd'hui » by itself (migration 093). On a Solo, Pro or Équipe plan, the project the person already has
 // keeps its zone, and the page says so.
 const fills=!account?.entitlement||account.entitlement.plan==='BETA';
 const waiting=paid&&!!data&&!live;
 // Activated: the address loses its marker, so a later visit never says « Paiement reçu » again.
 useEffect(()=>{if(paid&&live){window.history.replaceState(null,'',window.location.pathname);setPaid(false);setJustPaid(true)}},[paid,live]);
 useEffect(()=>{if(!waiting||reads>=20)return;const t=setTimeout(()=>{setReads(n=>n+1);void load()},3000);return()=>clearTimeout(t)},[waiting,reads,load]);
 // A new account that comes straight here has no organization yet: the first one is created with the click on « Payer »,
 // exactly as the first project does (read again first: another tab may just have created it).
 const firstOrganization=async():Promise<string>=>{
  const known=await api('organizations') as {id:string}[];
  const id=known[0]?.id??await api('organizations','POST',{name:'Mon organisation'}) as string;
  setData(d=>d&&{...d,organization_id:id});return id;
 };
 // fn answers true when the browser is leaving for another page: the button stays off until then (a second click would do it all twice).
 const [official,setOfficial]=useState<FoundCompany|null>(null);
 const act=async(fn:()=>Promise<boolean|void>)=>{setBusy(true);setError('');setNotice('');let leaving:boolean|void=false;try{leaving=await fn()}catch(e){setError(said(e));const f=e as {code?:string;company?:FoundCompany};if(f.code==='COMPANY_TO_CONFIRM'&&f.company)setOfficial({...f.company})}finally{if(!leaving)setBusy(false)}};
 // Back with the browser's button: the page comes back as it was left, its buttons must work again.
 useEffect(()=>{const back=(e:PageTransitionEvent)=>{if(e.persisted)setBusy(false)};window.addEventListener('pageshow',back);return()=>window.removeEventListener('pageshow',back)},[]);
 const download=(id:string,format:'pdf'|'csv')=>act(async()=>{
  const url=URL.createObjectURL(await file(`watch/deliveries/${id}?format=${format}`));const a=document.createElement('a');a.href=url;a.download=`veille-${id.slice(0,8)}.${format}`;a.click();URL.revokeObjectURL(url)});
 // « Aujourd'hui » needs a project with the trade and the whole zone just paid for (never asked twice, never a region left aside). The
 // trial of a new account starts here, as it does at the first opening of the application. A project with another zone is kept as it is.
 const openToday=()=>act(async()=>{
  const watch=data!.watch!,target=todayTarget(watch);let open:string|null=null;
  // Read again: another tab, or a first try that failed halfway, may have created it.
  const all=await api('projects') as {id:string;name:string;organization_id?:string}[];
  if(target&&(fills||!all.length)){
   if(!account?.entitlement&&account?.role!=='member')await api('account/activate-trial','POST',{}).catch(()=>{});
   const known=await Promise.all(all.filter(p=>p.organization_id===data!.organization_id).map(async p=>({...p,profile:await api(`projects/${p.id}/watch-profile`).then(r=>r.profile,()=>null)})));
   const found=projectForWatch(known,target);
   if(found&&'open' in found)open=found.open;
   else{
    open=found?.save??null;
    if(!open){
     // Refused (no trial place left): the application opens all the same and says why.
     const p=await api('projects','POST',{name:WATCH_PROJECT,organization_id:data!.organization_id,offer:''}).catch(()=>null) as {id:string}|null;
     if(p){open=p.id;await api('icps','POST',{project_id:p.id,criteria:DEFAULT_CRITERIA})}
    }
    // Not saved: « Aujourd'hui » opens all the same and asks for the target.
    if(open)await api(`projects/${open}/watch-profile`,'PUT',target).catch(()=>{});
   }
  }
  window.location.assign(appAddress(open?{project:open}:{nav:'today'}));return true});
 return <div data-testid="watch-app">
  {error&&<p className="pos-banner pos-banner--error" role="alert">{error}</p>}
  {notice&&<p className="pos-banner" role="status">{notice}</p>}
  {!data&&<><h2>Votre veille</h2>{!error&&<p className="pos-page__soft">Chargement…</p>}</>}
  {/* One place, always there, for what changes by itself after the payment: a screen reader hears both sentences. */}
  <p className="pos-page__said" role="status">{waiting?(reads<20?'Paiement reçu. Votre veille s’active.':'Votre veille n’est pas encore active.'):justPaid?'C’est fait, votre veille est active.':''}</p>
  {waiting&&<div data-testid="watch-activating"><h2>{reads<20?'Paiement reçu':'Votre veille n’est pas encore active'}</h2>
   <p className="pos-page__lead">{reads<20?'Votre veille s’active, cela prend quelques instants. Ne payez pas une seconde fois.'
    :'Votre paiement est enregistré par Stripe, mais l’activation prend plus de temps que prévu. Ne payez pas une seconde fois : écrivez-nous à contact@prospectos.fr, nous vérifions tout de suite.'}</p></div>}
  {data&&!waiting&&(data.watch&&data.watch.status!=='CANCELED'
   ?<WatchStatus data={data} busy={busy} justPaid={justPaid} api={api} onDownload={download} onToday={!projects||!account||account.entitlement&&!account.entitlement.active?null:openToday} ownZone={!fills&&!!projects?.length}
    // The customer portal's address comes from the server (POST billing/portal): nothing is built here.
    onManage={()=>act(async()=>{const r=await api('billing/portal','POST',{});if(typeof r.url!=='string')return;window.location.assign(r.url);return true})}
    onAnnual={()=>{
     if(!window.confirm(`Passer votre veille à la facturation annuelle ? Votre carte est débitée aujourd’hui de ${euros(watchAmount(scopeOf(data.watch!),'year'))}, moins le montant non utilisé du mois en cours.`))return;
     void act(async()=>{await api('watch/annual','POST',{organization_id:data.organization_id});await load();setNotice('C’est fait : votre veille passe à l’année. L’affichage se met à jour dans quelques instants.')})}}/>
   :<WatchSubscribe data={data} busy={busy} api={api} official={official} onSubmit={choice=>act(async()=>{
     const r=await api('watch/checkout','POST',{organization_id:data.organization_id??await firstOrganization(),...choice});if(typeof r.url!=='string'||!r.url.startsWith('https://checkout.stripe.com/'))return;window.location.assign(r.url);return true})}/>)}
 </div>;
}

// One company to call: the first one is the only card, the pink only on what has just changed; the others are lines.
function Company({c,first}:{c:StarterCompany;first?:boolean}){
 const links=<div className="pos-page__links">{c.phone&&<a className="pos-textlink" href={c.phone} target="_blank" rel="noopener noreferrer" title={FIND_PHONE_TEXT.fr.hint}>{FIND_PHONE_TEXT.fr.label}</a>}
  <a className="pos-textlink" href={c.notice} target="_blank" rel="noopener noreferrer">Voir l’annonce officielle</a></div>;
 const said=<><p className="pos-fresh">{first?<mark>{c.event}</mark>:c.event}</p>{c.detail&&<p className="pos-tcard__activity">{c.detail}</p>}</>;
 return first?<article className="pos-tcard" data-testid="watch-first"><h4 className="pos-tcard__name">{c.name}</h4>{said}
   {c.why&&<p className="pos-tcard__why">{c.why}</p>}{c.note&&<p className="pos-tcard__note">{c.note}</p>}{links}</article>
  :<li className="pos-trow"><h4 className="pos-trow__name">{c.name}</h4>{said}{links}</li>;
}

function WatchStatus({data,busy,justPaid,api,onDownload,onAnnual,onManage,onToday,ownZone}:{data:Data;busy:boolean;justPaid:boolean;api:PageContext['api'];onDownload:(id:string,f:'pdf'|'csv')=>void;onAnnual:()=>void;onManage:()=>void;onToday:(()=>void)|null;ownZone:boolean}){
 const w=data.watch!,first=!data.deliveries.length,active=w.status==='ACTIVE';
 const [starter,setStarter]=useState<StarterCompany[]|null>(null);
 // Between the payment and the first list: what the watch would find today. Not read: the page simply says when the list arrives.
 useEffect(()=>{if(!first||!active)return;let on=true;api('watch/starter').then(r=>{if(on)setStarter(r.companies??[])}).catch(()=>{if(on)setStarter([])});return()=>{on=false}},[api,first,active]);
 const trade=TRADES.find(t=>t.key===w.trade_key)?.label??w.trade_key;
 const today=onToday&&<><Button variant="primary" size="lg" className="pos-page__go" disabled={busy} loading={busy} onClick={onToday}>Ouvrir « Aujourd’hui »</Button>
  {ownZone&&<p className="pos-page__soft">« Aujourd’hui » garde la zone de votre projet. La liste du lundi couvre toute votre veille.</p>}</>;
 return <>
  <h2>{!active?'Votre veille':first?(justPaid?'C’est fait, votre veille est active.':'Votre veille est active.'):'Votre veille'}</h2>
  {w.status==='PAST_DUE'&&<p className="pos-banner pos-banner--error" role="alert">Le dernier paiement n’a pas abouti : {w.payer?'mettez à jour votre carte avec « Gérer mon abonnement », plus bas.':'la personne qui a souscrit doit mettre à jour sa carte.'}</p>}
  {active&&first&&<p className="pos-page__lead">{w.first_delivery_on?`Votre première liste arrive le ${monday(w.first_delivery_on)}.`:'Votre première liste arrive lundi.'}</p>}
  <p className="pos-page__soft">{trade}, {w.scope_label}. Au plus {companies(watchWeeklyLimit(scopeOf(w)))} chaque lundi.</p>
  {first&&!!starter?.length&&<section className="pos-page__part" aria-labelledby="watch-now"><h3 id="watch-now">En attendant, voici les entreprises à appeler dès aujourd’hui</h3>
   <Company c={starter[0]!} first/>
   {starter.length>1&&<ul className="pos-trows">{starter.slice(1).map(c=><Company key={c.notice+c.name} c={c}/>)}</ul>}
   {today}
  </section>}
  {first&&active&&starter&&!starter.length&&<section className="pos-page__part"><p>Aucune annonce récente ne correspond aujourd’hui à votre métier dans votre zone. De nouvelles annonces sont lues chaque nuit.</p>
   {today}</section>}
  {!first&&<section className="pos-page__part" aria-labelledby="watch-lists"><h3 id="watch-lists">Vos listes</h3>
   <ul className="pos-trows">{data.deliveries.map(d=><li key={d.id} className="pos-trow"><h4 className="pos-trow__name">Semaine du {day(d.week_start)}</h4><p>{companies(d.item_count)}</p>
    <div className="pos-page__links"><button type="button" className="pos-textlink" disabled={busy} onClick={()=>onDownload(d.id,'pdf')}>Télécharger en PDF</button>
     <button type="button" className="pos-textlink" disabled={busy} onClick={()=>onDownload(d.id,'csv')}>Télécharger en CSV</button></div></li>)}</ul></section>}
  <section className="pos-page__part" aria-labelledby="watch-plan"><h3 id="watch-plan">Votre abonnement</h3>
   <p>{euros(watchAmount(scopeOf(w),w.billing_interval))} {per(w.billing_interval)}.{w.current_period_end&&active&&(w.cancel_at_period_end?` Résilié : vos listes continuent jusqu’au ${instantDay(w.current_period_end)}.`:` Prochain paiement le ${instantDay(w.current_period_end)}.`)}</p>
   {w.payer?<><p className="pos-page__soft">Vos factures, votre carte et la résiliation :</p>
     <Button size="lg" disabled={busy} onClick={onManage}>Gérer mon abonnement</Button>
     {w.payer&&w.billing_interval==='month'&&data.offers.year&&active&&!w.cancel_at_period_end&&<button type="button" className="pos-textlink" disabled={busy} onClick={onAnnual}>Passer à l’année : {ANNUAL_BADGE}</button>}</>
    :<p className="pos-page__soft">La personne qui a souscrit cette veille gère le paiement et la résiliation depuis son compte.</p>}
  </section>
 </>;
}

// The company to invoice (owner decision, 28 Dec. 2026): its number, then the name the register gives, confirmed by the customer.
// Register silent, or company too recent: the name is typed. Asked here, so the Stripe page asks for it no more.
type FoundCompany=Extract<CompanyAnswer,{status:'FOUND'}>;
// official: the name the server just answered for this number, to confirm. asked: how many times « Payer » was pressed without a company.
function CompanyField({api,known,official,asked,onCompany}:{api:PageContext['api'];known:string|null;official:FoundCompany|null;asked:number;onCompany:(c:Company|null)=>void}){
 const [typed,setTyped]=useState(known?sirenShown(known):'');const [name,setName]=useState('');const [sure,setSure]=useState(false);
 const [answer,setAnswer]=useState<CompanyAnswer|null>(null);
 const siren=sirenTyped(typed),valid=sirenValid(siren),wrong=!valid&&siren.length>=9;
 useEffect(()=>{setAnswer(null);setSure(false);if(!valid)return;if(official?.siren===siren){setAnswer(official);return}let on=true;
  api('watch/company','POST',{siren}).then(r=>{if(on)setAnswer(r)}).catch(()=>{if(on)setAnswer({status:'SILENT'})});return()=>{on=false}},[api,siren,valid,official]);
 const found=answer?.status==='FOUND'?answer:null,byHand=!!answer&&!found,written=companyName(name);
 useEffect(()=>{onCompany(!valid?null:found?(sure?{siren,name:found.name}:null):byHand&&written.length>=2?{siren,name:written}:null)},[onCompany,siren,valid,found,sure,byHand,written]);
 // Pressed too early: the field that is missing says so and takes the focus; it stops as soon as something is written.
 const [told,setTold]=useState(false);const missing=!valid?'watch-siren':byHand&&written.length<2?'watch-company':null;
 useEffect(()=>{if(!asked)return;setTold(true);if(missing)document.getElementById(missing)?.focus()},[asked]);// eslint-disable-line react-hooks/exhaustive-deps
 const short=told&&missing==='watch-siren'&&!wrong,unnamed=told&&missing==='watch-company';
 return <fieldset className="pos-field pos-page__company"><legend>Votre entreprise</legend>
  <label className="pos-field__label" htmlFor="watch-siren">Numéro SIREN</label>
  <input id="watch-siren" type="text" inputMode="numeric" autoComplete="off" maxLength={24} required value={typed} onChange={e=>{setTold(false);setTyped(e.target.value)}} aria-invalid={wrong||short} aria-describedby="watch-siren-help"/>
  <p id="watch-siren-help" role="status" className={wrong||short?'pos-declare__error':'pos-page__soft'}>{wrong?'Vérifiez ce numéro : il compte 9 chiffres, et l’un d’eux semble faux.':short?'Écrivez les 9 chiffres de votre numéro.':'9 chiffres. Le numéro et le nom de votre entreprise figurent sur votre facture.'}</p>
  <div role="status">{valid&&!answer&&<p className="pos-page__soft">Nous cherchons votre entreprise…</p>}
   {found&&<p><b>{found.name}</b>{found.city&&<>, {found.city}</>}</p>}
   {byHand&&<p>{answer!.status==='UNKNOWN'?'Le registre ne donne pas de nom à ce numéro. Vérifiez-le. S’il est juste, écrivez le nom ici.':'Le registre ne répond pas pour le moment. Écrivez le nom ici.'}</p>}</div>
  {found&&<label className="pos-radio"><input type="checkbox" checked={sure} required onChange={e=>setSure(e.target.checked)}/> C’est bien mon entreprise</label>}
  {byHand&&<><label className="pos-field__label" htmlFor="watch-company">Nom de votre entreprise</label>
   <input id="watch-company" type="text" autoComplete="organization" minLength={2} maxLength={COMPANY_NAME_MAX} required value={name} onChange={e=>{setTold(false);setName(e.target.value)}} aria-invalid={unnamed} aria-describedby={unnamed?'watch-company-help':undefined}/>
   {unnamed&&<p id="watch-company-help" role="alert" className="pos-declare__error">Écrivez le nom de votre entreprise.</p>}</>}
 </fieldset>;
}

function WatchSubscribe({data,busy,api,official,onSubmit}:{data:Data;busy:boolean;api:PageContext['api'];official:FoundCompany|null;onSubmit:(c:{scope:'REGIONS';regions:string[];trade_key:string;interval:BillingInterval;company:Company})=>void}){
 const [company,setCompany]=useState<Company|null>(null);const [asked,setAsked]=useState(0);
 const [interval,setInterval]=useState<BillingInterval>('month');
 // Only the regions read today can be chosen (owner decision, 14 Dec. 2026): a prefilled region outside them is dropped.
 const covered=useMemo(()=>new Set(data.covered_regions??[]),[data.covered_regions]);
 const [regions,setRegions]=useState<string[]>((data.prefill?.regions??[]).filter(r=>covered.has(r)));
 const [trade,setTrade]=useState(data.prefill?.trade_key??'');
 const scope=useMemo(()=>({scope:'REGIONS' as const,regions}),[regions]);
 const total=regions.length?watchAmount(scope,interval):null;
 const open=interval==='year'?data.offers.year:data.offers.month;
 // Metropolitan France is on quote (owner decision, 2 Jan. 2027): one link, never a choice to pay here.
 const france=franceCompared(regions.length,interval);
 const toggle=(code:string)=>setRegions(r=>r.includes(code)?r.filter(x=>x!==code):[...r,code].sort());
 // Owner request (2 Jan. 2027): « Bientôt » names only the regions whose reading has begun; everything else is one sentence.
 const soon=WATCH_REGIONS.filter(r=>data.soon_regions?.includes(r.code)),all=WATCH_REGIONS.every(r=>covered.has(r.code));
 return <><h2>Votre veille</h2>
  <p className="pos-page__lead">Chaque lundi, les entreprises de votre zone qui viennent d’être créées, de transférer leur siège ou d’être reprises, avec la raison de les appeler et l’annonce officielle.</p>
  <p className="pos-page__soft">Sans exclusivité. Aucun volume minimum n’est promis.</p>
  <form className="pos-page__form" onSubmit={e=>{e.preventDefault();if(!company)setAsked(n=>n+1);else if(trade&&regions.length)onSubmit({...scope,trade_key:trade,interval,company})}}>
  <fieldset className="pos-field"><legend>Votre métier</legend>
   <select value={trade} onChange={e=>setTrade(e.target.value)} required aria-label="Votre métier">
    <option value="">Choisissez…</option>{TRADES.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select>
   {data.prefill?.trade_key&&trade===data.prefill.trade_key&&<p className="pos-page__soft">Repris de « Votre cible » : modifiez si besoin.</p>}
  </fieldset>
  <fieldset><legend>Votre zone</legend>
   <p className="pos-page__soft">{euros(WATCH_PRICES.WATCH_REGION[interval])} {per(interval)} pour une région, puis {euros(WATCH_PRICES.WATCH_EXTRA[interval])} par région en plus.</p>
   <div className="pos-page__choices">
    {WATCH_REGIONS.filter(r=>covered.has(r.code)).map(r=><label key={r.code} className="pos-radio"><input type="checkbox" checked={regions.includes(r.code)} onChange={()=>toggle(r.code)}/> {r.name}</label>)}</div>
   {soon.length>0&&<p className="pos-page__soft">Bientôt : {soon.map(r=>r.name).join(', ')}.</p>}
   {france&&<p>Avec {regions.length} régions, toute la {WATCH_FRANCE_NAME} peut vous coûter {france}.</p>}
   <p><a className="pos-textlink" href={WATCH_FRANCE_QUOTE_HREF}>{franceQuote(interval)}</a></p>
   {!all&&<p><a className="pos-textlink" href="/demande-veille">Autre zone : demandez un devis</a></p>}
  </fieldset>
  <CompanyField api={api} known={data.prefill?.siren??null} official={official} asked={asked} onCompany={setCompany}/>
  <fieldset><legend>Votre paiement</legend>
   <label className="pos-radio"><input type="radio" name="interval" checked={interval==='month'} onChange={()=>setInterval('month')}/> Chaque mois</label>
   <label className="pos-radio"><input type="radio" name="interval" checked={interval==='year'} onChange={()=>setInterval('year')}/> Chaque année : {ANNUAL_BADGE}</label>
  </fieldset>
  <div className="pos-page__pay">
   {total!==null&&<p className="pos-page__total"><b>Total : {euros(total)} {per(interval)}</b></p>}
   {total!==null&&<p className="pos-page__soft">{VAT_PRICE_NOTE}. Au plus {companies(watchWeeklyLimit(scope))} par semaine.</p>}
   {!open&&<p className="pos-banner">La souscription en ligne n’est pas encore ouverte. <a href="/demande-veille">Demandez la veille</a> : nous revenons vers vous.</p>}
   <Button type="submit" variant="primary" size="lg" disabled={busy||!open||!trade||!regions.length} loading={busy}>Payer et activer ma veille</Button>
   <p className="pos-page__soft">Paiement sécurisé sur la page Stripe. Votre première liste arrive le lundi suivant. Sans engagement en mensuel : vous résiliez depuis votre compte.</p>
  </div>
 </form></>;
}
