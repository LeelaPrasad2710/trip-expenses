import fs from 'node:fs/promises';
import path from 'node:path';
import {sample} from './sample.mjs';
export const demoUid='local-demo';
export async function openStore({demo,file=process.env.DATA_FILE||'data/demo.json'}){
 if(demo){
  await fs.mkdir(path.dirname(file),{recursive:true});
  let state;
  try{state=JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e; const t=sample();state={[t.id]:{trip:t,acl:{[demoUid]:'owner'},invites:{},ops:[]}};await fs.writeFile(file,JSON.stringify(state),{mode:0o600});}
  let profiles={};const profileFile=file+'.profiles.json';try{profiles=JSON.parse(await fs.readFile(profileFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  let documents={};const docsFile=file+'.documents.json';try{documents=JSON.parse(await fs.readFile(docsFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  let queue=Promise.resolve();
  return {
   // Ordinary workspace sync never needs private payment proofs or request history.
   list:async uid=>Object.values(state).filter(r=>Object.hasOwn(r.acl,uid)).map(r=>{const copy=structuredClone(r);if(copy.paymentCenter)copy.paymentCenter.transactions=copy.paymentCenter.transactions.map(({proof,proofHash,reference,...x})=>x);return copy}),
   getProfile:async uid=>Object.hasOwn(profiles,uid)?structuredClone(profiles[uid]):null,
   getProfiles:async uids=>Object.fromEntries(uids.filter(u=>Object.hasOwn(profiles,u)).map(u=>[u,structuredClone(profiles[u])])),
   setProfile(uid,profile){const task=queue.then(async()=>{const draft={...profiles,[uid]:profile};await fs.writeFile(profileFile+'.tmp',JSON.stringify(draft),{mode:0o600});await fs.rename(profileFile+'.tmp',profileFile);profiles=draft;return structuredClone(profile)});queue=task.catch(()=>{});return task},
   getProfileDocuments:async uid=>Object.hasOwn(documents,uid)?documents[uid]:null,
   mutateProfileDocuments(uid,fn){const task=queue.then(async()=>{const next=await fn(Object.hasOwn(documents,uid)?documents[uid]:null);const draft={...documents};if(next===null)delete draft[uid];else Object.defineProperty(draft,uid,{value:next,writable:true,enumerable:true,configurable:true});await fs.writeFile(docsFile+'.tmp',JSON.stringify(draft),{mode:0o600});await fs.rename(docsFile+'.tmp',docsFile);documents=draft;return next});queue=task.catch(()=>{});return task},
   get:async key=>state[key]?structuredClone(state[key]):null,
   findInvite:async hash=>Object.values(state).find(r=>r.invites[hash])?.trip.id,
   mutate(key,fn){const task=queue.then(async()=>{const original=state[key]?structuredClone(state[key]):null;const next=await fn(original);const draft={...state};if(next===null)delete draft[key];else draft[key]=next;await fs.writeFile(file+'.tmp',JSON.stringify(draft),{mode:0o600});await fs.rename(file+'.tmp',file);state=draft;return structuredClone(next)});queue=task.catch(()=>{});return task;},
   putMediaPreview:async(id,preview)=>{const d=file+'.previews';await fs.mkdir(d,{recursive:true});await fs.writeFile(path.join(d,id),preview,{mode:0o600})},
   getMediaPreviews:async ids=>Object.fromEntries(await Promise.all(ids.map(async id=>[id,await fs.readFile(path.join(file+'.previews',id),'utf8').catch(()=>undefined)]))),
   deleteMediaPreview:async id=>fs.rm(path.join(file+'.previews',id),{force:true}),
   ping:async()=>true,close:async()=>{}
  };
 }
 if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required in production');
 const {Pool}=await import('pg');
 const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:true,max:5,connectionTimeoutMillis:8000,idleTimeoutMillis:30000,statement_timeout:15000});
 pool.on('error',()=>console.error('Idle database connection failed'));
 await pool.query(`CREATE TABLE IF NOT EXISTS trip_workspace_v2 (id text PRIMARY KEY, record jsonb NOT NULL);
 CREATE INDEX IF NOT EXISTS workspace_acl_idx ON trip_workspace_v2 USING GIN ((record->'acl'));
 CREATE INDEX IF NOT EXISTS workspace_invite_idx ON trip_workspace_v2 USING GIN ((record->'invites'));
 CREATE TABLE IF NOT EXISTS trip_user_profiles (uid text PRIMARY KEY, profile jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS trip_media_previews (id text PRIMARY KEY, preview text NOT NULL);
 CREATE TABLE IF NOT EXISTS trip_profile_documents (uid text PRIMARY KEY, encrypted text NOT NULL);`);
 return {
  list:async uid=>(await pool.query("SELECT CASE WHEN record ? 'paymentCenter' THEN jsonb_set(record, '{paymentCenter,transactions}', COALESCE((SELECT jsonb_agg(x - 'proof' - 'proofHash' - 'reference') FROM jsonb_array_elements(record->'paymentCenter'->'transactions') x), '[]'::jsonb)) ELSE record END AS record FROM trip_workspace_v2 WHERE record->'acl' ? $1",[uid])).rows.map(r=>r.record),
  getProfile:async uid=>(await pool.query('SELECT profile FROM trip_user_profiles WHERE uid=$1',[uid])).rows[0]?.profile||null,
  getProfiles:async uids=>Object.fromEntries((await pool.query('SELECT uid,profile FROM trip_user_profiles WHERE uid=ANY($1::text[])',[uids])).rows.map(r=>[r.uid,r.profile])),
  setProfile:async(uid,profile)=>{await pool.query('INSERT INTO trip_user_profiles(uid,profile) VALUES($1,$2) ON CONFLICT(uid) DO UPDATE SET profile=EXCLUDED.profile',[uid,JSON.stringify(profile)]);return profile},
  getProfileDocuments:async uid=>(await pool.query('SELECT encrypted FROM trip_profile_documents WHERE uid=$1',[uid])).rows[0]?.encrypted||null,
  async mutateProfileDocuments(uid,fn){const c=await pool.connect();try{await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",['profile-documents:'+uid]);const old=(await c.query('SELECT encrypted FROM trip_profile_documents WHERE uid=$1 FOR UPDATE',[uid])).rows[0]?.encrypted||null;const next=await fn(old);if(next===null)await c.query('DELETE FROM trip_profile_documents WHERE uid=$1',[uid]);else await c.query('INSERT INTO trip_profile_documents(uid,encrypted) VALUES($1,$2) ON CONFLICT(uid) DO UPDATE SET encrypted=EXCLUDED.encrypted',[uid,next]);await c.query('COMMIT');return next}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}},
  get:async key=>(await pool.query('SELECT record FROM trip_workspace_v2 WHERE id=$1',[key])).rows[0]?.record||null,
  findInvite:async hash=>(await pool.query("SELECT id FROM trip_workspace_v2 WHERE record->'invites' ? $1",[hash])).rows[0]?.id,
  async mutate(key,fn){const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[key]);const original=(await c.query('SELECT record FROM trip_workspace_v2 WHERE id=$1 FOR UPDATE',[key])).rows[0]?.record||null;const next=await fn(original);if(next===null)await c.query('DELETE FROM trip_workspace_v2 WHERE id=$1',[key]);else await c.query('INSERT INTO trip_workspace_v2(id,record) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET record=EXCLUDED.record',[key,JSON.stringify(next)]);await c.query('COMMIT');return next}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}},
  putMediaPreview:async(id,preview)=>{await pool.query('INSERT INTO trip_media_previews(id,preview) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET preview=EXCLUDED.preview',[id,preview])},
  getMediaPreviews:async ids=>Object.fromEntries((await pool.query('SELECT id,preview FROM trip_media_previews WHERE id=ANY($1::text[])',[ids])).rows.map(r=>[r.id,r.preview])),
  deleteMediaPreview:async id=>{await pool.query('DELETE FROM trip_media_previews WHERE id=$1',[id])},
  ping:async()=>{await pool.query('SELECT 1');return true},close:()=>pool.end()
 };
}
