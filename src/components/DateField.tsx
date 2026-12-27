import type {InputHTMLAttributes} from 'react';
// Safari's native date control has an intrinsic minimum width and does not
// render a placeholder when empty. Keep the actual accessible native input.
export default function DateField({value,...rest}:InputHTMLAttributes<HTMLInputElement>){
 return <span className={'date-control'+(!value?' date-empty':'')}><input {...rest} type="date" value={value}/>{!value&&<span className="date-placeholder" aria-hidden="true">Select date</span>}</span>
}
