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
 const [page,setPage]=useState(startPage),[feedback,setFeedback]=useState(false),[notice,setNotice]=useState('');
 const [player]=useState(()=>new CoursePlayback());
 useEffect(()=>()=>player.cancel(),[player]);
 const item=data.pages[page]!;
 const play=async(path:string)=>{player.cancel();const token=player.token;setNotice('');try{const url=await courseResourceUrl(`${formalPackageBase}${path}`);if(token!==player.token){releaseCourseUrl(url);return;}if(!await player.play(url,token))setNotice('录音暂时无法播放，请家长自行引导。');}catch{setNotice('录音暂时无法播放，请家长自行引导。');}};
 const record=useLearningRecord(historyId);
 const log=(n:number)=>record({title:scene.title,kind:scene.licensed_level_id==='SP.DECODING'?'自然拼读':'文字与阅读',detail:'第 '+(n+1)+' 页',done:false,...(resumeVersion?{formal:{sceneId:scene.scene_id,version:resumeVersion,slot:'specialty' as const,page:n}}:{})});
 const change=(n:number)=>{if(n!==page)log(n);player.cancel();setPage(n);setFeedback(false);setNotice('');};
 const authoredText=useMemo(()=>data.pages.flatMap(item=>item.text?[item.text]:[]),[data.pages]);
 return <section className="formal-scene specialty-reader ux-learning-lesson"><header className="ux-learning-lesson-header"><Link className="ux-learning-back" to={backTo} state={backState} onClick={event=>{player.cancel();if(returnToPrevious&&!event.button&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();returnToPrevious();}}} aria-label="返回">‹ 返回</Link><h1 tabIndex={-1}>{scene.title}</h1><p className="formal-frame-count">第 {page+1} / {data.pages.length} 页</p></header><p className="ux-learning-specialty-tag">{data.kind === "read_aloud" ? "阅读专项" : "拼读专项"}</p>
 {item.image&&<CourseImage className="specialty-illustration" src={`${courseAssetBase}${item.image}`} alt=""/>}
 {item.text&&<p key={page} className="ux-learning-editable" lang="en-US" role="textbox" aria-multiline="true" contentEditable suppressContentEditableWarning aria-label="可编辑阅读文字">{item.text}</p>}
 {item.prompts.map((line,i)=><p className="specialty-audio" key={line.audio}><button aria-label={`播放提示 ${i+1}`} onClick={()=>{log(page);void play(line.audio);}}><SpeakerIcon/></button>{data.kind==='read_aloud'&&<span lang="en">{line.text}</span>}</p>)}
 {(item.feedback.length>0||item.feedback_image)&&<details className="ux-learning-feedback" open={feedback} onToggle={e=>setFeedback(e.currentTarget.open)}><summary>家长：等待回应后查看示范</summary>{item.feedback_image&&<CourseImage className="specialty-illustration" src={`${courseAssetBase}${item.feedback_image}`} alt=""/>}{item.feedback.map((line,i)=><p className="specialty-audio" key={line.audio}><button aria-label={`播放示范 ${i+1}`} onClick={()=>{log(page);void play(line.audio);}}><SpeakerIcon/></button>{data.kind==='read_aloud'&&<span lang="en">{line.text}</span>}</p>)}</details>}
 <p role="status">{notice}</p><div className="row"><button disabled={page===0} onClick={()=>change(page-1)}>上一页</button><button disabled={page===data.pages.length-1} onClick={()=>change(page+1)}>下一页</button></div>
 <SceneWordCards cards={wordCards} dialogue={authoredText} onPlay={card=>{if(card.audio_asset){log(page);void play(card.audio_asset);}}} canPlay={card=>Boolean(card.audio_asset)}/></section>;
}
