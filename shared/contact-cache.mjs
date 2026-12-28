// Account-scoped, short-lived memory cache. Never serialize contact data.
export function createContactCache(fetchContacts,{ttl=25000,max=6,now=()=>Date.now()}={}){
 const entries=new Map(),holds=new Map();
 function peek(id){
  const entry=entries.get(id);
  if(!entry?.data||entry.until<=now())return undefined;
  // A displayed cached record is a real access, not just a network load.
  entries.delete(id);entries.set(id,entry);return entry.data;
 }
 function trim(protect){
  while(entries.size>max){
   const evict=[...entries].find(([k,v])=>k!==protect&&!v.pending&&!holds.has(k));
   if(!evict)break;
   entries.delete(evict[0]);
  }
 }
 function load(id,{force=false}={}){
  const prior=entries.get(id);
  if(prior?.pending)return prior.pending;
  const cached=peek(id);
  if(cached&&!force){
   return Promise.resolve(cached);
  }
  const entry={data:undefined,until:0,pending:null};
  entries.delete(id);entries.set(id,entry);
  trim(id);
  entry.pending=Promise.resolve().then(()=>fetchContacts(id)).then(data=>{
   if(entries.get(id)===entry){entry.data=data;entry.until=now()+ttl;entry.pending=null;trim()}
   return data;
  },error=>{if(entries.get(id)===entry)entries.delete(id);throw error});
  return entry.pending;
 }
 // Keep the open trip warm while background card requests finish. TTL and
 // explicit revocation still apply; a hold only protects against LRU eviction.
 function hold(id){
  holds.set(id,(holds.get(id)||0)+1);
  let released=false;
  return ()=>{if(released)return;released=true;const n=(holds.get(id)||0)-1;if(n>0)holds.set(id,n);else holds.delete(id);trim()};
 }
 return {peek,load,hold,clear:()=>entries.clear(),retain:ids=>{const allowed=new Set(ids);for(const id of entries.keys())if(!allowed.has(id))entries.delete(id)}};
}
