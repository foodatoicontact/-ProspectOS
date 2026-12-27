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
// Owner decisions (23 Dec. 2026, tests/free-trade-screen.test.ts):
//  - the trade: « recognised » (the site and the register agree) is shown to be confirmed, with the exact words of the site;
//    « close » is asked — three proposals at most and « Aucun des trois »; « unknown » is asked — « Que vendez-vous ? », in the
//    person's own words, its customers in a second field, the whole list one click away. A trade that is not in the list still
//    gives companies: its customers, its events, its zone, without a reason to call (OTHER_TRADE);
//  - one sentence, ONE total, one main action: the split by event is folded under « Voir le détail ».
import {markTargetConfirmed} from '../today/recap-offer.ts';
import {useEffect,useRef,useState} from 'react';
import {eventShown} from '../../../onboarding/event-sources.ts';
import {CORPS} from '../../../tenders/table.ts';
import {homeTradeFrom,withHomeTrade,HOME_TRADE_PARAM} from '../../../onboarding/home-trade.ts';
import {carryZone,completeDepartment,hasZone,isDepartment,stepOf,widened,zoneWords} from '../../../onboarding/cible-step.ts';

// Owner decision (6 Dec. 2026): « Voir mes entreprises » on the empty « Aujourd'hui » opens this screen straight on the website
// field. A one-shot request: the next WatchSetup to mount focuses the field, then forgets it.
let focusSiteNext=false;
export function requestSiteFocus(){focusSiteNext=true}
// Owner request (27 Dec. 2026): « Agrandir ma zone » (the empty « Aujourd'hui ») opens the saved target on « Ajouter un département ».
let widenNext=false;
export function requestWiden(){widenNext=true}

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
type Reading={kind:'RECOGNISED'|'CLOSE'|'UNKNOWN';passage:string|null;customers:string|null};
type Answer={outcome:string;reason?:string;client?:Client;trade?:{decision:string};reading?:Reading;zone?:Zone;proposals?:Proposal[];other?:Proposal;candidates?:Candidate[];none?:Answer};
const OTHER='autre',EVERY='toutes';
const NONE_OF=['','Non, autre chose','Aucun des deux','Aucun des trois'];

const CSS=`
.watch{display:grid;gap:14px;margin-bottom:22px;min-width:0}
.watch .card{min-width:0;scroll-margin-top:72px}
.watch .card:focus{outline:none}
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
.watch .chips button{min-height:44px;font-size:14px}
.watch label.ask{display:grid;gap:6px;font-weight:600;margin-top:12px}
.watch label.ask small{font-weight:400;color:#56655a}
.watch .quote{color:#56655a;font-size:14px;border-left:3px solid var(--pos-border,#dfe5dc);padding-left:10px;margin-top:10px;overflow-wrap:anywhere}
.watch details{margin-top:6px}
.watch .nb{white-space:nowrap}
.watch p.note{background:none;border:0;padding:0;margin-top:6px}
.watch button.link{background:none;border:0;padding:0;margin-top:6px;color:inherit;font-weight:400;font-size:14px;text-decoration:underline;box-shadow:none}
.watch label.check{justify-content:flex-start;font-weight:400;min-height:44px;margin:0}
.watch label.check input{flex:none;width:22px;height:22px;min-height:0;margin:0}
.watch button.link.inline{display:block;margin:0;min-height:44px}
.watch .links{display:grid;justify-items:start}
.watch .links .link,.watch .card>.link{min-height:44px}
.watch .where{font-size:14px;line-height:1.45;margin-top:6px}
.watch .where .link{display:block;margin:0;min-height:44px}
.watch h3{margin:14px 0 0;font-size:16px}
.watch summary{min-height:44px;display:flex;align-items:center;cursor:pointer;text-decoration:underline;font-size:14px}
`;
const NOT_FOUND:Record<string,string>={DIRECTORY_SITE:'Cette adresse est celle d’un annuaire ou d’un registre, pas de votre site.',SITE_UNREADABLE:'Nous n’avons pas pu lire votre site.',NO_MATCH:'Nous n’avons pas retrouvé votre entreprise à partir de ce site.'};

export type CiblePhase='idle'|'active'|'saved';
type SavedProfile={source:'SITE'|'NAME'|'PHRASE'|'QUESTIONS';client_siren:string|null;trade_key:string;targets:{key:string}[];zone:Zone;events:string[];boamp_corps?:string[]|null};
// Owner decisions (7 Dec. 2026): « C'est bon » stays visible without scrolling on a phone — a bar fixed above the bottom
// navigation while the target is not confirmed; after the click the screen says « Votre cible est enregistrée » and goes to
// Aujourd'hui (onConfirmed). Product measurement, anonymous (kind + account): « cible_proposee » once when the confirmation
// screen shows figures (here), « cible_confirmee » when the profile is saved (the server, src/onboarding/api.ts).
export function WatchSetup({projectId,token,website,onPhase,onConfirmed}:{projectId:string;token:string;website?:string|null;onPhase?:(p:CiblePhase)=>void;onConfirmed?:()=>void}){
 const proposed=useRef(false);
 const call=async(path:string,init:RequestInit={})=>{
  let r:Response;try{r=await fetch(`/api/v1/${path}`,{...init,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}})}
  catch{throw Error('Connexion impossible pour le moment. Vérifiez votre réseau et réessayez.')}
  // An answer that is not ours (a hotel's sign-in page, for instance) is an error, never an empty success.
  const d=await r.json().catch(()=>null) as {error?:string;code?:string}|null;if(!r.ok||d===null)throw Object.assign(Error(d?.error??'Une erreur est survenue. Réessayez.'),{code:d?.code});return d;
 };
 // Best effort, never blocks the screen; the server keeps only the kind and the account.
 const measure=(kind:'cible_proposee')=>{try{void fetch('/api/v1/product-events',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({kind,project_id:projectId})}).catch(()=>{})}catch{}};
 const [site,setSite]=useState(website??'');const [sell,setSell]=useState('');const [clients,setClients]=useState('');
 const siteField=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!focusSiteNext)return;focusSiteNext=false;const el=siteField.current;if(el){el.scrollIntoView({block:'center'});el.focus()}},[]);
 const [answer,setAnswer]=useState<Answer|null>(null);const [pick,setPick]=useState<Proposal|null>(null);
 const [targets,setTargets]=useState<string[]>([]);const [events,setEvents]=useState<string[]>([]);
 const [counts,setCounts]=useState<Counts|null>(null);const [editing,setEditing]=useState(false);
 const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);const [saved,setSaved]=useState(false);
 // 0: the site · 1: « Que vendez-vous ? » · 2: the whole list.
 const [fallback,setFallback]=useState<0|1|2>(0);const [other,setOther]=useState<Proposal|null>(null);
 // The company found from the site, and its zone: kept when the trade is then typed or chosen in the list.
 const [found,setFound]=useState<{client:NonNullable<Client>;zone:Zone|null}|null>(null);const [trades,setTrades]=useState<Proposal[]>([]);const [dep,setDep]=useState('');
 const [source,setSource]=useState<'SITE'|'NAME'|'PHRASE'|'QUESTIONS'>('SITE');
 // kept: the zone of the target just left (its trade is being changed). zoneEdit: the person types another department.
 // touched: the targets, the events or the zone are no longer those of the proposal, its sentence would be wrong. refused: a
 // trade was said not to be the right one, « Mon métier n'est pas dans la liste » is then one click away.
 const [kept,setKept]=useState<Zone|null>(null);const [zoneEdit,setZoneEdit]=useState(false);const [zoneAdd,setZoneAdd]=useState(false);const [touched,setTouched]=useState(false);const [refused,setRefused]=useState(false);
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
   const {trades:all,other:free}=await call('onboarding/trades') as {trades:Proposal[];other?:Proposal};const t=[...all,...(free?[free]:[])].find(x=>x.trade_key===profile.trade_key);if(!t||!live||turn.current)return;// the person has already started something else
   setPick({...t,sentence:undefined,zone:profile.zone});setTargets(profile.targets.map(x=>x.key));setEvents(profile.events.filter(eventShown));setSource(profile.source);setSavedSiren(profile.client_siren);setCorps(profile.boamp_corps??[]);setCorpsFrom(profile.boamp_corps?.length?'saved':null);setSaved(true);setRestored(true);if(widenNext){widenNext=false;setDep('');setZoneAdd(true)}})().catch(()=>{if(live)setHomeTrade('none')});
  return ()=>{live=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[projectId]);
 useEffect(()=>{onPhase?.(saved?'saved':pick||answer||fallback?'active':'idle')},[saved,pick,answer,fallback,onPhase]);
 // One request at a time: an answer that comes after the person left the question is dropped (live() is false).
 const turn=useRef(0);
 const run=async(f:(live:()=>boolean)=>Promise<void>)=>{const mine=++turn.current,live=()=>turn.current===mine;setBusy(true);setError(null);try{await f(live)}catch(e){if(!live())return;setError((e as Error).message);
  // Too many sites read this hour: the field « ce que vous vendez » the message speaks of opens at once.
  if((e as {code?:string}).code==='SITE_LIMIT')setFallback(1)}finally{if(live())setBusy(false)}};
 const leave=()=>{turn.current++;setBusy(false);setError(null)};
 // The screen is left (another tab, another project): what was asked is dropped.
 useEffect(()=>()=>{turn.current++},[]);
 const choose=(q:Proposal)=>{const p=carryZone(q,kept,found?.zone);setPick(p);setTargets(p.targets.filter(t=>t.by_default).map(t=>t.key));setEvents(p.events.map(e=>e.key));
  setCorps(p.boamp?.preselected??[]);setCorpsFrom(p.boamp?.from??null);setSaved(false);setCounts(null);setTouched(false);setZoneEdit(false);setZoneAdd(false)};
 const change=()=>{leave();setTouched(true);setSaved(false)};
 // From the site: « recognised » is shown to be confirmed, « close » is asked even when there is one proposal only. Typed by
 // the person: one match goes straight to the confirmation, several are asked.
 const receive=(a:Answer,src:typeof source)=>{setAnswer(a);setSource(src);setCounts(null);if(a.client)setFound({client:a.client,zone:a.zone??null});
  const next=stepOf(a,src);if(next.pick)choose(next.pick);else setPick(null);setFallback(next.step)};
 const ask=()=>{leave();setRefused(true);setAnswer(null);setPick(null);setCounts(null);setEditing(false);setError(null);setFallback(1)};
 // Back to the first question: nothing of the company found is kept.
 const restart=()=>{leave();setSavedSiren(null);setAnswer(null);setPick(null);setFound(null);setKept(null);setCounts(null);setEditing(false);setFallback(0)};
 const forgetCompany=()=>{leave();setFound(null);setKept(null);setSavedSiren(null)};
 const openList=()=>run(async live=>{const l=await call('onboarding/trades') as {trades:Proposal[];other?:Proposal};if(!live())return;
  setTrades([...l.trades].sort((x,y)=>x.label.localeCompare(y.label,'fr')));setOther(l.other??null);setFallback(2)});
 const chooseOther=(p:Proposal)=>{choose(p);setEditing(true)};
 const openOther=()=>run(async live=>{const l=await call('onboarding/trades') as {other?:Proposal};if(!live()||!l.other)return;setAnswer(null);setSource('QUESTIONS');chooseOther(l.other)});
 const typedZone=zoneEdit||!hasZone(pick?.zone);
 // zoneAdd: the zone is kept and one more department is added to it.
 const zone=():Zone=>typedZone?{departments:isDepartment(dep)?[dep]:[],communes:[],postal_codes:[],radius_km:0,centre_label:null}:zoneAdd?widened(pick!.zone!,dep):pick!.zone!;
 useEffect(()=>{
  const z=zone();if(!pick||!targets.length||!events.length||!hasZone(z)){setCounts(null);return}
  let live=true;setPreviewFailed(false);
  call(`projects/${projectId}/watch-preview`,{method:'POST',body:JSON.stringify({trade_key:pick.trade_key,targets,departments:z.departments,communes:z.communes,postal_codes:z.postal_codes??[],events})})
   .then(d=>{if(!live)return;setCounts(d as Counts);if(!proposed.current&&!restored){proposed.current=true;measure('cible_proposee')}}).catch(()=>{if(live){setCounts(null);setPreviewFailed(true)}});
  return ()=>{live=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[pick,targets.join(),events.join(),dep,zoneEdit]);
 const save=()=>run(async live=>{const z=zone();
  await call(`projects/${projectId}/watch-profile`,{method:'PUT',body:JSON.stringify({source,client_siren:found?.client.siren??savedSiren,trade_key:pick!.trade_key,targets,
   departments:z.departments,communes:z.communes,postal_codes:z.postal_codes??[],events,radius_km:z.radius_km,centre_label:z.centre_label,...(pick!.trade_key===BTP?{boamp_corps:corps}:{})})});if(homeTrade!=='none'){inAddress(null);setHomeTrade('none')}if(live()&&zoneAdd&&!typedZone){setPick(p=>p&&{...p,zone:z,sentence:undefined});setZoneAdd(false);setDep('')}markTargetConfirmed(projectId);if(!live())return;setSaved(true);setEditing(false);onConfirmed?.()});
 const toggle=(list:string[],set:(v:string[])=>void,k:string)=>set(list.includes(k)?list.filter(x=>x!==k):[...list,k]);
 // « Toutes les sociétés » and one kind of company cannot both be ticked for a trade outside the list.
 const toggleTarget=(k:string)=>{change();if(pick?.trade_key!==OTHER)return toggle(targets,setTargets,k);if(k===EVERY)return setTargets([EVERY]);toggle(targets.filter(x=>x!==EVERY),setTargets,k)};
 const ordered=pick?pick.events.filter(e=>events.includes(e.key)&&eventShown(e.key)):[];
 const total=typeof counts?.total==='number'?counts.total:null;
 // A new question takes the focus, so that a keyboard or a screen reader follows it; never on arrival, nor over a saved target.
 const box=useRef<HTMLElement>(null);const shown=useRef<string|null>(null);
 const step=pick?'pick':answer?.candidates?'candidates':answer?.proposals?.length&&fallback===0?'close':String(fallback);
 useEffect(()=>{const before=shown.current;shown.current=step;if(before===null||before===step||restored||homeTrade!=='none')return;
  const el=box.current?.querySelector<HTMLElement>('.card');if(el){el.tabIndex=-1;el.focus({preventScroll:true});el.scrollIntoView({block:'start'})}},[step,restored,homeTrade]);
 const said=pick?.sentence&&!editing&&!touched&&!typedZone;

 return <section className="watch" aria-label="Votre cible" ref={box}><style>{CSS}</style>
  {homeTrade==='reading'&&!pick&&<div className="card"><h2>Votre cible</h2><p className="lead">Nous préparons votre cible.</p></div>}
  {homeTrade!=='reading'&&!pick&&!answer&&fallback===0&&<div className="card"><h2>Votre cible</h2>
   <p className="lead">Collez l’adresse de votre site : nous retrouvons votre entreprise et vous proposons les entreprises qui ont besoin de vous en ce moment.</p>
   <form className="row" noValidate onSubmit={e=>{e.preventDefault();if(busy||site.trim().length<4)return;run(async live=>{const a=await call('onboarding/site',{method:'POST',body:JSON.stringify({website:site.trim()})}) as Answer;if(!live())return;
     if(a.outcome==='NOT_FOUND'&&!a.proposals?.length){setError(NOT_FOUND[a.reason??'']??NOT_FOUND.NO_MATCH);setFallback(1);return}receive(a,'SITE')})}}><input ref={siteField} type="url" inputMode="url" placeholder="https://www.votre-site.fr" value={site} onChange={e=>setSite(e.target.value)} aria-label="Adresse de votre site"/>
    <button className="primary" type="submit" disabled={busy||site.trim().length<4}>{busy?'Lecture en cours':'Continuer'}</button></form>
   <button type="button" className="link" onClick={()=>{leave();setFallback(1)}}>Je n’ai pas de site</button></div>}
  {error&&<div className="err" role="alert">{error}</div>}
  {answer?.candidates&&!pick&&<div className="card"><h2>Laquelle est votre entreprise ?</h2>
   <p className="lead">{answer.reason==='SEVERAL_NUMBERS'?'Votre site affiche plusieurs numéros d’entreprise. Choisissez la vôtre.':'Votre site n’affiche pas de numéro d’entreprise. Voici ce que nous avons trouvé au registre : choisissez la vôtre.'}</p>
   <div className="choice">{answer.candidates.map(c=><button key={c.siren} disabled={busy} onClick={()=>run(async live=>{const a=await call('onboarding/candidate',{method:'POST',body:JSON.stringify({siren:c.siren,website:site.trim()})}) as Answer;if(live())receive(a,'NAME')})}>
    <span><b>{c.name}</b>{c.city?`, ${c.city}`:''}</span></button>)}
    <button className="link" onClick={()=>{leave();if(answer.none?.proposals?.length)receive(answer.none,'SITE');else{setAnswer(null);setFallback(1)}}}>Aucune de ces entreprises</button></div></div>}
  {!!answer?.proposals?.length&&!pick&&fallback===0&&<div className="card" data-testid="cible-close"><h2>Que vendez-vous ?</h2>
   <p className="lead">{answer.client&&<>Nous avons retrouvé <b>{answer.client.name}</b>. </>}{answer.proposals.length>1?'Choisissez votre métier.':'Est-ce votre métier ?'}</p>
   {source!=='PHRASE'&&answer.reading?.passage&&<p className="quote">Lu sur votre site : « {answer.reading.passage} »</p>}
   <div className="choice">{answer.proposals.map(p=><button key={p.trade_key} onClick={()=>choose(source==='PHRASE'?{...p,sentence:undefined}:p)}>{p.label}</button>)}
    <button onClick={ask}>{NONE_OF[answer.proposals.length]??'Aucun de ces métiers'}</button></div>
   {answer.client&&<button type="button" className="link" onClick={()=>{forgetCompany();ask()}}>Ce n’est pas mon entreprise</button>}</div>}
  {fallback===1&&!pick&&<form className="card" data-testid="cible-sell" onSubmit={e=>{e.preventDefault();if(busy||sell.trim().length<2)return;run(async live=>{const a=await call('onboarding/phrase',{method:'POST',body:JSON.stringify({text:sell.trim(),...(clients.trim()?{clients:clients.trim()}:{})})}) as Answer;if(!live())return;
     if(a.outcome!=='UNDERSTOOD'&&a.other){setAnswer(a);setSource('PHRASE');chooseOther(a.other);return}
     receive(a,'PHRASE')})}}><h2>Que vendez-vous ?</h2>
   {found&&<p className="lead">Nous avons retrouvé <b>{found.client.name}</b>. Dites-nous ce que vous vendez, avec vos mots. <button type="button" className="link inline" onClick={forgetCompany}>Ce n’est pas mon entreprise</button></p>}
   <label className="ask">Ce que vous vendez<input placeholder="Ex. : extincteurs" maxLength={200} value={sell} onChange={e=>setSell(e.target.value)}/></label>
   <label className="ask"><span>Vos clients <small>(facultatif)</small></span><input placeholder="Ex. : restaurants, hôtels" maxLength={200} value={clients} onChange={e=>setClients(e.target.value)}/></label>
   <div className="row"><button className="primary" type="submit" disabled={busy||sell.trim().length<2}>Continuer</button></div>
   <div className="links"><button type="button" className="link" disabled={busy} onClick={openList}>Choisir dans la liste des métiers</button>
    {refused&&<button type="button" className="link" disabled={busy} onClick={openOther}>Mon métier n’est pas dans la liste</button>}
    <button type="button" className="link" onClick={restart}>Partir de mon site</button></div></form>}
  {fallback===2&&!pick&&<div className="card" data-testid="cible-list"><h2>Votre métier</h2>
   <div className="choice">{trades.map(t=><button key={t.trade_key} onClick={()=>{choose(t);setSource('QUESTIONS')}}>{t.label}</button>)}
    {other&&<button onClick={()=>{setSource('QUESTIONS');chooseOther(other)}}>Mon métier n’est pas dans la liste</button>}</div>
   <button type="button" className="link" onClick={()=>setFallback(1)}>Revenir en arrière</button></div>}
  {pick&&<div className="card">
   {homeTrade==='shown'&&<div data-testid="cible-home-trade"><h2>Votre cible</h2>
    <label className="field">Votre métier<select value={pick.trade_key} onChange={e=>{const t=trades.find(x=>x.trade_key===e.target.value);if(t){leave();choose(t);inAddress(t.trade_key)}}}>
     {[...trades].sort((a,b)=>a.label.localeCompare(b.label,'fr')).map(t=><option key={t.trade_key} value={t.trade_key}>{t.label}</option>)}</select></label>
    <button type="button" className="link" onClick={()=>{inAddress(null);setHomeTrade('none');setSource('SITE');restart()}}>Partir plutôt de mon site</button></div>}
   {pick.trade_key===OTHER&&!saved&&<><h2>Votre métier n’est pas encore dans notre liste</h2><p className="lead">Choisissez vos clients et votre zone : nous vous montrons les entreprises qui viennent de bouger.</p></>}
   {said&&<p className="sentence">{answer?.client&&<>Nous avons retrouvé <b>{answer.client.name}</b>. </>}{pick.sentence}</p>}
   {!said&&!restored&&!editing&&homeTrade!=='shown'&&pick.trade_key!==OTHER&&<p className="sentence">Votre métier : <b>{pick.label}</b>.</p>}
   {!saved&&source!=='PHRASE'&&answer?.reading?.kind==='RECOGNISED'&&answer.reading.passage&&<p className="quote">Lu sur votre site : « {answer.reading.passage} »</p>}
   {restored&&!editing&&<p className="sentence">{touched||!saved?'Votre cible':'Votre cible enregistrée'} : <b>{pick.label}</b>.</p>}
   {!typedZone&&<p className="where">{!said&&zoneWords(pick.zone!)&&<>Nous cherchons {zoneWords(pick.zone!)}. </>}<button type="button" className="link" onClick={()=>{setZoneEdit(true);setDep('');change()}}>Changer de zone</button>{!zoneAdd&&<> <button type="button" className="link" onClick={()=>{setDep('');setZoneAdd(true)}}>Ajouter un département</button></>}</p>}
   {!typedZone&&zoneAdd&&<><div className="row" data-testid="cible-widen"><label>Département à ajouter<input maxLength={3} autoFocus value={dep} onChange={e=>{setDep(e.target.value.trim().toUpperCase());setCounts(null);change()}} onBlur={()=>setDep(completeDepartment(dep))} placeholder="69"/></label>
    <button type="button" className="link" onClick={()=>{setDep('');setZoneAdd(false)}}>Garder ma zone</button></div>
    {dep.length>1&&!isDepartment(dep)&&<p className="note">Écrivez le numéro du département, par exemple 69.</p>}</>}
   {total!==null&&<p className="total" data-testid="cible-total"><b>{total}</b> {total>1?'entreprises':'entreprise'} à contacter <span className="nb">ce mois-ci</span></p>}
   {pick.status==='A_VALIDER'&&<p className="note">Ce métier est nouveau dans nos propositions : dites-nous si elles vous conviennent.</p>}
   {typedZone&&<div className="row"><label>Votre département<input maxLength={3} autoFocus={zoneEdit} value={dep} onChange={e=>{setDep(e.target.value.trim().toUpperCase());setCounts(null);change()}} onBlur={()=>setDep(completeDepartment(dep))} placeholder="69"/></label>
    {zoneEdit&&hasZone(pick.zone)&&<button type="button" className="link" onClick={()=>{setZoneEdit(false);setZoneAdd(false)}}>Garder ma zone</button>}</div>}
   {!hasZone(zone())?<p className="note">{dep.length>1&&!isDepartment(dep)?'Écrivez le numéro du département, par exemple 69.':'Indiquez votre département pour voir vos entreprises.'}</p>
    :!targets.length||!events.length?<p className="note">Cochez au moins une case dans chaque liste.</p>
    :<>{!counts&&<p className="note">{previewFailed?'Les chiffres de votre zone ne sont pas disponibles pour le moment.':'Nous comptons les entreprises de votre zone.'}</p>}</>}
   {counts&&<details data-testid="cible-detail"><summary>Voir le détail</summary><ul>{ordered.map(e=>{const c=counts.events[e.key];const n=c?.contactable??0;return <li key={e.key}><span><span className="count">{n}</span> {n>1?'entreprises':'entreprise'} sur 30 jours · {e.label}</span>
    {pick.trade_key!==OTHER&&c&&c.second!=null&&c.second>0&&<span className="note">dont {c.first} parmi les entreprises que vous visez en premier, puis {c.second} parmi les suivantes</span>}
    {c&&!!c.domiciliation&&<span className="note">{c.domiciliation} {c.domiciliation>1?'s’installent':'s’installe'} probablement dans une domiciliation : {c.domiciliation>1?'elles passent':'elle passe'} après les autres.</span>}
    {e.why&&<span className="why">{e.why}</span>}</li>})}</ul></details>}
   <p className="note">Nous vous proposons seulement des sociétés actives qui ne se sont pas opposées à la prospection. Jamais une entreprise individuelle.</p>
   {editing&&<><h3>Les entreprises proposées</h3>{[...pick.targets].sort((a,b)=>(a.priority??1)-(b.priority??1)).map(t=><label className="check" key={t.key}><input type="checkbox" checked={targets.includes(t.key)} onChange={()=>toggleTarget(t.key)}/>{t.label}{t.priority===2&&t.by_default&&<span className="tag">ensuite</span>}{!t.by_default&&pick.trade_key!==OTHER&&<span className="tag">en option</span>}</label>)}
    <h3>Ce qui vient de leur arriver</h3>{pick.events.filter(e=>eventShown(e.key)).map(e=><label className="check" key={e.key}><input type="checkbox" checked={events.includes(e.key)} onChange={()=>{change();toggle(events,setEvents,e.key)}}/>{e.label}</label>)}</>}
   {pick.trade_key===BTP&&<div className="corps" data-testid="boamp-corps"><h3>Marchés publics : vos corps d’état</h3>
    <p className="note">{corps.length?(corpsFrom==='saved'?'Vous recevez les appels d’offres publics de ces corps d’état.':'Cochés d’après votre activité'+(source!=='PHRASE'&&(corpsFrom==='site'||corpsFrom==='code+site')?' et votre site':'')+' : modifiez si besoin.')
     :'Cochez vos corps d’état pour recevoir les appels d’offres publics de votre zone.'}</p>
    {CORPS.map(c=><label className="check" key={c.key}><input type="checkbox" checked={corps.includes(c.key)} onChange={()=>{leave();toggle(corps,setCorps,c.key);setSaved(false)}}/>{c.label}</label>)}</div>}
   <div className={saved?'row':'row confirm-bar'} data-testid="cible-confirm"><button className="primary" disabled={busy||!targets.length||!events.length||!hasZone(zone())||(zoneAdd&&dep!==''&&!isDepartment(dep))} onClick={save}>{saved?'Enregistré':'C’est bon'}</button>
    <button onClick={()=>setEditing(!editing)}>{editing?'Fermer':'Modifier'}</button></div>
   <div className="links">{homeTrade!=='shown'&&<button type="button" className="link" onClick={()=>{const z=zone();if(hasZone(z))setKept(z);setRestored(false);setSaved(false);ask()}}>{pick.trade_key===OTHER?'Décrire autrement mon métier':'Ce n’est pas mon métier'}</button>}
   {said&&answer?.client&&<button type="button" className="link" onClick={()=>{forgetCompany();ask()}}>Ce n’est pas mon entreprise</button>}</div>
  </div>}
 </section>;
}
