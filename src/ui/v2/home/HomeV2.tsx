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
import {Icon} from '../primitives.tsx';
import {PublicFooter,PublicHeader,PublicSiteShell} from '../public/PublicSite.tsx';
import type {Locale} from '../../../i18n/locale.ts';
import {VAT_PRICE_NOTE} from '../../../domain/legal.ts';
import {BETA_OFFER} from '../../../domain/pricing.ts';
import {HOME_COPY} from './copy.ts';
import {HOME_FONT_CSS} from './fonts.ts';
import {homePaletteCss} from './palette.ts';
import {DEFAULT_TRADE,OTHER_AT,TRADE_CHOICES,whyNow} from './trades.ts';
import {useNotices,zoneCounts} from './use-notices.ts';
import {count,euros,homePlans,period,plural} from './words.ts';
import {HOME_ZONES,inZone} from './zones.ts';
import {dayBefore} from '../../../home/notices-map.ts';

const NoticesMap=dynamic(()=>import('./NoticesMap.tsx'),{ssr:false});

export type HomeV2Props={locale:Locale;localeSwitch:ReactNode;authCard:ReactNode;onLocale:(l:Locale)=>void;
 cta:{label:string;sub:string|null};demoLabel:string;onDemo:()=>void;loginLabel:string;onLogin:()=>void;contactLabel:string;children?:ReactNode};
// The trade goes after the # : it fills the form's first field and never reaches a server log (a visitor may type anything).
const demoHref=(zone:string,activity='')=>`/demande-veille${zone?`?departement=${zone}`:''}${activity?`#activite=${encodeURIComponent(activity)}`:''}`;

export function HomeV2({locale,localeSwitch,authCard,onLocale,cta,demoLabel,onDemo,loginLabel,onLogin,contactLabel,children}:HomeV2Props){
 const copy=HOME_COPY[locale];
 const [tradeAt,setTradeAt]=useState(DEFAULT_TRADE);const trade=TRADE_CHOICES[tradeAt]!;const other=tradeAt===OTHER_AT;
 // `chosen`: the trade the page starts with is an example, only one the visitor picked is carried to the form.
 const [chosen,setChosen]=useState(false),[own,setOwn]=useState('');const setTrade=(i:number)=>{setTradeAt(i);setChosen(true)};
 const activity=other?own.trim():chosen?trade.label.fr:'';const href=(z:string)=>demoHref(z,activity);const ownField=useRef<HTMLInputElement>(null);
 const [zone,setZone]=useState('');const notices=useNotices();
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
 },[]);// eslint-disable-line react-hooks/exhaustive-deps
 // The map is fetched when the visitor is about to see it, never before the text is there.
 const [near,setNear]=useState(false);
 useEffect(()=>{const el=mapRef.current;if(!el||near)return;const io=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))setNear(true)},{rootMargin:'80px'});io.observe(el);return ()=>io.disconnect()},[near]);

 const week=notices.data?{n:zoneCounts(notices.data,zone,notices.data.days-7,notices.data.days-1),when:period(dayBefore(notices.data.to,6),notices.data.to,locale)}:null;
 const kindNow=([0,1,2] as const).find(k=>whyNow(trade,k,locale))??0;
 const reason=whyNow(trade,kindNow,locale)??'';const plans=homePlans(locale);
 const trades=(id:string)=><select id={id} value={tradeAt} onChange={e=>setTrade(Number(e.target.value))}>{TRADE_CHOICES.map((t,i)=><option key={t.key} value={i}>{t.label[locale]}</option>)}</select>;
 const demo=<a className="pos-btn pos-btn--primary pos-btn--lg" href={href(zone)} data-testid="home-demo-cta">{copy.hero.demo}</a>;
 const header=<PublicHeader labels={{...copy.nav,login:loginLabel,creations:locale==='en'?'New businesses (FR)':'Créations d’entreprises'}} locale={localeSwitch}
  login={<button type="button" className="pos-pbtn pos-pbtn--secondary pos-pbtn--sm" onClick={login}>{loginLabel}</button>}/>;
 return <PublicSiteShell className="pos-home" lang={locale} header={header} footer={<PublicFooter labels={{...copy.footer,contact:contactLabel}}/>}>
  <style href="pos-home-palette" precedence="default">{HOME_FONT_CSS+homePaletteCss()}</style>
  <div data-testid="home-v2">
  <main>
   <section className="pos-home__hero pos-home__night" aria-labelledby="pos-home-title">
    <div className="pos-home__pitch">
     <h1 id="pos-home-title" className="pos-home__title">{copy.hero.title}</h1>
     <p className="pos-home__subtitle">{copy.hero.subtitle}</p>
     <div className="pos-home__pick">
      <label htmlFor="pos-home-trade">{copy.hero.trade}{trades('pos-home-trade')}</label>
      <label htmlFor="pos-home-zone">{copy.hero.zone}<select id="pos-home-zone" value={zone} onChange={e=>setZone(e.target.value)}><option value="">{copy.hero.wholeRegion}</option>{HOME_ZONES.map(z=><option key={z.code} value={z.code}>{z.name} ({z.code})</option>)}</select></label>
     </div>
     {/* Owner decision (20 Dec. 2026): the demo is the main button; the trial is a secondary link. */}
     <div className="pos-home__ctas">{demo}
      <a className="pos-home__textlink" href="#inscription" data-testid="home-cta">{copy.hero.trial(BETA_OFFER.trialDays)}</a></div>
     {/* After the buttons: on a phone they must be seen without scrolling, above Safari's bar (owner's screenshots, 22 Dec. 2026). */}
     <p className="pos-home__week" aria-live="polite">{week&&<>{locale==='en'?'Published':'Publié'} {inZone(zone,locale)} {week.when}{locale==='en'?': ':'\u00a0: '}
      <b>{copy.map.counts.map((w,k)=>`${count(week.n[k]!,locale)} ${plural(week.n[k]!,w,locale)}`).join(', ')}</b>.</>}</p>
     {cta.sub&&<p className="pos-home__cta-sub">{cta.sub}</p>}
     <a className="pos-home__textlink pos-home__barometer" href="/creations-entreprises">{copy.hero.barometer}</a>
    </div>
    <div className="pos-home__map" ref={mapRef}>{near&&<NoticesMap locale={locale} trade={trade} zone={zone} notices={notices} demoHref={href}/>}</div>
   </section>

   <section className="pos-home__band pos-home__wrap" aria-labelledby="pos-home-call">
    <div className="pos-home__sell">
     <label htmlFor="pos-home-trade-2">{copy.phrase.trade}{trades('pos-home-trade-2')}</label>
     {other?<div className="pos-home__own" data-testid="home-own-trade">
       <label htmlFor="pos-home-own">{copy.own.label}<input id="pos-home-own" ref={ownField} type="text" maxLength={160} autoComplete="off" placeholder={copy.own.hint} value={own} onChange={e=>setOwn(e.target.value)}/></label>
       <p>{copy.own.note}</p>
       <a className="pos-btn pos-btn--primary pos-btn--md" href={href(zone)}>{copy.own.demo}</a></div>
      :<button type="button" className="pos-home__textlink" data-testid="home-other-trade" onClick={()=>{setTrade(OTHER_AT);requestAnimationFrame(()=>ownField.current?.focus())}}>{copy.own.link}</button>}
    </div>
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
     <a className="pos-home__textlink" href={p.watch?href(zone):'#inscription'} aria-label={`${p.watch?copy.pricing.ask:copy.pricing.try} : ${p.name}`}>{p.watch?copy.pricing.ask:copy.pricing.try}</a></li>)}</ul>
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
