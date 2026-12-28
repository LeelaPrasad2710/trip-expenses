import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {newTrip,today,totals,id,validateTrip,budgetPerTraveller} from '../shared/domain.mjs';
import {cashSummary,budgetFunding,countdown,paymentUrl} from '../shared/trip-extras.mjs';
import {updateCashLedger} from '../backend/cash-ledger.mjs';
import {start} from '../backend/server.js';
import {upiIntent,upiPaymentPage,parseUpiPayment,upiShareDetails} from '../shared/upi-payment.mjs';

test('payment links use public HTTPS in cloud and local origin in demo; countdown is visible on ongoing trips',()=>{
 assert.equal(paymentUrl('trip-1','round-1','http://localhost:5173',true),'https://trip-expenses-three.vercel.app/?payment=trip-1&round=round-1');
 assert.equal(paymentUrl('trip-1',undefined,'http://localhost:5173',false),'http://localhost:5173/?payment=trip-1');
 assert.equal(paymentUrl('a','b','https://preview.example',true,'https://mytrip.example'),'https://mytrip.example/?payment=a&round=b');
 assert.equal(paymentUrl('a','b','https://preview.example',true,'http://localhost:5173'),'https://trip-expenses-three.vercel.app/?payment=a&round=b');
 const t=newTrip({start:'2026-12-31',end:'2027-01-03',plannedDeparture:'06:00'});
 assert.deepEqual(countdown(t,Date.parse('2026-12-30T06:00:00+05:30')),{label:'Departure in',text:'1D 0H 0M',state:'upcoming'});
 assert.equal(countdown({...t,plannedDeparture:undefined},Date.parse('2026-12-30T00:00:00+05:30')).label,'Trip starts in');
 assert.equal(countdown(t,Date.parse('2027-01-01T06:00:00+05:30')).label,'Trip ends in');
 assert.equal(countdown(t,Date.parse('2027-01-04T00:00:00+05:30')).label,'Trip completed');
});

const owner={uid:'owner',name:'Owner'},viewer={uid:'viewer',name:'Viewer'};
function fixture(){
 const t=newTrip({name:'Cash trip',budget:1000000,members:['Owner','Viewer'],handler:'Owner'});
 return {trip:t,acl:{owner:'owner',viewer:'viewer'},invites:{},ops:[]};
}
const exp=(amount,method='Cash',extra={})=>({id:id(),description:'Food',date:today(),category:'Food',method,amount,kind:'expense',paid:{Owner:amount},split:{Owner:amount},...extra});
test('cash ledger uses exact paise, excludes drafts, deleted and pending, includes cash refunds; budget is not double-counted',()=>{
 const r=fixture(),input={kind:'in',date:today(),amount:500000,note:'Opening cash',op:id(),rev:0};
 updateCashLedger(r,owner,input);updateCashLedger(r,owner,input);
 assert.equal(r.cashLedger.length,1);assert.equal(r.trip.rev,1);
 assert.throws(()=>updateCashLedger(r,owner,{...input,amount:999}),e=>e.status===409);
 assert.throws(()=>updateCashLedger(r,viewer,{...input,op:id(),rev:1}),e=>e.status===403);
 r.trip.approvalRequired=true;r.trip.expenses=[exp(120055,'Cash',{approved:true}),exp(10000,'UPI',{approved:true}),exp(5005,'Cash',{kind:'refund',approved:true}),exp(999,'Cash',{draft:true}),exp(999,'Cash',{deleted:true}),exp(999,'Cash',{approved:false})];
 updateCashLedger(r,owner,{kind:'out',amount:20000,date:today(),note:'Returned unused cash',op:id(),rev:1});
 const t={...r.trip,cashLedger:r.cashLedger};assert.deepEqual(cashSummary(t),{added:500000,removed:20000,spent:120055,refunded:5005,balance:364950,count:2});assert.equal(totals(t).spent,125050);assert.equal(totals(t).remaining,874950);
 assert.throws(()=>updateCashLedger(r,owner,{kind:'out',amount:500000,date:today(),note:'Too much',op:id(),rev:2}),e=>e.status===422);
});

test('71500 total = 21500 cash + 50000 online: exact allocation, independent actual cash, refunds and unchanged per-person budget',()=>{
 const t=newTrip({name:'Budget test',budget:7150000,cashBudget:2150000,members:['Owner','Viewer'],handler:'Owner',expenses:[exp(20125),exp(200000,'UPI'),exp(125,'Cash',{kind:'refund'}),exp(50000,'Card'),exp(999,'Cash',{draft:true}),exp(999,'UPI',{deleted:true})]});
 validateTrip(t);
 assert.deepEqual(budgetFunding(t),{configured:true,totalBudget:7150000,totalSpent:270000,totalRemaining:6880000,cashBudget:2150000,onlineBudget:5000000,cashSpent:20000,onlineSpent:250000,cashRemaining:2130000,onlineRemaining:4750000});
 assert.equal(budgetPerTraveller(t).amount,3575000);
 assert.equal(cashSummary(t).balance,-20000);
 assert.equal(budgetFunding({...t,cashLedger:[{kind:'in',amount:2150000}]}).totalRemaining,6880000);
 assert.equal(budgetFunding({...t,cashBudget:0}).onlineBudget,t.budget);
 assert.equal(budgetFunding({...t,cashBudget:undefined}).cashBudget,null);
 for(const bad of [-1,7150001,12.5,NaN,null,'2150000'])assert.throws(()=>validateTrip({...t,cashBudget:bad}),/Cash budget/);
});
test('no-login HTTPS UPI links carry precisely the recipient and INR amount; reject malformed and tampered fields',()=>{
 const url=new URL(upiPaymentPage('https://trip-expenses-three.vercel.app','leela@upi','Leela & Family',188750));
 assert.equal(url.pathname,'/pay.html');assert.equal(url.search,'');assert.equal(url.protocol,'https:');
 const p=parseUpiPayment(url.hash);assert.equal(p.upi,'leela@upi');assert.equal(p.name,'Leela & Family');assert.equal(p.amount,188750);
 const intent=new URL(p.intent);assert.equal(intent.protocol,'upi:');assert.equal(intent.hostname,'pay');assert.equal(intent.searchParams.get('pa'),'leela@upi');assert.equal(intent.searchParams.get('am'),'1887.50');assert.equal(intent.searchParams.get('cu'),'INR');
 assert.equal(upiIntent('leela@upi','Leela',1).includes('am=0.01'),true);
 for(const bad of ['','pa=javascript%3Aalert&pn=Person&am=1.00','pa=ab%40upi&pn=A&am=-1.00','pa=ab%40upi&pn=A&am=1.001','pa=ab%40upi&pn=A&am=1e2','pa=ab%40upi&pn=A&am=1.00&pa=other%40upi','pa=ab%40upi&pn=A&am=1.00&url=evil','pa=ab%40upi&pn=A&am=0.00'])assert.equal(parseUpiPayment(bad),null);
});
test('API: cash movements survive ordinary trip edit and are not user-editable through trip PUT; role and stale checks',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tl-cash-')),app=await start({demo:true,file:path.join(dir,'data.json'),port:0,authenticateUser:async req=>req.headers['x-test-user']==='owner'?owner:viewer});
 const r=fixture(),base='/trips/'+r.trip.id;
 const req=async(user,route,method='GET',body)=>{const res=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'content-type':'application/json','x-test-user':user},body:body===undefined?undefined:JSON.stringify(body)});return [res.status,await res.json()]};
 try{
  await app.store.mutate(r.trip.id,()=>r);
  const input={kind:'in',date:today(),amount:100000,note:'Opening cash',op:id(),rev:0};
  assert.equal((await req('viewer',base+'/cash-ledger','POST',input))[0],403);
  const [status,t]=await req('owner',base+'/cash-ledger','POST',input);assert.equal(status,200);assert.equal(cashSummary(t).balance,100000);
  assert.equal((await req('owner',base+'/cash-ledger','POST',{...input,op:id()}))[0],409);
  const [saved,next]=await req('owner',base,'PUT',{trip:{...t,cashLedger:[],cashBudget:300000,expenses:[exp(2555)]},op:id()});assert.equal(saved,200);assert.equal(cashSummary(next).balance,97445);assert.equal(totals(next).remaining,997445);assert.equal(budgetFunding(next).onlineBudget,700000);assert.equal((await req('owner',base,'PUT',{trip:{...next,cashBudget:next.budget+1},op:id()}))[0],422);assert.equal((await req('owner',base))[1].cashBudget,300000);
  assert.equal((await req('owner',base,'PUT',{trip:{...next,currency:'USD'},op:id()}))[0],422);
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});

test('private documents: 3-file limit, authenticated isolation, exact bytes, encrypted persistence, file type validation, no profile sync exposure, delete',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tl-docs-')),file=path.join(dir,'data.json');
 const auth=async req=>req.headers['x-test-user']==='owner'?owner:viewer;
 let app=await start({demo:true,file,port:0,authenticateUser:auth});
 const req=async(user,route,method='GET',body)=>{const res=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'content-type':'application/json','x-test-user':user},body:body===undefined?undefined:JSON.stringify(body)});return [res.status,await res.json(),res.headers.get('cache-control')]};
 const base='/profile/documents',pdf=Buffer.from('%PDF-1.4\nTEST-DUMMY-DOCUMENT\n%%EOF').toString('base64'),doc={name:'dummy.pdf',type:'application/pdf',data:pdf};
 try{
  const [status,one,cache]=await req('owner',base,'POST',doc);assert.equal(status,201);assert.equal(cache,'no-store');const docId=one.documents[0].id;assert.ok(!Object.hasOwn(one.documents[0],'data'));
  assert.equal((await req('viewer',base+'/'+docId))[0],404);assert.deepEqual((await req('viewer',base))[1].documents,[]);
  assert.equal((await req('owner',base,'POST',{...doc,name:'fake.jpg',type:'image/jpeg'}))[0],422);
  assert.equal((await req('owner',base,'POST',{...doc,name:'bad.exe'}))[0],422);
  assert.equal((await req('owner',base,'POST',{...doc,data:Buffer.alloc(2*1024*1024+1).toString('base64')}))[0],422);
  const parallel=await Promise.all([1,2,3].map(i=>req('owner',base,'POST',{...doc,name:'dummy'+i+'.pdf'})));assert.deepEqual(parallel.map(x=>x[0]).sort(),[201,201,409]);
  const packed=await fs.readFile(file+'.documents.json','utf8');assert.ok(!packed.includes(pdf)&&!packed.includes('dummy.pdf'));
  assert.ok(!Object.hasOwn((await req('owner','/profile'))[1],'documents'));
  await app.close();app=await start({demo:true,file,port:0,authenticateUser:auth});
  const got=await req('owner',base+'/'+docId);assert.equal(got[0],200);assert.equal(got[1].data,pdf);assert.equal(got[2],'no-store');
  assert.equal((await req('viewer',base+'/'+docId,'POST',{action:'delete',confirm:true}))[0],404);
  assert.equal((await req('owner',base+'/'+docId,'POST',{action:'delete',confirm:true}))[0],200);
  assert.equal((await req('owner',base+'/'+docId))[0],404);assert.equal((await req('owner',base))[1].documents.length,2);
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});

test('individual direct UPI share messages contain exact amounts and note without tracking or localhost URLs',()=>{
 const first=upiShareDetails('personone@upi','Leela',100000,'Karnataka Coastal'),second=upiShareDetails('persontwo@upi','Nandini',188750,'New Year trip');
 for(const [result,upi,amount,note] of [[first,'personone@upi','1000.00','Karnataka Coastal'],[second,'persontwo@upi','1887.50','New Year trip']]){
  assert.ok(result.text.includes(result.link));assert.ok(!/https?:|localhost|127\.0\.0\.1/i.test(result.text));
  const url=new URL(result.link);assert.equal(url.protocol,'upi:');assert.equal(url.hostname,'pay');assert.equal(url.searchParams.get('pa'),upi);assert.equal(url.searchParams.get('am'),amount);assert.equal(url.searchParams.get('tn'),note);
 }
 assert.equal(upiShareDetails(undefined,'Test',1000,'Trip'),null);
 assert.equal(upiShareDetails('bad','Test',1000,'Trip'),null);
 assert.equal(upiShareDetails('test@upi','Test',1000,'Trip','USD'),null);
 assert.equal(upiShareDetails('test@upi','Test',0,'Trip'),null);
});
