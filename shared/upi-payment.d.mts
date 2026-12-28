export function validUpi(value?:string):boolean;
export function upiIntent(upi:string,name:string,amount:number,note?:string):string;
export function upiPaymentPage(origin:string,upi:string,name:string,amount:number):string;
export function parseUpiPayment(hash:string):{upi:string;name:string;amount:number;intent:string}|null;
export function upiShareDetails(upi:string|undefined,name:string,amount:number,note:string,currency?:string):{link:string;text:string}|null;
