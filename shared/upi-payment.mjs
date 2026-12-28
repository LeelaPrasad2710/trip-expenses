// Shared by the authenticated trip UI and the public, no-login payment page.
// No authentication, payment verification or gateway is implied by these links.
export const validUpi=v=>typeof v==='string'&&/^[a-zA-Z0-9._-]{2,100}@[a-zA-Z0-9.-]{2,64}$/.test(v);
export function upiIntent(upi,name,amount,note='Trip payment'){
 if(!validUpi(upi)||!Number.isSafeInteger(amount)||amount<=0||amount>1000000000000)throw Error('Valid UPI ID and positive INR amount required');
 return 'upi://pay?'+new URLSearchParams({pa:upi,pn:String(name).slice(0,80),am:(amount/100).toFixed(2),cu:'INR',tn:String(note).slice(0,80)}).toString();
}
export function upiPaymentPage(origin,upi,name,amount){
 const cleanName=String(name).replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,80);
 if(!cleanName)throw Error('Enter a recipient name');
 const intent=new URL(upiIntent(upi,cleanName,amount));
 const base=new URL('/pay.html',origin);
 // Fragment is retained in the share link but not sent to the web server.
 base.hash=new URLSearchParams({pa:upi,pn:intent.searchParams.get('pn'),am:intent.searchParams.get('am')}).toString();
 return base.href;
}
export function parseUpiPayment(hash){
 if(typeof hash!=='string'||hash.length>1000)return null;
 const q=new URLSearchParams(hash.replace(/^#/,'')),allowed=['pa','pn','am'];
 if([...q.keys()].some(k=>!allowed.includes(k))||allowed.some(k=>q.getAll(k).length!==1))return null;
 const upi=q.get('pa'),name=q.get('pn'),value=q.get('am');
 if(!validUpi(upi)||!name?.trim()||name.length>80||/[\x00-\x1f\x7f]/.test(name)||!/^\d{1,11}\.\d{2}$/.test(value))return null;
 const [whole,fraction]=value.split('.'),amount=Number(whole)*100+Number(fraction);
 if(!Number.isSafeInteger(amount)||amount<=0||amount>1000000000000)return null;
 return {upi,name,amount,intent:upiIntent(upi,name,amount)};
}

// Message-ready direct intent. Neither trip tracking nor a localhost URL belongs
// in the payment instructions. The caller supplies the precise outstanding amount.
export function upiShareDetails(upi,name,amount,note,currency='INR'){
 if(currency!=='INR'||!validUpi(upi))return null;
 try{
  const link=upiIntent(upi,name,amount,note);
  return {link,text:'UPI ID: '+upi+'\nPay '+new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(amount/100)+' using your UPI app:\n'+link+'\nIf the link does not open, enter the UPI ID and amount in your payment app.'};
 }catch{return null}
}
