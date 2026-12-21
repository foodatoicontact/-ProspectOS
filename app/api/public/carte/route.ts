import {homeNotices} from '../../../../src/server/home-notices';
// The figures of the homepage map (src/home/notices-map.ts): counts of official notices per commune and day, nothing else.
// Always an answer: without a real collection in the database, or if it does not answer, the recorded figures and their
// dates. Live figures stay an hour at the edge; the recorded ones five minutes, so the live ones come back quickly.
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris'}).format(new Date());
 const p=await homeNotices(today);
 const edge=p.source==='live'?'s-maxage=3600, stale-while-revalidate=86400':'s-maxage=300';
 return Response.json(p,{headers:{'Cache-Control':`public, max-age=300, ${edge}`}});
}
