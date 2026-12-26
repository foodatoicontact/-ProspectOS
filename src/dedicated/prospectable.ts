// Veille dédiée: a company that refused prospecting is never delivered, and one that refuses after its delivery is set
// apart (owner request, 25 Dec. 2026). The client keeps its status, its journal and its place in the statements.
import {checkBeforeSending,type ReadFacts,type Refresh,type Refusal,type SendCheck} from '../server/opposition.ts';

export type RegisterDeps={registerFacts?:ReadFacts;refresh?:Refresh};
export async function withRefusals<T extends {siren:string}>(items:T[],read?:ReadFacts):Promise<(T&{refused?:Refusal})[]>{
 if(!read||!items.length)return items;
 try{const facts=await read(items.map(i=>i.siren));return items.map(i=>{const r=facts.get(i.siren)?.reason;return r?{...i,refused:r}:i})}catch{return items}
}
// The exported rows: what refuses since is left out. A register that cannot be read refuses the export (never a list that
// could name a company opposed since): the caller answers « réessayez ».
export async function exportable<T extends {siren:string}>(rows:T[],read?:ReadFacts):Promise<T[]>{
 if(!read||!rows.length)return rows;
 const facts=await read(rows.map(r=>r.siren));return rows.filter(r=>!facts.get(r.siren)?.reason);
}

export const deliveryCheck=(sirens:string[],d:RegisterDeps&{now:()=>Date}):Promise<SendCheck>=>
 d.registerFacts?checkBeforeSending(sirens,{read:d.registerFacts,refresh:d.refresh??(async()=>{}),now:d.now}):Promise.resolve({refused:new Set(),unknown:new Set(),silent:new Set(),down:false});
// The delivery is refused as a whole when its document already names the company (the PDF and its numbering are the
// administrator's): the message says which ones to take out.
export function deliveryRefusal(items:{siren:string;name:string}[],c:SendCheck):{body:{error:string;code:string};status:number}|null{
 const refused=items.filter(i=>c.refused.has(i.siren));
 if(refused.length){
  const names=refused.slice(0,10).map(i=>`${i.name} (${i.siren})`).join(', ')+(refused.length>10?`, et ${refused.length-10} autres`:'');
  return {body:{error:`Livraison non envoyée : ${refused.length===1?'une entreprise ne peut pas être prospectée':`${refused.length} entreprises ne peuvent pas être prospectées`} (opposition, entreprise individuelle ou cessée). Retirez-${refused.length===1?'la':'les'} de la liste : ${names}.`,code:'DELIVERY_REFUSED_COMPANIES'},status:409};
 }
 const named=(xs:{siren:string;name:string}[])=>xs.slice(0,10).map(i=>`${i.name} (${i.siren})`).join(', ')+(xs.length>10?`, et ${xs.length-10} autres`:'');
 // The register answered, and does not know the number: trying again changes nothing, so the line to correct is named.
 const lost=items.filter(i=>c.unknown.has(i.siren)&&!c.silent.has(i.siren)),late=items.filter(i=>c.silent.has(i.siren));
 if(lost.length)return {body:{error:`Livraison non envoyée : ${lost.length===1?'une entreprise est introuvable':`${lost.length} entreprises sont introuvables`} au registre. Vérifiez ${lost.length===1?'son numéro SIREN, ou retirez-la':'leur numéro SIREN, ou retirez-les'} de la liste : ${named(lost)}.`,code:'DELIVERY_NOT_FOUND'},status:409};
 return late.length?{body:{error:`Livraison non envoyée : le registre ne répond pas pour ${late.length===1?'une entreprise':`${late.length} entreprises`}. Réessayez dans un instant : ${named(late)}.`,code:'DELIVERY_NOT_CHECKED'},status:503}:null;
}
