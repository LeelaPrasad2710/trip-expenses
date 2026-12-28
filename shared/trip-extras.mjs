import {activeExpenses,totals} from './domain.mjs';
export function cashSummary(trip){
 const entries=trip.cashLedger||[],added=entries.filter(e=>e.kind==='in').reduce((n,e)=>n+e.amount,0),removed=entries.filter(e=>e.kind==='out').reduce((n,e)=>n+e.amount,0);
 const cash=activeExpenses(trip).filter(e=>e.method==='Cash');
 const spent=cash.filter(e=>e.kind==='expense').reduce((n,e)=>n+e.amount,0),refunded=cash.filter(e=>e.kind==='refund').reduce((n,e)=>n+e.amount,0);
 return {added,removed,spent,refunded,balance:added-removed-spent+refunded,count:cash.length};
}
// Planned allocation is a classification of one budget, not another source of funds.
export function budgetFunding(trip){
 const total=totals(trip),c=cashSummary(trip),cashSpent=c.spent-c.refunded,onlineSpent=total.spent-cashSpent;
 const configured=trip.cashBudget!==undefined;
 return {configured,totalBudget:trip.budget,totalSpent:total.spent,totalRemaining:total.remaining,cashBudget:configured?trip.cashBudget:null,onlineBudget:configured?trip.budget-trip.cashBudget:null,cashSpent,onlineSpent,cashRemaining:configured?trip.cashBudget-cashSpent:null,onlineRemaining:configured?trip.budget-trip.cashBudget-onlineSpent:null};
}
export function countdown(trip,now=Date.now()){
 if(trip.deleted||trip.archived)return null;
 const explicit=trip.departureAt|| (trip.plannedDeparture?trip.start+'T'+trip.plannedDeparture+':00+05:30':'');
 const start=Date.parse(explicit||trip.start+'T00:00:00+05:30'),end=Date.parse(trip.end+'T00:00:00+05:30')+86400000;
 if(trip.completed||now>=end)return {label:'Trip completed',text:'',state:'completed'};
 if(!Number.isFinite(start)||!Number.isFinite(end))return null;
 const upcoming=now<start,minutes=Math.max(0,Math.ceil(((upcoming?start:end)-now)/60000));
 return {label:upcoming?(explicit?'Departure in':'Trip starts in'):'Trip ends in',text:Math.floor(minutes/1440)+'D '+Math.floor(minutes%1440/60)+'H '+minutes%60+'M',state:upcoming?'upcoming':'ongoing'};
}
export function paymentUrl(tripId,roundId,origin,cloud,publicOrigin='https://trip-expenses-three.vercel.app'){
 let base=origin;
 if(cloud){
  try{const parsed=new URL(publicOrigin);if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)throw Error();base=parsed.origin}catch{base='https://trip-expenses-three.vercel.app'}
 }
 return new URL('/?'+new URLSearchParams({payment:tripId,...(roundId?{round:roundId}:{})}),base).href;
}
