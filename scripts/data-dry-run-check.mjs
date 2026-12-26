// Before « apply »: the SAME script at the SAME commit must have passed a dry run in the last 24 hours, started from main
// (owner decision, 22 Dec. 2026), by the very runner that applies (same commit of main). Reads on stdin the answer of the GitHub API « list workflow runs » (no secret: the run's
// own read-only token). The title of a run is written by the workflow itself (run-name), from its validated inputs.
//   … | node scripts/data-dry-run-check.mjs <script> <sha>
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const DAY=24*60*60*1000;
export const titleOf=(mode,script,sha)=>`${mode} · ${script} · ${sha}`;
/** The matching dry run, or null. `updated_at` is when it ended: a dry run approved late still counts from its end. */
export function dryRunOf(answer,script,sha,runner,now=Date.now()){
 const want=titleOf('dry-run',script,sha);
 return (Array.isArray(answer?.workflow_runs)?answer.workflow_runs:[]).find(r=>r.display_title===want&&r.event==='workflow_dispatch'&&r.head_branch==='main'&&/^[0-9a-f]{40}$/.test(runner??'')&&r.head_sha===runner
  &&r.path==='.github/workflows/production-data.yml'&&r.status==='completed'&&r.conclusion==='success'
  &&Number.isFinite(Date.parse(r.updated_at))&&now-Date.parse(r.updated_at)>=0&&now-Date.parse(r.updated_at)<=DAY)??null;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [script,sha]=process.argv.slice(2);let answer=null;
 try{answer=JSON.parse(readFileSync(0,'utf8'))}catch{/* refused below */}
 const run=script&&sha?dryRunOf(answer,script,sha,process.env.GITHUB_SHA):null;
 if(!run){console.error('DATA-RUNNER REFUSED: no successful dry run of this script at this commit in the last 24 hours, with this version of the runner');process.exit(1)}
 console.log(`Dry run found: run no. ${run.run_number}, ended ${run.updated_at}.`);
}
