import {useCallback,useEffect,useRef,useState} from 'react';
import {Check,Copy,RefreshCw,Share2,UserPlus,Users} from 'lucide-react';
import type {Trip} from '../../shared/domain.mjs';
import {api} from '../lib/api';
import GroupInvitations,{type GroupState} from './GroupInvitations';
import MemberAvatar from './MemberAvatar';

type Role='owner'|'admin'|'contributor'|'viewer';
type Account={uid:string;name:string;photo?:string;member?:string;role:Role;joinedAt?:string};
type Invitation={id:string;role:Role;mode:'new'|'existing'|'access'|'group';member?:string;expires:number|null;createdAt?:number};
type Sharing=GroupState & {accounts:Account[]};
const roleLabel:Record<Role,string>={owner:'Owner',admin:'Admin',contributor:'Can add expenses',viewer:'Can only view'};
const inviteLabel=(i:Invitation)=>i.mode==='existing'?i.member:i.mode==='new'?'New traveller (auto-add)':'Access only';
function Avatar({account,name}:{account?:Account;name:string}){return <MemberAvatar name={name} displayName={account?.name} photo={account?.photo}/>}


export default function TripSharing({trip,uid}:{trip:Trip;uid:string}){
 const [role,setRole]=useState<Exclude<Role,'owner'>>('contributor');
 const [target,setTarget]=useState(trip.archived||trip.completed||trip.deleted?'access':'new');
 const [data,setData]=useState<Sharing|null>(null);
 const [invite,setInvite]=useState<{id:string;url:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const base='/trips/'+encodeURIComponent(trip.id);
 const request=useRef(0);
 const refresh=useCallback(async()=>{const number=++request.current;try{const next=await api<Sharing>(base+'/sharing');if(number!==request.current)return;setData(next);setInvite(old=>old&&next.invitations.some(i=>i.id===old.id)?old:null);setError('')}catch(e){if(number===request.current)setError((e as Error).message)}},[base]);
 useEffect(()=>{void refresh();const wake=()=>{if(document.visibilityState==='visible')void refresh()};window.addEventListener("focus",wake);return()=>window.removeEventListener("focus",wake)},[refresh]);
 const closed=trip.archived||trip.completed||trip.deleted;
 const options=trip.members.filter(m=>!data?.accounts.some(a=>a.member===m)&&!data?.invitations.some(i=>i.mode==='existing'&&i.member===m));
 const availableTarget=target.startsWith('existing:')?options.includes(target.slice(9)):target!=='new'||!closed;
 const action=async(fn:()=>Promise<unknown>,message:string)=>{setBusy(true);setError('');setNotice('');try{await fn();setNotice(message);await refresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const create=()=>action(async()=>{
  const mode=target.startsWith('existing:')?'existing':target;
  const r=await api<{id:string;token:string}>(base+'/invite','POST',{role,mode,...(mode==='existing'?{member:target.slice(9)}:{})});
  setInvite({id:r.id,url:window.location.origin+'/?invite='+encodeURIComponent(r.token)});
  if(mode==='existing')setTarget(closed?'access':'new');
 },'Invitation ready to share. Each link is for one person.');
 const copy=async()=>{if(!invite)return;try{await navigator.clipboard.writeText(invite.url);setNotice('Invitation link copied.')}catch{setNotice('Select and copy the invitation link manually.')}};
 return <section className="panel sharing-panel">
  <div className="panel-heading"><div><h3>Invite travellers</h3><p>Share one group link, or choose an existing traveller for a personal invitation.</p></div><button className="button secondary small" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={15}/>Refresh</button></div>
  {uid==='local-demo'&&<p className="muted">Local demo uses one account. Share links between real accounts on the live website.</p>}
  <GroupInvitations trip={trip} uid={uid} data={data} refresh={refresh}/><h3>Individual invitation (optional)</h3><div className="form-grid">
    <label>Invitation role<select value={role} onChange={e=>{const next=e.target.value as Exclude<Role,'owner'>;setRole(next);setTarget(next==='viewer'||closed?'access':'new')}}><option value="contributor">Contributor — add own expenses</option><option value="viewer">Can only view</option><option value="admin">Admin — manage trip</option></select></label>
    <label>Traveller to invite<select value={target} onChange={e=>setTarget(e.target.value)}><option value="new" disabled={closed}>Add automatically on joining</option><option value="access">Access only — no expense member</option>{options.map(m=><option key={m} value={'existing:'+m}>Link existing: {m}</option>)}</select></label>
  </div>
  <p className="muted">{target==='new'?'Adds the saved profile nickname, Google name or chosen nickname to future expense splits. Existing names must be linked explicitly.':target==='access'?'Grants trip access without adding anyone to the expense-splitting list.':'Connects the signed-in person to the selected historical traveller without changing their prior expenses.'}</p>
  <button className="button primary" disabled={busy||!data||!availableTarget||trip.deleted} onClick={()=>void create()}><UserPlus size={17}/>Create link</button>
  {invite&&<div className="sharing-link"><label>Invitation link<input aria-label="Invitation link" readOnly value={invite.url} onFocus={e=>e.target.select()}/></label><div className="inline wrap"><button className="button secondary" onClick={()=>void copy()}><Copy size={16}/>Copy link</button><button className="button secondary" onClick={()=>window.open('https://wa.me/?text='+encodeURIComponent('Join '+trip.name+' on TripLedger:\n'+invite.url),'_blank','noopener,noreferrer')}><Share2 size={16}/>WhatsApp</button></div></div>}
  {error&&<div className="notice error" role="alert">{error}</div>}
  {notice&&<div className="notice" role="status">{notice}</div>}
  <h3>Travellers <span className="muted">({trip.members.length})</span></h3>
  {!data?<p className="muted">Loading invitation status…</p>:trip.members.map(m=>{
   const a=data.accounts.find(a=>a.member===m);
   const pending=data.invitations.some(i=>i.mode==='existing'&&i.member===m);
   return <div className="person-row sharing-person" key={m}><Avatar account={a} name={m}/><div className="grow"><strong>{m}</strong><small>{a?'Joined · '+(a.uid===uid?'You':a.name)+' · '+roleLabel[a.role]:pending?'Invitation pending':'Added by name — account not linked'}</small></div><span className={'sharing-status '+(a?'joined':pending?'pending':'manual')}>{a?<Check size={13}/>:null}{a?'Joined':pending?'Pending':'Manual'}</span></div>
  })}
  {data&&<><h3>Pending invitations <span className="muted">({data.invitations.filter(i=>i.mode!=='group').length})</span></h3>
   {!data.invitations.some(i=>i.mode!=='group')&&<p className="muted">No pending invitations.</p>}
   {data.invitations.filter(i=>i.mode!=='group').map(i=><div className="person-row sharing-person" key={i.id}><div className="grow"><strong>{inviteLabel(i)}</strong><small>{roleLabel[i.role]} · Expires {new Date(i.expires||0).toLocaleDateString('en-IN')}</small></div><button className="button secondary small" disabled={busy} onClick={()=>{if(confirm('Revoke this unused invitation link?'))void action(()=>api(base+'/invite','POST',{revokeId:i.id}),'Invitation revoked.')}}>Revoke link</button></div>)}
   <h3>Account access <span className="muted">({data.accounts.length})</span></h3>
   {data.accounts.map(a=><div className="person-row sharing-person" key={a.uid}><Avatar account={a} name={a.name}/><div className="grow"><strong>{a.uid===uid?'You · '+a.name:a.name}</strong><small>{roleLabel[a.role]} · {a.member?'Traveller: '+a.member:'Access only / unlinked'}</small></div>{a.uid!==uid&&<button className="button secondary small" disabled={busy} onClick={()=>{if(confirm('Remove this person’s account access? Their traveller name and past expenses will be kept.'))void action(()=>api(base+'/access','POST',{uid:a.uid,role:null}),'Access revoked. Historical expenses retained.')}}>Revoke access</button>}</div>)}
  </>}
  <div className="muted small"><Users size={15}/> Manual travellers can be added in Edit trip. A joined account cannot be renamed or removed from the traveller list until access is revoked.</div>
 </section>;
}
