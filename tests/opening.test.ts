// Owner request (28 Dec. 2026): back from the confirmation e-mail, the homepage stayed on screen for seven seconds and people thought it
// had failed. The words, who sees them, the ten seconds, « Réessayer », one single opening; a mere visitor sees nothing of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {OPENING_COPY,OPENING_LIMIT_MS,holdsSession,linkCarriesSession,openingDelay,openingKind} from '../src/domain/opening.ts';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const page=read('app/page.tsx'),view=read('src/ui/v2/home/Opening.tsx'),home=read('src/ui/v2/home/HomeV2.tsx');
const SITE='https://prospectos.example/',LINK=SITE+'?metier=mutuelle#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=signup',KEY='sb-abcdefgh-auth-token';

test('who sees it: the confirmation link, a kept session; never a visitor nor a refused link',()=>{
 assert.equal(openingKind(LINK,[]),'CONFIRMED');assert.equal(openingKind(LINK,[KEY]),'CONFIRMED');
 assert.equal(openingKind(SITE+'#access_token=a.b.c&type=magiclink',[]),'RESTORED');
 assert.equal(openingKind(SITE,[KEY]),'RESTORED');
 for(const names of [[],['prospectos-locale','prospectos-has-account'],[KEY+'-code-verifier'],['sb-provider']])assert.equal(openingKind(SITE,names),null,names.join());
 assert.equal(openingKind(SITE+'#error=access_denied&error_code=otp_expired',[]),null);assert.equal(openingKind(SITE+'?type=signup',[]),null,'no session, nothing to open');
 assert.equal(holdsSession([KEY]),true);assert.equal(linkCarriesSession(SITE+'#inscription'),false);
});
test('the words the owner gave, no long dash, both languages of the same shape',()=>{
 const fr=OPENING_COPY.fr;
 assert.equal(`${fr.wait.CONFIRMED.title} ${fr.wait.CONFIRMED.line}`,'Votre adresse est confirmée. Nous préparons votre espace…');
 assert.equal(fr.wait.RESTORED.title,'Ouverture de votre espace…');assert.equal(fr.retry,'Réessayer');
 assert.doesNotMatch(JSON.stringify(OPENING_COPY),/—|–/);
 const shape=(o:unknown):unknown=>o&&typeof o==='object'?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,shape(v)])):typeof o;
 assert.deepEqual(shape(OPENING_COPY.en),shape(fr));
});
test('ten seconds from the arrival, then the message and « Réessayer »',()=>{
 assert.equal(OPENING_LIMIT_MS,10_000);assert.equal(openingDelay(0,1_500),8_500);assert.equal(openingDelay(0,30_000),2_000);assert.equal(openingDelay(30_000,30_000),10_000);
 assert.match(page,/if\(!opening\|\|opening\.failed\)return;const id=window\.setTimeout\(\(\)=>setOpening\(o=>o&&\{\.\.\.o,failed:true\}\),openingDelay\(opening\.since,performance\.now\(\)\)\)/);
 assert.match(view,/onClick=\{onRetry\}>\{copy\.retry\}/);assert.match(page,/onRetry=\{\(\)=>void retryOpening\(\)\} onSignIn=\{signInAgain\}/);
});
test('one opening per session, a failure is never swallowed, an unread account is a failure',()=>{
 const fn=page.slice(page.indexOf('async function enterWorkspace('),page.indexOf('// Sends the confirmation e-mail again'));
 assert.match(fn,/const who=identity\.current\?\?t;if\(entering\.current===who\)return;entering\.current=who;const turn=\+\+attempt\.current;/);assert.doesNotMatch(fn,/catch\{\/\*/);
 assert.match(page,/void refreshUsage\(t\);return true\n \}catch\{return false\}\}/,'the counters are read afterwards, nobody waits for them');
 assert.match(page,/if\(!session\)noSessionYet\(\)\}\);return\(\)=>data\.subscription\.unsubscribe\(\)/,'no session: the homepage again');
});
test('the address and the session are looked at before the auth client consumes them',()=>{
 assert.ok(page.indexOf('const OPENING=')<page.indexOf('const auth=sbUrl')&&page.indexOf('const OPENING=')>0);
 assert.match(page,/const storedNames=\(\)=>\{try\{return Object\.keys\(window\.localStorage\)\}catch\{return \[\]\}\};/,'names only');
});
test('homepage 2.0: the screen replaces the page; the curtain is in the HTML, hidden, without a word a search engine could read',()=>{
 assert.match(home,/return opening\?<OpeningScreen /);assert.match(home,/<OpeningCurtain\/>\n  <div data-testid="home-v2">/);assert.match(home,/if\(opening===null\)dropCurtain\(\)/,'never before it is known that there is no session');
 const curtain=view.slice(view.indexOf('const INSIDE='),view.indexOf('// No session after all'));
 assert.match(curtain,/hidden suppressHydrationWarning dangerouslySetInnerHTML/,'a string for React: the script may write in it');
 assert.match(curtain,/pos-opening__title"><\/p><p class="pos-opening__line"><\/p>/,'no word in the HTML');assert.doesNotMatch(curtain,/OPENING_COPY|copy\./);
 const mark=/<svg.*<\/svg>/;assert.equal(mark.exec(view)![0],mark.exec(read('src/ui/v2/public/PublicSite.tsx'))![0],'the same mark as everywhere');
});
// The page's own functions, run with answers that arrive when the test says so.
const cutFn=(from:string,to:string)=>{const i=page.indexOf(from);assert.ok(i>0,from);return page.slice(i,page.indexOf(to,i))};
function opened({v2=true}={}){
 const answers:{projects:((n:number|Error)=>void)[];account:((ok:boolean)=>void)[]}={projects:[],account:[]};
 const said:string[]=[],state={mode:'welcome',opening:{kind:'RESTORED',failed:false,since:0} as null|{failed:boolean}};
 const code=stripTypeScriptTypes(cutFn(' function noSessionYet()',' async function retryOpening()')+cutFn(' function signInAgain()','\n')+cutFn(' async function enterWorkspace(','// Sends the confirmation e-mail again').replace(/\n \/\/[^\n]*$/,''));
 const box:Record<string,unknown>={identity:{current:'lea'},entering:{current:''},attempt:{current:0},confirmedShown:{current:false},v2Ready:{current:Promise.resolve(null)},HomeV2:v2?{}:null,AUTH_RETURN:null,performance:{now:()=>0},
  setOpening:(f:unknown)=>{state.opening=typeof f==='function'?f(state.opening):f as null},setMode:(m:string)=>{state.mode=m;said.push(m)},setAuthView:()=>{},setNotice:()=>{},tr:(k:string)=>k,resumePlanIntent:()=>{},linkCarriesSession:()=>false,holdsSession:()=>false,storedNames:()=>[],
  window:{location:{pathname:'/',search:'',href:SITE},history:{state:null,replaceState(){}}},
  loadProjects:()=>new Promise((ok,ko)=>answers.projects.push(n=>n instanceof Error?ko(n):ok(n))),loadAccount:()=>new Promise(ok=>answers.account.push(ok))};
 const run=Function(...Object.keys(box),code+';return {enterWorkspace,signInAgain,noSessionYet}')(...Object.values(box)) as {enterWorkspace:(t:string)=>Promise<void>;signInAgain:()=>void;noSessionYet:()=>void};
 return {...run,answers,state,said,retry:(t:string)=>{(box.attempt as {current:number}).current++;(box.entering as {current:string}).current='';state.opening={failed:false};return run.enterWorkspace(t)}};
}
const settle=()=>new Promise(r=>setTimeout(r,5));
test('the same session announced three times opens once',async()=>{
 const o=opened();void o.enterWorkspace('t');void o.enterWorkspace('t');void o.enterWorkspace('t');assert.equal(o.answers.projects.length,1);
 o.answers.projects[0]!(2);o.answers.account[0]!(true);await settle();assert.deepEqual(o.said,['live']);
});
test('« Réessayer »: the first attempt, late, neither opens nor fails the second one',async()=>{
 const o=opened();void o.enterWorkspace('t');await settle();void o.retry('t');await settle();assert.equal(o.answers.projects.length,2);
 o.answers.projects[0]!(0);o.answers.account[0]!(true);await settle();assert.equal(o.state.mode,'welcome','its projects were set aside: it would open an empty workspace');
 o.answers.projects[1]!(3);o.answers.account[1]!(true);await settle();assert.equal(o.state.mode,'live');
 const f=opened();void f.enterWorkspace('t');await settle();void f.retry('t');await settle();f.answers.projects[0]!(Error('réseau'));await settle();assert.equal(f.state.opening?.failed,false,'the second one is still running');
 f.answers.projects[1]!(Error('réseau'));await settle();assert.equal(f.state.opening?.failed,true);
});
test('« Me reconnecter »: the card at once, a late answer opens nothing, and the old session no longer opens by itself',async()=>{
 const o=opened();void o.enterWorkspace('t');await settle();o.signInAgain();assert.equal(o.state.opening,null);
 o.answers.projects[0]!(3);o.answers.account[0]!(true);await settle();assert.equal(o.state.mode,'welcome');
 void o.enterWorkspace('t');assert.equal(o.answers.projects.length,1);assert.equal(o.state.opening,null);
 const s=opened();void s.enterWorkspace('t');await settle();s.noSessionYet();s.answers.projects[0]!(3);s.answers.account[0]!(true);await settle();assert.equal(s.state.mode,'welcome','signed out meanwhile');
});
test('an account that cannot be read: a new customer is told, someone who already has projects gets in; the legacy screens as before',async()=>{
 const run=async(v2:boolean,projects:number)=>{const o=opened({v2});void o.enterWorkspace('t');o.answers.projects[0]!(projects);o.answers.account[0]!(false);await settle();return [o.state.mode,o.state.opening?.failed]};
 assert.deepEqual(await run(true,0),['welcome',true]);assert.deepEqual(await run(true,2),['live',false]);assert.deepEqual(await run(false,0),['live',false]);
 assert.match(page,/if\(who&&identity\.current!==who\)return false;\n lastAccount\.current=acc;/,'never the plan of the person before');
});
test('coming from another page of the site: the ten seconds start now, not when the site was opened',()=>{
 assert.match(page,/since:document\.getElementById\('ouverture'\)\?\.hidden===false\?0:performance\.now\(\)/);assert.match(view,/const CURTAIN='ouverture';/);
});
test('keyboard and screen readers: the page underneath is out of reach, the words are followed',()=>{
 assert.match(read('src/ui/v2/home/opening.css'),/\.pos-opening:not\(\[hidden\]\)~\*\{visibility:hidden\}/);assert.match(view,/if\(was\.current!==opening\.failed\)said\.current\?\.focus\(\)/);
 assert.match(view,/e\.hidden=false;say\(/,'shown, then filled: a live region that is already filled is not announced');
});
// The curtain's script, run as the browser runs it.
const built=()=>{const lines=view.slice(view.indexOf('const words='),view.indexOf('// Its inside is a string')).replace('export const CURTAIN_SCRIPT','const CURTAIN_SCRIPT');
 return Function('OPENING_COPY','SESSION_KEY','LOCALE_STORAGE_KEY','OPENING_LIMIT_MS','CURTAIN',lines+';return CURTAIN_SCRIPT')(OPENING_COPY,/^sb-.+-auth-token$/,'prospectos-locale',OPENING_LIMIT_MS,'ouverture') as string};
function browser(hash:string,store:Record<string,string>){
 const parts:Record<string,{textContent:string;hidden:boolean;firstChild?:{textContent:string;onclick:null|(()=>void)}}>={title:{textContent:'',hidden:false},line:{textContent:'',hidden:false},bar:{textContent:'',hidden:false},acts:{textContent:'',hidden:true,firstChild:{textContent:'',onclick:null}}};
 const box={hidden:true,isConnected:true,querySelector:(q:string)=>parts[q.replace('.pos-opening__','')]};let later:null|(()=>void)=null,after=0,reloads=0;
 const localStorage=Object.assign(Object.create({getItem(k:string){return (this as Record<string,string>)[k]??null}}),store);
 vm.runInNewContext(built(),{location:{hash,reload:()=>{reloads++}},localStorage,document:{getElementById:(i:string)=>i==='ouverture'?box:null},setTimeout:(f:()=>void,ms:number)=>{later=f;after=ms}});
 return {box,parts,wait:()=>after,limit:()=>later?.(),reloads:()=>reloads};
}
test('the curtain: shown at once with the right words, then its own « Réessayer » if the application never arrives',()=>{
 const c=browser(new URL(LINK).hash,{});assert.equal(c.box.hidden,false);assert.equal(c.parts.title!.textContent,'Votre adresse est confirmée.');assert.equal(c.parts.line!.textContent,'Nous préparons votre espace…');
 assert.equal(c.wait(),10_000);c.limit();assert.equal(c.parts.acts!.hidden,false);assert.equal(c.parts.bar!.hidden,true);assert.equal(c.parts.acts!.firstChild!.textContent,'Réessayer');
 assert.match(c.parts.line!.textContent,/^Votre espace tarde à s’ouvrir\./);c.parts.acts!.firstChild!.onclick!();assert.equal(c.reloads(),1);
 const r=browser('',{[KEY]:'{}'});assert.equal(r.parts.title!.textContent,'Ouverture de votre espace…');
 const en=browser('',{[KEY]:'{}','prospectos-locale':'en'});assert.equal(en.parts.title!.textContent,'Opening your workspace…');
 // Taken over by the application, or dropped: the limit does nothing.
 const gone=browser('',{[KEY]:'{}'});gone.box.isConnected=false;gone.limit();assert.equal(gone.parts.acts!.hidden,true);
});
test('a visitor: the curtain stays hidden and nothing is planned',()=>{
 for(const [hash,store] of [['',{}],['#inscription',{'prospectos-has-account':'1'}],['#error=access_denied&error_code=otp_expired',{}]] as const){const v=browser(hash,store);assert.equal(v.box.hidden,true);assert.equal(v.wait(),0)}
});
test('the account answers in one go: five independent readings asked together',()=>{
 const route=read('app/api/v1/[...path]/route.ts');
 assert.match(route,/const \[\{membership,organization\},entitlement,usageAnswer,billingAnswer,dedicated\]=await Promise\.all\(\[own,/);
});
