// A LOCAL stand-in for the Supabase Management API "run a query" endpoint, for tests/production-migrate-api-realpg.sh
// only. It reproduces the behaviour checked on the real endpoint (13 Dec. 2026, staging, read only): the whole query
// string is sent as ONE message to PostgreSQL (statements between begin; and commit; share one transaction, the first
// error stops everything and nothing is kept), and the rows of the last result come back as JSON objects.
// Usage: node fake-supabase-sql-api.cjs <port> <dir>   (dir holds: token, the expected bearer token; psql.json, the psql
// argv to reach the "production" database; requests.log, written; lose-answer / lose-request, one-shot switches).
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const [port,dir]=process.argv.slice(2);
const PRD='vptqxhlxwiljfbkybqej';
const psql=JSON.parse(fs.readFileSync(path.join(dir,'psql.json'),'utf8'));
const token=fs.readFileSync(path.join(dir,'token'),'utf8').trim();
const once=f=>{const p=path.join(dir,f);if(fs.existsSync(p)){fs.unlinkSync(p);return true}return false};
http.createServer((req,res)=>{
 let body='';req.on('data',c=>body+=c);req.on('end',()=>{
  fs.appendFileSync(path.join(dir,'requests.log'),`${req.method} ${req.url} auth=${req.headers.authorization===`Bearer ${token}`?'ok':'bad'}\n`);
  const send=(code,obj)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(obj))};
  if(req.method!=='POST'||req.url!==`/v1/projects/${PRD}/database/query`)return send(404,{message:'not found'});
  if(req.headers.authorization!==`Bearer ${token}`)return send(401,{message:'Unauthorized'});
  let q;try{q=JSON.parse(body).query}catch{return send(400,{message:'bad json'})}
  if(typeof q!=='string')return send(400,{message:'query required'});
  const write=!/set transaction read only/.test(q);      // the switches only hit migration requests
  if(write&&once('lose-request'))return req.socket.destroy();            // dropped before reaching the database
  const r=spawnSync(psql[0],[...psql.slice(1),'-tA','-c',q],{encoding:'utf8'});
  if(write&&once('lose-answer'))return req.socket.destroy();             // ran, but the answer never arrives
  if(r.status!==0)return send(400,{message:`Failed to run sql query: ${r.stderr}`});
  const out=r.stdout.replace(/\n$/,'');
  send(201,out===''?[]:[{j:out}]);
 });
}).listen(Number(port),'127.0.0.1');
