// Trades of the building pre-selected for the public tenders of a BTP client (owner decision, 12 Dec. 2026): from the
// client's activity code (register) and the words of its own site, as C1 reads them — deterministic, shown on the
// confirmation screen and editable. Rules:
//  - the activity code gives its trades (NAF_CORPS below, presented to the owner before being frozen);
//  - the site adds a trade it names at least MIN_SITE_HITS times (the same threshold as the trade reading of C1);
//  - « Entreprise générale » is pre-selected ONLY for 41.20A/B (construction of buildings): never from the site's words.
//    For every other client it is shown unticked, and its notices appear only once the client ticks it;
//  - nothing deduced → nothing pre-selected: the screen asks the client to tick.
import {CORPS,fold,type CorpsKey} from './table.ts';
import {MIN_SITE_HITS} from '../onboarding/trade.ts';

export const NAF_CORPS:Readonly<Record<string,readonly CorpsKey[]>>=Object.freeze({
 '43.11Z':['demolition'],
 '43.12A':['terrassement'],'43.12B':['terrassement'],
 '43.21A':['electricite'],'43.21B':['electricite'],
 '43.22A':['cvc-plomberie'],'43.22B':['cvc-plomberie'],
 '43.29A':['isolation'],
 '43.31Z':['platrerie'],
 '43.32A':['menuiserie'],'43.32B':['menuiserie','serrurerie'],'43.32C':['menuiserie'],
 '43.33Z':['carrelage','sols'],
 '43.34Z':['peinture'],
 '43.91A':['charpente-couverture'],'43.91B':['charpente-couverture'],
 '43.99A':['etancheite'],'43.99B':['serrurerie'],'43.99C':['gros-oeuvre'],
 '41.20A':['entreprise-generale'],'41.20B':['entreprise-generale'],
});
// Codes of the building that name no trade: the screen asks (43.13Z drilling, 43.29B other installations, 43.39Z other
// finishing, 43.99D other specialised works, 43.99E rental of machines with operator, 41.10 property development).

const count=(text:string,word:string)=>{
 const f=' '+fold(text).replace(/[^a-z0-9' -]/g,' ').replace(/\s+/g,' ')+' ';
 const re=new RegExp(`(?<![a-z])${word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![a-z])`,'g');
 return (f.match(re)??[]).length;
};

export type CorpsPreselection={preselected:CorpsKey[];from:'code'|'site'|'code+site'|null};
export function preselectCorps(naf:string|null|undefined,siteText:string):CorpsPreselection{
 const byCode=new Set<CorpsKey>(naf?NAF_CORPS[naf.trim().toUpperCase()]??[]:[]);
 const bySite=new Set<CorpsKey>();
 if(siteText)for(const c of CORPS){
  if(c.key==='entreprise-generale')continue;
  if(c.words.reduce((n,w)=>n+count(siteText,w),0)>=MIN_SITE_HITS)bySite.add(c.key);
 }
 const all=new Set([...byCode,...bySite]);
 const from=byCode.size&&[...bySite].some(k=>!byCode.has(k))?'code+site':byCode.size?'code':bySite.size?'site':null;
 return {preselected:CORPS.map(c=>c.key).filter(k=>all.has(k)),from};
}
export const corpsOptions=()=>CORPS.map(c=>({key:c.key,label:c.label}));
