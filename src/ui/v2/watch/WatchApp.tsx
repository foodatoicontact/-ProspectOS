'use client';
// « Votre veille » (/veille, migration 090): subscribe to the weekly company watch by yourself, then find each Monday's
// list (with its PDF and CSV). The signed-in session of ProspectOS (the same Supabase session as the application) calls
// /api/v1/watch/…; the server builds the Stripe lines from what it stored — the browser never names a price or a quantity.
import {useCallback,useEffect,useMemo,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {WATCH_REGIONS,WATCH_PRICES,ANNUAL_BADGE,watchAmount,watchWeeklyLimit,euros,type BillingInterval} from '../../../domain/billing-catalog.ts';
import {TABLE} from '../../../onboarding/target-table.ts';
import {VAT_PRICE_NOTE} from '../../../domain/legal.ts';
import {WATCH_PAUSED_CODE,WATCH_PAUSED_TEXT,WATCH_PAUSED_ASK,WATCH_REQUEST_HREF} from '../../../watch/paused.ts';
import '../dedicated/dedicated.css';
const sbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL,sbKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const auth=sbUrl&&sbKey?createClient(sbUrl,sbKey):null;
const message=(e:unknown)=>e instanceof Error&&e.message?e.message:'Action impossible pour le moment.';
const TRADES=TABLE.filter(t=>t.status==='VALIDE');
type Watch={id:string;scope:'REGIONS'|'FRANCE';regions:string[];trade_key:string;billing_interval:BillingInterval;status:string;
 current_period_end:string|null;cancel_at_period_end:boolean;first_delivery_on:string|null;scope_label:string;payer:boolean};
type Data={organization_id:string|null;watch:Watch|null;deliveries:{id:string;week_start:string;item_count:number}[];
 prefill:{trade_key:string|null;regions:string[]}|null;offers:{month:boolean;year:boolean};france_suggested_from:number;
 covered_regions:string[];france_available:boolean;paused_regions:string[]};
const fr=(iso:string)=>new Date(`${iso.slice(0,10)}T12:00:00Z`).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const per=(i:BillingInterval)=>i==='year'?'/ an':'/ mois';

export function WatchApp(){
 const [token,setToken]=useState<string|null|undefined>(undefined);
 const [data,setData]=useState<Data|null>(null);const [error,setError]=useState('');const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);
 useEffect(()=>{if(!auth){setToken(null);return}auth.auth.getSession().then(({data})=>setToken(data.session?.access_token??null)).catch(()=>setToken(null))},[]);
 const api=useCallback(async(path:string,method='GET',body?:unknown)=>{
  const res=await fetch(`/api/v1/${path}`,{method,headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const d=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(Error(typeof d?.error==='string'?d.error:'Action impossible pour le moment.'),{code:d?.code});return d;
 },[token]);
 const load=useCallback(async()=>{try{setData(await api('watch'));setError('')}catch(e){setError(message(e))}},[api]);
 useEffect(()=>{if(token)load()},[token,load]);
 // The region was paused between the display and the click: no error, the offer is read again and says so by the button.
 const [justPaused,setJustPaused]=useState(false);
 // Back from the Stripe page: until the webhook has activated the watch, never show the payment form again (a second
 // payment would be a second subscription). Re-read every 3 seconds, for one minute at most.
 const [paid,setPaid]=useState(false);const [reads,setReads]=useState(0);
 useEffect(()=>{setPaid(new URLSearchParams(window.location.search).get('souscription')==='ok')},[]);
 const live=!!data?.watch&&data.watch.status!=='CANCELED';
 const waiting=paid&&!!data&&!live;
 // Activated: the address loses its marker, so a later visit never says « Paiement reçu » again.
 useEffect(()=>{if(paid&&live){window.history.replaceState(null,'',window.location.pathname);setPaid(false)}},[paid,live]);
 useEffect(()=>{if(!waiting||reads>=20)return;const t=setTimeout(()=>{setReads(n=>n+1);load()},3000);return()=>clearTimeout(t)},[waiting,reads,load]);
 // A new account that comes straight here has no organization yet: the first one is created with the click on « Payer »,
 // exactly as the first project does (read again first: another tab may just have created it).
 const firstOrganization=async():Promise<string>=>{
  const known=await api('organizations') as {id:string}[];
  const id=known[0]?.id??await api('organizations','POST',{name:'Mon organisation'}) as string;
  setData(d=>d&&{...d,organization_id:id});return id;
 };
 const download=async(id:string,format:'pdf'|'csv')=>{
  try{const res=await fetch(`/api/v1/watch/deliveries/${id}?format=${format}`,{headers:{Authorization:`Bearer ${token}`}});
   if(!res.ok)throw Error('Téléchargement impossible pour le moment.');
   const url=URL.createObjectURL(await res.blob());const a=document.createElement('a');a.href=url;a.download=`veille-${id.slice(0,8)}.${format}`;a.click();URL.revokeObjectURL(url)}
  catch(e){setError(message(e))}
 };
 if(token===undefined)return <div className="pos-ded"><p className="pos-ded__muted">Chargement…</p></div>;
 if(token===null)return <div className="pos-ded"><h2>Votre veille</h2>
  <p className="pos-ded__muted">Connectez-vous à ProspectOS (ou créez votre compte, l’essai est gratuit) pour souscrire la veille.</p>
  <div className="pos-ded__actions"><a className="pos-ded__btn pos-ded__btn--primary" href="/#inscription">Se connecter ou créer mon compte</a></div>
  <p className="pos-ded__muted">Une fois connecté, revenez sur cette page.</p></div>;
 return <div className="pos-ded" data-testid="watch-app">
  <h2>Votre veille</h2>
  {error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}
  {notice&&<p className="pos-ded__note" role="status">{notice}</p>}
  {!data&&!error&&<p className="pos-ded__muted">Chargement…</p>}
  {waiting&&<p className="pos-ded__note" role="status" data-testid="watch-activating">{reads<20
   ?'Paiement reçu : votre veille s’active, cela prend quelques instants. Ne payez pas une seconde fois.'
   :'Votre paiement est enregistré par Stripe, mais l’activation prend plus de temps que prévu. Ne payez pas une seconde fois : écrivez-nous à contact@prospectos.fr, nous vérifions tout de suite.'}</p>}
  {data&&!waiting&&(data.watch&&data.watch.status!=='CANCELED'
   ?<WatchStatus data={data} busy={busy} onDownload={download}
    onManage={async()=>{setBusy(true);setError('');
     // The customer portal's address comes from the server (POST billing/portal): nothing is built here.
     try{const r=await api('billing/portal','POST',{});if(typeof r.url==='string'){window.location.assign(r.url);return}}catch(e){setError(message(e))}setBusy(false)}}
    onAnnual={async()=>{
     if(!window.confirm(`Passer votre veille à la facturation annuelle ? Votre carte est débitée aujourd’hui de ${euros(watchAmount(data.watch!.scope==='FRANCE'?{scope:'FRANCE'}:{scope:'REGIONS',regions:data.watch!.regions},'year'))}, moins le montant non utilisé du mois en cours.`))return;
     setBusy(true);setError('');setNotice('');try{await api('watch/annual','POST',{organization_id:data.organization_id});setNotice('C’est fait : votre veille passe à l’année. L’affichage se met à jour dans quelques instants.');await load()}catch(e){setError(message(e))}finally{setBusy(false)}}}/>
   :<WatchSubscribe data={data} busy={busy} justPaused={justPaused} onSubmit={async choice=>{
     setBusy(true);setError('');setJustPaused(false);
     try{const r=await api('watch/checkout','POST',{organization_id:data.organization_id??await firstOrganization(),...choice});if(typeof r.url==='string'&&r.url.startsWith('https://checkout.stripe.com/'))window.location.assign(r.url)}
     catch(e){if((e as {code?:unknown}).code===WATCH_PAUSED_CODE){setJustPaused(true);await load()}else setError(message(e))}finally{setBusy(false)}}}/>)}
 </div>;
}

function WatchStatus({data,busy,onDownload,onAnnual,onManage}:{data:Data;busy:boolean;onDownload:(id:string,f:'pdf'|'csv')=>void;onAnnual:()=>void;onManage:()=>void}){
 const w=data.watch!;
 return <>
  <p><b>{w.scope_label}</b> · {TRADES.find(t=>t.key===w.trade_key)?.label??w.trade_key} · facturation {w.billing_interval==='year'?'annuelle':'mensuelle'}</p>
  {w.status==='PAST_DUE'&&<p className="pos-ded__note pos-ded__note--error">Le dernier paiement n’a pas abouti : {w.payer?'mettez à jour votre moyen de paiement avec « Gérer mon abonnement », plus bas.':'la personne qui a souscrit doit mettre à jour son moyen de paiement.'}</p>}
  {w.cancel_at_period_end&&w.current_period_end&&<p className="pos-ded__muted">Résiliée : vos livraisons continuent jusqu’au {fr(w.current_period_end)}.</p>}
  <p className="pos-ded__muted">Chaque lundi, au plus {watchWeeklyLimit(w.scope==='FRANCE'?{scope:'FRANCE'}:{scope:'REGIONS',regions:w.regions})} entreprises, triées par priorité. Aucun volume minimum n’est promis.</p>
  {w.payer&&w.billing_interval==='month'&&data.offers.year&&w.status==='ACTIVE'&&!w.cancel_at_period_end&&<div className="pos-ded__actions">
   <button type="button" className="pos-ded__btn" disabled={busy} onClick={onAnnual}>Passer à l’année ({ANNUAL_BADGE})</button></div>}
  <h3>Vos listes</h3>
  {!data.deliveries.length&&<p className="pos-ded__muted">{w.first_delivery_on?`Votre première liste arrive le lundi ${fr(w.first_delivery_on)}.`:'Votre première liste arrive le lundi qui suit votre souscription.'}</p>}
  <ul style={{paddingLeft:18}}>{data.deliveries.map(d=><li key={d.id} style={{marginBottom:6}}>Semaine du {fr(d.week_start)} — {d.item_count} entreprise{d.item_count>1?'s':''}{' '}
   <button type="button" className="pos-ded__btn" onClick={()=>onDownload(d.id,'pdf')}>PDF</button>{' '}
   <button type="button" className="pos-ded__btn" onClick={()=>onDownload(d.id,'csv')}>CSV</button></li>)}</ul>
  <h3>Votre abonnement</h3>
  {w.payer?<><p className="pos-ded__muted">Résilier, changer de carte ou retrouver vos factures :</p>
   <div className="pos-ded__actions"><button type="button" className="pos-ded__btn" disabled={busy} onClick={onManage}>Gérer mon abonnement</button></div></>
   :<p className="pos-ded__muted">La personne qui a souscrit cette veille gère le paiement et la résiliation depuis son compte.</p>}
 </>;
}

const Paused=({names}:{names?:string})=><>{names&&<><b>{names}</b> · </>}{WATCH_PAUSED_TEXT} <a href={WATCH_REQUEST_HREF}>{WATCH_PAUSED_ASK}</a></>;
function WatchSubscribe({data,busy,justPaused,onSubmit}:{data:Data;busy:boolean;justPaused:boolean;onSubmit:(c:{scope:'REGIONS'|'FRANCE';regions:string[];trade_key:string;interval:BillingInterval})=>void}){
 const [interval,setInterval]=useState<BillingInterval>('month');
 const [franceTicked,setFrance]=useState(false);const france=franceTicked&&data.france_available;
 // Only the regions read today can be chosen (owner decision, 14 Dec. 2026): a prefilled region outside them is dropped.
 const covered=useMemo(()=>new Set(data.covered_regions??[]),[data.covered_regions]);
 // On sale, but paused today (owner decision, 24 Dec. 2026): shown with its own sentence, never as an error.
 const paused=useMemo(()=>new Set(data.paused_regions??[]),[data.paused_regions]);
 const [ticked,setRegions]=useState<string[]>((data.prefill?.regions??[]).filter(r=>covered.has(r)));
 // A ticked region that has just been paused is no longer chosen, nor counted in the total.
 const regions=useMemo(()=>ticked.filter(r=>covered.has(r)),[ticked,covered]);
 const dropped=WATCH_REGIONS.filter(r=>ticked.includes(r.code)&&paused.has(r.code)).map(r=>r.name).join(', ');
 const [trade,setTrade]=useState(data.prefill?.trade_key??'');
 const scope=useMemo(()=>france?{scope:'FRANCE' as const}:{scope:'REGIONS' as const,regions},[france,regions]);
 const total=france||regions.length?watchAmount(scope,interval):null;
 const open=interval==='year'?data.offers.year:data.offers.month;
 const suggestFrance=data.france_available&&!france&&regions.length>=data.france_suggested_from;
 const toggle=(code:string)=>setRegions(r=>r.includes(code)?r.filter(x=>x!==code):[...r,code].sort());
 return <form onSubmit={e=>{e.preventDefault();if(trade&&(france||regions.length))onSubmit({scope:scope.scope,regions:france?[]:regions,trade_key:trade,interval})}}>
  <p className="pos-ded__muted">Chaque lundi, les entreprises de votre zone qui viennent de se créer, de transférer leur siège, de reprendre un fonds ou d’ouvrir un établissement, avec la raison de les appeler et la source officielle. Sans exclusivité ; aucun volume minimum promis.</p>
  {data.prefill&&<p className="pos-ded__muted">Prérempli depuis « Votre cible » : modifiez si besoin.</p>}
  <fieldset><legend>Facturation</legend>
   <label className="pos-ded__choice"><input type="radio" name="interval" checked={interval==='month'} onChange={()=>setInterval('month')}/> Mensuelle</label>{' '}
   <label className="pos-ded__choice"><input type="radio" name="interval" checked={interval==='year'} onChange={()=>setInterval('year')}/> Annuelle <b>{ANNUAL_BADGE}</b></label>
  </fieldset>
  <fieldset><legend>Votre métier</legend>
   <select value={trade} onChange={e=>setTrade(e.target.value)} required aria-label="Votre métier">
    <option value="">Choisissez…</option>{TRADES.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select>
  </fieldset>
  <fieldset><legend>Votre zone</legend>
   {data.france_available&&<label className="pos-ded__choice"><input type="checkbox" checked={france} onChange={e=>setFrance(e.target.checked)}/> France entière — {euros(WATCH_PRICES.WATCH_FRANCE[interval])} {per(interval)}</label>}
   {!france&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(210px,1fr))',gap:4,marginTop:8}}>
    {WATCH_REGIONS.map(r=>covered.has(r.code)
     ?<label key={r.code} className="pos-ded__choice"><input type="checkbox" checked={regions.includes(r.code)} onChange={()=>toggle(r.code)}/> {r.name}</label>
     :paused.has(r.code)
     ?<label key={r.code} className="pos-ded__choice pos-ded__choice--off" style={{gridColumn:'1/-1'}} data-testid="watch-paused-region"><input type="checkbox" disabled checked={false} readOnly/> <span><Paused names={r.name}/></span></label>
     :<label key={r.code} className="pos-ded__choice pos-ded__choice--off"><input type="checkbox" disabled checked={false} readOnly/> <span>{r.name} · <a href="/demande-veille">Bientôt disponible, demandez un devis</a></span></label>)}</div>}
   {!data.france_available&&<p className="pos-ded__muted">France entière : <a href="/demande-veille">sur devis</a>.</p>}
   {!france&&<p className="pos-ded__muted">1 région : {euros(WATCH_PRICES.WATCH_REGION[interval])} {per(interval)}, puis {euros(WATCH_PRICES.WATCH_EXTRA[interval])} {per(interval)} par région supplémentaire.</p>}
   {suggestFrance&&<p className="pos-ded__note">À partir de {data.france_suggested_from} régions, la France entière ({euros(WATCH_PRICES.WATCH_FRANCE[interval])} {per(interval)}) vous coûte moins cher.</p>}
  </fieldset>
  {total!==null&&<p><b>Total : {euros(total)} {per(interval)}</b> — {VAT_PRICE_NOTE} · au plus {watchWeeklyLimit(scope)} entreprises par semaine.</p>}
  {!open&&<p className="pos-ded__note">La souscription en ligne n’est pas encore ouverte. <a href="/demande-veille">Demandez la veille</a> : nous revenons vers vous.</p>}
  {justPaused&&<p className="pos-ded__note" role="status" data-testid="watch-just-paused"><Paused names={dropped}/></p>}
  <div className="pos-ded__actions"><button type="submit" className="pos-ded__btn pos-ded__btn--primary" disabled={busy||!open||!trade||(!france&&!regions.length)}>Payer et activer ma veille</button></div>
  <p className="pos-ded__muted">Paiement sécurisé sur la page Stripe. Votre première liste arrive le lundi suivant. Sans engagement en mensuel ; résiliable depuis votre compte.</p>
 </form>;
}
