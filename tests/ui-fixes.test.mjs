import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTrip,sortTrips,today,budgetPerTraveller} from '../shared/domain.mjs';
import {createContactCache} from '../shared/contact-cache.mjs';
const date=days=>{const d=new Date(today()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
const trip=(id,start,end,extra={})=>newTrip({id,name:id,start:date(start),end:date(end),...extra});

test('trip display order prioritizes ongoing, nearest upcoming, then most recently completed without changing source',()=>{
 const old=trip('old',-40,-35),future=trip('future',5,7),soon=trip('soon',2,3),current=trip('current',-1,1),completed=trip('completed',-4,-2),manual=trip('marked-complete',1,2,{completed:true}),archived=trip('archived',-15,-10,{archived:true});
 const source=[old,future,soon,completed,archived,current,manual];
 assert.deepEqual(sortTrips(source).map(t=>t.id),['current','soon','future','marked-complete','completed','old','archived']);
 assert.deepEqual(source.map(t=>t.id),['old','future','soon','completed','archived','current','marked-complete']);
});

test('contact cache coalesces prefetch and multiple tabs, respects TTL, force refresh and account isolation',async()=>{
 let now=100,calls=0,resolve;
 const cache=createContactCache(()=>{calls++;return new Promise(r=>{resolve=r})},{now:()=>now,ttl:25});
 const prefetched=cache.load('trip-a'),header=cache.load('trip-a'),members=cache.load('trip-a',{force:true});
 await Promise.resolve();assert.equal(calls,1);assert.equal(prefetched,header);assert.equal(header,members);
 const photos=[{member:'Leela',photo:'shared'}];resolve(photos);
 assert.deepEqual(await header,photos);assert.deepEqual(cache.peek('trip-a'),photos);
 assert.deepEqual(await cache.load('trip-a'),photos);assert.equal(calls,1);
 now=126;assert.equal(cache.peek('trip-a'),undefined);
 const updated=cache.load('trip-a');await Promise.resolve();assert.equal(calls,2);resolve([]);await updated;
 const other=createContactCache(async()=>[{member:'Other'}]);assert.equal(other.peek('trip-a'),undefined);assert.deepEqual(await other.load('trip-a'),[{member:'Other'}]);
 const pending=cache.load('trip-a',{force:true});await Promise.resolve();cache.clear();resolve(photos);await pending;assert.equal(cache.peek('trip-a'),undefined);
});

test('contact failure never keeps old media and revoked trips are removed',async()=>{
 let deny=false;
 const cache=createContactCache(async id=>{if(deny)throw new Error('Trip not found');return [id]});
 await cache.load('one');await cache.load('two');cache.retain(['two']);
 assert.equal(cache.peek('one'),undefined);assert.deepEqual(cache.peek('two'),['two']);
 deny=true;await assert.rejects(cache.load('two',{force:true}),/Trip not found/);assert.equal(cache.peek('two'),undefined);
});


test('open-trip contact cache survives concurrent preview requests, still expires and revokes',async()=>{
 let now=0,calls=0;
 const waiting=new Map();
 const cache=createContactCache(id=>{calls++;return new Promise(resolve=>waiting.set(id,resolve))},{max:2,ttl:25,now:()=>now});
 const release=cache.hold('open');
 const open=cache.load('open'),a=cache.load('a'),b=cache.load('b'),c=cache.load('c');
 await Promise.resolve();waiting.get('open')(['open']);await open;
 for(const [key,pending] of [['a',a],['b',b],['c',c]]){waiting.get(key)([key]);await pending}
 assert.deepEqual(cache.peek('open'),['open']);assert.deepEqual(await cache.load('open'),['open']);assert.equal(calls,4);
 now=26;assert.equal(cache.peek('open'),undefined);
 const updated=cache.load('open');await Promise.resolve();waiting.get('open')(['fresh']);await updated;
 assert.deepEqual(cache.peek('open'),['fresh']);
 cache.retain(['c']);assert.equal(cache.peek('open'),undefined);
 release();release(); // Release is safe even after revocation.
});

test('budget per traveller: full scheduled roster, exact minor-unit rounding, zero members and no mutation',()=>{
 const names=Array.from({length:10},(_,i)=>'Traveller '+(i+1));
 const t=newTrip({name:'Wayanad',start:'2026-12-31',end:'2027-01-03',budget:8000000,members:names,handler:names[0]});
 const before=structuredClone(t);assert.deepEqual(budgetPerTraveller(t),{count:10,amount:800000});assert.deepEqual(t,before);
 // A late arrival and an early departure within the trip both count once.
 t.memberDates={[names[0]]:{from:'2027-01-02',left:''},[names[1]]:{from:'2026-12-31',left:'2027-01-01'}};
 assert.deepEqual(budgetPerTraveller(t),{count:10,amount:800000});
 // Participants who left before the trip, join after the trip, or have zero days do not count.
 t.memberDates[names[2]]={from:'2026-12-20',left:'2026-12-31'};
 t.memberDates[names[3]]={from:'2027-01-04',left:''};
 t.memberDates[names[4]]={from:'2027-01-02',left:'2027-01-02'};
 assert.deepEqual(budgetPerTraveller(t),{count:7,amount:1142857});
 assert.deepEqual(budgetPerTraveller({...t,budget:0}),{count:7,amount:0});
 assert.deepEqual(budgetPerTraveller({...t,members:[]}),{count:0,amount:null});
 assert.deepEqual(budgetPerTraveller({...t,memberDates:Object.fromEntries(names.map(m=>[m,{from:'2027-01-04',left:''}]))}),{count:0,amount:null});
});
