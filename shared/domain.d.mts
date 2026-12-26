export type Expense = {geo?:import("./travel.mjs").Geo;receiptMediaId?:string;splitMode?:'equal'|'custom'|'percent'|'ratio';splitScope?:'auto'|'manual';id:string;date:string;description:string;category:string;option?:string;method:string;location?:string;amount:number;paid:Record<string,number>;split:Record<string,number>;kind:'expense'|'refund';receipt?:string;note?:string;draft?:boolean;approved?:boolean;deleted?:boolean;locked?:boolean;createdBy?:string;createdAt?:string;originalAmount?:number;originalCurrency?:string;rate?:number;recurrence?:'weekly'|'monthly';nextDue?:string;comments?:{text:string;by:string;time:string}[]}
export type Payment={reference?:string;proof?:string;proofAt?:string;id:string;from:string;to:string;amount:number;date:string;confirmed:boolean;deleted?:boolean;note?:string}
export type Trip={departureAt?:string;alcoholMembers?:string[];mediaSummary?:{photoCount:number;billPending:number;billOverdue:number;bytes:number};groupNewCount?:number;joinRequests?:number;memberDates?:Record<string,{from:string;left:string}>;deletedAt?:number;undoAvailable?:boolean;id:string;name:string;location:string;start:string;end:string;budget:number;currency:string;members:string[];handler:string;categories:string[];options:Record<string,string[]>;categoryBudgets:Record<string,number>;expenses:Expense[];payments:Payment[];funds:Payment[];checklist:{id:string;text:string;done:boolean}[];itinerary:{id:string;date:string;text:string;estimate:number}[];logs:{id:string;action:string;by:string;time:string}[];archived:boolean;completed:boolean;deleted:boolean;approvalRequired:boolean;rev:number;role?:'owner'|'admin'|'contributor'|'viewer';cover?:string;review?:string;favorite?:string[]}
export const categories:string[], methods:string[], today:()=>string,id:()=>string,pennies:(n:number|string)=>number,sum:(a:Record<string,number>)=>number,money:(n:number,c?:string)=>string;
export function allocate(amount:number,weights:Record<string,number>):Record<string,number>;
export function activeMembers(t:Trip,date?:string):string[];
export function budgetPerTraveller(t:Trip):{count:number;amount:number|null};
export function activeExpenses(t:Trip):Expense[];
export function totals(t:Trip):{spent:number;remaining:number;byCategory:Record<string,number>;byDate:Record<string,number>;byMethod:Record<string,number>;byMember:Record<string,number>;count:number};
export function balances(t:Trip):Record<string,number>;
export function settle(b:Record<string,number>):{from:string;to:string;amount:number}[];
export function status(t:Trip):string;
export function sortTrips(trips:readonly Trip[]):Trip[];
export function newTrip(input?:Partial<Trip>):Trip;
export function validateTrip(t:Trip):Trip;
export function parseQuick(s:string,t:Trip):{description:string;amount:string;category:string};
