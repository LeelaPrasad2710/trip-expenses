import type {Page} from '@playwright/test';
export async function goSection(page:Page,section:string){
 const nav=page.getByRole('navigation',{name:'Trip sections'});
 const map:Record<string,[string,string?]>={Expenses:['Expenses'],Payments:['Payments'],Settlements:['Payments'],Members:['Members'],Invitations:['Members','Invitations'],Plan:['Trip plan'],Notes:['Trip plan','Notes'],Bookings:['Trip plan','Bookings'],Tasks:['Trip plan','Tasks'],Groups:['Members','Groups, vehicles & couples'],Gallery:['Photos & files'],Documents:['Photos & files','Files'],BillInbox:['Expenses','Saved bills'],Travel:['Locations'],Personal:['Expenses','Personal expenses'],Sharing:['More','Reports & settings'],Analytics:['More']};
 const [main,sub]=map[section]||[section];await nav.getByRole('button',{name:main,exact:!['Expenses','Members'].includes(main)}).click();if(sub)await page.getByRole('navigation',{name:'Section options'}).getByRole('button',{name:sub,exact:true}).click();
}
