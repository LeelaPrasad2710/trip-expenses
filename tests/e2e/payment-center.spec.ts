import {goSection} from './navigation';
import {test,expect} from '@playwright/test';
import {newTrip,today,id,allocate} from '../../shared/domain.mjs';

test('mobile date inputs and itinerary, long checklist URL, advance request, confirmed partial payment and payment deep link',async({page})=>{
 const names=['Leela (demo)','Nandini','Arjun','Priya','Meera','Shrey','Chethan','Navya','Teddy','Shree'];
 const trip=newTrip({id:'payments-layout-'+Date.now(),name:'Wayanad payments '+Date.now(),location:'Wayanad',members:names,handler:names[0],budget:8000000,checklist:[{id:id(),text:'Stay video - https://example.com/'+('verylongurlsegment'.repeat(12)),done:false}]});
 const result=await page.request.put('/api/trips/'+trip.id,{data:{trip,op:id()}});expect(result.ok()).toBeTruthy();
 await page.goto('/');await page.getByRole('button',{name:'Open '+trip.name,exact:true}).click();await goSection(page,'Expenses');
 await expect(page.getByRole('heading',{name:'Expense history'})).toBeVisible();
 async function noOverlap(a:string,b:string){
  const first=await page.locator(a).boundingBox(),second=await page.locator(b).boundingBox();
  expect(first).toBeTruthy();expect(second).toBeTruthy();
  const x=first!,y=second!;expect(x.x+x.width<=y.x+1||y.x+y.width<=x.x+1||x.y+x.height<=y.y+1||y.y+y.height<=x.y+1).toBeTruthy();
 }
 for(const width of [320,390,430,768,1240]){
  await page.setViewportSize({width,height:844});
  await goSection(page,'Expenses');if(!await page.getByLabel('From date').isVisible())await page.getByRole('button',{name:'Filters',exact:true}).click();
  await noOverlap('input[aria-label="From date"]','input[aria-label="To date"]');
  expect(await page.locator('.expense-date-field input').evaluateAll(elements=>elements.every(el=>{const rect=el.getBoundingClientRect(),label=el.closest('label')!.getBoundingClientRect();return rect.width>90&&rect.left>=label.left-1&&rect.right<=label.right+1}))).toBeTruthy();
  await page.getByLabel('From date').fill('2026-12-31');await page.getByLabel('To date').fill('2026-12-01');await expect(page.getByText('From date must be on or before To date.')).toBeVisible();
  await page.getByRole('button',{name:'Clear',exact:true}).click();
  await goSection(page,'Plan');await expect(page.getByRole('heading',{name:'Daily plan'})).toBeVisible();
  await noOverlap('.itinerary-fields input[type=date]','.itinerary-fields input[type=number]');
  await noOverlap('.checklist-text','.checklist-row .icon-button');
  expect(await page.locator('.plan-grid').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 }
 await page.setViewportSize({width:390,height:844});
 await goSection(page,'Payments');
 await expect(page.getByRole('heading',{name:'Trip payments'})).toBeVisible();
 await page.getByRole('button',{name:'Request advance',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('Advance for Nandini')).toHaveValue('8000');
 await dialog.getByRole('button',{name:'Create & get group link'}).click();
 await expect(page.getByRole('heading',{name:'Trip advance',exact:true})).toBeVisible();
 const round=page.locator('.pay-round').first();
 await round.locator('.pay-request').filter({hasText:'Nandini'}).getByRole('button',{name:'Record payment',exact:true}).click();
 await page.getByRole('dialog').getByLabel('Actual amount paid').fill('4000');
 await page.getByRole('dialog').getByLabel('Reference / UTR').fill('TEST-ADVANCE-001');
 await page.getByRole('dialog').getByLabel('This money actually changed hands (not just a request).').check();
 await page.getByRole('dialog').getByLabel('I have verified the recipient received this exact amount; confirm it now. Otherwise await verification.').check();
 await page.getByRole('dialog').getByRole('button',{name:'Record confirmed payment',exact:true}).click();
 await expect(round.getByText('Partially paid',{exact:true})).toBeVisible();
 const center=await (await page.request.get('/api/trips/'+trip.id+'/payment-center')).json();
 const requestRound=center.rounds[0];
 expect(requestRound.requests.find((r:{from:string})=>r.from==='Nandini').paid).toBe(400000);
 await page.goto('/?payment='+trip.id+'&round='+requestRound.id);
 await expect(page.getByRole('heading',{name:'Trip payments'})).toBeVisible();
 // The money handler sees incoming requests via the common link, with no bank integration.
 await expect(page.locator('.pay-highlight')).toBeVisible();
 await page.getByRole('button',{name:'Payment history',exact:true}).click();
 await expect(page.getByText('TEST-ADVANCE-001',{exact:false})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('review and publish exact final settlement; final requests become stale on expense edit',async({page})=>{
 const names=['Leela (demo)','Nandini'];
 const amount=100000;const trip=newTrip({id:'payments-final-'+Date.now(),name:'Final review '+Date.now(),members:names,handler:names[0],budget:amount,expenses:[{id:id(),date:today(),description:'Hotel',category:'Stay',method:'UPI',kind:'expense',amount,paid:{[names[0]]:amount},split:allocate(amount,Object.fromEntries(names.map(m=>[m,1]))),approved:true}],completed:true});
 expect((await page.request.put('/api/trips/'+trip.id,{data:{trip,op:id()}})).ok()).toBeTruthy();
 await page.goto('/?payment='+trip.id);
 await page.getByRole('button',{name:'Final settlement',exact:true}).click();
 await page.getByRole('button',{name:'Review & publish',exact:true}).click();
 const dialog=page.getByRole('dialog');await expect(dialog.getByRole('button',{name:'Publish final requests'})).toBeDisabled();
 await dialog.getByLabel('I reviewed actual splits, advances and all recipient accounts.').check();
 await dialog.getByRole('button',{name:'Publish final requests'}).click();
 await expect(page.getByText('Reviewed final settlement has been published.',{exact:true})).toBeVisible();
 let current=await (await page.request.get('/api/trips/'+trip.id)).json();
 // Reopen a completed trip before editing expenses.
 current=await (await page.request.put('/api/trips/'+trip.id,{data:{trip:{...current,completed:false},op:id()}})).json();
 const more={...current.expenses[0],id:id(),description:'Extra expense'};
 expect((await page.request.put('/api/trips/'+trip.id,{data:{trip:{...current,expenses:[...current.expenses,more]},op:id()}})).ok()).toBeTruthy();
 await page.reload();await page.getByRole('button',{name:'Final settlement',exact:true}).click();
 await expect(page.getByText('The previous final plan is outdated.',{exact:false})).toBeVisible();
});
