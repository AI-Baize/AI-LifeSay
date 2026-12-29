import {CatalogGroup} from './CatalogGroup';
import {useEffect,useRef,useState} from 'react';
import {Capacitor,registerPlugin} from '@capacitor/core';

import {StandaloneProofExchange} from './StandaloneProofExchange';

type Cue={text:string;text_zh:string;speaker:string;start:number;end:number};
type Page={image:string;audio:string;cues:readonly Cue[]};
type Item={id:string;title:string;kind:'rhythm'|'story';pages:readonly Page[]};
type Handle={handle:string;scope:string;archiveHash?:string;catalogDigest:string;catalog:readonly Item[]};
type StoredRow={archiveHash:string;scope:string;kind:'rhythm'|'story';paid:boolean};
type Pointer=Pick<Handle,'handle'|'catalogDigest'>;
export interface StandalonePort {
 status():Promise<{available:boolean;reason?:string}>;
 openFromPicker(context:{ageMonths:number;caregiverPresent:boolean;requestedKind?:'rhythm'|'story'}):Promise<Handle>;
 listStored?(context:{requestedKind?:'rhythm'|'story'}):Promise<{stored:readonly StoredRow[]}>;
 openStored?(context:{archiveHash:string;ageMonths:number;caregiverPresent:boolean;requestedKind?:'rhythm'|'story'}):Promise<Handle>;
 readImage(request:Pointer&{asset:string}):Promise<{mime:'image/webp';data:string}>;
 playProtected(request:Pointer&{asset:string}):Promise<void>;
 stop():Promise<void>;
 addListener?(name:'standalonePosition',listener:(position:{handle:string;itemId:string;page:number;scope:string})=>void):Promise<{remove:()=>Promise<void>}>;
 closeArchive(request:{handle:string}):Promise<void>;
}
const bridge=registerPlugin<StandalonePort>('LifeSayStandaloneProtected');
const portOnDevice=()=>Capacitor.getPlatform()==='android'?bridge:undefined;
const pointer=({handle,catalogDigest}:Handle)=>({handle,catalogDigest});
const opError='暂时无法读取或播放此资源。请从已导入课程重新打开；如许可无效，请导入有效许可。';
export function StandaloneListenEntry({port=portOnDevice(),onlyKind,catalogAge,catalogCaregiver,catalogOnly=false,filter=''}:{port?:StandalonePort;onlyKind?:'rhythm'|'story';catalogAge?:string;catalogCaregiver?:boolean;catalogOnly?:boolean;filter?:string}){
 const [available,setAvailable]=useState(false),[ownAge,setAge]=useState(''),[ownAttending,setAttending]=useState(false);
 const age=catalogOnly?(catalogAge??''):ownAge, attending=catalogOnly?!!catalogCaregiver:ownAttending;
 const validAge=age!==''&&Number.isInteger(Number(age))&&Number(age)>=36&&Number(age)<=71;
 const [entries,setEntries]=useState<{row:StoredRow;item:Item;cover?:string}[]>([]);
 const catalogueJob=useRef<Promise<void>>(Promise.resolve());
 const contextGeneration=useRef(0);
 const [stored,setStored]=useState<readonly StoredRow[]>([]);
 const [handle,setHandle]=useState<Handle|null>(null),[item,setItem]=useState<Item|null>(null),[index,setIndex]=useState(0);
 const [image,setImage]=useState<{page:Page;src:string}|null>(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const live=useRef(true),pending=useRef(false),active=useRef<Handle|null>(null),pageGeneration=useRef(0);
 const page=item?.pages[index];
 useEffect(()=>{
   live.current=true;let current=true;
   if(port)void port.status().then(x=>{if(current)setAvailable(x.available===true)}).catch(()=>{if(current)setAvailable(false)});
   return()=>{current=false;live.current=false;const old=active.current;active.current=null;if(old&&port)void port.closeArchive({handle:old.handle}).catch(()=>{});};
 },[port]);
 useEffect(()=>{
   const gen=++pageGeneration.current;
   setImage(null);
   if(!page||!handle||!port)return;
   let objectUrl='';
   void port.readImage({...pointer(handle),asset:page.image}).then(data=>{
      if(gen!==pageGeneration.current||!live.current)return;
      if(data.mime!=='image/webp'||data.data.length>16*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.data))throw Error('INVALID_IMAGE_PAYLOAD');
      const bytes=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0));
      try{
        if(bytes.length<12||String.fromCharCode(...bytes.subarray(0,4))!=='RIFF'||String.fromCharCode(...bytes.subarray(8,12))!=='WEBP')throw Error('INVALID_WEBP_IMAGE');
        objectUrl=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));
        if(gen===pageGeneration.current&&live.current)setImage({page,src:objectUrl});
        else{URL.revokeObjectURL(objectUrl);objectUrl='';}
      }finally{bytes.fill(0);}
   }).catch(()=>{if(gen===pageGeneration.current&&live.current)setNotice(opError);});
   return()=>{++pageGeneration.current;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[page,handle,port]);
 useEffect(()=>{
   if(!port?.addListener)return;
   let disposed=false;let remove:(()=>Promise<void>)|undefined;
   void port.addListener('standalonePosition',position=>{
     const h=active.current;if(disposed||!h||h.handle!==position.handle||h.scope!==position.scope)return;
     const next=h.catalog.find(x=>x.id===position.itemId);
     if(!next||!Number.isInteger(position.page)||position.page<0||position.page>=next.pages.length)return;
     setNotice('');setItem(next);setIndex(position.page);
   }).then(listener=>{if(disposed)void listener.remove();else remove=()=>listener.remove();}).catch(()=>{});
   return()=>{disposed=true;if(remove)void remove();}
 },[port]);
 async function refreshStored(){
   if(!port?.listStored||!available)return;
   try { const result=await port.listStored(onlyKind?{requestedKind:onlyKind}:{});if(live.current)setStored(result.stored.filter(x=>!onlyKind||x.kind===onlyKind)); }
   catch{if(live.current)setStored([]);}
 }
 useEffect(()=>{void refreshStored()},[port,available,onlyKind]);
 async function choose(archiveHash?:string,itemId?:string){
   if(!port||!available||pending.current||!attending||!Number.isInteger(Number(age))||Number(age)<36||Number(age)>71)return;
   if(archiveHash&&!port.openStored)return;
   const generation=contextGeneration.current;
   const current=()=>live.current&&generation===contextGeneration.current;
   pending.current=true;setBusy(true);setNotice(archiveHash?'正在核验已导入的资源与许可。':'请选择资源包。如果是付费资源，随后选择对应的设备许可。');
   try{
     const prior=active.current;
     if(prior)await port.closeArchive({handle:prior.handle});
     if(!current())return;
     active.current=null;setHandle(null);setItem(null);
     const context={ageMonths:Number(age),caregiverPresent:true,...(onlyKind?{requestedKind:onlyKind}:{})};
     const imported=archiveHash?await port.openStored!({...context,archiveHash}):await port.openFromPicker(context);
     if(onlyKind&&(!imported.catalog.length||imported.catalog.some(entry=>entry.kind!==onlyKind))){await port.closeArchive({handle:imported.handle});throw Error("CATEGORY_MISMATCH");}
     if(!current()){await port.closeArchive({handle:imported.handle});return;}
     active.current=imported;setHandle(imported);setNotice('');if(itemId){const selected=imported.catalog.find(x=>x.id===itemId);if(!selected)throw Error('ITEM_NOT_FOUND');setIndex(0);setItem(selected);}if(!catalogOnly)void refreshStored();
   }catch{if(current())setNotice(archiveHash?'已保存资源校验未通过。请检查正式设备许可。':'未完成导入。可以重新选择资源和许可。');}
   finally{if(current()){pending.current=false;setBusy(false);}}
 }
 useEffect(()=>{
   if(!catalogOnly||!port?.openStored||!available)return;
   const generation=++contextGeneration.current;
   let cancelled=false;const coverUrls:string[]=[];
   setEntries([]);setItem(null);setHandle(null);setBusy(true);pending.current=true;
   const current=active.current;active.current=null;
   const currentContext=()=>!cancelled&&live.current&&generation===contextGeneration.current;
   catalogueJob.current=catalogueJob.current.catch(()=>{}).then(async()=>{
     if(current)await port.closeArchive({handle:current.handle}).catch(()=>{});
     if(!currentContext())return;
     const all:{row:StoredRow;item:Item;cover?:string}[]=[];const seen=new Set<string>();
     if(!validAge||!attending||!stored.length){setBusy(false);pending.current=false;return;}
     for(const row of stored){
       if(cancelled)break;
       try{
         const h=await port.openStored!({archiveHash:row.archiveHash,ageMonths:Number(age),caregiverPresent:true,...(onlyKind?{requestedKind:onlyKind}:{})});
         try {for(const item of h.catalog.filter(item=>!onlyKind||item.kind===onlyKind)){
           if(!currentContext())break;
           const identity=row.scope+'/'+item.id;if(seen.has(identity))continue;seen.add(identity);
           let cover:string|undefined;
           try{const data=await port.readImage({...pointer(h),asset:item.pages[0]!.image});const head=atob(data.data.slice(0,16));if(data.mime==='image/webp'&&data.data.length<=16*1024*1024&&/^[A-Za-z0-9+/]+={0,2}$/.test(data.data)&&head.slice(0,4)==='RIFF'&&head.slice(8,12)==='WEBP'){const bytes=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0));try{if(currentContext()){cover=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));coverUrls.push(cover);}}finally{bytes.fill(0);}}}catch{}
           if(currentContext()){all.push({row,item,...(cover?{cover}:{})});if(all.length===1||all.length%8===0)setEntries([...all]);}
         }} finally{await port.closeArchive({handle:h.handle});}
       }catch{/* an unverified stored candidate must not appear as playable */}
     }
     if(currentContext()){setEntries(all);setBusy(false);pending.current=false;}
   });
   return()=>{cancelled=true;coverUrls.forEach(url=>URL.revokeObjectURL(url));};
 },[catalogOnly,port,available,stored,age,attending,onlyKind,validAge]);
 if((!available||!port)&&onlyKind)return null;
 if(!available||!port)return <p role="status">独立音乐、学前共读和单首免费资源尚未开放导入。</p>;
 return <>{!catalogOnly&&<section aria-label={onlyKind==="rhythm"?"本地音乐资源":onlyKind==="story"?"本地故事资源":"独立听读资源"}>
   {onlyKind?<h2>{onlyKind==="rhythm"?"本地音乐资源":"本地故事资源"}</h2>:<h1>独立听读资源</h1>}
   <label>孩子月龄（36–71 个月）<input type="number" min={36} max={71} step={1} value={age} onChange={e=>setAge(e.target.value)}/></label>
   <label><input type="checkbox" checked={attending} onChange={e=>setAttending(e.target.checked)}/>家长陪同使用</label>
   <button type="button" disabled={busy||!attending||!Number.isInteger(Number(age))||Number(age)<36||Number(age)>71} onClick={()=>{void choose()}}>{onlyKind==="rhythm"?"导入音乐资源":onlyKind==="story"?"导入故事资源":"选择独立资源"}</button>
   <StandaloneProofExchange ageMonths={Number(age)} caregiverPresent={attending} onlyRoute={onlyKind==='rhythm'?'music':onlyKind==='story'?'stories':undefined}/>
   {stored.length>0&&<div aria-label="已导入资源">
      <h3>已导入资源</h3>
      {stored.map(row=><button type="button" key={row.archiveHash} disabled={busy||!attending||!Number.isInteger(Number(age))||Number(age)<36||Number(age)>71} onClick={()=>{void choose(row.archiveHash)}}>{row.scope==='LS-MEDIA-FREE-P9-MUS-12'?'免费音乐':row.kind==='rhythm'?'课程音乐':'课程故事'} · 打开</button>)}
   </div>}
 </section>}
 {catalogOnly&&validAge&&attending&&!item&&<CatalogGroup title={onlyKind==="story"?"故事时间":"音乐时光"} limit={onlyKind==="story"?1:2} items={entries.filter(({item:x})=>x.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))} render={({row,item:x,cover})=><button type="button" key={row.archiveHash+'/'+x.id} className="listen-scene-card" disabled={busy} onClick={()=>void choose(row.archiveHash,x.id)}><div className="ux-listen-cover">{cover?<img src={cover} alt="" loading="lazy"/>:<span aria-hidden="true">♪</span>}</div><strong>{x.title}</strong><small>{x.pages.length} 段</small></button>}/>}
 {catalogOnly&&stored.length>0&&!validAge&&<span className="sr-only">请选择实际月龄</span>}
 {catalogOnly&&stored.length>0&&validAge&&!attending&&<span className="sr-only">请确认家长陪同</span>}
 {catalogOnly&&busy&&validAge&&attending&&!notice&&<p role="status">正在读取场景…</p>}
 {notice&&<p role="status">{notice}</p>}
   {!catalogOnly&&handle&&!item&&<ul>{handle.catalog.map(x=><li key={x.id}><button type="button" onClick={()=>{setNotice('');setIndex(0);setItem(x)}}>{x.title}</button></li>)}</ul>}
   {handle&&item&&page&&<article aria-label={item.title} data-standalone-detail={catalogOnly?true:undefined} style={catalogOnly?{gridColumn:"1 / -1"}:undefined}>
     <button type="button" onClick={()=>{void port.stop().catch(()=>{});setNotice('');setItem(null);if(catalogOnly){const old=active.current;active.current=null;setHandle(null);if(old)void port.closeArchive({handle:old.handle}).catch(()=>{})}}}>{catalogOnly?"返回":"返回目录"}</button>
     <h2>{item.title}</h2>{catalogOnly&&<p className="product-muted">第 {index+1} / {item.pages.length} 页</p>}
     {image?.page===page&&<img src={image.src} alt={item.title} style={{display:'block',width:'100%',height:'auto',objectFit:'contain'}} onError={()=>setNotice(opError)}/>}
     {page.cues.map((cue,n)=><div key={n}><p lang="en">{cue.text}</p><p lang="zh">{cue.text_zh}</p></div>)}
     <button type="button" onClick={()=>{setNotice('');void port.playProtected({...pointer(handle),asset:page.audio}).catch(()=>{if(live.current)setNotice(opError)})}}>播放本页</button>

     <button type="button" disabled={index===0} onClick={()=>{void port.stop().catch(()=>{});setNotice('');setIndex(index-1)}}>上一页</button>
     <button type="button" disabled={index+1===item.pages.length} onClick={()=>{void port.stop().catch(()=>{});setNotice('');setIndex(index+1)}}>下一页</button>
   </article>}
 </>;
}
