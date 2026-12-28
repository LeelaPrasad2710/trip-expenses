import {validateGeo} from './travel.mjs';
export const categories = ['Food','Transport','Stay','Activities','Shopping','Other'];
export const methods = ['UPI','Cash','Card','Bank transfer','Other'];
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const id = () => globalThis.crypto.randomUUID();
export const pennies = n => Math.round(Number(n)*100);
export const sum = a => Object.values(a || {}).reduce((x,y)=>x+Number(y||0),0);
export const money = (n,c='INR') => new Intl.NumberFormat('en-IN',{style:'currency',currency:c,maximumFractionDigits:2}).format(n/100);
export function allocate(amount, weights) {
  if(!Number.isSafeInteger(amount)||amount<0) throw new Error('Invalid amount');
  if(Object.values(weights).some(v=>!Number.isFinite(Number(v))||Number(v)<0))throw new Error('Invalid split weight');
  const entries=Object.entries(weights).filter(([,v])=>Number(v)>0);
  if(!entries.length || entries.some(([,v])=>!Number.isFinite(Number(v)))) throw new Error('Select at least one member');
  const total=entries.reduce((a,[,v])=>a+Number(v),0);
  const parts=entries.map(([k,v])=>{const exact=amount*Number(v)/total;return {k,n:Math.floor(exact),fraction:exact-Math.floor(exact)}});
  let rem=amount-parts.reduce((a,p)=>a+p.n,0);
  parts.sort((a,b)=>b.fraction-a.fraction||a.k.localeCompare(b.k));
  for(let i=0;i<rem;i++) parts[i%parts.length].n++;
  return Object.fromEntries(parts.map(p=>[p.k,p.n]));
}
export function activeMembers(t,date=today()){return t.members.filter(m=>{const d=t.memberDates&&Object.hasOwn(t.memberDates,m)?t.memberDates[m]:{from:t.start,left:''};const effective=date<t.start?t.start:date;return d.from<=effective&&(!d.left||effective<d.left)})}
// A trip-wide estimate counts each traveller whose participation overlaps
// the scheduled trip, not just the travellers active on today's date.
export function budgetPerTraveller(t){
 const participating=t.members.filter(m=>{
  const d=t.memberDates&&Object.hasOwn(t.memberDates,m)?t.memberDates[m]:undefined;
  const from=d?.from||t.start,left=d?.left||'';
  return from<=t.end&&(!left||(left>t.start&&left>from));
 });
 const count=participating.length;
 return {count,amount:count?Math.round(t.budget/count):null};
}
export function activeExpenses(t){return t.expenses.filter(e=>!e.deleted&&!e.draft&&(!t.approvalRequired||e.approved));}
export function totals(t){
  const ex=activeExpenses(t), byCategory={}, byDate={}, byMethod={}, byMember={};
  for(const e of ex){const n=e.kind==='refund'?-e.amount:e.amount;
    byCategory[e.category]=(byCategory[e.category]||0)+n;
    byDate[e.date]=(byDate[e.date]||0)+n;
    byMethod[e.method]=(byMethod[e.method]||0)+n;
    for(const [m,v] of Object.entries(e.split))byMember[m]=(byMember[m]||0)+(e.kind==='refund'?-v:v);
  }
  const spent=ex.reduce((s,e)=>s+(e.kind==='refund'?-e.amount:e.amount),0);
  return {spent,remaining:t.budget-spent,byCategory,byDate,byMethod,byMember,count:ex.length};
}
export function balances(t){
  const b=Object.fromEntries(t.members.map(m=>[m,0]));
  for(const e of activeExpenses(t)){const sign=e.kind==='refund'?-1:1;
    for(const [m,v] of Object.entries(e.paid))b[m]=(b[m]||0)+sign*v;
    for(const [m,v] of Object.entries(e.split))b[m]=(b[m]||0)-sign*v;
  }
  for(const p of t.payments.filter(p=>p.confirmed&&!p.deleted)){b[p.from]=(b[p.from]||0)+p.amount;b[p.to]=(b[p.to]||0)-p.amount;}
  return b;
}
export function settle(b){
  const debt=Object.entries(b).filter(([,v])=>v<0).map(([m,v])=>({m,v:-v})).sort((a,b)=>b.v-a.v);
  const credit=Object.entries(b).filter(([,v])=>v>0).map(([m,v])=>({m,v})).sort((a,b)=>b.v-a.v);
  const out=[];let i=0,j=0;
  while(i<debt.length&&j<credit.length){const n=Math.min(debt[i].v,credit[j].v);if(n)out.push({from:debt[i].m,to:credit[j].m,amount:n});debt[i].v-=n;credit[j].v-=n;if(!debt[i].v)i++;if(!credit[j].v)j++;}
  return out;
}
// Match opposite partner balances first, then settle the remaining balances.
export function coupleRoutes(balances,couples=[],handler){
 const b={...balances},pairs=[];
 for(const c of couples){const [a,d]=c.members;if(b[a]*b[d]<0){const from=b[a]<0?a:d,to=from===a?d:a,amount=Math.min(-b[from],b[to]);pairs.push({from,to,amount});b[from]+=amount;b[to]-=amount}}
 if(handler&&Object.hasOwn(b,handler))return [...pairs,...Object.entries(b).filter(([m,v])=>m!==handler&&v!==0).map(([m,v])=>v<0?{from:m,to:handler,amount:-v}:{from:handler,to:m,amount:v})];
 return [...pairs,...settle(b)];
}
export function status(t){return t.deleted?'Deleted':t.archived?'Archived':t.completed?'Completed':today()<t.start?'Upcoming':today()>t.end?'Completed':'Ongoing'}
// Active trips first; upcoming by nearest start, closed trips by latest end.
export function sortTrips(trips){
 const rank={Ongoing:0,Upcoming:1,Completed:2,Archived:3,Deleted:4};
 return [...trips].sort((a,b)=>{
  const aStatus=status(a),bStatus=status(b),diff=rank[aStatus]-rank[bStatus];
  if(diff)return diff;
  return (aStatus==='Upcoming'?a.start.localeCompare(b.start):aStatus==='Ongoing'?a.end.localeCompare(b.end):b.end.localeCompare(a.end))||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
 });
}

export function newTrip(input={}){return {id:id(),name:'',location:'',start:today(),end:today(),budget:0,currency:'INR',members:[],handler:'',categories:[...categories],options:{},categoryBudgets:{},expenses:[],payments:[],funds:[],checklist:[],itinerary:[],logs:[],archived:false,completed:false,deleted:false,approvalRequired:false,rev:0,...input}}
const fail=m=>{throw new Error(m)};
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const positive=v=>Number.isSafeInteger(v)&&v>0&&v<=1000000000000;
const nonnegative=v=>v===0||positive(v);
const str=(v,max=400)=>typeof v==='string'&&v.length<=max;
const uniqueStrings=(a,max)=>Array.isArray(a)&&a.length<=max&&new Set(a).size===a.length&&a.every(x=>str(x,100)&&x.trim()&& !['__proto__','constructor','prototype'].includes(x));
const uniqueId=a=>Array.isArray(a)&&new Set(a.map(x=>x.id)).size===a.length&&a.every(x=>str(x.id,100)&&x.id);
export function validateTrip(t){
  if(!t||!str(t.id,100)||!t.id||!str(t.name,120)||!t.name.trim()||!str(t.location,160)||!date(t.start)||!date(t.end)||t.start>t.end||!nonnegative(t.budget)||!['INR','USD','EUR','GBP','AED','SGD','THB','AUD','CAD','JPY'].includes(t.currency))fail('Check trip name, dates, budget and currency');
  if(t.cashBudget!==undefined&&(!nonnegative(t.cashBudget)||t.cashBudget>t.budget))fail('Cash budget must be between zero and the total trip budget');
  if(!uniqueStrings(t.members,100)||!t.members.length||!t.members.includes(t.handler)||!uniqueStrings(t.categories,100)||!t.categories.length)fail('Add unique members, categories and a money handler');
  if(!t.categoryBudgets||Object.entries(t.categoryBudgets).some(([k,v])=>!t.categories.includes(k)||!nonnegative(v)))fail('Invalid category budget');
  if(!t.options||typeof t.options!=='object'||Array.isArray(t.options)||Object.entries(t.options).some(([k,v])=>!t.categories.includes(k)||!Array.isArray(v)||v.length>50||v.some(x=>!str(x,100))))fail('Invalid subcategories');
  if(['archived','completed','deleted','approvalRequired'].some(k=>typeof t[k]!=='boolean'))fail('Invalid trip status');
  if(t.plannedDeparture!==undefined&&t.plannedDeparture!==''&&(typeof t.plannedDeparture!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.plannedDeparture)))fail('Invalid departure time');
  if(t.cover&&!(str(t.cover,1500)||typeof t.cover==='string'&&t.cover.length<=180000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(t.cover)))fail('Invalid cover');
  if(!uniqueId(t.expenses)||t.expenses.length>10000||!uniqueId(t.payments)||!uniqueId(t.funds)||!uniqueId(t.checklist)||!uniqueId(t.itinerary))fail('Invalid trip records');
  const validMap=(m,n)=>m&&typeof m==='object'&&!Array.isArray(m)&&Object.entries(m).every(([k,v])=>t.members.includes(k)&&nonnegative(v))&&sum(m)===n;
  for(const e of t.expenses){
    if(e.geo!=null)validateGeo(e.geo);
    if(!positive(e.amount)||!date(e.date)||!str(e.description,500)||!e.description.trim()||!t.categories.includes(e.category)||!methods.includes(e.method)||!['expense','refund'].includes(e.kind)||!validMap(e.split,e.amount)||!validMap(e.paid,e.amount))fail('Expense amount, date, member split and paid amount must be valid and match');
    if(e.comments&&(!Array.isArray(e.comments)||e.comments.length>200||e.comments.some(c=>!str(c.text,1000)||!str(c.by,128)||!str(c.time,100))))fail('Invalid comments');
    if(e.recurrence&&(!['weekly','monthly'].includes(e.recurrence)||!date(e.nextDue)))fail('Invalid recurring schedule');
    if((e.vehicleId!==undefined||e.vehicleName!==undefined)&&(!str(e.vehicleId,100)||!str(e.vehicleName,200)||e.category!=='Transport'))fail('Invalid vehicle');
    if(e.splitMode&&!['equal','custom','percent','ratio'].includes(e.splitMode)||e.splitScope&&!['auto','manual'].includes(e.splitScope))fail('Invalid split metadata');
    if(e.note&&!str(e.note,2000))fail('Invalid note');
    if(e.receiptMediaId&&!/^[a-zA-Z0-9_-]{1,100}$/.test(e.receiptMediaId))fail('Invalid original bill reference');
    if(e.receipt&&(!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(e.receipt)||e.receipt.length>750000))fail('Receipt must be a small JPG, PNG or WebP');
  }
  for(const task of t.checklist)if(!str(task.text,500)||typeof task.done!=='boolean')fail('Invalid checklist');
  for(const item of t.itinerary)if(!str(item.text,500)||!date(item.date)||!nonnegative(item.estimate)||[item.startTime,item.endTime].some(x=>x!==undefined&&x!==''&&(typeof x!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(x)))||item.startTime&&item.endTime&&item.startTime>item.endTime||item.done!==undefined&&typeof item.done!=='boolean')fail('Invalid itinerary');
  for(const p of [...t.payments,...t.funds]){if(!positive(p.amount)||!t.members.includes(p.from)||!t.members.includes(p.to)||p.from===p.to||!date(p.date)||typeof p.confirmed!=='boolean')fail('Invalid payment');if(p.reference&&!str(p.reference,100)||p.proof&&(!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.proof)||p.proof.length>500000))fail('Invalid payment proof');}
  return t;
}
export function parseQuick(s,t){
 const match=s.match(/(?:₹|INR\s*|Rs\.?\s*)?(\d[\d,]*(?:\.\d{1,2})?)/i);if(!match)throw new Error('Include an amount, e.g. Lunch 450');
 const description=s.replace(match[0],'').trim()||'Expense';
 const hints={Food:/food|lunch|dinner|breakfast|coffee|restaurant/i,Transport:/taxi|cab|bus|fuel|train|parking/i,Stay:/hotel|room|stay/i,Activities:/ticket|tour|museum/i,Shopping:/shop|gift/i};
 const category=t.categories.find(c=>description.toLowerCase().includes(c.toLowerCase())||hints[c]?.test(description))||t.categories.at(-1);
 return {description,amount:match[1].replaceAll(',',''),category};
}
