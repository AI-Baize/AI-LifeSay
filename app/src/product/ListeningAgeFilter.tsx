import {useState} from 'react';
export type AgeSelection=number[];
const ranges=[{min:0,max:5},{min:6,max:11},{min:12,max:17},{min:18,max:23},{min:24,max:35},{min:36,max:47},{min:48,max:59},{min:60,max:71}];
const label=(range:{min:number;max:number})=>range.min+'–'+range.max+' 个月';
const ages=(range:{min:number;max:number})=>Array.from({length:range.max-range.min+1},(_,i)=>range.min+i);
export function matchesAgeStage(selection:AgeSelection,stage:string){
 if(!selection.length)return true;
 const [min,max]=stage.split('–').map(x=>parseInt(x,10));
 return selection.some(age=>age>=min!&&age<=max!);
}
export const schoolAgeSelected=(selection:AgeSelection)=>!selection.length||selection.some(age=>age>=36&&age<=71);
export function ListeningAgeFilter({context="音乐",selection,actualAge,caregiver,onSelection,onAge,onCaregiver}:{
 context?:string;selection:AgeSelection;actualAge:string;caregiver:boolean;
 onSelection:(selection:AgeSelection)=>void;onAge:(age:string)=>void;onCaregiver:(caregiver:boolean)=>void;
}){
 const [open,setOpen]=useState(false);
 const selected=new Set(selection);
 const schoolAges=Array.from({length:36},(_,i)=>i+36).filter(age=>!selection.length||selected.has(age));
 const [exactOpen,setExactOpen]=useState(false);
 const toggleMonth=(age:number)=>onSelection((selected.has(age)?selection.filter(value=>value!==age):[...selection,age]).sort((a,b)=>a-b));
 const summary=!selection.length?'全部（0–71 个月）':ranges.filter(range=>ages(range).some(age=>selected.has(age))).map(range=>ages(range).every(age=>selected.has(age))?label(range):ages(range).filter(age=>selected.has(age)).map(age=>age+' 个月').join('、')).join('、');
 const toggle=(range:{min:number;max:number})=>{
   const group=ages(range);const all=group.every(age=>selected.has(age));
   onSelection((all?selection.filter(age=>age<range.min||age>range.max):[...new Set([...selection,...group])]).sort((a,b)=>a-b));
 };
 return <div className="listen-age-filter">
   <button type="button" className="listen-age-summary" aria-expanded={open} aria-label="孩子月龄，多选" onClick={()=>setOpen(!open)}>月龄{selection.length?" · "+selection.length:""}<span className="sr-only">{summary}</span> <span aria-hidden="true">{open?'⌃':'⌄'}</span></button>
   {open&&<div className="listen-age-panel" role="group" aria-label="孩子月龄选项">
      <label><input type="checkbox" checked={!selection.length} onChange={()=>onSelection([])}/>全部（0–71 个月）</label>
      <div className="listen-age-options">{ranges.map(range=><label key={range.min}><input type="checkbox" checked={ages(range).every(age=>selected.has(age))} onChange={()=>toggle(range)}/>{label(range)}</label>)}</div>
      <button className="listen-age-exact-toggle" type="button" aria-expanded={exactOpen} onClick={()=>setExactOpen(!exactOpen)}>{exactOpen?'收起逐月选项':'按具体月龄选择'}</button>
      {exactOpen&&<div className="listen-age-months" role="group" aria-label="具体月龄">{Array.from({length:72},(_,age)=><label key={age}><input type="checkbox" checked={selected.has(age)} onChange={()=>toggleMonth(age)}/>{age} 月</label>)}</div>}
      <div className="age-buttons"><button type="button" onClick={()=>onSelection([])}>重置</button><button className="primary" type="button" onClick={()=>{setOpen(false);setExactOpen(false)}}>完成</button></div>
   </div>}
   {context!=="熏听"&&schoolAgeSelected(selection)&&<details className="listen-admission">
    <summary>查看更多亲子{context}</summary>
    <label>孩子的实际月龄<select aria-label="实际月龄" value={actualAge} onChange={e=>{onAge(e.target.value);onCaregiver(false)}}><option value="">请选择实际月龄</option>{schoolAges.map(age=><option key={age} value={age}>{age} 个月</option>)}</select></label>
    {actualAge!==''&&<label><input type="checkbox" checked={caregiver} onChange={e=>onCaregiver(e.target.checked)}/>家长陪同使用</label>}
   </details>}
 </div>;
}
