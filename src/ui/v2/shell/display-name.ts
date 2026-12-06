// « Nom affiché » (owner decision, 6 Dec. 2026): the name the member chose in the settings, used first for the avatar's
// initials; empty → the initials of the sign-in email, as before. Stored in the member's own auth profile
// (user_metadata.display_name, written by the member through Supabase Auth — no table, no migration) and read back from the
// session's access token, which carries user_metadata. Display only: it never decides anything and is never sent elsewhere.
export const DISPLAY_NAME_MAX=60;
export function cleanDisplayName(v:unknown):string{
 return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,DISPLAY_NAME_MAX):'';
}
export function displayNameFromToken(token:string|null|undefined):string{
 const part=String(token??'').split('.')[1];if(!part)return '';
 try{
  const b64=part.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(part.length/4)*4,'=');
  const json=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)))) as {user_metadata?:{display_name?:unknown}};
  return cleanDisplayName(json.user_metadata?.display_name);
 }catch{return ''}
}
// Two initials: the display name when there is one, else the sign-in email (the former behaviour).
export function avatarInitials(displayName:string|null|undefined,email:string):string{
 const source=cleanDisplayName(displayName)||email;
 return source.split(/[\s@._-]+/).filter(Boolean).slice(0,2).map(x=>x[0]!.toUpperCase()).join('')||'?';
}
