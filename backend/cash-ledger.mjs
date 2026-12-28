import {today} from '../shared/domain.mjs';
import {cashSummary} from '../shared/trip-extras.mjs';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
export function updateCashLedger(record,user,input){
 const role=record&&Object.hasOwn(record.acl,user.uid)?record.acl[user.uid]:null;
 if(!role||record.trip.deleted)fail(404,'Trip not found');
 if(!['owner','admin'].includes(role))fail(403,'Only the owner or an admin can record cash movements');
 if(record.trip.completed||record.trip.archived)fail(409,'Reopen the trip before changing cash');
 if(!input||typeof input!=='object'||typeof input.op!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(input.op))fail(422,'Invalid cash operation');
 const entries=record.cashLedger||[];
 const previous=entries.find(e=>e.id===input.op);
 if(previous){if(previous.kind!==input.kind||previous.amount!==input.amount||previous.date!==input.date||previous.note!==input.note?.trim())fail(409,"This operation was already saved with different details. Refresh before retrying.");return record;}
 if(input.rev!==record.trip.rev)fail(409,'Trip changed. Refresh before recording cash.');
 if(!['in','out'].includes(input.kind)||!Number.isSafeInteger(input.amount)||input.amount<=0||input.amount>1e12)fail(422,'Enter a valid cash movement amount');
 if(typeof input.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||!Number.isFinite(Date.parse(input.date))||new Date(input.date).toISOString().slice(0,10)!==input.date||input.date>today())fail(422,'Choose a valid date not in the future');
 if(typeof input.note!=='string'||!input.note.trim()||input.note.length>250)fail(422,'Enter a reason for the cash movement');
 if(entries.length>=2000)fail(422,'Cash ledger limit reached');
 if(input.kind==='out'&&cashSummary({...record.trip,cashLedger:entries}).balance<input.amount)fail(422,'Cash withdrawal exceeds recorded cash left. Record missing cash first.');
 const at=new Date().toISOString(),entry={id:input.op,kind:input.kind,amount:input.amount,date:input.date,note:input.note.trim(),by:user.name,at};
 record.cashLedger=[...entries,entry];record.trip.rev++;record.trip.logs=[...record.trip.logs,{id:input.op,action:(input.kind==='in'?'Added cash funds':'Removed cash funds')+': '+input.note.trim(),by:user.name,time:at}].slice(-2000);
 return record;
}
