import {useEffect,useRef,useState} from 'react';
import {Capacitor,registerPlugin} from '@capacitor/core';

type Route='music'|'stories';
type Selection={ageMonths:number;caregiverPresent:boolean;route:Route};
export interface ProofExchangePort {
 available(confirmed:{ageMonths:number;caregiverPresent:boolean}):Promise<{available:boolean;routes?:Route[]}>;
 exportRequest(request:Selection):Promise<{saved:boolean}>;
 answerChallenge(request:Selection):Promise<{saved:boolean}>;
 cancel():Promise<void>;
}
const native=registerPlugin<ProofExchangePort>('LifeSayStandaloneProofExchange');
const labels:Record<Route,string>={music:'课程音乐',stories:'课程故事'};
const nativePort=()=>Capacitor.getPlatform()==='android'?native:undefined;
export function StandaloneProofExchange({ageMonths,caregiverPresent,onlyRoute,port=nativePort()}:
 {ageMonths:number;caregiverPresent:boolean;onlyRoute?:Route|undefined;port?:ProofExchangePort}){
 const [routes,setRoutes]=useState<Route[]>([]),[selected,setSelected]=useState<Route|null>(null);
 const [stage,setStage]=useState<'ready'|'pending'|'done'>('ready');
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const version=useRef(0),pending=useRef(false);
 const eligible=caregiverPresent&&Number.isInteger(ageMonths)&&ageMonths>=36&&ageMonths<=71;
 useEffect(()=>{
  const v=++version.current;
  setRoutes([]);setSelected(null);setNotice('');setStage('ready');
  if(eligible&&port)void port.available({ageMonths,caregiverPresent}).then(result=>{
   if(version.current!==v||result.available!==true)return;
   const allowed=(['music','stories'] as const).filter(route=>(!onlyRoute||route===onlyRoute)&&result.routes?.includes(route));
   setRoutes(allowed);setSelected(allowed[0]??null);
  }).catch(()=>{});
  return()=>{++version.current;if(port)void port.cancel().catch(()=>{});};
 },[eligible,ageMonths,caregiverPresent,onlyRoute,port]);
 if(!eligible||!port||!selected||routes.length===0)return null;
 const provenPort=port;
 async function action(next:'export'|'answer'|'cancel'){
  if(pending.current||!selected||!routes.includes(selected))return;
  pending.current=true;setBusy(true);
  const v=version.current;
  try{
   if(next==='cancel'){await provenPort.cancel();if(version.current!==v)return;setStage('ready');setNotice('已取消本次申请。');return;}
   const input={route:selected,ageMonths,caregiverPresent:true};
   const r=next==='export'?await provenPort.exportRequest(input):await provenPort.answerChallenge(input);
   if(version.current!==v){await provenPort.cancel().catch(()=>{});return;}
   if(!r.saved)throw Error('FILE_NOT_SAVED');
   setStage(next==='export'?'pending':'done');
   setNotice(next==='export'?'申请文件已保存。收到挑战文件后，在此选择文件并导出证明。':'证明文件已保存。收到许可后，请在本页导入资源。');
  }catch{
   if(version.current===v){setStage('ready');setNotice('未能完成文件操作，请重新导出申请。');}
  }finally{pending.current=false;setBusy(false);}
 }
 return <section aria-label="单机验收文件交换">
  <h2>单机验收</h2>
  <label>选择验收资源<select value={selected} disabled={busy||stage==='pending'} onChange={event=>{
   const next=event.target.value;if(next==='music'||next==='stories'){setSelected(next);setNotice('');setStage('ready');}
  }}>{routes.map(route=><option key={route} value={route}>{labels[route]}</option>)}</select></label>
  <button type="button" disabled={busy||stage==='pending'} onClick={()=>{void action('export');}}>导出设备申请</button>
  <button type="button" disabled={busy||stage!=='pending'} onClick={()=>{void action('answer');}}>导入挑战并导出证明</button>
  {stage==='pending'&&<button type="button" disabled={busy} onClick={()=>{void action('cancel');}}>取消本次申请</button>}
  <p role="status">{notice}</p>
 </section>;
}