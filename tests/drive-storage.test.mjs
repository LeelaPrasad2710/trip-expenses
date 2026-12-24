import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openMediaStorage} from '../backend/media-storage.mjs';

test('Drive adapter uses delegated OAuth, private app folders, resumable chunks, metadata and precise deletion (mocked HTTP)',async()=>{
 const keys=['DRIVE_CLIENT_ID','DRIVE_CLIENT_SECRET','DRIVE_REFRESH_TOKEN','DRIVE_OWNER_UID'];const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));const old=globalThis.fetch;
 Object.assign(process.env,{DRIVE_CLIENT_ID:'test-client',DRIVE_CLIENT_SECRET:'test-secret',DRIVE_REFRESH_TOKEN:'test-refresh',DRIVE_OWNER_UID:'owner'});
 const bytes=Buffer.from('preserve original bytes'),hash=createHash('sha256').update(bytes).digest('hex');
 let seq=0,uploaded=Buffer.alloc(0),deleted=[],auths=0;const calls=[];
 const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
 globalThis.fetch=async(input,options={})=>{
  const u=new URL(input),m=options.method||'GET';calls.push({path:u.pathname,method:m,query:u.searchParams});
  if(u.hostname==='oauth2.googleapis.com'){auths++;assert.equal(options.body.get('grant_type'),'refresh_token');assert.equal(options.body.get('refresh_token'),'test-refresh');return json({access_token:'delegated',expires_in:3600})}
  assert.equal(options.headers.Authorization,'Bearer delegated');
  if(u.pathname==='/drive/v3/files'&&m==='GET'){assert.match(u.searchParams.get('q'),/appProperties/);return json({files:[]})}
  if(u.pathname==='/drive/v3/files'&&m==='POST'){const b=JSON.parse(options.body);assert.equal(b.mimeType,'application/vnd.google-apps.folder');assert.ok(b.appProperties.tripledgerKey);return json({id:'folder-'+(++seq)})}
  if(u.pathname==='/drive/v3/files/generateIds')return json({ids:['file-1']});
  if(u.pathname==='/upload/drive/v3/files'&&m==='POST'){const b=JSON.parse(options.body);assert.equal(b.id,'file-1');assert.equal(b.name,'original.jpg');assert.deepEqual(b.parents,['folder-3']);assert.equal(b.appProperties.tripledgerAsset,'asset-1');assert.equal(options.headers['X-Upload-Content-Length'],String(bytes.length));return new Response(null,{status:200,headers:{location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=opaque'}})}
  if(u.pathname==='/upload/drive/v3/files'&&m==='PUT'){
   if(options.headers['Content-Range'].startsWith('bytes */'))return uploaded.length===bytes.length?json({id:'file-1'}):new Response(null,{status:308,headers:uploaded.length?{range:'bytes=0-'+(uploaded.length-1)}:{}});
   assert.equal(options.headers['Content-Range'],'bytes '+uploaded.length+'-'+(uploaded.length+options.body.length-1)+'/'+bytes.length);uploaded=Buffer.concat([uploaded,options.body]);return uploaded.length===bytes.length?json({id:'file-1'}):new Response(null,{status:308,headers:{range:'bytes=0-'+(uploaded.length-1)}})
  }
  if(u.pathname==='/drive/v3/files/file-1'&&m==='GET'){if(u.searchParams.get('alt')==='media')return new Response(uploaded);return json({id:'file-1',size:String(uploaded.length),sha256Checksum:hash,trashed:false})}
  if(m==='DELETE'){deleted.push(u.pathname);return new Response(null,{status:204})}
  throw Error('Unexpected mock Google request: '+u.pathname)
 };
 try{
  const storage=openMediaStorage({demo:false});assert.equal(storage.enabled,true);
  const record={trip:{id:'trip-a',name:'A'},acl:{owner:'owner',guest:'contributor'}};
  assert.equal(storage.allows(record),true);assert.equal(storage.allows({acl:{guest:'owner'}}),false);
  const a={id:'asset-1',kind:'photo',name:'original.jpg',mime:'image/jpeg',size:bytes.length};
  Object.assign(a,await storage.begin(record,a));assert.equal(a.providerId,'file-1');
  assert.deepEqual(await storage.progress(a),{offset:0});
  assert.equal((await storage.chunk(a,0,bytes.subarray(0,5))).offset,5);
  assert.equal((await storage.progress(a)).offset,5);
  const complete=await storage.chunk(a,5,bytes.subarray(5));assert.equal(complete.offset,bytes.length);assert.equal(complete.hash,hash);
  const chunks=[];for await(const b of await storage.read(a))chunks.push(b);assert.deepEqual(Buffer.concat(chunks),bytes);
  delete a.session;await storage.remove(a);assert.deepEqual(deleted,['/drive/v3/files/file-1']);assert.equal(auths,1);
  assert.ok(!calls.some(c=>c.path.includes('/permissions')||c.path.includes('/trash')));
 }finally{globalThis.fetch=old;for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k]}}
});
