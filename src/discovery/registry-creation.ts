// Migration 068 (owner decisions, 6 Dec. 2026): the database refuses a record whose SIREN the project already has
// (siren_taken, the existing record's id in the detail) or that the register excludes (registry_excluded: sole trader,
// ceased). The API answers 409 with a sentence and, for a SIREN already taken, the record to open instead.
type DbError={message?:string|null;details?:string|null;code?:string|null}|null|undefined;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function registryCreationRefusal(e:DbError):{error:string;code:string;prospect_id?:string;reason?:string}|null{
 const m=String(e?.message??'');
 if(/\bsiren_taken\b/.test(m)){
  const id=String(e?.details??'');
  return {error:'Cette entreprise a déjà sa fiche dans ce projet.',code:'SIREN_TAKEN',...(UUID.test(id)?{prospect_id:id}:{})};
 }
 if(/\bregistry_excluded\b/.test(m)){
  const reason=String(e?.details??'');
  return {error:reason==='SOLE_TRADER'?'Entreprise individuelle au registre : jamais un prospect.':'Entreprise cessée au registre : pas de fiche.',
   code:'REGISTRY_EXCLUDED',...(reason==='SOLE_TRADER'||reason==='CEASED'?{reason}:{})};
 }
 return null;
}
