// Pages « Créations d'entreprises » (owner decision, 30 nov. 2026). A page can only set its HTTP status before it renders,
// so the decision is taken here: if the figures of the zone are available (from the data cache — the last good version,
// kept across deployments — or read now), the page renders as usual; if they have never been read and the register does
// not answer, the answer is 503 with Retry-After — a temporary unavailability for search engines — never a 500 page.
// An unknown slug goes on to the page, which answers 404.
import {NextResponse,type NextRequest} from 'next/server';
import {cachedZoneCreations} from './src/server/creations-cache';

export const RETRY_AFTER_SECONDS=3600;
const UNAVAILABLE=`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Créations d’entreprises — momentanément indisponible · ProspectOS</title></head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem;color:#19342c">
<h1>Chiffres momentanément indisponibles</h1>
<p>La source officielle (BODACC) ne répond pas pour le moment. Les chiffres de cette page reviennent dès qu’elle répond.</p>
<p><a href="/creations-entreprises">Toutes les zones</a> · <a href="/">ProspectOS</a></p></body></html>`;

export async function proxy(request:NextRequest){
 const slug=request.nextUrl.pathname.split('/')[2]??'';
 try{await cachedZoneCreations(slug)}
 catch{
  return new NextResponse(UNAVAILABLE,{status:503,headers:{'Retry-After':String(RETRY_AFTER_SECONDS),'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8'}});
 }
 return NextResponse.next();
}

export const config={matcher:['/creations-entreprises/:zone']};
