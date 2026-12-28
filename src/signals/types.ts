import {z} from 'zod';
import {SIGNAL_TYPES,SIGNAL_PROVIDERS,SIGNAL_SOURCE_TYPES} from './kinds.ts';
// The closed lists and the confidence rule are in kinds.ts, which the pages read without the validation library.
export * from './kinds.ts';

const publicUrl=z.string().max(2048).url().refine(v=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}},'HTTP(S) requis');
const isoDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// What a provider (or the user) hands to save_signals. No status, no confidence: the database decides both.
export const SignalCandidateSchema=z.object({
 provider:z.enum(SIGNAL_PROVIDERS),
 signal_type:z.enum(SIGNAL_TYPES),
 title:z.string().trim().min(1).max(300),
 excerpt:z.string().trim().min(1).max(500),
 source_url:publicUrl,
 source_type:z.enum(SIGNAL_SOURCE_TYPES),
 event_date:isoDate.nullable().optional(),
 published_at:z.string().datetime({offset:true}).nullable().optional(),
 observed_at:z.string().datetime({offset:true}),
 matched_terms:z.array(z.string().min(1).max(80)).max(20).default([]),
 content_hash:z.string().regex(/^[0-9a-f]{64}$/),
 event_key:z.string().min(1).max(200),
 raw_metadata:z.record(z.string(),z.unknown()).default({}),
}).strict();
export type SignalCandidate=z.infer<typeof SignalCandidateSchema>;

// The project's explicit choices (save_intent_profile): weights per signal type (0–50) and the relevance words.
export const IntentProfileSchema=z.object({
 types:z.partialRecord(z.enum(SIGNAL_TYPES),z.number().int().min(0).max(50)),
 terms:z.array(z.string().trim().min(2).max(80)).max(30).default([]),
}).strict();
export type IntentProfile=z.infer<typeof IntentProfileSchema>;
