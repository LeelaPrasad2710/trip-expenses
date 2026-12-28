import type {Trip,Payment} from '../../shared/domain.mjs';
import {download} from './reports';
import {cloud} from './auth';
import {paymentUrl} from '../../shared/trip-extras.mjs';
import {upiPaymentPage,upiShareDetails} from '../../shared/upi-payment.mjs';
import {money} from '../../shared/domain.mjs';
export type Mode='hybrid'|'centralized'|'individual';
export type Route={from:string;to:string;amount:number};
export type Request=Route&{id:string;paid:number;submitted:number;remaining:number;available:number;status:string;lastPaidDate?:string;canSubmit:boolean};
export type Round={id:string;type:'advance'|'final'|'balance';title:string;due:string;createdAt:string;createdBy:string;closedAt?:string;stale:boolean;requests:Request[]};
export type Tx=Route&{batchId?:string;batchTotal?:number;actualPayer?:string;id:string;requestId?:string;kind:'advance'|'settlement'|'refund';date:string;method:string;status:'submitted'|'confirmed'|'rejected'|'corrected';reference?:string;submittedAt:string;submittedBy:string;reviewedAt?:string;reviewedBy?:string;reason?:string;hasProof:boolean;canReadProof:boolean;canReview:boolean;canCorrect?:boolean;correctedAt?:string;correctedBy?:string};
export type Legacy=Payment&{hasProof:boolean;canReadProof:boolean;canReview:boolean;canSubmitProof:boolean;fundLink?:{kind:string;paymentId?:string}};
export type MemberBalance={member:string;budget:number;share:number;paid:number;advancePaid:number;advanceReceived:number;sent:number;received:number;balance:number;settlementStatus:string};
export type Center={rev:number;mode:Mode;handler:string;self:string|null;manager:boolean;writable:boolean;fingerprint:string;balances:MemberBalance[];suggestions:Route[];rounds:Round[];transactions:Tx[];legacyFunds:Legacy[];legacyPayments:Legacy[];pendingCount:number;unreviewedLegacy:number;settled:boolean;spent:number;proofLimit:number};
export const paymentPage=(tripId:string,roundId?:string)=>paymentUrl(tripId,roundId,location.origin,cloud,import.meta.env.VITE_PUBLIC_APP_ORIGIN);
export const livePaymentTracking=cloud;
export const demoPaymentNotice=cloud?'':'DEMO / TEST DATA — do not make a real payment.\n\n';
export function payableLink(trip:Trip,to:string,amount:number,upi?:string){
 return upiShareDetails(upi,to,amount,trip.name,trip.currency)?.link||'';
}
export function paymentWebLink(trip:Trip,to:string,amount:number,upi?:string){
 if(!upi||!payableLink(trip,to,amount,upi))return '';
 try{return upiPaymentPage(new URL(paymentPage(trip.id)).origin,upi,to,amount)}catch{return ''}
}
export function paymentInstructions(trip:Trip,to:string,amount:number,upi?:string){
 return upiShareDetails(upi,to,amount,trip.name,trip.currency)?.text||'Pay '+money(amount,trip.currency)+' to '+to+' directly. '+(trip.currency==='INR'?'The recipient has not shared a usable UPI ID.':'UPI is available for INR only.');
}
export const dateTime=(s:string)=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
export const txName=(kind:Tx['kind'])=>kind==='advance'?'Advance':kind==='refund'?'Refund / reimbursement':'Settlement';
const values=(s:Center,t:Trip,member?:string)=>{
 const final=s.rounds.find(r=>r.type==='final'&&!r.closedAt&&!r.stale);const outstanding=final?final.requests.filter(p=>p.available>0).map(p=>({...p,amount:p.available})):s.suggestions;
 const involving=(p:Route)=>!member||p.from===member||p.to===member;
 return [
 {name:'Trip summary',rows:[{Trip:t.name,Currency:t.currency,Scope:member||'Entire trip',Budget:t.budget/100,Expenses:s.spent/100,Remaining:(t.budget-s.spent)/100,'Unverified receipts':s.pendingCount,'Net balances cleared':s.settled?'Yes':'No'}]},
 {name:'Member balances',rows:s.balances.filter(m=>!member||m.member===member).map(m=>({Member:m.member,Currency:t.currency,Estimated:m.budget/100,'Actual share':m.share/100,'Direct expenses':m.paid/100,'Advance sent':m.advancePaid/100,'Advance received':m.advanceReceived/100,'All transfers sent':m.sent/100,'All transfers received':m.received/100,'Net receivable (+) / payable (-)':m.balance/100,Status:m.settlementStatus}))},
 {name:'Requests',rows:s.rounds.flatMap(r=>r.requests.filter(involving).map(p=>({Round:r.title,Type:r.type,Due:r.due,From:p.from,To:p.to,Requested:p.amount/100,Confirmed:p.paid/100,Submitted:p.submitted/100,Remaining:p.remaining/100,Status:p.status})))},
 {name:'Payment history',rows:[...s.transactions.filter(involving).map(p=>({Date:p.date,Type:txName(p.kind),From:p.from,To:p.to,Amount:p.amount/100,Method:p.method,Status:p.status,'Combined transfer':p.batchId||'','Actual payer':p.actualPayer||p.from,Submitted:p.submittedBy,Reviewed:p.reviewedBy||''})),...s.legacyPayments.filter(involving).map(p=>({Date:p.date,Type:'Legacy settlement',From:p.from,To:p.to,Amount:p.amount/100,Method:'',Status:p.deleted?'Rejected / deleted':p.confirmed?'Confirmed':'Pending',Submitted:'',Reviewed:''})),...s.legacyFunds.filter(involving).map(p=>({Date:p.date,Type:'Legacy contribution (not an extra transfer)',From:p.from,To:p.to,Amount:p.amount/100,Method:'',Status:p.fundLink?.kind||'Awaiting reconciliation',Submitted:'',Reviewed:''}))]},
 {name:'Suggested transfers',rows:outstanding.filter(involving).map(p=>({From:p.from,To:p.to,Amount:p.amount/100,Currency:t.currency}))}];
};
export async function paymentExport(s:Center,t:Trip,format:'xlsx'|'pdf'|'csv',member?:string){
 const sheets=values(s,t,member);
 if(format==='csv'){const quote=(v:unknown)=>{let x=String(v??'');if(typeof v!=='number'&&/^[=+@-]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"'};const content=sheets.map(sheet=>{const keys=Object.keys(sheet.rows[0]||{Message:''});return [quote(sheet.name),keys.map(quote).join(','),...sheet.rows.map(row=>keys.map(k=>quote((row as Record<string,unknown>)[k])).join(','))].join('\n')}).join('\n\n');download('member-payments.csv','\uFEFF'+content,'text/csv;charset=utf-8');return}
 if(format==='xlsx'){const {workbook}=await import('./xlsx');const data=workbook(sheets);download(member?'member-payments.xlsx':'trip-payments.xlsx',new Blob([data as unknown as ArrayBuffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));return}
 const [{jsPDF},{default:autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')]);const doc=new jsPDF({orientation:'landscape'});
 sheets.forEach((sheet,i)=>{if(i)doc.addPage();doc.setFontSize(17);doc.text((t.name+' - '+sheet.name).slice(0,90),12,14);doc.setFontSize(10);doc.text(t.currency+' | '+(member||'All travellers')+' | Confirmed transfers only in balances',12,21);
  const keys=Object.keys(sheet.rows[0]||{Message:''});autoTable(doc,{startY:26,head:[keys],body:sheet.rows.length?sheet.rows.map(row=>keys.map(k=>String((row as Record<string,unknown>)[k]??''))):[['No records']],headStyles:{fillColor:[22,62,54]},styles:{fontSize:8,overflow:'linebreak'}})});
 doc.save(member?'member-payments.pdf':'trip-payments.pdf');
}
