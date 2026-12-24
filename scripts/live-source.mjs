import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import {unzipSync} from 'fflate';

/** Read the user's own old project archive/config locally. Never print secrets. */
export async function readOriginalSource(input){
 const location=path.resolve(input.trim().replace(/^["']|["']$/g,''));
 const stat=await fs.stat(location);
 if(stat.isDirectory()){
  const backend=dotenv.parse(await fs.readFile(path.join(location,'backend','.env')));
  const frontend=dotenv.parse(await fs.readFile(path.join(location,'.env.production')));
  return {backend,frontend};
 }
 if(!/\.zip$/i.test(location))throw Error('Select the original project ZIP, or its extracted project folder.');
 if(stat.size>100*1024*1024)throw Error('Original ZIP too large; use its extracted folder.');
 const files=unzipSync(new Uint8Array(await fs.readFile(location)),{filter:f=>f.originalSize<=65536&&/(^|\/)(backend\/\.env|\.env\.production)$/i.test(f.name)});
 const select=pattern=>{
  const entries=Object.entries(files).filter(([name])=>pattern.test(name));
  if(entries.length!==1)throw Error('Original project config was not found uniquely; select the original ZIP, not the v2 ZIP.');
  return dotenv.parse(Buffer.from(entries[0][1]));
 };
 return {backend:select(/(^|\/)backend\/\.env$/i),frontend:select(/(^|\/)\.env\.production$/i)};
}
export const firebaseKeys=['VITE_FIREBASE_API_KEY','VITE_FIREBASE_AUTH_DOMAIN','VITE_FIREBASE_PROJECT_ID','VITE_FIREBASE_APP_ID'];
export function firebasePublicConfig(original){
 const config=Object.fromEntries(firebaseKeys.map(k=>[k,original.frontend[k]]));
 if(firebaseKeys.some(k=>typeof config[k]!=='string'||!config[k].trim()||/[\r\n]/.test(config[k])))throw Error('Original Firebase web configuration is incomplete.');
 return config;
}
export function httpsOrigin(value,label='Website URL'){
 let url;try{url=new URL(value);}catch{throw Error(label+' must be a complete HTTPS URL');}
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error(label+' must be an HTTPS origin, with no path or query');
 return url.origin;
}
