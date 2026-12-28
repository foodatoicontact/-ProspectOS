'use client';
// /ui-v2/today (Preview only, behind UI_V2_ENABLED like /ui-v2): Today 2.0 inside the real v2 shell, fed by frozen NBA
// rows instead of the API, to review it in every theme and width without an account. No network call, no event sent:
// the ZF events it would send are listed on the page instead.
import {useState} from 'react';
import {AppShell} from '../shell/AppShell.tsx';
import '../shell/screens.tsx';// every style of the application, as in the real page
import {TodayV2} from './TodayV2.tsx';
import {CANARY_ROWS,ALL_STATES_ROWS,DEMO_ROWS,EXAMPLE_ROWS,CALM_ROWS,BENCH_CRITERIA} from './fixture.ts';
import {trialBanner} from '../../../trial/model.ts';
import type {ZfKind} from '../../../server/ux-events.ts';

const SETS={canary:CANARY_ROWS,all:ALL_STATES_ROWS,empty:[],demo:DEMO_ROWS,exemple:EXAMPLE_ROWS,calme:CALM_ROWS} as const;
type SetKey=keyof typeof SETS;
const PROJECTS=[{id:'6xpos',name:'6XPOS — Nouvelles ouvertures CHR Occitanie'},{id:'bench',name:'Banc Today 2.0 (tous les états)'},{id:'empty',name:'Projet sans recommandation'},{id:'demo',name:'Démo — écran Aujourd’hui (fictif)'},{id:'exemple',name:'Exemple, nettoyage, Lyon'},{id:'calme',name:'Exemple, jour sans nouvelle entreprise'}];
const SET_OF:Record<string,SetKey>={'6xpos':'canary',bench:'all',empty:'empty',demo:'demo',exemple:'exemple',calme:'calme'};

export function TodayBench({initialSet}:{initialSet:SetKey}){
 const [projectId,setProjectId]=useState(Object.keys(SET_OF).find(k=>SET_OF[k]===initialSet)??'6xpos');
 const [events,setEvents]=useState<ZfKind[]>([]);
 const [opened,setOpened]=useState('');
 const rows=SETS[SET_OF[projectId]!];
 // The « demo » project shows the trial's line (?essai=N days left, 5 by default); the others have no trial.
 const left=typeof location==='undefined'?5:Number(new URLSearchParams(location.search).get('essai')??5);
 const banner=()=>trialBanner({trial:true,trial_ends_at:new Date(Date.now()+left*86_400_000).toISOString(),filled:12,departments:['75'],zone_notices:100,zone_read:95,has_profile:true,to_verify:0,verified:12,verify:null},['75'],Date.now());
 const api=async(path:string)=>path.endsWith('/home')?{items:rows}:path.endsWith('/watch-profile')?{profile:SET_OF[projectId]==='canary'?null:{}}:path.endsWith('/last-reading')?{read_at:'2026-12-27T03:38:00Z',new_today:!['calme','empty'].includes(SET_OF[projectId]!)}:path.endsWith('/trial-banner')?{banner:SET_OF[projectId]==='demo'?banner():null}:{};
 return <AppShell locale="fr" current="today" onNavigate={()=>{}} title="Aujourd’hui"
  project={{projects:PROJECTS,currentId:projectId,busy:false,onSelect:setProjectId,onNew:()=>{}}}
  account={{mode:'demo',email:'',internal:false,busy:false,onLocale:()=>{},onAccount:()=>{},onTeam:()=>{},onOfferTarget:()=>{},onSources:()=>{},onPrivacy:()=>{},
   onBetaAnalytics:()=>{},onSignOut:()=>{},onResetDemo:()=>{}}}
  screen={<>
   <TodayV2 key={projectId} projectId={projectId} api={api} locale="fr" dirty={false} onCleaned={()=>{}} onOpenProspect={id=>setOpened(id)} criteria={BENCH_CRITERIA}
    track={k=>setEvents(e=>e.includes(k)?e:[...e,k])} onSearch={()=>setOpened('search')} notice={opened?`Banc : ouverture de « ${opened} » (dans l’app, la fiche s’ouvre).`:''}
    onDismissNotice={()=>setOpened('')} paywall={null} onTarget={()=>setOpened('Votre cible')} onWiden={()=>setOpened('Votre cible, ajouter un département')} onOffers={()=>setOpened('offres')}/>
   <p className="pos-visually-hidden" data-testid="bench-events">{events.join(' ')}</p>
  </>}>{null}</AppShell>;
}
