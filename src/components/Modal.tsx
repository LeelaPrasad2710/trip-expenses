import {useEffect,useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';
export default function Modal({title,children,close,wide=false}:{title:string;children:ReactNode;close:()=>void;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;el?.showModal();return()=>el?.close()},[]);
 return <dialog ref={ref} className={wide?'modal wide':'modal'} onCancel={e=>{e.preventDefault();close()}} aria-label={title}><div className="modal-top"><h2>{title}</h2><button className="icon-button" title="Close" aria-label="Close" onClick={close}><X size={21}/></button></div><div className="modal-body">{children}</div></dialog>
}
