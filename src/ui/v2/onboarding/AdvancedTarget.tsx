'use client';
// « Réglages avancés » of « Votre cible » (owner decision, 7 Dec. 2026): the manual offer and criteria form, in plain words.
// Same data and same handlers as the legacy form of app/page.tsx (the offer, the criteria, the « 100 » total, the save) —
// only the words change: « Importance » instead of the legacy word, never ICP or NAF (tests/cible-screen.test.ts). Its own
// dictionary (src/i18n/fr.ts is frozen).
import {useId} from 'react';
import type {Locale} from '../../../i18n/locale.ts';
import type {Criterion,TargetFitRules} from '../../../domain/core.ts';
import {TARGET_FIT_KEYS} from '../../../discovery/strategies/target-fit.ts';
import {NEED_FIT_KEYS} from '../../../discovery/strategies/need-fit.ts';

const TARGET_KEYS=new Set<string>(TARGET_FIT_KEYS),NEED_KEYS=new Set<string>(NEED_FIT_KEYS);
export const ADVANCED_TEXT={
 fr:{offerTitle:'Ce que vous proposez',offerLabel:'Votre offre en quelques phrases',offerNote:'Ce texte est repris dans vos messages. Évitez les promesses chiffrées que vous ne pouvez pas prouver.',
  criteriaTitle:'Ce qui rend une entreprise intéressante',criteriaNote:'Donnez à chaque critère son importance : le total doit faire 100.',
  name:'Critère',importance:'Importance',remove:'Retirer',add:'＋ Ajouter un critère',total:'Total',save:'Enregistrer',
  targetRules:'Ce que l’entreprise doit être (facultatif)',categories:'Activités attendues, séparées par une virgule',categoriesPh:'ex. restaurant, hôtel',
  locations:'Lieux attendus',locationsPh:'ex. Melun, Seine-et-Marne',orgTypes:'Types d’entreprise attendus',orgTypesPh:'ex. PME, commerce',
  condition:'Condition',any:'Au moins un des éléments ci-dessus doit correspondre',all:'Tous les éléments ci-dessus doivent correspondre',
  needRules:'Signes de besoin visibles (facultatif)',signals:'Signes, séparés par une virgule',signalsPh:'ex. prise de rendez-vous en ligne'},
 en:{offerTitle:'What you offer',offerLabel:'Your offer in a few sentences',offerNote:'This text is reused in your messages. Avoid figures you cannot prove.',
  criteriaTitle:'What makes a company interesting',criteriaNote:'Give each criterion its importance: the total must be 100.',
  name:'Criterion',importance:'Importance',remove:'Remove',add:'＋ Add a criterion',total:'Total',save:'Save',
  targetRules:'What the company must be (optional)',categories:'Expected activities, comma-separated',categoriesPh:'e.g. restaurant, hotel',
  locations:'Expected places',locationsPh:'e.g. Melun, Seine-et-Marne',orgTypes:'Expected company types',orgTypesPh:'e.g. SME, shop',
  condition:'Condition',any:'At least one of the items above must match',all:'All the items above must match',
  needRules:'Visible signs of need (optional)',signals:'Signs, comma-separated',signalsPh:'e.g. online booking'},
} as const;
const CSS=`
.pos-adv{display:grid;gap:14px;min-width:0}
.pos-adv section{display:grid;gap:8px;padding:16px;background:var(--pos-surface-card);border:1px solid var(--pos-border);border-radius:12px;min-width:0}
.pos-adv h3{margin:0;font-size:17px}
.pos-adv p{margin:0;color:var(--pos-text-2);font-size:14px}
.pos-adv textarea,.pos-adv input,.pos-adv select{font:inherit;font-size:16px;min-height:44px;width:100%;box-sizing:border-box}
.pos-adv .crit{display:grid;grid-template-columns:1fr 96px auto;gap:8px;align-items:end}
.pos-adv .crit label{display:grid;gap:4px;font-size:13px;color:var(--pos-text-2)}
.pos-adv details{font-size:14px}
.pos-adv .sum{display:flex;justify-content:space-between;font-weight:600}
.pos-adv button{min-height:44px}
@media (max-width:480px){.pos-adv .crit{grid-template-columns:1fr 80px}.pos-adv .crit button{grid-column:1/-1}}
`;
const list=(raw:string)=>raw.split(/\n|,/).map(s=>s.trim()).filter(Boolean).slice(0,20);
const text=(l?:string[])=>(l??[]).join(', ');

export function AdvancedTarget(p:{locale:Locale;offer:string;onOffer:(v:string)=>void;criteria:Criterion[];busy:boolean;canSave:boolean;
 onUpdate:(i:number,patch:Partial<Criterion>)=>void;onRemove:(i:number)=>void;onAdd:()=>void;
 onTargetRules:(i:number,patch:Partial<TargetFitRules>)=>void;onNeedSignals:(i:number,signals:string[])=>void;onSave:()=>void}){
 const t=ADVANCED_TEXT[p.locale];const id=useId();
 const sum=p.criteria.reduce((s,c)=>s+c.weight,0);
 return <div className="pos-adv"><style>{CSS}</style>
  <section><h3>{t.offerTitle}</h3>
   <label htmlFor={`${id}-offer`}>{t.offerLabel}</label>
   <textarea id={`${id}-offer`} rows={4} maxLength={4000} value={p.offer} onChange={e=>p.onOffer(e.target.value)}/>
   <p>{t.offerNote}</p></section>
  <section><h3>{t.criteriaTitle}</h3><p>{t.criteriaNote}</p>
   {p.criteria.map((c,i)=>{const target=c.rules?.type==='target_fit'?c.rules.config:undefined;const need=c.rules?.type==='need_fit'?c.rules.config:undefined;
    return <div key={c.key}><div className="crit">
     <label>{t.name}<input value={c.label} maxLength={120} onChange={e=>p.onUpdate(i,{label:e.target.value.replace(/[\r\n]+/g,' ')})}/></label>
     <label>{t.importance}<input type="number" inputMode="numeric" min="1" max="100" value={c.weight} aria-label={`${t.importance} ${c.label}`} onChange={e=>p.onUpdate(i,{weight:Number(e.target.value)})}/></label>
     <button type="button" disabled={p.criteria.length<=1||p.busy} onClick={()=>p.onRemove(i)}>{t.remove}</button></div>
     {TARGET_KEYS.has(c.key)&&<details><summary>{t.targetRules}</summary>
      <label>{t.categories}<input value={text(target?.categories)} placeholder={t.categoriesPh} onChange={e=>p.onTargetRules(i,{categories:list(e.target.value)})}/></label>
      <label>{t.locations}<input value={text(target?.locations)} placeholder={t.locationsPh} onChange={e=>p.onTargetRules(i,{locations:list(e.target.value)})}/></label>
      <label>{t.orgTypes}<input value={text(target?.org_types)} placeholder={t.orgTypesPh} onChange={e=>p.onTargetRules(i,{org_types:list(e.target.value)})}/></label>
      <label>{t.condition}<select value={target?.match??'any_defined'} onChange={e=>p.onTargetRules(i,{match:e.target.value as 'all_defined'|'any_defined'})}>
       <option value="any_defined">{t.any}</option><option value="all_defined">{t.all}</option></select></label></details>}
     {NEED_KEYS.has(c.key)&&<details><summary>{t.needRules}</summary>
      <label>{t.signals}<input value={text(need?.signals)} placeholder={t.signalsPh} onChange={e=>p.onNeedSignals(i,list(e.target.value))}/></label></details>}
    </div>})}
   <button type="button" disabled={p.busy||p.criteria.length>=30} onClick={p.onAdd}>{t.add}</button>
   <div className="sum"><span>{t.total}</span><span>{sum} / 100</span></div>
   <button type="button" className="primary" disabled={!p.canSave||p.busy||sum!==100} onClick={p.onSave}>{t.save}</button></section>
 </div>;
}
