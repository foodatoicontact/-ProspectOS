import type {Metadata} from 'next';
import {SubscribeApp} from '../../src/ui/v2/billing/SubscribeApp';
// Choosing Solo, Pro or Équipe, monthly or annual (owner decision, 13 Dec. 2026). Signed in only; never indexed.
export const metadata:Metadata={title:{absolute:'Choisir mon offre | ProspectOS'},robots:{index:false,follow:false}};
export default function Page(){return <SubscribeApp/>}
