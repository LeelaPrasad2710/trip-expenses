export function validateGeo(g){
 if(!g||typeof g!=='object'||!Number.isFinite(g.lat)||!Number.isFinite(g.lon)||Math.abs(g.lat)>90||Math.abs(g.lon)>180||g.accuracy!=null&&(!Number.isFinite(g.accuracy)||g.accuracy<0||g.accuracy>1e7))throw Error('Invalid GPS coordinates');
 return {lat:g.lat,lon:g.lon,...(g.accuracy!=null?{accuracy:g.accuracy}:{})};
}
export function legacyGeo(location){const m=typeof location==='string'&&location.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);if(m)try{return validateGeo({lat:Number(m[1]),lon:Number(m[2])})}catch{}}
export function distance(a,b){const rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLon=(b.lon-a.lon)*rad;const h=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLon/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))}
export function fuel(km,efficiency,price){if(![km,efficiency,price].every(Number.isFinite)||km<0||efficiency<=0||price<0)throw Error('Enter valid distance, mileage and fuel price');return {litres:km/efficiency,cost:km/efficiency*price}}
export function scanText(raw){
 const lines=String(raw).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const amountOf=l=>{const ms=l?.match(/\d[\d,]*(?:\.\d{1,2})?/g);if(!ms?.length)return undefined;const n=Number(ms.at(-1).replace(/[^\d.]/g,''));return n>0&&Number.isFinite(n)?n:undefined};
 const upi=/\b(upi|utr|transaction id|payment successful|paid to|sent to)\b/i.test(raw);
 const row=[...lines].reverse().find(x=>/\b(grand total|net amount|amount due|total paid|paid amount|amount paid)\b/i.test(x)&&/\d/.test(x))||[...lines].reverse().find(x=>/^(?:total|amount|paid|₹|INR|Rs\.)\s*[:₹ ]*\d/i.test(x)&&!/subtotal|tax/i.test(x));
 const tax=amountOf([...lines].reverse().find(x=>/^(?:total tax|tax|gst)\b/i.test(x)&&!/%/.test(x)));
 const dm=String(raw).match(/\b(\d{4})[-/]([01]?\d)[-/]([0-3]?\d)\b/)||String(raw).match(/\b([0-3]?\d)[-/]([01]?\d)[-/](\d{4})\b/);
 let date;if(dm){const iso=dm[1].length===4?[dm[1],dm[2],dm[3]]:[dm[3],dm[2],dm[1]];const s=iso.map(x=>x.padStart(2,'0')).join('-');if(Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s)date=s}
 const ref=String(raw).match(/(?:UTR|UPI ref(?:erence)?(?: no)?|transaction id)\s*[:#-]?\s*([a-z0-9]{6,40})/i)?.[1];
 const merchant=upi?lines.find(x=>/^(?:paid to|sent to|merchant)\s*[: -]/i.test(x))?.replace(/^(?:paid to|sent to|merchant)\s*[: -]*/i,''):lines.find(x=>/[a-z]{3}/i.test(x)&&!/invoice|receipt|tax|date|bill no/i.test(x)&&x.length<=100);
 return {amount:amountOf(row),merchant,date,tax,reference:ref,upi,status:/failed|declined|pending|processing/i.test(raw)?'Check payment status':upi?'Verify payment manually':undefined};
}
export function voiceExpense(text,members){
 const m=text.match(/\s+paid by\s+(.+)$/i);const phrase=(m?text.slice(0,m.index):text).replace(/₹|\b(?:rupees|rs\.?|inr)\b/gi,' ').replace(/(\d),(?=\d)/g,'$1').trim();
 const q=m?.[1].trim().toLowerCase();const matches=q?members.filter(x=>x.toLowerCase()===q):[];const possible=matches.length?matches:q?members.filter(x=>x.toLowerCase().startsWith(q)):[];
 return {phrase,payer:possible.length===1?possible[0]:undefined,ambiguous:!!q&&possible.length!==1};
}
