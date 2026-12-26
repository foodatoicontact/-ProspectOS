// Morning recap email (migration 040, src/digest): off unless flag + secret + SMTP; a signed one-click unsubscribe that
// nobody can forge; one email only when there is something new, listing signals with their source and never a person's
// data; a failed send is never recorded as sent; the cron, the account route and the Today toggle are wired as designed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {digestEmail,digestSecret,morningDigestAvailable,parisDayStart,unsubscribeToken,unsubscribeUrl,verifyUnsubscribe,MAX_SIGNALS_IN_EMAIL,type DigestSignal} from '../src/digest/morning.ts';
import {runMorningDigest,withAddressFlags,withLeads} from '../src/digest/send.ts';
import {MockTransport,smtpTransportFrom,type SendResult} from '../src/mail/transport.ts';

const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const SECRET='s'.repeat(40);
const USER='3f2b6c1e-8a4d-4f7e-9b21-6c0d5e4a7b19';
const SMTP={OUTREACH_SMTP_HOST:'smtp.example',OUTREACH_SMTP_USER:'u',OUTREACH_SMTP_PASSWORD:'p',OUTREACH_FROM_EMAIL:'contact@prospectos.fr'};
const sig=(o:Partial<DigestSignal>={}):DigestSignal=>({project_name:'Agences web',prospect_name:'Boulangerie Durand',signal_type:'acquisition',title:'Vente et cession — BOULANGERIE DURAND',
 excerpt:'Achat d’un fonds de commerce de boulangerie',source_url:'https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:A1',published_at:'2026-10-29T00:00:00.000Z',...o});

test('availability — flag, a 32+ character secret and a complete SMTP configuration, all three',()=>{
 assert.equal(morningDigestAvailable({}),false);
 assert.equal(morningDigestAvailable({MORNING_DIGEST_ENABLED:'true',MORNING_DIGEST_SECRET:SECRET}),false,'no SMTP');
 assert.equal(morningDigestAvailable({MORNING_DIGEST_ENABLED:'true',MORNING_DIGEST_SECRET:'short',...SMTP}),false,'weak secret');
 assert.equal(morningDigestAvailable({MORNING_DIGEST_SECRET:SECRET,...SMTP}),false,'flag off');
 assert.equal(morningDigestAvailable({MORNING_DIGEST_ENABLED:'true',MORNING_DIGEST_SECRET:SECRET,...SMTP}),true);
 assert.equal(digestSecret({MORNING_DIGEST_SECRET:'x'.repeat(31)}),null);
});

test('unsubscribe link — signed per user, verified in constant time, never forgeable or transferable',()=>{
 const t=unsubscribeToken(SECRET,USER);
 assert.match(t,/^[A-Za-z0-9_-]{32}$/);
 assert.equal(verifyUnsubscribe(SECRET,USER,t),USER);
 assert.equal(verifyUnsubscribe(SECRET,USER.toUpperCase(),t),USER,'case of the id does not matter');
 assert.equal(verifyUnsubscribe(SECRET,'00000000-0000-4000-8000-000000000001',t),null,'another user');
 assert.equal(verifyUnsubscribe('t'.repeat(40),USER,t),null,'another secret');
 assert.equal(verifyUnsubscribe(null,USER,t),null,'no secret, no unsubscribe link');
 assert.equal(verifyUnsubscribe(SECRET,'not-a-uuid',t),null);
 assert.equal(verifyUnsubscribe(SECRET,USER,t.slice(0,31)+(t.endsWith('A')?'B':'A')),null);
 assert.equal(unsubscribeUrl('https://prospectos.fr',SECRET,USER),`https://prospectos.fr/api/public/recap/desabonnement?u=${USER}&t=${t}`);
});

test('day boundary — midnight in Paris, winter and summer time',()=>{
 assert.equal(parisDayStart(new Date('2026-11-02T06:41:00Z')).toISOString(),'2026-11-01T23:00:00.000Z');
 assert.equal(parisDayStart(new Date('2026-07-15T05:00:00Z')).toISOString(),'2026-07-14T22:00:00.000Z');
 assert.equal(parisDayStart(new Date('2026-11-01T23:30:00Z')).toISOString(),'2026-11-01T23:00:00.000Z');
});

test('email — only when something is new; each signal with its source; single-line subject; the unsubscribe link',()=>{
 const o={siteUrl:'https://prospectos.fr',unsubscribe:'https://prospectos.fr/api/public/recap/desabonnement?u=x&t=y',contact:'contact@prospectos.fr'};
 assert.equal(digestEmail([],o),null,'nothing new: no email');
 assert.equal(digestEmail([sig({source_url:'javascript:alert(1)'})],o),null,'no usable source: no email');
 const m=digestEmail([sig(),sig({prospect_name:'Garage\r\nBcc: x@evil.example',signal_type:'leadership_change',title:'Nouveau gérant',excerpt:'Nouveau gérant',published_at:null})],o)!;
 // Owner decision (22 Dec. 2026): no internal word (« signal »), companies counted, no raw quote of the notice. Nothing here is
 // confirmed: the subject says « à regarder », never « à appeler ».
 assert.equal(m.subject,'2 entreprises à regarder aujourd’hui');
 assert.match(m.text,/1\. Boulangerie Durand · Vente ou reprise d’un fonds\n   Voir l’annonce : https:\/\/www\.bodacc\.fr\//);
 assert.match(m.text,/2\. Garage Bcc: x@evil\.example · Nouveau gérant\n   Voir l’annonce : /,'one line per value, no header injection');
 assert.match(m.text,/ouvrez l’annonce avant d’appeler/);
 assert.doesNotMatch(m.subject+m.text,/signa|«\u00a0?Achat|rien n’est validé/i);
 assert.match(m.text,/Ne plus le recevoir, en un clic : https:\/\/prospectos\.fr\/api\/public\/recap\/desabonnement\?u=x&t=y/);
 assert.equal(digestEmail([sig()],o)!.subject,'1 entreprise à regarder aujourd’hui');
 const many=digestEmail(Array.from({length:MAX_SIGNALS_IN_EMAIL+3},(_,i)=>sig({prospect_name:`Entreprise ${i}`})),o)!;
 assert.match(many.text,/Et 3 autres dans ProspectOS\./);
 assert.equal(m.text.split('\n').at(-1),'ProspectOS · contact@prospectos.fr');
});

test('recap in three lines (owner, 22 Dec. 2026) — companies to call first and alone in the subject, said once, never a flagged address',async()=>{
 const o={siteUrl:'https://prospectos.fr',unsubscribe:'https://prospectos.fr/u',contact:'contact@prospectos.fr'};
 const url=(n:number)=>`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B20260000000${n}`;
 const one=(n:number,name:string,x:Partial<DigestSignal>={})=>sig({signal_id:`s${n}`,prospect_name:name,title:`Création d’entreprise publiée au BODACC — ${name}`,source_url:url(n),published_at:'2026-12-20T00:00:00Z',...x});
 const signals=[one(1,'EN ATTENTE'),one(2,'CREEE SAS'),one(3,'REPRENEUR'),one(4,'CREEE SAS'),one(5,'BOITE AUX LETTRES',{address_flag:'DOMICILIATION'}),one(6,'VENDEUR')];
 const facts=async()=>Object.fromEntries([['s2','CREATION'],['s3','REPRISE'],['s4','CREATION'],['s5','CREATION'],['s6','CEDANT']].map(([k,event])=>[k,{naf:null,trade_key:'securite-incendie',verified_at:'2026-12-21T05:00:00Z',event}]));
 const m=digestEmail(await withLeads(facts,signals,new Date('2026-12-26T06:41:00Z')),o)!;
 assert.equal(m.subject,'2 entreprises à appeler aujourd’hui');
 const lines=m.text.split('\n');
 assert.equal(lines[2],'Voici les 2 entreprises à appeler aujourd’hui, et pourquoi maintenant.');
 assert.equal(lines[4],'1. CREEE SAS · Création d’entreprise · il y a 6 jours');
 assert.match(lines[5]!,/^ {3}Elle vient d’être créée/);assert.equal(lines[6],`   Voir l’annonce : ${url(2)}`);assert.equal(lines[7],'');
 assert.match(lines[8]!,/^2\. REPRENEUR · Reprise d’un fonds de commerce · il y a 6 jours$/);
 assert.match(m.text,/À regarder ensuite : ouvrez l’annonce avant d’appeler\.\n\n3\. EN ATTENTE · Création d’entreprise · il y a 6 jours\n {3}Voir l’annonce/,'not confirmed: no reason to call is given');
 assert.equal((m.text.match(/CREEE SAS/g)??[]).length,1,'a company announced twice is said once');
 assert.ok(m.text.indexOf('BOITE AUX LETTRES')>m.text.indexOf('À regarder ensuite'));assert.ok(m.text.indexOf('VENDEUR')>m.text.indexOf('À regarder ensuite'),'a seller is not a company to call');
 // Two projects: each company says which one. A failed reading: nothing is « à appeler ».
 assert.match(digestEmail([one(1,'A'),one(2,'B',{project_name:'Autre'})],o)!.text,/1\. A \(Agences web\)[\s\S]*2\. B \(Autre\)/);
 assert.match(digestEmail(await withLeads(async()=>{throw Error('down')},signals,new Date('2026-12-26T06:41:00Z')),o)!.subject,/^5 entreprises à regarder/);
});

test('recap — what is not confirmed is never « à appeler »; one company is one line; plain words only',async()=>{
 const o={siteUrl:'https://prospectos.fr',unsubscribe:'https://prospectos.fr/u',contact:'contact@prospectos.fr'};
 const NOW=new Date('2026-12-26T06:41:00Z');
 const url=(n:number)=>`https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B2026${String(n).padStart(9,'0')}`;
 const one=(n:number,name:string,x:Partial<DigestSignal>={})=>sig({signal_id:`s${n}`,prospect_name:name,title:`Transfert de siège publié au BODACC — ${name}`,source_url:url(n),published_at:'2026-12-20T00:00:00Z',...x});
 const fact=(event?:string)=>({naf:null,trade_key:'securite-incendie',verified_at:'2026-12-21T05:00:00Z',...(event?{event}:{})});
 const mail=async(signals:DigestSignal[],events:Record<string,string|undefined>)=>digestEmail(await withLeads(async()=>Object.fromEntries(signals.map(s=>[s.signal_id!,fact(events[s.signal_id!])])),signals,NOW),o)!;
 // Owner's rule: a move whose places are read but that nobody confirmed is looked at, not called.
 const move={status:'FOUND' as const,former:{commune:'Drancy',postal_code:'93700',department:'93'},new:{commune:'Serris',postal_code:'77700',department:'77'}};
 const moved=await mail([one(1,'DEPLACEE SAS',{move})],{});
 assert.equal(moved.subject,'1 entreprise à regarder aujourd’hui');assert.match(moved.text,/A transféré son siège de Drancy \(93\) à Serris \(77\)/);assert.doesNotMatch(moved.text,/à appeler aujourd/);
 assert.equal((await mail([one(1,'DEPLACEE SAS',{move})],{s1:'TRANSFERT'})).subject,'1 entreprise à appeler aujourd’hui');
 // One company followed in two projects: one line, both projects named, counted once. Two companies of the same name: two lines.
 const twice=await mail([one(1,'ACME',{company_key:'320000001'}),one(2,'ACME',{company_key:'320000001',project_name:'Autre'})],{s1:'CREATION',s2:'CREATION'});
 assert.equal(twice.subject,'1 entreprise à appeler aujourd’hui');assert.match(twice.text,/1\. ACME \(Agences web, Autre\) · /);assert.equal((twice.text.match(/ACME/g)??[]).length,1);
 assert.equal((await mail([one(1,'LE FOURNIL',{company_key:'320000001'}),one(2,'LE FOURNIL',{company_key:'320000002'})],{s1:'CREATION',s2:'CREATION'})).subject,'2 entreprises à appeler aujourd’hui');
 // An address that receives many companies: its own sentence, a creation never said to have a « nouvelle » address.
 const boxed=await mail([one(1,'BOITE',{address_flag:'DOMICILIATION'})],{s1:'CREATION'});
 assert.match(boxed.text,/ {3}Son adresse accueille beaucoup d’entreprises : probablement une domiciliation\./);
 assert.match((await mail([one(1,'BOITE',{address_flag:'DOMICILIATION',move})],{s1:'TRANSFERT'})).text,/ {3}Sa nouvelle adresse accueille/);
 // The addresses could not be read: nobody is « à appeler ».
 const unread=await withAddressFlags(async()=>{throw Error('down')},[one(1,'A')]);
 assert.equal((await mail(unread,{s1:'CREATION'})).subject,'1 entreprise à regarder aujourd’hui');
 assert.equal((await mail(await withAddressFlags(async()=>({}),[one(1,'A')]),{s1:'CREATION'})).subject,'1 entreprise à appeler aujourd’hui');
 // The register's empty words and a web page's title (it may name a person) become the kind of news.
 const words=digestEmail([one(1,'A',{signal_type:'leadership_change',title:'Modifications diverses — A'}),one(2,'B',{signal_type:'leadership_change',title:'Mme Exemple prend la tête de B',source_url:'https://presse.example/b'}),
  one(3,'C',{signal_type:'acquisition',title:'Ventes et cessions — C'}),one(4,'D',{title:'Transfert du siège social (BODACC B) — D'})],o)!.text;
 assert.match(words,/1\. A · Changement de dirigeant\n/);assert.match(words,/2\. B · Changement de dirigeant\n {3}Voir la source : https:\/\/presse\.example\/b/);assert.doesNotMatch(words,/Exemple|Modifications diverses|Ventes et cessions|BODACC/);
 assert.match(words,/3\. C · Vente ou reprise d’un fonds\n/);assert.match(words,/4\. D · Transfert du siège social\n/);
 // More than the e-mail shows: those to call come first, the subject counts them all, the end says which are left.
 const n=MAX_SIGNALS_IN_EMAIL,list=(call:number,look:number)=>[...Array.from({length:look},(_,i)=>one(100+i,`REGARDER ${i}`)),...Array.from({length:call},(_,i)=>one(200+i,`APPELER ${i}`))];
 const ev=(call:number)=>Object.fromEntries(Array.from({length:call},(_,i)=>[`s${200+i}`,'CREATION']));
 const a=await mail(list(n+3,2),ev(n+3));
 assert.equal(a.subject,`${n+3} entreprises à appeler aujourd’hui`);assert.match(a.text,new RegExp(`Voici ${n} des ${n+3} entreprises à appeler aujourd’hui`));assert.doesNotMatch(a.text,/REGARDER/);
 assert.match(a.text,/Et 3 autres à appeler et 2 autres à regarder dans ProspectOS\./);
 const b=await mail(list(n,1),ev(n));assert.match(b.text,new RegExp(`Voici les ${n} entreprises`));assert.match(b.text,/Et 1 autre à regarder dans ProspectOS\./);
});

// A fake database: the claimed subscribers, the signals per user, every call recorded.
function fakeDb(claimed:Array<{user_id:string;email:string}>,signals:Record<string,DigestSignal[]>){
 const calls:Array<[string,Record<string,unknown>]>=[];
 const rpc=async(name:string,args:Record<string,unknown>)=>{calls.push([name,args]);
  if(name==='claim_morning_digests')return claimed.map(c=>({...c,since:'2026-10-31T06:41:00Z',claimed_at:'2026-11-01T06:41:00Z'}));
  if(name==='morning_digest_signals')return signals[args.p_user as string]??[];
  return true};
 return {rpc,calls};
}
const A='00000000-0000-4000-8000-0000000000a1',B='00000000-0000-4000-8000-0000000000b1',C='00000000-0000-4000-8000-0000000000c1';
const deps=(rpc:ReturnType<typeof fakeDb>['rpc'],t:MockTransport)=>({rpc,transport:async()=>t,secret:SECRET,siteUrl:'https://prospectos.fr',contact:'contact@prospectos.fr',messageDomain:'prospectos.fr',now:()=>new Date('2026-11-01T06:41:00Z')});

test('batch — sends to whoever has news, marks the others checked, never marks a failed send as sent',async()=>{
 const db=fakeDb([{user_id:A,email:'a@client.fr'},{user_id:B,email:'b@client.fr'},{user_id:C,email:'c@client.fr'}],{[A]:[sig()],[C]:[sig()]});
 const t=new MockTransport([{kind:'SENT',providerMessageId:'1'},{kind:'RETRY',code:'SMTP_421',retryAfterSeconds:900}]);
 const s=await runMorningDigest(deps(db.rpc,t));
 assert.deepEqual(s,{claimed:3,sent:1,nothing_new:1,failed:1,stopped:null});
 assert.deepEqual(db.calls[0],['claim_morning_digests',{p_limit:50,p_day_start:'2026-10-31T23:00:00.000Z'}]);
 const marks=db.calls.filter(c=>c[0]==='mark_morning_digest').map(c=>[c[1].p_user,c[1].p_sent]);
 assert.deepEqual(marks,[[A,true],[B,false]],'C (failed) is not marked: its signals come back tomorrow');
 assert.equal(t.sent.length,1);assert.equal(t.sent[0]!.to,'a@client.fr');
 assert.equal(t.sent[0]!.unsubscribeUrl,unsubscribeUrl('https://prospectos.fr',SECRET,A));
 assert.match(t.sent[0]!.messageId,/^<recap-[0-9a-f-]{36}@prospectos\.fr>$/);
});

test('batch — an SMTP authorization problem stops at once; nobody claimed means no transport opened',async()=>{
 const db=fakeDb([{user_id:A,email:'a@client.fr'},{user_id:B,email:'b@client.fr'}],{[A]:[sig()],[B]:[sig()]});
 const t=new MockTransport([{kind:'AUTH',code:'SMTP_AUTH'} as SendResult]);
 const s=await runMorningDigest(deps(db.rpc,t));
 assert.equal(s.stopped,'SMTP_AUTH');assert.equal(s.failed,1);assert.equal(s.sent,0);
 let opened=false;const empty=fakeDb([],{});
 const none=await runMorningDigest({...deps(empty.rpc,t),transport:async()=>{opened=true;return t}});
 assert.deepEqual(none,{claimed:0,sent:0,nothing_new:0,failed:0,stopped:null});assert.equal(opened,false);
});

test('transport — the one-click unsubscribe header is added only for a valid https link',async()=>{
 let seen:any;
 const nm={createTransport:()=>({sendMail:async(m:any)=>{seen=m;return {messageId:'x',accepted:['a']}},close:()=>{}})};
 const t=smtpTransportFrom({host:'h',port:465,secure:true,user:'u',password:'p',fromEmail:'contact@prospectos.fr',fromName:'ProspectOS'},nm);
 await t.send({to:'a@b.fr',subject:'s',text:'t',messageId:'<m@x>',unsubscribeUrl:'https://prospectos.fr/api/public/recap/desabonnement?u=1&t=2'});
 assert.equal(seen.headers['List-Unsubscribe'],'<https://prospectos.fr/api/public/recap/desabonnement?u=1&t=2>, <mailto:contact@prospectos.fr?subject=STOP>');
 assert.equal(seen.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click');
 await t.send({to:'a@b.fr',subject:'s',text:'t',messageId:'<m@x>',unsubscribeUrl:'http://evil>, <x'});
 assert.deepEqual(seen.headers,{'List-Unsubscribe':'<mailto:contact@prospectos.fr?subject=STOP>'});
});

test('wiring — cron guarded and gated, account route, unsubscribe page, Today toggle, privacy policy',()=>{
 const cron=read('app/api/cron/morning-digest/route.ts');
 assert.match(cron,/cronAuthorized\(request\.headers\.get\('authorization'\),process\.env\.CRON_SECRET\)/);
 assert.match(cron,/if\(!morningDigestAvailable\(process\.env\)\|\|!secret\|\|!cfg\)return json\(\{skipped:'MORNING_DIGEST_DISABLED'\}\);/);
 const vercel=JSON.parse(read('vercel.json'));
 assert.deepEqual(vercel.crons.filter((c:any)=>c.path==='/api/cron/morning-digest'),[{path:'/api/cron/morning-digest',schedule:'41 6 * * *'}],'once a day, after the 5:17 monitoring');
 assert.match(read('app/api/v1/[...path]/route.ts'),/handleMorningDigest\(request,path,body,db,json,\{env:process\.env,userId:user\.id\}\)/);
 const api=read('src/digest/api.ts');
 assert.match(api,/if\(parsed\.data\.enabled&&!available\)return json/,'it can only be turned on where it can work; off is always accepted');
 const unsub=read('app/api/public/recap/desabonnement/route.ts');
 assert.match(unsub,/export async function GET[^]*?<form method="post"/,'GET only shows a button: a link scanner never unsubscribes anyone');
 assert.match(unsub,/export async function POST[^]*?admin\.rpc\('unsubscribe_morning_digest',\{p_user:user\}\)/);
 const toggle=read('src/ui/v2/today/MorningDigestToggle.tsx');
 assert.match(toggle,/if\(!state\|\|\(!state\.available&&!state\.enabled\)\)return null;/);
 // Owner decision (6 Dec. 2026): on « Aujourd'hui » only once the target is confirmed; always offered in the settings.
 assert.match(read('src/ui/v2/today/TodayV2.tsx'),/\{hasTarget&&<MorningDigestToggle api=\{api\} locale=\{locale\}\/>\}/);
 // Owner decision (2026-12-07): on « Votre cible » the card appears only once the target is confirmed (« C'est bon », or a
 // profile already saved), with the words of the automatic verification.
 assert.match(read('src/ui/v2/onboarding/TargetScreen.tsx'),/\{live&&phase==='saved'&&<MorningDigestToggle api=\{api\} locale=\{locale\}\/>\}/);
 assert.match(toggle,/help:'Recevez chaque matin les nouvelles entreprises à contacter autour de vous\. Pas d’e-mail les jours sans nouveauté\.'/);
 assert.doesNotMatch(toggle,/à vérifier/);
 const privacy=read('app/confidentialite/page.tsx');
 assert.match(privacy,/3\.7 Récap du matin \(si vous l’activez\)/);
 assert.match(privacy,/Envoi du récap du matin<\/b> — votre consentement/);
});
