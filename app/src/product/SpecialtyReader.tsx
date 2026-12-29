import {useLearningRecord} from './useLearningRecord';
import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import type {FormalScene,WordCard} from './formalCourseData';
import {courseAssetBase,formalPackageBase} from './formalCourseData';
import {CourseImage} from '../security/CourseImage';
import {courseResourceUrl,releaseCourseUrl} from '../security/courseVault';
import {CoursePlayback} from '../services/coursePlayback';
import {SpeakerIcon} from '../components/SpeakerIcon';
import {SceneWordCards} from './SceneWordCards';

export function SpecialtyReader({scene,backTo,backState,returnToPrevious,wordCards,resumeVersion,startPage=0,historyId}:{scene:FormalScene;backTo:string | {pathname:string;search:string};backState?:unknown;returnToPrevious?:()=>void;wordCards:WordCard[];resumeVersion?:string;startPage?:number;historyId?:string}){
 const data=scene.specialty!;
 const [page,setPage]=useState(startPage),[feedback,setFeedback]=useState(false),[notice,setNotice]=useState(''),[status,setStatus]=useState<'idle'|'playing'|'paused'>('idle');
 const [player]=useState(()=>new CoursePlayback());
 useEffect(()=>()=>player.cancel(),[player]);
 const item=data.pages[page]!;
 const record=useLearningRecord(historyId);
 const log=(n:number)=>record({title:scene.title,kind:scene.licensed_level_id==='SP.DECODING'?'自然拼读':'文字与阅读',detail:'第 '+(n+1)+' 页',done:false,...(resumeVersion?{formal:{sceneId:scene.scene_id,version:resumeVersion,slot:'specialty' as const,page:n}}:{})});
 const play=async(paths:string[])=>{player.cancel();const token=player.token;setNotice('');setStatus('playing');log(page);
  try{for(const path of paths){if(!await player.wait(0,token))return;const url=await courseResourceUrl(formalPackageBase+path);if(token!==player.token){releaseCourseUrl(url);return;}if(!await player.play(url,token)){if(token===player.token)setNotice('音频播放失败，请重试。');break;}}}catch{if(token===player.token)setNotice('音频播放失败，请重试。');}finally{if(token===player.token)setStatus('idle');}};
 const images=[...new Set(data.pages.flatMap(p=>[p.image,p.feedback_image].filter((x):x is string=>!!x)))];
 const mainImage=item.image??(data.kind==='decoding'&&images.length===1?images[0]:undefined);
 const demoImage=item.feedback_image!==mainImage?item.feedback_image:undefined;
 const visibleLines=[...item.prompts,...(feedback?item.feedback:[])];
 const toggle=()=>{if(status==='playing'){player.pause();setStatus('paused');}else if(status==='paused'){player.resume();setStatus('playing');}else void play(visibleLines.map(line=>line.audio));};
 const change=(n:number)=>{if(n!==page)log(n);player.cancel();setStatus('idle');setPage(n);setFeedback(false);setNotice('');};
 const authoredText=useMemo(()=>data.pages.flatMap(item=>item.text?[item.text]:[]),[data.pages]);
 const lineRow=(line:{audio:string;text:string},i:number)=><p className="specialty-audio" key={line.audio+':'+i}><button aria-label={`播放第 ${i+1} 句`} onClick={()=>void play([line.audio])}><SpeakerIcon/></button><span lang="en">{line.text}</span></p>;
 return <section className="formal-scene specialty-reader ux-learning-lesson"><header className="ux-learning-lesson-header"><Link className="ux-learning-back" to={backTo} state={backState} onClick={event=>{player.cancel();if(returnToPrevious&&!event.button&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();returnToPrevious();}}} aria-label="返回">‹ 返回</Link><h1 tabIndex={-1}>{scene.title}</h1><p className="formal-frame-count">第 {page+1} / {data.pages.length} 张</p></header>
 {mainImage&&<CourseImage className="specialty-illustration" src={courseAssetBase+mainImage} alt=""/>}
 {item.prompts.map(lineRow)}
 {!item.prompts.length&&item.text&&<p className="specialty-text-only" lang="en">{item.text}</p>}
 {notice&&<p role="status">{notice}</p>}<div className="specialty-controls"><button className="primary" disabled={!visibleLines.length&&status==='idle'} onClick={toggle}>{status==='playing'?'暂停':'播放'}</button><button disabled={page===0} onClick={()=>change(page-1)}>上一张</button><button disabled={page===data.pages.length-1} onClick={()=>change(page+1)}>下一张</button></div>
 {(item.feedback.length>0||demoImage)&&<details key={page} className="ux-learning-feedback" open={feedback} onToggle={e=>{const next=e.currentTarget.open;if(next!==feedback){player.cancel();setStatus('idle');setFeedback(next);}}}><summary><span>查看示范</span><span aria-hidden="true" className="specialty-demo-chevron">⌄</span></summary>{demoImage&&<CourseImage className="specialty-illustration" src={courseAssetBase+demoImage} alt=""/>}{item.feedback.map(lineRow)}</details>}
 <SceneWordCards cards={wordCards} dialogue={authoredText} onPlay={card=>{if(card.audio_asset)void play([card.audio_asset]);}} canPlay={card=>Boolean(card.audio_asset)}/></section>;
}
