'use client';
// Cockpit administrateur — « Envoyer une alerte de test » (owner request, 27 Dec. 2026): one e-mail, by the path of a real
// alert (src/server/ops-alert.ts), and one message to the phone (src/cockpit/push.ts, 2 Jan. 2027). The screen says what happened to
// each, never the address.
import {useState} from 'react';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export function CockpitTestAlert({api}:{api:Api}){
 const [state,setState]=useState<'idle'|'busy'|'sent'>('idle');const [error,setError]=useState('');const [phone,setPhone]=useState('');
 const send=()=>{setState('busy');setError('');setPhone('');
  api('cockpit/test-alert','POST').then(r=>{setState('sent');setPhone(r?.phone??'')}).catch(e=>{setState('idle');setError(e instanceof Error&&e.message?e.message:'Action impossible pour le moment.')})};
 return <div className="pos-ded" data-testid="cockpit-test-alert"><section className="pos-ded__card" aria-label="Alertes"><h3>Alertes</h3>
  <p className="pos-ded__muted">Vérifiez que les alertes vous arrivent bien, par e-mail et sur votre téléphone.</p>
  <div className="pos-ded__actions"><button type="button" className="pos-ded__btn" disabled={state==='busy'} onClick={send}>{state==='busy'?'Envoi…':'Envoyer une alerte de test'}</button></div>
  {state==='sent'&&<p className="pos-ded__note" role="status">L’e-mail de test est parti. Regardez votre boîte mail, et les courriers indésirables.</p>}
  {state==='sent'&&phone&&<p className={`pos-ded__note${phone==='SENT'?'':' pos-ded__note--error'}`}>{phone==='SENT'?'Le message est parti sur votre téléphone.':phone==='NOT_CONFIGURED'?'Les alertes sur téléphone ne sont pas réglées : rien n’est parti sur votre téléphone.':'Le message sur votre téléphone n’est pas parti. Réessayez dans quelques minutes.'}</p>}
  {error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}
 </section></div>;
}
