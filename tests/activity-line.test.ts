// Activité: what one line says of a company, with the real sentences of the engine (src/nba/engine.ts), not invented ones.
// Owner request (27 Dec. 2026, one style): « L'événement et sa date passent avant tout le reste. » A date nobody knows is not said,
// and a company without news says it once, in plain words.
import './helpers/tsx.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildOpportunity,type NbaInput,type NbaSignal,type NbaPublicContent} from '../src/nba/engine.ts';
const {ActionsNative}=await import('../src/ui/v2/activity/ActivityV2.tsx');
const NOW=new Date('2026-12-27T10:00:00Z'),ago=(d:number)=>new Date(+NOW-d*864e5).toISOString();
const signal=(o:Partial<NbaSignal>):NbaSignal=>({id:'s1',signal_type:'expansion',status:'VERIFIED',title:'Nouvelle',excerpt:'ENTREPRISE FICTIVE annonce une nouvelle.',source_url:'https://annonces.example/1',source_domain:'annonces.example',
 source_type:'press',confidence:0.8,event_date:null,published_at:ago(3),observed_at:ago(3),matched_terms:[],provider:'manual',...o});
const rowOf=(o:Partial<NbaInput>)=>{const e=buildOpportunity({prospect:{id:'p1',project_id:'x',name:'Entreprise Fictive',status:'À analyser'},criteria:[{key:'icp',label:'Correspond à la cible',weight:100}],evidence:[],signals:[],publicContent:[],profile:null,now:NOW,...o});
 const p=e.primary as any;return {id:'a1',prospect_id:'p1',state:'ACTIVE',recommended_action:e.recommended_action,rule:e.rule,opportunity_score:1,fit_score:null,fit_basis:'unknown',intent_score:0,timing_score:0,freshness_score:0,evidence_quality_score:0,
  primary_kind:p?.kind??null,primary_signal_type:p?.kind==='signal'?p.commercial_type:null,primary_evidence_status:p?.evidence_status??null,signal_age_days:p?.age_days??null,primary_detail:null,target:{role:null,role_alternatives:[],person:null},
  explanation:e.explanation,prepared_content:{kind:'none'},expires_at:ago(-7),prospects:{name:'Entreprise Fictive',city:'Toulouse',website:null}} as any};
const shown=(row:any,locale:'fr'|'en'='fr')=>{const html=renderToStaticMarkup(createElement(ActionsNative as any,{m:{locale,today:[],queue:[row],busy:false,error:'',note:'',filter:{signal_type:'',min_score:'',min_freshness:''},setFilter(){},compute(){},decide(){},onOpenProspect(){}}}));
 const text=(x:string)=>x.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();const item=html.slice(html.indexOf('class="pos-aitem"'));
 return {what:text(/<p class="pos-aitem__what">(.*?)<\/p>/.exec(item)![1]!),why:/<p class="pos-aitem__why">(.*?)<\/p>/.exec(item)?.[1],all:text(item)}};

test('a dated piece of news — its age is the information’s, never called a notice when it is not one',()=>{
 const s=shown(rowOf({signals:[signal({})]}));assert.match(s.what,/, information d’il y a 3 jours$/);assert.doesNotMatch(s.what,/annonce/);assert.ok(s.why);
 assert.match(shown(rowOf({signals:[signal({})]}),'en').what,/, information from 3 days ago$/);
});
test('a date nobody knows — no age at all, so nothing contradicts « date du fait inconnue » below',()=>{
 const row=rowOf({signals:[signal({published_at:null})]});assert.equal(row.signal_age_days,3,'the engine does give an age: the day it was found');
 assert.match(row.explanation.why_now[0].text,/date du fait inconnue/,'the exact words the screen relies on');
 const s=shown(row);assert.doesNotMatch(s.what,/il y a|aujourd|annonce|information/);
});
test('a confirmed head-office move or takeover — the words of Today and of the record',()=>{
 const base=rowOf({signals:[signal({})]});
 const of=(type:string,status='VERIFIED',locale:'fr'|'en'='fr')=>shown({...base,primary_signal_type:type,primary_evidence_status:status},locale).what;
 assert.equal(of('TRANSFERT_SIEGE'),'Transfert de siège annoncé il y a 3 jours');assert.equal(of('REPRISE_FONDS'),'Reprise annoncée il y a 3 jours');
 assert.doesNotMatch(of('TRANSFERT_SIEGE','INFERRED'),/annoncé/,'not confirmed: not said as announced');
 assert.match(of('TRANSFERT_SIEGE','VERIFIED','en'),/, notice from 3 days ago$/);
});
test('nothing recent — said once, in plain words; no « on ne sait pas », no sentence of the engine on the face of the line',()=>{
 const row=rowOf({});assert.equal(row.explanation.why_now[0].kind,'unknown');
 for(const [locale,word] of [['fr','Rien de récent'],['en','Nothing recent']] as const){const s=shown(row,locale);assert.equal(s.what,word);assert.equal(s.why,undefined);assert.doesNotMatch(s.all,/On ne sait pas|Not known:/)}
});
