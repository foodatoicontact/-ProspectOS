// The homepage map's figures: counts per commune, day and kind, read in our own table of official notices (public_events,
// migration 045, fed every night by /api/cron/collect). Only four columns are read, none names a company or a person; the
// table itself stays closed to visitors. Kept for an hour in the data cache, so visits never multiply the reads.
import {unstable_cache} from 'next/cache';
import {createAdminClient} from './admin-client.ts';
import {MAP_DEPARTMENTS,MAP_KINDS,collectNotices,isLive,type NoticeRow,type NoticesPayload} from '../home/notices-map.ts';
import recorded from '../home/notices-recorded.json';

const RECORDED=recorded as unknown as NoticesPayload;
const cached=unstable_cache(async(today:string)=>collectNotices(async(since,from,to)=>{
 const {data,error}=await createAdminClient().from('public_events').select('department,commune,kind,published_on')
  .in('department',[...MAP_DEPARTMENTS]).in('kind',[...MAP_KINDS]).eq('status','ACTIVE').gte('published_on',since).order('id').range(from,to);
 if(error)throw Error('DATABASE_REQUEST_FAILED');
 return (data??[]) as NoticeRow[];
},today),['home-notices-v1'],{revalidate:3600});

export async function homeNotices(today:string):Promise<NoticesPayload>{
 try{const live=await cached(today);return isLive(live)?live:RECORDED}catch{return RECORDED}
}
