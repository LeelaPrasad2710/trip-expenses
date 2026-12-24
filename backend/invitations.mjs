// Invitation/account metadata lives alongside the trip, not in expense records.
// Legacy names remain immutable keys for all historical splits and payments.
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {today} from '../shared/domain.mjs';
export const roles=['admin','contributor','viewer'];
const modes=['new','existing','access','group'];
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
export const hashToken=token=>createHash('sha256').update(token).digest('hex');
const own=(obj,key)=>obj&&Object.hasOwn(obj,key)?obj[key]:undefined;
const set=(obj,key,value)=>Object.defineProperty(obj,key,{value,enumerable:true,writable:true,configurable:true});
const normalize=name=>name.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const validName=name=>typeof name==='string'&&name.length<=100&&name.trim()&&!/[,\u0000-\u001f\u007f]/u.test(name)&&!['__proto__','constructor','prototype'].includes(normalize(name));
const safeName=value=>{const name=typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' ').replace(/,/g,' ').slice(0,100):'';return validName(name)?name:'Traveller'};
export function safePhoto(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&(u.hostname==='googleusercontent.com'||u.hostname.endsWith('.googleusercontent.com'))&&u.href.length<=1500?u.href:undefined}catch{return undefined}
}
const profile=(u,member,previous)=>({name:safeName(u.name),...(safePhoto(u.photo)?{photo:safePhoto(u.photo)}:{}),...(member?{member}:{}),joinedAt:previous?.joinedAt||new Date().toISOString()});
const linked=(r,member,except)=>Object.entries(r.accounts||{}).some(([uid,a])=>uid!==except&&own(r.acl,uid)&&a.member===member);
const notExpired=i=>i.expires===null||i.expires>Date.now();
const currentInvites=r=>Object.entries(r.invites||{}).filter(([,i])=>notExpired(i));
const inviteMode=i=>i.mode||'access'; // Pre-upgrade invitations were access-only.
const status=r=>r.trip.deleted||r.trip.archived||r.trip.completed;
function ensureOwner(r,u){if(own(r?.acl,u.uid)!=='owner')fail(403,'Only the trip owner can manage invitations')}
function logJoin(r,u,member){
 r.trip={...r.trip,rev:r.trip.rev+1,logs:[...(r.trip.logs||[]),{id:randomUUID(),action:member?'Joined as traveller: '+member:'Joined with trip access',by:safeName(u.name),time:new Date().toISOString()}].slice(-2000)};
}
export function ensureLinkedMembers(record,next){
 for(const [uid,a] of Object.entries(record?.accounts||{}))if(own(record.acl,uid)&&a.member&&!next.members?.includes(a.member))fail(409,'Linked traveller '+a.member+' cannot be removed or renamed while their account has access. Revoke access first; historical names remain in expense records.');
}
export function ownerProfile(record,user){
 const name=safeName(user.name);
 const member=record.trip.members.find(m=>m===name);
 return {[user.uid]:profile(user,member)};
}
export function createInvitation(record,user,input,token=randomBytes(24).toString('base64url')){
 ensureOwner(record,user);
 if(record.trip.deleted)fail(409,'Restore the trip before inviting people');
 const role=input.role,mode=input.mode??'access',member=input.member;
 if(!roles.includes(role)||!modes.includes(mode))fail(422,'Invalid invitation role or traveller option');
 if((mode==='new'||mode==='group')&&status(record))fail(409,'Reopen the trip before adding a new traveller');
 if(mode==='existing'){
  if(!record.trip.members.includes(member)||linked(record,member))fail(409,'Select an existing traveller who is not already linked');
  if(currentInvites(record).some(([,i])=>inviteMode(i)==='existing'&&i.member===member))fail(409,'A pending invitation already exists for this traveller. Revoke it first to create a new one.');
 }
 let group;
 if(mode==='group'){
  if(role!=='contributor')fail(422,'Group links grant contributor access only');
  const days=input.days??7,max=input.max??100;
  if(![0,1,7,30].includes(days)||!Number.isInteger(max)||max<1||max>100)fail(422,'Choose valid link limits');
  if(currentInvites(record).some(([,i])=>i.mode==='group')&&input.replace!==true)fail(409,'An active group link exists; confirm regeneration');
  group={expires:days?Date.now()+days*86400000:null,max,approval:input.approval===true,closeOnStart:input.closeOnStart===true,uses:[],days};
 }
 record.invites=Object.fromEntries(currentInvites(record).filter(([,i])=>mode!=='group'||i.mode!=='group'));
 if(mode==='group')record.groupRequests={};

 if(Object.keys(record.invites).length>=100)fail(409,'Too many pending invitations. Revoke unused links first.');
 const id=hashToken(token);
 record.invites[id]={role,mode,...(mode==='existing'?{member}:{}),createdAt:Date.now(),expires:Date.now()+7*86400000,...group};
 return {token,id,expiresInDays:group?group.days:7};
}
export function revokeInvitation(record,user,id){
 ensureOwner(record,user);
 if(typeof id!=='string'||!own(record.invites,id))fail(404,'Invitation not found');
 if(record.invites[id].mode==='group')record.groupRequests={};delete record.invites[id];return record;
}
function groupOpen(record,invite){
 if(status(record)||record.groupClosed||invite.closeOnStart&&today()>=record.trip.start)fail(409,'Group registration is closed');
 if(invite.uses.length>=invite.max)fail(409,'This group link has reached its join limit');
}
export function redeemInvitation(record,user,hash,nickname,approved=false){
 const invite=own(record?.invites,hash);
 if(!invite||!notExpired(invite)||record.trip.deleted)fail(404,'Invitation expired or invalid');
 const existingRole=own(record.acl,user.uid),previous=own(record.accounts,user.uid);
 if(invite.mode==='group'&&existingRole)return record;
 if(invite.mode==='group'&&invite.uses.some(x=>x.uid===user.uid))fail(409,'This account previously joined using the link. Ask the owner for access.');
 if(invite.mode==='group')groupOpen(record,invite);
 if(existingRole==='owner')fail(409,'You already own this trip. Share the invitation with another account.');
 if(existingRole&&previous?.member)fail(409,'Your account is already linked to this trip. Open it from My trips.');
 const mode=inviteMode(invite);let member;
 if(mode==='access'&&existingRole)fail(409,'You already have access to this trip. Open it from My trips.');
 if(mode==='existing'){
  member=invite.member;
  if(!record.trip.members.includes(member)||linked(record,member,user.uid))fail(409,'The selected traveller is no longer available. Ask the owner for a new invitation.');
 }
 if(mode==='new'||mode==='group'){
  if(status(record))fail(409,'This trip is closed. Ask the owner to reopen it or send an access-only invitation.');
  if(record.trip.members.length>=100)fail(409,'This trip has reached the traveller limit.');
  if(nickname!==undefined&&typeof nickname!=='string')fail(422,'Enter a valid traveller name');
  member=typeof nickname==='string'&&nickname.trim()?nickname.normalize('NFKC').trim().replace(/\s+/g,' '):safeName(user.name);
  if(!validName(member))fail(422,'Use a traveller name of 1–100 characters without commas or control characters');
  if(record.trip.members.some(m=>normalize(m)===normalize(member)))fail(409,'A traveller with this name already exists. Ask the owner to link the existing traveller, or use a distinct nickname if you are a different person.');
  if(mode==='group'&&invite.approval&&!approved){
   record.groupRequests??={};if(!own(record.groupRequests,user.uid)&&Object.keys(record.groupRequests).length>=200)fail(409,'Too many pending requests');
   set(record.groupRequests,user.uid,{uid:user.uid,name:safeName(user.name),member,hash,requestedAt:Date.now()});
   return record;
  }
  record.memberDates??={};set(record.memberDates,member,{from:today(),left:''});record.trip={...record.trip,members:[...record.trip.members,member]};
 }
 record.accounts??={};
 if(!existingRole)set(record.acl,user.uid,invite.role);
 set(record.accounts,user.uid,profile(user,member,previous));
 if(mode==='group'){
  const entry={uid:user.uid,member,name:safeName(user.name),joinedAt:new Date().toISOString()};
  invite.uses.push(entry);record.groupHistory=[...(record.groupHistory||[]),entry].slice(-500);
  if(record.groupRequests)delete record.groupRequests[user.uid];
 }else delete record.invites[hash];
 logJoin(record,user,member);
 return record;
}
export function sharingState(record,user){
 ensureOwner(record,user);
 const accounts=Object.entries(record.acl).map(([uid,role])=>{
  const a=own(record.accounts,uid);const ownAccount=uid===user.uid;
  return {uid,role,name:ownAccount?safeName(user.name):a?.name||'Existing account',photo:ownAccount?safePhoto(user.photo):safePhoto(a?.photo),member:a?.member,joinedAt:a?.joinedAt};
 });
 const invitations=currentInvites(record).map(([id,i])=>({id,role:i.role,mode:inviteMode(i),member:i.member,expires:i.expires,createdAt:i.createdAt,...(i.mode==='group'?{max:i.max,used:i.uses.length,approval:i.approval,closeOnStart:i.closeOnStart}: {})}));
 return {accounts,invitations,groupClosed:!!record.groupClosed,groupRequests:Object.values(record.groupRequests||{}).filter(x=>currentInvites(record).some(([id])=>id===x.hash)).map(({hash,...x})=>x),groupHistory:record.groupHistory||[]};
}
export function revokeAccount(record,uid){if(record.accounts&&Object.hasOwn(record.accounts,uid))delete record.accounts[uid];delete record.acl[uid];return record;}

export function manageGroup(record,user,input){
 ensureOwner(record,user);
 if(input.action==='close'){if(typeof input.closed!=='boolean')fail(422,'Invalid registration setting');record.groupClosed=input.closed;return record}
 if(!['approve','reject'].includes(input.action)||typeof input.uid!=='string')fail(422,'Invalid group action');
 const request=own(record.groupRequests,input.uid);if(!request)fail(404,'Join request not found');
 if(input.action==='reject'){delete record.groupRequests[input.uid];return record}
 const invite=own(record.invites,request.hash);if(!invite||invite.mode!=='group'||!notExpired(invite))fail(409,'Group link expired. Ask the guest to join again.');
 groupOpen(record,invite);
 if(own(record.acl,request.uid)){delete record.groupRequests[request.uid];return record}
 return redeemInvitation(record,{uid:request.uid,name:request.name},request.hash,request.member,true);
}
