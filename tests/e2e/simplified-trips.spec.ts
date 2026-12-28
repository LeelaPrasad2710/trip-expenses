import {test,expect} from '@playwright/test';
import {newTrip,today,id} from '../../shared/domain.mjs';
import {goSection} from './navigation';
test('simple removal, new-trip resplit disabled, vehicle picker, payment tab and refresh',async({page})=>{
 const names=['Leela (demo)','Alice','Bob'];
 const trip=newTrip({name:'Simple trip '+Date.now(),members:names,handler:names[0],budget:7150000,start:today(),end:today()});
 const saved=await (await page.request.put('/api/trips/'+trip.id,{data:{trip,op:id()}})).json();
 await page.request.post('/api/trips/'+trip.id+'/coordination',{data:{action:'save',kind:'vehicles',version:0,item:{title:'Car A',members:[names[0],'Alice'],capacity:4}}});
 await page.goto('/');await page.getByRole('button',{name:'Open '+trip.name,exact:true}).click();await expect(page.getByText('Budget / traveller',{exact:true})).toBeVisible();
 await goSection(page,'Members');await expect(page.getByRole('button',{name:'Resplit expenses',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Remove member'}).last().click();const modal=page.getByRole('dialog');await expect(modal.getByText(/2 remaining travellers/)).toBeVisible();await modal.getByRole('button',{name:'Remove and resplit'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 const result=await (await page.request.get('/api/trips/'+trip.id)).json();expect(result.members).toEqual(names.slice(0,2));expect(result.rev).toBeGreaterThan(saved.rev);
 await goSection(page,'Expenses');await page.getByRole('button',{name:'Add expense',exact:true}).first().click();await expect(modal).toBeVisible();await modal.getByRole('combobox',{name:'Category',exact:true}).selectOption('Transport');await modal.getByRole('combobox',{name:'Vehicle',exact:true}).selectOption({label:'Car A'});await modal.getByRole('button',{name:'Split among vehicle passengers'}).click();await modal.getByLabel('Description').fill('Fuel');await modal.getByLabel('Amount',{exact:true}).fill('1000');await modal.getByRole('button',{name:'Save expense',exact:true}).click();await expect(page.getByText('Vehicle: Car A',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('Synced',{exact:true})).toBeVisible();
 await expect.poll(async()=>{const response=await page.request.get('/api/trips/'+trip.id);const live=await response.json();const expense=live.expenses?.find(e=>e.description==='Fuel');return expense&&{vehicle:expense.vehicleName,amount:expense.amount,split:expense.split}}).toEqual({vehicle:'Car A',amount:100000,split:{[names[0]]:50000,Alice:50000}});
 await page.reload();await expect(page.getByRole('heading',{name:'Expense history'})).toBeVisible();
 await goSection(page,'Payments');await page.getByRole('navigation',{name:'Section options'}).getByRole('button',{name:'Pay someone',exact:true}).click();await expect(page.getByRole('heading',{name:'Pay someone',exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Pay someone',exact:true})).toBeVisible();
});
