'use client';
// « Votre cible » — C1 (owner decisions of 6 Dec. 2026). The client pastes the address of its site; the screen says, in
// plain words, « Vous êtes [métier] à [ville]. On vous propose les entreprises de [cibles] autour de [zone] qui viennent de
// [événements]. », with, for each event, how many contactable companies the last 30 days brought. « C'est bon » saves the
// profile; « Modifier » opens the targets and events. Fallbacks: a free phrase (« Je vends … à … dans … »), then three
// questions with clickable examples. Never the words ICP, NAF or poids (tests/onboarding-ui.test.ts). French only for now.
// Owner decisions (7 Dec. 2026, tests/cible-screen.test.ts): the total in large type right after the sentence — « X entreprises
// à contacter autour de vous ce mois-ci », each company once (watch_preview's `total`, 077; hidden while the database does not
// give it, never a sum that could count a company twice); an event whose source is not connected yet (src/onboarding/
// event-sources.ts) is not shown at all; no « … » nor empty number anywhere; a saved profile is shown again on return; the
// screen tells its host where the person is (onPhase) so the old manual form and the morning recap follow.
import {markTargetConfirmed} from '../today/recap-offer.ts';
import {useEffect,useRef,useState} from 'react';
import {eventShown} from '../../../onboarding/event-sources.ts';
import {CORPS} from '../../../tenders/table.ts';
import {homeTradeFrom,withHomeTrade,HOME_TRADE_PARAM} from '../../../onboarding/home-trade.ts';

// Owner decision (6 Dec. 2026): « Voir mes entreprises » on the empty « Aujourd'hui » opens this screen straight on the website
// field. A one-shot request: the next WatchSetup to mount focuses the field, then forgets it.
let focusSiteNext=false;
export function requestSiteFocus(){focusSiteNext=true}

type Target={key:string;label:string;priority?:number;by_default:boolean};
type Ev={key:string;label:string;why:string};
type Zone={departments:string[];communes:string[];postal_codes?:string[];radius_km:number;centre_label:string|null;label?:string};
type Proposal={trade_key:string;label:string;status:'VALIDE'|'A_VALIDER';sentence?:string;targets:Target[];events:Ev[];zone?:Zone;
 boamp?:{preselected:string[];from:'code'|'site'|'code+site'|null}};
// BOAMP (owner decision, 12 Dec. 2026): a BTP client chooses the trades of the building whose public tenders it receives —
// pre-selected from its activity code and its site, editable; « Entreprise générale » unticked unless its code is 41.20A/B.
const BTP='btp-second-oeuvre';
type Client={siren:string;name:string;city:string|null;department:string|null}|null;
type Candidate={siren:string;name:string;city:string|null;department:string|null};
type Counts={days:number;total?:number;events:Record<string,{contactable:number;opposed_hidden:number;first?:number;second?:number;domiciliation?:number}>};
type Answer={outcome:string;reason?:string;client?:Client;trade?:{decision:string};proposals?:Proposal[];candidates?:Candidate[]};

const CSS=`
.watch{display:grid;gap:14px;margin-bottom:22px;min-width:0}
.watch .card{min-width:0}
.watch h2{margin:0 0 6px}
.watch p{margin:0}
.watch .lead{color:#56655a;font-size:14px}
.watch .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
@media (max-width:1023px){
 .watch .confirm-bar{position:fixed;left:0;right:0;bottom:calc(var(--pos-bottomnav-h,64px) + env(safe-area-inset-bottom,0px));z-index:var(--pos-z-shell,30);margin:0;
  padding:10px 16px;background:var(--pos-surface-card,#fff);border-top:1px solid var(--pos-border,#dfe5dc);box-shadow:0 -6px 18px rgba(0,0,0,.08);flex-wrap:nowrap}
 .watch .confirm-bar button{flex:1;min-height:48px}
 .watch:has(.confirm-bar){padding-bottom:84px}
}
.watch input,.watch select{font-size:16px;min-height:44px;flex:1;min-width:0}
.watch button{min-height:44px}
.watch .sentence{font-size:17px;line-height:1.45}
.watch .choice{display:grid;gap:8px;margin-top:10px}
.watch .choice button{text-align:left}
.watch ul{list-style:none;padding:0;margin:10px 0 0;display:grid;gap:8px}
.watch li{display:grid;gap:2px}
.watch .count{font-weight:600}
.watch .total{font-size:20px;line-height:1.3;margin-top:8px}
.watch .total b{font-size:34px;line-height:1;display:block}
.watch .why{color:#56655a;font-size:13px}
.watch .note{color:#56655a;font-size:12px}
.watch .tag{display:inline-block;font-size:12px;background:#fff3d6;color:#7a5600;border-radius:6px;padding:2px 6px;margin-left:6px}
.watch .err{background:#f6e3de;color:#8a3b2b;border-radius:8px;padding:10px 12px;font-size:13px}
.watch label.check{display:flex;gap:8px;align-items:center;min-height:36px}
.watch label.field{display:grid;gap:6px;font-weight:600;margin-top:6px}
.watch .chips{display:flex;gap:6px;flex-wrap:wrap}
.watch .chips button{min-height:36px;font-size:13px}
`;
const PHRASES=['Je vends des extincteurs à des restaurants dans le Rhône','Je fais du nettoyage de bureaux en Gironde','Je crée des sites internet pour des commerçants à Lyon'];
const NOT_FOUND:Record<string,string>={DIRECTORY_SITE:'Cette adresse est celle d’un annuaire ou d’un registre, pas de votre site.',SITE_UNREADABLE:'Nous n’avons pas pu lire ce site.',NO_MATCH:'Nous n’avons pas retrouvé votre entreprise à partir de ce site.'};

export type CiblePhase='idle'|'active'|'saved';
type SavedProfile={source:'SITE'|'NAME'|'PHRASE'|'QUESTIONS';client_siren:string|null;trade_key:string;targets:{key:string}[];zone:Zone;events:string[];boamp_corps?:string[]|null};
// Owner decisions (7 Dec. 2026): « C'est bon » stays visible without scrolling on a phone — a bar fixed above the bottom
// navigation while the target is not confirmed; after the click the screen says « Votre cible est enregistrée » and goes to
// Aujourd'hui (onConfirmed). Product measurement, anonymous (kind + account): « cible_proposee » once when the confirmation
// screen shows figures (here), « cible_confirmee » when the profile is saved (the server, src/onboarding/api.ts).
export function WatchSetup({projectId,token,website,onPhase,onConfirmed}:{projectId:string;token:string;website?:string|null;onPhase?:(p:CiblePhase)=>void;onConfirmed?:()=>void}){
 const proposed=useRef(false);
 const call=async(path:string,init:RequestInit={})=>{
  const r=await fetch(`/api/v1/${path}`,{...init,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error((d as {error?:string}).error??'Une erreur est survenue. Réessayez.'),{code:(d as {code?:string}).code});return d;
 };
 // Best effort, never blocks the screen; the server keeps only the kind and the account.
 const measure=(kind:'cible_proposee')=>{try{void fetch('/api/v1/product-events',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({kind,project_id:projectId})}).catch(()=>{})}catch{}};
 const [site,setSite]=useState(website??'');const [phrase,setPhrase]=useState('');
 const siteField=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!focusSiteNext)return;focusSiteNext=false;const el=siteField.current;if(el){el.scrollIntoView({block:'center'});el.focus()}},[]);
 const [answer,setAnswer]=useState<Answer|null>(null);const [pick,setPick]=useState<Proposal|null>(null);
 const [targets,setTargets]=useState<string[]>([]);const [events,setEvents]=useState<string[]>([]);
 const [counts,setCounts]=useState<Counts|null>(null);const [editing,setEditing]=useState(false);
 const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);const [saved,setSaved]=useState(false);
 const [fallback,setFallback]=useState<0|1|2>(0);const [trades,setTrades]=useState<Proposal[]>([]);const [dep,setDep]=useState('');
 const [source,setSource]=useState<'SITE'|'NAME'|'PHRASE'|'QUESTIONS'>('SITE');
 const [corps,setCorps]=useState<string[]>([]);const [corpsFrom,setCorpsFrom]=useState<string|null>(null);
 const [previewFailed,setPreviewFailed]=useState(false);const [restored,setRestored]=useState(false);const [savedSiren,setSavedSiren]=useState<string|null>(null);
 // Owner decision (23 Dec. 2026): the trade chosen on the home page (?metier=…, src/onboarding/home-trade.ts) is already filled
 // in here and stays editable. Only a trade of the server's own list counts; a saved target always wins; the address is
 // cleaned as soon as the trade is saved or left for the site.
 const [homeTrade,setHomeTrade]=useState<'none'|'reading'|'shown'>(()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).has(HOME_TRADE_PARAM)?'reading':'none');
 const inAddress=(key:string|null)=>{try{window.history.replaceState(window.history.state,'',withHomeTrade(window.location.href,key))}catch{/* history unavailable */}};
 // A saved profile is shown again (its trade, targets, zone and events), never the empty site field.
 useEffect(()=>{let live=true;
  (async()=>{const {profile}=await call(`projects/${projectId}/watch-profile`) as {profile:SavedProfile|null};if(!live)return;
   if(!profile){if(homeTrade!=='reading')return;
    const {trades:list}=await call('onboarding/trades') as {trades:Proposal[]};if(!live)return;
    const key=homeTradeFrom(window.location.search,list.map(x=>x.trade_key));const chosen=list.find(x=>x.trade_key===key);
    if(!chosen){inAddress(null);setHomeTrade('none');return}
    setTrades(list);choose(chosen);setSource('QUESTIONS');setHomeTrade('shown');return}
   if(homeTrade!=='none'){inAddress(null);setHomeTrade('none')}
   const {trades:all}=await call('onboarding/trades') as {trades:Proposal[]};const t=all.find(x=>x.trade_key===profile.trade_key);if(!t||!live)return;
   setPick({...t,sentence:undefined,zone:profile.zone});setTargets(profile.targets.map(x=>x.key));setEvents(profile.events);setSource(profile.source);setSavedSiren(profile.client_siren);setCorps(profile.boamp_corps??[]);setCorpsFrom(profile.boamp_corps?.length?'saved':null);setSaved(true);setRestored(true)})().catch(()=>{if(live)setHomeTrade('none')});
  return ()=>{live=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[projectId]);
 useEffect(()=>{onPhase?.(saved?'saved':pick||answer||fallback?'active':'idle')},[saved,pick,answer,fallback,onPhase]);
 const run=async(f:()=>Promise<void>)=>{setBusy(true);setError(null);try{await f()}catch(e){setError((e as Error).message);
  // Too many sites read this hour: the field « ce que vous vendez » the message speaks of opens at once.
  if((e as {code?:string}).code==='SITE_LIMIT')setFallback(1)}finally{setBusy(false)}};
 const choose=(p:Proposal)=>{setPick(p);setTargets(p.targets.filter(t=>t.by_default).map(t=>t.key));setEvents(p.events.map(e=>e.key));
  setCorps(p.boamp?.preselected??[]);setCorpsFrom(p.boamp?.from??null);setSaved(false)};
 const receive=(a:Answer,src:typeof source)=>{setAnswer(a);setSource(src);setCounts(null);const ps=a.proposals??[];if(ps.length===1)choose(ps[0]!);else setPick(null)};
 const zone=():Zone=>{const z=pick?.zone;return z&&(z.departments.length||z.communes.length||z.postal_codes?.length)?z:{departments:dep?[dep]:[],communes:[],postal_codes:[],radius_km:0,centre_label:null}};
 const hasZone=(z:Zone)=>z.departments.length+z.communes.length+(z.postal_codes?.length??0)>0;
 useEffect(()=>{
  if(!pick||!targets.length||!events.length)return;const z=zone();if(!hasZone(z))return;
  let live=true;setPreviewFailed(false);
  call(`projects/${projectId}/watch-preview`,{method:'POST',body:JSON.stringify({trade_key:pick.trade_key,targets,departments:z.departments,communes:z.communes,postal_codes:z.postal_codes??[],events})})
   .then(d=>{if(!live)return;setCounts(d as Counts);if(!proposed.current&&!restored){proposed.current=true;measure('cible_proposee')}}).catch(()=>{if(live){setCounts(null);setPreviewFailed(true)}});
  return ()=>{live=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[pick,targets.join(),events.join(),dep]);
 const save=()=>run(async()=>{const z=zone();
  await call(`projects/${projectId}/watch-profile`,{method:'PUT',body:JSON.stringify({source,client_siren:answer?.client?.siren??savedSiren,trade_key:pick!.trade_key,targets,
   departments:z.departments,communes:z.communes,postal_codes:z.postal_codes??[],events,radius_km:z.radius_km,centre_label:z.centre_label,...(pick!.trade_key===BTP?{boamp_corps:corps}:{})})});if(homeTrade!=='none'){inAddress(null);setHomeTrade('none')}markTargetConfirmed(projectId);setSaved(true);setEditing(false);onConfirmed?.()});
 const toggle=(list:string[],set:(v:string[])=>void,k:string)=>set(list.includes(k)?list.filter(x=>x!==k):[...list,k]);
 const ordered=pick?pick.events.filter(e=>events.includes(e.key)&&eventShown(e.key)):[];
 const total=typeof counts?.total==='number'?counts.total:null;

 return <section className="watch" aria-label="Votre cible"><style>{CSS}</style>
  {homeTrade==='reading'&&!pick&&<div className="card"><h2>Votre cible</h2><p className="lead">Nous préparons votre cible.</p></div>}
  {homeTrade!=='reading'&&!pick&&!answer?.candidates&&fallback===0&&<div className="card"><h2>Votre cible</h2>
   <p className="lead">Collez l’adresse de votre site : nous retrouvons votre entreprise et vous proposons les entreprises qui ont besoin de vous en ce moment.</p>
   <div className="row"><input ref={siteField} type="url" inputMode="url" placeholder="https://www.votre-site.fr" value={site} onChange={e=>setSite(e.target.value)} aria-label="Adresse de votre site"/>
    <button className="primary" disabled={busy||site.trim().length<4} onClick={()=>run(async()=>{const a=await call('onboarding/site',{method:'POST',body:JSON.stringify({website:site.trim()})}) as Answer;
     if(a.outcome==='NOT_FOUND'){setError(NOT_FOUND[a.reason??'']??NOT_FOUND.NO_MATCH);setFallback(1);return}receive(a,'SITE')})}>{busy?'Lecture en cours':'Continuer'}</button></div>
   <button className="link" onClick={()=>setFallback(1)}>Je n’ai pas de site</button></div>}
  {error&&<div className="err" role="alert">{error}</div>}
  {answer?.candidates&&!pick&&<div className="card"><h2>Laquelle est votre entreprise ?</h2>
   <p className="lead">Votre site n’affiche pas de numéro d’entreprise. Voici ce que nous avons trouvé au registre : choisissez la vôtre.</p>
   <div className="choice">{answer.candidates.map(c=><button key={c.siren} disabled={busy} onClick={()=>run(async()=>receive(await call('onboarding/candidate',{method:'POST',body:JSON.stringify({siren:c.siren,website:site.trim()})}) as Answer,'NAME'))}>
    <b>{c.name}</b>{c.city?` — ${c.city}`:''}</button>)}
    <button className="link" onClick={()=>{setAnswer(null);setFallback(1)}}>Aucune de ces entreprises</button></div></div>}
  {answer?.proposals&&answer.proposals.length>1&&!pick&&<div className="card"><h2>Quel est votre métier ?</h2>
   <p className="lead">Plusieurs métiers correspondent. Choisissez le vôtre.</p>
   <div className="choice">{answer.proposals.map(p=><button key={p.trade_key} onClick={()=>choose(p)}>{p.label}</button>)}</div></div>}
  {answer&&answer.outcome==='IDENTIFIED'&&!answer.proposals?.length&&<div className="card"><h2>Votre métier</h2>
   <p className="lead">Nous avons trouvé {answer.client?.name}, mais pas encore votre métier. Dites-le en une phrase.</p>
   <button onClick={()=>setFallback(1)}>Décrire mon activité</button></div>}
  {fallback===1&&!pick&&<div className="card"><h2>En une phrase</h2>
   <p className="lead">Dites ce que vous vendez, à qui et où.</p>
   <div className="row"><input placeholder="Ex. : je vends des extincteurs aux restaurants du Rhône" value={phrase} onChange={e=>setPhrase(e.target.value)} aria-label="Votre activité en une phrase"/>
    <button className="primary" disabled={busy||phrase.trim().length<3} onClick={()=>run(async()=>{const a=await call('onboarding/phrase',{method:'POST',body:JSON.stringify({text:phrase.trim()})}) as Answer;
     if(a.outcome!=='UNDERSTOOD'){setError('Nous n’avons pas reconnu votre métier dans cette phrase.');return}receive(a,'PHRASE')})}>Continuer</button></div>
   <div className="chips">{PHRASES.map(x=><button key={x} onClick={()=>setPhrase(x)}>{x}</button>)}</div>
   <button className="link" onClick={()=>run(async()=>{setTrades(((await call('onboarding/trades')) as {trades:Proposal[]}).trades);setFallback(2)})}>Répondre à trois questions</button></div>}
  {fallback===2&&!pick&&<div className="card"><h2>Trois questions</h2>
   <p className="lead">1. Votre métier :</p><div className="chips">{trades.map(t=><button key={t.trade_key} onClick={()=>{choose(t);setSource('QUESTIONS');setEditing(true)}}>{t.label}</button>)}</div>
   <p className="note">Ensuite : 2. à qui vous vendez (cochez), 3. votre département.</p></div>}
  {pick&&<div className="card">
   {homeTrade==='shown'&&<div data-testid="cible-home-trade"><h2>Votre cible</h2>
    <label className="field">Votre métier<select value={pick.trade_key} onChange={e=>{const t=trades.find(x=>x.trade_key===e.target.value);if(t){choose(t);setCounts(null);inAddress(t.trade_key)}}}>
     {[...trades].sort((a,b)=>a.label.localeCompare(b.label,'fr')).map(t=><option key={t.trade_key} value={t.trade_key}>{t.label}</option>)}</select></label>
    <button type="button" className="link" onClick={()=>{inAddress(null);setHomeTrade('none');setPick(null);setCounts(null);setSource('SITE')}}>Partir plutôt de mon site</button></div>}
   {pick.sentence&&!editing&&<p className="sentence">{answer?.client&&<>Nous avons retrouvé <b>{answer.client.name}</b>. </>}{pick.sentence}</p>}
   {restored&&!editing&&<p className="sentence">Votre cible enregistrée : <b>{pick.label}</b>{pick.zone?.centre_label?<>, autour de {pick.zone.centre_label}{pick.zone.radius_km?` (${pick.zone.radius_km} km)`:''}</>:null}.</p>}
   {total!==null&&<p className="total" data-testid="cible-total"><b>{total}</b> {total>1?'entreprises':'entreprise'} à contacter autour de vous ce mois-ci</p>}
   {pick.status==='A_VALIDER'&&<p className="note">Ce métier est nouveau dans nos propositions : dites-nous si elles vous conviennent.</p>}
   {(!pick.zone||!hasZone(pick.zone))&&<div className="row"><label>Votre département<input inputMode="numeric" maxLength={3} value={dep} onChange={e=>setDep(e.target.value.toUpperCase())} placeholder="69"/></label></div>}
   {homeTrade==='shown'&&!hasZone(zone())?<p className="note">Indiquez votre département pour voir vos entreprises.</p>
    :<>{!counts&&<p className="note">{previewFailed?'Les chiffres de votre zone ne sont pas disponibles pour le moment.':'Nous comptons les entreprises de votre zone.'}</p>}</>}
   {counts&&<ul>{ordered.map(e=>{const c=counts.events[e.key];const n=c?.contactable??0;return <li key={e.key}><span><span className="count">{n}</span> {n>1?'entreprises':'entreprise'} sur 30 jours · {e.label}</span>
    {c&&c.second!=null&&c.second>0&&<span className="note">dont {c.first} parmi les entreprises que vous visez en premier, puis {c.second} parmi les suivantes</span>}
    {c&&!!c.domiciliation&&<span className="note">{c.domiciliation} {c.domiciliation>1?'s’installent':'s’installe'} probablement dans une domiciliation : {c.domiciliation>1?'elles passent':'elle passe'} après les autres.</span>}
    <span className="why">{e.why}</span>{c&&c.opposed_hidden>0&&<span className="note">{c.opposed_hidden>1?`${c.opposed_hidden} autres écartées : elles refusent la prospection.`:'1 autre écartée : elle refuse la prospection.'}</span>}</li>})}</ul>}
   <p className="note">Nous ne vous proposons que des sociétés actives qui acceptent d’être contactées, jamais une entreprise individuelle.</p>
   {editing&&<><h3>Les entreprises proposées</h3>{[...pick.targets].sort((a,b)=>(a.priority??1)-(b.priority??1)).map(t=><label className="check" key={t.key}><input type="checkbox" checked={targets.includes(t.key)} onChange={()=>toggle(targets,setTargets,t.key)}/>{t.label}{t.priority===2&&t.by_default&&<span className="tag">ensuite</span>}{!t.by_default&&<span className="tag">en option</span>}</label>)}
    <h3>Ce qui vient de leur arriver</h3>{pick.events.filter(e=>eventShown(e.key)).map(e=><label className="check" key={e.key}><input type="checkbox" checked={events.includes(e.key)} onChange={()=>toggle(events,setEvents,e.key)}/>{e.label}</label>)}</>}
   {pick.trade_key===BTP&&<div className="corps" data-testid="boamp-corps"><h3>Marchés publics : vos corps d’état</h3>
    <p className="note">{corps.length?(corpsFrom==='saved'?'Vous recevez les appels d’offres publics de ces corps d’état.':'Cochés d’après votre activité'+(corpsFrom==='site'||corpsFrom==='code+site'?' et votre site':'')+' : modifiez si besoin.')
     :'Cochez vos corps d’état pour recevoir les appels d’offres publics de votre zone.'}</p>
    {CORPS.map(c=><label className="check" key={c.key}><input type="checkbox" checked={corps.includes(c.key)} onChange={()=>{toggle(corps,setCorps,c.key);setSaved(false)}}/>{c.label}</label>)}</div>}
   <div className={saved?'row':'row confirm-bar'} data-testid="cible-confirm"><button className="primary" disabled={busy||!targets.length||!events.length||!hasZone(zone())} onClick={save}>{saved?'Enregistré':'C’est bon'}</button>
    <button onClick={()=>setEditing(!editing)}>{editing?'Fermer':'Modifier'}</button></div>
  </div>}
 </section>;
}
