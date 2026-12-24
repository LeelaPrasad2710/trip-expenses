// Run this on YOUR own computer. Uses a separate Desktop OAuth client and local loopback.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
const [clientFile,ownerUid]=process.argv.slice(2);
if(!clientFile||!ownerUid||!/^[A-Za-z0-9_-]{1,128}$/.test(ownerUid)){
 console.error('Usage: node scripts/authorize-drive.mjs "C:\\path\\to\\desktop-oauth-client.json" "FULL_FIREBASE_UID"');
 process.exit(1);
}
let server,timer;
try{
 const config=JSON.parse(await fs.readFile(clientFile,'utf8')).installed;
 if(!config?.client_id||!config?.client_secret)throw Error('Select a Desktop app OAuth client JSON, not a Firebase key or a service account.');
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
 let resolveCode,rejectCode;
 const code=new Promise((resolve,reject)=>{resolveCode=resolve;rejectCode=reject});
 server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('Cache-Control','no-store');
  if(url.pathname!=='/oauth2callback'){res.statusCode=404;return res.end('Not found')}
  if(url.searchParams.get('state')!==state){res.statusCode=400;return res.end('Invalid authorization state. Return to the terminal.')}
  if(url.searchParams.get('error')||!url.searchParams.get('code')){res.statusCode=400;res.end('Authorization cancelled. Return to the terminal.');return rejectCode(Error('Google authorization cancelled'))}
  res.end('TripLedger received the authorization code. You may close this tab and return to PowerShell.');resolveCode(url.searchParams.get('code'));
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const redirect='http://127.0.0.1:'+server.address().port+'/oauth2callback';
 const url='https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:config.client_id,redirect_uri:redirect,response_type:'code',scope:'https://www.googleapis.com/auth/drive.file',access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'});
 console.log('Open this authorization URL in your own browser and select your storage Google account:\n'+url+'\nWaiting for consent… (5 minutes)');
 timer=setTimeout(()=>rejectCode(Error('Authorization timed out')),5*60*1000);
 const authCode=await code;
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:config.client_id,client_secret:config.client_secret,code:authCode,code_verifier:verifier,grant_type:'authorization_code',redirect_uri:redirect}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Google token exchange failed. Verify the Desktop app OAuth configuration.');
 const token=await response.json();
 if(!token.refresh_token)throw Error('No refresh token returned. Reauthorize with consent.');
 const dir=path.join(os.homedir(),'TripLedger-Backups');await fs.mkdir(dir,{recursive:true,mode:0o700});
 const output=path.join(dir,'drive-render-'+Date.now()+'.env');
 await fs.writeFile(output,['DRIVE_CLIENT_ID='+config.client_id,'DRIVE_CLIENT_SECRET='+config.client_secret,'DRIVE_REFRESH_TOKEN='+token.refresh_token,'DRIVE_OWNER_UID='+ownerUid,'MEDIA_PUBLIC_ORIGIN=https://trip-expenses.onrender.com',''].join('\n'),{mode:0o600,flag:'wx'});
 console.log('Authorization succeeded. Private Render settings saved to: '+output+'\nOpen this file privately and add each value to Render Environment. Do not commit it, upload it or paste it into chat.');
}catch(e){console.error(e.message);process.exitCode=1}finally{clearTimeout(timer);server?.close()}
