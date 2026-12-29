import {useLearningRecord} from './useLearningRecord';
import {useEffect,useState} from 'react';
import {courseResourceUrl,releaseCourseUrl} from '../security/courseVault';
import {CoursePlayback} from '../services/coursePlayback';
import {CourseImage} from '../security/CourseImage';
import {courseAssetBase,formalPackageBase} from './formalCourseData';

type Practice={options:{image:string;audio:string;continuation?:string[]}[]};
function shuffle(n:number){
 const result=Array.from({length:n},(_,i)=>i);
 for(let i=n-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[result[i],result[j]]=[result[j]!,result[i]!];}
 return result;
}
export function ChoicePracticeDirectory({scenes,stopParent}:{scenes:{id:string;title:string;practice:Practice}[];stopParent:()=>void}){
 const [active,setActive]=useState<number|null>(null);
 const scene=active===null?undefined:scenes[active];
 if(scene&&active!==null)return <ChoicePractice key={scene.id} title={scene.title} practice={scene.practice} stopParent={stopParent} initiallyStarted onExit={()=>setActive(null)} {...(active+1<scenes.length?{nextScene:()=>setActive(active+1)}:{})}/>;
 return <><h1>听音选图</h1><div className="formal-grid">{scenes.map((s,i)=><button key={s.id} className="formal-card choice-list-card" onClick={()=>{stopParent();setActive(i);}}><CourseImage src={courseAssetBase+s.practice.options[0]!.image} alt="" variant="thumbnail"/><strong>{s.title}</strong><span>{s.practice.options.length}题 · 听音选图片</span></button>)}</div></>;
}
export function ChoicePractice({practice,stopParent,nextScene,title='交通工具',initiallyStarted=false,onExit}:{practice:Practice;stopParent:()=>void;nextScene?:()=>void;title?:string;initiallyStarted?:boolean;onExit?:()=>void}){
 const record=useLearningRecord();
 const [urls,setUrls]=useState<string[]|null>(null),[failed,setFailed]=useState(false);
 const [started,setStarted]=useState(initiallyStarted),[round,setRound]=useState(0),[order,setOrder]=useState<number[]>(()=>initiallyStarted?shuffle(practice.options.length):[]);
 const [answer,setAnswer]=useState<number|null>(null),[playing,setPlaying]=useState(false),[audioError,setAudioError]=useState(false),[listened,setListened]=useState(false),[heard,setHeard]=useState(false);
 const [player]=useState(()=>new CoursePlayback());
 useEffect(()=>{
  let alive=true;const obtained:string[]=[];
  setUrls(null);setFailed(false);
  void (async()=>{try{
   for(const option of practice.options){const url=await courseResourceUrl(courseAssetBase+option.image);if(!alive){releaseCourseUrl(url);return;}obtained.push(url);}
   if(alive)setUrls([...obtained]);
  }catch{if(alive)setFailed(true);}})();
  return()=>{alive=false;player.cancel();obtained.forEach(releaseCourseUrl);};
 },[practice,player]);
 const count=practice.options.length;
 const option=practice.options[round];
 const tracks=option?[option.audio,...(option.continuation??[])]:[];
 const reset=(n:number)=>{player.cancel();setRound(n);setOrder(shuffle(count));setAnswer(null);setPlaying(false);setAudioError(false);setListened(false);setHeard(false);};
 const start=()=>{stopParent();reset(0);setStarted(true);};
 const play=async(n:number)=>{
  const path=tracks[n];if(!path)return;
  stopParent();player.cancel();setPlaying(true);setAudioError(false);const token=player.token;
  try{const url=await courseResourceUrl(formalPackageBase+path);
   if(token!==player.token){releaseCourseUrl(url);return;}
   const ok=await player.play(url,token);
   if(token===player.token){if(ok){setHeard(true);if(n===0)setListened(true);}else setAudioError(true);}
  }catch{if(token===player.token)setAudioError(true);}
  if(token===player.token)setPlaying(false);
 };
 const leave=()=>{player.cancel();setPlaying(false);setStarted(false);onExit?.();};
 if(failed)return <p role="status">练习图片暂不可用，请检查课程资源。</p>;
 if(!urls)return <p role="status">正在准备图片练习…</p>;
 if(!started)return <><h1>听音选图</h1><div className="formal-grid"><button className="formal-card choice-list-card" onClick={start}><img src={urls[0]} alt="" /><strong>{title}</strong><span>{count}题 · 听音选择图片</span></button></div></>;
 return <section className="choice-practice" aria-label={title}><h1>{title}</h1><p className="product-muted">第 {round+1} / {count} 题</p><p>听一听，选择与语音对应的图片。</p>
 <div className="choice-practice-grid">{order.map((i,position)=><button key={i} type="button" disabled={!listened} aria-label={`图片选项 ${position+1}`} aria-pressed={answer===i} onClick={()=>{setAnswer(i);record({title,kind:'听音选图',detail:'第 '+(round+1)+' 题',done:i===round&&round+1===count});}}><img src={urls[i]} alt=""/></button>)}</div>
 <p className="choice-feedback" role="status">{audioError?'提示音暂时无法播放，请重试。':answer===null?'\u00a0':answer===round?'你选对了，真棒！':'你可以再听一次，或者重新选择图片'}</p>
 <div className="choice-controls"><button className="primary" disabled={playing} onClick={()=>void play(0)}>{playing?'播放中…':heard?'重听':'播放'}</button>
 <button disabled={round+1===count} onClick={()=>reset(round+1)}>下一题</button><button disabled={!nextScene} onClick={()=>{player.cancel();nextScene?.();}}>下一场</button><button onClick={leave}>退出</button></div>
 </section>;
}
