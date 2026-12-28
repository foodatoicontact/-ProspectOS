// The counts of the department pages, as the cockpit shows them (owner request, 28 Dec. 2026) — pure. Small numbers: a percentage
// is always next to the numbers it comes from.
import type {PublicKind} from '../analytics/public-events.ts';
export type DepartmentPages={days:number}&Record<PublicKind,number>;
const share=(n:number,d:number)=>d>0?`${Math.round(100*n/d)} % `:'';
export function departmentPageLines(p:DepartmentPages):{label:string;value:string;detail:string}[]{
 return [
  {label:'Visites',value:String(p.dep_page_viewed),detail:`sur ${p.days} jours`},
  {label:'Clics sur « Voir la carte »',value:String(p.dep_map_clicked),detail:p.dep_page_viewed?`${share(p.dep_map_clicked,p.dep_page_viewed)}des visites`:'aucune visite sur la période'},
  {label:'Clics de clients déjà connectés',value:String(p.dep_map_clicked_client),detail:'comptés à part'},
  {label:'Essais commencés ensuite',value:String(p.dep_trial_started),detail:p.dep_map_clicked?`${share(p.dep_trial_started,p.dep_map_clicked)}des clics`:'aucun clic sur la période'},
 ];
}
