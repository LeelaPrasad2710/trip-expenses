// Original bytes live in a private Drive folder, or an isolated local demo directory.
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
const error=(status,message)=>Object.assign(Error(message),{status});
const API='https://www.googleapis.com/drive/v3';
const UPLOAD='https://www.googleapis.com/upload/drive/v3';
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
const digest=async(file)=>{const h=createHash('sha256');for await(const c of createReadStream(file))h.update(c);return h.digest('hex')};
export function openMediaStorage({demo,file}){
 if(demo){
  const folder=(file||process.env.DATA_FILE||'data/demo.json')+'.media';
  const location=id=>{if(!validId(id))throw error(422,'Invalid file ID');return path.join(folder,id)};
  return {enabled:true,mode:'demo',allows:()=>true,
   async begin(record,asset){await fs.mkdir(folder,{recursive:true,mode:0o700});await fs.writeFile(location(asset.id),'',{flag:'wx'});return {providerId:asset.id}},
   async progress(a){const s=await fs.stat(location(a.providerId));return s.size===a.size?{offset:s.size,hash:await digest(location(a.providerId))}:{offset:s.size}},
   async chunk(a,start,bytes){const name=location(a.providerId),s=await fs.stat(name);if(s.size!==start)return this.progress(a);await fs.appendFile(name,bytes);return this.progress(a)},
   async remove(a){if(a.providerId)await fs.rm(location(a.providerId),{force:true})},
   async read(a){return createReadStream(location(a.providerId))},
  };
 }
 const {DRIVE_CLIENT_ID:clientId,DRIVE_CLIENT_SECRET:secret,DRIVE_REFRESH_TOKEN:refresh,DRIVE_OWNER_UID:owner}=process.env;
 const enabled=Boolean(clientId&&secret&&refresh&&owner);
 let token='',until=0,tokenJob,rootJob;
 const ensure=()=>{if(!enabled)throw error(503,'Google Drive storage is not configured. Ask the storage owner to connect it.')};
 async function access(){ensure();if(token&&Date.now()<until)return token;
  if(!tokenJob)tokenJob=(async()=>{const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:refresh,grant_type:'refresh_token'}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw error(503,'Google Drive authorization needs attention from the storage owner');const j=await r.json();if(!j.access_token)throw error(503,'Google Drive authorization unavailable');token=j.access_token;until=Date.now()+Math.max(0,(Number(j.expires_in)||3600)-60)*1000;return token})().finally(()=>{tokenJob=null});
  return tokenJob;
 }
 async function request(url,init={},raw=false){
  const r=await fetch(url,{...init,headers:{Authorization:'Bearer '+await access(),...init.headers},redirect:'manual',signal:AbortSignal.timeout(raw?300000:60000)});
  if(r.status===401){token='';until=0;throw error(503,'Google Drive authorization expired; retry or reconnect')}
  return r;
 }
 async function json(url,init={}){const r=await request(url,init);if(!r.ok)throw error(r.status===404?404:503,'Google Drive request failed; check the connection or storage allowance');return await r.json()}
 const post=obj=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)});
 const folder=async(name,key,parent)=>{
  const q="trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='tripledgerKey' and value='"+key+"' }"+(parent?" and '"+parent+"' in parents":" and 'root' in parents");
  const list=await json(API+'/files?'+new URLSearchParams({q,fields:'files(id),nextPageToken',pageSize:'100',spaces:'drive'}));
  if(list.files?.length)return list.files[0].id;
  const made=await json(API+'/files?fields=id',post({name,mimeType:'application/vnd.google-apps.folder',appProperties:{tripledgerKey:key},...(parent?{parents:[parent]}:{})}));if(!validId(made.id))throw error(503,'Invalid Drive folder response');return made.id;
 };
 const root=()=>rootJob??=(folder('TripLedger','tripledger-media-v1').catch(e=>{rootJob=null;throw e}));
 const session=a=>{const u=new URL(a.session);if(u.protocol!=='https:'||u.hostname!=='www.googleapis.com'||!u.pathname.startsWith('/upload/drive/v3/files'))throw error(503,'Invalid stored upload session');return u.href};
 const metadata=async a=>{const j=await json(API+'/files/'+a.providerId+'?fields=id,size,sha256Checksum,md5Checksum,trashed');if(j.trashed||Number(j.size)!==a.size)throw error(409,'Original file did not complete');return {offset:a.size,hash:j.sha256Checksum||'',md5:j.md5Checksum||''}};
 const parse=async(r,a)=>{if(r.status===308){const range=r.headers.get('range')?.match(/^bytes=0-(\d+)$/);return {offset:range?Number(range[1])+1:0}}if(r.ok)return metadata(a);if(r.status===404||r.status===410){try{return await metadata(a)}catch{throw error(410,'Upload session expired; cancel and upload again')}}throw error(503,'Drive upload interrupted; resume to retry')};
 return {enabled,mode:'drive',allows:r=>enabled&&Object.hasOwn(r.acl,owner)&&r.acl[owner]==='owner',
  async begin(record,a){
   ensure();const key=createHash('sha256').update(record.trip.id).digest('hex').slice(0,40);
   const parent=await folder(record.trip.name.slice(0,100)+' ['+key.slice(0,8)+']','t'+key,await root());
   const child=await folder(({photo:'Photos',bill:'Bills',booking:'Bookings',note:'Notes'})[a.kind],(['photo','bill'].includes(a.kind)?a.kind[0]:a.kind)+key,parent);
   const ids=await json(API+'/files/generateIds?count=1&space=drive');const providerId=ids.ids?.[0];if(!validId(providerId))throw error(503,'Could not reserve a Drive file');
   const r=await request(UPLOAD+'/files?uploadType=resumable&fields=id,size,sha256Checksum,md5Checksum',{method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':a.mime,'X-Upload-Content-Length':String(a.size)},body:JSON.stringify({id:providerId,name:a.name,mimeType:a.mime,parents:[child],appProperties:{tripledgerAsset:a.id}})});
   const url=r.headers.get('location');if(!r.ok||!url)throw error(503,'Unable to start Google Drive upload');session({session:url});return {providerId,session:url};
  },
  async progress(a){return parse(await request(session(a),{method:'PUT',headers:{'Content-Range':'bytes */'+a.size,'Content-Length':'0'},body:Buffer.alloc(0)}),a)},
  async chunk(a,start,bytes){return parse(await request(session(a),{method:'PUT',headers:{'Content-Type':a.mime,'Content-Length':String(bytes.length),'Content-Range':'bytes '+start+'-'+(start+bytes.length-1)+'/'+a.size},body:bytes}),a)},
  async remove(a){if(!a.providerId)return;if(a.session){try{await request(session(a),{method:'DELETE'})}catch{/* finished or expired session */}}const r=await request(API+'/files/'+a.providerId,{method:'DELETE'});if(!r.ok&&r.status!==404)throw error(503,'Drive deletion failed; retry later')},
  async read(a){const r=await request(API+'/files/'+a.providerId+'?alt=media',{},true);if(!r.ok||!r.body)throw error(r.status===404?404:503,'Original file is unavailable in Drive');return Readable.fromWeb(r.body)},
 };
}
