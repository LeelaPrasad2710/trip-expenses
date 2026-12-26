export type Geo={lat:number;lon:number;accuracy?:number};
export function validateGeo(g:unknown):Geo;
export function legacyGeo(location?:string):Geo|undefined;
export function distance(a:Geo,b:Geo):number;
export function fuel(km:number,efficiency:number,price:number):{litres:number;cost:number};
export function scanText(raw:string):{amount?:number;merchant?:string;date?:string;tax?:number;reference?:string;upi:boolean;status?:string};
export function voiceExpense(text:string,members:string[]):{phrase:string;payer?:string;ambiguous:boolean};
