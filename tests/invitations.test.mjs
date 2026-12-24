import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {start} from '../backend/server.js';
import {newTrip,id,today} from '../shared/domain.mjs';
import {createInvitation,redeemInvitation,hashToken,sharingState,safePhoto} from '../backend/invitations.mjs';

const owner={uid:'owner-1',name:'Owner'};
const guest={uid:'guest-1',name:'Guest',photo:'https://lh3.googleusercontent.com/example'};
const record=()=>({trip:newTrip({name:'Historical trip',members:['Owner','Existing'],handler:'Owner',rev:5,expenses:[{id:id(),description:'Food',date:today(),category:'Food',method:'UPI',kind:'expense',amount:100,paid:{Owner:100},split:{Owner:50,Existing:50},approved:true}]}),acl:{[owner.uid]:'owner'},invites:{},ops:[]});
test('auto-add, preserved expense splits and logs, no duplicate identity, photo safety',()=>{
 const r=record(),before=structuredClone(r.trip.expenses),a=createInvitation(r,owner,{role:'contributor',mode:'new'});
 redeemInvitation(r,guest,hashToken(a.token));
 assert.deepEqual(r.trip.members,['Owner','Existing','Guest']);assert.deepEqual(r.trip.expenses,before);assert.equal(r.trip.rev,6);
 assert.equal(r.acl[guest.uid],'contributor');assert.equal(r.accounts[guest.uid].member,'Guest');assert.equal(r.accounts[guest.uid].photo,guest.photo);
 assert.throws(()=>redeemInvitation(r,guest,hashToken(a.token)),e=>e.status===404);
 const b=createInvitation(r,owner,{role:'admin',mode:'new'});
 assert.throws(()=>redeemInvitation(r,guest,hashToken(b.token)),e=>e.status===409);
 assert.ok(r.invites[hashToken(b.token)]);assert.equal(r.acl[guest.uid],'contributor');
 assert.equal(safePhoto('https://malicious.example/avatar.png'),undefined);
});
test('existing traveller requires an owner-selected invitation and duplicate names do not consume links',()=>{
 const r=record(),before=structuredClone(r.trip.expenses);
 const a=createInvitation(r,owner,{role:'contributor',mode:'new'});
 assert.throws(()=>redeemInvitation(r,{...guest,name:' existing '},hashToken(a.token)),e=>e.status===409);
 assert.ok(r.invites[hashToken(a.token)]);
 const b=createInvitation(r,owner,{role:'contributor',mode:'existing',member:'Existing'});
 assert.throws(()=>createInvitation(r,owner,{role:'viewer',mode:'existing',member:'Existing'}),e=>e.status===409);
 redeemInvitation(r,guest,hashToken(b.token),'Ignored nickname');
 assert.deepEqual(r.trip.members,['Owner','Existing']);assert.deepEqual(r.trip.expenses,before);
 assert.equal(r.accounts[guest.uid].member,'Existing');
 assert.throws(()=>createInvitation(r,owner,{role:'viewer',mode:'existing',member:'Existing'}),e=>e.status===409);
});
test('legacy invite stays access-only; explicit viewer access; expired and revoked invitations',()=>{
 const r=record();
 const token='old-token';r.invites[hashToken(token)]={role:'viewer',expires:Date.now()+10000};
 redeemInvitation(r,guest,hashToken(token));assert.deepEqual(r.trip.members,['Owner','Existing']);assert.equal(r.accounts[guest.uid].member,undefined);
 const a=createInvitation(r,owner,{role:'viewer',mode:'access'});r.invites[hashToken(a.token)].expires=Date.now()-1;
 assert.throws(()=>redeemInvitation(r,{uid:'expired',name:'Expired'},hashToken(a.token)),e=>e.status===404);
 r.trip.completed=true;assert.throws(()=>createInvitation(r,owner,{role:'contributor',mode:'new'}),e=>e.status===409);
 assert.equal(sharingState(r,owner).invitations.length,0);
});
test('API multi-account: invite/join, duplicate checks, owner-only sharing, permissions, stale revision, revoke and persistence',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tripledger-invite-')),file=path.join(dir,'data.json');
 // Inject identities only into an explicitly started loopback demo test server.
 const identities={owner,guest,other:{uid:'guest-2',name:'Guest'},viewer:{uid:'viewer-1',name:'Viewer'}};
 const authenticateUser=async req=>{const u=identities[req.headers['x-test-identity']];if(!u)throw Object.assign(Error('Sign in required'),{status:401});return u};
 let app=await start({demo:true,port:0,file,authenticateUser});
 const req=async(who,route,method='GET',body)=>{const r=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'Content-Type':'application/json','x-test-identity':who},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
 try{
  const t=record().trip;t.rev=0;
  const created=await req('owner','/trips/'+t.id,'PUT',{trip:t,op:id()});assert.equal(created.status,200);
  const base='/trips/'+t.id;
  const before=created.data.expenses;
  assert.equal((await req('guest',base)).status,404);assert.equal((await req('guest',base+'/sharing')).status,403);
  const a=await req('owner',base+'/invite','POST',{role:'contributor',mode:'new'});assert.equal(a.status,201);
  assert.equal((await req('owner','/join','POST',{token:a.data.token})).status,409);
  let joined=await req('guest','/join','POST',{token:a.data.token});assert.equal(joined.status,200);assert.deepEqual(joined.data.members,['Owner','Existing','Guest']);assert.deepEqual(joined.data.expenses,before);
  assert.equal((await req('other','/join','POST',{token:a.data.token})).status,404);
  assert.equal((await req('owner',base,'PUT',{trip:created.data,op:id()})).status,409);
  const state=await req('owner',base+'/sharing');assert.equal(state.status,200);assert.equal(state.data.accounts.find(a=>a.uid===guest.uid).name,'Guest');assert.equal(state.data.invitations.length,0);
  assert.equal((await req('guest',base+'/invite','POST',{role:'admin',mode:'new'})).status,403);
  assert.equal((await req('guest',base,'PUT',{trip:{...joined.data,name:'No'},op:id()})).status,403);
  const b=await req('owner',base+'/invite','POST',{role:'viewer',mode:'new'});assert.equal((await req('other','/join','POST',{token:b.data.token})).status,409);
  const c=await req('owner',base+'/invite','POST',{role:'viewer',mode:'existing',member:'Existing'});
  joined=await req('viewer','/join','POST',{token:c.data.token});assert.equal(joined.status,200);assert.deepEqual(joined.data.expenses,before);
  assert.equal((await req('viewer',base,'PUT',{trip:joined.data,op:id()})).status,403);
  assert.equal((await req('owner',base+'/invite','POST',{revokeId:b.data.id})).status,200);
  assert.equal((await req('other','/join','POST',{token:b.data.token})).status,404);
  const latest=(await req('owner',base)).data;assert.equal((await req('owner',base,'PUT',{trip:{...latest,members:latest.members.filter(m=>m!=='Guest')},op:id()})).status,409);
  assert.equal((await req('owner',base+'/access','POST',{uid:guest.uid,role:null})).status,200);
  assert.equal((await req('guest',base)).status,404);
  assert.deepEqual((await req('owner',base)).data.expenses,before);
  await app.close();app=await start({demo:true,port:0,file,authenticateUser});
  assert.equal((await req('owner',base+'/sharing')).data.accounts.some(a=>a.uid===guest.uid),false);
  assert.equal((await req('owner',base)).data.members.includes('Guest'),true);
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});
