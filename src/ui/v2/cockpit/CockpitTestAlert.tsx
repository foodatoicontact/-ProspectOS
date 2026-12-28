'use client';
// Cockpit administrateur — « Envoyer une alerte de test » (owner request, 27 Dec. 2026): one e-mail, by the path of a real
// alert (src/server/ops-alert.ts). The screen says what happened, never the address.
import {useState} from 'react';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export function CockpitTestAlert({api}:{api:Api}){
 const [state,setState]=useState<'idle'|'busy'|'sent'>('idle');const [error,setError]=useState('');
 const send=()=>{setState('busy');setError('');
  api('cockpit/test-alert','POST').then(()=>setState('sent')).catch(e=>{setState('idle');setError(e instanceof Error&&e.message?e.message:'Action impossible pour le moment.')})};
 return <div className="pos-ded" data-testid="cockpit-test-alert"><section className="pos-ded__card" aria-label="Alertes par e-mail"><h3>Alertes par e-mail</h3>
  <p className="pos-ded__muted">Vérifiez que les alertes de ProspectOS vous arrivent bien.</p>
  <div className="pos-ded__actions"><button type="button" className="pos-ded__btn" disabled={state==='busy'} onClick={send}>{state==='busy'?'Envoi…':'Envoyer une alerte de test'}</button></div>
  {state==='sent'&&<p className="pos-ded__note" role="status">L’alerte de test est partie. Regardez votre boîte mail, et les courriers indésirables.</p>}
  {error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}
 </section></div>;
}
