'use client';
// Cockpit administrateur — « Partenaires » (migrations 052, 088; contrat d'apport d'affaires v3 of 13 Dec. 2026): create a
// partner, open or withdraw their Pro access, see their clients, their blocked attributions and commissions (with the
// reason), attribute by hand a client presented in writing, key the partner's invoice and the transfer of each statement,
// key « encaissé le … » and refunds of the quoted dedicated watch, suspend or terminate a partner. The same screen as
// /partenaires/admin; the database checks the administrator on every call.
import {useCallback,useEffect,useState} from 'react';
import {PartnerAdminView} from '../partners/PartnerAdminView.tsx';
import {partnerAdminActions} from '../partners/adminActions.ts';
import type {AdminData} from '../partners/model.ts';
import '../dedicated/dedicated.css';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
const message=(e:unknown)=>e instanceof Error&&e.message?e.message:'Action impossible pour le moment.';
export function CockpitPartners({api}:{api:Api}){
 const [data,setData]=useState<AdminData|null>(null);
 const [error,setError]=useState('');const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setData(await api('partners/admin'));setError('')}catch(e){setError(message(e))}},[api]);
 useEffect(()=>{load()},[load]);
 const run=async(fn:()=>Promise<unknown>,done:string)=>{setBusy(true);setError('');setNotice('');try{await fn();setNotice(done);await load()}catch(e){setError(message(e))}finally{setBusy(false)}};
 return <div data-testid="cockpit-partners">
  {(error||notice)&&<div className="pos-ded" style={{paddingBottom:0}}>{error&&<p className="pos-ded__note pos-ded__note--error" role="alert">{error}</p>}{notice&&<p className="pos-ded__note" role="status">{notice}</p>}</div>}
  {data?<PartnerAdminView data={data} busy={busy} actions={partnerAdminActions(api,run)}/>:!error&&<div className="pos-ded"><p className="pos-ded__muted">Chargement…</p></div>}
 </div>;
}
