export type ContactCache<T>={peek(id:string):T|undefined;load(id:string,options?:{force?:boolean}):Promise<T>;hold(id:string):()=>void;clear():void;retain(ids:Iterable<string>):void};
export function createContactCache<T>(fetchContacts:(id:string)=>Promise<T>,options?:{ttl?:number;max?:number;now?:()=>number}):ContactCache<T>;
