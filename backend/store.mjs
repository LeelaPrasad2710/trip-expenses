import fs from 'node:fs/promises';
import path from 'node:path';
import {sample} from './sample.mjs';
export const demoUid='local-demo';
export async function openStore({demo,file=process.env.DATA_FILE||'data/demo.json'}){
 if(demo){
  await fs.mkdir(path.dirname(file),{recursive:true});
  let state;
  try{state=JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e; const t=sample();state={[t.id]:{trip:t,acl:{[demoUid]:'owner'},invites:{},ops:[]}};await fs.writeFile(file,JSON.stringify(state),{mode:0o600});}
  let queue=Promise.resolve();
  return {
   list:async uid=>Object.values(state).filter(r=>r.acl[uid]),
   get:async key=>state[key]?structuredClone(state[key]):null,
   findInvite:async hash=>Object.values(state).find(r=>r.invites[hash])?.trip.id,
   mutate(key,fn){const task=queue.then(async()=>{const original=state[key]?structuredClone(state[key]):null;const next=await fn(original);const draft={...state,[key]:next};await fs.writeFile(file+'.tmp',JSON.stringify(draft),{mode:0o600});await fs.rename(file+'.tmp',file);state=draft;return structuredClone(next)});queue=task.catch(()=>{});return task;},
   ping:async()=>true,close:async()=>{}
  };
 }
 if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required in production');
 const {Pool}=await import('pg');
 const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:true,max:5,connectionTimeoutMillis:8000,idleTimeoutMillis:30000,statement_timeout:15000});
 pool.on('error',()=>console.error('Idle database connection failed'));
 await pool.query(`CREATE TABLE IF NOT EXISTS trip_workspace_v2 (id text PRIMARY KEY, record jsonb NOT NULL);
 CREATE INDEX IF NOT EXISTS workspace_acl_idx ON trip_workspace_v2 USING GIN ((record->'acl'));
 CREATE INDEX IF NOT EXISTS workspace_invite_idx ON trip_workspace_v2 USING GIN ((record->'invites'));`);
 return {
  list:async uid=>(await pool.query("SELECT record FROM trip_workspace_v2 WHERE record->'acl' ? $1",[uid])).rows.map(r=>r.record),
  get:async key=>(await pool.query('SELECT record FROM trip_workspace_v2 WHERE id=$1',[key])).rows[0]?.record||null,
  findInvite:async hash=>(await pool.query("SELECT id FROM trip_workspace_v2 WHERE record->'invites' ? $1",[hash])).rows[0]?.id,
  async mutate(key,fn){const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[key]);const original=(await c.query('SELECT record FROM trip_workspace_v2 WHERE id=$1 FOR UPDATE',[key])).rows[0]?.record||null;const next=await fn(original);await c.query('INSERT INTO trip_workspace_v2(id,record) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET record=EXCLUDED.record',[key,JSON.stringify(next)]);await c.query('COMMIT');return next}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}},
  ping:async()=>{await pool.query('SELECT 1');return true},close:()=>pool.end()
 };
}
