// Tournage de la vidéo démo (storyboard validé le 3 déc. 2026, demo/STORYBOARD.md).
// Image par image : chaque image est une vraie capture d'écran de l'appli de staging (Playwright, densité ×3 en vertical),
// aucune image retouchée, aucun chiffre saisi à la main. Les défilements sont découpés en pas de 1/30 s (une capture par
// pas), la frappe en une capture par caractère ; les attentes réseau (chargement, recherche, analyse) ne sont pas
// filmées et donnent une coupe franche. Chaque plan est écrit dans <sortie>/<plan>/ : des JPEG et frames.json (durée de
// chaque image). Le montage est fait par demo/montage.sh.
//
// Usage : DEMO_BASE_URL=… DEMO_SESSION_FILE=… [DEMO_SHARE=…] node demo/record.mjs <vertical|horizontal> <sortie>
//  - DEMO_SESSION_FILE : la session Supabase du compte de démonstration (JSON de /auth/v1/token), hors dépôt.
//  - DEMO_SHARE : le jeton de partage Vercel de l'aperçu (protection des déploiements), hors dépôt.
// Le seul écart avec la production : /api/public/ux-config renvoie la réponse de la production ({enabled:false}), pour que
// le bandeau de diagnostic « UX: … », propre aux aperçus, ne s'affiche pas. Rien d'autre n'est intercepté.
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');

const [format='vertical',out='demo-out']=process.argv.slice(2);
const BASE=(process.env.DEMO_BASE_URL??'').replace(/\/$/,'');
// Les pages publiques (plans 2 à 4 et 9) peuvent être filmées sur une autre adresse, la production : ce sont alors les
// chiffres que tout le monde voit (décision du propriétaire, 3 déc. 2026). Par défaut : DEMO_BASE_URL.
const PUBLIC=(process.env.DEMO_PUBLIC_URL??BASE).replace(/\/$/,'');
if(!BASE||!process.env.DEMO_SESSION_FILE)throw Error('DEMO_BASE_URL et DEMO_SESSION_FILE sont requis');
const SESSION=readFileSync(process.env.DEMO_SESSION_FILE,'utf8');
const STORAGE_KEY=process.env.DEMO_AUTH_STORAGE_KEY??'sb-ggilyurgopsjrpnvxovl-auth-token';
// Vertical : 360×580 (CSS) × 3 = 1080×1740, + 180 px de sous-titres = 1080×1920.
// Horizontal : 1280×640 × 1,5 = 1920×960, + 120 px de sous-titres = 1920×1080.
const LAYOUT=format==='horizontal'?{viewport:{width:1280,height:640},scale:1.5,mobile:false}:{viewport:{width:360,height:580},scale:3,mobile:true};
const ZONE=process.env.DEMO_ZONE??'occitanie',ZONE_LABEL=process.env.DEMO_ZONE_LABEL??'Occitanie';
const QUERY=process.env.DEMO_QUERY??'restaurant',PLACE=process.env.DEMO_PLACE??'Hérault',COMPANY=process.env.DEMO_COMPANY??'MHG';
const FPS=30;
// DEMO_SHOTS=07 (ex.) : ne refilmer que certains plans ; un plan seul ouvre sa fiche par l'onglet Prospects, hors champ.
const ONLY=(process.env.DEMO_SHOTS??'').split(',').map(s=>s.trim()).filter(Boolean);
const want=id=>!ONLY.length||ONLY.includes(id);

const wait=ms=>new Promise(r=>setTimeout(r,ms));
mkdirSync(out,{recursive:true});
const browser=await chromium.launch();
const ctx=await browser.newContext({viewport:LAYOUT.viewport,deviceScaleFactor:LAYOUT.scale,isMobile:LAYOUT.mobile,hasTouch:LAYOUT.mobile,
 locale:'fr-FR',timezoneId:'Europe/Paris',colorScheme:'light',reducedMotion:'reduce'});
// The demo session is given to the app's origin only (never to the public address, e.g. production).
await ctx.addInitScript(([k,s,o])=>{try{localStorage.setItem('pos-theme','light');if(location.origin===o)localStorage.setItem(k,s)}catch{}},[STORAGE_KEY,SESSION,new URL(BASE).origin]);
await ctx.route('**/api/public/ux-config',r=>r.fulfill({contentType:'application/json',headers:{'cache-control':'no-store'},body:'{"enabled":false,"environment":"production"}'}));
const page=await ctx.newPage();
if(process.env.DEMO_SHARE)await page.goto(`${BASE}/?_vercel_share=${process.env.DEMO_SHARE}`);

// One shot = a list of real screenshots, each shown for its own duration.
let shot=null;
function start(name){const dir=join(out,name);mkdirSync(dir,{recursive:true});shot={name,dir,frames:[]}}
async function snap(seconds){
 const file=`${String(shot.frames.length).padStart(5,'0')}.jpg`;
 await page.screenshot({path:join(shot.dir,file),type:'jpeg',quality:92,animations:'disabled',caret:'initial'});
 shot.frames.push({file,d:seconds});
}
const hold=s=>snap(s);
function stop(){
 const total=shot.frames.reduce((a,f)=>a+f.d,0);
 writeFileSync(join(shot.dir,'frames.json'),JSON.stringify({name:shot.name,width:LAYOUT.viewport.width*LAYOUT.scale,height:LAYOUT.viewport.height*LAYOUT.scale,frames:shot.frames},null,1));
 console.log(`plan ${shot.name} : ${shot.frames.length} images, ${total.toFixed(1)} s`);shot=null;
}
const ease=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
// A scroll: one real screenshot per 1/30 s step, eased.
async function scroll(y,seconds=1.4){
 const from=await page.evaluate(()=>window.scrollY);
 const to=await page.evaluate(y=>Math.max(0,Math.min(y,document.documentElement.scrollHeight-window.innerHeight)),y);
 const n=Math.max(2,Math.round(seconds*FPS));
 for(let i=1;i<=n;i++){await page.evaluate(v=>window.scrollTo(0,v),Math.round(from+(to-from)*ease(i/n)));await snap(1/FPS)}
}
async function typeIn(locator,text){await locator.click();for(const ch of text){await locator.press(ch===' '?'Space':ch).catch(()=>locator.pressSequentially(ch));await snap(0.07)}}
const topOf=sel=>page.locator(sel).first().evaluate(e=>e.getBoundingClientRect().top+window.scrollY);
const settle=async()=>{await page.waitForLoadState('networkidle').catch(()=>{});await page.evaluate(()=>document.fonts.ready);await wait(700)};
const go=async(url,base=BASE)=>{await page.goto(base+url,{waitUntil:'networkidle'});await settle()};
const cardOf=name=>page.locator('main *').filter({has:page.getByText(name,{exact:true})}).filter({has:page.getByRole('button',{name:/Ajouter au projet/})}).last();

// 2 — France entière
if(want('02')){
await go('/creations-entreprises',PUBLIC);
start('02-france');await hold(2.6);
await scroll(await topOf('text=Annonces de création,')-90,1.4);await hold(1.6);
await scroll(await topOf('text=Reprises de fonds,')-300,1.0);await hold(2.4);
stop();
}

// 3 — Choix de la zone (enchaîne sur le plan 2)
if(want('03')){
if(!want('02'))await go('/creations-entreprises',PUBLIC);
await page.evaluate(()=>window.scrollTo(0,0));
start('03-zone');
await scroll(await topOf('select')-170,1.0);await hold(0.8);
await page.locator('select').first().selectOption({label:ZONE_LABEL}).catch(()=>page.locator('select').first().selectOption(ZONE));
await hold(1.2);
await page.getByRole('button',{name:/Voir les chiffres/}).first().click();
await page.waitForURL(`**/creations-entreprises/${ZONE}`,{timeout:30000});await settle();
await hold(2.4);
stop();
}

// 4 — La région
if(want('04')){
if(!want('03'))await go(`/creations-entreprises/${ZONE}`,PUBLIC);
start('04-region');
await scroll(await topOf('text=Annonces de création,')-90,1.3);await hold(1.8);
await scroll(await topOf('text=Reprises de fonds,')-300,1.0);await hold(1.6);
const table=await page.locator('table').first().evaluate(e=>e.getBoundingClientRect().top+window.scrollY-110).catch(()=>null);
if(table!==null){await scroll(table,1.6);await hold(2.2)}
stop();
}

// 5 — Recherche → reprises dans un département (le BODACC est interrogé en direct)
let card=null;
if(want('05')){
await go('/app');await wait(1200);
await page.getByRole('button',{name:'Recherche'}).last().click();await settle();
start('05-recherche');await hold(1.6);
await typeIn(page.locator('input[name=query]'),QUERY);await hold(0.3);
await typeIn(page.locator('input[name=location]'),PLACE);await hold(0.4);
await page.locator('summary',{hasText:'Plus de réglages'}).click();await hold(0.4);
const source=page.locator('select').filter({hasText:'Reprises de commerces (BODACC)'});
await scroll(await source.evaluate(e=>e.getBoundingClientRect().top+window.scrollY-200),0.8);await hold(0.5);
await source.selectOption({label:'Reprises de commerces (BODACC)'});await hold(0.9);
await page.locator('select').filter({hasText:'Repreneurs'}).selectOption('buyer');await hold(0.8);
const launch=page.getByRole('button',{name:'Lancer la recherche'});
await scroll(await launch.evaluate(e=>e.getBoundingClientRect().top+window.scrollY-300),0.7);await hold(0.5);
await launch.click();await hold(0.4);
await page.getByText(/entreprises? trouvées?/).first().waitFor({timeout:120000});await settle();
await page.getByText(/entreprises? trouvées?/).first().evaluate(e=>window.scrollTo(0,e.getBoundingClientRect().top+window.scrollY-70));await wait(300);
// La liste de résultats passe vite (décision du propriétaire, 3 déc. 2026) : on lit le total, puis on va à l'entreprise choisie.
await hold(1.0);
card=cardOf(COMPANY);
await scroll(await card.evaluate(e=>e.getBoundingClientRect().top+window.scrollY-75),0.7);await hold(1.2);
stop();
}

// 6 — La fiche : le signal et sa source officielle datée (enchaîne sur le plan 5 : l'entreprise est ajoutée au projet)
if(want('06')&&card){
start('06-fiche');
await card.getByRole('button',{name:/Ajouter au projet/}).first().click();await hold(0.3);
await page.getByText('Signaux et contexte').first().waitFor({timeout:120000});await settle();await wait(1200);
await page.evaluate(()=>window.scrollTo(0,0));
await hold(1.6);
await scroll(await topOf('text=Signaux à revoir')-60,1.5);await hold(2.2);
// La personne vérifie le signal à sa source : c'est ce qui permet au message de s'appuyer dessus (angle « Pourquoi maintenant ? »).
const verify=page.getByRole('button',{name:'Vérifier',exact:true}).first();
await scroll(await verify.evaluate(e=>e.getBoundingClientRect().top+window.scrollY-300),0.6);await hold(0.6);
await verify.click();await hold(0.4);
await page.getByText('Signaux vérifiés',{exact:false}).first().waitFor({timeout:60000});await settle();
await page.evaluate(y=>window.scrollTo(0,y),await topOf('text=Ce qui compte dans l’INTENT vérifié')-150);await wait(300);
await hold(3.0);
stop();
}

// 7 — L'angle d'approche (le brouillon reste hors champ : écran 8 retiré, voir demo/STORYBOARD.md)
if(want('07')){
if(!want('06')){
 await go('/app');await wait(1200);
 await page.getByRole('button',{name:'Prospects'}).last().click();await settle();
 await page.getByText(COMPANY,{exact:true}).first().click();
 await page.getByText('Signaux et contexte').first().waitFor({timeout:60000});await settle();
 await page.evaluate(y=>window.scrollTo(0,y),await topOf('text=Ce qui compte dans l’INTENT vérifié').catch(()=>0)-150);await wait(400);
}
start('07-angle');
const prep=page.getByRole('button',{name:/Préparer le message|Régénérer/}).first();
await scroll(await prep.evaluate(e=>e.getBoundingClientRect().top+window.scrollY-360),1.6);await hold(0.9);
await prep.click();await hold(0.3);
const angle=page.locator('summary',{hasText:'Angle utilisé'}).first();
await angle.waitFor({timeout:120000});await settle();await wait(600);
// Le brouillon suit l'angle : le bloc « Message » est cadré pour que le brouillon reste sous la barre du bas (écran 8 retiré).
const frame=async()=>page.evaluate(()=>{const ta=document.querySelector('textarea.pos-pdraft');const nav=document.querySelector('.pos-bottomnav');
 const bottom=nav&&nav.getClientRects().length?nav.getBoundingClientRect().top:window.innerHeight;return ta.getBoundingClientRect().top+window.scrollY-bottom+2});
await page.evaluate(y=>window.scrollTo(0,y),await frame());await wait(300);
await hold(1.2);
await angle.click();await wait(400);
await scroll(await frame(),0.6);
await hold(4.4);
stop();
}

// 9 — La veille BODACC (page publique)
if(want('09')){await go('/veille-entreprises',PUBLIC);start('09-veille');await hold(4.0);stop()}

await browser.close();
