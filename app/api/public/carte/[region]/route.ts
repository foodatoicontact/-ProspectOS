import {regionNotices} from '../../../../../src/server/home-notices';
// The figures of the homepage map for another region (src/home/map-regions.ts): the same counts, the same caches as
// app/api/public/carte. A region that is not open to sale, or an unknown word, is a 404 — never a read of the database.
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(_:Request,{params}:{params:Promise<{region:string}>}){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris'}).format(new Date());
 const p=await regionNotices((await params).region,today);
 if(!p)return Response.json({error:'NOT_FOUND'},{status:404,headers:{'Cache-Control':'public, max-age=300, s-maxage=3600'}});
 const edge=p.source==='live'?'s-maxage=3600, stale-while-revalidate=86400':'s-maxage=300';
 return Response.json(p,{headers:{'Cache-Control':`public, max-age=300, ${edge}`}});
}
