// Owner decision (12 Dec. 2026): « Recalculer » on Aujourd'hui at every screen size, and a computation made by an engine
// version that is no longer current is recomputed at the next opening, whatever its age.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shouldRecompute,TODAY_RECOMPUTE_TTL_MS} from '../src/ux/zero-friction.ts';
import {NBA_DEFAULT_CONFIG,TRADE_EVENT_V14} from '../src/nba/engine.ts';
import {PROFILE_ZONE_VERSION} from '../src/nba/profile-zone.ts';
import {CURRENT_NBA_VERSIONS} from '../src/nba/api.ts';
const read=(p:string)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const NOW=new Date('2026-12-12T21:00:00Z');
const fresh=new Date(NOW.getTime()-60_000).toISOString();

test('an outdated engine version recomputes even a fresh computation; a current one keeps the 6 h rule', ()=>{
 assert.equal(shouldRecompute('open',fresh,NOW,true),true);
 assert.equal(shouldRecompute('open',fresh,NOW,false),false);
 assert.equal(shouldRecompute('open',fresh,NOW),false,'default: unchanged behaviour');
 assert.equal(shouldRecompute('open',new Date(NOW.getTime()-TODAY_RECOMPUTE_TTL_MS).toISOString(),NOW,false),true);
});

test('the current versions are exactly the ones the engine can write; the previous profile version is outdated', ()=>{
 assert.deepEqual([...CURRENT_NBA_VERSIONS].sort(),[NBA_DEFAULT_CONFIG.version,TRADE_EVENT_V14.version,PROFILE_ZONE_VERSION].sort());
 assert.ok(!CURRENT_NBA_VERSIONS.includes('nba-v1.5-2026-12'),'the demo 77 rows of 12 Dec. are recomputed at the next opening');
 const api=read('src/nba/api.ts');
 assert.match(api,/select\('computed_at,config_version'\)/);
 assert.match(api,/shouldRecompute\(reason as RecomputeReason,last,now,version!==null&&!CURRENT_NBA_VERSIONS\.includes\(version\)\)/);
});

test('Aujourd\'hui shows « Recalculer », never hidden on a small screen, with the same server action as « À faire »', ()=>{
 const ui=read('src/ui/v2/today/TodayV2.tsx');
 assert.match(ui,/data-testid="today-recompute"/);
 assert.match(ui,/recompute:'Recalculer'/);
 assert.match(ui,/api\(`projects\/\$\{projectId\}\/next-best-actions\/compute`,'POST',\{\}\)/);
 const css=read('src/ui/v2/today/today.css');
 assert.doesNotMatch(css,/pos-today__recompute[^}]*display:\s*none/);
 assert.doesNotMatch(css,/@media[^{]*\{[^}]*pos-today__recompute/);
});
