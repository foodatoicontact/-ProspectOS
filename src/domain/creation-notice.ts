// Is this signal the official notice of a company creation? ONE rule for every screen, the recap and the demo links.
//
// Owner decision (27 Dec. 2026): « Création annoncée il y a X jours » only when the source is an official creation notice. A page
// of a website never makes a « Création », whatever its title says (« Création de sites internet… »).
//
// Official: the notice's own page on www.bodacc.fr. A creation: the title our collector gives a notice it already read as one
// (migration 093), or a notice of the BODACC family « Créations » (src/signals/providers/bodacc.ts writes the family first).
// Never the family « Immatriculations »: measured on the notices of 27 Nov. to 27 Dec. 2026, 97 % of them are a company that
// moved its head office from another registry, the rest a business leased, inherited or announced again. In « Créations » (52 532
// notices) none was a secondary establishment or a move; those words are refused all the same.
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’`]/g,"'").toLowerCase().replace(/\s+/g,' ').trim();
const COLLECTED="creation d'entreprise publiee au bodacc";
const FAMILY=/^creations?\b/;
const ANOTHER_EVENT=/\betablissements? (secondaires?|complementaires?)\b|\btransferts? (de son |de leur |du |de |de l')(siege|etablissement)|\btransformation d'un gaec\b/;

export function isOfficialNotice(url:string|null|undefined):boolean{
 try{const u=new URL(url??'');return u.protocol==='https:'&&u.hostname==='www.bodacc.fr'}catch{return false}
}
export type NoticeWords={title?:string|null;excerpt?:string|null;source_url?:string|null;source_type?:string|null};
export function isCreationNotice(s:NoticeWords):boolean{
 if(!isOfficialNotice(s.source_url)||(s.source_type??'legal_announcement')!=='legal_announcement')return false;
 const title=fold(s.title??'');
 return title===COLLECTED||(FAMILY.test(title)&&!ANOTHER_EVENT.test(fold(s.excerpt??'')));
}
