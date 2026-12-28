import type {Trip} from './domain.mjs';
export type CashEntry={id:string;kind:'in'|'out';amount:number;date:string;note:string;by:string;at:string};
export function cashSummary(trip:Trip):{added:number;removed:number;spent:number;refunded:number;balance:number;count:number};
export function budgetFunding(trip:Trip):{configured:boolean;totalBudget:number;totalSpent:number;totalRemaining:number;cashBudget:number|null;onlineBudget:number|null;cashSpent:number;onlineSpent:number;cashRemaining:number|null;onlineRemaining:number|null};
export function countdown(trip:Trip,now?:number):{label:string;text:string;state:'upcoming'|'ongoing'|'completed'}|null;
export function paymentUrl(tripId:string,roundId:string|undefined,origin:string,cloud:boolean,publicOrigin?:string):string;
