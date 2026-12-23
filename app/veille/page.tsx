import type {Metadata} from 'next';
import {tokensCss} from '../../src/ui/v2/tokens';
import {WatchApp} from '../../src/ui/v2/watch/WatchApp';
import '../../src/ui/v2/foundations.css';
// « Votre veille » (migration 090): the customer's own screen — subscribe, then the Monday lists. Never indexed.
export const metadata:Metadata={title:{absolute:'Votre veille | ProspectOS'},robots:{index:false,follow:false}};
export default function Page(){
 return <main className="pos-ui" style={{minHeight:'100vh',background:'var(--pos-bg)'}}>
  <style href="pos-ui-tokens" precedence="default">{tokensCss()}</style>
  <WatchApp/>
 </main>;
}
