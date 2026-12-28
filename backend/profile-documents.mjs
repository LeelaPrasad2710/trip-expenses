import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
const MAX=2*1024*1024,MAX_FILES=3;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const metadata=({data,...rest})=>rest;
function validType(data,type){
 if(type==='application/pdf')return data.subarray(0,5).equals(Buffer.from('%PDF-'));
 if(type==='image/jpeg')return data.length>=3&&data[0]===255&&data[1]===216&&data[2]===255;
 if(type==='image/png')return data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(type==='image/webp')return data.subarray(0,4).toString()==='RIFF'&&data.subarray(8,12).toString()==='WEBP';
 return false;
}
export function createProfileDocuments({store,demo,file=process.env.DATA_FILE||'data/demo.json'}){
 let keyPromise;
 const key=()=>keyPromise??= (async()=>{
  if(demo){
   const keyFile=file+'.documents.key';await fs.mkdir(path.dirname(keyFile),{recursive:true});
   try{await fs.writeFile(keyFile,randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}
   const k=await fs.readFile(keyFile);if(k.length!==32)fail(503,'Local document key is invalid');return k;
  }
  const raw=process.env.PROFILE_DOCUMENT_KEY||'',k=Buffer.from(raw,'base64');
  if(k.length!==32||k.toString('base64')!==raw)fail(503,'Private document storage is not configured. Ask the application operator.');
  return k;
 })();
 async function encrypt(uid,docs){
  if(!docs.length)return null;
  const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',await key(),nonce);
  cipher.setAAD(Buffer.from('profile-documents-v1:'+uid));const bytes=Buffer.concat([cipher.update(JSON.stringify(docs),'utf8'),cipher.final()]);
  return [nonce,cipher.getAuthTag(),bytes].map(b=>b.toString('base64')).join('.');
 }
 async function decrypt(uid,packed){
  if(!packed)return [];
  try{const [nonce,tag,bytes]=packed.split('.').map(b=>Buffer.from(b,'base64'));const decipher=createDecipheriv('aes-256-gcm',await key(),nonce);decipher.setAAD(Buffer.from('profile-documents-v1:'+uid));decipher.setAuthTag(tag);return JSON.parse(Buffer.concat([decipher.update(bytes),decipher.final()]).toString())}
  catch(e){if(e.status)throw e;fail(503,'Private documents could not be decrypted. Contact the application operator.')}
 }
 return async function handle({route,req,u,body,send}){
  const match=route.match(/^\/api\/profile\/documents(?:\/([a-zA-Z0-9_-]{1,100}))?$/);
  if(!match)return false;
  await key(); // Fail closed in production until the separate key is configured.
  const [,docId]=match;
  if(req.method==='GET'){
   const docs=await decrypt(u.uid,await store.getProfileDocuments(u.uid));
   if(!docId){send(200,{documents:docs.map(metadata),max:MAX_FILES,maxBytes:MAX,demo});return true}
   const doc=docs.find(d=>d.id===docId);if(!doc)fail(404,'Document not found');
   send(200,doc);return true;
  }
  if(req.method!=='POST')fail(405,'Method not allowed');
  const input=await body();
  if(docId){
   if(input?.action!=='delete'||input.confirm!==true)fail(422,'Confirm document deletion');
   const saved=await store.mutateProfileDocuments(u.uid,async packed=>{
    const docs=await decrypt(u.uid,packed);if(!docs.some(d=>d.id===docId))fail(404,'Document not found');
    return encrypt(u.uid,docs.filter(d=>d.id!==docId))
   });
   send(200,{documents:(await decrypt(u.uid,saved)).map(metadata)});return true;
  }
  if(!input||typeof input.name!=='string'||input.name.length>120||!input.name.trim()||/[\x00-\x1f\x7f/\\]/.test(input.name)||typeof input.type!=='string'||typeof input.data!=='string'||input.data.length>Math.ceil(MAX/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.data))fail(422,'Choose a PDF, JPG, PNG or WebP file under 2 MB');
  if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(input.type))fail(422,'Unsupported file type');
  const extension={'application/pdf':/\.pdf$/i,'image/jpeg':/\.jpe?g$/i,'image/png':/\.png$/i,'image/webp':/\.webp$/i}[input.type];
  if(!extension||!extension.test(input.name.trim()))fail(422,'Use the matching PDF or image file extension');
  const bytes=Buffer.from(input.data,'base64');
  if(!bytes.length||bytes.length>MAX||bytes.toString('base64')!==input.data||!validType(bytes,input.type))fail(422,'Invalid file type or size');
  const doc={id:randomUUID(),name:input.name.trim(),type:input.type,size:bytes.length,createdAt:new Date().toISOString(),data:input.data};
  const saved=await store.mutateProfileDocuments(u.uid,async packed=>{
   const docs=await decrypt(u.uid,packed);if(docs.length>=MAX_FILES)fail(409,'Maximum 3 documents. Delete one before adding another.');
   return encrypt(u.uid,[...docs,doc])
  });
  send(201,{documents:(await decrypt(u.uid,saved)).map(metadata)});return true;
 };
}
