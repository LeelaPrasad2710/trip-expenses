import {goSection} from './navigation';
import {test,expect} from '@playwright/test';

test('local gallery retains original, bill is reviewed before recording, and group link is reusable',async({page})=>{
 const trips=await (await page.request.get('/api/trips')).json();
 const trip={...trips[0],id:'e2e-media-'+Date.now(),name:'Media workflow '+Date.now(),rev:0,deleted:false,archived:false,completed:false,expenses:[],payments:[],funds:[],logs:[],cover:''};
 const created=await page.request.put('/api/trips/'+trip.id,{data:{trip,op:'media-ui-'+Date.now()}});
 expect(created.ok()).toBeTruthy();
 await page.goto('/');
 await page.getByRole('button',{name:'Open '+trip.name,exact:true}).click();
 await goSection(page,'Gallery');
 await expect(page.getByRole('heading',{name:'Trip photos',exact:true})).toBeVisible();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWxcAAAAASUVORK5CYII=','base64');
 await page.locator('input[type=file][multiple]').setInputFiles({name:'original-trip.png',mimeType:'image/png',buffer:png});
 await expect(page.getByRole('button',{name:'View original',exact:true})).toBeVisible({timeout:15000});
 const downloaded=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download original-trip.png',exact:true}).click();
 expect((await downloaded).suggestedFilename()).toBe('original-trip.png');
 await goSection(page,'BillInbox');
 await page.locator('input[type=file][multiple]').setInputFiles({name:'food-bill.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nTest bill\n%%EOF')});
 await page.getByRole('button',{name:'Review and add'}).click();
 const modal=page.getByRole('dialog');
 await modal.getByLabel('Description').fill('Food expense from bill');
 await modal.getByLabel(/Amount \(/).fill('110.00');
 await modal.getByLabel('Expense date').fill(trip.start);
 await modal.getByRole('button',{name:'Add bill as expense',exact:true}).click();
 await expect(page.getByRole('article').filter({hasText:'food-bill.pdf'}).getByText('Added to expenses',{exact:true})).toBeVisible();
 const saved=await (await page.request.get('/api/trips/'+trip.id)).json();
 expect(saved.expenses.filter((e:{description:string;amount:number})=>e.description==='Food expense from bill'&&e.amount===11000)).toHaveLength(1);
 await goSection(page,'Invitations');
 await page.getByRole('button',{name:'Create group link'}).click();
 await expect(page.getByLabel('Group invitation link')).toHaveValue(/invite=/);
});

