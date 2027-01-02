// Pages « Créations d'entreprises » (owner decision, 30 nov. 2026). A page can only set its HTTP status before it renders,
// so the decision is taken here: if figures are stored for the zone (public.creation_figures, migration 061), the page
// renders them — the last good version, kept whatever happens to the source; if none were ever computed, or the database
// does not answer, the answer is 503 with Retry-After (a temporary unavailability for search engines), never a 500 page.
// An unknown slug goes on to the page, which answers 404. A zone found once is remembered for 10 minutes per instance.
import {NextResponse,type NextRequest} from 'next/server';
import {zoneBySlug} from './src/domain/company-creations';
import {readCreationFigures} from './src/server/creation-figures';
import {PAPER} from './src/ui/v2/home/palette';

export const RETRY_AFTER_SECONDS=3600;
const KNOWN_TTL_MS=10*60*1000;
const known=new Map<string,number>();
const UNAVAILABLE=`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Créations d’entreprises — momentanément indisponible · ProspectOS</title></head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem;color:${PAPER.ink};background:${PAPER.bg}">
<h1>Chiffres momentanément indisponibles</h1>
<p>Les chiffres de cette zone ne sont pas encore disponibles. Ils sont calculés chaque jour à partir du BODACC.</p>
<p><a href="/creations-entreprises">Toutes les zones</a> · <a href="/">ProspectOS</a></p></body></html>`;
const unavailable=()=>new NextResponse(UNAVAILABLE,{status:503,headers:{'Retry-After':String(RETRY_AFTER_SECONDS),'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8'}});

export async function proxy(request:NextRequest){
 const slug=request.nextUrl.pathname.split('/')[2]??'';
 if(!zoneBySlug(slug))return NextResponse.next();
 if((known.get(slug)??0)>Date.now())return NextResponse.next();
 try{if(!(await readCreationFigures(slug)))return unavailable()}
 catch{return unavailable()}
 known.set(slug,Date.now()+KNOWN_TTL_MS);
 return NextResponse.next();
}

export const config={matcher:['/creations-entreprises/:zone']};
