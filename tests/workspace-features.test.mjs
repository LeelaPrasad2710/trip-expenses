import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {start} from '../backend/server.js';
import {newTrip,id,today,allocate,balances,activeMembers} from '../shared/domain.mjs';
import {resplitPlan,applyResplit,undoResplit,cleanupDecision,validateProfile,contactsFor,recordPaymentProof} from '../backend/workspace-features.mjs';

const owner={uid:'owner',name:'Owner'},guest={uid:'guest',name:'Guest'},outsider={uid:'outsider',name:'Outsider'};
const names=['Owner',...Array.from({length:9},(_,i)=>'Person '+(i+1))],members=[...names,'Guest'];
const expense=(extra={})=>({id:id(),description:'Dinner',date:'2026-01-01',amount:10001,kind:'expense',category:'Food',method:'UPI',approved:true,paid:{Owner:10001},split:allocate(10001,Object.fromEntries(names.map(m=>[m,1]))),splitMode:'equal',splitScope:'auto',...extra});
function fixture(){return {trip:newTrip({name:'Test trip',members,handler:'Owner',start:'2026-01-01',end:'2026-01-05',rev:6,expenses:[expense(),expense({locked:true}),expense({splitMode:'custom'}),expense({splitScope:'manual'})],payments:[{id:id(),from:'Guest',to:'Owner',amount:100,date:'2026-01-02',confirmed:true}]}),acl:{owner:'owner',guest:'contributor'},accounts:{owner:{name:'Owner',member:'Owner'},guest:{name:'Guest',member:'Guest'}},memberDates:Object.fromEntries(members.map(m=>[m,{from:m==='Guest'?'2026-01-02':'2026-01-01',left:''}])),invites:{}}}
const args={rev:6,scope:'all',method:'equal',members,weights:{},allowCustom:false,includeSubset:false};
test('10 to 11 travellers: exact amounts, skip locked/custom/manual, preserve payments and undo',()=>{
 const r=fixture(),old=structuredClone(r.trip),plan=resplitPlan(r,owner,args);
 assert.equal(plan.preview.count,1);assert.equal(plan.preview.skipped.locked,1);assert.equal(plan.preview.skipped.custom,1);assert.equal(plan.preview.skipped.subset,1);
 assert.throws(()=>applyResplit(r,owner,{...args,confirm:true,fingerprint:'bad'}),e=>e.status===409);
 applyResplit(r,owner,{...args,confirm:true,fingerprint:plan.preview.fingerprint});
 assert.equal(Object.keys(r.trip.expenses[0].split).length,11);assert.equal(Object.values(r.trip.expenses[0].split).reduce((s,n)=>s+n,0),10001);
 assert.deepEqual(r.trip.payments,old.payments);assert.deepEqual(r.trip.expenses[0].paid,old.expenses[0].paid);assert.equal(Object.values(balances(r.trip)).reduce((s,n)=>s+n,0),0);
 assert.throws(()=>resplitPlan(r,owner,args),e=>e.status===409);
 undoResplit(r,owner,{rev:7,confirm:true});assert.deepEqual(r.trip.expenses,old.expenses);assert.deepEqual(r.trip.payments,old.payments);
 assert.throws(()=>undoResplit(r,owner,{rev:8,confirm:true}),e=>e.status===409);
});
test('date based participation and explicit weighted resplit',()=>{
 const r=fixture();const t={...r.trip,memberDates:r.memberDates};assert.equal(activeMembers(t,'2026-01-01').length,10);assert.equal(activeMembers(t,'2026-01-02').length,11);
 t.memberDates.Guest.left='2026-01-04';assert.equal(activeMembers(t,'2026-01-04').length,10);
 const plan=resplitPlan(r,owner,{...args,scope:'selected',selected:[r.trip.expenses[0].id],members:['Owner','Guest'],method:'weighted',weights:{Owner:2,Guest:1}});assert.equal(plan.preview.count,1);assert.equal(plan.next.expenses[0].split.Owner,6667);
 assert.throws(()=>resplitPlan(r,guest,args),e=>e.status===403);
});
test('private profile defaults, opt-in contact visibility, retention and permission guards',()=>{
 const r=fixture(),p=validateProfile({nickname:'Travel Guest',phone:'+919876543210',upi:'guest@bank',retentionDays:30},guest,null);
 assert.equal(p.sharePhone,false);assert.equal(p.shareUpi,false);assert.equal(contactsFor(r,owner.uid,{guest:p}).find(c=>c.member==='Guest').phone,undefined);
 assert.equal(contactsFor(r,guest.uid,{guest:p}).find(c=>c.self).phone,p.phone);
 assert.equal(contactsFor(r,owner.uid,{guest:{...p,sharePhone:true}}).find(c=>c.member==='Guest').phone,p.phone);
 const photo='https://example.test/guest-photo.jpg';
 assert.equal(contactsFor(r,owner.uid,{guest:{...p,photo,sharePhoto:false}}).find(c=>c.member==='Guest').photo,undefined);
 assert.equal(contactsFor(r,owner.uid,{guest:{...p,photo,sharePhoto:true}}).find(c=>c.member==='Guest').photo,photo);
 assert.equal(contactsFor(r,guest.uid,{guest:{...p,photo,sharePhoto:false}}).find(c=>c.self).photo,photo);
 assert.throws(()=>contactsFor(r,outsider.uid,{guest:p}),e=>e.status===404);
 assert.throws(()=>validateProfile({phone:'123'},guest,null),e=>e.status===422);
 r.trip.deleted=true;const now=Date.now();assert.equal(cleanupDecision(r,owner,7,now),r);assert.equal(r.deletedAt,now);assert.equal(cleanupDecision(r,guest,7,now+8*86400000),r);assert.equal(cleanupDecision(r,owner,7,now+8*86400000),null)
});
test('loopback API: profile, nickname join, shared privacy, resplit, pending proof, owner-only permanent deletion, restart',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tripledger-features-')),file=path.join(dir,'data.json'),users={owner,guest,outsider};
 const authenticateUser=async req=>users[req.headers['x-test-user']]||outsider;
 let app=await start({demo:true,port:0,file,authenticateUser});
 const req=async(who,route,method='GET',body)=>{const r=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'Content-Type':'application/json','x-test-user':who},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
 try{
  const p=await req('guest','/profile','PUT',{nickname:'Guest Nick',phone:'+919876543210',upi:'guest@bank',sharePhone:true});assert.equal(p.status,200);
  const t=newTrip({name:'New trip',members:names,handler:'Owner',start:'2026-01-01',end:'2026-01-05',expenses:[expense()]});
  const base='/trips/'+t.id;assert.equal((await req('owner',base,'PUT',{trip:t,op:id()})).status,200);
  const inv=await req('owner',base+'/invite','POST',{role:'contributor',mode:'new'});assert.equal(inv.status,201);
  const joined=await req('guest','/join','POST',{token:inv.data.token});assert.equal(joined.status,200);assert.equal(joined.data.members.at(-1),'Guest Nick');
  assert.equal((await req('outsider',base+'/contacts')).status,404);
  const contacts=await req('owner',base+'/contacts');assert.equal(contacts.data.at(-1).phone,p.data.phone);assert.equal(contacts.data.at(-1).upi,undefined);
  const input={...args,rev:joined.data.rev,members:joined.data.members,action:'preview'};const plan=await req('owner',base+'/resplit','POST',input);assert.equal(plan.status,200);assert.equal(plan.data.count,1);
  assert.equal((await req('guest',base+'/resplit','POST',input)).status,403);
  let current=await req('owner',base+'/resplit','POST',{...input,action:'apply',confirm:true,fingerprint:plan.data.fingerprint});assert.equal(current.status,200);
  const transfer={from:'Guest Nick',to:'Owner',amount:100};let proof=await req('guest',base+'/payment-proof','POST',{...transfer,rev:current.data.rev,action:'record',reference:'UTR TEST'});assert.equal(proof.status,200);assert.equal(proof.data.payments[0].confirmed,false);
  assert.equal((await req('outsider',base+'/payment-proof','POST',{rev:proof.data.rev,id:proof.data.payments[0].id,reference:'Bad'})).status,403);
  current=await req('owner',base,'PUT',{trip:{...proof.data,deleted:true},op:id()});assert.equal(current.status,200);
  assert.equal((await req('guest',base+'/purge','POST',{confirm:'DELETE'})).status,403);assert.equal((await req('owner',base+'/purge','POST',{confirm:'NO'})).status,422);
  assert.equal((await req('owner','/recycle-bin/empty','POST',{confirm:'DELETE'})).status,200);
  assert.equal((await req('owner',base)).status,404);
  await app.close();app=await start({demo:true,port:0,file,authenticateUser});
  assert.equal((await req('guest','/profile')).data.nickname,'Guest Nick');assert.equal((await req('owner',base)).status,404);
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});
