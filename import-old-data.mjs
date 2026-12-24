/**
 * Import a READ-ONLY snapshot of legacy Trip Expenses into v2 LOCAL DEMO.
 * Run from the v2 project root, with the dev server stopped:
 * node import-old-data.mjs
 * Accepts the original ZIP, old backend/.env, or extracted old project folder.
 * Never writes to the legacy DB; it only writes files in the v2 data directory.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import dotenv from 'dotenv';
import {Pool,types} from 'pg';
import {unzipSync} from 'fflate';
import {newTrip,validateTrip,pennies,sum} from './shared/domain.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const safeStr=v=>typeof v==='string'&&v.trim().length>0&&v.length<=100&&!['__proto__','constructor','prototype'].includes(v);
const keyFor=v=>/^[a-zA-Z0-9_-]{1,85}$/.test(String(v))?'legacy-'+v:'legacy-'+createHash('sha256').update(String(v)).digest('hex').slice(0,24);
const json=(v,fallback)=>v==null?fallback:typeof v==='string'?JSON.parse(v):v;
const date=v=>v instanceof Date?v.toISOString().slice(0,10):String(v??'').slice(0,10);
const timestamp=v=>{const d=new Date(v);return v&&Number.isFinite(d.getTime())?d.toISOString():undefined;};
const money=v=>{if(v==null||v===''||!Number.isFinite(Number(v)))throw Error('Missing or invalid monetary value');return pennies(v);};
const asStrings=v=>{if(!Array.isArray(v))throw Error('Expected a list of names');return [...new Set(v.filter(safeStr))];};

export function convertLegacy(rows,existing={}){
 const records={...existing},report={imported:[],alreadyImported:[],skippedTrips:[],skippedExpenses:[],warnings:[],orphanExpenses:[],sourceCounts:{trips:rows.trips.length,expenses:rows.expenses.length,logs:rows.logs.length}};
 const ids=new Set(rows.trips.map(t=>String(t.trip_id)));
 for(const e of rows.expenses)if(!ids.has(String(e.trip_id)))report.orphanExpenses.push(String(e.id));
 for(const old of rows.trips){
  const oldId=String(old.trip_id),key=keyFor(oldId);
  if(Object.hasOwn(records,key)){report.alreadyImported.push(oldId);continue;}
  try{
   const members=asStrings(json(old.members,[])),cats=asStrings(json(old.expense_types,[]));
   const expenseRows=rows.expenses.filter(e=>String(e.trip_id)===oldId);
   const warnings=[];
   // Keep historical names/categories if removed from current legacy template.
   for(const e of expenseRows){
    try{const shares=json(e.member_amounts,{});if(shares&&typeof shares==='object'&&!Array.isArray(shares))for(const member of Object.keys(shares))if(safeStr(member)&&!members.includes(member)){members.push(member);warnings.push('Added historical member '+member);}}
    catch{}
    if(safeStr(e.expense_type)&&!cats.includes(e.expense_type))cats.push(e.expense_type);
   }
   if(safeStr(old.money_handler)&&!members.includes(old.money_handler))members.push(old.money_handler);
   if(!members.length)throw Error('No valid members available');
   if(!cats.length)cats.push('Other');
   if(expenseRows.some(e=>!safeStr(e.expense_type))&&!cats.includes('Other'))cats.push('Other');
   const handler=safeStr(old.money_handler)?old.money_handler:members[0];
   if(!safeStr(old.money_handler))warnings.push('Handler missing; first listed member used provisionally');
   const legacyOptions=json(old.expense_type_options,{}),options={};
   if(legacyOptions&&typeof legacyOptions==='object'&&!Array.isArray(legacyOptions))for(const [k,v] of Object.entries(legacyOptions))if(cats.includes(k)&&Array.isArray(v))options[k]=v.filter(x=>typeof x==='string'&&x.length<=100).slice(0,50);
   const t=newTrip({id:key,name:old.trip_name,location:String(old.location||''),start:date(old.start_date),end:date(old.end_date),budget:money(old.budget),handler,members,categories:cats,options,rev:1,review:'LEGACY LOCAL COPY: original payer identity and payment method were not recorded. Money handler is a provisional payer, method is Other. Review before any settlement. Original rows are in the private snapshot.'});
   validateTrip(t);
   for(const e of expenseRows){
    try{
     const signed=money(e.amount),sign=signed<0?-1:1,amount=Math.abs(signed),raw=json(e.member_amounts,{});
     if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.keys(raw).length)throw Error('No valid split data');
     const split=Object.fromEntries(Object.entries(raw).map(([m,v])=>[m,sign*money(v)]));
     if(sum(split)!==amount||Object.values(split).some(v=>v<0))throw Error('Original member split does not equal original expense amount; review private snapshot');
     const record={id:String(e.id),date:date(e.date),description:String(e.description||e.expense_type||'Legacy expense'),category:safeStr(e.expense_type)?e.expense_type:'Other',option:String(e.expense_option||''),location:String(e.location||''),method:'Other',kind:sign<0?'refund':'expense',amount,paid:{[handler]:amount},split,approved:true,createdAt:timestamp(e.created_at),note:'Legacy creator: '+String(e.created_by||'unknown').slice(0,400)+'. Payer requires confirmation.'};
     if(t.expenses.some(x=>x.id===record.id))throw Error('Duplicate original expense ID');
     validateTrip({...t,expenses:[record]});t.expenses.push(record);
    }catch(err){report.skippedExpenses.push({trip:oldId,expense:String(e.id),reason:err.message});}
   }
   t.logs=rows.logs.filter(l=>String(l.trip_id)===oldId).map(l=>({id:String(l.id),action:String(l.message||l.action||'Legacy activity').slice(0,500),by:String(l.created_by||'Legacy').slice(0,128),time:timestamp(l.timestamp)||new Date().toISOString()}));
   if(t.expenses.length!==expenseRows.length)t.review+=' Some expenses were not imported; see the private report and snapshot.';
   if(warnings.length)t.review+=' Historical membership or handler differences were recorded in the import report.';
   validateTrip(t);
   records[key]={trip:t,acl:{'local-demo':'owner'},invites:{},ops:[]};
   report.imported.push({oldId,localId:key,name:t.name,expensesImported:t.expenses.length,expensesFound:expenseRows.length,logs:t.logs.length,originalExpenseTotalMinor:expenseRows.reduce((n,e)=>n+(Number.isFinite(Number(e.amount))?pennies(e.amount):0),0),importedExpenseTotalMinor:t.expenses.reduce((n,e)=>n+(e.kind==='refund'?-e.amount:e.amount),0)});
   if(warnings.length)report.warnings.push({trip:oldId,notes:[...new Set(warnings)]});
  }catch(err){report.skippedTrips.push({trip:oldId,reason:err.message});}
 }
 return {records,report};
}

async function readOldConfig(location){
 let file=path.resolve(location.trim().replace(/^["']|["']$/g,''));
 const st=await fs.stat(file);
 if(st.isDirectory())file=path.join(file,'backend','.env');
 if(/\.zip$/i.test(file)){
  if(st.size>100*1024*1024)throw Error('ZIP too large; extract it and select its backend/.env file');
  const zip=unzipSync(new Uint8Array(await fs.readFile(file)),{filter:f=>/(^|\/)backend\/\.env$/i.test(f.name)&&f.originalSize<=65536});
  const entries=Object.entries(zip);
  if(entries.length!==1)throw Error('Could not find exactly one backend/.env in original ZIP');
  return dotenv.parse(Buffer.from(entries[0][1]));
 }
 return dotenv.parse(await fs.readFile(file));
}

async function readSnapshot(dbUrl){
 // Preserve date-only columns as database text rather than timezone-shifting JS Date.
 types.setTypeParser(1082,v=>v);
 const pool=new Pool({connectionString:dbUrl,ssl:true,max:1,connectionTimeoutMillis:15000,statement_timeout:30000});
 let client;
 try{
  client=await pool.connect();
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const trips=(await client.query('SELECT * FROM trip_templates')).rows;
  const expenses=(await client.query('SELECT * FROM trip_expenses')).rows;
  const logs=(await client.query('SELECT * FROM trip_logs')).rows;
  await client.query('COMMIT');
  return {trips,expenses,logs};
 }catch(err){if(client)await client.query('ROLLBACK').catch(()=>{});throw err;}
 finally{client?.release();await pool.end();}
}

async function main(){
 const env=await fs.readFile(path.join(root,'.env'),'utf8').then(dotenv.parse).catch(e=>{if(e.code==='ENOENT')return {};throw e;});
 if((process.env.APP_MODE||env.APP_MODE)==='production')throw Error('Stop production mode; this script is only for local demo');
 if(process.env.DATA_FILE||env.DATA_FILE)throw Error('Custom DATA_FILE detected. Switch to default data/demo.json before running this script.');
 let location=process.argv[2];
 if(!location){
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{location=await rl.question('Enter the full path to your ORIGINAL trip-expenses ZIP or old backend/.env: ');}finally{rl.close();}
 }
 if(!location?.trim())throw Error('No original file selected');
 const oldConfig=await readOldConfig(location);
 if(!oldConfig.DATABASE_URL)throw Error('DATABASE_URL not found in the selected original archive or environment file');
 console.log('Reading existing database rows in a read-only transaction. The URL will not be printed.');
 let rows;
 try{rows=await readSnapshot(oldConfig.DATABASE_URL);}catch(e){throw Error('Could not read old PostgreSQL. Check connection/internet and credentials locally. Database error code: '+(e.code||'unavailable'));}
 const dataDir=path.join(root,'data');await fs.mkdir(dataDir,{recursive:true});
 const now=new Date().toISOString().replace(/[:.]/g,'-');
 const snapshot=path.join(dataDir,'legacy-private-snapshot-'+now+'.json');
 await fs.writeFile(snapshot,JSON.stringify(rows,null,2),{mode:0o600});
 const dataFile=path.join(dataDir,'demo.json');
 let previousText=null,existing={};
 try{previousText=await fs.readFile(dataFile,'utf8');existing=JSON.parse(previousText);if(!existing||typeof existing!=='object'||Array.isArray(existing))throw Error('Invalid existing local demo data');}catch(e){if(e.code!=='ENOENT')throw e;}
 const {records,report}=convertLegacy(rows,existing);
 const reportPath=path.join(dataDir,'legacy-local-import-report-'+now+'.json');
 await fs.writeFile(reportPath,JSON.stringify(report,null,2),{mode:0o600});
 if(report.imported.length){
  if(previousText!==null)await fs.writeFile(path.join(dataDir,'demo-before-import-'+now+'.json'),previousText,{mode:0o600});
  const temp=dataFile+'.import-tmp';await fs.writeFile(temp,JSON.stringify(records),{mode:0o600});await fs.rename(temp,dataFile);
 }
 console.log('Original trip rows:',report.sourceCounts.trips);
 console.log('Imported new trips:',report.imported.length);
 console.log('Already imported (preserved):',report.alreadyImported.length);
 console.log('Imported expense rows:',report.imported.reduce((n,t)=>n+t.expensesImported,0));
 console.log('Skipped trips:',report.skippedTrips.length,'Skipped expenses:',report.skippedExpenses.length,'Orphan expenses:',report.orphanExpenses.length);
 console.log('Private snapshot:',path.basename(snapshot));
 console.log('Import report:',path.basename(reportPath));
 if(report.imported.length||report.alreadyImported.length)console.log('Start npm run dev and refresh the browser. Your old trips are in the local demo copy.');
 else console.log('No trips were imported. Review the private report (no change to your local trip data).');
 if(report.skippedTrips.length||report.skippedExpenses.length||report.orphanExpenses.length)process.exitCode=2;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(e=>{console.error('Import stopped: '+e.message);process.exitCode=1;});
}
