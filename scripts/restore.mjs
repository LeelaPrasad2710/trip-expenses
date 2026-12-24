import 'dotenv/config';import fs from 'node:fs/promises';import {openStore} from '../backend/store.mjs';import {validateTrip} from '../shared/domain.mjs';
const file=process.argv[2];if(!file)throw Error('Usage: node scripts/restore.mjs data/backups/file.json [--apply]');
const backup=JSON.parse(await fs.readFile(file,'utf8'));const rows=Array.isArray(backup)?backup:Object.entries(backup).map(([id,record])=>({id,record}));
for(const {id,record} of rows){if(record.trip.id!==id||!record.acl||!Object.values(record.acl).includes('owner'))throw Error('Invalid record');validateTrip(record.trip)}
if(!process.argv.includes('--apply')){console.log('Dry run valid:',rows.length,'trip records. Existing records will never be overwritten.');process.exit()}
const store=await openStore({demo:process.env.APP_MODE!=='production'});try{for(const {id,record} of rows)await store.mutate(id,existing=>{if(existing)throw Error('Trip already exists; restore stopped without overwriting');return record});console.log('Restored',rows.length,'records')}finally{await store.close()}
