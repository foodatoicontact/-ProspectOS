// Monthly reminder for the owner (BOAMP reuse conditions, owner decision of 12 Dec. 2026): the DILA asks reusers of the
// BOAMP dataset to follow the update requests posted on its data.gouv.fr forum. The owner does it by hand; the cockpit shows
// the reminder during the first DILA_REMINDER_DAYS days of each month (Paris time), with the link (src/ui/v2/cockpit/DilaReminder.tsx).
export const DILA_FORUM_URL='https://www.data.gouv.fr/fr/datasets/boamp/#/discussions';
export const DILA_REMINDER_DAYS=7;
export function dilaReminderDue(now:Date=new Date()):boolean{
 const day=Number(new Intl.DateTimeFormat('fr-FR',{day:'numeric',timeZone:'Europe/Paris'}).format(now));
 return day>=1&&day<=DILA_REMINDER_DAYS;
}
