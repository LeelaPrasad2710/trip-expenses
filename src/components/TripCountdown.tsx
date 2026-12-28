import {useState,useEffect} from 'react';
import {countdown} from '../../shared/trip-extras.mjs';
import type {Trip} from '../../shared/domain.mjs';
export default function TripCountdown({trip}:{trip:Trip}){
 const [now,setNow]=useState(Date.now());
 const value=countdown(trip,now);
 const running=Boolean(value&&value.state!=='completed');
 useEffect(()=>{if(!running)return;const update=()=>setNow(Date.now());const timer=setInterval(update,30000);document.addEventListener('visibilitychange',update);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update)}},[running]);
 if(!value)return null;
 return <span className={'trip-countdown countdown-'+value.state} title={value.state==='completed'?'Trip has ended':'Countdown in Indian Standard Time'}>{value.label}{value.text&&<> <b>{value.text}</b></>}</span>;
}
