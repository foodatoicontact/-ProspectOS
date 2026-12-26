// The homepage map's figures: counts per commune, day and kind, read in our own table of official notices (public_events,
// migration 045, fed every night by /api/cron/collect). Only four columns are read, none names a company or a person; the
// table itself stays closed to visitors. Kept for an hour in the data cache, so visits never multiply the reads. One region at a
// time, among those that can be chosen on the map (src/home/map-regions.ts).
import {unstable_cache} from 'next/cache';
import {createAdminClient} from './admin-client.ts';
import {MAP_DEPARTMENTS,MAP_KINDS,collectNotices,isLive,minLive,type NoticeRow,type NoticesPayload} from '../home/notices-map.ts';
import {HOME_REGION,openMapRegion} from '../home/map-regions.ts';
import recorded from '../home/notices-recorded.json';
import regions from '../home/notices-recorded-regions.json';

const RECORDED=recorded as unknown as NoticesPayload;
const cached=unstable_cache(async(today:string,departments:readonly string[])=>collectNotices(async(since,from,to)=>{
 const {data,error}=await createAdminClient().from('public_events').select('department,commune,kind,published_on')
  .in('department',[...departments]).in('kind',[...MAP_KINDS]).eq('status','ACTIVE').gte('published_on',since).order('id').range(from,to);
 if(error)throw Error('DATABASE_REQUEST_FAILED');
 return (data??[]) as NoticeRow[];
},today,departments),['home-notices-v2'],{revalidate:3600});

export async function homeNotices(today:string):Promise<NoticesPayload>{
 try{const live=await cached(today,MAP_DEPARTMENTS);return isLive(live)?live:RECORDED}catch{return RECORDED}
}
// Another region of the map; null when it cannot be chosen (a closed list: nothing a visitor writes reaches the database).
export async function regionNotices(slug:string,today:string):Promise<NoticesPayload|null>{
 const region=openMapRegion(slug);if(!region)return null;if(region.slug===HOME_REGION.slug)return homeNotices(today);
 const own=(regions as unknown as Record<string,NoticesPayload>)[region.slug]!;
 try{const live=await cached(today,region.departments.map(d=>d[0]));return isLive(live,minLive(own))?live:own}catch{return own}
}
