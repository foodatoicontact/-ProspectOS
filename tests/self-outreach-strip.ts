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
// « Mot de passe oublié » (owner decision, 23 Dec. 2026) is set aside the same way: the imports, the open/closed state, the link
// under the password of « Me connecter » and the request that replaces the form in the same card. The rest of the screen is main's.
const FORGOT_FRAGMENTS=[
 "import {ForgotPassword} from '../src/components/ForgotPassword';\nimport {PASSWORD_TEXTS} from '../src/domain/password-reset';\n",
 ";setForgot(false)",
 "\n // « Mot de passe oublié » (23 Dec. 2026): the request replaces the sign-in form in the same card (src/components/ForgotPassword.tsx).\n const [forgot,setForgot]=useState<false|'password'|'confirmation'>(false);",
 "forgot?<ForgotPassword locale={locale} kind={forgot} initialEmail={email} onBack={()=>switchAuthView('login')}/>:",
 "{authView==='login'&&auth&&<p className=\"forgot-link\"><button type=\"button\" className=\"text-button\" onClick={()=>{setNotice('');setForgot('password')}}>{PASSWORD_TEXTS[locale].link}</button></p>}",
];
function withoutForgot(src:string):string{
 // An expired confirmation link opens « Recevoir un nouveau lien » instead of a notice (owner decision, 23 Dec. 2026).
 let out=src.split("setAuthView('login');setForgot('confirmation');try{").join("setAuthView('login');setNotice(tr('auth.linkInvalid'));try{");
 for(const f of FORGOT_FRAGMENTS)out=out.split(f).join('');
 if(/ForgotPassword|setForgot|forgot-link|\bforgot\?|PASSWORD_TEXTS|password-reset/.test(out))throw Error('a « mot de passe oublié » fragment outside the known ones');
 return out;
}
const I18N_KEYS=/^ '(?:nav\.selfOutreach|so\.[A-Za-z.]+)':.*\n/gm;
export function withoutSelfOutreach(src:string):string{
 let out=withoutForgot(src);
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
 let out=withoutForgot(src);for(const f of PARTNER_FRAGMENTS)out=out.split(f).join('');
 if(/PARTNERS|partnerCode|SignupCode|partnerSignupData/.test(out))throw Error('a programme partenaires fragment outside the known ones');
 return out;
}
