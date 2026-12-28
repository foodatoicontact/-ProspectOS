// One-shot requests to « Votre cible » (WatchSetup.tsx), made from another screen before it is drawn: apart, so that asking does
// not load the screen.
// Owner decision (6 Dec. 2026): « Voir mes entreprises » on the empty « Aujourd'hui » opens this screen straight on the website
// field: the next WatchSetup to mount focuses the field, then forgets it.
let site=false;
export function requestSiteFocus(){site=true}
export function takeSiteFocus():boolean{const asked=site;site=false;return asked}
// Owner request (27 Dec. 2026): « Agrandir ma zone » (the empty « Aujourd'hui ») opens the saved target on « Ajouter un département ».
let widen=false;
export function requestWiden(){widen=true}
export function takeWiden():boolean{const asked=widen;widen=false;return asked}
