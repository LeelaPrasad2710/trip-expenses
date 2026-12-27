import {useCallback,useEffect,useRef,useState} from 'react';
import {readSynced,writeSynced,deleteSynced} from './offline-cache';
import type {Trip} from '../../shared/domain.mjs';
import {ApiError,api,enqueue,key,load,persist,pushTrip,type Pending} from './api';
export function useWorkspace(uid:string){
 const initial=useRef(load(uid));const [trips,setTrips]=useState(initial.current.trips);const [queue,setQueue]=useState(initial.current.queue);const [loading,setLoading]=useState(!initial.current.trips.length);const [message,setMessage]=useState('');const [online,setOnline]=useState(navigator.onLine);const [syncing,setSyncing]=useState(false);const [conflict,setConflict]=useState(false);
 const state=useRef({trips,queue});const busy=useRef(false);const lastAttempt=useRef(0);const failures=useRef(0);const skipCache=useRef(false);const signingOut=useRef(false);
 const update=useCallback((trips:Trip[],queue:Pending[])=>{try{if(!signingOut.current&&(!skipCache.current||queue.length)){persist(uid,trips,queue);if(!queue.length)void writeSynced(uid,trips)}}catch{setMessage('Device storage is full. Clear space or export a backup before saving.');throw new Error('Device storage is full')}state.current={trips,queue};setTrips(trips);setQueue(queue)},[uid]);
 const refresh=useCallback(async()=>{
  if(busy.current||signingOut.current)return;skipCache.current=false;busy.current=true;lastAttempt.current=Date.now();setSyncing(true);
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
   setMessage('');setConflict(false);setOnline(true);failures.current=0;
  }catch(e){failures.current++;const err=e as ApiError;setMessage(err.message);setConflict(err.status===409||err.status===403||err.status===422);if(!err.status||err.status>=500)setOnline(false)}
  finally{setLoading(false);setSyncing(false);busy.current=false}
 },[update]);
 useEffect(()=>{let live=true;let activity=Date.now();if(initial.current.needsCache||!initial.current.trips.length){const startup=setTimeout(()=>{if(live)void refresh()},600);void readSynced(uid).then(cached=>{if(live&&cached&&lastAttempt.current===0&&!skipCache.current){const pending=state.current.queue;const pendingIds=new Set(pending.map(p=>p.trip.id));state.current={trips:[...cached.filter(t=>!pendingIds.has(t.id)),...pending.map(p=>p.trip)],queue:pending};setTrips(state.current.trips);setLoading(false)}clearTimeout(startup);if(live&&!lastAttempt.current)void refresh()})}else void refresh();const wake=()=>{activity=Date.now();if(document.visibilityState==='visible'&&navigator.onLine&&Date.now()-lastAttempt.current>45000)void refresh()};const online=()=>{setOnline(true);void refresh()};const offline=()=>setOnline(false);const tick=()=>{if(navigator.onLine&&Date.now()-activity<180000&&Date.now()-lastAttempt.current>Math.min(300000,45000*2**Math.min(3,failures.current))&&document.visibilityState==='visible'&&!document.querySelector('dialog[open]'))void refresh()};window.addEventListener('online',online);window.addEventListener('offline',offline);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);window.addEventListener('pointerdown',wake);window.addEventListener('keydown',wake);const timer=setInterval(tick,15000);return()=>{live=false;clearInterval(timer);window.removeEventListener('online',online);window.removeEventListener('offline',offline);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake);window.removeEventListener('pointerdown',wake);window.removeEventListener('keydown',wake)}},[refresh,uid]);
 const clearCache=(forSignOut=false)=>{if(state.current.queue.length)return false;skipCache.current=true;signingOut.current=forSignOut;localStorage.removeItem(key(uid));void deleteSynced(uid);return true};
 const save=useCallback((trip:Trip)=>{const {trips,queue}=state.current;const next=trips.some(t=>t.id===trip.id)?trips.map(t=>t.id===trip.id?trip:t):[trip,...trips];update(next,enqueue(queue,trip));if(navigator.onLine)void refresh()},[refresh,update]);
 const discardPending=async()=>{if(!window.confirm('Discard all pending local changes? Export a JSON backup first if needed.'))return;try{const remote=await api<Trip[]>('/trips');update(remote,[]);setMessage('');setConflict(false);setOnline(true)}catch(e){setMessage((e as Error).message)}};
 const acceptJoined=(trip:Trip)=>{const {trips,queue}=state.current;if(!queue.some(p=>p.trip.id===trip.id))update([...trips.filter(t=>t.id!==trip.id),trip],queue)};
 const removePurged=(ids:string[])=>{const {trips,queue}=state.current;update(trips.filter(t=>!ids.includes(t.id)||queue.some(p=>p.trip.id===t.id)),queue)};
 return {clearCache,removePurged,trips,queue,loading,online,message,syncing,conflict,save,refresh,discardPending,acceptJoined};
}
