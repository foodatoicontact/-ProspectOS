import type {CheerioAPI} from 'cheerio';
import {loadPage} from './bounded-page.ts';
import {createHash} from 'node:crypto';
import type {Criterion,Evidence} from '../domain/core.ts';
import {ObservationSchema,type Observation} from './types.ts';
import {maskContacts} from '../domain/contact-mask.ts';
import {extractRestaurantObservations,isRestaurantPresetActive,RESTAURANT_PRESET_KEYS} from './strategies/restaurant.ts';
import {extractGenericObservations} from './strategies/generic.ts';
// What a page states the organization IS, where a site states it: its <title>, its meta and Open Graph title /
// description, its h1 and the tagline right after it, and the short headings and taglines of its own <header>. Never a
// link, a button, a list item, a menu, a form or the footer. Exact text of the page, read before any line splitting;
// only target_fit reads it.
const NOT_IDENTITY='nav,menu,a,button,li,footer,form,select,option,label,[role=navigation],[role=menu]';
const INLINE=new Set(['span','strong','em','b','i','small','br','sup','sub','abbr']);
function identityStatements($:CheerioAPI):string[]{
 const out:string[]=[];
 const short=(raw:string|undefined)=>{const t=(raw??'').replace(/\s+/g,' ').trim();return t.length<=300?t:''};
 const add=(raw:string|undefined)=>{const t=short(raw);if(t&&!out.includes(t))out.push(t)};// sixteen are kept
 add($('head title').first().text());
 for(const meta of ['meta[name="description"]','meta[property="og:title"]','meta[property="og:site_name"]','meta[property="og:description"]'])add($(meta).first().attr('content'));
 const tagline=$('h1').slice(0,50).map((_,h)=>$(h).next('h2,h3,p').get()).get();
 $('h1, header h2, header h3, header p, header span, header strong').slice(0,200).add(tagline).each((_,el)=>{
  if(out.length>=16)return false;
  const e=$(el);if(!short(e.text()))return;
  if(e.closest(NOT_IDENTITY).length||e.find(NOT_IDENTITY).length)return;
  // A text block only: a container of other blocks is read through them.
  if(e.children().toArray().some(c=>!INLINE.has(c.tagName.toLowerCase())))return;
  add(e.text());
 });
 return out.slice(0,16);
}
export class ObservationService {
 // Generic pipeline driven by the project's own ICP: PROJECT -> CRITERIA -> OBSERVATIONS.
 // The restaurant preset only runs when the ICP itself carries one of its known keys — never from the project name.
 extract(html:string,url:string,criteria:Criterion[],sourceType:Observation['source_type']='official_website',now=new Date()):Observation[]{
 const $=loadPage(html);$('script,style,noscript,template,svg').remove();const title=$('title').text().trim().slice(0,300)||'Page publique';
 const identity=identityStatements($);
 $('br').replaceWith('\n');$('p,div,li,section,h1,h2,h3,footer,address').append('\n');
 const text=$('body').text().replace(/[ \t]+/g,' ').trim();const lines=text.split(/[\n]+|(?<=[.!?])\s+/).map(s=>s.trim()).filter(Boolean);
 const hash=createHash('sha256').update(text).digest('hex');const collected=now.toISOString(),expires=new Date(+now+90*86400000).toISOString();
 // PR D1 (owner decision, 5 Dec. 2026): no phone number and no e-mail address leaves the page — every excerpt, claim and
 // title is masked here (src/domain/contact-mask.ts); the database masks again (migration 065).
 const make=(criterion:Observation['criterion'],type:string,excerpt:string,value:boolean|null,status:Observation['status'],claim:string,confidence:number):Observation=>ObservationSchema.parse({criterion,observation_type:type,claim:maskContacts(claim),value,status,source_url:url,source_title:maskContacts(title),source_excerpt:maskContacts(excerpt).slice(0,500),source_type:sourceType,confidence,collected_at:collected,expires_at:expires,content_hash:hash});
 const ctx={lines,text,identity,make};
 const criteriaKeys=new Set(criteria.map(c=>c.key));
 const presetActive=isRestaurantPresetActive(criteriaKeys);
 const restaurantActiveKeys=presetActive?new Set(RESTAURANT_PRESET_KEYS.filter(k=>criteriaKeys.has(k))):new Set<string>();
 const out:Observation[]=presetActive?extractRestaurantObservations(ctx,restaurantActiveKeys):[];
 // Keys the preset actually claimed (only when it fired) are never re-attempted by the generic
 // matcher, even unmatched. When the preset didn't fire — e.g. an ICP naming only "region" or
 // "platforms" without any of the strong Foodatoi keys — those keys fall through to the generic,
 // non-conclusive matcher instead of being silently skipped.
 out.push(...extractGenericObservations(ctx,criteria,restaurantActiveKeys));
 // Fill UNKNOWN strictly from this project's own criteria — never a hardcoded vertical's list.
 for(const c of criteria)if(!out.some(o=>o.criterion===c.key))out.push(make(c.key,'UNKNOWN','',null,'UNKNOWN','À confirmer : information absente de cette page',0));
 return out;
 }
}
export class EvidenceProposalService {
 // A proposal whose criterion is not part of the current ICP is dropped — Discovery never invents a criterion.
 propose(observations:Observation[],criteria:Criterion[]):Evidence[]{
 const allowed=new Set(criteria.map(c=>c.key));
 return observations.filter(o=>o.criterion&&allowed.has(o.criterion)&&o.status!=='UNKNOWN'&&o.source_excerpt.trim()&&o.value!==null).map(o=>({id:crypto.randomUUID(),criterion:o.criterion!,value:o.value!,status:o.status==='INFERRED'?'INFERRED_UNCONFIRMED':'NOT_VERIFIED',source_url:o.source_url,excerpt:o.source_excerpt,observed_at:o.collected_at,verified_by:null}));
 }
}
export const EXTRACTION_SYSTEM_PROMPT='You may only use facts present in the supplied source content. If the information is absent, return UNKNOWN. Never fabricate a company, URL, phone number, social account, feature, ordering channel, delivery platform or customer signal. Return strict structured observations. Never return VERIFIED. Every positive claim requires an exact source_excerpt present in the supplied text.';
