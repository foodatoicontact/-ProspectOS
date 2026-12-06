'use client';
// Cockpit administrateur — the 48-hour indicator (étape 1, migration 071), at the top of the Clients screen. Counts only;
// the test accounts (marked from a client's sheet) and the administrator's own accounts are never counted.
import {useEffect,useState} from 'react';
import {Chip,ChipGroup} from '../primitives.tsx';
import {activationLines,activationNote,type Activation} from '../../../cockpit/activation.ts';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
const PERIODS=[7,30,90] as const;

export function ActivationView({a}:{a:Activation}){
 const note=activationNote(a);
 return <>
  <div className="pos-ded__grid">{activationLines(a).map(l=><div key={l.label} className="pos-ded__stat"><b>{l.value}</b><span>{l.label}</span><span className="pos-ded__meta">{l.detail}</span></div>)}</div>
  {note&&<p className="pos-ded__meta">{note}</p>}
 </>;
}

export function CockpitActivation({api,refresh=0}:{api:Api;refresh?:number}){
 const [days,setDays]=useState<number>(30);const [a,setA]=useState<Activation|null>(null);const [error,setError]=useState('');
 useEffect(()=>{let live=true;setError('');
  api(`cockpit/activation?days=${days}`).then(d=>{if(live)setA(d as Activation)}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Indicateur indisponible.')});
  return()=>{live=false}},[api,days,refresh]);
 return <section className="pos-ded__card" aria-label="Activation en 48 heures"><h3>Activation en 48 heures</h3>
  <ChipGroup label="Période" variant="segmented">{PERIODS.map(d=><Chip key={d} pressed={days===d} onPressedChange={()=>setDays(d)}>{d} jours</Chip>)}</ChipGroup>
  {error?<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>:a?<ActivationView a={a}/>:<p className="pos-ded__muted">Chargement…</p>}
 </section>;
}
