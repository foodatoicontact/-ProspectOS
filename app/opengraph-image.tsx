import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {PRODUCT_CAPTURE_ALT} from '../src/domain/seo';

// Owner decision (19 Dec. 2026): the share image is a real, blurred capture of the Today screen (public/
// prospectos-veille-entreprises-capture.png, 1200×630), no longer a text card. Generated at build time from the file.
export const alt=PRODUCT_CAPTURE_ALT;
export const size={width:1200,height:630};
export const contentType='image/png';

export default async function Image(){
  const png=await readFile(join(process.cwd(),'public','prospectos-veille-entreprises-capture.png'));
  return new Response(new Uint8Array(png),{headers:{'content-type':contentType}});
}
