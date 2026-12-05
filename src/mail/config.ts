// Transactional e-mail to ProspectOS's own users (owner decision, 5 Dec. 2026): the morning recap, account and partner
// notifications, the dedicated watch, the public forms' acknowledgements. Prospecting e-mail no longer exists (migration
// 067): nothing here can write to a prospect.
// The SMTP credentials are read here only, server-side; they are never returned, logged or put in an error. The
// variable names (OUTREACH_SMTP_*, OUTREACH_FROM_*) are those already set in production.
export type Env=Record<string,string|undefined>;
const int=(v:string|undefined,def:number,min:number,max:number)=>{const n=Number.parseInt(v??'',10);return Number.isFinite(n)&&n>=min&&n<=max?n:def};

export type SmtpConfig={host:string;port:number;secure:boolean;user:string;password:string;fromEmail:string;fromName:string};
const EMAIL=/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
export function smtpConfig(env:Env):SmtpConfig|null{
 const host=env.OUTREACH_SMTP_HOST?.trim(),user=env.OUTREACH_SMTP_USER?.trim(),password=env.OUTREACH_SMTP_PASSWORD,from=env.OUTREACH_FROM_EMAIL?.trim().toLowerCase();
 if(!host||!user||!password||!from||!EMAIL.test(from))return null;
 const port=int(env.OUTREACH_SMTP_PORT,465,1,65535);
 // 465 = implicit TLS; any other port must upgrade with STARTTLS (required, never plaintext).
 return {host,port,secure:port===465,user,password,fromEmail:from,fromName:(env.OUTREACH_FROM_NAME??'').replace(/[\r\n"<>]/g,'').trim().slice(0,80)};
}
