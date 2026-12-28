import {createHash,randomUUID} from 'node:crypto';
import {allocate,balances,settle,today,validateTrip} from '../shared/domain.mjs';
import {safePhoto} from './invitations.mjs';
export const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
export const own=(obj,key)=>obj&&Object.hasOwn(obj,key)?obj[key]:undefined;
const set=(obj,key,value)=>Object.defineProperty(obj,key,{value,enumerable:true,writable:true,configurable:true});
const dateOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validImage=(v,max)=>typeof v==='string'&&v.length<=max&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
export function isManager(r,uid){return ['owner','admin'].includes(own(r?.acl,uid))}
const manager=(r,u)=>{if(!isManager(r,u.uid))fail(403,'Only an owner or admin can change split and member settings');if(r.trip.deleted||r.trip.archived||r.trip.completed)fail(409,'Reopen or restore the trip first')};
const revise=(r,u,action)=>{r.trip={...r.trip,rev:r.trip.rev+1,logs:[...(r.trip.logs||[]),{id:randomUUID(),action,by:u.name,time:new Date().toISOString()}].slice(-2000)};return r};
const currentDate=()=>today();
export function profileDefaults(user){return {nickname:'',phone:'',whatsapp:'',upi:'',photo:'',googlePhoto:safePhoto(user.photo)||'',sharePhone:false,shareUpi:false,sharePhoto:false,retentionDays:0}}
export function validateProfile(value,user,previous={}){
 if(!value||typeof value!=='object'||Array.isArray(value))fail(422,'Invalid profile');
 const nickname=typeof value.nickname==='string'?value.nickname.normalize('NFKC').trim().replace(/\s+/g,' '):'';
 if(nickname.length>80||/[,\u0000-\u001f\u007f]/u.test(nickname)||['__proto__','prototype','constructor'].includes(nickname.toLowerCase()))fail(422,'Nickname must be at most 80 characters and cannot contain commas');
 const number=v=>{if(typeof v!=='string')fail(422,'Use an international phone number with country code');const clean=v.trim().replace(/[ ()-]/g,'');if(clean&&!/^\+[1-9]\d{6,14}$/.test(clean))fail(422,'Enter phone numbers with country code, e.g. +91 followed by the number');return clean};
 const phone=number(value.phone??''),whatsapp=number(value.whatsapp??'');
 const upi=typeof value.upi==='string'?value.upi.trim():'';
 if(upi&&(!/^[a-zA-Z0-9._-]{2,100}@[a-zA-Z0-9.-]{2,64}$/.test(upi)||upi.length>150))fail(422,'Enter a valid UPI ID such as name@bank');
 const photo=value.photo??'';if(photo&&!validImage(photo,180000))fail(422,'Profile photo must be a compressed JPG, PNG or WebP under 180 KB encoded');
 const retentionDays=Number(value.retentionDays??0);if(![0,7,30,90].includes(retentionDays))fail(422,'Invalid recycle bin retention period');
 return {nickname,phone,whatsapp,upi,photo,googlePhoto:safePhoto(user.photo)||safePhoto(previous?.googlePhoto)||'',sharePhone:value.sharePhone===true,shareUpi:value.shareUpi===true,sharePhoto:value.sharePhoto===true,retentionDays,updatedAt:new Date().toISOString()};
}
export function profileForUser(user,p){return {...user,name:p?.nickname||user.name,photo:p?.sharePhoto?safePhoto(p.googlePhoto)||user.photo:undefined}}
export function sharedContact(p,a,member,self=false){
 return {member,name:p?.nickname||a?.name||member,linked:Boolean(a),...(self?{self:true}:{}),...((p?.sharePhone||self)&&p?{phone:p.phone,whatsapp:p.whatsapp}:{}),...((p?.shareUpi||self)&&p?{upi:p.upi}:{}),...((p?.sharePhoto||self)&&p?{photo:p.photo||safePhoto(p.googlePhoto)||undefined}:{})};
}
export function contactsFor(record,uid,profiles){
 if(!own(record?.acl,uid)||record.trip.deleted)fail(404,'Trip not found');
 const users=Object.entries(record.accounts||{}).filter(([id,a])=>own(record.acl,id)&&record.trip.members.includes(a.member));
 return record.trip.members.map(member=>{const account=users.find(([,a])=>a.member===member);return sharedContact(account?own(profiles,account[0]):undefined,account?.[1],member,account?.[0]===uid)});
}
export function timeline(r){return Object.fromEntries(r.trip.members.map(m=>[m,own(r.memberDates,m)||{from:r.trip.start,left:''}]))}
export function assignDates(record,next){
 const prior=record?timeline(record):{};
 return Object.fromEntries(next.members.map(m=>[m,own(prior,m)||{from:record?currentDate():next.start,left:''}]));
}
export function updateMember(r,u,input){
 manager(r,u);if(input.rev!==r.trip.rev)fail(409,'Trip changed. Refresh and try again');
 const {member,from,left}=input;
 if(!r.trip.members.includes(member)||!dateOk(from)||(left!==''&&(!dateOk(left)||left<from)))fail(422,'Choose a valid member and joining/leaving dates');
 r.memberDates=timeline(r);set(r.memberDates,member,{from,left});
 return revise(r,u,'Updated participation dates for '+member);
}
export function linkOwner(r,u,input){
 if(own(r?.acl,u.uid)!=='owner'||r.trip.deleted)fail(403,'Only the owner can link their own account');
 if(input.rev!==r.trip.rev)fail(409,'Trip changed. Refresh and try again');
 if(!r.trip.members.includes(input.member))fail(422,'Choose an existing traveller');
 if(Object.entries(r.accounts||{}).some(([id,a])=>id!==u.uid&&own(r.acl,id)&&a.member===input.member))fail(409,'This traveller is linked to another account');
 if(own(r.accounts,u.uid)?.member&&own(r.accounts,u.uid).member!==input.member)fail(409,'Your account already has a linked traveller');
 r.accounts??={};set(r.accounts,u.uid,{name:u.name,photo:safePhoto(u.photo),member:input.member,joinedAt:own(r.accounts,u.uid)?.joinedAt||new Date().toISOString()});
 return revise(r,u,'Linked owner to '+input.member);
}
export const activeForDate=(t,dates,date)=>t.members.filter(m=>{const a=own(dates,m)||{from:t.start,left:''};const effective=date<t.start?t.start:date;return a.from<=effective&&(!a.left||effective<a.left)});
const sameMap=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>own(b,k)===v);
const equalSplit=e=>{const keys=Object.keys(e.split);if(!keys.length)return false;const values=Object.values(e.split);return Math.max(...values)-Math.min(...values)<=1};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function resplitPlan(r,u,input){
 manager(r,u);
 if(!input||typeof input!=='object'||input.rev!==r.trip.rev)fail(409,'Trip changed. Refresh before recalculating');
 const {scope,method,from,selected}=input;const allowCustom=input.allowCustom===true,includeSubset=input.includeSubset===true;
 if(!['all','date','selected'].includes(scope)||!['equal','weighted'].includes(method))fail(422,'Choose a valid scope and split method');
 if(scope==='date'&&!dateOk(from))fail(422,'Choose a valid starting date');
 if(scope==='selected'&&(!Array.isArray(selected)||!selected.length||selected.length>10000||selected.some(id=>typeof id!=='string')))fail(422,'Select at least one expense');
 if(!Array.isArray(input.members)||!input.members.length||new Set(input.members).size!==input.members.length||input.members.some(m=>!r.trip.members.includes(m)))fail(422,'Select unique existing travellers');
 const members=r.trip.members.filter(m=>input.members.includes(m));
 const weights=Object.fromEntries(members.map(m=>[m,method==='equal'?1:Number(own(input.weights,m))]));
 if(Object.values(weights).some(w=>!Number.isFinite(w)||w<=0||w>1000000))fail(422,'Enter positive split weights up to 1,000,000');
 const changes=[],skipped={locked:0,draftOrDeleted:0,custom:0,subset:0,unchanged:0,notSelected:0};const dates=timeline(r);
 for(const e of r.trip.expenses){
  if((scope==='date'&&e.date<from)||(scope==='selected'&&!selected.includes(e.id))){skipped.notSelected++;continue}
  if(e.locked){skipped.locked++;continue}
  if(e.draft||e.deleted){skipped.draftOrDeleted++;continue}
  if(!allowCustom&&(e.splitMode&&e.splitMode!=='equal'||!equalSplit(e))){skipped.custom++;continue}
  const expected=activeForDate(r.trip,dates,e.date).filter(m=>!Object.values(r.accounts||{}).some(a=>a.member===m&&a.joinedAt&&e.createdAt&&a.joinedAt>e.createdAt&&dates[m].from===e.date&&!Object.hasOwn(e.split,m)));
  if(!includeSubset&&(e.splitScope==='manual'||!e.splitScope&&expected.some(m=>!Object.hasOwn(e.split,m)))){skipped.subset++;continue}
  const after=allocate(e.amount,weights);
  if(sameMap(e.split,after)){skipped.unchanged++;continue}
  changes.push({id:e.id,date:e.date,description:e.description,before:e.split,after,oldMode:e.splitMode,oldScope:e.splitScope});
 }
 const byId=new Map(changes.map(c=>[c.id,c]));
 const next={...r.trip,expenses:r.trip.expenses.map(e=>{const c=byId.get(e.id);return c?{...e,split:c.after,splitMode:method==='equal'?'equal':'ratio',splitScope:members.length===activeForDate(r.trip,dates,today()).length&&members.every(m=>activeForDate(r.trip,dates,today()).includes(m))?'auto':'manual'}:e})};
 validateTrip(next);
 const fingerprint=hash({rev:r.trip.rev,members,weights,scope,from:scope==='date'?from:undefined,selected:scope==='selected'?[...new Set(selected)].sort():undefined,allowCustom:allowCustom===true,includeSubset:includeSubset===true,changes});
 return {next,changes,preview:{fingerprint,count:changes.length,skipped,before:balances(r.trip),after:balances(next),confirmedPayments:r.trip.payments.filter(p=>p.confirmed&&!p.deleted).length,rows:changes.slice(0,200).map(c=>({id:c.id,date:c.date,description:c.description,before:c.before,after:c.after}))}};
}
export function applyResplit(r,u,input){
 const plan=resplitPlan(r,u,input);
 if(input.confirm!==true||input.fingerprint!==plan.preview.fingerprint||!plan.changes.length)fail(409,'Review a fresh preview and confirm a non-empty resplit');
 r.trip=plan.next;r.lastResplit={at:new Date().toISOString(),rev:r.trip.rev+1,changes:plan.changes.map(c=>({id:c.id,before:c.before,after:c.after,oldMode:c.oldMode,oldScope:c.oldScope}))};
 return revise(r,u,'Recalculated splits for '+plan.changes.length+' expense(s); payments unchanged');
}
export function undoResplit(r,u,input){
 manager(r,u);if(input.confirm!==true||input.rev!==r.trip.rev||r.lastResplit?.rev!==r.trip.rev)fail(409,'Undo is only available before any subsequent trip change');
 const changes=new Map(r.lastResplit.changes.map(c=>[c.id,c]));
 r.trip.expenses=r.trip.expenses.map(e=>{const c=changes.get(e.id);if(!c)return e;if(!sameMap(e.split,c.after)||e.locked)fail(409,'Expense changed; cannot undo safely');const next={...e,split:c.before};if(c.oldMode===undefined)delete next.splitMode;else next.splitMode=c.oldMode;if(c.oldScope===undefined)delete next.splitScope;else next.splitScope=c.oldScope;return next});
 validateTrip(r.trip);delete r.lastResplit;return revise(r,u,'Undid last resplit; payments unchanged');
}
export function purgeTrip(r,u,confirm){
 if(own(r?.acl,u.uid)!=='owner'||!r.trip.deleted)fail(403,'Only the owner can permanently delete a trip in the recycle bin');
 if(confirm!=='DELETE')fail(422,'Type DELETE to confirm permanent deletion');return null;
}
export function cleanupDecision(r,u,days,now=Date.now()){
 if(own(r?.acl,u.uid)!=='owner'||!r.trip.deleted||![7,30,90].includes(days))return r;
 if(!Number.isFinite(r.deletedAt)){r.deletedAt=now;return r}
 return r.deletedAt<=now-days*86400000?null:r;
}
export function recordPaymentProof(r,u,input){
 const role=own(r?.acl,u.uid);if(!role||role==='viewer'||r.trip.deleted||r.trip.archived||r.trip.completed)fail(403,'No permission to update this payment');
 if(input.rev!==r.trip.rev)fail(409,'Trip changed. Refresh and try again');
 let p=r.trip.payments.find(p=>p.id===input.id&&!p.deleted);
 if(input.action==='record'){const linked=own(r.accounts,u.uid)?.member;const {from,to,amount}=input;const proposed=settle(balances(r.trip)).find(x=>x.from===from&&x.to===to);if(!isManager(r,u.uid)&&linked!==from)fail(403,'Only the payer can record their own payment');if(!proposed||!Number.isSafeInteger(amount)||amount<=0||amount>proposed.amount)fail(422,'Enter an amount within the suggested outstanding transfer');if(r.trip.payments.some(x=>!x.deleted&&!x.confirmed&&x.from===from&&x.to===to))fail(409,'A pending transfer already exists; add proof to it instead');p={id:randomUUID(),from,to,amount,date:today(),confirmed:false,note:'Submitted by payer'};r.trip.payments=[...r.trip.payments,p]}
 if(!p||p.confirmed)fail(409,'Only pending payments can receive proof');
 const linked=own(r.accounts,u.uid)?.member;
 if(!isManager(r,u.uid)&&linked!==p.from)fail(403,'Only the payer, owner or admin can submit proof');
 const reference=typeof input.reference==='string'?input.reference.trim():'',proof=input.proof??'';
 if(reference.length>100||proof&&!validImage(proof,500000)||!reference&&!proof)fail(422,'Enter a payment reference or attach a compressed screenshot');
 r.trip.payments=r.trip.payments.map(x=>x.id===p.id?{...x,reference,proof,proofAt:new Date().toISOString()}:x);
 validateTrip(r.trip);return revise(r,u,'Submitted payment proof for '+p.from+' → '+p.to+'; awaiting confirmation');
}

// A removed traveller is excluded from participation, but real payer/transfer identities
// are retained whenever required by the ledger. No payment is fabricated or erased.
export function removeMember(r,u,input){
 if(own(r?.acl,u.uid)!=='owner')fail(403,'Only the owner can remove a traveller');
 manager(r,u);if(input.rev!==r.trip.rev)fail(409,'Trip changed. Refresh and try again');
 const t=r.trip,m=input.member,dates=timeline(r);
 const roster=t.members.filter(x=>x!==m&&dates[x].from<=t.end&&!(dates[x]?.left&&dates[x].left<=t.start));
 if(!t.members.includes(m)||!roster.length||m===t.handler||own(r.accounts,u.uid)?.member===m)fail(422,'Keep at least one traveller; change the handler first and never remove the owner');
 if(dates[m].left&&dates[m].left<=t.start)fail(409,'Traveller already removed from participation');
 const locked=t.expenses.some(e=>e.locked&&Object.hasOwn(e.split,m));
 if(locked)fail(409,'Unlock expenses containing this traveller before removal');
 const historic=t.expenses.some(e=>Object.hasOwn(e.paid,m)&&(e.paid[m]!==0||e.locked))||[...t.payments,...t.funds,...(r.paymentCenter?.transactions||[]),...(r.paymentCenter?.rounds||[]).flatMap(x=>x.requests)].some(p=>p.from===m||p.to===m||p.actualPayer===m);
 const all=input.all===true;let count=0;
 const expenses=t.expenses.map(e=>{
  if(e.locked)return e;
  const ordinary=(!e.splitMode||e.splitMode==='equal')&&equalSplit(e)&&(e.splitScope==='auto'||!e.splitScope&&activeForDate(t,dates,e.date).every(x=>Object.hasOwn(e.split,x)));
  if(!Object.hasOwn(e.split,m)&&!(all&&!e.deleted&&!e.draft&&ordinary))return e;
  const existing=Object.keys(e.split).filter(x=>x!==m&&roster.includes(x));
  const selected=all&&ordinary?roster:(existing.length?existing:roster);
  const weights=Object.fromEntries(selected.map(x=>[x,!ordinary&&existing.length?e.split[x]||0:1]));
  if(!Object.values(weights).some(x=>x>0))for(const x of selected)weights[x]=1;
  const split=allocate(e.amount,weights);const paid={...e.paid};if(!historic&&paid[m]===0)delete paid[m];
  count++;return {...e,split,paid,splitMode:ordinary||!existing.length?'equal':'ratio'};
 }).map(e=>{if(!historic&&Object.hasOwn(e.paid,m)){const paid={...e.paid};delete paid[m];return {...e,paid}}return e});
 const next={...t,members:historic?t.members: t.members.filter(x=>x!==m),expenses};
 validateTrip(next);
 const preview={rev:t.rev,member:m,count,retained:historic,remaining:roster.length,before:balances(t),after:balances(next)};
 if(input.action==='previewRemove')return preview;
 if(input.confirm!==true)fail(422,'Review the removal and confirm');
 r.trip=next;r.memberDates=dates;if(historic)set(r.memberDates,m,{from:t.start,left:t.start});else delete r.memberDates[m];
 for(const [uid,a] of Object.entries(r.accounts||{}))if(a.member===m){delete r.acl[uid];delete r.accounts[uid]}
 for(const [key,i] of Object.entries(r.invites||{}))if(i.member===m)delete r.invites[key];
 if(r.coordination){r.coordination.records=r.coordination.records.filter(x=>x.kind!=='couples'||!x.members.includes(m)).map(x=>({...x,...(x.members?{members:x.members.filter(v=>v!==m)}:{}),...(x.assignee===m?{assignee:''}:{})}));delete r.coordination.attendance?.[m];r.coordination.version++}
 if(r.travel?.alcoholMembers)r.travel.alcoholMembers=r.travel.alcoholMembers.filter(x=>x!==m);
 for(const round of r.paymentCenter?.rounds||[])if(!round.closedAt&&round.requests.some(q=>(q.from===m||q.to===m)&&q.amount>(r.paymentCenter.transactions||[]).filter(p=>p.requestId===q.id&&p.status==='confirmed').reduce((n,p)=>n+p.amount,0))){round.closedAt=new Date().toISOString();round.closedBy=u.name}
 r.groupHistory=(r.groupHistory||[]).filter(x=>x.member!==m);delete r.lastResplit;
 return revise(r,u,'Removed '+m+' from participation; recalculated '+count+' expense(s)'+(historic?'; retained historical payment identity':''));
}
