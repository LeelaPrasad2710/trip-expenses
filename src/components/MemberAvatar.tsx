import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import type {Trip} from '../../shared/domain.mjs';
import {api} from '../lib/api';
import type {Contact} from '../lib/member-tools';
const Context=createContext<Contact[]>([]);
export const initials=(name:string)=>name.trim().split(/\s+/u).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toUpperCase()||'?';
export function AvatarProvider({trip,children}:{trip:Trip;children:ReactNode}){
 const [contacts,setContacts]=useState<Contact[]>([]);
 useEffect(()=>{let live=true;const load=()=>{if(document.visibilityState!=='visible')return;api<Contact[]>('/trips/'+encodeURIComponent(trip.id)+'/contacts').then(c=>{if(live)setContacts(c)}).catch(()=>{if(live)setContacts([])})};load();const timer=setInterval(load,25000);return()=>{live=false;clearInterval(timer)}},[trip.id,trip.rev]);
 return <Context.Provider value={contacts}>{children}</Context.Provider>
}
export default function MemberAvatar({name,photo,displayName,showName=false}:{name:string;photo?:string;displayName?:string;showName?:boolean}){
 const c=useContext(Context).find(c=>c.member===name),label=displayName||c?.name||name,src=photo||c?.photo;
 const [failed,setFailed]=useState(false),[open,setOpen]=useState(false);
 useEffect(()=>{setFailed(false)},[src]);
 return <span className="member-chip"><button type="button" className="avatar avatar-initials" onClick={()=>setOpen(v=>!v)} onBlur={()=>setOpen(false)} title={label+(label!==name?' · '+name:'')} aria-label={'Member: '+label} aria-expanded={open}>{src&&!failed?<><img src={src} loading="lazy" referrerPolicy="no-referrer" alt="" onError={()=>setFailed(true)}/><small className="avatar-tag">{initials(label)}</small></>:initials(label)}</button>{showName&&<span className="screen-member-name">{label}</span>}<span className="print-member-name">{name}</span>{open&&<span className="avatar-tooltip" role="status">{label}{label!==name?' · '+name:''}</span>}</span>
}
