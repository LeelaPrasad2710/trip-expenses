import type {Geo} from '../../shared/travel.mjs';
export function capturePosition():Promise<Geo>{return new Promise((resolve,reject)=>{if(!navigator.geolocation)return reject(Error('GPS is unavailable in this browser'));navigator.geolocation.getCurrentPosition(p=>resolve({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy}),()=>reject(Error('Location permission denied or unavailable. Enter coordinates manually or continue without GPS.')),{enableHighAccuracy:true,timeout:15000,maximumAge:0})})}
export const coordinateText=(g:Geo)=>g.lat.toFixed(5)+', '+g.lon.toFixed(5);
export const maps=(destination:string,origin?:string,waypoints?:string[])=>'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',destination,...(origin?{origin}:{}),...(waypoints?.length?{waypoints:waypoints.join('|')}:{})});
export const whatsapp=(text:string)=>window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');
export function localTime(){return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date())}
