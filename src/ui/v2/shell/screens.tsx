// The screens of the signed-in application, asked for in one go by AppShell.tsx, never with the homepage itself (owner request,
// 27 Dec. 2026: 95 at least on a phone).
export {TodayV2} from '../today/TodayV2.tsx';
export {ProspectsV2} from '../prospects/ProspectsV2.tsx';
export {ContactSheet} from '../prospects/ContactSheet.tsx';
export {SearchV2} from '../search/SearchV2.tsx';
export {SearchNative} from '../search/SearchNative.tsx';
// « Importer mon entreprise » (docs/ICP_IMPORT.md), shown at the top of « Offre et cible ».
export {IcpImport} from '../../../components/IcpImport.tsx';
// « Appels d'offres ouverts » (docs/TENDERS.md), shown at the top of « Recherche » when TENDERS_ENABLED is on.
export {TendersPanel} from '../../../components/TendersPanel.tsx';
// « Partager une démo » (migration 042), under the prospect list; DemoClaim copies a shared project after sign-up.
export {DemoSharePanel,DemoClaim} from '../../../components/DemoSharePanel.tsx';
export {ActivityV2,ActionsNative,ActivityOverview} from '../activity/ActivityV2.tsx';
// Veille dédiée — suivi (migration 043): the client's space and the administrator's dashboard, behind DEDICATED_TRACKING_ENABLED.
export {DedicatedClient,DedicatedAdmin} from '../dedicated/Dedicated.tsx';
export {DedicatedNotice} from '../dedicated/DedicatedNotice.tsx';
// ProspectOS installable (migration 057): install invitation, notification offer and settings — signed-in app only.
export {PwaLayer} from '../pwa/PwaLayer.tsx';
// The notification centre (migration 044).
export {NotificationBell} from './NotificationBell.tsx';
// Product measurement (src/analytics/product-events.ts): anonymous usage events, production included; renders nothing.
export {ProductTracker} from './ProductTracker.tsx';
export {WelcomeOnce} from './WelcomeOnce.tsx';
// Fin d'essai (migration 062): the full screen, then the read-only bar.
export {TrialEnded} from './TrialEnded.tsx';
// « Votre cible » (PR C, C1): the client's site → its trade → the companies proposed, confirmed in plain words.
export {WatchSetup} from '../onboarding/WatchSetup.tsx';
export {DisplayNameField} from './DisplayNameField.tsx';
export {AccountDisplayName} from './AccountDisplayName.tsx';
export {AccountMorningDigest} from './AccountMorningDigest.tsx';
export {TargetScreen} from '../onboarding/TargetScreen.tsx';
// The trade chosen on the home page, first screen of a new account (owner decision, 23 Dec. 2026).
export {HomeTradeStart} from '../onboarding/HomeTradeStart.tsx';
export {AdvancedTarget} from '../onboarding/AdvancedTarget.tsx';
export {MorningDigestToggle} from '../today/MorningDigestToggle.tsx';
// « Confirmer l'entreprise » (migration 075): the official notices of the record, one-click confirmation, append-only journal.
export {NoticeConfirm} from '../prospects/NoticeConfirm.tsx';
export {WhyCallBlock} from '../prospects/WhyCallBlock.tsx';
// « /app#prospects »: the screen, the part of the account or the project the address asks for (owner request, 28 Dec. 2026).
export {OpenFromAddress} from './OpenFromAddress.tsx';
