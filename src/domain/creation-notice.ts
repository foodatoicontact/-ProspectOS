// Is this signal the official notice of a company creation? ONE rule for every screen, the recap and the demo links.
//
// Owner decision (27 Dec. 2026): « Création annoncée il y a X jours » only when the source is an official creation notice. A page
// of a website never makes a « Création », whatever its title says (« Création de sites internet… »).
//
// Official: the notice's own page on www.bodacc.fr. A creation: the title our collector gives a notice it already read as one
// (migration 093), or a notice of the BODACC family « Créations » / « Immatriculations » (src/signals/providers/bodacc.ts writes
// the family first) whose own words tell neither a secondary establishment nor the arrival of a company that moved its head
// office: both are published in that same family, and neither is a new company.
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’`]/g,"'").toLowerCase().replace(/\s+/g,' ').trim();
const COLLECTED="creation d'entreprise publiee au bodacc";
const FAMILY=/^(creations?|immatriculations?)\b/;
const ANOTHER_EVENT=/\betablissements? (secondaires?|complementaires?)\b|\btransferts? (de son|de leur|du|de) (siege|etablissement)/;

export function isOfficialNotice(url:string|null|undefined):boolean{
 try{const u=new URL(url??'');return u.protocol==='https:'&&u.hostname==='www.bodacc.fr'}catch{return false}
}
export type NoticeWords={title?:string|null;excerpt?:string|null;source_url?:string|null;source_type?:string|null};
export function isCreationNotice(s:NoticeWords):boolean{
 if(!isOfficialNotice(s.source_url)||(s.source_type??'legal_announcement')!=='legal_announcement')return false;
 const title=fold(s.title??'');
 return title===COLLECTED||(FAMILY.test(title)&&!ANOTHER_EVENT.test(fold(s.excerpt??'')));
}
