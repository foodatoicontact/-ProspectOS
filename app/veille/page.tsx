import type {Metadata} from 'next';
import {WatchApp} from '../../src/ui/v2/watch/WatchApp';
// « Votre veille » (migration 095): the customer's own screen — subscribe, then the Monday lists. Never indexed.
export const metadata:Metadata={title:{absolute:'Votre veille | ProspectOS'},robots:{index:false,follow:false}};
export default function Page(){return <WatchApp/>}
