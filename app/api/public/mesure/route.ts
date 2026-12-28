import {createAdminClient} from '../../../../src/server/admin-client';
import {recordPublicEvent} from '../../../../src/server/public-events';

// The three counts of the department pages (src/analytics/public-events.ts, owner request of 28 Dec. 2026). Posts of our own pages only,
// a few characters, and always the same empty answer: a count never tells a visitor anything and never breaks a page.
export const dynamic='force-dynamic';
export const runtime='nodejs';
const done=()=>new Response(null,{status:204,headers:{'cache-control':'no-store'}});

export async function POST(request:Request){
 const origin=request.headers.get('origin'),host=request.headers.get('host');
 try{if(!origin||!host||new URL(origin).host!==host)return done()}catch{return done()}
 const raw=await request.text();if(raw.length>100)return done();
 let body:unknown;try{body=JSON.parse(raw)}catch{return done()}
 const outcome=await recordPublicEvent(body,{agent:request.headers.get('user-agent'),address:(request.headers.get('x-forwarded-for')??'').split(',')[0]!.trim()||'unknown'},
  {admin:()=>{try{return createAdminClient()}catch{return null}},now:()=>new Date(),log:line=>console.warn(JSON.stringify(line))});
 if(outcome==='failed'||outcome==='capped'||outcome==='no_writer')console.warn(JSON.stringify({component:'public-events',outcome}));
 return done();
}
