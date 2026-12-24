import {newTrip,id,today,allocate} from '../shared/domain.mjs';
export function sample(){
 const t=newTrip({name:'Coorg weekend',location:'Kodagu, Karnataka',start:today(),end:today(),budget:2500000,members:['Leela','Nandini','Arjun','Priya'],handler:'Leela'});
 for(const [description,category,amount,payer] of [['Resort booking','Stay',850000,'Leela'],['Fuel and tolls','Transport',260000,'Arjun'],['Lunch at Madikeri','Food',145000,'Nandini'],['Waterfall entry','Activities',80000,'Leela']]){
  t.expenses.push({id:id(),date:today(),description,category,amount,method:'UPI',paid:{[payer]:amount},split:allocate(amount,Object.fromEntries(t.members.map(m=>[m,1]))),kind:'expense',approved:true});
 }
 t.checklist=[{id:id(),text:'Confirm resort reservation',done:true},{id:id(),text:'Pack rain jackets',done:false}];
 t.itinerary=[{id:id(),date:today(),text:'Coffee estate and Abbey Falls',estimate:150000}];
 return t;
}
