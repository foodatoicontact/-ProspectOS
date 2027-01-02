// Owner decision (5 Dec. 2026, migration 067): ProspectOS never writes to a prospect by e-mail. The Self-Outreach engine
// (its code, its daily job, its screen, its API) is removed; the transactional e-mail to ProspectOS's own users stays
// (morning recap, notifications, dedicated watch, partner statements, the public forms' internal notification).
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';

const root=new URL('..',import.meta.url).pathname;
const read=(p:string)=>readFileSync(join(root,p),'utf8');
const files=(dir:string):string[]=>readdirSync(join(root,dir)).flatMap(n=>{const p=join(dir,n);return statSync(join(root,p)).isDirectory()?files(p):/\.(ts|tsx)$/.test(n)?[p]:[]});
const code=[...files('src'),...files('app')];

test('no prospecting e-mail: no engine, no daily job, no screen, no API route',()=>{
 for(const p of ['src/self-outreach','src/components/SelfOutreachPanel.tsx','app/api/cron/self-outreach'])assert.ok(!existsSync(join(root,p)),p);
 const vercel=JSON.parse(read('vercel.json'));
 assert.ok(!vercel.crons.some((c:{path:string})=>/outreach/.test(c.path)),'no outreach job');
 for(const f of code){const s=read(f);
  assert.doesNotMatch(s,/self-outreach\/|handleSelfOutreach|SelfOutreachPanel|self_outreach_enabled/,f);
  assert.doesNotMatch(s,/outreach_(campaigns|contacts|candidates|messages|inbound|meetings|daily_counters)\b|claim_outreach_sends|complete_outreach_send/,f);
 }
});

test('the SMTP transport lives in src/mail only, and every sender writes to ProspectOS users or its own mailbox',()=>{
 const smtpUsers=code.filter(f=>/smtpTransportFrom|from 'nodemailer'|import\('nodemailer'\)/.test(read(f))).sort();
 // Owner decision (12-14 Dec. 2026, self-service watch): the watch writes to the administrator (lists to validate,
 // noon reminder) and to the subscriber once their list is validated — never to a prospected company.
 // Owner decision (14 Dec. 2026, self-service watch): the daily cockpit job tells the administrator — and only them — when the
 // watch's coverage check is missing or older than 26 hours.
 assert.deepEqual(smtpUsers,['app/api/cron/bodacc-quality/route.ts','app/api/cron/cockpit/route.ts','app/api/cron/dedicated-statements/route.ts','app/api/cron/morning-digest/route.ts',
  'app/api/cron/partner-statements/route.ts',
  // Owner decision (20 Dec. 2026, migration 093): one e-mail on day 6 of the trial, to the trial's own user, never a follow-up.
  'app/api/cron/trial-reminders/route.ts','app/api/cron/watch/[step]/route.ts','app/api/public/demande-prospects/route.ts','app/api/public/demande-veille/route.ts','app/api/public/partenaires/route.ts',
  'app/d/[token]/route.ts','src/dedicated/send.ts','src/mail/transport.ts',
  // Owner request (27 Dec. 2026): the owner is told, at the owner's own address, when a list « Aujourd'hui » could not be saved.
  'src/server/ops-alert.ts','src/watch/send.ts'],'the transactional senders only (no new one without a decision)');
 const t=read('src/mail/transport.ts');
 assert.doesNotMatch(t,/createSmtpTransport|SELF_OUTREACH|selfOutreach/);
 assert.match(read('src/mail/config.ts'),/export function smtpConfig/);
});

test('kept: « Préparer le message » (drafts a person copies) and its writing style',()=>{
 const route=read('app/api/v1/[...path]/route.ts');
 assert.match(route,/db\.from\('outreach_style_profiles'\)/);
 assert.match(route,/db\.from\('outreach'\)\.insert/);
});
