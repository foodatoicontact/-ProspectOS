// Self-Outreach (docs/SELF_OUTREACH.md, migration 035) adds a few exact fragments to app/page.tsx (import, flag state,
// legacy nav entry, panel, v2 account-menu entry, legacy page heading) and its own keys to src/i18n/{fr,en}.ts. Byte-identical pins written
// by other blocks (UI v2, WEB-2, Zero-Friction) compare those files with older baselines: they compare them WITHOUT these
// fragments, so each pin still proves its own scope. Removing anything else is impossible: after stripping, no Self-Outreach trace may remain.
const PAGE_FRAGMENTS=[
 "import {SelfOutreachPanel} from '../src/components/SelfOutreachPanel';\n",
 'const [soOn,setSoOn]=useState(false);',
 'setSoOn(acc.self_outreach_enabled===true);',
 ",...(mode==='live'&&soOn?[['outreach','✉',tr('nav.selfOutreach')]]:[])",
 " {view==='outreach'&&mode==='live'&&soOn&&project&&<SelfOutreachPanel key={`so-${projectId}`} projectId={projectId} api={api} locale={locale}/>}\n",
 // v2 shell: the account-menu entry (the screen itself is the legacy panel inside the shell, like Bêta Analytics).
 ",selfOutreach:mode==='live'&&soOn?()=>{setV2Nav(null);setView('outreach');setFromList(false)}:null",
 // Legacy page heading: the Self-Outreach title and subtitle instead of the overview's.
 "view==='outreach'?tr('so.pageTitle'):",
 "view==='outreach'?tr('so.pageSubtitle'):",
];
// Veille dédiée (migration 043, owner request 15 nov. 2026) is set aside the same way: its account state, the two v2
// account-menu entries and the two v2 screens — nothing in the legacy shell, nothing in the i18n files.
const DEDICATED_FRAGMENTS=[
 " // Veille dédiée (migration 043): set from the account answer; shown in the v2 shell only.\n const [dedicatedAccess,setDedicatedAccess]=useState({enabled:false,client:false,proposals:0,statements:0});\n",
 ";setDedicatedAccess({enabled:acc.dedicated_tracking?.enabled===true,client:acc.dedicated_tracking?.client===true,proposals:Number(acc.dedicated_tracking?.proposals)||0,statements:Number(acc.dedicated_tracking?.statements)||0})",
 // The sign-in notice (proposal to accept, statement to validate), passed to the shell.
 " notice={mode==='live'&&dedicatedAccess.client&&view!=='dedicated'&&<v2.DedicatedNotice proposals={dedicatedAccess.proposals} statements={dedicatedAccess.statements} onOpen={()=>{setV2Nav(null);setView('dedicated');setFromList(false)}}/>}",
 "dedicated:mode==='live'&&dedicatedAccess.client?()=>{setV2Nav(null);setView('dedicated');setFromList(false)}:null,dedicatedPending:dedicatedAccess.proposals+dedicatedAccess.statements,dedicatedAdmin:mode==='live'&&dedicatedAccess.enabled&&entitlementPlan==='INTERNAL'?()=>{setV2Nav(null);setView('dedicated-admin');setFromList(false)}:null,",
 "   :view==='dedicated'&&mode==='live'&&dedicatedAccess.client?<v2.DedicatedClient api={api} token={token}/>\n   :view==='dedicated-admin'&&mode==='live'&&dedicatedAccess.enabled&&entitlementPlan==='INTERNAL'?<v2.DedicatedAdmin api={api}/>\n",
];
// Owner decision (5 Dec. 2026, migration 067): prospecting e-mail is removed, so app/page.tsx no longer carries the
// Self-Outreach fragments above. The v2 account-menu fragment of the veille dédiée then closes the menu's props itself
// (« …:null}} » instead of « …:null,selfOutreach:… »): the same fragment is first stripped with its leading comma
// instead of its trailing one — both leave « onResetDemo:resetDemo}} », so every pin compares exactly the same baseline.
const LAST=DEDICATED_FRAGMENTS[3];
if(!LAST.startsWith('dedicated:')||!LAST.endsWith(':null,'))throw Error('the veille dédiée account-menu fragment moved');
DEDICATED_FRAGMENTS.splice(3,0,','+LAST.slice(0,-1));
// Programme partenaires (migration 052, owner request 25 nov. 2026) is set aside the same way: the flag and helper imports,
// the field state, the optional code sent with the sign-up, and the « Code partenaire » field of the sign-up card — all
// behind NEXT_PUBLIC_PARTNERS_ENABLED (off: the card and the sign-up call are exactly main's).
const PARTNER_FRAGMENTS=[
 "import {PARTNERS} from '../src/partners/flag.ts';\nimport {partnerSignupData} from '../src/partners/model.ts';\nimport {SignupCode} from '../src/partners/SignupCode';\n",
 "const [partnerCode,setPartnerCode]=useState('');",
 ",...(PARTNERS?partnerSignupData(partnerCode):{})",
 "{PARTNERS&&authView==='signup'&&<SignupCode value={partnerCode} onChange={setPartnerCode} locale={locale}/>}",
];
// The opening of the workspace (owner request, 28 Dec. 2026: words while it opens, « Réessayer », one opening, readings at the same time):
// each changed fragment of app/page.tsx with what it replaced, put back so every pin still compares its own baseline.
const OPENING_FRAGMENTS:[string,string][]=[
 ['catch{}}forgetHomeChoice();identity.current=null;',
  'catch{}}identity.current=null;'],
 ['{forgetHomeChoice();clearWorkspace();',
  '{clearWorkspace();'],
 [';if(mode===\'live\'&&projects.length)forgetHomeChoice()',
  ''],
 ['void targetSaved(project.id);setNotice(m);',
  'setNotice(m);'],
 ['import {NO_CHOICE,homeChoiceData,rememberedChoice,signupChoiceData,withoutHomeChoice,type HomeChoice} from \'../src/onboarding/home-zone.ts\';\n',
  ''],
 [',...signupChoiceData(window.location.search)',
  ''],
 ['homeChoice.current=rememberedChoice(session.user.user_metadata);',
  ''],
 ['import {holdsSession,linkCarriesSession,openingDelay,openingKind,type Opening} from \'../src/domain/opening\';\n',
  ''],
 ['// Owner request (28 Dec. 2026): what to show while a workspace opens, read before the auth client consumes the address. The session\'s\n// NAME in this browser is looked at, never its content (src/domain/opening.ts).\nconst storedNames=()=>{try{return Object.keys(window.localStorage)}catch{return []}};\nconst OPENING=typeof window===\'undefined\'?null:openingKind(window.location.href,storedNames());\nlet openingSeen=false;\n',
  ''],
 ['\n // The opening screen (homepage 2.0 only): from the first moment for someone who comes back with a session, until the workspace is there.\n const [opening,setOpening]=useState<Opening|null|undefined>(undefined);const entering=useRef(\'\'),attempt=useRef(0),homeChoice=useRef<HomeChoice>(NO_CHOICE),homeStarted=useRef(false);const v2Ready=useRef<Promise<V2Module|null>>(Promise.resolve(null));\n useEffect(()=>{const kind=openingSeen?openingKind(window.location.href,storedNames()):OPENING;setOpening(kind?{kind,failed:false,since:document.getElementById(\'ouverture\')?.hidden===false?0:performance.now()}:null);openingSeen=true},[]);\n useEffect(()=>{if(!opening||opening.failed)return;const id=window.setTimeout(()=>setOpening(o=>o&&{...o,failed:true}),openingDelay(opening.since,performance.now()));return()=>clearTimeout(id)},[opening]);\n useEffect(()=>{if(mode!==\'welcome\'){entering.current=\'\';setOpening(null)}},[mode]);\n // No session came: nothing to open (the homepage), unless this browser still holds one — then the network failed, and it is said.\n function noSessionYet(){attempt.current++;entering.current=\'\';setOpening(o=>o&&(linkCarriesSession(window.location.href)||holdsSession(storedNames()))?{...o,failed:true}:null)}\n async function retryOpening(){attempt.current++;entering.current=\'\';setOpening(o=>o&&{...o,failed:false,since:performance.now()});\n  const session=auth?(await auth.auth.getSession()).data.session:null;\n  if(session)await enterWorkspace(session.access_token);else if(linkCarriesSession(window.location.href))window.location.reload();else noSessionYet()}\n // The trade and the zone chosen on the homepage, kept with the account until a target is saved (src/onboarding/home-zone.ts).\n function keepHomeChoice(c:HomeChoice){const was=homeChoice.current;if(c.trade===was.trade&&c.zone===was.zone)return;homeChoice.current=c;void auth?.auth.updateUser({data:homeChoiceData(c)}).catch(()=>{})}\n // A saved target ends the quick start. With it the server wrote the criteria (076) and the companies of the trial (093): read again,\n // otherwise « Prospects » would still say that the project has no target.\n async function targetSaved(id:string){quickStartProject.current=null;setResumeProjectId(null);keepHomeChoice(NO_CHOICE);\n  const r=revision.current,who=identity.current;try{const rows=await api(\'projects\');if(who!==identity.current)return;setProjects(rows.map((p:any)=>({...p,criteria:projectCriteria(p.icps)})));if(r===revision.current)await loadProspects(id)}catch{/* read at the next opening */}}\n // Signed out, someone else, or one more project: these choices were for the first target of this account.\n function forgetHomeChoice(){homeChoice.current=NO_CHOICE;homeStarted.current=false;try{window.history.replaceState(window.history.state,\'\',withoutHomeChoice(window.location.href))}catch{/* history unavailable */}}\n // A way out of a session that never opens: the sign-in card at once (no call to wait for), and this session no longer opens by itself.\n function signInAgain(){attempt.current++;entering.current=identity.current??entering.current;setAuthView(\'login\');window.history.replaceState(window.history.state,\'\',`${window.location.pathname}${window.location.search}#connexion`);setOpening(null)}',
  ''],
 ['if(!session)noSessionYet()});return',
  '});return'],
 ['loadAccount(t=token){const who=identity.current;try{',
  'loadAccount(t=token){try{'],
 ['// Owner request (28 Dec. 2026): signed out, or someone else signed in, while it was read: nothing of it is shown.\n if(who&&identity.current!==who)return false;\n ',
  ''],
 ['void refreshUsage(t);return true\n }catch{return false}}',
  'await refreshUsage(t)\n }catch{}}'],
 ['await loadProspects(mapped[0].id,t)}return mapped.length}',
  'await loadProspects(mapped[0].id,t)}}'],
 [' // Owner request (28 Dec. 2026): the auth client announces the same session two or three times — one opening only; projects, account\n // and application read at the same time; a failure is said, with « Réessayer » (it used to be swallowed, the homepage staying there).\n',
  ''],
 ['const who=identity.current??t;if(entering.current===who)return;entering.current=who;const turn=++attempt.current;setOpening(o=>o??{kind:\'RESTORED\',failed:false,since:performance.now()});\n  void v2Ready.current.then(m=>m?.warmScreens());\n  try{const [known,read]=await Promise.all([loadProjects(t),loadAccount(t),HomeV2?v2Ready.current:null]);if(turn!==attempt.current)return;if(HomeV2&&!read&&!known)throw Error(\'ACCOUNT_UNREAD\');setMode(\'live\');',
  'try{await loadProjects(t);await loadAccount(t);setMode(\'live\');'],
 ['catch{if(turn!==attempt.current)return;entering.current=\'\';setOpening(o=>o&&{...o,failed:true})}}',
  'catch{/* the welcome screen stays: sign-in remains available */}}'],
 ['v2Ready.current=fetch(\'/api/public/ui-v2\'',
  'fetch(\'/api/public/ui-v2\''],
 ['if(!gone&&m)setV2(m);return m}).catch(()=>null)',
  'if(!gone&&m)setV2(m)}).catch(()=>{})'],
 ['remembered={homeChoice.current} resume={!!resumeProject&&!homeStarted.current} onForget={()=>keepHomeChoice(NO_CHOICE)} onStart={c=>{homeStarted.current=true;keepHomeChoice(c);',
  'onStart={()=>{'],
 ['   opening={opening} onRetry={()=>void retryOpening()} onSignIn={signInAgain}\n',
  ''],
];
export function withoutOpening(src:string):string{
 let out=src;for(const [now,before] of OPENING_FRAGMENTS)out=out.split(now).join(before);
 if(/openingKind|OPENING|setOpening|entering\.|v2Ready|noSessionYet|attempt\./.test(out))throw Error('an opening fragment outside the known ones');
 return out;
}
const I18N_KEYS=/^ '(?:nav\.selfOutreach|so\.[A-Za-z.]+)':.*\n/gm;
export function withoutSelfOutreach(src:string):string{
 let out=withoutOpening(src);
 for(const f of PARTNER_FRAGMENTS)out=out.split(f).join('');
 if(/PARTNERS|partnerCode|SignupCode|partnerSignupData/.test(out))throw Error('a programme partenaires fragment outside the known ones');
 for(const f of DEDICATED_FRAGMENTS)out=out.split(f).join('');
 if(/dedicatedAccess|DedicatedClient|DedicatedAdmin|DedicatedNotice|dedicated_tracking/.test(out))throw Error('a veille dédiée fragment outside the known ones');
 for(const f of PAGE_FRAGMENTS)out=out.split(f).join('');
 out=out.replace(I18N_KEYS,'');
 if(/SelfOutreach|selfOutreach|soOn|setSoOn|self_outreach|'so\./.test(out))throw Error('a Self-Outreach fragment outside the known ones');
 return out;
}
// The programme partenaires fragments alone (for pins that only cover the sign-up card, e.g. the welcome screen).
export function withoutPartners(src:string):string{
 let out=src;for(const f of PARTNER_FRAGMENTS)out=out.split(f).join('');
 if(/PARTNERS|partnerCode|SignupCode|partnerSignupData/.test(out))throw Error('a programme partenaires fragment outside the known ones');
 return out;
}
