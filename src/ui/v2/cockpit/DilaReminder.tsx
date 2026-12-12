'use client';
// « Vérifier les demandes de mise à jour de la DILA » — the owner's monthly reminder (src/cockpit/dila-reminder.ts).
import {dilaReminderDue,DILA_FORUM_URL} from '../../../cockpit/dila-reminder.ts';
export function DilaReminder({now}:{now?:Date}){
 if(!dilaReminderDue(now))return null;
 return <div className="pos-ded" data-testid="cockpit-dila-reminder" style={{paddingBottom:0}}>
  <p className="pos-ded__note" role="note">Rappel du mois : <a href={DILA_FORUM_URL} target="_blank" rel="noopener noreferrer">Vérifier les demandes de mise à jour de la DILA</a> (jeu de données BOAMP sur data.gouv.fr).</p>
 </div>;
}
