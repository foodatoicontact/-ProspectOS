// ProspectOS Bêta — the single commercial offer, and pure helpers to read the counters the server returns.
// The server is the source of truth: the limits below only mirror migration 016's defaults for the pricing
// copy and its tests; every quota decision is taken in the database (enforce_plan_limit) and the browser
// only DISPLAYS what get_commercial_usage() answers. Nothing here can grant or extend an action.
export const BETA_OFFER={
 priceEurExclVatPerMonth:49,
 trialDays:7,
 trial:{discovery:20,analysis:50,aiOffer:5},
 paid:{discovery:100,analysis:250,aiOffer:25},
} as const;

export type CommercialUsage={
 plan:'BETA'|'PAID'|'PRO'|'TEAM'|'ENTERPRISE'|'INTERNAL'|null;seats?:number;status?:string;period_start?:string;period_end?:string;active?:boolean;usage_period_start?:string;usage_period_end?:string;
 discovery_used?:number;discovery_limit?:number;analysis_used?:number;analysis_limit?:number;ai_offer_used?:number;ai_offer_limit?:number;
 // AI outreach (migration 028): present only when the plan has a configured limit.
 ai_outreach_used?:number;ai_outreach_limit?:number;
};
export type Counter={used:number;limit:number;reached:boolean};
export type UsageView={kind:'trial'|'paid';seats:number|null;active:boolean;periodEnd:string;daysLeft:number;discovery:Counter;analysis:Counter;aiOffer:Counter;aiOutreach:Counter|null};

const DAY=86400000;
const count=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:null;
// Whole days left before `end` (rounded up, never negative): "ends in 3 days" until the last moment.
export function daysLeft(end:string,now=Date.now()):number{
 const t=new Date(end).getTime();return Number.isFinite(t)?Math.max(0,Math.ceil((t-now)/DAY)):0;
}
// null when there is nothing to show: no entitlement, INTERNAL (unlimited), or an answer that is not the
// expected shape (migration 016 not applied yet → the account route answers usage:null).
// 089: the counters cover a monthly window (the whole period for a monthly subscription or a trial; a month on the
// anniversary day for an annual one). « Remis à zéro le … » is the end of that window; an older server: the period end.
const resetsAt=(u:CommercialUsage)=>typeof u.usage_period_end==='string'&&Number.isFinite(new Date(u.usage_period_end).getTime())?u.usage_period_end:u.period_end!;
export function usageView(raw:unknown,now=Date.now()):UsageView|null{
 if(!raw||typeof raw!=='object')return null;
 const u=raw as CommercialUsage;
 if(u.plan!=='BETA'&&u.plan!=='PAID'&&u.plan!=='PRO'&&u.plan!=='TEAM'&&u.plan!=='ENTERPRISE')return null;
 const du=count(u.discovery_used),dl=count(u.discovery_limit),au=count(u.analysis_used),al=count(u.analysis_limit),ou=count(u.ai_offer_used),ol=count(u.ai_offer_limit);
 if(du===null||dl===null||au===null||al===null||ou===null||ol===null||typeof u.period_end!=='string'||!Number.isFinite(new Date(u.period_end).getTime()))return null;
 const active=u.active===true&&new Date(u.period_end).getTime()>now;
 // Its own counter, never mixed with the others; an answer without it (older server) still shows the rest.
 const ru=count(u.ai_outreach_used),rl=count(u.ai_outreach_limit);
 return {
  kind:u.plan==='BETA'?'trial':'paid',seats:u.plan==='TEAM'&&count(u.seats)!==null?count(u.seats):null,active,periodEnd:resetsAt(u),daysLeft:daysLeft(u.period_end,now),
  discovery:{used:du,limit:dl,reached:du>=dl},analysis:{used:au,limit:al,reached:au>=al},aiOffer:{used:ou,limit:ol,reached:ou>=ol},aiOutreach:ru!==null&&rl!==null?{used:ru,limit:rl,reached:ru>=rl}:null,
 };
}
// Supabase Auth refuses a new confirmation e-mail sent too soon to the SAME address (« only request this after N seconds »).
// That is not a failure of the user: the first e-mail is on its way. The project's hourly limit shares the same code but means
// the opposite — nothing left (auth-ux.ts, mailNotSent) — so the code alone is never enough (Owner request (26 Dec. 2026)).
export function isEmailRateLimitError(error:unknown):boolean{
 if(!error||typeof error!=='object')return false;
 const e=error as {message?:unknown};
 const message=typeof e.message==='string'?e.message:'';
 return /only request this after/i.test(message);
}
