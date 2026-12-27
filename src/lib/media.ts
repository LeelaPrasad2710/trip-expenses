import {mediaApi,uploadChunk} from './api';
export type MediaAsset={id:string;kind:'photo'|'bill'|'booking'|'note';parentId?:string;name:string;mime:string;size:number;createdAt:number;uploader:string;mine:boolean;offset:number;state:'uploading'|'ready'|'invalid';preview?:string;expenseId?:string;status?:'pending'|'overdue'|'converted';expiresAt?:number;category?:string;amount?:number;canDelete:boolean;canConvert:boolean};
export type MediaSettings={retentionDays:number;limitGB:number;autoDelete:boolean};
export type MediaList={dates?:string[];uploaders?:string[];photoBytes?:number;storage:boolean;mode:'demo'|'drive';settings:MediaSettings;summary:{bytes:number;photoCount:number;billPending:number;billOverdue:number};total:number;page:number;limit:number;files:MediaAsset[];owner:boolean;uploadAllowed:boolean};
export type MediaDownload={url:string;count:number;bytes:number};
type Progress={file:MediaAsset;duplicate?:boolean;invalid?:boolean};
export const mediaPath=(id:string)=>'/trips/'+encodeURIComponent(id)+'/media';
export const bytesLabel=(n:number)=>n>=1024**3?(n/1024**3).toFixed(2)+' GB':n>=1024**2?(n/1024**2).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B';
async function thumbnail(file:File){
 if(file.type.startsWith('audio/')||file.type==='application/pdf'||/\.pdf$/i.test(file.name))return undefined;
 try{const b=await createImageBitmap(file);try{const scale=Math.min(1,420/Math.max(b.width,b.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(b.width*scale));c.height=Math.max(1,Math.round(b.height*scale));const x=c.getContext('2d');if(!x)return undefined;x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0,c.width,c.height);for(const q of [.7,.55,.4,.25]){const s=c.toDataURL('image/jpeg',q);if(s.length<=24000)return s}}finally{b.close()}}catch{/* unsupported image preview; original still uploadable */}
 return undefined;
}
async function hash(file:File){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')}
const chunkSize=2*1024*1024;
export async function uploadOriginal(tripId:string,kind:'photo'|'bill'|'booking'|'note',file:File,progress:(n:number,msg:string)=>void,parentId?:string){
 if(!file.size||file.size>100*1024*1024)throw Error('File must be below or equal to 100 MB');
 if(!crypto.subtle)throw Error('Use HTTPS or localhost to upload originals securely');
 const base=mediaPath(tripId);progress(0,'Preparing original');const fingerprint=await hash(file),preview=await thumbnail(file);
 let r=await mediaApi<Progress>(base+'/start','POST',{name:file.name,mime:file.type,kind,parentId,size:file.size,fingerprint,preview});
 if(r.duplicate){progress(100,'Already uploaded');return r}
 const assetId=r.file.id;
 // Query the stored session before sending bytes; handles a lost response or reselected file.
 r=await mediaApi<Progress>(base+'/resume','POST',{id:assetId});
 if(r.invalid)throw Error('Uploaded content did not match the original. Cancel this upload and retry.');
 let offset=r.file.offset,stalls=0;
 while(r.file.state!=='ready'){
  progress(Math.floor(offset/file.size*100),'Uploading original');
  try{r=await uploadChunk<Progress>(base+'/chunk?id='+encodeURIComponent(assetId)+'&offset='+offset,file.slice(offset,offset+chunkSize))}
  catch(e){if(++stalls>2)throw e;await new Promise(resolve=>setTimeout(resolve,800*stalls));r=await mediaApi<Progress>(base+'/resume','POST',{id:assetId})}
  if(r.invalid)throw Error('Original checksum did not match. Cancel and retry.');
  if(r.file.state==='ready')break;
  if(r.file.offset<=offset){if(++stalls>3)throw Error('Upload interrupted. Select the same file to resume.')}else stalls=0;
  offset=r.file.offset;
 }
 progress(100,r.duplicate?'Duplicate skipped':'Uploaded');return r;
}
export async function downloadTickets(tripId:string,input:{ids?:string[];all?:boolean;kind?:'photo'|'bill'}){return (await mediaApi<{downloads:MediaDownload[]}>(mediaPath(tripId)+'/ticket','POST',input)).downloads}
export function startDownload(url:string){const a=document.createElement('a');a.href=url;a.rel='noreferrer';a.click()}
export async function originalBlob(tripId:string,id:string){const [d]=await downloadTickets(tripId,{ids:[id]});const res=await fetch(d.url,{signal:AbortSignal.timeout(180000)});if(!res.ok)throw Error('Original file unavailable. Retry downloading.');return res.blob()}
export async function downloadOriginal(tripId:string,id:string){const [d]=await downloadTickets(tripId,{ids:[id]});startDownload(d.url)}
