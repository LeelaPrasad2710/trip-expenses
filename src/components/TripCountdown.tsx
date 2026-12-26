import {useState,useEffect} from 'react';
import type {Trip} from '../../shared/domain.mjs';
export default function TripCountdown({trip}:{trip:Trip}){
 const [now,setNow]=useState(Date.now());useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(t)},[]);
 const ms=Date.parse(trip.departureAt||trip.start+'T00:00:00+05:30')-now;if(ms<=0||trip.completed||trip.archived||trip.deleted)return null;
 const min=Math.ceil(ms/60000);return <span className="trip-countdown">{trip.departureAt?'Departure in':'Trip starts in'} {Math.floor(min/1440)}d {Math.floor(min%1440/60)}h {min%60}m (IST)</span>
}
