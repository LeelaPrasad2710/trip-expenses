import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {unzipSync} from 'fflate';
import {start} from '../backend/server.js';
import {newTrip,today,id} from '../shared/domain.mjs';
const identities=Object.fromEntries(['owner','guest','second','third','viewer','outside'].map(n=>[n,{uid:n,name:n[0].toUpperCase()+n.slice(1)}]));
const auth=async req=>identities[req.headers['x-test-user']]||identities.outside;
async function setup(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tripledger-media-')),file=path.join(dir,'db.json');let app=await start({demo:true,file,port:0,authenticateUser:auth});
 const origin=()=> 'http://127.0.0.1:'+app.port;
 const request=async(user,url,method='GET',data,raw=false)=>{const response=await fetch(origin()+'/api'+url,{method,headers:{'x-test-user':user,...(data!==undefined?{'Content-Type':raw?'application/octet-stream':'application/json'}:{})},body:data===undefined?undefined:raw?data:JSON.stringify(data)});return {status:response.status,data:await response.json()}};
 const restart=async()=>{await app.close();app=await start({demo:true,file,port:0,authenticateUser:auth})};
 const create=async(extra={})=>{const trip=newTrip({id:id(),name:'Integration trip',members:['Owner'],handler:'Owner',start:today(),end:today(),...extra});const r=await request('owner','/trips/'+trip.id,'PUT',{trip,op:id()});assert.equal(r.status,200,JSON.stringify(r.data));return r.data};
 return {request,create,origin,restart,get app(){return app},close:async()=>{await app.close();await fs.rm(dir,{recursive:true,force:true})}};
}
const hash=b=>createHash('sha256').update(b).digest('hex');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X8K0AAAAASUVORK5CYII=','base64');
const photo=Buffer.concat([png,Buffer.alloc(2*1024*1024+51,37)]);
const pdf=Buffer.from('%PDF-1.4\n% Test bill bytes only\n%%EOF');
const preview='data:image/jpeg;base64,/9j/2Q==';
async function upload(req,who,base,kind,buffer,name,mime){
 let r=await req(who,base+'/start','POST',{kind,name,mime,size:buffer.length,fingerprint:hash(buffer),preview});
 assert.equal(r.status,200,JSON.stringify(r.data));
 if(r.data.duplicate)return r.data.file;
 const f=r.data.file;assert.equal(r.data.file.providerId,undefined);
 for(let i=r.data.file.offset;i<buffer.length;i+=2*1024*1024){
  r=await req(who,base+'/chunk?id='+f.id+'&offset='+i,'PUT',buffer.subarray(i,i+2*1024*1024),true);
  assert.equal(r.status,200,JSON.stringify(r.data));
 }
 assert.equal(r.data.file.state,'ready');return r.data.file;
}
test('group link supports independent joins, max, duplicates, expiry policy, approval, pause, revoke and single-link compatibility',async()=>{
 const s=await setup();try{
  const trip=await s.create(),base='/trips/'+trip.id,req=s.request;
  const invitation=await req('owner',base+'/invite','POST',{role:'contributor',mode:'group',days:7,max:2});
  assert.equal(invitation.status,201);const token=invitation.data.token;
  let result=await req('guest','/join','POST',{token,nickname:'Guest Nick'});assert.equal(result.status,200);assert.deepEqual(result.data.members,['Owner','Guest Nick']);
  result=await req('guest','/join','POST',{token});assert.equal(result.status,200);assert.equal(result.data.members.length,2);
  result=await req('second','/join','POST',{token});assert.equal(result.status,200);assert.equal(result.data.members.length,3);
  assert.equal((await req('third','/join','POST',{token})).status,409);
  assert.equal((await req('guest',base+'/invite','POST',{role:'contributor',mode:'group'})).status,403);
  assert.equal((await req('owner',base+'/invite','POST',{role:'admin',mode:'group',replace:true})).status,422);
  assert.equal((await req('owner',base+'/invite','POST',{role:'contributor',mode:'group'})).status,409);
  const next=await req('owner',base+'/invite','POST',{role:'contributor',mode:'group',days:0,max:10,approval:true,replace:true});assert.equal(next.status,201);
  assert.equal((await req('third','/join','POST',{token})).status,404);
  result=await req('third','/join','POST',{token:next.data.token});assert.equal(result.status,200);assert.equal(result.data.pending,true);assert.equal((await req('third',base)).status,404);
  const sharing=await req('owner',base+'/sharing');assert.equal(sharing.data.groupRequests.length,1);assert.equal(sharing.data.groupHistory.length,2);
  assert.equal((await req('guest',base+'/group','POST',{action:'approve',uid:'third'})).status,403);
  await req('owner',base+'/group','POST',{action:'close',closed:true});assert.equal((await req('owner',base+'/group','POST',{action:'approve',uid:'third'})).status,409);
  await req('owner',base+'/group','POST',{action:'close',closed:false});assert.equal((await req('owner',base+'/group','POST',{action:'approve',uid:'third'})).status,200);
  assert.equal((await req('third',base)).status,200);assert.equal((await req('owner',base+'/sharing')).data.groupHistory.length,3);
  await req('owner',base+'/invite','POST',{revokeId:next.data.id});assert.equal((await req('viewer','/join','POST',{token:next.data.token})).status,404);
  const closeOnStart=await req('owner',base+'/invite','POST',{role:'contributor',mode:'group',days:1,max:10,closeOnStart:true});assert.equal((await req('viewer','/join','POST',{token:closeOnStart.data.token})).status,409);
  const individual=await req('owner',base+'/invite','POST',{mode:'access',role:'viewer'});assert.equal((await req('viewer','/join','POST',{token:individual.data.token})).status,200);
  assert.equal((await req('outside','/join','POST',{token:individual.data.token})).status,404);
  await s.restart();assert.equal((await req('owner',base+'/sharing')).data.groupHistory.length,3);assert.equal((await req('owner',base)).data.expenses.length,0)
 }finally{await s.close()}
});
test('original bytes, interrupted chunks, restart, verified checksum, ACL, one-time tickets, ZIP and duplicate detection',async()=>{
 const s=await setup();try{
  const trip=await s.create(),tripPath='/trips/'+trip.id,base=tripPath+'/media',req=s.request;
  const invitation=await req('owner',tripPath+'/invite','POST',{role:'contributor',mode:'new'});await req('guest','/join','POST',{token:invitation.data.token});
  const iv=await req('owner',tripPath+'/invite','POST',{mode:'access',role:'viewer'});await req('viewer','/join','POST',{token:iv.data.token});
  const settings=(await req('owner',base)).data;assert.equal(settings.settings.limitGB,10);assert.equal(settings.settings.retentionDays,60);assert.equal(settings.settings.autoDelete,false);
  assert.equal((await req('outside',base)).status,404);assert.equal((await req('viewer',base+'/start','POST',{kind:'photo',name:'x.jpg'})).status,403);
  const startData={kind:'photo',name:'original.png',mime:'image/png',size:photo.length,fingerprint:hash(photo),preview};
  let result=await req('guest',base+'/start','POST',startData);assert.equal(result.status,200);const assetId=result.data.file.id;
  result=await req('guest',base+'/chunk?id='+assetId+'&offset=0','PUT',photo.subarray(0,2*1024*1024),true);assert.equal(result.data.file.offset,2*1024*1024);assert.equal(result.data.file.state,'uploading');
  assert.equal((await req('owner',base+'/resume','POST',{id:assetId})).status,403);
  await s.restart();
  const resumed=await req('guest',base+'/start','POST',startData);assert.equal(resumed.data.file.id,assetId);assert.equal(resumed.data.file.offset,2*1024*1024);
  result=await req('guest',base+'/resume','POST',{id:assetId});assert.equal(result.data.file.offset,2*1024*1024);
  result=await req('guest',base+'/chunk?id='+assetId+'&offset='+2*1024*1024,'PUT',photo.subarray(2*1024*1024),true);assert.equal(result.data.file.state,'ready');
  const list=(await req('viewer',base)).data;assert.equal(list.files[0].size,photo.length);assert.equal(list.files[0].preview,preview);assert.equal(list.files[0].session,undefined);assert.equal(list.files[0].providerId,undefined);assert.equal(list.files[0].uid,undefined);
  assert.equal((await req('outside',base+'/ticket','POST',{ids:[assetId]})).status,404);
  const ticket=await req('viewer',base+'/ticket','POST',{ids:[assetId]});const link=s.origin()+ticket.data.downloads[0].url;
  const direct=await fetch(link);assert.equal(direct.status,200);assert.deepEqual(Buffer.from(await direct.arrayBuffer()),photo);assert.equal((await fetch(link)).status,404);
  result=await req('owner',base+'/start','POST',startData);assert.equal(result.data.duplicate,true);assert.equal(result.data.file.id,assetId);
  const second=await upload(req,'owner',base,'photo',png,'second.png','image/png');assert.notEqual(second.id,assetId);
  const all=await req('owner',base+'/ticket','POST',{all:true,kind:'photo'});const zip=await fetch(s.origin()+all.data.downloads[0].url);assert.equal(zip.status,200);
  const contents=Object.values(unzipSync(new Uint8Array(await zip.arrayBuffer()))).map(x=>hash(Buffer.from(x)));assert.deepEqual(contents.sort(),[hash(photo),hash(png)].sort());
  const invalid=await req('guest',base+'/start','POST',{...startData,name:'invalid.png',size:png.length,fingerprint:'0'.repeat(64)});assert.equal(invalid.status,200);
  const wrong=await req('guest',base+'/chunk?id='+invalid.data.file.id+'&offset=0','PUT',png,true);assert.equal(wrong.data.invalid,true);
  assert.equal((await req('guest',base+'/ticket','POST',{ids:[invalid.data.file.id]})).status,409);
  assert.equal((await req('guest',base+'/delete','POST',{id:invalid.data.file.id,confirm:'DELETE'})).status,200);
  const revoked=await req('viewer',base+'/ticket','POST',{ids:[second.id]});await req('owner',tripPath+'/access','POST',{uid:'viewer',role:null});assert.equal((await fetch(s.origin()+revoked.data.downloads[0].url)).status,404);
  assert.equal((await req('guest',base+'/delete','POST',{id:second.id,confirm:'DELETE'})).status,403);
 }finally{await s.close()}
});
test('bill inbox atomic conversion, immutable attachment, retention, cleanup and protected trip purge',async()=>{
 const s=await setup();try{
  const trip=await s.create({approvalRequired:true}),tripPath='/trips/'+trip.id,base=tripPath+'/media',req=s.request;
  const iv=await req('owner',tripPath+'/invite','POST',{mode:'new',role:'contributor'});await req('guest','/join','POST',{token:iv.data.token});
  const bill=await upload(req,'guest',base,'bill',pdf,'Food.pdf','application/pdf');const img=await upload(req,'owner',base,'photo',png,'Trip.png','image/png');
  assert.equal((await req('owner',tripPath)).data.expenses.length,0);
  let updated=(await req('guest',tripPath)).data;assert.equal(updated.mediaSummary.billPending,1);
  const fields={id:bill.id,rev:updated.rev,description:'Food',amount:10001,date:today(),category:'Food',payer:'Guest',participants:['Owner','Guest'],method:'UPI'};
  assert.equal((await req('guest',base+'/convert','POST',{...fields,rev:updated.rev-1})).status,409);
  const converted=await req('guest',base+'/convert','POST',fields);assert.equal(converted.status,200,JSON.stringify(converted.data));assert.equal(converted.data.trip.expenses.length,1);assert.equal(converted.data.trip.expenses[0].receiptMediaId,bill.id);assert.equal(converted.data.trip.expenses[0].approved,false);assert.equal(Object.values(converted.data.trip.expenses[0].split).reduce((s,n)=>s+n,0),10001);
  const retry=await req('guest',base+'/convert','POST',fields);assert.equal(retry.data.expenseId,converted.data.expenseId);assert.equal(retry.data.trip.expenses.length,1);
  updated=(await req('owner',tripPath)).data;updated.expenses[0].receiptMediaId='fake';assert.equal((await req('owner',tripPath,'PUT',{trip:updated,op:randomUUID()})).status,422);
  assert.equal((await req('owner',base+'/delete','POST',{id:bill.id,confirm:'DELETE'})).status,409);
  assert.equal((await req('guest',base+'/settings','POST',{retentionDays:30,limitGB:10,autoDelete:true,confirm:'ENABLE'})).status,403);
  const overdue=await upload(req,'owner',base,'bill',Buffer.concat([pdf,Buffer.from('another')]),'Fuel.pdf','application/pdf');
  await s.app.store.mutate(trip.id,r=>{r.media.files.find(a=>a.id===img.id).createdAt=Date.now()-61*86400000;r.media.files.find(a=>a.id===overdue.id).createdAt=Date.now()-8*86400000;return r});
  assert.equal((await req('owner',base+'?kind=bill&filter=overdue')).data.total,1);
  assert.equal((await req('owner',base+'/settings','POST',{retentionDays:60,limitGB:10,autoDelete:true})).status,422);
  assert.equal((await req('owner',base+'/settings','POST',{retentionDays:60,limitGB:10,autoDelete:true,confirm:'ENABLE'})).status,200);
  await req('owner','/trips');for(let i=0;i<20;i++){const current=(await req('owner',base)).data;if(current.summary.photoCount===0)break;await new Promise(r=>setTimeout(r,30))}
  const files=(await req('owner',base+'?kind=bill')).data;assert.equal(files.summary.photoCount,0);assert.equal(files.total,2);
  updated=(await req('owner',tripPath)).data;updated.deleted=true;assert.equal((await req('owner',tripPath,'PUT',{trip:updated,op:id()})).status,200);
  assert.equal((await req('owner',tripPath+'/purge','POST',{confirm:'DELETE'})).status,409);
  assert.equal((await req('owner','/recycle-bin/empty','POST',{confirm:'DELETE'})).data.retained.includes(trip.id),true);
  assert.equal((await req('owner',base+'/clear','POST',{mode:'trip',confirm:'DELETE PHOTOS'})).status,422);
  assert.equal((await req('owner',base+'/clear','POST',{mode:'trip',confirm:'DELETE TRIP FILES'})).data.remaining,0);
  assert.equal((await req('owner',tripPath+'/purge','POST',{confirm:'DELETE'})).status,200);
 }finally{await s.close()}
});
