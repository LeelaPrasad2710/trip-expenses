import {test,expect} from '@playwright/test';
import {newTrip,id} from '../../shared/domain.mjs';
import {goSection} from './navigation';
test('new grouped navigation and compact mobile filters, coordination and report scope',async({page})=>{
 const trip=newTrip({name:'New trip navigation '+Date.now(),members:['Leela (demo)','Alice'],handler:'Leela (demo)',budget:800000});
 expect((await page.request.put('/api/trips/'+trip.id,{data:{trip,op:id()}})).ok()).toBeTruthy();
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.getByRole('button',{name:'Open '+trip.name,exact:true}).click();
 await expect(page.getByRole('navigation',{name:'Trip sections'})).toBeVisible();
 await goSection(page,'Expenses');await expect(page.getByLabel('Filter category')).not.toBeVisible();
 await page.getByRole('button',{name:'Filters',exact:true}).click();await expect(page.getByLabel('Filter category')).toBeVisible();
 await goSection(page,'Tasks');await expect(page.getByText('My packing list (private)',{exact:true})).toBeVisible();
 await page.getByPlaceholder('Add personal packing item').fill('Pack charger');await page.getByPlaceholder('Add personal packing item').locator('..').getByRole('button').click();
 await expect(page.getByText('Pack charger',{exact:true})).toBeVisible();
 await goSection(page,'Sharing');await expect(page.getByLabel('Export scope')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});
