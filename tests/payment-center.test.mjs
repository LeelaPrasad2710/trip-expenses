import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {newTrip,allocate,balances,totals,today,id} from '../shared/domain.mjs';
import {updatePaymentCenter,centerView,budgetTargets,settlementRoutes,validateRoutes,protectPaymentLedger,getPaymentProof} from '../backend/payment-center.mjs';
import {start} from '../backend/server.js';

const people=['Leela',...Array.from({length:9},(_,i)=>'Member '+(i+1))];
const owner={uid:'owner',name:'Leela'},guest={uid:'guest',name:'Member 1'},other={uid:'other',name:'Member 2'},viewer={uid:'viewer',name:'Viewer'},outsider={uid:'stranger',name:'Not a member'};
const proof='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQMAAAAl21bKAAAAA1BMVEUAAACnej3aAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';
function exp(amount,paid,split){return {id:id(),date:today(),description:'Group expense',amount,paid,split:split||allocate(amount,Object.fromEntries(people.map(m=>[m,1]))),category:'Food',method:'UPI',kind:'expense',approved:true}}
function fixture(){return {trip:newTrip({name:'Wayanad',budget:8000000,members:people,handler:'Leela',start:today(),end:today(),rev:1}),acl:{owner:'owner',guest:'contributor',other:'contributor',viewer:'viewer'},accounts:{owner:{member:'Leela'},guest:{member:'Member 1'},other:{member:'Member 2'}},invites:{}}}
const op=(r,u,action,values={})=>updatePaymentCenter(r,u,{action,...values,rev:r.trip.rev,op:id()});
const createRound=(r,lines=people.slice(1).map(from=>({from,to:'Leela',amount:800000})))=>{op(r,owner,'advance',{title:'Trip advance',due:today(),lines});return r.paymentCenter.rounds.at(-1)};
const submit=(r,u,requestId,amount,reference,extra={})=>op(r,u,'submit',{requestId,amount,date:today(),method:'UPI',reference,...extra});
const review=(r,u,p,decision='confirm')=>op(r,u,'review',{id:p.id,decision,confirm:true,reason:'Wrong payment'});
function confirmAllAdvances(r){
 const round=createRound(r);
 for(const [i,q] of round.requests.entries()){op(r,owner,'manual',{requestId:q.id,amount:q.amount,date:today(),method:'UPI',reference:'advance-'+i,confirmActual:true,confirmReceipt:true})}
 return round;
}
function final(r,lines=settlementRoutes(r)){return op(r,owner,'final',{title:'Final collection',due:today(),lines,confirm:true,fingerprint:centerView(r,owner).fingerprint})}

test('10-person ₹80k budget: advance targets, higher/lower actual costs, exact refunds and direct expense credit',()=>{
 const r=fixture();assert.deepEqual(Object.values(budgetTargets(r)),Array(10).fill(800000));
 confirmAllAdvances(r);assert.equal(totals(r.trip).spent,0);assert.equal(r.trip.payments.length,9);assert.equal(r.trip.funds.length,0);
 r.trip.expenses=[exp(8500000,{Leela:8500000})];
 let view=centerView(r,owner);assert.equal(view.spent,8500000);assert.equal(view.balances.find(m=>m.member==='Member 1').balance,-50000);assert.equal(view.suggestions.length,9);assert.ok(view.suggestions.every(p=>p.amount===50000&&p.to==='Leela'));
 r.trip.expenses=[exp(7500000,{Leela:7500000})];view=centerView(r,owner);assert.ok(view.suggestions.every(p=>p.amount===50000&&p.from==='Leela'));
 r.trip.expenses=[exp(8500000,{Leela:8300000,'Member 1':200000})];view=centerView(r,owner);assert.equal(view.balances.find(m=>m.member==='Member 1').balance,150000);
 assert.equal(Object.values(balances(r.trip)).reduce((n,v)=>n+v,0),0);
 const before=structuredClone(r.trip.payments);op(r,owner,'settings',{handler:'Leela',mode:'centralized'});let routes=settlementRoutes(r);assert.ok(routes.every(p=>p.from==='Leela'||p.to==='Leela'));validateRoutes(r,routes);assert.deepEqual(r.trip.payments,before);
 // No unnecessary transfers through the handler in direct mode; manual routing validated.
 op(r,owner,'settings',{mode:'individual',handler:'Leela'});routes=settlementRoutes(r);validateRoutes(r,routes);
 assert.throws(()=>validateRoutes(r,[{from:'Leela',to:'Member 1',amount:1}]),e=>e.status===422);
 assert.throws(()=>validateRoutes(r,[{from:'Leela',to:'Member 1',amount:1},{from:'Member 1',to:'Leela',amount:1},...routes]),e=>e.status===422);
});

test('partial advances, payer/recipient permissions, duplicate reference/proof, review, privacy, stale ops and immutable counted transfers',()=>{
 const r=fixture(),q=createRound(r).requests[0];
 assert.throws(()=>submit(r,other,q.id,400000,'bad'),e=>e.status===403);
 assert.throws(()=>submit(r,viewer,q.id,400000,'bad'),e=>e.status===403);
 submit(r,guest,q.id,400000,'UTR 123',{proof});let p=r.paymentCenter.transactions[0];
 assert.equal(r.trip.payments.length,0);
 assert.equal(centerView(r,guest).rounds[0].requests[0].status,'Submitted');
 assert.equal(centerView(r,guest).rounds[0].requests[0].available,400000);
 assert.equal(centerView(r,other).transactions[0].reference,undefined);assert.equal(centerView(r,other).transactions[0].canReadProof,false);
 assert.ok(!JSON.stringify(centerView(r,owner)).includes(proof));
 assert.equal(getPaymentProof(r,guest,p.id).proof,proof);
 assert.throws(()=>getPaymentProof(r,other,p.id),e=>e.status===404);
 assert.throws(()=>review(r,guest,p),e=>e.status===403);
 assert.throws(()=>submit(r,guest,q.id,400001,'over'),e=>e.status===409);
 assert.throws(()=>submit(r,guest,q.id,100000,'utr123'),e=>e.status===409);
 assert.throws(()=>submit(r,guest,q.id,100000,'new-ref',{proof}),e=>e.status===409);
 review(r,owner,p);assert.equal(r.trip.payments.length,1);assert.equal(centerView(r,guest).rounds[0].requests[0].status,'Partially paid');
 const payload={action:'submit',op:id(),rev:r.trip.rev,requestId:q.id,date:today(),amount:400000,method:'UPI',reference:'part-2'};
 updatePaymentCenter(r,guest,payload);const rev=r.trip.rev;updatePaymentCenter(r,guest,payload);assert.equal(r.trip.rev,rev);assert.equal(r.paymentCenter.transactions.length,2);
 p=r.paymentCenter.transactions[1];review(r,owner,p,'reject');assert.equal(centerView(r,guest).rounds[0].requests[0].remaining,400000);
 submit(r,guest,q.id,400000,'part-2');review(r,owner,r.paymentCenter.transactions.at(-1));assert.equal(centerView(r,guest).rounds[0].requests[0].status,'Confirmed');
 assert.equal(r.trip.payments.length,2);assert.equal(totals(r.trip).spent,0);
 assert.throws(()=>protectPaymentLedger(r,{...r.trip,payments:[]}),e=>e.status===409);
 assert.throws(()=>protectPaymentLedger(r,{...r.trip,currency:'USD'}),e=>e.status===409);
 const changed=structuredClone(r.trip);changed.payments=changed.payments.map(p=>Object.fromEntries(Object.entries(p).reverse()));protectPaymentLedger(r,changed);
 assert.throws(()=>updatePaymentCenter(r,owner,{...payload,op:id(),rev:0}),e=>e.status===409);
});

test('final settlement on completed trip, stale review after financial edit, preservation of confirmed transfers and private expenses',()=>{
 const r=fixture();confirmAllAdvances(r);r.trip.expenses=[exp(8500000,{Leela:8500000})];r.trip.completed=true;
 r.travel={private:{guest:[{amount:1000000}]}};
 final(r);let round=r.paymentCenter.rounds.at(-1);
 assert.equal(round.requests.length,9);assert.equal(centerView(r,owner).rounds.at(-1).stale,false);
 assert.equal(r.paymentCenter.rounds[0].closedBy,'Leela');
 const q=round.requests.find(q=>q.from===guest.name);
 submit(r,guest,q.id,25000,'final1');review(r,owner,r.paymentCenter.transactions.at(-1));
 assert.equal(centerView(r,owner).rounds.at(-1).stale,false);assert.equal(centerView(r,owner).rounds.at(-1).requests.find(x=>x.id===q.id).remaining,25000);
 submit(r,guest,q.id,25000,'final2');
 r.trip.expenses.push(exp(100000,{Leela:100000}));r.trip.rev++;
 assert.equal(centerView(r,guest).rounds.at(-1).stale,true);
 assert.throws(()=>submit(r,other,round.requests.find(q=>q.from===other.name).id,100,'stale'),e=>e.status===409);
 assert.throws(()=>final(r),e=>e.status===409);review(r,owner,r.paymentCenter.transactions.at(-1));
 assert.equal(centerView(r,guest).rounds.at(-1).stale,true);const payments=r.trip.payments.length;
 final(r);assert.equal(r.trip.payments.length,payments);assert.equal(r.paymentCenter.rounds.at(-2).closedBy,'Leela');
 assert.equal(centerView(r,owner).spent,8600000);assert.equal(centerView(r,owner).rounds.at(-1).stale,false);
 r.trip.archived=true;assert.throws(()=>op(r,owner,'close',{id:r.paymentCenter.rounds.at(-1).id,confirm:true}),e=>e.status===403);
 assert.throws(()=>centerView(r,outsider),e=>e.status===404);
});

test('legacy fund review: preserve history, count once or link existing settlement, do not change expense totals',()=>{
 const r=fixture(),p={id:'fund1',from:'Member 1',to:'Leela',amount:800000,date:today(),confirmed:true};
 r.trip.funds=[p,{...p,id:'fund2',from:'Member 2'},{...p,id:'fund3',from:'Member 3',confirmed:false}];
 r.trip.payments=[{...p,id:'legacy1',from:'Member 2'}];
 assert.equal(centerView(r,owner).unreviewedLegacy,3);assert.throws(()=>final(r),e=>e.status===409);
 assert.throws(()=>op(r,owner,'legacyFund',{id:'fund2',confirm:true,decision:'count'}),e=>e.status===409);
 op(r,owner,'legacyFund',{id:'fund2',confirm:true,decision:'link',paymentId:'legacy1'});
 op(r,owner,'legacyFund',{id:'fund1',confirm:true,decision:'count'});
 assert.throws(()=>op(r,owner,'legacyFund',{id:'fund1',confirm:true,decision:'count'}),e=>e.status===409);
 op(r,owner,'legacyFund',{id:'fund3',confirm:true,decision:'exclude'});
 assert.equal(centerView(r,owner).unreviewedLegacy,0);
 assert.equal(r.trip.payments.length,2);assert.equal(r.trip.funds.length,3);
 assert.equal(centerView(r,owner).balances.find(m=>m.member==='Member 1').advancePaid,800000);
 assert.equal(centerView(r,owner).balances.find(m=>m.member==='Member 2').advancePaid,800000);
 assert.equal(totals(r.trip).spent,0);assert.equal(balances(r.trip).Leela,-1600000);
 final(r);assert.equal(r.paymentCenter.rounds.at(-1).requests.length,2);
});

test('API multi-account payment requests: deep-link data access, private proof, idempotent confirmation, durable ledger, no generic edits',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'trip-payments-')),file=path.join(dir,'data.json');
 const authenticateUser=async req=>({owner,guest,other,outsider,viewer}[req.headers['x-test-user']]||outsider);
 let app=await start({demo:true,port:0,file,authenticateUser});
 const r=fixture(),tripId=r.trip.id,base='/trips/'+tripId,endpoint=base+'/payment-center';
 const req=async(who,route,method='GET',body)=>{const res=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'Content-Type':'application/json','x-test-user':who},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()}};
 const post=async(who,action,values,rev)=>req(who,endpoint,'POST',{action,...values,rev,op:id()});
 try{
  await app.store.mutate(tripId,()=>r);
  assert.equal((await req('outsider',endpoint)).status,404);
  let result=await post('owner','advance',{title:'Wayanad advance',due:today(),lines:[{from:guest.name,to:owner.name,amount:800000}]},1);assert.equal(result.status,200);
  const q=result.data.center.rounds[0].requests[0];
  assert.equal((await post('other','submit',{requestId:q.id,amount:800000,date:today(),method:'UPI',reference:'ref'},2)).status,403);
  assert.equal((await post('viewer','submit',{requestId:q.id,amount:800000,date:today(),method:'UPI',reference:'ref'},2)).status,403);
  result=await post('guest','submit',{requestId:q.id,amount:800000,date:today(),method:'UPI',reference:'REF-1',proof},2);assert.equal(result.status,200);assert.equal(result.data.trip.payments.length,0);
  const tx=result.data.center.transactions[0];
  assert.equal((await req('other',endpoint+'?proof='+tx.id)).status,404);
  assert.equal((await req('owner',endpoint+'?proof='+tx.id)).data.proof,proof);
  assert.equal((await req('guest',endpoint+'?proof='+tx.id)).data.proof,proof);
  assert.ok(!JSON.stringify((await req('other',endpoint)).data).includes('REF-1'));assert.ok(!JSON.stringify((await req('owner','/trips')).data).includes(proof));
  assert.equal((await post('guest','review',{id:tx.id,decision:'confirm',confirm:true},3)).status,403);
  result=await post('owner','review',{id:tx.id,decision:'confirm',confirm:true},3);assert.equal(result.status,200);assert.equal(result.data.trip.payments.length,1);
  assert.equal((await post('owner','review',{id:tx.id,decision:'confirm',confirm:true},4)).status,409);
  assert.equal((await req('owner',base,'PUT',{op:id(),trip:{...result.data.trip,payments:[]}})).status,409);
  const edit={...result.data.trip,name:'Updated',expenses:[exp(8500000,{Leela:8500000})]};
  const updated=await req('owner',base,'PUT',{op:id(),trip:edit});assert.equal(updated.status,200);assert.equal(updated.data.expenses.length,1);
  await app.close();app=await start({demo:true,port:0,file,authenticateUser});
  const reopened=await req('guest',endpoint);assert.equal(reopened.status,200);assert.equal(reopened.data.transactions[0].status,'confirmed');assert.equal(reopened.data.balances.find(m=>m.member===guest.name).balance,-50000);
  assert.equal((await req('other',endpoint+'?proof='+tx.id)).status,404);
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});

test('custom splits, exact paise, expense refunds, overdue rounds and membership edits remain financially consistent',()=>{
 const r=fixture();r.trip.budget=8000001;assert.equal(Object.values(budgetTargets(r)).reduce((a,b)=>a+b,0),8000001);
 const round=createRound(r,[{from:guest.name,to:owner.name,amount:10001}]);
 op(r,owner,'manual',{requestId:round.requests[0].id,amount:10001,date:today(),method:'Cash',confirmActual:true,confirmReceipt:true});
 r.trip.expenses=[exp(15001,{[guest.name]:15001},{Leela:5000,'Member 1':5001,'Member 2':5000}),{...exp(5001,{[guest.name]:5001},{Leela:2000,'Member 1':1001,'Member 2':2000}),kind:'refund'}];
 const view=centerView(r,owner);
 assert.equal(view.spent,10000);assert.equal(view.balances.find(m=>m.member===guest.name).balance,16001);
 assert.equal(Object.values(balances(r.trip)).reduce((a,b)=>a+b,0),0);
 final(r);const previous=centerView(r,owner).fingerprint;
 r.trip.members.push('New traveller');r.trip.rev++;assert.equal(centerView(r,owner).rounds.at(-1).stale,true);
 assert.throws(()=>op(r,owner,'final',{title:'Stale',due:today(),confirm:true,fingerprint:previous,lines:[]}),e=>e.status===409);
 assert.throws(()=>protectPaymentLedger(r,{...r.trip,members:r.trip.members.filter(m=>m!==guest.name)}),e=>e.status===409);
});

test('legacy proof is private and survives ordinary trip edits; payer can attach proof before recipient review',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'trip-legacy-proof-')),file=path.join(dir,'data.json'),r=fixture();
 r.trip.payments=[{id:'legacy-proof',from:guest.name,to:owner.name,amount:10001,date:today(),confirmed:false}];
 const app=await start({demo:true,port:0,file,authenticateUser:async req=>({owner,guest,other}[req.headers['x-test-user']]||outsider)});
 const base='/trips/'+r.trip.id,endpoint=base+'/payment-center';
 const req=async(who,route,method='GET',body)=>{const res=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'Content-Type':'application/json','x-test-user':who},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()}};
 try{
  await app.store.mutate(r.trip.id,()=>r);
  assert.equal((await req('other',endpoint,'POST',{op:id(),rev:1,action:'legacyProof',id:'legacy-proof',reference:'oldref',proof,date:today()})).status,403);
  const submitted=await req('guest',endpoint,'POST',{op:id(),rev:1,action:'legacyProof',id:'legacy-proof',reference:'oldref',proof,date:today()});
  assert.equal(submitted.status,200);
  assert.equal(submitted.data.trip.payments[0].proof,undefined);
  assert.equal(submitted.data.trip.payments[0].reference,undefined);
  assert.equal(submitted.data.trip.payments[0].confirmed,false);
  assert.equal((await req('other',endpoint+'?proof=legacy-proof&legacy=payment')).status,404);
  assert.equal((await req('owner',endpoint+'?proof=legacy-proof&legacy=payment')).data.proof,proof);
  const updated=await req('owner',base,'PUT',{op:id(),trip:{...submitted.data.trip,name:'Renamed'}});
  assert.equal(updated.status,200);assert.equal((await app.store.get(r.trip.id)).trip.payments[0].proof,proof);
  const reviewed=await req('owner',endpoint,'POST',{op:id(),rev:updated.data.rev,action:'legacyPayment',id:'legacy-proof',decision:'confirm',confirm:true});
  assert.equal(reviewed.status,200);assert.equal(reviewed.data.trip.payments[0].confirmed,true);assert.equal(reviewed.data.center.balances.find(m=>m.member===guest.name).balance,10001);
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});
