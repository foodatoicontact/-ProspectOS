'use client';
// The form of /rencontre (owner request, 2 Jan. 2027): filled in 20 seconds on a phone, standing in a room. The lists and the links come
// from the server page, so that the browser downloads this file and nothing else. A real HTML form underneath (method, action): a phone
// that sends it before this script is there is answered too, and nothing typed ever ends up in an address.
import {useState,type FormEvent,type ReactNode} from 'react';
import {RencontreThanks} from './RencontreThanks';

const ERRORS:Record<string,string>={
 FIRST_NAME_REQUIRED:'Indiquez votre prénom.',
 ACTIVITY_REQUIRED:'Indiquez ce que vous vendez, en quelques mots.',
 DEPARTMENT_INVALID:'Choisissez votre département.',
 EMAIL_INVALID:'Vérifiez votre adresse e-mail.',
 PHONE_INVALID:'Vérifiez votre numéro de téléphone, ou laissez ce champ vide.',
 CONSENT_REQUIRED:'Cochez la case pour que je puisse vous écrire.',
 TOO_MANY_REQUESTS:'Trop d’envois depuis cette connexion. Passez en 4G, ou réessayez dans une heure.',
};
type State={kind:'idle'|'sending'}|{kind:'sent';map:{href:string;label:string}}|{kind:'error';message:string;contact?:boolean};
type Limits={first_name:number;activity:number;email:number;phone:number};

export function RencontreForm({action,limits,department,departments,map,linkedIn,contact,intro}:{action:string;limits:Limits;department:string;departments:ReactNode;
 map:{href:string;label:string};linkedIn:string;contact:string;intro:ReactNode}){
 const [state,setState]=useState<State>({kind:'idle'});
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(state.kind==='sending')return;
  const f=new FormData(e.currentTarget);setState({kind:'sending'});
  try{
   const res=await fetch(action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...Object.fromEntries(f),consent:f.get('consent')==='on'})});
   const data=await res.json().catch(()=>({})) as {ok?:boolean;error?:string;map?:{href:string;label:string}};
   if(res.ok&&data.ok){window.scrollTo(0,0);setState({kind:'sent',map:data.map??map});return}
   const known=data.error?ERRORS[data.error]:undefined;
   setState({kind:'error',message:known??'L’envoi n’a pas marché. Réessayez.',contact:!known});
  }catch{setState({kind:'error',message:'L’envoi n’a pas marché. Vérifiez votre connexion et réessayez.',contact:true})}
 }
 if(state.kind==='sent')return <RencontreThanks map={state.map} linkedIn={linkedIn}/>;
 return <>{intro}<form className="pos-request" method="post" action={action} onSubmit={submit}>
  <label>Votre prénom
   <input name="first_name" required maxLength={limits.first_name} autoComplete="given-name" autoCapitalize="words" enterKeyHint="next"/></label>
  <label>Ce que vous vendez
   <input name="activity" required minLength={3} maxLength={limits.activity} autoComplete="off" placeholder="Nettoyage de bureaux" enterKeyHint="next"/></label>
  <label>Votre e-mail professionnel
   <input name="email" type="email" required maxLength={limits.email} autoComplete="email" inputMode="email" enterKeyHint="next"/></label>
  <label><span>Votre téléphone <small>(facultatif)</small></span>
   <input name="phone" type="tel" maxLength={limits.phone} autoComplete="tel" inputMode="tel" enterKeyHint="done"/></label>
  <label>Votre département
   <select name="department" required defaultValue={department}>{departments}</select></label>
  <div className="pos-request__trap" aria-hidden="true"><label>Ne pas remplir<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
  <label className="pos-request__consent"><input type="checkbox" name="consent" required/>
   <span>J’accepte que ces informations servent à me recontacter au sujet de ProspectOS. Elles sont supprimées après 12 mois. Pas de newsletter, pas de revente.</span></label>
  {state.kind==='error'&&<p className="pos-request__status pos-request__status--error" role="alert">{state.message}{state.contact&&<> Ou écrivez-moi : <a href={`mailto:${contact}`}>{contact}</a>.</>}</p>}
  <button type="submit" className="pos-pbtn pos-pbtn--primary pos-pbtn--lg" disabled={state.kind==='sending'}>{state.kind==='sending'?'Envoi…':'Montrez-moi les entreprises à appeler'}</button>
 </form></>;
}
