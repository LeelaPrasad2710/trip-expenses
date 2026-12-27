import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {Zip,ZipPassThrough} from 'fflate';
import {allocate,activeMembers,validateTrip,today} from '../shared/domain.mjs';
import {validateGeo} from '../shared/travel.mjs';
import {attachmentParent} from './travel.mjs';
import {openMediaStorage} from './media-storage.mjs';
const MB=1024*1024,GB=1024*MB,DAY=86400000,CHUNK=2*MB;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
const role=(r,u)=>own(r?.acl,u.uid);
const manager=(r,u)=>['owner','admin'].includes(role(r,u));
const uploadable=r=>!r.trip.deleted&&!r.trip.archived;
const active=r=>uploadable(r)&&!r.trip.completed;
const owner=(r,u)=>{if(role(r,u)!=='owner')fail(403,'Trip owner access required')};
const readAccess=(r,u)=>{if(!role(r,u)||r.trip.deleted&&role(r,u)!=='owner')fail(404,'Trip not found')};
const mayUpload=(r,u)=>{readAccess(r,u);if(role(r,u)==='viewer'||!uploadable(r))fail(403,'Reopen the trip or ask a contributor to upload')};
const settings=r=>({retentionDays:60,limitGB:10,autoDelete:false,...r?.media?.settings});
const items=r=>r?.media?.files||[];
const init=r=>r.media??={settings:settings(r),files:[]};
const ready=a=>a.state==='ready';
const billStatus=a=>a.expenseId?'converted':Date.now()-a.createdAt>=7*DAY?'overdue':'pending';
const photoExpiry=(r,a)=>a.createdAt+settings(r).retentionDays*DAY;
export const mediaSummary=r=>({photoCount:items(r).filter(a=>ready(a)&&a.kind==='photo').length,billPending:items(r).filter(a=>ready(a)&&a.kind==='bill'&&!a.expenseId).length,billOverdue:items(r).filter(a=>ready(a)&&a.kind==='bill'&&billStatus(a)==='overdue').length,bytes:items(r).reduce((s,a)=>s+a.size,0)});
export const hasMedia=r=>items(r).length>0;
const safeFile=v=>typeof v==='string'?v.toWellFormed().normalize('NFKC').replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g,'_').trim().slice(0,160).toWellFormed():'';
const mimeFor=(mime,name)=>{const accepted=['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','application/pdf','audio/webm','audio/mp4','audio/ogg'];if(typeof mime==='string'&&accepted.includes(mime.split(';')[0]))return mime.split(';')[0];const ext=name.split('.').at(-1)?.toLowerCase();return own({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',heic:'image/heic',heif:'image/heif',pdf:'application/pdf',webm:'audio/webm',m4a:'audio/mp4',ogg:'audio/ogg'},ext)};

function signature(m,b){
 if(m==='image/jpeg')return b[0]===255&&b[1]===216&&b[2]===255;
 if(m==='image/png')return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(m==='image/webp')return b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 if(m==='image/gif')return /^GIF8[79]a$/.test(b.toString('ascii',0,6));
 if(['image/heic','image/heif'].includes(m))return b.toString('ascii',4,8)==='ftyp'&&/heic|heix|hevc|hevx|mif1|msf1/.test(b.toString('ascii',8,32));
 if(m==='audio/webm')return b.subarray(0,4).equals(Buffer.from([26,69,223,163]));
 if(m==='audio/ogg')return b.toString('ascii',0,4)==='OggS';
 if(m==='audio/mp4')return b.toString('ascii',4,8)==='ftyp';
 return m==='application/pdf'&&b.toString('ascii',0,5)==='%PDF-';
}
const previewOk=v=>typeof v==='string'&&v.length<=24000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
const publicAsset=(r,u,a)=>({id:a.id,parentId:a.parentId,name:a.name,kind:a.kind,mime:a.mime,size:a.size,createdAt:a.createdAt,uploader:a.uploader,mine:a.uid===u.uid,offset:a.offset,state:a.state,expenseId:a.expenseId,status:a.kind==='bill'?billStatus(a):undefined,expiresAt:a.kind==='photo'?photoExpiry(r,a):undefined,category:a.category,amount:a.amount,canDelete:!a.expenseId&&(role(r,u)==='owner'||a.uid===u.uid&&role(r,u)!=='viewer'),canConvert:a.kind==='bill'&&ready(a)&&!a.expenseId&&active(r)&&role(r,u)!=='viewer'&&(manager(r,u)||a.uid===u.uid)});
const find=(r,id)=>{const a=items(r).find(x=>x.id===id);if(!a)fail(404,'File not found');return a};
const writeAccess=(r,u,a)=>{readAccess(r,u);if(role(r,u)==='viewer'||(!manager(r,u)&&a.uid!==u.uid))fail(403,'Only the uploader or a trip administrator may update this bill')};
const log=(r,u,action)=>{r.trip={...r.trip,rev:r.trip.rev+1,logs:[...(r.trip.logs||[]),{id:randomUUID(),action,by:u.name,time:new Date().toISOString()}].slice(-2000)}};
const sha=async stream=>{const hash=createHash('sha256');for await(const b of stream)hash.update(b);return hash.digest('hex')};
function parseDate(date){return typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&!isNaN(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date}
async function rawBody(req){if(req.headers['content-type']!=='application/octet-stream')fail(415,'Expected file bytes');let size=0,chunks=[];for await(const c of req){size+=c.length;if(size>CHUNK)fail(413,'Upload chunk too large');chunks.push(c)}if(!size)fail(422,'Empty upload chunk');return Buffer.concat(chunks)}
const attachment=name=>"attachment; filename=\""+safeFile(name).replace(/[^\x20-\x7e]/g,'_')+"\"; filename*=UTF-8''"+encodeURIComponent(safeFile(name)).replace(/['()]/g,c=>'%'+c.charCodeAt(0).toString(16));
export function createMedia({store,demo,file}){
 const provider=openMediaStorage({demo,file}),tickets=new Map(),running=new Set();
 const configured=r=>provider.enabled&&provider.allows(r);
 const requireStorage=r=>{if(!configured(r))fail(503,'Storage is not connected for this trip owner. Ask the storage owner to finish Google Drive setup.')};
 async function remove(tripId,u,id,mode='normal'){
  let removed=false;
  await store.mutate(tripId,async r=>{
   readAccess(r,u);const a=items(r).find(x=>x.id===id);if(!a)return r;
   if(mode==='purge'){owner(r,u);if(!r.trip.deleted)fail(409,'Move this trip to the recycle bin first')}
   else if(mode==='retention'){owner(r,u);if(a.kind!=='photo'||!settings(r).autoDelete||photoExpiry(r,a)>Date.now()||a.expenseId||!ready(a))return r}
   else {if(role(r,u)!=='owner'&&(a.uid!==u.uid||role(r,u)==='viewer'))fail(403,'Only the owner or uploader can delete this file');if(a.expenseId)fail(409,'Converted receipts are protected');if(r.trip.deleted)fail(409,'Use the explicit trip-file purge action')}
   requireStorage(r);await provider.remove(a);r.media.files=r.media.files.filter(x=>x.id!==id);if(mode==='purge'&&a.expenseId){r.trip.expenses=r.trip.expenses.map(e=>e.receiptMediaId===id?Object.fromEntries(Object.entries(e).filter(([key])=>key!=='receiptMediaId')):e);log(r,u,'Permanently removed original bill from deleted trip')};removed=true;return r;
  });if(removed)await store.deleteMediaPreview(id).catch(()=>{});return removed;
 }
 async function finish(r,a,progress){
  a.offset=progress.offset;
  if(a.offset!==a.size)return {asset:a};
  const hash=progress.hash||await sha(await provider.read(a));
  if(hash.toLowerCase()!==a.fingerprint.toLowerCase()){
   // Retain the failed upload metadata so the uploader can explicitly cancel it.
   a.state='invalid';delete a.session;return {asset:a,invalid:true};
  }
  const same=items(r).find(x=>x.id!==a.id&&x.kind===a.kind&&x.parentId===a.parentId&&ready(x)&&x.fingerprint===hash.toLowerCase());
  if(same){await provider.remove(a);r.media.files=r.media.files.filter(x=>x.id!==a.id);return {asset:same,duplicate:true,discard:a.id}}
  a.state='ready';a.completedAt=Date.now();delete a.session;return {asset:a};
 }
 async function expire(r,u){
  if(!r||!configured(r)||role(r,u)!=='owner'||r.trip.deleted||!settings(r).autoDelete||running.has(r.trip.id))return;
  const eligible=items(r).filter(a=>a.kind==='photo'&&ready(a)&&photoExpiry(r,a)<=Date.now()).slice(0,12);if(!eligible.length)return;
  running.add(r.trip.id);try{for(const a of eligible)await remove(r.trip.id,u,a.id,'retention')}catch{/* retry on a later online sync */}finally{running.delete(r.trip.id)}
 }
 let cleanupBusy=false;
 const cleanupOnSync=(records,u)=>{if(cleanupBusy)return;cleanupBusy=true;void (async()=>{try{for(const r of records.filter(r=>configured(r)&&role(r,u)==='owner'&&!r.trip.deleted&&settings(r).autoDelete&&items(r).some(a=>a.kind==='photo'&&ready(a)&&photoExpiry(r,a)<=Date.now())).slice(0,3))await expire(r,u)}finally{cleanupBusy=false}})()};
 function ticketUrls(req,tripId,u,lists,kind){
  const now=Date.now();for(const [k,t] of tickets)if(t.expires<now)tickets.delete(k);if(tickets.size+lists.length>2000)fail(429,'Too many active downloads; retry shortly');
  const origin=demo?'':(process.env.MEDIA_PUBLIC_ORIGIN||'').replace(/\/$/,'');
  if(origin&&!/^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(origin))fail(503,'Media download origin is misconfigured');
  return lists.map((files,i)=>{const token=randomBytes(32).toString('base64url');tickets.set(createHash('sha256').update(token).digest('hex'),{tripId,uid:u.uid,ids:files.map(x=>x.id),expires:now+30*60000,zip:files.length>1||kind==='all',name:kind==='all'?'trip-photos-'+(i+1)+'.zip':files.length>1?'trip-files-'+(i+1)+'.zip':files[0].name});return {url:origin+'/api/media-download/'+token,count:files.length,bytes:files.reduce((s,a)=>s+a.size,0)}});
 }
 async function download(route,req,res){
  const match=route.match(/^\/api\/media-download\/([A-Za-z0-9_-]{43})$/);if(!match)return false;if(req.method!=='GET')fail(405,'Method not allowed');
  const key=createHash('sha256').update(match[1]).digest('hex'),t=tickets.get(key);if(!t||t.expires<Date.now())fail(404,'Download expired; generate a new link');tickets.delete(key);
  const r=await store.get(t.tripId),u={uid:t.uid};readAccess(r,u);requireStorage(r);
  const files=t.ids.map(id=>find(r,id));if(files.some(a=>!ready(a)))fail(404,'Original unavailable');
  res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Disposition',attachment(t.name));res.setHeader('Content-Type',t.zip?'application/zip':'application/octet-stream');res.setHeader('Referrer-Policy','no-referrer');
  const write=async b=>{if(res.destroyed)throw Error('Download cancelled');if(!res.write(b))await new Promise((resolve,reject)=>{const clear=()=>{res.off('drain',drain);res.off('close',closed)};const drain=()=>{clear();resolve()};const closed=()=>{clear();reject(Error('Download cancelled'))};res.once('drain',drain);res.once('close',closed)})};
  if(!t.zip){res.setHeader('Content-Length',String(files[0].size));const stream=await provider.read(files[0]);try{for await(const b of stream)await write(b)}finally{stream.destroy?.()}res.end();return true}
  // Stored ZIP entries preserve original bytes. Batches are capped well below ZIP32 limits.
  let buffers=[],zipError;const zip=new Zip((err,data)=>{if(err)zipError=err;else buffers.push(data)});
  const flush=async()=>{if(zipError)throw zipError;const chunks=buffers;buffers=[];for(const c of chunks)await write(c)};
  for(const [i,a] of files.entries()){const entry=new ZipPassThrough(String(i+1).padStart(3,'0')+'-'+safeFile(a.name));zip.add(entry);await flush();const stream=await provider.read(a);try{for await(const b of stream){entry.push(new Uint8Array(b),false);await flush()}entry.push(new Uint8Array(),true);await flush()}finally{stream.destroy?.()}}
  zip.end();await flush();res.end();return true;
 }
 async function handle({route,url,req,res,u,body,send}){
  const match=route.match(/^\/api\/trips\/([a-zA-Z0-9_-]{1,100})\/media(?:\/(start|chunk|resume|delete|settings|convert|bill|ticket|clear|preview))?$/);if(!match)return false;
  const [,tripId,action]=match,record=await store.get(tripId);readAccess(record,u);
  if(!action&&req.method==='GET'){
   void expire(record,u);
   const requested=url.searchParams.get('kind'),kind=['bill','booking','note'].includes(requested)?requested:'photo',parentId=url.searchParams.get('parentId'),filter=url.searchParams.get('filter')||'all',page=Math.max(0,Math.min(1000,Number(url.searchParams.get('page'))||0)),limit=24;
   const source=items(record).filter(a=>a.kind===kind&&(!parentId||a.parentId===parentId)&&(ready(a)||a.uid===u.uid||role(record,u)==='owner')&&(kind!=='bill'||filter==='all'||ready(a)&&billStatus(a)===filter));
   const uploadDay=a=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(a.createdAt));
   const photoDate=url.searchParams.get('date')||'',uploader=url.searchParams.get('uploader')||'';
   const list=source.filter(a=>kind!=='photo'||(!photoDate||uploadDay(a)===photoDate)&&(!uploader||a.uploader===uploader)).sort((a,b)=>b.createdAt-a.createdAt);
   const dates=kind==='photo'?[...new Set(source.map(uploadDay))].sort().reverse():[],uploaders=kind==='photo'?[...new Set(source.map(a=>a.uploader))].sort():[];
   const slice=list.slice(page*limit,(page+1)*limit),previews=await store.getMediaPreviews(slice.filter(ready).map(a=>a.id));
   send(200,{storage:configured(record),mode:provider.mode,settings:settings(record),summary:mediaSummary(record),total:list.length,page,limit,dates,uploaders,photoBytes:source.filter(a=>a.kind==='photo').reduce((n,a)=>n+a.size,0),files:slice.map(a=>({...publicAsset(record,u,a),preview:previews[a.id]})),owner:role(record,u)==='owner',uploadAllowed:configured(record)&&role(record,u)!=='viewer'&&uploadable(record)});return true;
  }
  if(action==='chunk'&&req.method==='PUT'){
   mayUpload(record,u);requireStorage(record);const id=url.searchParams.get('id'),start=Number(url.searchParams.get('offset'));const bytes=await rawBody(req);let result;
   const changed=await store.mutate(tripId,async r=>{mayUpload(r,u);requireStorage(r);const a=find(r,id);if(a.uid!==u.uid)fail(403,'Upload belongs to another account');attachmentParent(r,u,a.kind,a.parentId);if(ready(a)){result={asset:a};return r}if(a.state!=='uploading')fail(409,'Cancel invalid upload and start again');if(!Number.isSafeInteger(start)||start<0||start>a.size||start+bytes.length>a.size||start+bytes.length<a.size&&bytes.length%262144!==0)fail(422,'Invalid upload offset or chunk size');
    if(start!==a.offset){result={asset:a};return r}
    if(!start&&!signature(a.mime,bytes))fail(422,'File contents do not match the accepted image, audio or PDF type');
    result=await finish(r,a,await provider.chunk(a,start,bytes));return r});
   if(result.discard)await store.deleteMediaPreview(result.discard).catch(()=>{});
   send(200,{file:publicAsset(changed,u,result.asset),duplicate:!!result.duplicate,invalid:!!result.invalid});return true;
  }
  if(req.method!=='POST')fail(405,'Method not allowed');
  const input=await body();if(!input||typeof input!=='object'||Array.isArray(input))fail(422,'Invalid media request');
  if(action==='start'){
   mayUpload(record,u);requireStorage(record);let result,created=false;
   const changed=await store.mutate(tripId,async r=>{mayUpload(r,u);requireStorage(r);
    const name=safeFile(input.name),mime=mimeFor(input.mime,name),kind=input.kind,size=input.size,fingerprint=String(input.fingerprint||'').toLowerCase();
    if(!name||!mime||!['photo','bill','booking','note'].includes(kind)||kind==='photo'&&mime==='application/pdf'||mime?.startsWith('audio/')&&(kind!=='note'||size>20*MB)||!Number.isSafeInteger(size)||size<8||size>100*MB||!/^[a-f0-9]{64}$/.test(fingerprint))fail(422,'Select a valid JPG, PNG, WebP, GIF, HEIC or bill PDF up to 100 MB');
    const parentId=['booking','note'].includes(kind)?input.parentId:undefined;attachmentParent(r,u,kind,parentId);
    const m=init(r),existing=m.files.find(a=>a.kind===kind&&a.parentId===parentId&&a.fingerprint===fingerprint&&a.size===size&&(ready(a)||a.uid===u.uid&&a.state==='uploading'));
    if(existing){result=existing;return r}
    if(m.files.length>=4000||mediaSummary(r).bytes+size>settings(r).limitGB*GB)fail(413,'Trip storage limit reached');
    if(m.files.filter(a=>a.state==='uploading'&&a.uid===u.uid).length>=12)fail(429,'Finish or cancel existing uploads first');
    const a={id:randomUUID(),kind,parentId,name,mime,size,fingerprint,uid:u.uid,uploader:u.name.slice(0,100),createdAt:Date.now(),offset:0,state:'uploading'};
    Object.assign(a,await provider.begin(r,a));m.files.push(a);result=a;created=true;return r;
   });
   if(created&&previewOk(input.preview))await store.putMediaPreview(result.id,input.preview).catch(()=>{});
   send(200,{file:publicAsset(changed,u,result),duplicate:ready(result)});return true;
  }
  if(action==='resume'){
   mayUpload(record,u);requireStorage(record);let result;const changed=await store.mutate(tripId,async r=>{mayUpload(r,u);requireStorage(r);const a=find(r,input.id);if(a.uid!==u.uid)fail(403,'Upload belongs to another account');attachmentParent(r,u,a.kind,a.parentId);if(ready(a)){result={asset:a};return r}if(a.state!=='uploading')fail(409,'Cancel invalid upload and try again');result=await finish(r,a,await provider.progress(a));return r});
   if(result.discard)await store.deleteMediaPreview(result.discard).catch(()=>{});
   send(200,{file:publicAsset(changed,u,result.asset),duplicate:!!result.duplicate,invalid:!!result.invalid});return true;
  }
  if(action==='settings'){
   owner(record,u);const days=input.retentionDays,limitGB=input.limitGB;
   if(![30,60,90].includes(days)||!Number.isInteger(limitGB)||limitGB<1||limitGB>100||typeof input.autoDelete!=='boolean'||input.autoDelete&&input.confirm!=='ENABLE')fail(422,'Invalid storage settings or cleanup confirmation');
   await store.mutate(tripId,r=>{owner(r,u);if(r.trip.deleted)fail(409,'Restore trip first');init(r).settings={retentionDays:days,limitGB,autoDelete:input.autoDelete};return r});send(200,{ok:true});return true;
  }
  if(action==='delete'){
   if(input.confirm!=='DELETE')fail(422,'Confirm permanent file deletion');await remove(tripId,u,input.id);send(200,{ok:true});return true;
  }
  if(action==='clear'){
   owner(record,u);const purge=input.mode==='trip';if(input.confirm!==(purge?'DELETE TRIP FILES':'DELETE PHOTOS'))fail(422,'Type the required deletion confirmation');
   if(purge&&!record.trip.deleted||!purge&&record.trip.deleted)fail(409,'Choose the correct cleanup mode');
   const list=items(record).filter(a=>purge||a.kind==='photo'&&!a.expenseId).slice(0,20);let deleted=0;for(const a of list){if(await remove(tripId,u,a.id,purge?'purge':'normal'))deleted++}
   const latest=await store.get(tripId);send(200,{deleted,remaining:items(latest).filter(a=>purge||a.kind==='photo').length});return true;
  }
  if(action==='bill'){
   await store.mutate(tripId,r=>{const a=find(r,input.id);writeAccess(r,u,a);if(!active(r)||a.kind!=='bill'||!ready(a)||a.expenseId)fail(409,'Bill is not editable');if(input.category&&!r.trip.categories.includes(input.category)||input.amount!=null&&(!Number.isSafeInteger(input.amount)||input.amount<=0||input.amount>1000000000000))fail(422,'Invalid amount or category');a.category=input.category||undefined;a.amount=input.amount??undefined;return r});send(200,{ok:true});return true;
  }
  if(action==='convert'){
   let expenseId;
   const changed=await store.mutate(tripId,r=>{const a=find(r,input.id);writeAccess(r,u,a);if(a.kind!=='bill'||!ready(a))fail(409,'Bill is not ready');if(a.expenseId){expenseId=a.expenseId;return r}if(!active(r)||r.trip.rev!==input.rev)fail(409,'Trip changed. Refresh before converting');
    const {amount,date,category,description,payer,participants,method}=input;
    if(!Number.isSafeInteger(amount)||amount<=0||amount>1000000000000||!parseDate(date)||typeof description!=='string'||!description.trim()||description.length>500||!r.trip.categories.includes(category)||!r.trip.members.includes(payer)||!Array.isArray(participants)||!participants.length||new Set(participants).size!==participants.length||participants.some(m=>!r.trip.members.includes(m)))fail(422,'Review the expense amount, date, category, payer and split');
    expenseId=randomUUID();const expected=activeMembers({...r.trip,memberDates:r.memberDates},date);
    let geo;try{if(input.geo!=null)geo=validateGeo(input.geo)}catch(e){fail(422,e.message)}
    const e={id:expenseId,date,description:description.trim(),category,method,geo,amount,kind:'expense',paid:{[payer]:amount},split:allocate(amount,Object.fromEntries(participants.map(m=>[m,1]))),splitMode:'equal',splitScope:participants.length===expected.length&&participants.every(m=>expected.includes(m))?'auto':'manual',receiptMediaId:a.id,approved:manager(r,u)||!r.trip.approvalRequired,createdBy:u.uid,createdAt:new Date().toISOString()};
    const next={...r.trip,expenses:[...r.trip.expenses,e]};try{validateTrip(next)}catch(e){fail(422,e.message)}r.trip=next;a.expenseId=expenseId;a.convertedAt=Date.now();log(r,u,'Converted bill to expense: '+description.trim().slice(0,80));return r});
   send(200,{expenseId,trip:{...changed.trip,role:role(changed,u),memberDates:changed.memberDates,mediaSummary:mediaSummary(changed)}});return true;
  }
  if(action==='ticket'){
   requireStorage(record);let files;if(input.all===true){files=items(record).filter(a=>a.kind===(input.kind==='bill'?'bill':'photo')&&ready(a))}else{if(!Array.isArray(input.ids)||!input.ids.length||input.ids.length>4000)fail(422,'Select files first');files=[...new Set(input.ids)].map(id=>find(record,id));if(files.some(a=>!ready(a)))fail(409,'File upload not finished')}
   if(!files.length)fail(404,'No originals available');
   let batches=[],batch=[],bytes=0;for(const a of files){if(batch.length&&(bytes+a.size>250*MB||batch.length>=100)){batches.push(batch);batch=[];bytes=0}batch.push(a);bytes+=a.size}if(batch.length)batches.push(batch);
   send(200,{downloads:ticketUrls(req,tripId,u,batches,input.all?'all':'selected')});return true;
  }
  fail(404,'Media action not found');
 }
 return {handle,download,cleanupOnSync};
}
