// Account-scoped, short-lived memory cache. Never serialize contact data.
export function createContactCache(fetchContacts,{ttl=25000,max=6,now=()=>Date.now()}={}){
 const entries=new Map();
 function peek(id){
  const entry=entries.get(id);
  return entry?.data&&entry.until>now()?entry.data:undefined;
 }
 function trim(protect){
  while(entries.size>max){
   const evict=[...entries].find(([k,v])=>k!==protect&&!v.pending);
   if(!evict)break;
   entries.delete(evict[0]);
  }
 }
 function load(id,{force=false}={}){
  const prior=entries.get(id);
  if(prior?.pending)return prior.pending;
  const cached=peek(id);
  if(cached&&!force){
   entries.delete(id);entries.set(id,prior);
   return Promise.resolve(cached);
  }
  const entry={data:undefined,until:0,pending:null};
  entries.delete(id);entries.set(id,entry);
  trim(id);
  entry.pending=Promise.resolve().then(()=>fetchContacts(id)).then(data=>{
   if(entries.get(id)===entry){entry.data=data;entry.until=now()+ttl;entry.pending=null;trim(id)}
   return data;
  },error=>{if(entries.get(id)===entry)entries.delete(id);throw error});
  return entry.pending;
 }
 return {peek,load,clear:()=>entries.clear(),retain:ids=>{const allowed=new Set(ids);for(const id of entries.keys())if(!allowed.has(id))entries.delete(id)}};
}
