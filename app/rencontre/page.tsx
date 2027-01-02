import type {Metadata} from 'next';
import {RencontreForm} from '../../src/components/RencontreForm';
import {RencontreShell} from '../../src/components/RencontreShell';
import {CREATIONS_DEPARTMENTS} from '../../src/domain/company-creations';
import {PROSPECT_REQUEST_TO} from '../../src/domain/prospect-request';
import {RENCONTRE_API,RENCONTRE_DEPARTMENT,RENCONTRE_LIMITS,rencontreMap} from '../../src/domain/rencontre';
import {FOUNDER_SAME_AS} from '../../src/domain/seo';

// The page behind the QR code of an event (owner request, 2 Jan. 2027; first used on 4 Jan. 2027). Static, never indexed, outside the
// sitemap and the menus. What is stored and how: src/domain/rencontre.ts, app/api/public/rencontre/route.ts.
export const metadata:Metadata={title:{absolute:'On s’est rencontrés à Toulouse | ProspectOS'},description:'Dites-moi ce que vous vendez, je vous montre les entreprises à appeler.',
 alternates:{canonical:'/rencontre'},robots:{index:false,follow:false,googleBot:{index:false,follow:false}}};
export default function Page(){
 return <RencontreShell><RencontreForm action={RENCONTRE_API} limits={RENCONTRE_LIMITS} department={RENCONTRE_DEPARTMENT} map={rencontreMap(RENCONTRE_DEPARTMENT)}
  linkedIn={FOUNDER_SAME_AS[0]!} contact={PROSPECT_REQUEST_TO} intro={<h1 className="pos-rencontre__title">On s’est rencontrés à Toulouse</h1>}
  departments={CREATIONS_DEPARTMENTS.map(d=><option key={d.code} value={d.code}>{d.name} ({d.code})</option>)}/></RencontreShell>;
}
