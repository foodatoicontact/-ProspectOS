// « Confirmer l'entreprise » (migration 075, owner decisions of 6 Dec. 2026) — the pure rules shared by the server route,
// the screen and the engine's loader. Never around « vérifié par une personne »: these rules only decide WHEN the one-click
// confirmation may be offered, WHICH criteria the notice and the register document, and what a revocation withdraws.
import type {Criterion} from '../domain/core.ts';

export type NoticeSignal={id:string;provider?:string|null;source_type?:string|null;source_url:string;excerpt:string;status:string;raw_metadata?:Record<string,unknown>|null};
export type NoticeReview={signal_id:string;action:'CONFIRMED'|'REVOKED';seq:number;evidence_ids:string[];actor_kind?:'PERSON'|'SYSTEM';rule?:string|null};
export type NoticeState='TO_CONFIRM'|'CONFIRMED'|'REVOKED';

const SIREN=/^\d{9}$/;
// An official BODACC notice whose SIREN is the record's own — the only notices the button is offered for (and the only ones
// the database accepts: confirm_official_notice checks the same).
export function isOfficialNoticeOf(s:NoticeSignal,siren:string|null|undefined):boolean{
 return !!siren&&SIREN.test(siren)&&s.provider==='bodacc'&&s.source_type==='legal_announcement'&&/^https:\/\/www\.bodacc\.fr\//.test(s.source_url)
  &&!!s.excerpt.trim()&&s.raw_metadata?.siren===siren;
}
// The latest journal row decides (append-only: a revocation and a new confirmation are new rows).
export function latestReviews(reviews:readonly NoticeReview[]):Map<string,NoticeReview>{
 const out=new Map<string,NoticeReview>();
 for(const r of reviews){const cur=out.get(r.signal_id);if(!cur||r.seq>cur.seq)out.set(r.signal_id,r)}
 return out;
}
export function noticeState(s:NoticeSignal,latest:Map<string,NoticeReview>):NoticeState|null{
 const r=latest.get(s.id);
 if(r)return r.action;
 return s.status==='PENDING_REVIEW'?'TO_CONFIRM':null;
}
// The button: an official notice of the same SIREN, still to confirm or revoked (a new confirmation is then possible).
export function confirmable(s:NoticeSignal,siren:string|null|undefined,latest:Map<string,NoticeReview>):boolean{
 const st=noticeState(s,latest);
 return isOfficialNoticeOf(s,siren)&&(st==='TO_CONFIRM'||st==='REVOKED');
}
// What the engine reads: the latest journal row decides. A revoked notice is « à vérifier » again (its row stays untouched in
// the database); a confirmed one is verified — by a person (075, the signal row was reviewed) or by the system (076: the
// signal row is never changed by the system, the journal is its only trace).
export function withNoticeState<T extends {id:string;status:string}>(signals:readonly T[],reviews:readonly NoticeReview[]):T[]{
 const latest=latestReviews(reviews);
 return signals.map(s=>{const a=latest.get(s.id)?.action;return a==='REVOKED'?{...s,status:'PENDING_REVIEW'}:a==='CONFIRMED'&&s.status!=='VERIFIED'?{...s,status:'VERIFIED'}:s});
}

// Which of the project's criteria the notice documents, and which the register documents. Deterministic, no guess:
//  - the notice: a « need » criterion listing this kind of event, or the default « commercial signal »; a location criterion
//    only when the engine already places the notice inside the zone (MATCH);
//  - the register: an activity criterion (target_fit with categories) only when the register's activity code starts with
//    one of the codes the client's trade targets (its watch profile).
export function noticeCriteria(criteria:readonly Criterion[],o:{signalType:string;zoneMatch:boolean;naf:string|null;targetNaf:readonly string[]}):{notice:string[];registry:string[]}{
 const notice:string[]=[],registry:string[]=[];
 // '' = a target of every activity (« toutes les sociétés »).
 const nafOk=!!o.naf&&o.targetNaf.some(p=>p===''||o.naf!.startsWith(p));
 for(const c of criteria){
  const r=c.rules;
  if(!r){if(c.key==='commercial_signal')notice.push(c.key);continue}
  if(r.type==='need_fit'){if(r.config.signals.includes(o.signalType))notice.push(c.key);continue}
  const locations=r.config.locations?.length??0,categories=r.config.categories?.length??0;
  if(locations&&!categories&&o.zoneMatch)notice.push(c.key);
  else if(categories&&!locations&&nafOk)registry.push(c.key);
 }
 return {notice,registry};
}

// Why a confirmation was refused (rule 068 read live), in the person's words.
export const REFUSAL_TEXT:Record<string,string>={
 OPPOSED:'Confirmation refusée : l’entreprise est inscrite contre la prospection au registre.',
 SOLE_TRADER:'Confirmation refusée : c’est une entreprise individuelle, jamais un prospect.',
 CEASED:'Confirmation refusée : l’entreprise est cessée au registre.',
 UNKNOWN_STATUS:'Confirmation refusée : le registre n’a pas pu confirmer le statut de l’entreprise. Réessayez dans un instant.',
};
