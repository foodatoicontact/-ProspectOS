// Owner decision (5 Dec. 2026, after PR D1): a WhatsApp link that carries a number is a phone number. It is masked
// wherever ProspectOS would store it (application filter src/domain/contact-mask.ts, database migration 066 —
// tests/whatsapp-mask-db.mjs), and « Afficher le téléphone » (PR B2) is the only way to see it, on request.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {maskContacts,hasContactData,WHATSAPP_RE,PHONE_PUBLISHED} from '../src/domain/contact-mask.ts';
import {ObservationService} from '../src/discovery/observations.ts';
import {phonesOf,whatsappNumber} from '../src/contact/phone.ts';

const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8');
const LINKS=['https://wa.me/33612345678','http://wa.me/+33612345678','wa.me/0612345678','https://wa.me/612345678','WA.ME/33612345678',
 'https://api.whatsapp.com/send?phone=33612345678','https://api.whatsapp.com/send/?text=Bonjour&phone=%2B33612345678','whatsapp://send?phone=0612345678'];

test('mask — every WhatsApp link with a number (with or without the country code) is a masked number',()=>{
 for(const l of LINKS){assert.equal(maskContacts(l),'[numéro masqué]',l);assert.equal(hasContactData(l),true,l)}
 assert.equal(maskContacts('Écrivez-nous : https://wa.me/33612345678?text=Devis'),'Écrivez-nous : [numéro masqué]?text=Devis');
 for(const kept of ['https://wa.me/message/CDSRENO','https://wa.me/','https://www.whatsapp.com/','SIRET 82979126800016','a1b2c3d4-0612-3456-7890-abcdef012345'])
  {assert.equal(maskContacts(kept),kept,kept);assert.equal(hasContactData(kept),false,kept)}
});

test('database and application mask with the same WhatsApp pattern (migration 066 ↔ contact-mask.ts)',()=>{
 const m=read('../db/migrations/066_whatsapp_links_masked.sql');
 const sqlOf=(re:RegExp)=>re.source.replace(/\(\?:/g,'(').replace(/'/g,"''");
 assert.ok(m.includes(`'${sqlOf(WHATSAPP_RE)}','[numéro masqué]','gi'`),'WhatsApp pattern, case-insensitive');
 // The phone and e-mail patterns of 065 are kept as they are.
 const m65=read('../db/migrations/065_no_contact_data.sql');
 const kept=m65.match(/'\(\\\+33[^']*'|'\[A-Za-z0-9\._%\+-\][^']*'/g)??[];
 assert.equal(kept.length,2,'065 phone and e-mail patterns found');
 for(const p of kept)assert.ok(m.includes(p),p);
});

test('site analysis — a page showing a WhatsApp link: « un numéro est publié », never the link with its number',()=>{
 const html='<html><body><p>Rénovation de façades.</p><p>WhatsApp : https://wa.me/33612345678</p></body></html>';
 const obs=new ObservationService().extract(html,'https://cds.example/',[{key:'contact',label:'Canal de contact documenté',weight:10}],'official_website',new Date('2026-12-05T12:00:00Z'));
 for(const o of obs)for(const t of [o.source_excerpt,o.claim,o.source_title])assert.ok(!hasContactData(t)&&!String(t).includes('612345678'),`${o.observation_type}: ${t}`);
 const phone=obs.find(o=>o.observation_type===PHONE_PUBLISHED);
 assert.ok(phone,'said, not stored');assert.match(phone.source_excerpt,/WhatsApp : \[numéro masqué\]/);
});

test('« Afficher le téléphone » reads the number of a WhatsApp link, on request only',()=>{
 assert.equal(whatsappNumber('https://wa.me/33612345678'),'0612345678');
 assert.equal(whatsappNumber('https://api.whatsapp.com/send?phone=%2B33556001122&text=x'),'0556001122');
 assert.equal(whatsappNumber('https://wa.me/612345678'),'0612345678');
 assert.equal(whatsappNumber('https://wa.me/message/CDSRENO'),null);
 assert.equal(whatsappNumber('https://wa.me/4915112345678'),null,'a foreign number is not shown');
 assert.equal(whatsappNumber('https://wa.me/33899123456'),null,'premium rate refused');
 assert.deepEqual([...phonesOf('<a href="https://wa.me/33612345678">WhatsApp</a>').links],[['0612345678',1]]);
});

test('channels — a WhatsApp channel carrying a number is refused before any write',()=>{
 const route=read('../app/api/v1/[...path]/route.ts');
 const channels=route.slice(route.indexOf("if(resource==='channels'&&request.method==='POST'){"),route.indexOf("if(resource==='outreach'&&request.method==='POST'){"));
 assert.match(channels,/hasContactData\(String\(body\.value\?\?''\)\)/);
 assert.ok(channels.indexOf("code:'CONTACT_DATA_NOT_STORED'")<channels.indexOf("db.from('channels').insert"));
 for(const l of LINKS)assert.equal(hasContactData(l),true,l);
});
