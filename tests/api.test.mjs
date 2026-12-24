import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {start} from '../backend/server.js';import {authenticate} from '../backend/auth.mjs';import {newTrip,id,today} from '../shared/domain.mjs';
test('local API: CRUD, journal, role guarding, validation, CORS, conflicts, persistence',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tripledger-test-')),file=path.join(dir,'data.json');let app=await start({demo:true,port:0,file});
 async function req(route,method='GET',data,headers={}){const r=await fetch('http://127.0.0.1:'+app.port+'/api'+route,{method,headers:{'Content-Type':'application/json',...headers},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json()}}
 try{
 assert.equal((await req('/health')).status,200);assert.equal((await req('/trips','GET',undefined,{Origin:'https://malicious.example'})).status,403);assert.equal((await req('/trips')).data.length,1);
 const t=newTrip({name:'Test trip',members:['A','B'],handler:'A',budget:50000});const op=id();let r=await req('/trips/'+t.id,'PUT',{trip:t,op});assert.equal(r.status,200);assert.equal(r.data.rev,1);assert.equal(r.data.logs.length,1);assert.equal((await req('/trips/'+t.id,'PUT',{trip:t,op})).data.rev,1);assert.equal((await req('/trips/'+t.id,'PUT',{trip:t,op:id()})).status,409);
 const valid={id:id(),description:'Food',date:today(),category:'Food',method:'UPI',kind:'expense',amount:1000,paid:{A:1000},split:{A:500,B:500},approved:true};let current=r.data;
 assert.equal((await req('/trips/'+t.id,'PUT',{trip:{...current,expenses:[{...valid,split:{A:20}}]},op:id()})).status,422);
 r=await req('/trips/'+t.id,'PUT',{trip:{...current,expenses:[valid]},op:id()});assert.equal(r.status,200);assert.equal(r.data.expenses[0].createdBy,'local-demo');assert.equal(r.data.logs.length,2);
 r=await req('/trips/'+t.id,'PUT',{trip:{...r.data,expenses:[{...r.data.expenses[0],deleted:true}]},op:id()});assert.equal(r.data.expenses[0].deleted,true);
 r=await req('/trips/'+t.id,'PUT',{trip:{...r.data,expenses:[{...r.data.expenses[0],deleted:false}]},op:id()});assert.equal(r.data.expenses[0].deleted,false);
 const invitation=await req('/trips/'+t.id+'/invite','POST',{role:'viewer'});assert.equal(invitation.status,201);assert.equal((await req('/join','POST',{token:invitation.data.token})).status,200);assert.equal((await req('/join','POST',{token:invitation.data.token})).status,404);
 await app.close();app=await start({demo:true,port:0,file});assert.equal((await req('/trips/'+t.id)).data.expenses.length,1);
 assert.equal((await req('/trips/not-found')).status,404);
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
});
test('production rejects missing credentials and demo cannot bind remotely',async()=>{await assert.rejects(()=>authenticate({headers:{}},false),e=>e.status===401);await assert.rejects(()=>start({demo:true,host:'0.0.0.0',port:0}))});
