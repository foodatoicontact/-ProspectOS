import type {NextConfig} from 'next';
// Security headers on every page and API response (audit 2026-11-11, S1). The applied Content-Security-Policy only holds
// the directives that cannot break a script, a style or a request of the app: no framing by another site (clickjacking of
// the signed-in space), no <base> hijack, no plugin content. A full script/style policy needs nonces in the layout first.
// The public demo page /d/<token> sets its own stricter headers in its route (app/d/[token]/route.ts) and is left alone.
export const SECURITY_HEADERS=[
 {key:'Content-Security-Policy',value:"frame-ancestors 'none'; base-uri 'self'; object-src 'none'"},
 {key:'X-Frame-Options',value:'DENY'},
 {key:'X-Content-Type-Options',value:'nosniff'},
 {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
 // The app copies to the clipboard (allowed by default); it never uses the camera, the microphone, the location or payments.
 {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=(), payment=(), usb=()'},
];
// Production on a *.vercel.app address (prospectos-v0.vercel.app, the immutable deployment URLs) is sent to the same page
// on the public domain: 308, path and query kept (owner decision, 4 Dec. 2026: that address circulated publicly).
// - Production builds only (VERCEL_ENV, fixed at build): Preview deployments, also on *.vercel.app, are never redirected.
// - /api/ is never redirected: Vercel crons, the Stripe webhook and other machine calls do not follow redirects.
// - /_next/ assets are left alone, so a tab already open on the old address keeps loading until its next navigation.
export const PUBLIC_ORIGIN='https://prospectos.fr';
export function productionHostRedirects(env:Record<string,string|undefined>=process.env){
 if(env.VERCEL_ENV!=='production')return [];
 return [{source:'/:path((?!api/|api$|_next/).*)',has:[{type:'host' as const,value:'.*\\.vercel\\.app'}],destination:`${PUBLIC_ORIGIN}/:path`,permanent:true}];
}
export const COCKPIT_NOINDEX=[{key:'X-Robots-Tag',value:'noindex, nofollow'}];

const nextConfig:NextConfig={
 poweredByHeader:false,
 async redirects(){return productionHostRedirects()},
 async headers(){return [{source:'/((?!d/).*)',headers:SECURITY_HEADERS},
  // Owner decision (12 Dec. 2026): the admin cockpit is never indexed. A response header, not robots.txt (which would
  // publish its address). Its data stay refused server-side to non-admins by the admin functions and the API (403).
  {source:'/cockpit',headers:COCKPIT_NOINDEX},{source:'/cockpit/:path*',headers:COCKPIT_NOINDEX},
  // PWA (docs/PWA.md): the service worker is always re-checked, so a new version reaches every device at its next visit.
  {source:'/sw.js',headers:[{key:'Cache-Control',value:'no-cache, no-store, must-revalidate'},{key:'Service-Worker-Allowed',value:'/'}]}]},
};
export default nextConfig;
