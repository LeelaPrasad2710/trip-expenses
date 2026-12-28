import test from 'node:test';
import assert from 'node:assert/strict';
import {newTrip,allocate,balances,totals,today,id,validateTrip,activeMembers,budgetPerTraveller} from '../shared/domain.mjs';
import {removeMember} from '../backend/workspace-features.mjs';
import {updatePaymentCenter,centerView,settlementRoutes,validateRoutes} from '../backend/payment-center.mjs';
import {updateCoordination,publicCoordination} from '../backend/coordination.mjs';
const owner={uid:'owner',name:'Owner'},a={uid:'alice',name:'Alice'},b={uid:'bob',name:'Bob'},c={uid:'chris',name:'Chris'};
function fixture(){return {trip:newTrip({name:'New Year',members:['Owner','Alice','Bob','Chris'],handler:'Owner',start:today(),end:today(),rev:1,budget:7150000}),acl:{owner:'owner',alice:'contributor',bob:'contributor',chris:'contributor'},accounts:{owner:{member:'Owner'},alice:{member:'Alice'},bob:{member:'Bob'},chris:{member:'Chris'}},invites:{}}}
function expense(r,amount,paid,split,extra={}){return {id:id(),date:today(),description:'Villa',amount,paid,split:split||allocate(amount,Object.fromEntries(r.trip.members.map(m=>[m,1]))),category:'Stay',method:'UPI',kind:'expense',approved:true,splitMode:'equal',splitScope:'auto',...extra}}
const remove=(r,u,member,all=true,action='remove')=>removeMember(r,u,{action,member,all,rev:r.trip.rev,confirm:true});
const pay=(r,u,action,fields)=>updatePaymentCenter(r,u,{action,rev:r.trip.rev,op:id(),...fields});
test('owner removes unused traveller referenced by draft and deleted expense, exact splits, permissions and audit',()=>{
 const r=fixture();r.trip.expenses=[expense(r,100001,{Owner:100001}),expense(r,3000,{Owner:3000},undefined,{draft:true}),expense(r,9000,{Owner:9000},undefined,{deleted:true})];
 const snapshot=structuredClone(r);const preview=remove(r,owner,'Chris',true,'previewRemove');assert.equal(preview.count,3);assert.equal(preview.retained,false);assert.deepEqual(r,snapshot);
 assert.throws(()=>remove(r,a,'Chris'),e=>e.status===403);
 assert.throws(()=>remove(r,owner,'Owner'),e=>e.status===422);
 assert.throws(()=>removeMember(r,owner,{action:'remove',member:'Chris',rev:0,confirm:true}),e=>e.status===409);
 remove(r,owner,'Chris');assert.deepEqual(r.trip.members,['Owner','Alice','Bob']);assert.equal(r.acl.chris,undefined);assert.equal(r.accounts.chris,undefined);assert.equal(totals(r.trip).spent,100001);assert.equal(Object.values(balances(r.trip)).reduce((a,b)=>a+b,0),0);assert.ok(r.trip.expenses.every(e=>!Object.hasOwn(e.split,'Chris')));assert.ok(r.trip.logs.at(-1).action.includes('Removed Chris'));assert.doesNotThrow(()=>validateTrip(r.trip));
});
test('removal with actual payment history retains inactive identity, protects custom shares and closes affected requests',()=>{
 const r=fixture();r.trip.expenses=[expense(r,10000,{Chris:10000}),expense(r,20000,{Owner:20000},{Alice:15000,Bob:5000},{splitMode:'ratio',splitScope:'manual'})];
 pay(r,owner,'request-one',{kind:'advance',from:'Chris',to:'Owner',amount:1000});
 const req=r.paymentCenter.rounds[0].requests[0];
 pay(r,owner,'received',{requestId:req.id,amount:500,date:today(),method:'Cash',confirmActual:true,confirmReceipt:true});
 const payments=structuredClone(r.trip.payments);
 remove(r,owner,'Chris');assert.deepEqual(r.trip.payments,payments);assert.ok(r.trip.members.includes('Chris'));assert.ok(!activeMembers({...r.trip,memberDates:r.memberDates},today()).includes('Chris'));assert.equal(budgetPerTraveller({...r.trip,memberDates:r.memberDates}).count,3);
 assert.equal(r.trip.expenses[0].paid.Chris,10000);assert.deepEqual(r.trip.expenses[1].split,{Alice:15000,Bob:5000});assert.ok(r.paymentCenter.rounds[0].closedAt);assert.equal(totals(r.trip).spent,30000);assert.equal(Object.values(balances(r.trip)).reduce((a,b)=>a+b,0),0);
});
test('couple pairing respects opposite signs and exact settlement, vehicle shared metadata and duplicate couple constraints',()=>{
 const r=fixture();r.trip.expenses=[expense(r,10000,{Alice:10000},{Owner:4000,Alice:1000,Bob:2000,Chris:3000})];
 const save=(kind,item)=>updateCoordination(r,owner,{action:'save',kind,item,version:r.coordination?.version||0});
 save('couples',{title:'Alice and Bob',members:['Alice','Bob']});save('vehicles',{title:'Car 1',members:['Alice','Bob'],capacity:4});
 assert.throws(()=>save('couples',{title:'Duplicate',members:['Alice','Chris']}),e=>e.status===422);
 assert.deepEqual(publicCoordination(r,owner).vehicles[0].members,['Alice','Bob']);
 const routes=settlementRoutes(r);assert.deepEqual(routes[0],{from:'Bob',to:'Alice',amount:2000});assert.doesNotThrow(()=>validateRoutes(r,routes));
 pay(r,owner,'settings',{handler:'Owner',mode:'centralized'});assert.deepEqual(settlementRoutes(r)[0],routes[0]);assert.doesNotThrow(()=>validateRoutes(r,settlementRoutes(r)));
});
test('individual request reservations, payer cannot confirm receipt, recipient can confirm cash and offsets',()=>{
 const r=fixture();r.trip.expenses=[expense(r,10000,{Alice:5000,Owner:5000},{Owner:1000,Alice:1000,Bob:6000,Chris:2000})];
 pay(r,owner,'request-one',{kind:'settlement',from:'Bob',to:'Alice',amount:4000});const q=r.paymentCenter.rounds[0].requests[0];
 assert.throws(()=>pay(r,owner,'request-one',{kind:'settlement',from:'Bob',to:'Owner',amount:3000}),e=>e.status===409);
 assert.throws(()=>pay(r,b,'received',{requestId:q.id,amount:1000,date:today(),method:'Cash',confirmActual:true,confirmReceipt:true}),e=>e.status===403);
 pay(r,a,'received',{requestId:q.id,amount:1000,date:today(),method:'Cash',confirmActual:true,confirmReceipt:true});assert.equal(centerView(r,a).rounds[0].requests[0].remaining,3000);
 pay(r,a,'received',{requestId:q.id,amount:3000,date:today(),method:'Old credit offset',reference:'Agreed prior credit 1',confirmActual:true,confirmReceipt:true});assert.equal(centerView(r,a).rounds[0].requests[0].remaining,0);assert.equal(balances(r.trip).Alice,0);
 pay(r,b,'direct',{kind:'settlement',from:'Bob',to:'Owner',amount:2000,date:today(),method:'Cash',confirmActual:true});assert.equal(balances(r.trip).Bob,-2000);const tx=r.paymentCenter.transactions.at(-1);assert.equal(tx.status,'submitted');pay(r,owner,'review',{id:tx.id,decision:'confirm',confirm:true});assert.equal(balances(r.trip).Bob,0);
});
test('API: member removal and vehicle validation persist, only owner can delete posted expenses, new trip joins have no resplit warning',async()=>{
 const [{start},fs,os,path]=await Promise.all([import('../backend/server.js'),import('node:fs/promises'),import('node:os'),import('node:path')]);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tl-simple-')),file=path.join(dir,'data.json');
 const app=await start({demo:true,file,port:0,authenticateUser:async req=>({owner,alice:a,bob:b,chris:c}[req.headers['x-test-user']]||{uid:'stranger',name:'Stranger'})});
 const r=fixture(),base='/trips/'+r.trip.id;
 const req=async(u,route,method='GET',body)=>{const response=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'content-type':'application/json','x-test-user':u},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json()}};
 try{
  r.groupHistory=[{member:'Alice',joinedAt:new Date().toISOString()}];
  await app.store.mutate(r.trip.id,()=>r);
  assert.equal((await req('owner',base)).data.groupNewCount,0);
  const v=await req('owner',base+'/coordination','POST',{action:'save',kind:'vehicles',version:0,item:{title:'Car A',members:['Alice','Owner'],capacity:4}});assert.equal(v.status,200);
  const vehicle=v.data.records[0];let t=(await req('alice',base)).data;
  const e=expense(r,10000,{Alice:10000},{Alice:5000,Owner:5000},{category:'Transport',vehicleId:vehicle.id,vehicleName:'Car A',splitScope:'manual'});
  const invalid=await req('alice',base,'PUT',{trip:{...t,expenses:[{...e,vehicleName:'Tampered'}]},op:id()});assert.equal(invalid.status,422);
  const saved=await req('alice',base,'PUT',{trip:{...t,expenses:[e]},op:id()});assert.equal(saved.status,200);t=saved.data;
  assert.equal(t.expenses[0].vehicleName,'Car A');
  assert.equal((await req('alice',base,'PUT',{trip:{...t,expenses:[{...t.expenses[0],deleted:true}]},op:id()})).status,403);
  const preview=await req('owner',base+'/members','POST',{action:'previewRemove',member:'Chris',rev:t.rev,all:true});assert.equal(preview.status,200);assert.equal(preview.data.retained,false);
  const removed=await req('owner',base+'/members','POST',{action:'remove',member:'Chris',rev:t.rev,confirm:true,all:true});assert.equal(removed.status,200);assert.ok(!removed.data.members.includes('Chris'));
  assert.equal((await req('chris',base)).status,404);assert.deepEqual(removed.data.expenses[0].split,{Alice:5000,Owner:5000});
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});
