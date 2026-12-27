import type {Trip} from '../../shared/domain.mjs';
/* IndexedDB holds only last synced trip snapshots; the write queue remains in
   synchronous account-specific browser storage until acknowledged by the server. */
let dbPromise:Promise<IDBDatabase>|undefined;
function db(){
 if(!dbPromise)dbPromise=new Promise<IDBDatabase>((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(Error('IndexedDB is not available'));return}
  const request=indexedDB.open('tripledger-offline-v1',1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('synced'))request.result.createObjectStore('synced')};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('Offline cache is unavailable'));
 }).catch(e=>{dbPromise=undefined;throw e});
 return dbPromise;
}
async function access<T>(mode:IDBTransactionMode,fn:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const database=await db();
 return new Promise((resolve,reject)=>{let result:T;const tx=database.transaction('synced',mode),request=fn(tx.objectStore('synced'));request.onsuccess=()=>{result=request.result};tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error||Error('Offline cache transaction cancelled'));tx.onerror=()=>reject(tx.error||Error('Offline cache failed'))})
}
export async function readSynced(uid:string):Promise<Trip[]|null>{try{const result=await access('readonly',s=>s.get(uid));return Array.isArray(result?.trips)?result.trips:null}catch{return null}}
export async function writeSynced(uid:string,trips:Trip[]):Promise<boolean>{try{await access('readwrite',s=>s.put({trips,savedAt:Date.now()},uid));return true}catch{return false}}
export async function deleteSynced(uid:string):Promise<boolean>{try{await access('readwrite',s=>s.delete(uid));return true}catch{return false}}
