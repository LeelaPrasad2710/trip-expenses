import {goSection} from './navigation';
import {test,expect} from '@playwright/test';
test('travel tools work without background GPS, allow manual notes, check-ins and private expenses',async({page,context})=>{
 const trips=await (await page.request.get('/api/trips')).json();
 const trip={...trips[0],id:'e2e-travel-'+Date.now(),name:'Journey '+Date.now(),rev:0,deleted:false,archived:false,completed:false,expenses:[],payments:[],funds:[],logs:[],cover:''};
 expect((await page.request.put('/api/trips/'+trip.id,{data:{trip,op:'travel-ui-'+Date.now()}})).ok()).toBeTruthy();
 await context.grantPermissions(['geolocation']);await context.setGeolocation({latitude:11.6,longitude:76.1,accuracy:10});
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.getByRole('button',{name:'Open '+trip.name,exact:true}).click();
 await goSection(page,'Travel');
 await page.getByRole('button',{name:'Share current location / check in'}).click();
 let dialog=page.getByRole('dialog');await dialog.getByLabel('Name / title').fill('Villa arrival');
 await dialog.getByRole('button',{name:'Use current location'}).click();
 await expect(dialog.getByText('11.60000, 76.10000')).toBeVisible();
 await dialog.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByRole('button',{name:'1. Villa arrival'})).toBeVisible();
 await goSection(page,'Notes');
 await page.getByRole('main').getByRole('button',{name:'Add',exact:true}).click();
 dialog=page.getByRole('dialog');await dialog.getByLabel('Name / title').fill('Arrival details');await dialog.getByLabel('Notes / details').fill('Reached at noon.');await dialog.getByLabel('Pin for everyone').check();await dialog.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByText('Reached at noon.')).toBeVisible();
 await goSection(page,'Personal');
 await page.getByRole('main').getByRole('button',{name:'Add',exact:true}).click();
 dialog=page.getByRole('dialog');await dialog.getByLabel('Name / title').fill('Personal souvenir');await dialog.getByLabel(/Amount \(/).fill('150');await dialog.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByText('Personal souvenir')).toBeVisible();
 const ledger=await (await page.request.get('/api/trips/'+trip.id)).json();
 expect(ledger.expenses).toHaveLength(0);expect(JSON.stringify(ledger)).not.toContain('Personal souvenir');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2)).toBeTruthy();
});

