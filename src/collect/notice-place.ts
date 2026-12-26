// Where a BODACC notice really happens (owner decision, 26 Dec. 2026: « avec la vraie commune », never placed at random).
//  - A takeover often names two towns, the buyer's and the shop's: « 75005, 67140 » / « Paris 5e Arrondissement, Barr ». Neither
//    was kept, so a zone made of towns never found it (663 of the 3,652 sales of companies from 26 Nov. to 26 Dec. 2026). The
//    notice's own address says which one it is: the shop taken over, the head office of a creation or of a move.
//  - The notice carries the department of its court. Three courts also cover part of a neighbouring department; there, the
//    postal code says the department. Everywhere else the court's department is kept: a few towns have the postal code of the
//    department next door.
export type NoticePlace={department:string|null;commune:string|null;postal_code:string|null};
// Court's department → the neighbouring department it also covers (180 notices read again in the register, 1 against):
// Belfort → Montbéliard, Saint-Malo → Dinan, Colmar → Sélestat.
export const SHARED_COURTS:Readonly<Record<string,string>>=Object.freeze({'90':'25','35':'22','68':'67'});
const str=(v:unknown)=>typeof v==='string'?v.trim():'';
const fold=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const POSTAL=/^\d{5}$/,DEPARTMENT=/^(\d{2,3}|2[AB])$/;

// The address of the sale's (or of the new) establishment: several establishments count when they share one postal code.
export function establishmentAddress(list:unknown):{codePostal?:unknown;ville?:unknown}{
 const all=(Array.isArray(list)?list:[list]).map(e=>(e as {adresse?:{codePostal?:unknown;ville?:unknown}}|null)?.adresse??{});
 return all.length&&all.every(a=>str(a.codePostal)&&str(a.codePostal)===str(all[0]!.codePostal))?all[0]!:{};
}

export function noticePlace(notice:{ville?:unknown;cp?:unknown;numerodepartement?:unknown},own:{codePostal?:unknown;ville?:unknown}={}):NoticePlace{
 const court=str(notice.numerodepartement).toUpperCase(),codes=str(notice.cp).split(',').map(x=>x.trim()).filter(Boolean),towns=str(notice.ville).split(',').map(x=>x.trim()).filter(Boolean);
 let postal:string|null=codes.length===1&&POSTAL.test(codes[0]!)?codes[0]!:null,commune:string|null=str(notice.ville)||null;
 const code=str(own.codePostal),town=str(own.ville);
 if((codes.length>1||towns.length>1)&&POSTAL.test(code)&&codes.includes(code)){
  postal=code;
  // The town as the notice's header writes it (« Paris 5e Arrondissement »): same name, else same position, else the address's.
  // Two towns can share one postal code (« Runan, Pontrieux » / « 22260 »): only the name tells them apart.
  commune=(town&&towns.find(t=>fold(t)===fold(town)))||(codes.length===towns.length?towns[codes.indexOf(code)]:null)||town||commune;
 }
 const department=DEPARTMENT.test(court)?court:null,shared=department?SHARED_COURTS[department]:undefined;
 return {department:shared&&postal?.startsWith(shared)?shared:department,commune:commune?.slice(0,120)||null,postal_code:postal};
}
