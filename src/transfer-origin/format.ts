// The ONE sentence of a head-office move, shared by the app's card and the morning email (owner decision, 7 Dec. 2026):
//   former place known  → « A transféré son siège de Drancy (93) à Serris (77) »
//   former place unknown, or the same as the new one → « A transféré son siège à Serris (77) »
//   new place unknown   → « A transféré son siège »
// Never an invented place: only what migration 079 stored (the former place, from the BODACC history or the register's
// former head office) and the move's own notice (the new place). Paris, Lyon and Marseille are named with their
// arrondissement when the postal code gives it.
export type MovePlace={commune:string|null;postal_code:string|null;department:string|null};
export type Move={status:'FOUND'|'NOT_FOUND';former:MovePlace|null;new:MovePlace|null};

const CITY:Record<string,{prefix:string;name:string;max:number}>={'75':{prefix:'750',name:'Paris',max:20},'69':{prefix:'6900',name:'Lyon',max:9},'13':{prefix:'130',name:'Marseille',max:16}};
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const line=(v:string)=>v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g,' ').replace(/\s+/g,' ').trim().slice(0,120);

export function placeLabel(p:MovePlace|null):string|null{
 if(!p)return null;
 const commune=line(p.commune??''),cp=p.postal_code??'';
 if(!commune)return null;
 const city=CITY[cp.slice(0,2)];
 if(city&&/^\d{5}$/.test(cp)&&fold(commune).startsWith(fold(city.name))&&(cp.startsWith(city.prefix)||cp==='75116')){
  const n=Number(cp.slice(3));const arr=cp==='75116'?16:n;
  if(arr>=1&&arr<=city.max)return `${city.name} ${arr===1?'1er':`${arr}e`}`;
 }
 const dep=p.department&&/^(\d{2,3}|2[AB])$/.test(p.department)?p.department:null;
 return dep?`${commune} (${dep})`:commune;
}

export function moveSentence(m:Move|null):string{
 const to=placeLabel(m?.new??null);
 const from=m?.status==='FOUND'?placeLabel(m.former):null;
 if(!to)return 'A transféré son siège';
 if(from&&from!==to)return `A transféré son siège de ${from} à ${to}`;
 return `A transféré son siège à ${to}`;
}
// The BODACC notice id a link carries (…id:B202602299789…), as migration 079 keys the moves.
export function noticeIdOf(url:string|null|undefined):string|null{
 let u=url??'';try{u=decodeURIComponent(u)}catch{/* keep as is */}
 return /id:([A-Z]{1,2}\d{6,14})/.exec(u)?.[1]??null;
}
