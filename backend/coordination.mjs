import {randomUUID} from 'node:crypto';
import {totals,balances,today,activeExpenses} from '../shared/domain.mjs';
import {own,isManager,fail} from './workspace-features.mjs';
const role=(r,u)=>own(r?.acl,u.uid);
const access=(r,u)=>{if(!role(r,u)||r.trip.deleted)fail(404,'Trip not found')};
const kinds=['tasks','polls','rooms','vehicles','announcements','groups','couples','vendors','plan','emergency'];
const state=r=>r.coordination||{version:0,records:[],attendance:{},packing:{}};
const txt=(v,n=200,required=false)=>{if(typeof v!=='string'||v.length>n||required&&!v.trim())fail(422,'Enter valid text');return v.trim()};
const amount=v=>{if(!Number.isSafeInteger(v)||v<0||v>1e12)fail(422,'Invalid amount');return v};
const date=v=>{if(v==null||v==='')return '';if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail(422,'Invalid date');return v};
const member=(r,v)=>{if(!r.trip.members.includes(v))fail(422,'Choose a trip member');return v};
const members=(r,v)=>{if(!Array.isArray(v)||v.length>100||new Set(v).size!==v.length)fail(422,'Select unique members');return v.map(x=>member(r,x))};
const textMember=(r,v)=>v?member(r,v):'';
const now=()=>new Date().toISOString();
const self=(r,u)=>own(r.accounts,u.uid)?.member||null;
const publicRecord=(x,u)=>{const {uid,votes,...rest}=x;return {...rest,mine:uid===u.uid,...(x.kind==='polls'?{myVote:own(votes,u.uid),counts:x.options.map((_,i)=>Object.values(votes||{}).filter(v=>v===i).length)}:{})}};
export function coordinationView(r,u){
 access(r,u);const s=state(r);const confirmed=r.paymentCenter?.transactions?.filter(x=>x.status==='confirmed'&&x.method==='Cash')||[];
 const cash=r.trip.members.map(m=>({member:m,received:confirmed.filter(x=>x.to===m).reduce((n,x)=>n+x.amount,0),sent:confirmed.filter(x=>x.from===m).reduce((n,x)=>n+x.amount,0),spent:activeExpenses(r.trip).filter(x=>x.method==='Cash').reduce((n,x)=>n+(x.kind==='refund'?-1:1)*(x.paid[m]||0),0)}));
 return {version:s.version,records:s.records.filter(x=>x.kind!=='emergency'||x.uid===u.uid||x.shared).map(x=>publicRecord(x,u)),attendance:r.trip.members.map(member=>({member,status:own(s.attendance,member)||'Not confirmed'})),packing:own(s.packing,u.uid)||[],self:self(r,u),manager:isManager(r,u.uid),writable:role(r,u)!=='viewer'&&!r.trip.archived,cash,closing:closingChecks(r)};
}
export function closingChecks(r){
 const t=r.trip,s=r.paymentCenter||{},coord=state(r);
 return [{label:'All saved bills added to expenses',ok:!(r.media?.files||[]).some(x=>x.kind==='bill'&&x.state==='ready'&&!x.expenseId)},
 {label:'No draft or unapproved expenses',ok:!t.expenses.some(x=>!x.deleted&&(x.draft||t.approvalRequired&&!x.approved))},
 {label:'No unverified member payments',ok:!(s.transactions||[]).some(x=>x.status==='submitted')&&!t.payments.some(x=>!x.deleted&&!x.confirmed)},
 {label:'Old contributions reviewed',ok:!t.funds.some(x=>!x.deleted&&!own(s.fundLinks,x.id))},
 {label:'All member balances cleared',ok:Object.values(balances(t)).every(v=>v===0)},
 {label:'Vendor amounts settled',ok:!coord.records.some(x=>x.kind==='vendors'&&x.total>x.paid)},
 {label:'No unpaid open payment requests',ok:!(s.rounds||[]).some(x=>!x.closedAt&&x.requests.some(q=>q.amount>(s.transactions||[]).filter(p=>p.requestId===q.id&&p.status==='confirmed').reduce((n,p)=>n+p.amount,0)))}];
}
function fields(r,k,v){
 const base={title:txt(v.title,200,true),note:txt(v.note||'',2000)};
 if(k==='tasks')return {...base,assignee:textMember(r,v.assignee),date:date(v.date),category:['Packing','Shopping','Booking','Driving','Cooking','Other'].includes(v.category)?v.category:'Other',done:v.done===true};
 if(k==='polls'){if(!Array.isArray(v.options)||v.options.length<2||v.options.length>8)fail(422,'Enter 2–8 choices');const options=v.options.map(x=>txt(x,100,true));if(new Set(options).size!==options.length)fail(422,'Use different choices');return {...base,options}}
 if(k==='rooms'||k==='vehicles'){const list=members(r,v.members);const capacity=Number(v.capacity);if(!Number.isInteger(capacity)||capacity<1||capacity>100||list.length>capacity)fail(422,'Capacity must fit the selected people');return {...base,members:list,capacity}}
 if(k==='couples'){const list=members(r,v.members);if(list.length!==2)fail(422,'Choose two different partners');return {...base,members:list}}
 if(k==='groups'){const list=members(r,v.members);if(!list.length)fail(422,'Choose group members');return {...base,members:list}}
 if(k==='vendors'){const total=amount(v.total),paid=amount(v.paid);if(paid>total)fail(422,'Paid amount cannot exceed booking total');return {...base,total,paid,date:date(v.date),reference:txt(v.reference||'',200)}}
 if(k==='plan')return {...base,total:amount(v.total),category:txt(v.category||'',100,true)};
 if(k==='emergency')return {...base,contact:txt(v.contact||'',150,true),shared:v.shared===true};
 return base;
}
export function updateCoordination(r,u,input){
 access(r,u);if(r.trip.archived)fail(409,'Restore archived trip first');if(!input||typeof input!=='object')fail(422,'Invalid request');
 const s=state(r);if(input.version!==s.version)fail(409,'Trip details changed. Refresh and try again');r.coordination=s;
 const manage=isManager(r,u.uid),me=self(r,u),writable=role(r,u)!=='viewer';const {action}=input;
 if(action==='attendance'){
  const m=input.member||me;if(!m||!r.trip.members.includes(m)||!manage&&me!==m||!writable)fail(403,'Choose your own attendance');
  if(!['Coming','Not coming','Not confirmed'].includes(input.status))fail(422,'Choose attendance');Object.defineProperty(s.attendance,m,{value:input.status,enumerable:true,writable:true,configurable:true});
 }else if(action==='packing'){
  const list=own(s.packing,u.uid)||[];const old=list.find(x=>x.id===input.id);
  if(input.id&&!old)fail(404,'Item not found');let next;
  if(input.remove&&old)next=list.filter(x=>x.id!==old.id);else if(old)next=list.map(x=>x.id===old.id?{...x,done:!x.done}:x);else{if(list.length>=200)fail(422,'Packing list full');next=[...list,{id:randomUUID(),title:txt(input.title,200,true),done:false}]}
  Object.defineProperty(s.packing,u.uid,{value:next,enumerable:true,writable:true,configurable:true});
 }else{
  if(!writable)fail(403,'Read-only access');
  const old=s.records.find(x=>x.id===input.id);if(input.id&&!old)fail(404,'Record not found');
  if(action==='vote'){
   if(old?.kind!=='polls'||!Number.isInteger(input.option)||input.option<0||input.option>=old.options.length)fail(422,'Choose a poll option');
   old.votes||={};Object.defineProperty(old.votes,u.uid,{value:input.option,enumerable:true,writable:true,configurable:true});
  }else if(action==='toggle'){
   if(old?.kind!=='tasks'||!manage&&old.uid!==u.uid&&old.assignee!==me)fail(403,'Only assigned member, author or manager can mark done');old.done=!old.done;old.updatedAt=now();
  }else{
   const k=old?.kind||input.kind;if(!kinds.includes(k))fail(422,'Invalid record type');
   if(['announcements','rooms','vehicles','groups','couples','vendors','plan'].includes(k)&&!manage)fail(403,'Only trip managers can manage these records');
   if(old&&old.uid!==u.uid&&(k==='emergency'||!manage))fail(403,'Only the author can change this record');
   if(action==='delete'&&old)s.records=s.records.filter(x=>x.id!==old.id);
   else if(action==='save'){
    if(!old&&s.records.length>=1000)fail(422,'Trip record limit reached');
    const f=fields(r,k,input.item||{});if(k==='polls'&&old&&Object.keys(old.votes||{}).length&&JSON.stringify(f.options)!==JSON.stringify(old.options))fail(409,'Choices cannot change after someone voted');
    if(k==='rooms'||k==='vehicles'||k==='couples')if(s.records.some(x=>x.kind===k&&x.id!==old?.id&&x.members.some(m=>f.members.includes(m))))fail(422,'A member is already assigned to another '+(k==='rooms'?'room':k==='vehicles'?'vehicle':'couple'));
    const x={...f,kind:k,id:old?.id||randomUUID(),uid:old?.uid||u.uid,author:old?.author||u.name,createdAt:old?.createdAt||now(),updatedAt:now(),...(k==='polls'?{votes:old?.votes||{}}:{})};
    s.records=old?s.records.map(y=>y.id===old.id?x:y):[...s.records,x];
   }else fail(422,'Invalid action');
  }
 }
 s.version++;return r;
}
export function publicCoordination(r,u){
 const s=state(r);
 return {vehicles:s.records.filter(x=>x.kind==='vehicles').map(({id,title,members})=>({id,title,members})),couples:s.records.filter(x=>x.kind==='couples').map(({id,title,members})=>({id,title,members})),groups:s.records.filter(x=>x.kind==='groups').map(x=>({id:x.id,title:x.title,members:x.members.filter(m=>r.trip.members.includes(m))})),announcements:s.records.filter(x=>x.kind==='announcements').slice(-5).map(x=>({id:x.id,title:x.title,note:x.note,updatedAt:x.updatedAt})),dueVendors:s.records.filter(x=>x.kind==='vendors'&&x.total>x.paid&&x.date&&x.date<=today()).length};
}
