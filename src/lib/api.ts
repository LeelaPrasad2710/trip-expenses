import type {Trip} from '../../shared/domain.mjs';
import {id} from '../../shared/domain.mjs';
export type User={uid:string;name:string;demo:boolean};
let getToken:()=>Promise<string|null>=async()=>null;
export function tokenProvider(fn:()=>Promise<string|null>){getToken=fn;}
export class ApiError extends Error{constructor(message:string,public status:number){super(message)}}
export async function api<T>(url:string,method='GET',data?:unknown,options?:{timeout?:number;base?:string}):Promise<T>{
 const token=await getToken();let response:Response;
 try{response=await fetch((options?.base||'/api')+url,{method,headers:{...(data!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:data!==undefined?JSON.stringify(data):undefined,signal:AbortSignal.timeout(options?.timeout||75000)})}catch{throw new ApiError(method==='GET'?'Could not reach the server. It may be waking up; try again shortly.':'Connection interrupted. Check whether your change was saved before trying again.',0)}
 const result=await response.json().catch(()=>null);
 if(!response.ok)throw new ApiError(result?.error||'Server unavailable',response.status);
 if(!result)throw new ApiError('Invalid API response',502);return result as T;
}
export type Pending={trip:Trip;op:string};
export const key=(uid:string)=>'tripledger-v2:'+uid;
export function load(uid:string):{trips:Trip[];queue:Pending[];needsCache?:boolean}{
 try{return JSON.parse(localStorage.getItem(key(uid))||'null')||{trips:[],queue:[]}}catch{return {trips:[],queue:[]}}
}
export function persist(uid:string,trips:Trip[],queue:Pending[]){try{localStorage.setItem(key(uid),JSON.stringify({trips,queue}))}catch{localStorage.setItem(key(uid),JSON.stringify({trips:queue.map(q=>q.trip),queue,needsCache:true}))}}
export function enqueue(queue:Pending[],trip:Trip){const prior=queue.find(p=>p.trip.id===trip.id);return [...queue.filter(p=>p.trip.id!==trip.id),{trip:{...trip,rev:prior?.trip.rev??trip.rev},op:id()}]}
export function pushTrip(p:Pending){return api<Trip>('/trips/'+encodeURIComponent(p.trip.id),'PUT',p)}

const mediaBase=()=>{const origin=import.meta.env.VITE_MEDIA_API_ORIGIN as string|undefined;return origin&&/^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(origin)?origin+'/api':'/api'};
export function mediaApi<T>(url:string,method='GET',data?:unknown){return api<T>(url,method,data,{base:mediaBase(),timeout:120000})}
export async function uploadChunk<T>(url:string,bytes:Blob):Promise<T>{
 const token=await getToken();const res=await fetch(mediaBase()+url,{method:'PUT',headers:{'Content-Type':'application/octet-stream',...(token?{Authorization:'Bearer '+token}:{})},body:bytes,signal:AbortSignal.timeout(120000)});
 const data=await res.json().catch(()=>null);if(!res.ok||!data)throw new ApiError(data?.error||'Upload interrupted. Select the same file to resume.',res.status);return data as T;
}
