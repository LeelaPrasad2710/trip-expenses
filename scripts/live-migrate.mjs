/**
 * Explicit single-owner legacy -> V2 conversion. Read-only dry run by default.
 * Apply is an atomic insert into trip_workspace_v2 only, with no updates/deletes
 * of the legacy tables. The operator MUST stop legacy writers first.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {Pool,types} from 'pg';
import dotenv from 'dotenv';
import {convertLegacy} from '../import-old-data.mjs';
import {readOriginalSource} from './live-source.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const stable=v=>Array.isArray(v)?v.map(stable):v instanceof Date?v.toISOString():v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
const sortedRows=rows=>[...rows].sort((a,b)=>String(a.id??a.trip_id).localeCompare(String(b.id??b.trip_id))||hash(a).localeCompare(hash(b)));
const validUid=uid=>typeof uid==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(uid)&&!['__proto__','constructor','prototype'].includes(uid);

export function planLiveMigration(snapshot,ownerUid){
 if(!validUid(ownerUid))throw Error('Enter the exact Firebase Authentication User UID for your verified Google account.');
 const converted=convertLegacy(snapshot);
 const report=converted.report;
 const knownTripIds=new Set(snapshot.trips.map(t=>String(t.trip_id)));
 const orphanLogs=snapshot.logs.filter(l=>!knownTripIds.has(String(l.trip_id))).map(l=>String(l.id));
 const duplicateTripIds=snapshot.trips.length-knownTripIds.size;
 const sumSource=report.imported.reduce((s,t)=>s+t.originalExpenseTotalMinor,0);
 const sumV2=report.imported.reduce((s,t)=>s+t.importedExpenseTotalMinor,0);
 const importedRows=report.imported.reduce((s,t)=>s+t.expensesImported,0);
 const importedLogs=Object.values(converted.records).reduce((s,r)=>s+r.trip.logs.length,0);
 const snapshotHash=hash({trips:sortedRows(snapshot.trips),expenses:sortedRows(snapshot.expenses),logs:sortedRows(snapshot.logs)});
 const blockers=[];
 if(!snapshot.trips.length)blockers.push('No legacy trips were found; verify the database connection.');
 if(report.skippedTrips.length||report.skippedExpenses.length||report.orphanExpenses.length||orphanLogs.length||duplicateTripIds)blockers.push('Some records are invalid, orphaned or duplicated. Review the private snapshot and report before deployment.');
 if(report.imported.length!==snapshot.trips.length||importedRows!==snapshot.expenses.length||importedLogs!==snapshot.logs.length||sumSource!==sumV2)blockers.push('Trip, expense, log counts or expense totals do not reconcile.');
 const records=Object.fromEntries(Object.entries(converted.records).map(([id,rec])=>{
  const oldId=report.imported.find(t=>t.localId===id).oldId;
  const sourceHash=hash({trip:snapshot.trips.find(t=>String(t.trip_id)===oldId),expenses:sortedRows(snapshot.expenses.filter(e=>String(e.trip_id)===oldId)),logs:sortedRows(snapshot.logs.filter(e=>String(e.trip_id)===oldId))});
  return [id,{...rec,acl:{[ownerUid]:'owner'},migration:{source:'legacy-trip-expenses',sourceHash,oldId}}];
 }));
 return {records,report:{...report,ownerUid,snapshotHash,orphanLogs,duplicateTripIds,blockers,sourceExpenseTotalMinor:sumSource,importedExpenseTotalMinor:sumV2,importedExpenseRows:importedRows,importedLogs,ready:blockers.length===0}};
}
export function argsFor(args){const opt={apply:false,confirmOwner:false,confirmCutover:false};for(let i=0;i<args.length;i++){const a=args[i];if(a==='--apply')opt.apply=true;else if(a==='--confirm-owner')opt.confirmOwner=true;else if(a==='--confirm-cutover')opt.confirmCutover=true;else if(a==='--original'||a==='--uid'||a==='--db-env'||a==='--reviewed-report'){if(!args[i+1]||args[i+1].startsWith('--'))throw Error('Missing value for '+a);opt[{'--original':'original','--uid':'uid','--db-env':'dbEnv','--reviewed-report':'reviewedReport'}[a]]=args[++i];}else throw Error('Unknown option: '+a);}
 if(!validUid(opt.uid))throw Error('Use --uid with the verified Firebase account UID.');
 if(opt.apply&&(!opt.confirmOwner||!opt.confirmCutover||!opt.reviewedReport))throw Error('Apply requires --confirm-owner, --confirm-cutover and --reviewed-report <passed-dry-run-report.json> after review, backup and stopping legacy writes.');
 if(opt.dbEnv&&opt.original)throw Error('Choose --original or --db-env, not both.');
 return opt;}
async function dbUrl(opt){
 if(opt.dbEnv){const env=dotenv.parse(await fs.readFile(path.resolve(opt.dbEnv)));if(!env.DATABASE_URL)throw Error('DATABASE_URL not found in that private file.');return env.DATABASE_URL;}
 if(opt.original){const old=await readOriginalSource(opt.original);if(!old.backend.DATABASE_URL)throw Error('Original DATABASE_URL not found.');return old.backend.DATABASE_URL;}
 if(process.env.DATABASE_URL)return process.env.DATABASE_URL;
 throw Error('Provide --original, --db-env, or a securely-set DATABASE_URL environment variable.');
}
async function main(){
 const opt=argsFor(process.argv.slice(2));
 const reviewed=opt.apply?JSON.parse(await fs.readFile(path.resolve(opt.reviewedReport),'utf8')):null;
 if(reviewed&&(reviewed.mode!=='dry-run'||!reviewed.ready||reviewed.ownerUid!==opt.uid||typeof reviewed.snapshotHash!=='string'))throw Error('Reviewed report is not a passed dry run for this Firebase UID.');
 const url=await dbUrl(opt);types.setTypeParser(1082,v=>v);
 const pool=new Pool({connectionString:url,ssl:true,max:1,connectionTimeoutMillis:15000,statement_timeout:60000});
 let client,committed=false;
 try{
  client=await pool.connect();
  if(opt.apply){
   await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
   await client.query("SET LOCAL lock_timeout = '8s'");
   await client.query('LOCK TABLE trip_templates, trip_expenses, trip_logs IN SHARE MODE');
  }else await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const snapshot={trips:(await client.query('SELECT * FROM trip_templates')).rows,expenses:(await client.query('SELECT * FROM trip_expenses')).rows,logs:(await client.query('SELECT * FROM trip_logs')).rows};
  const plan=planLiveMigration(snapshot,opt.uid);
  if(reviewed&&reviewed.snapshotHash!==plan.report.snapshotHash)throw Error('Legacy data changed after reviewed dry run. Keep legacy writes stopped, run a fresh dry run, and review it again.');
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');const folder=path.join(root,'data','live-migration');await fs.mkdir(folder,{recursive:true});
  const reportFile=path.join(folder,'report-'+stamp+'.json');
  await fs.writeFile(path.join(folder,'private-legacy-snapshot-'+stamp+'.json'),JSON.stringify(snapshot,null,2),{mode:0o600});
  await fs.writeFile(reportFile,JSON.stringify({...plan.report,mode:opt.apply?'apply-pending':'dry-run'},null,2),{mode:0o600});
  console.log('Legacy trips:',snapshot.trips.length,'expenses:',snapshot.expenses.length,'logs:',snapshot.logs.length);
  console.log('Ready trips:',Object.keys(plan.records).length,'expenses:',plan.report.importedExpenseRows,'logs:',plan.report.importedLogs);
  console.log('Expense totals match:',plan.report.sourceExpenseTotalMinor===plan.report.importedExpenseTotalMinor);
  console.log('Private report:',path.relative(root,reportFile));
  if(!plan.report.ready){await client.query('ROLLBACK');console.error('Migration BLOCKED. Nothing written to v2. Review report and private snapshot.');process.exitCode=2;return;}
  if(!opt.apply){await client.query('COMMIT');console.log('DRY RUN PASSED. No database rows or schema changed. Review owner, historical payer assumption and report before cutover.');return;}
  await client.query('CREATE TABLE IF NOT EXISTS trip_workspace_v2 (id text PRIMARY KEY, record jsonb NOT NULL)');
  await client.query("CREATE INDEX IF NOT EXISTS workspace_acl_idx ON trip_workspace_v2 USING GIN ((record->'acl'))");
  await client.query("CREATE INDEX IF NOT EXISTS workspace_invite_idx ON trip_workspace_v2 USING GIN ((record->'invites'))");
  // Refuse to overwrite pre-existing V2 rows. Repeated identical runs are safe.
  let inserted=0,already=0;
  for(const [key,record] of Object.entries(plan.records)){
   const existing=(await client.query('SELECT record FROM trip_workspace_v2 WHERE id=$1 FOR UPDATE',[key])).rows[0]?.record;
   if(existing){
    if(existing.migration?.sourceHash!==record.migration.sourceHash||existing.acl?.[opt.uid]!=='owner')throw Error('Existing V2 legacy record differs; migration aborted rather than overwriting. Inspect the V2 record and snapshots.');
    already++;continue;
   }
   await client.query('INSERT INTO trip_workspace_v2(id,record) VALUES($1,$2)',[key,JSON.stringify(record)]);
   inserted++;
  }
  await client.query('COMMIT');committed=true; // all insertions committed together; legacy rows never changed
  console.log('APPLY COMPLETE. Inserted:',inserted,'Already imported:',already,'Legacy tables untouched.');
  await fs.writeFile(reportFile,JSON.stringify({...plan.report,mode:'apply-complete',inserted,already},null,2),{mode:0o600});
  console.log('Review migrated payer details before settlement.');
 }catch(e){if(committed){console.error('Migration committed, but writing the final local report failed. Verify V2 records before retrying.');process.exitCode=1;return;}if(client)await client.query('ROLLBACK').catch(()=>{});if(e.code){console.error('Migration stopped. PostgreSQL error code:',e.code,'(connection credentials not displayed).');}else console.error('Migration stopped:',e.message);process.exitCode=1;}
 finally{client?.release();await pool.end();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error('Migration stopped:',e.message);process.exitCode=1;});
