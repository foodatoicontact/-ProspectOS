// Owner request (28 Dec. 2026): back from the confirmation e-mail, the homepage stayed on screen for seven seconds and people thought it
// had failed. The words, who sees them, the ten seconds, « Réessayer », one single opening; a mere visitor sees nothing of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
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
 assert.match(view,/onClick=\{onRetry\}>\{copy\.retry\}/);assert.match(page,/onRetry=\{\(\)=>void retryOpening\(\)\} onSignIn=\{\(\)=>void signInAgain\(\)\}/);
});
test('one opening per session, a failure is never swallowed, an unread account is a failure',()=>{
 const fn=page.slice(page.indexOf('async function enterWorkspace('),page.indexOf('// Sends the confirmation e-mail again'));
 assert.match(fn,/const who=identity\.current\?\?t;if\(entering\.current===who\)return;entering\.current=who;/);
 assert.match(fn,/catch\{entering\.current='';setOpening\(o=>o&&\{\.\.\.o,failed:true\}\)\}/);assert.doesNotMatch(fn,/catch\{\/\*/);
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
