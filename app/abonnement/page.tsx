import type {Metadata} from 'next';
import {tokensCss} from '../../src/ui/v2/tokens';
import {SubscribeApp} from '../../src/ui/v2/billing/SubscribeApp';
import '../../src/ui/v2/foundations.css';
// Choosing Solo, Pro or Équipe, monthly or annual (owner decision, 13 Dec. 2026). Signed in only; never indexed.
export const metadata:Metadata={title:{absolute:'Choisir mon offre | ProspectOS'},robots:{index:false,follow:false}};
export default function Page(){
 return <main className="pos-ui" style={{minHeight:'100vh',background:'var(--pos-bg)'}}>
  <style href="pos-ui-tokens" precedence="default">{tokensCss()}</style>
  <SubscribeApp/>
 </main>;
}
