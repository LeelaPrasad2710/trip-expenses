import {budgetPerTraveller,money,type Trip} from '../../shared/domain.mjs';
export default function BudgetPerTraveller({trip}:{trip:Trip}){
 const {count,amount}=budgetPerTraveller(trip);
 return <div className="budget-per-traveller" aria-label="Estimated budget per traveller">
  <div className="budget-per-traveller-label"><span>Budget per traveller</span><small>{count?count+' participating traveller'+(count===1?'':'s'):'No participating travellers'}</small></div>
  <div className="budget-per-traveller-value"><strong>{amount===null?'—':money(amount,trip.currency)}</strong>{amount!==null&&<small>Estimated per person</small>}</div>
 </div>;
}
