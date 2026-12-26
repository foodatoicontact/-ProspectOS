// The figures of one region of the homepage map: its own departments read, its own recorded month when the read fails or is not
// a real collection. Pure (the read is passed in by src/server/home-notices.ts), so that it is tested for what it returns.
import {openMapRegion} from './map-regions.ts';
import {isLive,minLive,type NoticesPayload} from './notices-map.ts';

export async function regionFigures(slug:string,read:(departments:readonly string[])=>Promise<NoticesPayload|null>,recorded:Record<string,NoticesPayload>):Promise<NoticesPayload|null>{
 const region=openMapRegion(slug);if(!region)return null;
 const own=recorded[region.slug]!;
 try{const live=await read(region.departments.map(d=>d[0]));return isLive(live,minLive(own))?live:own}catch{return own}
}
