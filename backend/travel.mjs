import {randomUUID} from 'node:crypto';
import {validateGeo} from '../shared/travel.mjs';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
const collections=['places','checkins','notes','journey','odometer','bookings','shopping','private'];
const roles=(r,u)=>own(r?.acl,u.uid);
const manager=(r,u)=>['owner','admin'].includes(roles(r,u));
const access=(r,u)=>{if(!roles(r,u)||r.trip.deleted)fail(404,'Trip not found')};
const str=(v,max=300,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim())fail(422,'Enter valid text');return v.trim()};
const num=(v,min,max)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(422,'Invalid number');return v};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail(422,'Invalid date');return v};
const time=v=>{if(!v)return '';if(typeof v!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))fail(422,'Invalid time');return v};
const bool=v=>v===true;
const geo=v=>{if(v==null)return undefined;try{return validateGeo(v)}catch(e){fail(422,e.message)}};
function fields(c,x){
 const title=()=>str(x.title,200,true),note=()=>str(x.note??'',4000),day=()=>date(x.date);
 switch(c){
 case 'places':return {title:title(),note:note(),address:str(x.address??'',500),geo:geo(x.geo),order:num(x.order??0,0,10000)};
 case 'checkins':return {title:title(),note:note(),geo:geo(x.geo),date:day(),time:time(x.time)};
 case 'notes':return {title:title(),note:note(),date:day(),pinned:bool(x.pinned)};
 case 'journey':return {title:title(),note:note(),date:day(),arrivalDate:date(x.arrivalDate||x.date),departure:time(x.departure),arrival:time(x.arrival)};
 case 'odometer':{const start=num(x.start,0,1e8),end=num(x.end,0,1e8);if(end<start)fail(422,'Ending reading must not be below starting reading');return {title:title(),date:day(),start,end,note:note()}}
 case 'bookings':return {title:title(),type:str(x.type,50,true),date:day(),end:date(x.end||x.date),startTime:time(x.startTime||''),endTime:time(x.endTime||''),reference:str(x.reference??'',200),note:note()};
 case 'shopping':return {title:title(),note:note(),done:bool(x.done)};
 case 'private':{const amount=num(x.amount,1,1e12);if(!Number.isSafeInteger(amount))fail(422,'Invalid amount');return {title:title(),date:day(),amount,note:note()}}
 default:fail(422,'Invalid collection');
 }
}
function storage(r){return r.travel??={shared:{},private:{},version:0,alcoholMembers:[],meetingId:null}}
export function travelView(r,u){
 access(r,u);const t=r.travel||{};return {version:t.version||0,shared:Object.fromEntries(collections.filter(c=>c!=='private').map(c=>[c,(own(t.shared,c)||[]).map(x=>{const {uid,...safe}=x;return {...safe,mine:uid===u.uid}})])),private:(own(t.private,u.uid)||[]).map(x=>{const {uid,...safe}=x;return {...safe,mine:true}}),alcoholMembers:(t.alcoholMembers||[]).filter(x=>r.trip.members.includes(x)),meetingId:t.meetingId||null,departureAt:t.departureAt||null,canEdit:roles(r,u)!=='viewer'&&!r.trip.archived,manager:manager(r,u)};
}
export function attachmentParent(r,u,kind,parentId){
 const c=kind==='booking'?'bookings':kind==='note'?'notes':null;
 if(!c)return;
 access(r,u);const a=own(r.travel?.shared,c)?.find(x=>x.id===parentId);
 if(!a)fail(404,'Save the note or booking before attaching files');
 if(roles(r,u)==='viewer'||!manager(r,u)&&a.uid!==u.uid)fail(403,'Only the author or manager may attach files');
}
export function updateTravel(r,u,input){
 access(r,u);if(r.trip.archived)fail(409,'Restore archived trip first');if(!input||typeof input!=='object')fail(422,'Invalid travel request');
 const t=storage(r);
 if(input.version!==t.version)fail(409,'Travel details changed on another device. Refresh and retry.');
 if(input.action==='alcohol'){
  if(!manager(r,u))fail(403,'Only managers may configure the group');
  const x=input.members;if(!Array.isArray(x)||new Set(x).size!==x.length||x.some(m=>!r.trip.members.includes(m)))fail(422,'Invalid travellers');t.alcoholMembers=x;
 }else if(input.action==='countdown'){
  if(!manager(r,u))fail(403,'Only managers may set departure');
  if(input.date==null)t.departureAt=null;else{const d=date(input.date),tm=time(input.time);if(!tm)fail(422,'Enter planned departure time');t.departureAt=d+'T'+tm+':00+05:30'}
 }else if(input.action==='meeting'){
  if(!manager(r,u))fail(403,'Only managers may set the meeting point');
  if(input.id!==null&&!own(t.shared,'places')?.some(x=>x.id===input.id))fail(422,'Select a saved place');t.meetingId=input.id;
 }else {
  const c=input.collection; if(!collections.includes(c))fail(422,'Invalid collection');
  if(c!=='private'&&roles(r,u)==='viewer')fail(403,'Read-only access');
  const list=c==='private'?(own(t.private,u.uid)||[]):(own(t.shared,c)||[]);
  const old=list.find(x=>x.id===input.id);
  if(input.id&&!old)fail(404,'Record not found');
  if(old&&c!=='private'&&!manager(r,u)&&old.uid!==u.uid&&!(c==='shopping'&&input.action==='toggle'))fail(403,'Only the author or manager may edit this record');
  let next;
  if(input.action==='delete'){
   if(!old)fail(404,'Record not found');
   if(r.media?.files?.some(a=>a.parentId===old.id))fail(409,'Remove attachments first');
   next=list.filter(x=>x.id!==old.id);if(t.meetingId===old.id)t.meetingId=null;
  }else if(input.action==='toggle'&&c==='shopping'&&old){next=list.map(x=>x.id===old.id?{...x,done:!x.done,updatedAt:new Date().toISOString()}:x)}
  else if(input.action==='save'){
   if(!old&&list.length>=500)fail(413,'Collection limit reached');
   const f=fields(c,input.item||{});
   if(c==='places'&&!f.address&&!f.geo)fail(422,'Enter an address or coordinates');
   if(c==='journey'&&(f.arrivalDate<f.date||f.arrivalDate===f.date&&f.arrival&&f.departure&&f.arrival<f.departure))fail(422,'Arrival cannot precede departure');
   if(c==='bookings'&&f.end<f.date)fail(422,'End date cannot precede booking date');
   const now=new Date().toISOString();const item={...f,id:old?.id||randomUUID(),uid:u.uid,author:u.name.slice(0,100),createdAt:old?.createdAt||now,updatedAt:now};
   if(old){item.uid=old.uid;item.author=old.author}
   next=old?list.map(x=>x.id===old.id?item:x):[...list,item];
  }else fail(422,'Invalid action');
  if(c==='private')Object.defineProperty(t.private,u.uid,{value:next,writable:true,enumerable:true,configurable:true});else t.shared[c]=next;
 }
 t.version++;return r;
}
