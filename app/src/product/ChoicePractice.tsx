import {useLearningRecord} from './useLearningRecord';
import {AppModal} from './AppModal';
import {useEffect,useRef,useState} from 'react';
import {courseResourceUrl,releaseCourseUrl} from '../security/courseVault';
import {CoursePlayback} from '../services/coursePlayback';
import {courseAssetBase,formalPackageBase} from './formalCourseData';

type Practice={options:{image:string;audio:string}[]};
function shuffle(){
 const result=[0,1,2,3,4];
 for(let i=result.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[result[i],result[j]]=[result[j]!,result[i]!];}
 return result;
}
export function ChoicePractice({practice,stopParent}:{practice:Practice;stopParent:()=>void}){
 const record=useLearningRecord();
 const trigger=useRef<HTMLButtonElement>(null);
 const [urls,setUrls]=useState<string[]|null>(null);
 const [failed,setFailed]=useState(false);
 const [started,setStarted]=useState(false);
 const [round,setRound]=useState(0);
 const [order,setOrder]=useState<number[]>([]);
 const [cues,setCues]=useState<number[]>([]);
 const [answer,setAnswer]=useState<number|null>(null);
 const [playing,setPlaying]=useState(false);
 const [audioError,setAudioError]=useState(false);
 const [listened,setListened]=useState(false);
 const [player]=useState(()=>new CoursePlayback());
 useEffect(()=>{
  let alive=true;const obtained:string[]=[];
  void (async()=>{
   try{
    for(const option of practice.options){
     const url=await courseResourceUrl(`${courseAssetBase}${option.image}`);
     if(!alive){releaseCourseUrl(url);return;}
     obtained.push(url);
     await new Promise<void>((resolve,reject)=>{const image=new Image();image.onload=()=>resolve();image.onerror=()=>reject(Error('image'));image.src=url;});
     if(!alive)return;
    }
    for(const option of practice.options){
     const audio=await courseResourceUrl(`${formalPackageBase}${option.audio}`);releaseCourseUrl(audio);
     if(!alive)return;
    }
    if(alive)setUrls([...obtained]);
   }catch{if(alive)setFailed(true);}
  })();
  return()=>{alive=false;player.cancel();obtained.forEach(releaseCourseUrl);};
 },[practice,player]);
 const start=()=>{stopParent();player.cancel();setOrder(shuffle());setCues(shuffle());setRound(0);setAnswer(null);setAudioError(false);setListened(false);setStarted(true);};
 const play=async()=>{
  player.cancel();setPlaying(true);setAudioError(false);const token=player.token;
  try{
   const url=await courseResourceUrl(`${formalPackageBase}${practice.options[cues[round]!]!.audio}`);
   if(token!==player.token){releaseCourseUrl(url);return;}
   const ok=await player.play(url,token);if(token===player.token){if(ok)setListened(true);else setAudioError(true);}
  }catch{if(token===player.token)setAudioError(true);}
  if(token===player.token)setPlaying(false);
 };
 const leave=()=>{player.cancel();setPlaying(false);setStarted(false);};
 if(failed)return <p role="status">练习图片或音频暂未准备齐全，可以继续家长示范。</p>;
 if(!urls)return <p role="status">正在准备图片练习…</p>;
 return <><button ref={trigger} onClick={start}>开始听音选图</button>{started && <AppModal title="听音选图" className="choice-practice choice-practice-active" onClose={leave} restoreFocusRef={trigger}><p className="product-muted" role="status">{round===5?'本轮已结束':`第 ${round+1} / 5 题`}</p>
  {round===5?<><p>这一轮结束了。</p><button onClick={start}>再玩一次</button></>:<>
   <p>先播放提示，听一听，再选择一张图片。</p><button onClick={()=>void play()} disabled={playing}>播放提示</button>
   {audioError&&<p role="status">提示音暂时无法播放，请重试或退出练习。</p>}
   <div className="choice-practice-grid">{order.map((i,position)=><button key={i} disabled={!listened} aria-label={`图片选项 ${position+1}`} onClick={()=>{setAnswer(i);record({title:'听音选图',kind:'听音选图',detail:'第 '+(round+1)+' 题',done:false});}}><img src={urls[i]} alt=""/></button>)}</div>
   {answer!==null&&<p role="status">{answer===cues[round]?'选好了，可以继续。':'再听一次，也可以换一张。'}</p>}
   {answer===cues[round]&&<button onClick={()=>{if(round===4)record({title:'听音选图',kind:'听音选图',detail:'本轮已结束',done:true});player.cancel();setPlaying(false);setRound(round+1);setAnswer(null);setListened(false);}}>继续</button>}
  </>}
  <button onClick={leave}>退出练习</button>
 </AppModal>}</>;
}
