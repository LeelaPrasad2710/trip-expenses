import {useEffect,useState} from 'react';
import {Download,FileText,Shield,Trash2,Upload} from 'lucide-react';
import {api} from '../lib/api';
type Doc={id:string;name:string;type:string;size:number;createdAt:string};
type Result={documents:Doc[];max?:number;maxBytes?:number;demo?:boolean};
export default function ProfileDocuments({demo}:{demo:boolean}){
 const [docs,setDocs]=useState<Doc[]>([]),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let live=true;api<Result>('/profile/documents').then(r=>{if(live){setDocs(r.documents);setLoaded(true)}}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[]);
 const action=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');try{await fn()}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const upload=(file:File)=>action(async()=>{
  if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>2*1024*1024)throw Error('Choose a PDF, JPG, PNG or WebP file no larger than 2 MB.');
  const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Unable to read file'));reader.readAsDataURL(file)});
  const result=await api<Result>('/profile/documents','POST',{name:file.name,type:file.type,data});setDocs(result.documents);
 });
 const download=(doc:Doc)=>action(async()=>{
  const result=await api<Doc&{data:string}>('/profile/documents/'+encodeURIComponent(doc.id));
  const bytes=Uint8Array.from(atob(result.data),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:result.type}));
  const a=document.createElement('a');a.href=url;a.download=result.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
 });
 const remove=(doc:Doc)=>{if(confirm('Delete this private document permanently from your account?'))void action(async()=>{const r=await api<Result>('/profile/documents/'+encodeURIComponent(doc.id),'POST',{action:'delete',confirm:true});setDocs(r.documents)})};
 return <section className="panel profile-documents"><div className="section-line"><h3><Shield size={18}/> Private documents</h3><strong>{docs.length}/3</strong></div><p>Save up to 3 documents (PDF, JPG, PNG or WebP; 2 MB each). Only your signed-in account can access or download them. They are not shared with trip members.</p><p className="muted">{demo?'Use dummy documents in the local demo, not real ID documents.':'Use masked Aadhaar or other redacted ID copies where possible. Keep a separate copy of important documents.'}</p>
 <label className={'button secondary upload'+(!loaded||busy||docs.length>=3?' disabled':'')}><Upload size={16}/>Upload document<input aria-label="Upload private document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={!loaded||busy||docs.length>=3} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(f)}}/></label>
 {!docs.length&&loaded&&<p>No private documents yet.</p>}{docs.map(doc=><div className="private-document-row" key={doc.id}><FileText size={20}/><div><strong>{doc.name}</strong><small>{Math.ceil(doc.size/1024)} KB · {new Date(doc.createdAt).toLocaleDateString('en-IN')}</small></div><button className="icon-button" aria-label={'Download '+doc.name} title={'Download '+doc.name} disabled={busy} onClick={()=>void download(doc)}><Download size={18}/></button><button className="icon-button danger" aria-label={'Delete '+doc.name} title={'Delete '+doc.name} disabled={busy} onClick={()=>remove(doc)}><Trash2 size={18}/></button></div>)}
 {error&&<p role="alert" className="notice error">{error}</p>}{!loaded&&!error&&<small>Loading private documents…</small>}</section>
}
