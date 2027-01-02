// « On s'est rencontrés à Toulouse » (owner request, 2 Jan. 2027): the short form behind the QR code of an event.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {RENCONTRE_LIMITS,RENCONTRE_RULE,parseRencontre,rencontreMap,rencontreRow} from '../src/domain/rencontre.ts';
import {isRencontre,rencontreName} from '../src/domain/rencontre-origin.ts';
import {eventSummary,requestLabel,requestName} from '../src/cockpit/model.ts';
import {createThrottle} from '../src/domain/prospect-request.ts';
import {FOUNDER_SAME_AS} from '../src/domain/seo.ts';
import {robotsPolicy,sitemapEntries} from '../src/domain/seo.ts';
const root=join(import.meta.dirname,'..'),read=(f:string)=>readFileSync(join(root,f),'utf8');
const ok={first_name:' Léa ',activity:'Nettoyage de bureaux',email:'Lea@Exemple.test',phone:'',department:'31',consent:true,website:''};

test('what is asked: a first name, what they sell, an e-mail, a department; the phone is optional; the consent is not',()=>{
 const p=parseRencontre(ok);assert.ok(p.ok);
 assert.deepEqual(p.ok&&p.request,{firstName:'Léa',activity:'Nettoyage de bureaux',email:'lea@exemple.test',phone:'',department:{code:'31',name:'Haute-Garonne'}});
 const bad=(patch:object,error:string)=>assert.deepEqual(parseRencontre({...ok,...patch}),{ok:false,error});
 bad({first_name:' '},'FIRST_NAME_REQUIRED');bad({activity:'x'},'ACTIVITY_REQUIRED');bad({email:'lea@exemple'},'EMAIL_INVALID');bad({department:'999'},'DEPARTMENT_INVALID');
 bad({consent:'on'},'CONSENT_REQUIRED');bad({consent:undefined},'CONSENT_REQUIRED');
 for(const phone of ['06 00 00 00 00','+33 6 00 00 00 00','06.00.00.00.00'])assert.ok(parseRencontre({...ok,phone}).ok,phone);
 for(const phone of ['12','appelez-moi','06 00 00 00 00 ou mail'])bad({phone},'PHONE_INVALID');
 bad({website:'http://spam.invalid'},'SPAM');assert.deepEqual(parseRencontre(null),{ok:false,error:'INVALID_REQUEST'});
 // One line each, bounded: nothing typed can start another line in a notice.
 const long=parseRencontre({...ok,first_name:'L\né'.repeat(80),activity:'a\r\nb'.repeat(90)});assert.ok(long.ok);
 if(long.ok){assert.ok(long.request.firstName.length<=RENCONTRE_LIMITS.first_name&&!/[\r\n]/.test(long.request.firstName+long.request.activity))}
});

test('stored like a quote request, without a migration; the cockpit says « Rencontre » and the first name',()=>{
 const p=parseRencontre({...ok,phone:'06 00 00 00 00'});assert.ok(p.ok);if(!p.ok)return;
 const row=rencontreRow(p.request);
 assert.deepEqual(row,{p_kind:'WATCH',p_activity:'Nettoyage de bureaux',p_target:'',p_department:'31',p_email:'lea@exemple.test',p_company:'Rencontre : Léa',p_message:'Téléphone : 06 00 00 00 00'});
 assert.ok(row.p_company.length<=160&&row.p_message.length<=600,'the limits of the table (056)');
 assert.ok(isRencontre(row.p_company));assert.equal(rencontreName(row.p_company),'Léa');
 const item={kind:'WATCH' as const,company:row.p_company,activity:row.p_activity};
 assert.equal(requestLabel(item),'Rencontre');assert.equal(requestName(item),'Léa');
 assert.equal(requestLabel({kind:'WATCH',company:'Exemple SARL'}),'Veille dédiée');assert.equal(requestName({company:'',activity:'Compta'}),'Compta');
 assert.equal(eventSummary({id:1,kind:'WATCH_REQUEST',occurred_at:'2027-01-04T09:00:00Z',organization:null,organization_id:null,detail:{},source:{activity:row.p_activity,department:'31',company:row.p_company}} as never),
  'Rencontre : Léa — Nettoyage de bureaux · département 31');
 const screen=read('src/ui/v2/cockpit/CockpitPipeline.tsx');assert.match(screen,/\{requestLabel\(item\)\}/);assert.match(screen,/\{requestName\(item\)\}/);
});

test('a whole room behind one Wi-Fi: 60 an hour for one connection; the quote form keeps its 5',()=>{
 assert.deepEqual(RENCONTRE_RULE,{bucket:'rencontre',limit:60,windowSeconds:3600});
 const t=createThrottle({max:RENCONTRE_RULE.limit,windowMs:3600_000});let n=0;for(let i=0;i<80;i++)if(t('wifi',1000+i))n++;assert.equal(n,60);
 const route=read('app/api/public/rencontre/route.ts');
 assert.match(route,/createThrottle\(\{max:RENCONTRE_RULE\.limit,windowMs:RENCONTRE_RULE\.windowSeconds\*1000\}\)/);assert.match(route,/admin\.rpc\(fn,args\),RENCONTRE_RULE,ip,/);
 assert.match(read('app/api/public/demande-veille/route.ts'),/bucket:'watch_request',limit:5,windowSeconds:3600/);
});

test('the same protections as the quote form; the owner is told after each request, never with personal data; nothing goes to the person',()=>{
 const route=read('app/api/public/rencontre/route.ts');
 assert.match(route,/new URL\(origin\)\.host!==host\)return refused\(403/);assert.match(route,/if\(raw\.length>4000\)return refused\(413/);
 assert.match(route,/parsed\.error==='SPAM'\?done\(''\)/,'a robot is answered like a success, and nothing is stored');
 assert.ok(route.indexOf("rpc('submit_contact_request'")<route.indexOf("tellOwner('rencontre',")&&route.indexOf('if(error)return refused(503')<route.indexOf('after(()=>tellOwner('),'stored first');
 // 2 Jan. 2027: sent from src/server/request-notice.ts, whose recipient is a constant (tests/request-notice.test.ts).
 assert.doesNotMatch(route,/\$\{r\.(email|firstName|phone)|to:r\./);
 assert.equal((route.match(/tellOwner\(/g)??[]).length,1);assert.doesNotMatch(route,/\.send\(/);
});

test('never indexed, in no list of pages; the page says what the owner asked for, word for word',()=>{
 for(const f of ['app/rencontre/page.tsx','app/rencontre/merci/page.tsx'])assert.match(read(f),/robots:\{index:false,follow:false,googleBot:\{index:false,follow:false\}\}/,f);
 // Google must be able to open the page to read « noindex »: it is not closed in robots.txt.
 assert.ok(!robotsPolicy.disallow.some(p=>'/rencontre'.startsWith(p)));
 assert.ok(!sitemapEntries.some(e=>e.url.includes('rencontre')));for(const f of ['app/sitemap.ts','src/domain/seo-nav.ts','app/llms.txt/route.ts','app/llms-full.txt/route.ts'])assert.doesNotMatch(read(f),/rencontre/,f);
 const page=read('app/rencontre/page.tsx'),form=read('src/components/RencontreForm.tsx'),thanks=read('src/components/RencontreThanks.tsx');
 assert.match(page,/On s’est rencontrés à Toulouse<\/h1>/);assert.match(form,/Montrez-moi les entreprises à appeler/);assert.match(thanks,/Merci, je vous écris aujourd’hui\./);
 assert.match(form,/recontacter au sujet de ProspectOS\. Elles sont supprimées après 12 mois\. Pas de newsletter, pas de revente\./);
 assert.doesNotMatch(page+form+thanks,/—|–/,'no long dash');
 // A form sent before the script is there: a POST, never an address with what was typed.
 assert.match(form,/<form className="pos-request" method="post" action=\{action\}/);
 assert.match(read('app/confidentialite/page.tsx'),/<a href="\/rencontre">On s’est rencontrés<\/a> : votre prénom, ce que vous vendez, votre adresse email, votre téléphone si vous l’indiquez/);
});

test('after the form: the map of the department chosen, the Haute-Garonne when it has none; the founder’s own profile',()=>{
 assert.deepEqual(rencontreMap('31'),{href:'/?zone=31#carte',label:'Voir la carte de la Haute-Garonne'});
 assert.deepEqual(rencontreMap('81'),{href:'/?zone=81#carte',label:'Voir la carte du Tarn'});
 for(const code of ['971','2A','','999'])assert.equal(rencontreMap(code).href,'/?zone=31#carte',code);
 assert.equal(FOUNDER_SAME_AS[0],'https://www.linkedin.com/in/kevincardia');
});

test('light for a phone: the browser receives the form, not the lists nor the data of the site',()=>{
 const imports=[...read('src/components/RencontreForm.tsx').matchAll(/from '([^']+)'/g)].map(m=>m[1]);assert.deepEqual(imports,['react','./RencontreThanks']);
 assert.doesNotMatch(read('src/components/RencontreShell.tsx')+read('src/components/RencontreThanks.tsx'),/next\/link|use client/);
});
