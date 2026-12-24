import {useState} from 'react';
import {Trash2} from 'lucide-react';
import type {Trip} from '../../shared/domain.mjs';
import {api} from '../lib/api';
import Modal from './Modal';
export default function RecycleBin({trips,save,open,disabled,onRemoved}:{trips:Trip[];save:(t:Trip)=>void;open:(id:string)=>void;disabled:boolean;onRemoved:(ids:string[])=>void}){
 const [target,setTarget]=useState<Trip|'all'|null>(null),[confirmText,setConfirmText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const owned=trips.filter(t=>t.role==='owner'||!t.role);
 const clear=async()=>{if(!target||confirmText!=='DELETE')return;setBusy(true);try{const r=await api<{removed:string[]}>(target==='all'?'/recycle-bin/empty':'/trips/'+encodeURIComponent(target.id)+'/purge','POST',{confirm:confirmText});onRemoved(r.removed);setTarget(null);setConfirmText('');setError('')}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <section className="panel"><div className="panel-heading"><div><h2>Deleted trips</h2><p>Restore trips or permanently remove trips you own.</p></div><button className="button danger" disabled={disabled||!owned.length||busy} onClick={()=>{setTarget('all');setConfirmText('');setError('')}}><Trash2 size={16}/>Empty recycle bin</button></div>
 {disabled&&<p className="muted">Sync pending changes before permanent deletion.</p>}
 {trips.map(t=><div className="person-row" key={t.id}><div className="grow"><b>{t.name}</b><small className="block">{t.location}{t.deletedAt?' · Deleted '+new Date(t.deletedAt).toLocaleDateString('en-IN'):''}</small></div><button className="button secondary" onClick={()=>open(t.id)}>View</button>{(t.role==='owner'||!t.role)&&<><button className="button primary" disabled={disabled} onClick={()=>save({...t,deleted:false})}>Restore</button><button className="button danger small" disabled={disabled||busy} onClick={()=>{setTarget(t);setConfirmText('');setError('')}}>Delete forever</button></>}</div>)}
 {!trips.length&&<div className="empty"><Trash2 size={30}/><h3>Recycle bin is empty</h3></div>}
 {target&&<Modal title="Permanent deletion" close={()=>{if(!busy)setTarget(null)}}><p>This permanently removes {target==='all'?owned.length+' deleted trip(s) you own':target.name} from the active database, including their expenses and access links. Export any required backup before proceeding.</p><label>Type DELETE to confirm<input value={confirmText} onChange={e=>setConfirmText(e.target.value)} autoComplete="off"/></label>{error&&<div className="notice error" role="alert">{error}</div>}<div className="modal-actions"><button className="button secondary" disabled={busy} onClick={()=>setTarget(null)}>Cancel</button><button className="button danger" disabled={busy||confirmText!=='DELETE'} onClick={()=>void clear()}>{busy?'Deleting…':'Delete permanently'}</button></div></Modal>}</section>;
}
