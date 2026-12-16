import { androidListening, listeningNative } from '../product/listeningNative';
import { cancelSpeech } from '../services/tts';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {openFormalControlledReader} from './formalLevelImport';
type Reader=Awaited<ReturnType<typeof openFormalControlledReader>>;
type Book=Awaited<ReturnType<Reader['openBook']>>;
type Reveal=Awaited<ReturnType<Book['revealAfter']>>;
export default function FormalControlledReader({id}:{id:string}){
 const [reader,setReader]=useState<Reader>();
 const [error,setError]=useState('');
 useEffect(()=>{let current=true;
 const invalidate=()=>{if(current){setReader(undefined);setError('课程资源已变化，请返回后重新打开。');}};
 window.addEventListener('lifesay-resources-changed',invalidate);
 void openFormalControlledReader(id).then(r=>{if(current)setReader(r);},()=>{if(current)setError('这份受控读本不可用，请核对资源和正式设备许可。');});
 return()=>{current=false;window.removeEventListener('lifesay-resources-changed',invalidate);};
 },[id]);
 const [selected,setSelected]=useState<{title:string;book:Book}>();
 return <section><Link className="ux-page-back" to="/settings/resources">‹ 返回课程资源</Link><h1 tabIndex={-1}>受控小读本</h1>
 {error?<p role="alert">{error}</p>:!reader?<p role="status">正在核验课程…</p>:selected?
 <ReaderBook title={selected.title} book={selected.book} close={()=>setSelected(undefined)}/>:
 <div className="product-menu">{reader.catalog.map(b=><button key={b.id} onClick={()=>void reader.openBook(b.id).then(book=>setSelected({title:b.title,book}),()=>setError('无法打开此读本。'))}>{b.title} · {b.count} 页</button>)}</div>}
 </section>;
}
function ReaderBook({title,book,close}:{title:string;book:Book;close:()=>void}){
 const [page,setPage]=useState(0),[reveal,setReveal]=useState<Reveal>(),[art,setArt]=useState(''),[audio,setAudio]=useState<{url:string;page:number;label:string}>(),[error,setError]=useState('');
 const [choice,setChoice]=useState<'page'|'whole'>();
 const [quietReady,setQuietReady]=useState(false);
 const childMode=!reveal;
 useEffect(()=>{
  if(!childMode)return;
  let live=true;
  const token=crypto.randomUUID();
  const halt=(element:unknown)=>{if(element instanceof HTMLMediaElement)element.pause();};
  const block=(event:Event)=>halt(event.target);
  for(const item of document.querySelectorAll('audio,video'))halt(item);
  document.addEventListener('play',block,true);
  cancelSpeech();
  const enter=androidListening?listeningNative.readerQuiet({token,active:true}):Promise.resolve();
  void enter.then(()=>{if(live)setQuietReady(true);},()=>{if(live)setError('无法确认已静音。请返回后重试。');});
  return ()=>{live=false;document.removeEventListener('play',block,true);
    if(androidListening)void enter.then(()=>listeningNative.readerQuiet({token,active:false})).catch(()=>undefined);
  };
 },[childMode]);
 const media=reveal?.pages[page];
 useEffect(()=>{setArt('');if(!media)return;let active=true,url='';
 void media.openImage().then(bytes=>{if(active){url=URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:'image/webp'}));setArt(url);}},()=>{if(active)setError('读后图片暂不可用。');});
 return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[media]);
 useEffect(()=>{setAudio(undefined);if(!choice||!media||!reveal)return;let active=true,url='';
 void (choice==='page'?media.openAudio():reveal.openWhole()).then(bytes=>{if(active){url=URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:'audio/flac'}));setAudio({url,page,label:choice==='page'?'本页音频':'全书音频'});}},()=>{if(active)setError('读后音频暂不可用。');});
 return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[choice,media,page,reveal]);
 const change=(to:number)=>{setChoice(undefined);setAudio(undefined);setPage(to);};
 if(childMode&&!quietReady)return <article className="card"><button onClick={close}>退出首读</button>
 {error?<p role="alert">{error}</p>:<p role="status">正在进入安静阅读…</p>}</article>;
 return <article className="card"><button onClick={close}>{childMode?'退出首读':'返回书目'}</button>
 {!childMode&&<><h2>{title}</h2><p>第 {page+1} / {book.count} 页</p></>}
 <p lang="en" style={{fontSize:'2rem'}}>{book.readPage(page)}</p>
 <button disabled={page===0} onClick={()=>change(page-1)}>上一页</button><button disabled={page===book.count-1} onClick={()=>change(page+1)}>下一页</button>
 {!reveal&&page===book.count-1&&<button onClick={()=>void book.revealAfter(true).then(setReveal,()=>setError('请完成首次文字阅读后再确认。'))}>家长确认：已完成首次阅读</button>}
 {reveal&&<section aria-label="读后资源">{art&&<img className="product-hero" alt="读后插图" src={art}/>}
 <button onClick={()=>{if(choice!=='page'){setAudio(undefined);setChoice('page');}}}>打开本页音频</button><button onClick={()=>{if(choice!=='whole'){setAudio(undefined);setChoice('whole');}}}>打开全书音频</button>
 {audio?.page===page&&<audio key={audio.url} aria-label={audio.label} controls src={audio.url}/>}</section>}
 {error&&<p role="alert">{error}</p>}</article>;
}
