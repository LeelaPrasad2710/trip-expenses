import {parseUpiPayment} from '../shared/upi-payment.mjs';
const byId=(id:string)=>document.getElementById(id)!;
function render(){
 const payment=parseUpiPayment(location.hash),invalid=byId('invalid'),panel=byId('payment'),pay=byId('pay') as HTMLAnchorElement,gpay=byId('gpay') as HTMLAnchorElement;
 if(!payment){invalid.hidden=false;invalid.textContent='This payment link is incomplete or invalid. Ask the sender for a new link.';panel.hidden=true;pay.removeAttribute('href');gpay.removeAttribute('href');return}
 invalid.hidden=true;panel.hidden=false;
 byId('amount').textContent=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(payment.amount/100);
 byId('recipient').textContent=payment.name;byId('upi').textContent=payment.upi;
 pay.href=payment.intent;
 // Google Pay for iOS uses a dedicated scheme; generic UPI hand-off varies by app and OS.
 gpay.href=payment.intent.replace(/^upi:\/\/pay\?/,'gpay://upi/pay?');
 gpay.hidden=!(/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));
 byId('status').textContent='';
 (byId('copy') as HTMLButtonElement).onclick=async()=>{try{await navigator.clipboard.writeText(payment.upi);byId('status').textContent='UPI ID copied. Open your payment app and enter the displayed amount.'}catch{byId('status').textContent='Select and copy the UPI ID displayed above.'}};
}
render();window.addEventListener('hashchange',render);
