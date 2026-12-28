import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {balances,money,totals,type Trip} from '../../shared/domain.mjs';
import {createContactCache,type ContactCache} from '../../shared/contact-cache.mjs';
import {api} from '../lib/api';
import type {Contact} from '../lib/member-tools';

const CacheContext=createContext<ContactCache<Contact[]>|null>(null);
const ContactsContext=createContext<{contacts:Contact[];error:string;loading:boolean}>({contacts:[],error:'',loading:false});
export const initials=(name:string)=>name.trim().split(/\s+/u).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toUpperCase()||'?';
export function ContactCacheProvider({children}:{children:ReactNode}){
 const [cache]=useState(()=>createContactCache((id:string)=>api<Contact[]>('/trips/'+encodeURIComponent(id)+'/contacts')));
 useEffect(()=>()=>cache.clear(),[cache]);
 return <CacheContext.Provider value={cache}>{children}</CacheContext.Provider>
}
export function useContactCache(){
 const cache=useContext(CacheContext);
 if(!cache)throw Error('Contact cache is not available');
 return cache;
}
export function useTripContacts(){return useContext(ContactsContext)}
export function AvatarProvider({trip,children,enabled=true,preview=false}:{trip:Trip;children:ReactNode;enabled?:boolean;preview?:boolean}){
 const cache=useContactCache(),[contacts,setContacts]=useState<Contact[]>(()=>cache.peek(trip.id)||[]),[error,setError]=useState(''),[loading,setLoading]=useState(()=>!cache.peek(trip.id));
 const previous=useRef({id:trip.id,rev:trip.rev});
 useEffect(()=>enabled&&!preview?cache.hold(trip.id):undefined,[cache,trip.id,enabled,preview]);
 useEffect(()=>{
  if(!enabled)return;
  let live=true;const changed=previous.current.id!==trip.id||previous.current.rev!==trip.rev;previous.current={id:trip.id,rev:trip.rev};
  const load=(force=false)=>{
   if(document.visibilityState!=='visible')return;
   const cached=cache.peek(trip.id);
   if(cached&&!force){setContacts(cached);setError('');setLoading(false);return}
   setLoading(!cached);
   cache.load(trip.id,{force}).then(c=>{if(live){setContacts(c);setError('');setLoading(false)}}).catch(e=>{if(live){setContacts([]);setError(e.message||'Unable to load members');setLoading(false)}})
  };
  load(changed);
  // Preview cards load only when near the viewport; no background polling on the homepage.
  const timer=preview?undefined:setInterval(()=>load(true),25000),visible=()=>{if(document.visibilityState==='visible')load()};
  document.addEventListener('visibilitychange',visible);window.addEventListener('online',visible);window.addEventListener('focus',visible);
  return()=>{live=false;if(timer!==undefined)clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('online',visible);window.removeEventListener('focus',visible)}
 },[cache,trip.id,trip.rev,enabled,preview]);
 return <ContactsContext.Provider value={{contacts,error,loading}}>{children}</ContactsContext.Provider>
}
function Photo({src,name,tag=false,lazy=false}:{src:string;name:string;tag?:boolean;lazy?:boolean}){
 const [loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false);
 if(failed)return null;
 return <><img className={'avatar-image'+(loaded?' is-loaded':'')} src={src} loading={lazy?"lazy":"eager"} decoding="async" referrerPolicy="no-referrer" alt="" onLoad={()=>setLoaded(true)} onError={()=>setFailed(true)}/>{tag&&loaded&&<span className="avatar-tag" aria-hidden="true">{initials(name)}</span>}</>
}
export function AvatarImage({name,photo,tag=false,lazy=false}:{name:string;photo?:string;tag?:boolean;lazy?:boolean}){
 return <><span className="avatar-fallback" aria-hidden="true">{initials(name)}</span>{photo&&<Photo key={photo} src={photo} name={name} tag={tag} lazy={lazy}/>}</>
}
export default function MemberAvatar({name,photo,displayName,showName=false,lazy=false,detail}:{name:string;photo?:string;displayName?:string;showName?:boolean;lazy?:boolean;detail?:string}){
 const {contacts}=useTripContacts(),c=contacts.find(c=>c.member===name),label=displayName||c?.name||name,src=photo||c?.photo;
 const [open,setOpen]=useState(false),[position,setPosition]=useState<{left:number;top:number;width:number;maxHeight:number}>();const anchor=useRef<HTMLButtonElement>(null);
 const place=()=>{const box=anchor.current?.getBoundingClientRect();if(!box)return;const width=Math.min(280,window.innerWidth-24),height=detail?178:48;const below=window.innerHeight-box.bottom-12;const top=below>=height?box.bottom+6:Math.max(12,box.top-height-6);setPosition({left:Math.max(12,Math.min(box.left,window.innerWidth-width-12)),top,width,maxHeight:Math.max(40,window.innerHeight-top-12)})};
 useEffect(()=>{if(!open||!detail)return;const close=()=>setOpen(false);const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('resize',close);window.addEventListener('scroll',close,true);document.addEventListener('keydown',key);return()=>{window.removeEventListener('resize',close);window.removeEventListener('scroll',close,true);document.removeEventListener('keydown',key)}},[open,detail]);
 const show=()=>{place();setOpen(true)};
 const content=<><strong>{label}{label!==name?' · '+name:''}</strong>{detail&&<div className="avatar-balance-lines">{detail.split(' · ').map((line,i)=><div key={i}>{line}</div>)}</div>}</>;
 return <span className="member-chip"><button ref={anchor} type="button" className="avatar avatar-initials" onClick={()=>{if(detail)show();else setOpen(v=>!v)}} onBlur={()=>setOpen(false)} onFocus={()=>{if(detail)show()}} onMouseEnter={()=>{if(detail)show()}} onMouseLeave={()=>{if(detail)setOpen(false)}} title={detail?undefined:label+(label!==name?' · '+name:'')} aria-label={'Member: '+label} aria-expanded={open}><AvatarImage name={label} photo={src} tag lazy={lazy}/></button>{showName&&<span className="screen-member-name">{label}</span>}<span className="print-member-name">{name}</span>{open&&(detail&&position?createPortal(<span className="avatar-tooltip avatar-balance-popup" role="status" style={position}>{content}</span>,anchor.current?.closest('dialog')||document.body):<span className="avatar-tooltip" role="status">{content}</span>)}</span>
}

// Full roster in both the homepage card and the detail header; no arbitrary slice.
export function MemberRoster({members,preview=false,trip}:{members:string[];preview?:boolean;trip?:Trip}){
 const b=trip?balances(trip):{},shares=trip?totals(trip).byMember:{};
 return <div className={'member-roster'+(preview?' member-roster-preview':'')} aria-label={members.length+' travellers'}>
  <small className="traveller-count">{members.length} traveller{members.length===1?'':'s'}</small>
  <div className="avatar-line" aria-label="Traveller profiles">{members.map(m=><MemberAvatar key={m} name={m} lazy={preview} detail={trip?((b[m]||0)<0?"To pay: "+money(-b[m],trip.currency):(b[m]||0)>0?"To receive: "+money(b[m],trip.currency):"Settled")+" · Expense share: "+money(shares[m]||0,trip.currency)+" · Confirmed transfers sent: "+money(trip.payments.filter(p=>p.confirmed&&!p.deleted&&p.from===m).reduce((n,p)=>n+p.amount,0),trip.currency)+" · Received: "+money(trip.payments.filter(p=>p.confirmed&&!p.deleted&&p.to===m).reduce((n,p)=>n+p.amount,0),trip.currency):undefined}/>)}</div>
 </div>
}
