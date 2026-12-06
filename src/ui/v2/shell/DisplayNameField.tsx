'use client';
// « Nom affiché » in the settings (owner decision, 6 Dec. 2026): the member's own choice, saved to their auth profile.
import {useId,useState} from 'react';
import type {Locale} from '../../../i18n/locale.ts';
import {DISPLAY_NAME_MAX,cleanDisplayName} from './display-name.ts';

const TEXT:Record<Locale,{title:string;label:string;help:string;save:string;saved:string;error:string}>={
 fr:{title:'Votre compte',label:'Nom affiché',help:'Utilisé pour les initiales en haut de l’écran. Laissez vide pour reprendre votre adresse e-mail.',
  save:'Enregistrer',saved:'Nom affiché enregistré.',error:'Nom non enregistré. Réessayez.'},
 en:{title:'Your account',label:'Display name',help:'Used for the initials at the top of the screen. Leave empty to use your email address.',
  save:'Save',saved:'Display name saved.',error:'Name not saved. Try again.'},
};
const CSS=`
.pos-dname{margin-top:var(--pos-space-5,20px);padding:var(--pos-space-4,16px);background:var(--pos-surface-card);border:1px solid var(--pos-border);border-radius:var(--pos-radius-lg,12px);display:grid;gap:8px}
.pos-dname h2{margin:0;font-size:var(--pos-text-lg,18px)}
.pos-dname label{font-weight:600;color:var(--pos-text-1)}
.pos-dname small{color:var(--pos-text-3)}
.pos-dname__row{display:flex;gap:8px;flex-wrap:wrap}
.pos-dname__row input{flex:1 1 200px;min-height:44px;font:inherit;font-size:16px;padding:0 10px;border:1px solid var(--pos-border);border-radius:8px;background:var(--pos-surface-card);color:var(--pos-text-1)}
.pos-dname__row button{min-height:44px;padding:0 16px;font:inherit;font-weight:600;border-radius:8px;border:1px solid var(--pos-border);background:var(--pos-surface-raised,var(--pos-surface-card));color:var(--pos-text-1);cursor:pointer}
.pos-dname p{margin:0;font-size:var(--pos-text-sm,14px);color:var(--pos-text-2)}
`;
export function DisplayNameField({initial,locale,save}:{initial:string;locale:Locale;save:(name:string)=>Promise<void>}){
 const t=TEXT[locale];const id=useId();
 const [value,setValue]=useState(initial);const [busy,setBusy]=useState(false);const [note,setNote]=useState('');
 async function submit(){
  setBusy(true);setNote('');
  try{await save(cleanDisplayName(value));setNote(t.saved)}catch{setNote(t.error)}finally{setBusy(false)}
 }
 return <section className="pos-dname" aria-labelledby={`${id}-t`}><style>{CSS}</style>
  <h2 id={`${id}-t`}>{t.title}</h2>
  <label htmlFor={id}>{t.label}</label>
  <div className="pos-dname__row"><input id={id} value={value} maxLength={DISPLAY_NAME_MAX} autoComplete="name" aria-describedby={`${id}-h`} onChange={e=>setValue(e.target.value)}/>
   <button type="button" disabled={busy} onClick={()=>void submit()}>{t.save}</button></div>
  <small id={`${id}-h`}>{t.help}</small>
  {note&&<p role="status">{note}</p>}
 </section>;
}
