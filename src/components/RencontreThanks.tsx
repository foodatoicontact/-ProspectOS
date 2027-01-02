// After the form of /rencontre: what happens next, the map of their department, and how to find the owner again.
export function RencontreThanks({map,linkedIn}:{map:{href:string;label:string};linkedIn:string}){
 return <div className="pos-rencontre__thanks" role="status">
  <h1 className="pos-rencontre__title">Merci, je vous écris aujourd’hui.</h1>
  <a className="pos-pbtn pos-pbtn--primary pos-pbtn--lg" href={map.href}>{map.label}</a>
  <a className="pos-pbtn pos-pbtn--secondary pos-pbtn--lg" href={linkedIn} rel="me noopener">Mon profil LinkedIn</a>
 </div>;
}
