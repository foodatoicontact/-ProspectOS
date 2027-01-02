import {tradeByKey,defaultTargets,type EventKey} from '../onboarding/target-table.ts';
import {regionDepartments,FRANCE_DEPARTMENTS,WATCH_WEEKLY_LIMIT,WATCH_FRANCE_WEEKLY_LIMIT,WATCH_FRANCE_NAME,regionName} from '../domain/billing-catalog.ts';
import {ADDRESS_FLAG_SENTENCE,CREATION_DOMICILIATION_SENTENCE,isAddressFlag} from '../nba/address-flags.ts';
import {winAnsi,pdfString} from '../dedicated/pdf.ts';
import {FIND_PHONE_TEXT,mapsSearchUrl} from '../contact/maps.ts';
// Veille en libre-service (migration 090): what a watch looks for, and the Monday list it produces. Pure functions.
//  * Zone: the departments of the regions bought (or those of metropolitan France, Corsica included).
//  * Companies: the trade's default targets (activity codes), the trade's events read in the official registers
//    (creation, head-office move, takeover of a business, new establishment), rule 068 applied by the database.
//  * At most 50 per region and per week, 400 for metropolitan France, sorted by priority; no minimum promised.
//  * A delivery item is a company (legal entity): never a person's name, phone or e-mail. « Trouver le numéro » (owner
//    decision, 21 Dec. 2026) is only a Google Maps search link on the company and its town, built when the list is read.

export const WATCH_KIND:Partial<Record<EventKey,string>>={TRANSFERT:'TRANSFERT_SIEGE',REPRISE:'VENTE_FONDS',CREATION:'CREATION',ETABLISSEMENT:'ETABLISSEMENT'};
const KIND_EVENT:Record<string,EventKey>={TRANSFERT_SIEGE:'TRANSFERT',VENTE_FONDS:'REPRISE',CREATION:'CREATION',ETABLISSEMENT:'ETABLISSEMENT'};
export const KIND_LABEL:Record<string,string>={TRANSFERT_SIEGE:'Transfert de siège',VENTE_FONDS:'Reprise d’un fonds',CREATION:'Création',ETABLISSEMENT:'Nouvel établissement'};

export type WatchSpec={scope:'REGIONS'|'FRANCE';regions:string[];trade_key:string};
export function watchQuery(w:WatchSpec):{departments:string[];kinds:string[];nafPrefixes:string[];limit:number}|null{
 const trade=tradeByKey(w.trade_key);if(!trade)return null;
 const departments=w.scope==='FRANCE'?FRANCE_DEPARTMENTS():[...new Set(w.regions.flatMap(regionDepartments))];
 const kinds=[...new Set(trade.events.map(e=>WATCH_KIND[e.key]).filter((k):k is string=>!!k))];
 const targets=defaultTargets(trade);
 // A default target without activity codes means « every company » (e.g. « toutes les sociétés »).
 const nafPrefixes=targets.some(t=>t.naf.length===0)?[]:[...new Set(targets.flatMap(t=>t.naf))];
 const limit=w.scope==='FRANCE'?WATCH_FRANCE_WEEKLY_LIMIT:WATCH_WEEKLY_LIMIT*w.regions.length;
 if(!departments.length||!kinds.length)return null;
 return {departments,kinds,nafPrefixes,limit};
}

export type Candidate={siren:string;event_id:number;kind:string;event_on:string;source_url:string;name:string|null;naf:string|null;
 department:string|null;commune:string|null;activity:string|null;address_flag:string|null};
export type DeliveryItem={siren:string;event_id:number;kind:string;event_on:string;source_url:string;name:string;naf:string|null;
 department:string|null;commune:string|null;why:string;note:string|null};
// The reason to call now: the trade's own sentence for the event (table v3, « souvent »). A move to a group's or a
// domiciliation's address has no new premises: the explanation replaces the sentence (owner decision, A).
export function toItem(c:Candidate,tradeKey:string):DeliveryItem{
 const trade=tradeByKey(tradeKey);const ev=KIND_EVENT[c.kind];
 const why=trade?.events.find(e=>e.key===ev)?.why??'';
 const flag=isAddressFlag(c.address_flag)?c.address_flag:null;
 const move=c.kind==='TRANSFERT_SIEGE';
 const note=flag?(move?ADDRESS_FLAG_SENTENCE[flag]:flag==='DOMICILIATION'?CREATION_DOMICILIATION_SENTENCE:null):null;
 return {siren:c.siren,event_id:c.event_id,kind:c.kind,event_on:c.event_on,source_url:c.source_url,name:(c.name??`SIREN ${c.siren}`).slice(0,200),
  naf:c.naf,department:c.department,commune:c.commune,why:move&&flag?note!:why,note:move?null:note};
}

// The Monday of the week (Paris), as YYYY-MM-DD.
export function mondayOf(d:Date):string{
 const p=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)+'T00:00:00Z');
 const dow=(p.getUTCDay()+6)%7;p.setUTCDate(p.getUTCDate()-dow);return p.toISOString().slice(0,10);
}
const frDate=(iso:string)=>new Date(`${iso.slice(0,10)}T12:00:00Z`).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
export const scopeLabel=(w:{scope:string;regions:string[]})=>w.scope==='FRANCE'?WATCH_FRANCE_NAME:w.regions.map(r=>regionName(r)??r).join(', ');

// CSV (semicolon, UTF-8 with BOM for spreadsheets). A cell starting with = + - @ is neutralised (formula injection).
const cell=(v:unknown)=>{let s=v===null||v===undefined?'':String(v);if(/^[=+\-@\t\r]/.test(s))s=`'${s}`;return /[;"\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s};
export function deliveryCsv(items:DeliveryItem[]):string{
 const head=['Entreprise','SIREN','Événement','Date de l’annonce','Département','Commune','Activité (code)','Pourquoi l’appeler maintenant','À savoir',FIND_PHONE_TEXT.fr.label,'Source officielle'];
 const rows=items.map(i=>[i.name,i.siren,KIND_LABEL[i.kind]??i.kind,i.event_on,i.department,i.commune,i.naf,i.why,i.note,mapsSearchUrl(i.name,i.commune),i.source_url]);
 return '﻿'+[head,...rows].map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n';
}

// A dependency-free PDF (A4 portrait, Helvetica, WinAnsi) — same construction as the dedicated watch's export, plus one
// clickable « Trouver le numéro » per company (a link annotation; no script, no form).
export function deliveryPdf(o:{title:string;subtitle:string;items:DeliveryItem[]}):Uint8Array{
 const W=595,H=842,M=36,LH=12;
 type L={x:number;y:number;size:number;bold?:boolean;text:string;link?:string};
 const pages:L[][]=[];let page:L[]=[];let y=H-M;
 const clip=(s:string,n:number)=>s.length>n?`${s.slice(0,n-1)}…`:s;
 const wrap=(s:string,n:number)=>{const out:string[]=[];let cur='';for(const w of s.split(/\s+/)){if((cur+' '+w).trim().length>n){if(cur)out.push(cur);cur=w}else cur=(cur+' '+w).trim()}if(cur)out.push(cur);return out};
 const push=(lines:Omit<L,'y'>[])=>{if(y-lines.length*LH<M+LH){pages.push(page);page=[];y=H-M}for(const l of lines){page.push({...l,y});y-=LH}};
 push([{x:M,size:14,bold:true,text:o.title},{x:M,size:9,text:o.subtitle},
  {x:M,size:8,text:`${o.items.length} entreprise${o.items.length>1?'s':''}. Sources : annonces officielles du BODACC et registre national des entreprises.`}]);
 y-=LH/2;
 const findPhone=(i:DeliveryItem)=>{const link=mapsSearchUrl(i.name,i.commune);return link?[{x:M,size:8,bold:true,text:FIND_PHONE_TEXT.fr.label,link}]:[]};
 for(const i of o.items){
  push([{x:M,size:10,bold:true,text:clip(`${i.name} — ${KIND_LABEL[i.kind]??i.kind}`,90)},
   {x:M,size:8,text:clip(`SIREN ${i.siren} · ${[i.commune,i.department].filter(Boolean).join(' · ')} · annonce du ${frDate(i.event_on)}${i.naf?` · activité ${i.naf}`:''}`,120)},
   ...wrap(i.why,115).map(t=>({x:M,size:8,text:t})),
   ...(i.note?wrap(i.note,115).map(t=>({x:M,size:8,text:t})):[]),
   ...findPhone(i),
   {x:M,size:7,text:clip(i.source_url,140)}]);
  y-=LH/2;
 }
 pages.push(page);
 const objects:string[]=[];const add=(s:string)=>{objects.push(s);return objects.length};
 const catalog=add(''),pagesObj=add('');
 const font=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
 const bold=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
 const kids:number[]=[];
 pages.forEach((p,n)=>{
  const ops=p.map(l=>`BT /${l.bold?'F2':'F1'} ${l.size} Tf ${l.x} ${l.y} Td (${pdfString(winAnsi(l.text))}) Tj ET`);
  ops.push(`BT /F1 7 Tf ${W-M-60} ${M/2} Td (${pdfString(winAnsi(`Page ${n+1} / ${pages.length}`))}) Tj ET`);
  // The clickable area of a link: its line, about half the font size per character.
  const annots=p.filter(l=>l.link).map(l=>`<< /Type /Annot /Subtype /Link /Rect [${l.x} ${l.y-2} ${l.x+Math.ceil(l.text.length*l.size*0.56)} ${l.y+l.size}] /Border [0 0 0] /A << /S /URI /URI (${pdfString(winAnsi(l.link!))}) >> >>`);
  const stream=ops.join('\n');
  const content=add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >>${annots.length?` /Annots [${annots.join(' ')}]`:''} /Contents ${content} 0 R >>`));
 });
 objects[catalog-1]=`<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
 objects[pagesObj-1]=`<< /Type /Pages /Kids [${kids.map(k=>`${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
 let body='%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';const offsets:number[]=[];
 objects.forEach((obj,i)=>{offsets.push(body.length);body+=`${i+1} 0 obj\n${obj}\nendobj\n`});
 const xref=body.length;
 body+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(x=>`${String(x).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return Uint8Array.from(body,c=>c.charCodeAt(0)&0xff);
}

// E-mails. To the administrator: the lists are ready / still to validate at noon. To the customer: the list is available
// (sent only after « Valider l'envoi »). No company is named in an e-mail: the list stays in the app.
const clean=(s:string)=>s.replace(/[\r\n]+/g,' ').slice(0,160);
export function adminReadyEmail(o:{week:string;count:number;total:number;siteUrl:string}){
 return {subject:`Veille du ${frDate(o.week)} : ${o.count} liste${o.count>1?'s':''} à valider`,
  text:`Bonjour,\n\n${o.count} liste${o.count>1?'s':''} de veille (${o.total} entreprise${o.total>1?'s':''} au total) ${o.count>1?'sont prêtes':'est prête'} pour la semaine du ${frDate(o.week)}.\n\nRien n’est envoyé aux clients tant que vous n’avez pas cliqué « Valider l’envoi » :\n${o.siteUrl}/cockpit#veille\n\nProspectOS`};
}
export function adminReminderEmail(o:{week:string;count:number;siteUrl:string}){
 return {subject:`Rappel : ${o.count} liste${o.count>1?'s':''} de veille non validée${o.count>1?'s':''}`,
  text:`Bonjour,\n\nÀ midi, ${o.count} liste${o.count>1?'s':''} de veille de la semaine du ${frDate(o.week)} ${o.count>1?'attendent':'attend'} toujours votre validation. Rien n’a été envoyé aux clients.\n\n${o.siteUrl}/cockpit#veille\n\nProspectOS`};
}
export function adminPrepareFailedEmail(o:{week:string;failed:number;siteUrl:string}){
 return {subject:`Veille du ${frDate(o.week)} : ${o.failed} liste${o.failed>1?'s':''} non préparée${o.failed>1?'s':''}`,
  text:`Bonjour,\n\n${o.failed} liste${o.failed>1?'s':''} de veille de la semaine du ${frDate(o.week)} n’${o.failed>1?'ont':'a'} pas pu être préparée${o.failed>1?'s':''}. Les autres listes ne sont pas touchées. Rien n’a été envoyé aux clients.\n\nÀ faire : relancer la tâche /api/cron/watch/prepare depuis Vercel (seules les listes manquantes seront préparées), puis vérifier :\n${o.siteUrl}/cockpit#veille\n\nProspectOS`};
}
export function customerDeliveryEmail(o:{week:string;count:number;scope:string;siteUrl:string}){
 return {subject:`Votre veille du ${frDate(o.week)} : ${o.count} entreprise${o.count>1?'s':''} à appeler`,
  text:`Bonjour,\n\nVotre liste de la semaine du ${frDate(o.week)} (${clean(o.scope)}) est disponible : ${o.count} entreprise${o.count>1?'s':''}, chacune avec la raison de l’appeler maintenant et sa source officielle.\n\nRetrouvez-la, avec le PDF et le CSV, dans « Votre veille » :\n${o.siteUrl}/veille\n\nAucun volume minimum n’est promis : une semaine calme peut compter moins d’entreprises.\n\nProspectOS`};
}
