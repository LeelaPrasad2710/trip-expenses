import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

// Enumerate explicit filenames rather than relying on shell wildcard expansion.
const dir=fileURLToPath(new URL('../tests/',import.meta.url));
const files=readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&f.name.endsWith('.test.mjs')).map(f=>path.join(dir,f.name)).sort();
if(!files.length){console.error('No API/domain test files found.');process.exit(1);}
const result=spawnSync(process.execPath,['--test',...files],{stdio:'inherit'});
if(result.error){console.error(result.error);process.exit(1);}
process.exit(result.status??1);
