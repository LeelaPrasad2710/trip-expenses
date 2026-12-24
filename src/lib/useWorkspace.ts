import {useCallback,useEffect,useRef,useState} from 'react';
import type {Trip} from '../../shared/domain.mjs';
import {ApiError,api,enqueue,load,persist,pushTrip,type Pending} from './api';
export function useWorkspace(uid:string){
 const initial=useRef(load(uid));const [trips,setTrips]=useState(initial.current.trips);const [queue,setQueue]=useState(initial.current.queue);const [loading,setLoading]=useState(!initial.current.trips.length);const [message,setMessage]=useState('');const [online,setOnline]=useState(navigator.onLine);const [syncing,setSyncing]=useState(false);const [conflict,setConflict]=useState(false);
 const state=useRef({trips,queue});const busy=useRef(false);
 const update=useCallback((trips:Trip[],queue:Pending[])=>{try{persist(uid,trips,queue)}catch{setMessage('Device storage is full. Clear space or export a backup before saving.');throw new Error('Device storage is full')}state.current={trips,queue};setTrips(trips);setQueue(queue)},[uid]);
 const refresh=useCallback(async()=>{
  if(busy.current)return;busy.current=true;setSyncing(true);
  try{
   while(state.current.queue.length){
    const p=state.current.queue[0],saved=await pushTrip(p);
    const latest=state.current.queue.find(q=>q.trip.id===p.trip.id);
    let q=state.current.queue.filter(k=>k.trip.id!==p.trip.id);
    let t=state.current.trips;
    if(latest?.op!==p.op&&latest){const next={...latest,trip:{...latest.trip,rev:saved.rev}};q=[next,...q];t=t.map(x=>x.id===saved.id?next.trip:x)}
    else t=t.map(x=>x.id===saved.id?saved:x);
    update(t,q);
   }
   const data=await api<Trip[]>('/trips');const local=state.current.queue;update([...data.filter(t=>!local.some(p=>p.trip.id===t.id)),...local.map(p=>p.trip)],local);
   setMessage('');setConflict(false);setOnline(true);
  }catch(e){const err=e as ApiError;setMessage(err.message);setConflict(err.status===409||err.status===403||err.status===422);if(!err.status||err.status>=500)setOnline(false)}
  finally{setLoading(false);setSyncing(false);busy.current=false}
 },[update]);
 useEffect(()=>{void refresh();const online=()=>{setOnline(true);void refresh()};const offline=()=>setOnline(false);const tick=()=>{if(document.visibilityState==='visible'&&!document.querySelector('dialog[open]'))void refresh()};window.addEventListener('online',online);window.addEventListener('offline',offline);const timer=setInterval(tick,25000);return()=>{clearInterval(timer);window.removeEventListener('online',online);window.removeEventListener('offline',offline)}},[refresh]);
 const save=useCallback((trip:Trip)=>{const {trips,queue}=state.current;const next=trips.some(t=>t.id===trip.id)?trips.map(t=>t.id===trip.id?trip:t):[trip,...trips];update(next,enqueue(queue,trip));if(navigator.onLine)void refresh()},[refresh,update]);
 const discardPending=async()=>{if(!window.confirm('Discard all pending local changes? Export a JSON backup first if needed.'))return;try{const remote=await api<Trip[]>('/trips');update(remote,[]);setMessage('');setConflict(false);setOnline(true)}catch(e){setMessage((e as Error).message)}};
 const acceptJoined=(trip:Trip)=>{const {trips,queue}=state.current;if(!queue.some(p=>p.trip.id===trip.id))update([...trips.filter(t=>t.id!==trip.id),trip],queue)};
 const removePurged=(ids:string[])=>{const {trips,queue}=state.current;update(trips.filter(t=>!ids.includes(t.id)||queue.some(p=>p.trip.id===t.id)),queue)};
 return {removePurged,trips,queue,loading,online,message,syncing,conflict,save,refresh,discardPending,acceptJoined};
}
