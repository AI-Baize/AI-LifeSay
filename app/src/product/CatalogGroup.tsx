import {useState,type ReactNode} from 'react';
export function CatalogGroup<T>({title,items,limit,render}:{title:string;items:T[];limit:number;render:(item:T)=>ReactNode}){
 const [expanded,setExpanded]=useState(false);
 if(!items.length)return null;
 return <section className="catalog-section">
   <div className="catalog-heading"><h3>{title} · {items.length}</h3>
    {items.length>limit&&<button aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'收起 ↑':'全部 '+items.length+' ›'}</button>}
   </div>
   <div className="ux-listen-grid">{items.slice(0,expanded?items.length:limit).map(render)}</div>
 </section>
}
