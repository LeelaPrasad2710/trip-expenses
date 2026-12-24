import 'dotenv/config';
import fs from 'node:fs/promises';
import {Pool} from 'pg';
const folder='data/backups';await fs.mkdir(folder,{recursive:true});const name=folder+'/tripledger-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
if(process.env.APP_MODE==='production'){
 if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required');
 const p=new Pool({connectionString:process.env.DATABASE_URL,ssl:true});try{const {rows}=await p.query('SELECT id,record FROM trip_workspace_v2');await fs.writeFile(name,JSON.stringify(rows),{mode:0o600})}finally{await p.end()}
}else{await fs.copyFile(process.env.DATA_FILE||'data/demo.json',name,fs.constants.COPYFILE_EXCL);await fs.chmod(name,0o600)}
console.log('Private backup created at '+name);
