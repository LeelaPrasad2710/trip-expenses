import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {activeExpenses,allocate,balances,coupleRoutes,today,totals,validateTrip,methods} from '../shared/domain.mjs';
import {own,isManager,fail} from './workspace-features.mjs';

const prefix='pc-';
const setLink=(s,id,value)=>Object.defineProperty(s.fundLinks,id,{value,writable:true,enumerable:true,configurable:true});
const maxAmount=1000000000000;
const maxProof=200000,maxProofTotal=6000000;
const hash=value=>createHash('sha256').update(value).digest('hex');
const transferMethods=[...methods,'Old credit offset'];
const modes=['hybrid','centralized','individual'];
const dateOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validAmount=v=>Number.isSafeInteger(v)&&v>0&&v<=maxAmount;
const now=()=>new Date().toISOString();
const self=(r,u)=>own(r.accounts,u.uid)?.member;
const state=r=>r.paymentCenter||{mode:'hybrid',rounds:[],transactions:[],fundLinks:{},ops:[]};
const referenceKey=v=>typeof v==='string'?v.normalize('NFKC').replace(/\s+/g,'').toUpperCase():'';
const canRead=(r,u)=>{if(!r||!own(r.acl,u.uid)||r.trip.deleted)fail(404,'Trip not found')};
const write=(r,u)=>{canRead(r,u);if(own(r.acl,u.uid)==='viewer'||r.trip.archived)fail(403,'This trip is read-only')};
const manager=(r,u)=>{if(!isManager(r,u.uid))fail(403,'Only the trip owner or admin can manage payment requests')};
const participant=(r,name)=>typeof name==='string'&&r.trip.members.includes(name);
const routeOk=(r,p)=>p&&participant(r,p.from)&&participant(r,p.to)&&p.from!==p.to&&validAmount(p.amount);
const pairKey=p=>JSON.stringify([p.from,p.to]);
const confirmed=p=>p.confirmed&&!p.deleted;
const pending=p=>!p.confirmed&&!p.deleted;
const proofAccess=(r,u,p)=>isManager(r,u.uid)||self(r,u)===p.from||self(r,u)===p.to;
const proofValid=v=>typeof v==='string'&&v.length<=maxProof&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
const recordById=(s,id)=>s.transactions.find(p=>p.id===id);
const canApprove=(r,u,p)=>isManager(r,u.uid)||self(r,u)===p.to;
const revise=(r,u,message)=>{r.trip.rev++;r.trip.logs=[...(r.trip.logs||[]),{id:randomUUID(),action:message,by:u.name,time:now()}].slice(-2000);validateTrip(r.trip);return r};
const requestList=s=>s.rounds.flatMap(round=>round.requests.map(q=>({round,q})));
const findRequest=(s,id)=>requestList(s).find(x=>x.q.id===id);
const collected=(s,id,status)=>s.transactions.filter(p=>p.requestId===id&&p.status===status).reduce((n,p)=>n+p.amount,0);
const activeFinal=s=>s.rounds.find(q=>q.type==='final'&&!q.closedAt);
const pendingCount=s=>s.transactions.filter(p=>p.status==='submitted').length;
const moneyIn=(p,m)=>p.to===m?p.amount:0;
const moneyOut=(p,m)=>p.from===m?p.amount:0;

export function budgetTargets(r){
 const t=r.trip,roster=t.members.filter(m=>{const d=own(r.memberDates,m)||{from:t.start,left:''};return d.from<=t.end&&(!d.left||(d.left>t.start&&d.left>d.from))});
 return roster.length?allocate(t.budget,Object.fromEntries(roster.map(m=>[m,1]))):{};
}
export function memberBalances(r){
 const t=r.trip,s=state(r),b=balances(t),shares=totals(t).byMember,targets=budgetTargets(r);
 const paid=Object.fromEntries(t.members.map(m=>[m,0]));
 for(const e of activeExpenses(t))for(const [m,v] of Object.entries(e.paid))paid[m]+=(e.kind==='refund'?-1:1)*v;
 const tx=s.transactions.filter(p=>p.status==='confirmed'), advances=[...tx.filter(p=>p.kind==='advance'),...t.funds.filter(p=>p.from!==t.handler&&own(s.fundLinks,p.id)?.kind==='linked'&&!tx.some(x=>x.kind==='advance'&&prefix+x.id===own(s.fundLinks,p.id).paymentId))];
 const payments=t.payments.filter(confirmed);
 return t.members.map(member=>({
  member,budget:own(targets,member)??0,share:own(shares,member)??0,paid:paid[member],
  advancePaid:advances.reduce((n,p)=>n+moneyOut(p,member),0),advanceReceived:advances.reduce((n,p)=>n+moneyIn(p,member),0),
  sent:payments.reduce((n,p)=>n+moneyOut(p,member),0),received:payments.reduce((n,p)=>n+moneyIn(p,member),0),
  balance:b[member]||0,settlementStatus:!b[member]?'Settled':payments.some(p=>p.from===member||p.to===member)?'Partially settled':'Unsettled'
 }));
}
function stableMap(m){return Object.entries(m).sort(([a],[b])=>a.localeCompare(b))}
export function basis(r){
 const t=r.trip;
 return hash(JSON.stringify({currency:t.currency,handler:t.handler,mode:state(r).mode,members:t.members,...((r.coordination?.records||[]).some(x=>x.kind==='couples')?{couples:r.coordination.records.filter(x=>x.kind==='couples').map(x=>x.members)}:{}),
  expenses:activeExpenses(t).map(e=>[e.id,e.kind,e.amount,stableMap(e.paid),stableMap(e.split)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),
  payments:t.payments.filter(confirmed).map(p=>[p.id,p.from,p.to,p.amount]).sort((a,b)=>a[0].localeCompare(b[0]))}));
}
export function settlementRoutes(r){
 const b=balances(r.trip),h=r.trip.handler;
 if(Object.values(b).some(v=>!Number.isSafeInteger(v))||Object.values(b).reduce((n,v)=>n+v,0)!==0)fail(422,'Balances exceed safe range or do not reconcile');
 return coupleRoutes(b,(r.coordination?.records||[]).filter(x=>x.kind==='couples'),state(r).mode==='centralized'?h:undefined);
}
export function validateRoutes(r,routes){
 if(!Array.isArray(routes)||routes.length>200||routes.some(p=>!routeOk(r,p))||new Set(routes.map(pairKey)).size!==routes.length)fail(422,'Use unique transfers between different trip members with valid positive amounts');
 const b=balances(r.trip);
 const expected=Object.fromEntries(r.trip.members.map(m=>[m,0]));
 // Reject cycles: no unnecessary round-trip transfers. A coordinator may be an intermediary.
 const edges=new Map(r.trip.members.map(m=>[m,[]]));
 for(const p of routes){expected[p.from]+=p.amount;expected[p.to]-=p.amount;edges.get(p.from).push(p.to)}
 const seen=new Set(),visiting=new Set();
 function visit(m){if(visiting.has(m))fail(422,'Circular settlement routes are not allowed');if(seen.has(m))return;visiting.add(m);for(const n of edges.get(m))visit(n);visiting.delete(m);seen.add(m)}
 for(const m of r.trip.members)visit(m);
 if(r.trip.members.some(m=>!Number.isSafeInteger(expected[m])||expected[m]!==-b[m]))fail(422,'Transfers must settle every member’s exact current balance');
 return routes.map(p=>({from:p.from,to:p.to,amount:p.amount}));
}
function stale(r,round){return ['final','balance'].includes(round.type)&&round.basis!==basis(r)}
function requestView(r,u,s,round,q,isStale){
 const paid=collected(s,q.id,'confirmed'),submitted=collected(s,q.id,'submitted');
 const rejected=s.transactions.some(p=>p.requestId===q.id&&p.status==='rejected');const lastPaidDate=s.transactions.filter(p=>p.requestId===q.id&&p.status==='confirmed').map(p=>p.date).sort().at(-1);
 const remaining=Math.max(0,q.amount-paid),available=Math.max(0,remaining-submitted);
 return {...q,paid,submitted,remaining,available,lastPaidDate,status:remaining===0?'Confirmed':round.closedAt?'Closed':isStale?'Needs review':submitted?'Submitted':paid?'Partially paid':rejected?'Rejected':'Pending',
  canSubmit:!round.closedAt&&!isStale&&available>0&&(isManager(r,u.uid)||self(r,u)===q.from)&&own(r.acl,u.uid)!=='viewer'&&!r.trip.archived};
}
function transactionView(r,u,p){
 const {proof,reference,proofHash,actorUid,reason,...visible}=p;
 return {...visible,hasProof:!!proof,reference:proofAccess(r,u,p)?reference:undefined,reason:proofAccess(r,u,p)?reason:undefined,
  canReadProof:!!proof&&proofAccess(r,u,p),canCorrect:p.status==='confirmed'&&isManager(r,u.uid)&&!r.trip.archived&&!p.legacyFundId&&!Object.values(state(r).fundLinks).some(x=>x.paymentId===prefix+p.id),canReview:p.status==='submitted'&&canApprove(r,u,p)&&own(r.acl,u.uid)!=='viewer'&&!r.trip.archived};
}
export function centerView(r,u){
 canRead(r,u);const s=state(r);const fingerprint=basis(r);
 const rounds=s.rounds.map(round=>{
  const isStale=['final','balance'].includes(round.type)&&round.basis!==fingerprint;
  return {...round,stale:isStale,requests:round.requests.map(q=>requestView(r,u,s,round,q,isStale))};
 });
 const legacy=(p,fund=false)=>{const {proof,reference,...v}=p;const link=fund&&own(s.fundLinks,p.id);return {...v,reference:proofAccess(r,u,p)?reference:undefined,hasProof:!!proof,canReadProof:!!proof&&proofAccess(r,u,p),fundLink:link||undefined,canReview:!p.deleted&&canApprove(r,u,p)&&own(r.acl,u.uid)!=='viewer'&&!r.trip.archived,canSubmitProof:!fund&&pending(p)&&(isManager(r,u.uid)||self(r,u)===p.from)&&own(r.acl,u.uid)!=='viewer'&&!r.trip.archived}};
 return {rev:r.trip.rev,mode:s.mode,handler:r.trip.handler,self:self(r,u)||null,manager:isManager(r,u.uid),writable:own(r.acl,u.uid)!=='viewer'&&!r.trip.archived,
  fingerprint,balances:memberBalances(r),suggestions:settlementRoutes(r),rounds,transactions:s.transactions.map(p=>transactionView(r,u,p)),
  legacyFunds:r.trip.funds.map(p=>legacy(p,true)),legacyPayments:r.trip.payments.filter(p=>!p.id.startsWith(prefix)).map(p=>legacy(p)),
  pendingCount:pendingCount(s),unreviewedLegacy:r.trip.funds.filter(p=>!p.deleted&&!own(s.fundLinks,p.id)).length+r.trip.payments.filter(p=>!p.id.startsWith(prefix)&&pending(p)).length,
  settled:Object.values(balances(r.trip)).every(v=>v===0),spent:totals(r.trip).spent,proofLimit:maxProof};
}
export function getPaymentProof(r,u,id,legacy){
 canRead(r,u);
 const p=legacy==='fund'?r.trip.funds.find(p=>p.id===id):legacy==='payment'?r.trip.payments.find(p=>p.id===id&&!p.id.startsWith(prefix)):recordById(state(r),id);
 if(!p||!p.proof||!proofAccess(r,u,p))fail(404,'Payment proof not found');
 return {proof:p.proof};
}
function ensureUniqueProof(r,s,{reference,proof},ignoreId){
 const rk=referenceKey(reference),ph=proof?hash(proof.split(',')[1]):'';
 const others=[...s.transactions.filter(p=>!['rejected','corrected'].includes(p.status)&&p.id!==ignoreId),...r.trip.payments.filter(p=>!p.deleted&&!p.id.startsWith(prefix)&&p.id!==ignoreId),...r.trip.funds.filter(p=>!p.deleted&&p.id!==ignoreId&&!own(s.fundLinks,p.id))];
 if(rk&&others.some(p=>referenceKey(p.reference)===rk))fail(409,'This payment reference is already recorded. Review transaction history.');
 if(ph&&others.some(p=>p.proofHash===ph||p.proof&&hash(p.proof.split(',')[1])===ph))fail(409,'This screenshot is already attached to a payment.');
 return ph;
}
function ledgerEntry(r,p){
 const entry={id:prefix+p.id,from:p.from,to:p.to,amount:p.amount,date:p.date,confirmed:true,note:p.batchId?'Confirmed combined allocation (actual payer: '+p.actualPayer+')':p.kind==='advance'?'Confirmed advance':p.kind==='refund'?'Confirmed refund / reimbursement':'Confirmed settlement'};
 if(r.trip.payments.some(x=>x.id===entry.id))fail(409,'Payment already counted');
 r.trip.payments=[...r.trip.payments,entry];
}
function makeRound(r,s,u,input,type,lines){
 if(s.rounds.length>=200||requestList(s).length+lines.length>5000)fail(422,'Payment request history limit reached');
 const title=typeof input.title==='string'?input.title.trim():'';if(!title||title.length>100)fail(422,'Enter a request title up to 100 characters');
 if(!dateOk(input.due))fail(422,'Choose a valid due date');
 const round={id:randomUUID(),type,title,due:input.due,createdAt:now(),createdBy:u.name,requests:lines.map(p=>({...p,id:randomUUID()})),...(['final','balance'].includes(type)?{basis:basis(r)}:{})};
 s.rounds.push(round);return round;
}
function closeRound(round,u){round.closedAt=now();round.closedBy=u.name}
function putConfirmed(r,s,p,u,action='Confirmed'){
 p.status='confirmed';p.reviewedAt=now();p.reviewedBy=u.name;ledgerEntry(r,p);return action+' '+p.kind+' payment: '+p.from+' → '+p.to;
}
function guardRequestMembers(r,s){
 for(const p of s.transactions)if(!participant(r,p.from)||!participant(r,p.to))fail(409,'Cannot remove travellers with payment history');
 for(const {q} of requestList(s))if(!participant(r,q.from)||!participant(r,q.to))fail(409,'Cannot remove travellers with payment requests');
}
// Generic trip edits cannot remove/alter/forge server-confirmed payment entries or
// mutate legacy money histories once the new payment center is in use.
export function protectPaymentLedger(record,next){
 const old=record?.trip;
 if(!Array.isArray(next.payments)||!Array.isArray(next.funds))fail(422,'Invalid payment records');
 if(!record?.paymentCenter){
  if(next.payments.some(p=>typeof p.id==='string'&&p.id.startsWith(prefix)))fail(422,'Managed payments can only be recorded in Trip payments');
  return;
 }
 if(!isDeepStrictEqual(old.payments,next.payments)||!isDeepStrictEqual(old.funds,next.funds))fail(409,'Use Trip payments to update payment history');
 if(old.currency!==next.currency&&(old.payments.length||old.funds.length||state(record).rounds.length||state(record).transactions.length))fail(409,'Cannot change currency after recording payments or requests');
 guardRequestMembers({...record,trip:next},state(record));
}

export function updatePaymentCenter(r,u,input){
 write(r,u);
 if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.op!=='string'||!/^[-a-zA-Z0-9_]{8,100}$/.test(input.op))fail(422,'Invalid payment operation');
 const s=state(r);
 if(s.ops.some(x=>x.op===input.op&&x.uid===u.uid))return r;
 if(input.rev!==r.trip.rev)fail(409,'Trip changed. Refresh payments and review again.');
 r.paymentCenter=s;let message='';
 const {action}=input;
 if(action==='settings'){
  manager(r,u);if(!modes.includes(input.mode)||!participant(r,input.handler))fail(422,'Choose a valid payment mode and money handler');
  message='Payment settings: '+s.mode+' / '+r.trip.handler+' → '+input.mode+' / '+input.handler;s.mode=input.mode;r.trip.handler=input.handler;
 }else if(action==='request-one'){
  const {from,to,amount}=input;if(!routeOk(r,{from,to,amount})||!isManager(r,u.uid)&&self(r,u)!==to)fail(403,'Only a recipient or manager can request money');
  const kind=input.kind==='advance'?'advance':'balance';if(kind==='advance'){manager(r,u);if(to!==r.trip.handler)fail(422,'Advance must go to the trip handler');if(activeFinal(s))fail(409,'Close the final request first')}else{const b=balances(r.trip);if(b[from]>=0||b[to]<=0||amount>Math.min(-b[from],b[to]))fail(422,'Amount exceeds current payable or receivable balance');if(activeFinal(s))fail(409,'Use the published final payment requests instead')}
  if(requestList(s).some(({round,q})=>!round.closedAt&&!stale(r,round)&&q.from===from&&q.to===to&&q.amount>collected(s,q.id,'confirmed')))fail(409,'An unpaid request already exists for this pair');
  if(kind==='balance'){const outstanding=requestList(s).filter(({round,q})=>round.type==='balance'&&!round.closedAt&&!stale(r,round)).map(({q})=>({...q,amount:Math.max(0,q.amount-collected(s,q.id,'confirmed'))}));const b=balances(r.trip);if(amount+outstanding.filter(q=>q.from===from).reduce((n,q)=>n+q.amount,0)>-b[from]||amount+outstanding.filter(q=>q.to===to).reduce((n,q)=>n+q.amount,0)>b[to])fail(409,'Existing requests already reserve some of this balance')}
  makeRound(r,s,u,{title:(kind==='advance'?'Advance from '+from:'Payment from '+from).slice(0,100),due:today()},kind,[{from,to,amount}]);message='Requested '+kind+' payment from '+from+' to '+to;
 }else if(action==='advance'){
  manager(r,u);if(activeFinal(s))fail(409,'Close the final settlement round before requesting another advance');
  if(!Array.isArray(input.lines)||!input.lines.length||input.lines.length>r.trip.members.length||input.lines.some(p=>!routeOk(r,p)||p.to!==(input.collector||r.trip.handler))||new Set(input.lines.map(p=>p.from)).size!==input.lines.length)fail(422,'Select travellers and positive advance amounts, excluding the handler');
  if(input.lines.some(p=>requestList(s).some(({round,q})=>!round.closedAt&&round.type==='advance'&&q.from===p.from&&q.to===p.to&&q.amount>collected(s,q.id,'confirmed')))&&input.allowMultiple!==true)fail(409,'Some members already have an unpaid advance request. Confirm an intentional additional collection round.');
  makeRound(r,s,u,input,'advance',input.lines.map(p=>({from:p.from,to:p.to,amount:p.amount})));message='Published advance payment request';
 }else if(action==='final'){
  manager(r,u);if(input.confirm!==true||input.fingerprint!==basis(r))fail(409,'Review the current settlement preview before publishing');
  if(pendingCount(s)||r.trip.payments.some(p=>!p.id.startsWith(prefix)&&pending(p))||r.trip.funds.some(p=>!p.deleted&&!own(s.fundLinks,p.id)))fail(409,'Review submitted payments and reconcile or exclude legacy contributions before finalizing');
  if(r.trip.expenses.some(e=>!e.deleted&&(e.draft||r.trip.approvalRequired&&!e.approved))&&input.ignoreDrafts!==true)fail(409,'Review draft and pending expenses, or explicitly exclude them');
  const lines=validateRoutes(r,input.lines);
  for(const round of s.rounds.filter(x=>!x.closedAt))closeRound(round,u);
  makeRound(r,s,u,input,'final',lines);message='Published reviewed final settlement; closed previous requests';
 }else if(action==='close'){
  manager(r,u);const round=s.rounds.find(x=>x.id===input.id&&!x.closedAt);if(!round||input.confirm!==true)fail(422,'Confirm closing the active request round');
  closeRound(round,u);message='Closed outstanding '+round.type+' requests; recorded payments unchanged';
 }else if(action==='combined'){
  manager(r,u);
  const round=s.rounds.find(x=>x.id===input.round&&!x.closedAt);
  if(!round||stale(r,round)||input.confirmActual!==true||input.confirmReceipt!==true)fail(409,'Review an open payment round and verify actual receipt before allocating a combined transfer');
  if(!Array.isArray(input.allocations)||input.allocations.length<2||input.allocations.length>r.trip.members.length||new Set(input.allocations.map(x=>x?.requestId)).size!==input.allocations.length||!validAmount(input.total))fail(422,'Select at least two different requests and the actual total received');
  const lines=input.allocations.map(x=>{const q=round.requests.find(q=>q.id===x.requestId);if(!q||!routeOk(r,{from:q.from,to:q.to,amount:x.amount})||x.amount>q.amount-collected(s,q.id,'confirmed')-collected(s,q.id,'submitted'))fail(409,'A request is invalid or exceeds the available amount');return {...q,amount:x.amount}});
  if(new Set(lines.map(x=>x.from)).size!==lines.length||new Set(lines.map(x=>x.to)).size!==1||!lines.some(x=>x.from===input.actualPayer)||lines.reduce((n,x)=>n+x.amount,0)!==input.total)fail(422,'Allocate the exact actual total across distinct members paying the same collector; actual payer must be included');
  if(!dateOk(input.date)||input.date>today()||!transferMethods.includes(input.method))fail(422,'Choose actual payment date and method');
  const reference=typeof input.reference==='string'?input.reference.trim():'',proof=input.proof??'';
  if(reference.length>100||proof&&!proofValid(proof)||input.method!=='Cash'&&!reference&&!proof)fail(422,'Use one reference and/or screenshot for the actual transfer');
  if(s.transactions.length+lines.length>3000||proof&&s.transactions.reduce((n,p)=>n+(p.proof?.length||0),0)+proof.length>maxProofTotal)fail(422,'Trip payment history/proof limit reached');
  const proofHash=ensureUniqueProof(r,s,{reference,proof}),batchId=randomUUID();
  // One real receipt, multiple explicit member credits. The actual payer's
  // allocation holds the only copy of the proof/reference.
  for(const q of lines){
   const original=q.from===input.actualPayer;
   const p={id:randomUUID(),requestId:q.id,from:q.from,to:q.to,amount:q.amount,date:input.date,method:input.method,kind:round.type==='advance'?'advance':q.from===r.trip.handler?'refund':'settlement',status:'submitted',reference:original?reference:'',proof:original?proof:'',proofHash:original?proofHash:'',batchId,batchTotal:input.total,actualPayer:input.actualPayer,submittedAt:now(),submittedBy:u.name,actorUid:u.uid};
   s.transactions.push(p);putConfirmed(r,s,p,u,'Combined receipt');
  }
  if(round.type==='final')round.basis=basis(r);
  message='Verified combined transfer by '+input.actualPayer+' allocated to '+lines.length+' members';
 }else if(action==='submit'||action==='manual'||action==='received'||action==='direct'){
  const existing=findRequest(s,input.requestId);
  if((action==='submit'||input.requestId)&&!existing)fail(404,'Payment request not found');
  if(action==='manual'){manager(r,u);if(input.confirmActual!==true)fail(422,'Confirm the actual transfer took place');if(input.requestId&&!existing)fail(404,'Payment request not found')}
  const from=existing?.q.from??input.from,to=existing?.q.to??input.to,amount=input.amount;
  if(!routeOk(r,{from,to,amount}))fail(422,'Choose distinct members and a valid amount');
  if(action==='received'){if(!canApprove(r,u,{to})||input.confirmActual!==true||input.confirmReceipt!==true)fail(403,'Only the recipient or a manager can confirm receipt')}else if(!isManager(r,u.uid)&&self(r,u)!==from)fail(403,'Only the payer can submit their payment');
  if(action==='direct'&&input.confirmActual!==true)fail(422,'Confirm actual payment');
  if(existing){const {round,q}=existing;const available=q.amount-collected(s,q.id,'confirmed')-collected(s,q.id,'submitted');
   if(round.closedAt||stale(r,round)||amount>available)fail(409,'Request is closed, outdated, or the amount exceeds the outstanding payable amount. Refresh first.');
  }else if(['direct','received'].includes(action)&&requestList(s).some(({round,q})=>!round.closedAt&&!stale(r,round)&&q.from===from&&q.to===to&&q.amount>collected(s,q.id,'confirmed')))fail(409,'Use the existing payment request for this pair');else if(!['advance','settlement','refund'].includes(input.kind))fail(422,'Choose a payment type');

  if(!existing&&activeFinal(s)&&input.confirmActual!==true)fail(409,'An unrequested payment will invalidate the final plan. Confirm an actual transfer.');
  if(!dateOk(input.date)||input.date>today()||!transferMethods.includes(input.method))fail(422,'Enter actual payment date (not in the future) and method');
  const reference=typeof input.reference==='string'?input.reference.trim():'',proof=input.proof??'';
  if(input.method==='Old credit offset'&&!reference)fail(422,'Enter the agreed credit offset reference');
  if(reference.length>100||proof&&!proofValid(proof))fail(422,'Use a short reference and/or a compressed screenshot (up to 200 KB encoded)');
  if(input.method!=='Cash'&&!reference&&!proof)fail(422,'Attach a payment reference, offset agreement reference or screenshot');
  if(!reference&&!proof&&input.method==='Cash'&&input.confirmActual!==true)fail(422,'Confirm that cash actually changed hands');
  if(s.transactions.length>=3000||proof&&s.transactions.reduce((n,p)=>n+(p.proof?.length||0),0)+proof.length>maxProofTotal)fail(422,'Trip payment proof/history storage limit reached. Use a payment reference instead of a new screenshot.');
  const proofHash=ensureUniqueProof(r,s,{reference,proof});
  const kind=existing?existing.round.type==='advance'?'advance':from===r.trip.handler?'refund':'settlement':input.kind;
  const p={id:randomUUID(),requestId:existing?.q.id,from,to,amount,date:input.date,method:input.method,kind,status:'submitted',reference,proof,proofHash,submittedAt:now(),submittedBy:u.name,actorUid:u.uid};
  s.transactions.push(p);message='Submitted '+kind+' payment: '+from+' → '+to+'; awaiting receipt confirmation';
  // Actual receipt must be explicitly verified. A payer cannot confirm their own
  // payment unless acting as a manager recording a verified offline transaction.
  if((action==='manual'||action==='received')&&input.confirmReceipt===true){
   const round=existing?.round,wasFresh=round&&['final','balance'].includes(round.type)&&!stale(r,round);
   message=putConfirmed(r,s,p,u,'Manually verified');if(wasFresh)round.basis=basis(r);
  }
 }else if(action==='review'){
  const p=recordById(s,input.id);
  if(!p||p.status!=='submitted')fail(409,'Only submitted payments can be reviewed');
  if(!canApprove(r,u,p))fail(403,'Only the recipient or an owner/admin can verify receipt');
  if(input.confirm!==true||!['confirm','reject'].includes(input.decision))fail(422,'Confirm your review decision');
  const {round}=findRequest(s,p.requestId)||{},wasFresh=round&&['final','balance'].includes(round.type)&&!round.closedAt&&!stale(r,round);
  if(input.decision==='confirm'){message=putConfirmed(r,s,p,u);if(wasFresh)round.basis=basis(r)}
  else{const reason=typeof input.reason==='string'?input.reason.trim():'';if(!reason||reason.length>200)fail(422,'Enter a rejection reason');p.status='rejected';p.reviewedBy=u.name;p.reviewedAt=now();p.reason=reason;message='Rejected submitted payment: '+p.from+' → '+p.to}
 }else if(action==='correct'){
  manager(r,u);const p=recordById(s,input.id);
  if(!p||p.status!=='confirmed'||p.legacyFundId||Object.values(s.fundLinks).some(x=>x.paymentId===prefix+p.id)||input.confirm!==true)fail(409,'Only an independent confirmed payment can be corrected after review');
  const reason=typeof input.reason==='string'?input.reason.trim():'';
  if(!reason||reason.length>200)fail(422,'Explain why the recorded receipt was wrong');
  const targets=p.batchId?s.transactions.filter(x=>x.batchId===p.batchId):[p];
  if(targets.some(q=>q.status!=='confirmed'||q.legacyFundId||Object.values(s.fundLinks).some(x=>x.paymentId===prefix+q.id)))fail(409,'A linked or previously corrected allocation blocks correction of this transfer');
  const ledgers=targets.map(q=>r.trip.payments.find(x=>x.id===prefix+q.id&&confirmed(x)));if(ledgers.some(x=>!x))fail(409,'Confirmed ledger entry not found');
  // Mark every allocation of one mistaken real transfer void. Preserve proof and audit.
  targets.forEach((q,i)=>{ledgers[i].deleted=true;q.status='corrected';q.reason=reason;q.correctedAt=now();q.correctedBy=u.name;});
  message=p.batchId?'Corrected combined transfer by '+p.actualPayer+' ('+targets.length+' allocations)':'Corrected mistaken payment record: '+p.from+' → '+p.to;
 }else if(action==='legacyFund'){
  manager(r,u);const p=r.trip.funds.find(p=>p.id===input.id&&!p.deleted);
  if(!p||own(s.fundLinks,p.id)||input.confirm!==true)fail(409,'Review and confirm an unreconciled legacy contribution');
  if(input.decision==='exclude'){setLink(s,p.id,{kind:'excluded',by:u.name,at:now()});message='Reviewed legacy contribution as not counted'}
  else if(input.decision==='link'){
   const x=r.trip.payments.find(x=>x.id===input.paymentId&&confirmed(x)&&x.from===p.from&&x.to===p.to&&x.amount===p.amount);
   if(!x||Object.values(s.fundLinks).some(l=>l.paymentId===x.id))fail(422,'Choose the matching, previously counted confirmed transfer');
   setLink(s,p.id,{kind:'linked',paymentId:x.id,by:u.name,at:now()});message='Linked legacy contribution to an already counted payment; balance unchanged';
  }else if(input.decision==='count'){
   if(r.trip.payments.some(x=>!x.deleted&&x.from===p.from&&x.to===p.to&&x.amount===p.amount&&x.date===p.date))fail(409,'A matching transfer already exists. Link it instead of double-counting.');
   ensureUniqueProof(r,s,p,p.id);
   const tx={id:randomUUID(),from:p.from,to:p.to,amount:p.amount,date:p.date,method:'Other',kind:p.from===r.trip.handler?'refund':'advance',status:'confirmed',reference:p.reference||'',legacyFundId:p.id,submittedAt:now(),submittedBy:u.name,reviewedBy:u.name,reviewedAt:now()};
   s.transactions.push(tx);p.confirmed=true;ledgerEntry(r,tx);setLink(s,p.id,{kind:'counted',paymentId:prefix+tx.id,by:u.name,at:now()});message='Verified and counted legacy advance once';
  }else fail(422,'Choose a legacy contribution reconciliation decision');
 }else if(action==='legacyProof'){
  const p=r.trip.payments.find(x=>x.id===input.id&&!x.id.startsWith(prefix)&&pending(x));
  if(!p||!isManager(r,u.uid)&&self(r,u)!==p.from)fail(403,'Only the payer or manager may submit legacy payment proof');
  const reference=typeof input.reference==='string'?input.reference.trim():'',proof=input.proof??'';
  if(reference.length>100||proof&&!proofValid(proof)||!reference&&!proof||!dateOk(input.date)||input.date>today())fail(422,'Enter the actual payment date and a reference or compressed screenshot');
  ensureUniqueProof(r,s,{reference,proof},p.id);p.reference=reference;p.proof=proof;p.proofAt=now();p.date=input.date;
  message='Updated legacy payment proof: '+p.from+' → '+p.to;
 }else if(action==='legacyPayment'){
  const p=r.trip.payments.find(x=>x.id===input.id&&!x.id.startsWith(prefix)&&pending(x));
  if(!p||!canApprove(r,u,p)||input.confirm!==true)fail(403,'Only the recipient or manager may review a pending legacy payment');
  if(input.decision==='confirm'){ensureUniqueProof(r,s,p,p.id);p.confirmed=true;message='Verified legacy payment: '+p.from+' → '+p.to}
  else if(input.decision==='reject'){p.deleted=true;message='Rejected legacy pending payment: '+p.from+' → '+p.to}
  else fail(422,'Choose confirmation or rejection');
 }else fail(422,'Unknown payment action');
 guardRequestMembers(r,s);
 s.ops=[...s.ops,{op:input.op,uid:u.uid}].slice(-1000);
 return revise(r,u,message);
}

// Small account-specific summary; never includes transfer references, proof or other members' personal totals.
export function paymentSummary(r,u){
 const s=state(r), me=self(r,u), manage=isManager(r,u.uid);
 const b=me?balances(r.trip)[me]||0:null;
 const requests=requestList(s).filter(({round,q})=>!round.closedAt&&!stale(r,round)&&me===q.from).map(({round,q})=>({round:round.id,kind:round.type,title:round.title,due:round.due,at:round.createdAt,to:q.to,amount:Math.max(0,q.amount-collected(s,q.id,'confirmed')-collected(s,q.id,'submitted'))})).filter(q=>q.amount>0);
 const outcomes=s.transactions.filter(p=>p.from===me&&['confirmed','rejected','corrected'].includes(p.status)).slice(-10).map(p=>({id:p.id,status:p.status,amount:p.amount,at:p.correctedAt||p.reviewedAt||p.submittedAt}));
 return {self:me||null,balance:b,requests,outcomes,verify:s.transactions.filter(p=>p.status==='submitted'&&(manage||p.to===me)).length};
}
