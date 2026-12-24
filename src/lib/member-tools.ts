export type Profile={nickname:string;phone:string;whatsapp:string;upi:string;photo:string;googlePhoto:string;sharePhone:boolean;shareUpi:boolean;sharePhoto:boolean;retentionDays:number;updatedAt?:string};
export type Contact={member:string;name:string;linked:boolean;self?:boolean;phone?:string;whatsapp?:string;upi?:string;photo?:string};
export async function compressImage(file:File,limit=500000,size=1000){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024)throw Error('Choose a JPG, PNG or WebP under 12 MB');
 const bitmap=await createImageBitmap(file),scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
 const context=c.getContext('2d');if(!context){bitmap.close();throw Error('Image processing unavailable')}
 context.fillStyle='#fff';context.fillRect(0,0,c.width,c.height);context.drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
 for(const quality of [.8,.65,.45,.3]){const data=c.toDataURL('image/jpeg',quality);if(data.length<=limit)return data}throw Error('Compressed image is still too large');
}
export const validUpi=(v?:string)=>Boolean(v&&/^[a-zA-Z0-9._-]{2,100}@[a-zA-Z0-9.-]{2,64}$/.test(v));
export function paymentLink(upi:string,name:string,amount:number,trip:string){
 if(!validUpi(upi)||!Number.isSafeInteger(amount)||amount<=0)throw Error('Valid UPI ID and positive INR amount required');
 return 'upi://pay?'+new URLSearchParams({pa:upi,pn:name.slice(0,80),am:(amount/100).toFixed(2),cu:'INR',tn:trip.slice(0,80)}).toString();
}
export function whatsappNumber(c?:Contact){const number=c?.whatsapp||c?.phone||'';return /^\+[1-9]\d{6,14}$/.test(number)?number.slice(1):''}
export function openReminder(text:string,contact?:Contact){window.open('https://wa.me/'+whatsappNumber(contact)+'?text='+encodeURIComponent(text),'_blank','noopener,noreferrer')}
