import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {gzipSync} from 'node:zlib';
import {openStore} from './store.mjs';
import {authenticate} from './auth.mjs';
import {validateTrip,today} from '../shared/domain.mjs';
import {roles as allowedRoles,hashToken,createInvitation,redeemInvitation,revokeInvitation,sharingState,ensureLinkedMembers,ownerProfile,revokeAccount,manageGroup} from './invitations.mjs';
import {profileDefaults,validateProfile,profileForUser,contactsFor,timeline,assignDates,updateMember,removeMember,linkOwner,resplitPlan,applyResplit,undoResplit,purgeTrip,cleanupDecision,recordPaymentProof,own} from './workspace-features.mjs';
import {centerView,getPaymentProof,updatePaymentCenter,protectPaymentLedger,paymentSummary} from './payment-center.mjs';
import {coordinationView,updateCoordination,publicCoordination} from './coordination.mjs';
import {travelView,updateTravel} from './travel.mjs';
import {createMedia,mediaSummary,hasMedia} from './media.mjs';
import {updateCashLedger} from './cash-ledger.mjs';
import {createProfileDocuments} from './profile-documents.mjs';
export const problem=(status,message)=>Object.assign(new Error(message),{status});
const equal=isDeepStrictEqual;
const paymentPublic=({proof,reference,...p})=>p;
const dueBookings=r=>{const end=new Date(today()+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+3);return (r.travel?.shared?.bookings||[]).filter(x=>x.date>=today()&&x.date<=end.toISOString().slice(0,10)).map(({id,title,date,startTime})=>({id,title,date,startTime})).slice(0,20)};
const publicTrip=(r,u)=>({...r.trip,cashLedger:r.cashLedger||[],payments:r.trip.payments.map(paymentPublic),funds:r.trip.funds.map(paymentPublic),role:r.acl[u],paymentMode:r.paymentCenter?.mode||'hybrid',paymentSummary:paymentSummary(r,{uid:u}),coordination:publicCoordination(r,{uid:u}),bookingReminders:dueBookings(r),pinnedNotes:(r.travel?.shared?.notes||[]).filter(x=>x.pinned).map(({id,title,note})=>({id,title,note})).slice(0,5),memberDates:timeline(r),deletedAt:r.deletedAt,undoAvailable:r.lastResplit?.rev===r.trip.rev,mediaSummary:mediaSummary(r),departureAt:r.travel?.departureAt||(r.trip.plannedDeparture?r.trip.start+"T"+r.trip.plannedDeparture+":00+05:30":undefined),alcoholMembers:(r.travel?.alcoholMembers||[]).filter(m=>r.trip.members.includes(m)),groupNewCount:(r.groupHistory||[]).filter(x=>(!r.lastResplit?.at||x.joinedAt>r.lastResplit.at)&&r.trip.expenses.some(e=>!e.draft&&!e.deleted&&(!e.createdAt||e.createdAt<x.joinedAt)&&(!x.member||!Object.hasOwn(e.split,x.member)))).length,joinRequests:r.acl[u]==='owner'?Object.values(r.groupRequests||{}).filter(x=>r.invites?.[x.hash]&&(r.invites[x.hash].expires===null||r.invites[x.hash].expires>Date.now())).length:0});
const aclRole=(r,u)=>r&&Object.hasOwn(r.acl,u)?r.acl[u]:null;
const knownFields=['id','name','location','start','end','budget','cashBudget','currency','members','handler','categories','options','categoryBudgets','expenses','payments','funds','checklist','itinerary','archived','completed','deleted','approvalRequired','cover','review','favorite','plannedDeparture'];
const clean=t=>Object.fromEntries(knownFields.filter(k=>Object.hasOwn(t,k)).map(k=>[k,t[k]]));
function audit(t,action,u,previous=[]){return [...previous,{id:randomUUID(),action,by:u.name,time:new Date().toISOString()}].slice(-2000)}
function validate(t){try{return validateTrip(t)}catch(e){throw problem(422,e.message)}}
function mutateTrip(record,input,user,op){
 if(record?.ops?.includes(op))return record;
 const old=record?.trip, role=aclRole(record,user.uid);
 if(old&&!role)throw problem(404,'Trip not found');
 if(old&&role==='viewer')throw problem(403,'Read-only access');
 if(!Number.isSafeInteger(input.rev)||input.rev<0)throw problem(422,'Invalid revision');
 if(old&&input.rev!==old.rev)throw problem(409,'Trip changed on another device. Refresh before retrying.');
 if(!old&&input.rev!==0)throw problem(409,'Trip no longer exists');
 const t=clean(input);
 if(old&&record.cashLedger?.length&&t.currency!==old.currency)throw problem(422,"Keep the trip currency unchanged once cash movements have been recorded");
 // Proofs/references are served only through the authorized proof endpoint. Preserve
 // historical private fields when an ordinary expense/settings edit round-trips a trip.
 if(old)for(const k of ['payments','funds'])if(Array.isArray(t[k]))t[k]=t[k].map(p=>{
  const before=old[k].find(x=>x.id===p.id);
  if(!before)return p;
  return {...p,...(p.proof===undefined&&before.proof!==undefined?{proof:before.proof}:{}),...(p.reference===undefined&&before.reference!==undefined?{reference:before.reference}:{})};
 });
 if(old&&role==='contributor'){
  for(const k of knownFields.filter(k=>k!=='expenses'))if(!equal(t[k],old[k]))throw problem(403,'Contributors can only manage their own expenses');
  for(const e of old.expenses){const after=t.expenses?.find(x=>x.id===e.id);if(!after||(!equal(after,e)&&(e.createdBy!==user.uid||e.locked||after.approved!==e.approved||after.locked!==e.locked)))throw problem(403,'Cannot change another member’s, approved-state or locked expense');}
 }
 if(old&&role!=='owner'&&old.expenses.some(e=>Boolean(t.expenses?.find(x=>x.id===e.id)?.deleted)!==Boolean(e.deleted)))throw problem(403,'Only the trip owner can delete expenses');
 if(old&&role!=='owner'&&t.deleted!==old.deleted)throw problem(403,'Only the trip owner can delete or restore a trip');
 if(!Array.isArray(t.expenses))throw problem(422,'Invalid expenses');
 if(old&&old.expenses.some(e=>!t.expenses.some(x=>x.id===e.id)))throw problem(422,'Use soft deletion to preserve expense history');
 if(old&&(old.archived||old.completed||old.deleted)&&(!equal(t.expenses,old.expenses)||!equal(t.payments,old.payments)||!equal(t.funds,old.funds)))throw problem(409,'Reopen or restore the trip before modifying expenses or payments');
 t.expenses=t.expenses.map(e=>{
  const prev=old?.expenses.find(x=>x.id===e.id);
  if(e.vehicleId&& (e.vehicleId!==prev?.vehicleId||e.vehicleName!==prev?.vehicleName)){const v=record?.coordination?.records.find(x=>x.kind==='vehicles'&&x.id===e.vehicleId);if(e.category!=='Transport'||!v||v.title!==e.vehicleName)throw problem(422,'Select a saved vehicle');}
  if(e.receiptMediaId!==prev?.receiptMediaId)throw problem(422,'Original bill links must be created through Bill Inbox and cannot be removed or copied');
  if(prev?.locked&&!equal(e,prev)){
   if(role!=='owner'&&role!=='admin')throw problem(403,'Locked expense');
   if(!(prev.locked&&!e.locked&&equal({...prev,locked:false},e)))throw problem(409,'Unlock the expense before editing');
  }
  return {...e,createdBy:prev?.createdBy||user.uid,createdAt:prev?.createdAt||new Date().toISOString(),approved:role==='contributor'&&!prev?!t.approvalRequired:Boolean(e.approved)};
 });
 validate(t);
 protectPaymentLedger(record,t);
 ensureLinkedMembers(record,t);
 const removedItems=old?t.expenses.filter(e=>e.deleted&&!old.expenses.find(x=>x.id===e.id)?.deleted):[];const restoredItems=old?t.expenses.filter(e=>!e.deleted&&old.expenses.find(x=>x.id===e.id)?.deleted):[];
 const added=t.expenses.filter(e=>!old?.expenses.some(x=>x.id===e.id)).length;
 const changedItems=old?t.expenses.filter(e=>old.expenses.some(x=>x.id===e.id&&!equal(x,e))):[];const addedItems=t.expenses.filter(e=>!old?.expenses.some(x=>x.id===e.id));const changed=changedItems.length;
 t.rev=(old?.rev||0)+1;t.logs=audit(t,!old?'Created trip':t.deleted!==old.deleted?(t.deleted?'Moved to recycle bin':'Restored trip'):removedItems.length?('Deleted '+removedItems.length+' expense(s): '+removedItems.map(e=>e.description).join(', ').slice(0,160)):restoredItems.length?('Restored '+restoredItems.length+' expense(s): '+restoredItems.map(e=>e.description).join(', ').slice(0,160)):added?('Added '+added+' expense(s): '+addedItems.map(e=>e.description).join(', ').slice(0,160)):changed?('Updated '+changed+' expense(s): '+changedItems.map(e=>{const prev=old.expenses.find(x=>x.id===e.id);return e.description+(prev.amount!==e.amount?' ('+prev.amount/100+' → '+e.amount/100+' '+t.currency+')':'')}).join(', ').slice(0,160)):'Updated trip',user,old?.logs);
 return {...record,trip:t,memberDates:assignDates(record,t),deletedAt:t.deleted?(record?.deletedAt||Date.now()):undefined,acl:record?.acl||{[user.uid]:'owner'},invites:record?.invites||{},accounts:record?.accounts||(record?{}:ownerProfile({trip:t},user)),ops:[...(record?.ops||[]),op].slice(-1000),...(record?.migration?{migration:record.migration}:{})};
}
export async function start({port=Number(process.env.PORT||4000),demo=process.env.APP_MODE!=='production',file,authenticateUser=authenticate,host=demo?'127.0.0.1':'0.0.0.0'}={}){
 if(demo&&!['127.0.0.1','localhost','::1'].includes(host))throw Error('Demo may only bind to loopback');
 if(!demo&&authenticateUser!==authenticate)throw Error('Custom authentication is local-test only');
 if(!demo&&(!process.env.FIREBASE_PROJECT_ID||!process.env.APP_ORIGIN))throw Error('Production requires FIREBASE_PROJECT_ID and APP_ORIGIN');
 const allowedOrigins=new Set([process.env.APP_ORIGIN,...(process.env.APP_ORIGINS||'').split(',').map(s=>s.trim())].filter(Boolean));
 const store=await openStore({demo,file});
 const media=createMedia({store,demo,file});
 const profileDocuments=createProfileDocuments({store,demo,file});
 const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist');
 const buckets=new Map();const cleanup=setInterval(()=>{const now=Date.now();for(const [key,b] of buckets)if(b.until<now)buckets.delete(key)},60000);cleanup.unref();
 const server=http.createServer(async(req,res)=>{
  const startTime=Date.now();
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Cross-Origin-Opener-Policy','same-origin-allow-popups');res.setHeader('Permissions-Policy','geolocation=(self), microphone=(self), camera=(self)');
  if(!demo)res.setHeader('Strict-Transport-Security','max-age=31536000');
  const send=(code,value,type='application/json; charset=utf-8',cache='no-store')=>{
   let data=Buffer.isBuffer(value)?value:Buffer.from(type.startsWith('application/json')?JSON.stringify(value):String(value));res.statusCode=code;res.setHeader('Content-Type',type);res.setHeader('Cache-Control',cache);res.setHeader('Vary','Accept-Encoding');
   if(data.length>1024&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){data=gzipSync(data);res.setHeader('Content-Encoding','gzip')}
   res.end(req.method==='HEAD'?undefined:data)
  };
  try{
   const url=new URL(req.url,'http://localhost'),route=url.pathname;
   const origin=req.headers.origin, localhostOrigin=origin&&/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
   if(demo&&!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host||''))throw problem(403,'Local demo only');
   if(origin&&!(demo?localhostOrigin:allowedOrigins.has(origin)))throw problem(403,'Origin not allowed');
   if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin, Accept-Encoding');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, OPTIONS');}
   if(req.method==='OPTIONS')return send(204,{});
   if(route==='/api/ready'){try{await store.ping();return send(200,{ok:true})}catch{return send(503,{ok:false})}}
   if(route==='/api/health')return send(200,{ok:true,mode:demo?'demo':'production',uptime:Math.floor(process.uptime())});
   if(!route.startsWith('/api/')){
    if(!['GET','HEAD'].includes(req.method))throw problem(405,'Method not allowed');
    let rel=decodeURIComponent(route).replace(/^\/+/,''), target=path.resolve(dist,rel||'index.html');if(!target.startsWith(dist+path.sep))throw problem(404,'Not found');
    let data;try{data=await fs.readFile(target)}catch{if(path.extname(target))throw problem(404,'Not found');target=path.join(dist,'index.html');try{data=await fs.readFile(target)}catch{throw problem(404,'Run npm run dev or npm run build first');}}
    const ext=path.extname(target),types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json','.ico':'image/x-icon','.woff2':'font/woff2'};
    return send(200,data,types[ext]||'application/octet-stream',target.includes('/assets/')?'public, max-age=31536000, immutable':'no-cache');
   }
   if(await media.download(route,req,res))return;
   const u=await authenticateUser(req,demo);const key=u.uid+':'+req.socket.remoteAddress;const b=buckets.get(key)||{count:0,until:Date.now()+60000};if(b.until<Date.now()){b.count=0;b.until=Date.now()+60000}if(++b.count>240)throw problem(429,'Too many requests; try in a minute');buckets.set(key,b);
   const body=async()=>{if(!req.headers['content-type']?.includes('application/json'))throw problem(415,'Expected JSON');let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>12*1024*1024)throw problem(413,'Request too large');chunks.push(chunk)}try{return JSON.parse(Buffer.concat(chunks).toString())}catch{throw problem(400,'Invalid JSON')}};
   if(await media.handle({route,url,req,res,u,body,send}))return;
   if(await profileDocuments({route,req,u,body,send}))return;
   if(route==='/api/me'&&req.method==='GET')return send(200,{...u,demo});
   if(route==='/api/profile'&&req.method==='GET'){const p=await store.getProfile(u.uid);return send(200,{...profileDefaults(u),...p,googlePhoto:profileDefaults(u).googlePhoto||p?.googlePhoto||''})}
   if(route==='/api/profile'&&req.method==='PUT'){const input=await body();const previous=await store.getProfile(u.uid);const p=validateProfile(input,u,previous);return send(200,await store.setProfile(u.uid,p))}
   if(route==='/api/trips'&&req.method==='GET'){let rows=await store.list(u.uid);const p=await store.getProfile(u.uid);if(p?.retentionDays){for(const row of rows.filter(r=>aclRole(r,u.uid)==='owner'&&r.trip.deleted&&!hasMedia(r)))await store.mutate(row.trip.id,r=>hasMedia(r)?r:cleanupDecision(r,u,p.retentionDays));rows=await store.list(u.uid)}media.cleanupOnSync(rows,u);return send(200,rows.map(r=>publicTrip(r,u.uid)))}
   if(route==='/api/recycle-bin/empty'&&req.method==='POST'){const input=await body();if(input?.confirm!=='DELETE')throw problem(422,'Type DELETE to confirm');const rows=await store.list(u.uid);const removed=[];for(const row of rows.filter(r=>aclRole(r,u.uid)==='owner'&&r.trip.deleted)){const result=await store.mutate(row.trip.id,r=>r&&aclRole(r,u.uid)==='owner'&&r.trip.deleted&&!hasMedia(r)?purgeTrip(r,u,input.confirm):r);if(result===null)removed.push(row.trip.id)}return send(200,{removed,retained:rows.filter(r=>r.trip.deleted&&aclRole(r,u.uid)==='owner'&&hasMedia(r)).map(r=>r.trip.id)})}

   if(route==='/api/join'&&req.method==='POST'){
    const input=await body();if(!input||typeof input!=='object'||Array.isArray(input))throw problem(400,'Invalid invitation request');const {token,nickname}=input;if(typeof token!=='string'||!token||token.length>128)throw problem(400,'Invalid invitation');const hash=hashToken(token),tripId=await store.findInvite(hash);if(!tripId)throw problem(404,'Invitation expired or invalid');
    const actor=profileForUser(u,await store.getProfile(u.uid));const r=await store.mutate(tripId,r=>{const updated=redeemInvitation(r,actor,hash,nickname);validate(updated.trip);return updated});return send(200,aclRole(r,u.uid)?publicTrip(r,u.uid):{pending:true,tripName:r.trip.name});
   }
   const m=route.match(/^\/api\/trips\/([a-zA-Z0-9_-]{1,100})(?:\/(invite|access|sharing|contacts|members|resplit|purge|payment-proof|group|travel|payment-center|coordination|cash-ledger))?$/);
   if(m){const [,tripId,action]=m;
    if(!action&&req.method==='GET'){const r=await store.get(tripId);if(!aclRole(r,u.uid))throw problem(404,'Trip not found');return send(200,publicTrip(r,u.uid))}
    if(!action&&req.method==='PUT'){const {trip,op}=await body();if(!trip||trip.id!==tripId||typeof op!=='string'||op.length>100||!op)throw problem(400,'Invalid operation');const actor=profileForUser(u,await store.getProfile(u.uid));const r=await store.mutate(tripId,r=>{if(r&&!aclRole(r,u.uid))throw problem(404,'Trip not found');return mutateTrip(r,trip,actor,op)});return send(200,publicTrip(r,u.uid))}
    if(action==='cash-ledger'&&req.method==='POST'){const input=await body(),actor=profileForUser(u,await store.getProfile(u.uid));const r=await store.mutate(tripId,r=>updateCashLedger(r,actor,input));return send(200,publicTrip(r,u.uid))}
    if(action==='payment-center'&&req.method==='GET'){const r=await store.get(tripId),proof=url.searchParams.get('proof');return send(200,proof?getPaymentProof(r,u,proof,url.searchParams.get('legacy')):centerView(r,u))}
    if(action==='payment-center'&&req.method==='POST'){const input=await body(),actor=profileForUser(u,await store.getProfile(u.uid));const next=await store.mutate(tripId,r=>updatePaymentCenter(r,actor,input));return send(200,{center:centerView(next,actor),trip:publicTrip(next,u.uid)})}
    if(action==='coordination'&&req.method==='GET')return send(200,coordinationView(await store.get(tripId),u));
    if(action==='coordination'&&req.method==='POST'){const input=await body(),actor=profileForUser(u,await store.getProfile(u.uid));const next=await store.mutate(tripId,r=>updateCoordination(r,actor,input));return send(200,coordinationView(next,actor))}
    if(action==='travel'&&req.method==='GET')return send(200,travelView(await store.get(tripId),u));
    if(action==='travel'&&req.method==='POST'){const input=await body(),actor=profileForUser(u,await store.getProfile(u.uid));const next=await store.mutate(tripId,r=>updateTravel(r,actor,input));return send(200,travelView(next,actor))}
    if(action==='contacts'&&req.method==='GET'){const r=await store.get(tripId);if(!aclRole(r,u.uid)||r.trip.deleted)throw problem(404,'Trip not found');return send(200,contactsFor(r,u.uid,await store.getProfiles(Object.keys(r.acl))))}
    if(action==='sharing'&&req.method==='GET'){const r=await store.get(tripId),state=sharingState(r,u),profiles=await store.getProfiles(Object.keys(r.acl));state.accounts=state.accounts.map(a=>{const p=own(profiles,a.uid);return {...a,name:p?.nickname||a.name,photo:p?.sharePhoto||a.uid===u.uid?p?.photo||p?.googlePhoto||a.photo:undefined}});return send(200,state)}
    if(action==='members'&&req.method==='POST'){const input=await body();if(!input||typeof input!=='object')throw problem(422,'Invalid member request');const actor=profileForUser(u,await store.getProfile(u.uid));if(input.action==='previewRemove')return send(200,removeMember(await store.get(tripId),actor,input));const r=await store.mutate(tripId,r=>input.action==='linkOwner'?linkOwner(r,actor,input):input.action==='remove'?removeMember(r,actor,input):updateMember(r,actor,input));return send(200,publicTrip(r,u.uid))}
    if(action==='resplit'&&req.method==='POST'){const input=await body();if(!input||typeof input!=='object')throw problem(422,'Invalid resplit');if(input.action==='preview'){const r=await store.get(tripId);return send(200,resplitPlan(r,u,input).preview)}const r=await store.mutate(tripId,r=>input.action==='apply'?applyResplit(r,u,input):input.action==='undo'?undoResplit(r,u,input):(()=>{throw problem(422,'Unknown resplit action')})());return send(200,publicTrip(r,u.uid))}
    if(action==='purge'&&req.method==='POST'){const input=await body();await store.mutate(tripId,r=>{if(hasMedia(r)&&aclRole(r,u.uid)==='owner')throw problem(409,'Clear trip files in the deleted trip’s Gallery first');return purgeTrip(r,u,input?.confirm)});return send(200,{removed:[tripId]})}
    if(action==='payment-proof'&&req.method==='POST'){const input=await body();if(!input||typeof input!=='object')throw problem(422,'Invalid payment proof');const r=await store.mutate(tripId,r=>{if(r?.paymentCenter&&aclRole(r,u.uid))throw problem(409,'Use Trip payments to submit payment proof');return recordPaymentProof(r,u,input)});return send(200,publicTrip(r,u.uid))}

    if(action==='group'&&req.method==='POST'){const input=await body();if(!input||typeof input!=='object')throw problem(422,'Invalid group action');await store.mutate(tripId,r=>{const next=manageGroup(r,u,input);validate(next.trip);return next});return send(200,{ok:true})}
    if(action==='invite'&&req.method==='POST'){const input=await body();if(!input||typeof input!=='object'||Array.isArray(input))throw problem(400,'Invalid invitation request');if(input.revokeId!==undefined){await store.mutate(tripId,r=>revokeInvitation(r,u,input.revokeId));return send(200,{ok:true})}let result;await store.mutate(tripId,r=>{result=createInvitation(r,u,input);return r});return send(201,result);}
    if(action==='access'&&req.method==='GET'){const r=await store.get(tripId);if(aclRole(r,u.uid)!=='owner')throw problem(403,'Only owner');return send(200,r.acl)}
    if(action==='access'&&req.method==='POST'){const {uid,role}=await body();await store.mutate(tripId,r=>{if(aclRole(r,u.uid)!=='owner'||uid===u.uid||!Object.hasOwn(r.acl,uid))throw problem(403,'Cannot change access');if(role===null)revokeAccount(r,uid);else if(allowedRoles.includes(role))r.acl[uid]=role;else throw problem(422,'Invalid role');return r});return send(200,{ok:true})}
   }
   throw problem(404,'Not found');
  }catch(e){const status=e.status||500;if(status===500)console.error(JSON.stringify({event:'request_error',method:req.method,durationMs:Date.now()-startTime}));if(!res.headersSent){res.removeHeader('Content-Disposition');res.removeHeader('Content-Length');send(status,{error:status===500?'Server unavailable. Try again.':e.message})}else res.destroy();}
 });
 server.requestTimeout=30000;server.headersTimeout=15000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve)});
 return {server,store,port:server.address().port,close:async()=>{clearInterval(cleanup);await new Promise(r=>server.close(r));await store.close()}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){start().then(x=>{console.log('Trip expenses API listening on port '+x.port);for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>x.close().then(()=>process.exit(0)))}).catch(()=>{console.error('Startup failed. Check environment and database configuration.');process.exit(1)})}
