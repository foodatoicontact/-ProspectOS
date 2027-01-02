'use client';
// « Demandes sans réponse » (owner request, 2 Jan. 2027): what came in by the public forms and that nobody has answered yet, at the top
// of every screen of the cockpit, the oldest first, in red after 24 hours. Read from the Pipeline (a request still « Nouveau »): the
// button moves it to « Contacté », with the same protection against a stale screen. It also says when the alerts cannot arrive.
import {useCallback,useEffect,useRef,useState} from 'react';
import {clientDay,replyLink,requestLabel,requestName,sinceLabel,waitingRequests,withStage,type PipelineBoard,type PipelineItem} from '../../../cockpit/model.ts';
import type {AlertStatus} from '../../../server/request-notice.ts';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export const WAITING_SHOWN=3;

export function alertProblems(s:AlertStatus|null):string[]{
 if(!s)return [];
 const out:string[]=[];
 if(!s.phone)out.push('Les alertes sur téléphone ne sont pas réglées : rien n’arrive sur votre téléphone.');
 if(!s.email)out.push('L’envoi d’e-mails n’est pas réglé : aucune alerte n’arrive dans votre boîte.');
 else if(s.last&&s.last.mail!=='SENT')out.push(`Le dernier e-mail d’alerte ${s.last.mail==='UNSURE'?'n’est peut-être pas parti':'n’est pas parti'} (${clientDay(s.last.at)}).`);
 return out;
}
export function WaitingList({items,now,busy,onAnswered,onAll}:{items:PipelineItem[];now:number;busy:ReadonlySet<string>;onAnswered:(i:PipelineItem)=>void;onAll:()=>void}){
 const waiting=waitingRequests(items,now);const late=waiting.filter(w=>w.late).length;const rest=waiting.length-WAITING_SHOWN;
 if(!waiting.length)return <p className="pos-ded__muted" data-testid="cockpit-waiting-none">Aucune demande sans réponse.</p>;
 return <section className={`pos-ded__card pos-cockpit__waiting${late?' pos-cockpit__waiting--late':''}`} aria-label="Demandes sans réponse">
  <h3>{waiting.length===1?'1 demande sans réponse':`${waiting.length} demandes sans réponse`}</h3>
  <ul className="pos-ded__list">{waiting.slice(0,WAITING_SHOWN).map(({item,late:red})=><li key={item.id} className="pos-cockpit__wait">
   <span className={`pos-cockpit__age${red?' pos-cockpit__age--late':''}`}>{red?'Sans réponse depuis':'Reçue il y a'} {sinceLabel(item.created_at,now)}</span>
   <span className="pos-ded__name">{requestName(item)}</span>
   <span className="pos-ded__meta">{[requestLabel(item),...(requestName(item)===item.activity?[]:[item.activity]),`département ${item.department}`].join(' · ')}</span>
   {item.message&&<p className="pos-cockpit__summary pos-cockpit__notebody pos-cockpit__clamp">{item.message}</p>}
   <div className="pos-ded__actions">
    <a className="pos-ded__btn pos-ded__btn--primary" href={replyLink(item)}>Répondre</a>
    <button type="button" className="pos-ded__btn" disabled={busy.has(item.id)} onClick={()=>onAnswered(item)}>J’ai répondu</button>
   </div>
  </li>)}</ul>
  {rest>0&&<button type="button" className="pos-ded__btn" onClick={onAll}>{rest===1?'Voir l’autre demande':`Voir les ${rest} autres demandes`}</button>}
 </section>;
}
export function CockpitWaiting({api,version,onChanged,onAll}:{api:Api;version:number;onChanged:()=>void;onAll:()=>void}){
 const [items,setItems]=useState<PipelineItem[]|null>(null);const [alerts,setAlerts]=useState<AlertStatus|null>(null);
 const [now,setNow]=useState(()=>Date.now());const [busy,setBusy]=useState<Set<string>>(new Set());const [error,setError]=useState('');const [said,setSaid]=useState('');
 const seq=useRef(0);
 const load=useCallback(async()=>{const n=++seq.current;
  const [board,status]=await Promise.allSettled([api('cockpit/pipeline') as Promise<PipelineBoard>,api('cockpit/alerts') as Promise<AlertStatus>]);
  if(n!==seq.current)return;setNow(Date.now());
  // Never « aucune demande » when the list could not be read.
  if(board.status==='fulfilled'){setItems(board.value.items);setError('')}else setError('Les demandes n’ont pas pu être lues. Rechargez la page.');
  if(status.status==='fulfilled')setAlerts(status.value);
 },[api]);
 useEffect(()=>{load()},[load,version]);
 useEffect(()=>{const back=()=>{if(document.visibilityState==='visible')load()};const tick=setInterval(()=>setNow(Date.now()),60_000);
  document.addEventListener('visibilitychange',back);return ()=>{clearInterval(tick);document.removeEventListener('visibilitychange',back)}},[load]);
 const answered=async(item:PipelineItem)=>{
  if(busy.has(item.id))return;setBusy(b=>new Set(b).add(item.id));setError('');
  try{const r=await api(`cockpit/pipeline/${item.id}`,'POST',{stage:'CONTACTED',version:item.version});
   setItems(x=>x&&withStage(x,item.id,{stage:r.stage,version:r.version,moved_at:r.moved_at}));setSaid(`${requestName(item)} : réponse notée.`);onChanged()}
  catch(e){await load();setError(e instanceof Error&&e.message?e.message:'Action impossible pour le moment.')}
  finally{setBusy(b=>{const n=new Set(b);n.delete(item.id);return n})}
 };
 const problems=alertProblems(alerts);
 if(!items&&!error&&!problems.length)return null;
 return <div className="pos-ded pos-cockpit" data-testid="cockpit-waiting" style={{paddingBottom:0}}>
  {error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}
  {items&&<WaitingList items={items} now={now} busy={busy} onAnswered={answered} onAll={onAll}/>}
  {problems.map(p=><p key={p} className="pos-ded__note pos-ded__note--error" role="note">{p}</p>)}
  <p className="pos-cockpit__sr" role="status" aria-live="polite">{said}</p>
 </div>;
}
