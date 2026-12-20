import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Owner decision (6 Dec. 2026): the test CI runs on every pull request, stacked ones included (a PR based on another
// feature branch, often carrying a migration), and again when a PR is retargeted. Before, `pull_request: branches: [main]`
// left stacked PRs untested until they were retargeted — and a retarget alone fired nothing.
const ci=readFileSync('.github/workflows/ci.yml','utf8');
const on=ci.slice(ci.indexOf('\non:'),ci.indexOf('\npermissions:'));

test('pull requests are tested whatever their base branch',()=>{
 const pr=on.slice(on.indexOf('pull_request:'),on.indexOf('push:'));
 assert.ok(pr.length>0,'pull_request trigger present');
 assert.doesNotMatch(pr,/branches/,'no base-branch filter on pull_request');
 assert.match(pr,/types: \[opened, synchronize, reopened, edited\]/);
});

test('a retarget runs the tests; a title or body edit does not',()=>{
 assert.match(ci,/\n  test:\n    if: github\.event_name != 'pull_request' \|\| github\.event\.action != 'edited' \|\| github\.event\.changes\.base != null\n/);
});

test('pushes to main are still tested, and the production guard still runs before npm ci',()=>{
 assert.match(on,/push:\n    branches: \[main\]/);
 assert.ok(ci.indexOf('node scripts/refuse-production.mjs CI')<ci.indexOf('npm ci'));
});

// Owner decision (20 Dec. 2026): the CI must run on every pull request whatever files it touches — a PR that only changes
// .github/ (a workflow) must still run the guard tests of the workflows. No path or exclusion filter on any trigger.
test('no path or exclusion filter on the CI triggers',()=>{
 assert.ok(on.includes('pull_request:')&&on.includes('push:'),'triggers block found');
 for(const filter of ['paths','paths-ignore','branches-ignore','tags-ignore'])
  assert.doesNotMatch(on,new RegExp(`^\\s*${filter}\\s*:`,'m'),`the CI triggers must not use ${filter}`);
 assert.doesNotMatch(ci,/dorny\/paths-filter|tj-actions\/changed-files/,'no changed-files action deciding whether tests run');
});
