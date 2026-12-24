import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTrip,sortTrips,today} from '../shared/domain.mjs';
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
