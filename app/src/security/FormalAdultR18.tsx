import {useEffect,useState} from 'react';
import {Link,useLocation,useSearchParams} from 'react-router-dom';
import {openFormalAdultR18,listFormalLevels} from './formalLevelImport';
import {R18_ADULT_PROFILE} from './adultLessonsIntake';
import {CoursePlayback} from '../services/coursePlayback';
import {releaseCourseUrl} from './courseVault';
import {cancelAudio} from '../services/audio';
import {SpeakerIcon} from '../components/SpeakerIcon';
type Opened=Awaited<ReturnType<typeof openFormalAdultR18>>;
// Only retain an explicit adult confirmation for this running app session.
const adultConfirmedIds=new Set<string>();
function LessonImage({opened,id,preview=false}:{opened:Opened;id:string;preview?:boolean}){
 const [url,setUrl]=useState('');
 useEffect(()=>{let active=true,art='';setUrl('');void (preview?opened.previewImage(id):opened.media(id,'image',true)).then(x=>{if(active){art=x;setUrl(x)}else releaseCourseUrl(x)},()=>{});return()=>{active=false;if(art)releaseCourseUrl(art);}},[opened,id,preview]);
 return url?<img src={url} alt="" loading="lazy"/>:<span className="r18-art-placeholder" aria-label="图片加载中"/>;
}
export function AdultR18Entry({search=''}:{search?:string}){
 const [id,setId]=useState(''),[opened,setOpened]=useState<Opened|null>(null),[expanded,setExpanded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let live=true,generation=0;const refresh=()=>{const ticket=++generation;setOpened(null);setExpanded(false);setBusy(false);setError('');void listFormalLevels().then(rows=>{if(live&&ticket===generation){const next=rows.find(x=>x.authorized&&x.profile===R18_ADULT_PROFILE)?.id??'';setId(next);if(next){setBusy(true);setError('');void openFormalAdultR18(next).then(x=>{if(live&&ticket===generation)setOpened(x)},()=>{if(live&&ticket===generation)setError('尚无匹配的正式设备许可或资源。')}).finally(()=>{if(live&&ticket===generation)setBusy(false)});}}},()=>{if(live&&ticket===generation)setId('')})};const invalidate=()=>{adultConfirmedIds.clear();refresh();};refresh();window.addEventListener('lifesay-resources-changed',invalidate);return()=>{live=false;window.removeEventListener('lifesay-resources-changed',invalidate)}},[]);
 const lessons=opened?.lessons.filter(l=>!search||[l.title,l.lessonId,...l.words].some(x=>x.toLowerCase().includes(search)))??[];
 return <section className="r18-directory"><h2>自然拼读 <small>35课</small></h2><p>听辨起始音 → 字母和声音 → 合成与首读。</p>
 {!id?<p role="status">本机暂无可用的自然拼读资源。<Link to="/settings/resources"> 打开课程资源</Link></p>:!opened?<p role="status">{busy?'正在读取自然拼读课程…':'课程暂未载入，请检查已导入的资源。'}</p>:<details className="course-group" open={expanded||!!search} onToggle={e=>setExpanded(e.currentTarget.open)}>
 <summary><span className="ux-directory-cover"><LessonImage opened={opened} id={opened.lessons[0]!.lessonId} preview/></span><span className="course-group-caption"><strong>自然拼读</strong><small>{opened.lessons.length}课</small><span aria-hidden="true">⌄</span></span></summary>
 <div className="course-group-body">{(expanded||!!search)&&<div className="formal-grid ux-scene-cards">{lessons.map(l=><Link key={l.lessonId} to={'/settings/resources?adultPhonics='+encodeURIComponent(id)+'&lesson='+encodeURIComponent(l.lessonId)} state={{adultR18Confirmed:id}} onClick={()=>adultConfirmedIds.add(id)} className="formal-card"><div className="ux-learning-art"><LessonImage opened={opened} id={l.lessonId} preview/></div><span className="formal-card-title">{l.title}</span><small>{l.words.join(' · ')}</small></Link>)}</div>}{!lessons.length&&<p>没有找到匹配的课程。</p>}</div></details>}
 {error&&<p role="alert">{error}</p>}</section>;
}
export default function FormalAdultR18({id}:{id:string}){
 const [opened,setOpened]=useState<Opened|null>(null),[index,setIndex]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState<'idle'|'playing'|'paused'>('idle');
 const [player]=useState(()=>new CoursePlayback());
 const location=useLocation(),[params]=useSearchParams();
 const initialLesson=params.get('lesson');
 const confirmed=adultConfirmedIds.has(id)&&(location.state as {adultR18Confirmed?:string}|null)?.adultR18Confirmed===id;
 const lesson=opened?.lessons[index];
 useEffect(()=>()=>player.cancel(),[player]);
 useEffect(()=>{if(!confirmed)return;let live=true;setBusy(true);void openFormalAdultR18(id).then(x=>{if(live){setOpened(x);setIndex(Math.max(0,x.lessons.findIndex(l=>l.lessonId===initialLesson)));}},()=>{if(live)setError('尚无匹配的正式设备许可或资源。')}).finally(()=>{if(live)setBusy(false)});return()=>{live=false;};},[id,confirmed,initialLesson]);
 useEffect(()=>{const invalidate=()=>{adultConfirmedIds.clear();player.cancel();setOpened(null);setStatus('idle');setError('课程资源已变化，请重新打开。');};window.addEventListener('lifesay-resources-changed',invalidate);return()=>window.removeEventListener('lifesay-resources-changed',invalidate);},[player]);
 async function enter(){setBusy(true);setError('');try{const x=await openFormalAdultR18(id);adultConfirmedIds.add(id);setOpened(x);setIndex(Math.max(0,x.lessons.findIndex(l=>l.lessonId===initialLesson)));}catch{setError('尚无匹配的正式设备许可或资源。')}finally{setBusy(false)}}
 async function toggle(){if(!opened||!lesson)return;if(status==='playing'){player.pause();setStatus('paused');return;}if(status==='paused'){player.resume();setStatus('playing');return;}
  cancelAudio();player.cancel();const token=player.token;setStatus('playing');setError('');
  try{const url=await opened.media(lesson.lessonId,'audio',true);if(token!==player.token){releaseCourseUrl(url);return;}if(!await player.play(url,token)&&token===player.token)setError('音频暂时无法播放，请重试。');}catch{if(token===player.token)setError('音频暂时无法播放，请重试。');}finally{if(token===player.token)setStatus('idle');}
 }
 const change=(n:number)=>{player.cancel();setStatus('idle');setError('');setIndex(n);};
 return <section className="formal-scene r18-lesson"><Link className="ux-page-back" to="/learn?view=scenes&scope=phonics">‹ 返回</Link>
 {!opened?<><h1>自然拼读</h1><p>供家长先听整词示范。不是儿童独立首读，也不是独立音素录音。</p><button className="primary" disabled={busy} onClick={()=>void enter()}>家长确认，打开备课</button></>:lesson&&<><h1>{lesson.title}</h1><p className="formal-frame-count">第 {index+1} / {opened.lessons.length} 课</p><div className="r18-lesson-art"><LessonImage opened={opened} id={lesson.lessonId}/></div><p className="specialty-audio"><button aria-label="播放或暂停整词示范" onClick={()=>void toggle()}><SpeakerIcon/></button><span lang="en">{lesson.words.join(' · ')}</span></p>
 <div className="specialty-controls"><button disabled={index===0} onClick={()=>change(index-1)}>上一课</button><button className="primary" onClick={()=>void toggle()}>{status==='playing'?'暂停':'播放'}</button><button disabled={index+1===opened.lessons.length} onClick={()=>change(index+1)}>下一课</button></div></>}
 {error&&<p role="alert">{error}</p>}</section>;
}
