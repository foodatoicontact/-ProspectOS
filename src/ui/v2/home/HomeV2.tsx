'use client';
// The public homepage, rendered by app/page.tsx when the site is built with NEXT_PUBLIC_WEB_V2_ENABLED, inside the shared
// public envelope (same header and footer as /tarifs, the SEO and the legal pages). Redrawn on 21 Dec. 2026 from the mockup
// the owner approved: the live map of official notices first, then the call, the list, the sources, the prices, the questions.
// Presentation only: the sign-up / sign-in card, the trial's sub-line, the demo link and the pricing dialog are the exact
// nodes and labels of app/page.tsx, passed in, so nothing commercial can differ. The figures come from use-notices.ts.
import dynamic from 'next/dynamic';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import '../foundations.css';
import './home.css';
import {OpeningCurtain,OpeningScreen,dropCurtain} from './Opening.tsx';
import {Icon} from '../primitives.tsx';
import {PublicFooter,PublicHeader,PublicSiteShell} from '../public/PublicSite.tsx';
import type {Locale} from '../../../i18n/locale.ts';
import {VAT_PRICE_NOTE} from '../../../domain/legal.ts';
import {BETA_OFFER} from '../../../domain/pricing.ts';
import {HOME_COPY} from './copy.ts';
import {DEFAULT_TRADE,HOME_TRADES,tradeOrder,whyNow} from './trades.ts';
import {HOME_TRADE_PARAM,homeTradeFrom,withHomeTrade} from '../../../onboarding/home-trade.ts';
import {HOME_ZONE_PARAM,homePlaceFrom,homeZoneValue,withHomeZone} from '../../../onboarding/home-zone.ts';
import {useNotices,zoneCounts} from './use-notices.ts';
import {count,euros,homePlans,period,plural} from './words.ts';
import {inZone,zoneChoice,zoneGroups,zoneValue} from './zones.ts';
import {HOME_REGION,MAP_REGIONS,mapRegionOnQuote} from '../../../home/map-regions.ts';
import {MAP_ANCHOR,mapPlaceFrom} from '../../../home/map-link.ts';
import {dayBefore} from '../../../home/notices-map.ts';
import {forgetRealDemo} from '../../../domain/demo.ts';
import type {Opening} from '../../../domain/opening.ts';

const NoticesMap=dynamic(()=>import('./NoticesMap.tsx'),{ssr:false});

export type HomeV2Props={locale:Locale;localeSwitch:ReactNode;authCard:ReactNode;onLocale:(l:Locale)=>void;
 cta:{label:string;sub:string|null};demoLabel:string;onDemo:()=>void;loginLabel:string;onLogin:()=>void;contactLabel:string;children?:ReactNode;
 // Someone who comes back with a session (owner request, 28 Dec. 2026): the opening screen, never the homepage.
 opening?:Opening|null;onRetry?:()=>void;onSignIn?:()=>void};
const demoHref=(zone:string)=>zone?`/demande-veille?departement=${zone}`:'/demande-veille';

export function HomeV2({opening,onRetry,onSignIn,...home}:HomeV2Props){
 return opening?<OpeningScreen opening={opening} locale={home.locale} onRetry={onRetry??(()=>window.location.reload())} onSignIn={onSignIn??(()=>{})}/>:<Home {...home} opening={opening}/>;
}
function Home({opening,locale,localeSwitch,authCard,onLocale,cta,demoLabel,onDemo,loginLabel,onLogin,contactLabel,children}:HomeV2Props){
 const copy=HOME_COPY[locale];
 const [tradeAt,setTrade]=useState(DEFAULT_TRADE);const trade=HOME_TRADES[tradeAt]!;
 // Owner decision (26 Dec. 2026): the region is chosen on the map; those not open yet are listed under « Bientôt ».
 const [place,setPlace]=useState({region:HOME_REGION,zone:''}),{region,zone}=place;const notices=useNotices(region),soon=notices.state==='soon';
 // Owner decision (2 Jan. 2027): a region sold on quote says so, and its main button asks for the quote instead of the trial.
 const onQuote=mapRegionOnQuote(region),closed=onQuote?copy.quote:copy.soon;
 // Owner decision (23 Dec. 2026): a trade the visitor CHOOSES here follows into the trial, in the address (?metier=…). The one
 // shown by default is not a choice: it is never carried.
 const chooseTrade=(i:number)=>{setTrade(i);window.history.replaceState(window.history.state,'',withHomeTrade(window.location.href,HOME_TRADES[i]!.key))};
 // Owner request (28 Dec. 2026): so does the zone, chosen in the list or on the map (?zone=31).
 const choosePlace=(p:typeof place)=>{setPlace(p);window.history.replaceState(window.history.state,'',withHomeZone(window.location.href,homeZoneValue(p)))};
 const authRef=useRef<HTMLDivElement>(null),mapRef=useRef<HTMLDivElement>(null);
 // "Me connecter": the existing sign-in view of the existing card, then the card itself (focus on its first field).
 function login(){
  onLogin();
  requestAnimationFrame(()=>{const el=authRef.current;if(!el)return;el.scrollIntoView({block:'start'});el.querySelector<HTMLInputElement>('input[type="email"]')?.focus({preventScroll:true})});
 }
 // Arrivals from the other public pages: "Me connecter" (/#connexion) and EN (/?lang=en), handled once, then the URL is cleaned.
 const arrived=useRef(false);
 useEffect(()=>{if(arrived.current)return;arrived.current=true;
  const u=new URL(window.location.href);const lang=u.searchParams.get('lang');
  if(lang==='fr'||lang==='en'){onLocale(lang);u.searchParams.delete('lang');window.history.replaceState(window.history.state,'',u.toString())}
  if(u.hash==='#connexion')login();
  // Owner request (28 Dec. 2026): the button of a department page opens the map, already set on its department. The address keeps it:
  // the page opened again shows the same department, and a trial started from here is counted (src/onboarding/home-source.ts).
  const place=mapPlaceFrom(window.location.search);
  // The browser scrolls to the map (#carte) by itself. On a slow phone the typefaces come later and the title above changes height:
  // the map is brought back once, when that movement is over (two at a time would add up), unless the visitor has already moved.
  // Then the anchor leaves the address (the department stays): the page opened again keeps the place the visitor had reached.
  if(place&&u.hash===`#${MAP_ANCHOR}`){let moved=false;
   for(const g of ['wheel','pointerdown','keydown'])window.addEventListener(g,()=>{moved=true},{once:true,passive:true});
   void document.fonts?.ready.then(()=>setTimeout(()=>{if(!moved)mapRef.current?.scrollIntoView({block:'start'});
    const now=new URL(window.location.href);if(now.hash===`#${MAP_ANCHOR}`){now.hash='';window.history.replaceState(window.history.state,'',now.toString())}},900))}
  // A trade in the address: shown when it is in our list, removed from the address otherwise.
  const named=homeTradeFrom(window.location.search,HOME_TRADES.map(t=>t.key));
  if(named)setTrade(HOME_TRADES.findIndex(t=>t.key===named));
  else if(u.searchParams.has(HOME_TRADE_PARAM))window.history.replaceState(window.history.state,'',withHomeTrade(window.location.href,null));
  // The department of the page they come from is a choice too: the trial takes it over, until another one is made here.
  const chosen=homePlaceFrom(window.location.search,MAP_REGIONS);
  if(chosen)setPlace(chosen);else if(place)choosePlace(place);
  else if(u.searchParams.has(HOME_ZONE_PARAM))window.history.replaceState(window.history.state,'',withHomeZone(window.location.href,null));
 },[]);// eslint-disable-line react-hooks/exhaustive-deps
 // Owner decision (26 Dec. 2026): the demo shows fictional examples only, also on a device that had opened the former one.
 useEffect(()=>{forgetRealDemo()},[]);
 // Nobody to open a workspace for (null; undefined: not known yet): the curtain of the first paint, if it was drawn, leaves.
 useEffect(()=>{if(opening===null)dropCurtain()},[opening]);
 // The map is fetched when it comes into the visitor's screen, never before the text is there.
 const [near,setNear]=useState(false);
 useEffect(()=>{const el=mapRef.current;if(!el||near)return;const io=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))setNear(true)},{rootMargin:'0px 0px -15% 0px'});io.observe(el);return ()=>io.disconnect()},[near]);

 const week=notices.data?{n:zoneCounts(notices.data,zone,notices.data.days-7,notices.data.days-1),when:period(dayBefore(notices.data.to,6),notices.data.to,locale)}:null;
 const kindNow=([0,1,2] as const).find(k=>whyNow(trade,k,locale))??0;
 const reason=whyNow(trade,kindNow,locale)??'';const plans=homePlans(locale);
 const trades=(id:string)=><select id={id} value={tradeAt} onChange={e=>chooseTrade(Number(e.target.value))}>{tradeOrder(locale).map(i=><option key={HOME_TRADES[i]!.key} value={i}>{HOME_TRADES[i]!.label[locale]}</option>)}</select>;
 // One choice, shown twice on a phone: in the first screen, and above the map it changes.
 const zones=(id:string)=><select id={id} value={zoneValue(region,zone)} onChange={e=>{const p=zoneChoice(e.target.value,region);if(p)choosePlace(p)}}>{zoneGroups(region,locale,copy.hero).map(g=><optgroup key={g.key} label={g.label}>{g.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)}</select>;
 // Never inside the map, which starts afresh with each region: the list would lose the keyboard at every change.
 const onMap=<label className="pos-home__where" htmlFor="pos-home-zone-2">{copy.map.region}{zones('pos-home-zone-2')}</label>;
 const demo=<a className="pos-home__textlink" href={demoHref(zone)} data-testid="home-demo-cta">{copy.hero.demo}</a>;
 const header=<PublicHeader labels={{...copy.nav,login:loginLabel,creations:locale==='en'?'New businesses (FR)':'Créations d’entreprises'}} locale={localeSwitch}
  login={<button type="button" className="pos-pbtn pos-pbtn--secondary pos-pbtn--sm" onClick={login}>{loginLabel}</button>}/>;
 return <PublicSiteShell className="pos-home" lang={locale} header={header} footer={<PublicFooter labels={{...copy.footer,contact:contactLabel}}/>}>
  <OpeningCurtain/>
  <div data-testid="home-v2">
  <main>
   <section className="pos-home__hero pos-home__night" aria-labelledby="pos-home-title">
    <div className="pos-home__pitch">
     <h1 id="pos-home-title" className="pos-home__title">{copy.hero.title}</h1>
     <p className="pos-home__subtitle">{copy.hero.subtitle}</p>
     <div className="pos-home__pick">
      <label htmlFor="pos-home-trade">{copy.hero.trade}{trades('pos-home-trade')}</label>
      <label htmlFor="pos-home-zone">{copy.hero.zone}{zones('pos-home-zone')}</label>
     </div>
     <p className="pos-home__week" aria-live="polite">{week&&<>{locale==='en'?'Published':'Publié'} {inZone(region,zone,locale)} {week.when}{locale==='en'?': ':'\u00a0: '}
      <b>{copy.map.counts.map((w,k)=>`${count(week.n[k]!,locale)} ${plural(week.n[k]!,w,locale)}`).join(', ')}</b>.</>}{soon&&<>{closed.title(inZone(region,'',locale))}.</>}</p>
     {/* Owner decision (22 Dec. 2026): the trial is the main button again; the demo of one's zone becomes a secondary link. */}
     <div className="pos-home__ctas">{onQuote?<a className="pos-btn pos-btn--primary pos-btn--lg" href={demoHref('')} data-testid="home-quote">{copy.quote.ask}</a>
      :<a className="pos-btn pos-btn--primary pos-btn--lg" href="#inscription" data-testid="home-cta">{copy.hero.trial(BETA_OFFER.trialDays)}</a>}
      {!soon&&demo}</div>
     {cta.sub&&!onQuote&&<p className="pos-home__cta-sub">{cta.sub}</p>}
     <a className="pos-home__textlink pos-home__barometer" href="/creations-entreprises">{copy.hero.barometer}</a>
    </div>
    <div className={soon?'pos-home__map pos-home__map--soon':'pos-home__map'} id={MAP_ANCHOR} ref={mapRef}>{onMap}{soon?<div className="pos-home__stage" data-testid="home-soon">
      <article className="pos-home__card pos-home__light"><h3>{closed.title(inZone(region,'',locale))}</h3><p className="pos-home__card-why">{closed.body}</p>
       <a className="pos-btn pos-btn--primary pos-btn--full" href={demoHref('')}>{closed.ask}</a></article></div>
     :near&&<NoticesMap key={region.slug} locale={locale} trade={trade} region={region} zone={zone} notices={notices} demoHref={demoHref} onZone={z=>choosePlace({region,zone:z})}/>}</div>
   </section>

   <section className="pos-home__band pos-home__wrap" aria-labelledby="pos-home-call">
    <label className="pos-home__sell" htmlFor="pos-home-trade-2">{copy.phrase.trade}{trades('pos-home-trade-2')}</label>
    <blockquote id="pos-home-call" className="pos-home__call">{copy.phrase.open}{copy.phrase.hello} <mark>{copy.phrase.you[kindNow]}</mark> <span>{copy.phrase.who(trade.ask[locale])}{copy.phrase.close}</span></blockquote>
    <dl className="pos-home__notes">
     <div><dt>{copy.phrase.known}</dt><dd>{copy.morning.events[kindNow]}.</dd></div>
     <div><dt>{copy.phrase.why}</dt><dd>{reason}</dd></div>
     <div><dt>{copy.phrase.noMore}</dt><dd>{copy.phrase.old}</dd></div>
    </dl>
   </section>

   <section className="pos-home__band pos-home__wrap" aria-labelledby="pos-home-morning">
    <h2 id="pos-home-morning" className="pos-home__h2">{copy.morning.title}</h2><p className="pos-home__lead">{copy.morning.body}</p>
    <ol className="pos-home__rows">{copy.morning.rows.filter(r=>whyNow(trade,r.kind,locale)).map((r,i)=><li key={r.name}>
     <p className="pos-home__row-name">{r.name}<small>{r.activity}, {r.town}</small></p>
     <p><b className={i===0?'pos-home__fresh':undefined}>{copy.morning.events[r.kind]}.</b> {whyNow(trade,r.kind,locale)}</p></li>)}</ol>
    <p className="pos-home__small">{copy.morning.fictitious}</p>
    <button type="button" className="pos-home__textlink" onClick={onDemo}>{demoLabel}</button>
   </section>

   <section className="pos-home__band pos-home__wrap pos-home__split" aria-labelledby="pos-home-sources">
    <div><h2 id="pos-home-sources" className="pos-home__h2">{copy.sources.title}</h2><p className="pos-home__lead">{copy.sources.body}</p>
     <figure className="pos-home__notice"><p lang="fr">{copy.sources.noticeBefore}<mark>{copy.sources.notice}</mark>{copy.sources.noticeAfter}</p><figcaption>{copy.sources.noticeLabel}</figcaption></figure>
     <a className="pos-home__textlink pos-home__software" href="/logiciel-prospection-b2b">{copy.sources.software}</a></div>
    <ul className="pos-home__promises">{copy.sources.promises.map(p=><li key={p.name}><b>{p.name}</b><p>{p.body}</p></li>)}</ul>
   </section>

   <section className="pos-home__band pos-home__wrap" aria-labelledby="pos-home-pricing">
    <h2 id="pos-home-pricing" className="pos-home__h2">{copy.pricing.title(euros(plans[0].eur,locale))}</h2><p className="pos-home__lead">{copy.hero.audience} {copy.pricing.body}</p>
    <ul className="pos-home__plans">{plans.map(p=><li key={p.key}><h3>{p.name}</h3><p className="pos-home__price">{euros(p.eur,locale)}<small>{copy.pricing.perMonth}</small></p><p>{p.text}</p>
     <a className="pos-home__textlink" href={p.watch?demoHref(zone):'#inscription'} aria-label={`${p.watch?copy.pricing.ask:copy.pricing.try} : ${p.name}`}>{p.watch?copy.pricing.ask:copy.pricing.try}</a></li>)}</ul>
    <p className="pos-home__small">{copy.pricing.stop} {locale==='en'?'VAT not applicable (VAT franchise scheme).':`${VAT_PRICE_NOTE}.`}</p>
    <a className="pos-home__textlink" href="/tarifs">{copy.pricing.compare}</a>
   </section>

   <section className="pos-home__band pos-home__wrap pos-home__split" aria-labelledby="pos-home-faq">
    <h2 id="pos-home-faq" className="pos-home__h2">{copy.faq.title}</h2>
    <div className="pos-home__faq">{copy.faq.items.map(x=><details key={x.q}><summary>{x.q}</summary><p>{x.a}</p></details>)}</div>
   </section>

   <section className="pos-home__night" aria-labelledby="pos-home-signup"><div className="pos-home__band pos-home__wrap pos-home__signup">
    <div><h2 id="pos-home-signup" className="pos-home__h2">{copy.signup.title}</h2><p className="pos-home__lead">{copy.signup.body}</p>
     <ul className="pos-home__points">{copy.signup.points.map(p=><li key={p}><Icon name="check" size={18}/>{p}</li>)}</ul></div>
    <div className="pos-home__auth pos-home__light" ref={authRef}>{authCard}</div>
   </div></section>
  </main>
  </div>
  <div className="pos-legacy">{children}</div>
 </PublicSiteShell>;
}
