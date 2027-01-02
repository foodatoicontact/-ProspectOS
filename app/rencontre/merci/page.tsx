import type {Metadata} from 'next';
import {RencontreShell} from '../../../src/components/RencontreShell';
import {RencontreThanks} from '../../../src/components/RencontreThanks';
import {RENCONTRE_DEPARTMENT,rencontreMap} from '../../../src/domain/rencontre';
import {FOUNDER_SAME_AS} from '../../../src/domain/seo';

// Only for a phone that sent the form before the page's script was there: the others see the same words in place.
export const metadata:Metadata={title:{absolute:'Merci | ProspectOS'},alternates:{canonical:'/rencontre'},robots:{index:false,follow:false,googleBot:{index:false,follow:false}}};
export default function Page(){
 return <RencontreShell><RencontreThanks map={rencontreMap(RENCONTRE_DEPARTMENT)} linkedIn={FOUNDER_SAME_AS[0]!}/></RencontreShell>;
}
