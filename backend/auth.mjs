import {createVerify} from 'node:crypto';
import {safePhoto} from './invitations.mjs';
let certs={},until=0;
export async function authenticate(req,demo){
 if(demo)return {uid:'local-demo',name:'Leela (demo)'};
 const project=process.env.FIREBASE_PROJECT_ID;
 const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
 if(!project||!token||token.length>12000)throw Object.assign(new Error('Sign in required'),{status:401});
 try{
  const parts=token.split('.');if(parts.length!==3)throw Error();
  const [h,p,s]=parts,header=JSON.parse(Buffer.from(h,'base64url')),claim=JSON.parse(Buffer.from(p,'base64url'));
  const now=Math.floor(Date.now()/1000);
  if(header.alg!=='RS256'||typeof header.kid!=='string'||claim.aud!==project||claim.iss!=='https://securetoken.google.com/'+project||typeof claim.sub!=='string'||!claim.sub||claim.sub.length>128||!Number.isFinite(claim.exp)||claim.exp<=now||!Number.isFinite(claim.iat)||claim.iat>now+30||!Number.isFinite(claim.auth_time)||claim.auth_time>now+30)throw Error();
  if(Date.now()>until){const res=await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',{signal:AbortSignal.timeout(7000)});if(!res.ok)throw Error();certs=await res.json();until=Date.now()+1000*Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300);}
  const cert=Object.hasOwn(certs,header.kid)?certs[header.kid]:null;
  if(!cert||!createVerify('RSA-SHA256').update(h+'.'+p).verify(cert,Buffer.from(s,'base64url')))throw Error();
  return {uid:claim.sub,name:typeof claim.name==='string'&&claim.name.trim()?claim.name.slice(0,100):'Traveller',photo:safePhoto(claim.picture)};
 }catch{throw Object.assign(new Error('Invalid or expired sign-in'),{status:401})}
}
