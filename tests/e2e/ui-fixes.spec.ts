import {goSection} from './navigation';
import {test,expect} from '@playwright/test';
import {newTrip,today,allocate} from '../../shared/domain.mjs';

function date(days:number){const d=new Date(today()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
const portrait='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="120"><rect width="40" height="120" fill="#315b80"/></svg>');

test('trip cards retain full amounts; current/upcoming before completed; mobile filters and portraits stay inside containers',async({page})=>{
 const token=String(Date.now()),names=['Leela','Shree','Prashanth','Navya','Teddy','Shrey','Nandini V','Chethan','Arjun','Meera'];
 const created=[];
 for(const [name,start,end] of [['Done',-10,-8],['Upcoming',1,3],['Ongoing',-1,1]] as const){
  const trip=newTrip({id:'layout-'+name.toLowerCase()+'-'+token,name:'UI '+name+' '+token,location:'Wayanad',start:date(start),end:date(end),budget:11000000,members:names,handler:names[0]});
  const amount=8904600;
  trip.expenses=[{id:'test-expense-'+token,date:trip.start,description:'Villa stay',category:'Stay',method:'UPI',kind:'expense',amount,paid:{[names[0]]:amount},split:allocate(amount,Object.fromEntries(names.map(n=>[n,1])))}];
  const result=await page.request.put('/api/trips/'+trip.id,{data:{trip,op:'layout-'+trip.id}});
  expect(result.ok()).toBeTruthy();created.push(trip);
 }
 const future=created[1],current=created[2],target=current.id;
 // Keep this exact request-count check independent of earlier browser tests.
 // The shared test server accumulates trips; a larger roster can legitimately
 // trigger eviction from the bounded six-trip cache.
 const fixtureIds=new Set(created.map(t=>t.id));
 await page.route('**/api/trips',async route=>{
  if(route.request().method()!=='GET')return route.continue();
  const response=await route.fetch();
  if(!response.ok())return route.fulfill({response});
  const trips=await response.json();
  await route.fulfill({response,json:trips.filter((t:{id:string})=>fixtureIds.has(t.id))});
 });
 let contactRequests=0;
 await page.route('**/api/trips/*/contacts',async route=>{
  if(route.request().url().includes('/'+target+'/contacts')){
   contactRequests++;await route.fulfill({json:names.map((member,i)=>({member,name:member,linked:true,photo:i===0||i===9?portrait:undefined}))});
  }else await route.continue();
 });
 await page.setViewportSize({width:1500,height:900});
 await page.goto('/');
 await expect(page.getByRole('heading',{name:current.name,exact:true})).toBeVisible();
 const order=await page.locator('.trip-card h2').allTextContents();
 expect(order.indexOf(current.name)).toBeLessThan(order.indexOf(future.name));
 expect(order.indexOf(future.name)).toBeLessThan(order.indexOf(created[0].name));
 const checkCards=async()=>expect(await page.locator('.trip-card').evaluateAll(cards=>cards.every(card=>{
  const outer=card.getBoundingClientRect(),elements=card.querySelectorAll('.trip-cost strong,.trip-cost b,.card-bottom .text-button,.trip-utilization small');
  return [...elements].every(e=>{const b=e.getBoundingClientRect();return b.left>=outer.left-1&&b.right<=outer.right+1&&e.scrollWidth<=e.clientWidth+1});
 }))).toBeTruthy();
 await checkCards();
 const card=page.locator('.trip-card').filter({has:page.getByRole('heading',{name:current.name,exact:true})});
 await card.scrollIntoViewIfNeeded();
 await expect(card.locator('.member-roster .member-chip')).toHaveCount(10);
 await expect.poll(()=>contactRequests).toBeGreaterThan(0);
 await expect(card.locator('.avatar-image.is-loaded')).toHaveCount(2);
 await card.getByRole('button',{name:'Member: Leela',exact:true}).click();
 await expect(card.getByRole('status')).toHaveText('Leela');
 await expect(card.getByRole('heading',{name:current.name,exact:true})).toBeVisible();
 await expect(card.locator('.budget-per-traveller-value strong')).toHaveText('₹11,000.00');
 await expect(card.getByText('10 participating travellers')).toBeVisible();
 await page.getByRole('button',{name:'Open '+current.name,exact:true}).click();
 await expect(page.locator('.detail-hero .member-roster .member-chip')).toHaveCount(10);
 await expect(page.locator('.compact-trip-stats .stat').last().locator('strong')).toHaveText('₹11,000.00');
 await expect(page.locator('.detail-hero .avatar-image.is-loaded')).toHaveCount(2);
 expect(await page.locator('.detail-hero .avatar-image.is-loaded').first().evaluate(img=>{
  const frame=img.closest('.avatar')!.getBoundingClientRect(),photo=img.getBoundingClientRect();
  return Math.abs(frame.width-frame.height)<=1&&photo.width<=frame.width&&photo.height<=frame.height&&getComputedStyle(img).objectFit==='cover'
 })).toBeTruthy();
 await goSection(page,'Members');
 await expect(page.getByText('Linked account',{exact:false}).first()).toBeVisible();
 await goSection(page,'Payments');
 await expect(page.getByRole('heading',{name:'Member balances',exact:true})).toBeVisible();
 expect(contactRequests).toBe(1);
 await goSection(page,'Expenses');await page.getByRole('button',{name:'Filters',exact:true}).click();
 for(const width of [320,390,430]){
  await page.setViewportSize({width,height:844});
  await expect(page.getByRole('heading',{name:'Expense history'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await expect(page.locator('.detail-hero .member-roster .member-chip')).toHaveCount(10);
  expect(await page.locator('.detail-hero .member-roster').evaluate(el=>[...el.querySelectorAll('button')].every(b=>b.getBoundingClientRect().right<=innerWidth+1))).toBeTruthy();
  const all=page.locator('.expense-filters select');
  expect(await all.count()).toBe(6);
  expect(await all.evaluateAll(selects=>selects.every(el=>{const rect=el.getBoundingClientRect();return rect.width>=100&&rect.right<=innerWidth&&rect.height>=40&&!!el.closest('label')?.querySelector('span')?.textContent}))).toBeTruthy();
  await page.getByLabel('Filter category').selectOption('Food');
  await expect(page.getByLabel('Filter category')).toHaveValue('Food');
  await page.getByRole('button',{name:'Clear',exact:true}).click();
  await expect(page.getByLabel('Filter category')).toHaveValue('All categories');
 }
 await page.getByRole('button',{name:'All trips',exact:true}).click();
 await checkCards();
 await page.getByRole('button',{name:'Open '+current.name,exact:true}).click();
 await expect(page.locator('.detail-hero .avatar-image.is-loaded')).toHaveCount(2);
 expect(contactRequests).toBe(1);
});
