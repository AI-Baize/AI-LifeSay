import { Link, useLocation, useNavigate,useParams,useSearchParams } from 'react-router-dom';
import { useCourseIndex, courseAssetBase } from './formalCourseData';
import { encryptedCourses } from '../security/courseVault';
import { ChoicePracticeDirectory } from './ChoicePractice';
import { cancelAudio } from '../services/audio';
import { cancelSpeech } from '../services/tts';
import { CourseImage } from '../security/CourseImage';
import { playways } from './playways';

import { OffscreenEntry } from './OffscreenEntry';

import { useEffect,useState,Suspense } from 'react';
const stopOtherPlayback = () => { cancelAudio(); cancelSpeech(); };
import { FormalCourseList as SceneDirectory } from './formalRouteEntry';
import './formal-learning.css';

export function HomePlayways() {
  const { index, error } = useCourseIndex();


  const [query,setQuery]=useSearchParams();
  const location = useLocation();
  const playwayReturn = (location.state as { playwayReturn?: {playId?:string} } | null)?.playwayReturn;
  useEffect(() => {
    if (!index || !playwayReturn?.playId) return;
    const card = document.getElementById(`learn-playway-${playwayReturn.playId}`);
    card?.scrollIntoView?.({block:'center'});
    card?.focus({preventScroll:true});
  },[index,playwayReturn?.playId]);
  const view = query.get('view') === 'ways' ? 'ways' : 'scenes';
  const selectView = (nextView: 'scenes'|'ways') => setQuery(current => {
    const next = new URLSearchParams(current);
    next.set('view',nextView);
    return next;
  }, {replace:true});
  const search=(query.get('q')??'').trim().toLocaleLowerCase();
  const setSearch=(q:string)=>setQuery(current=>{const next=new URLSearchParams(current);if(q)next.set('q',q);else next.delete('q');return next;});
  if (error) return <section><OffscreenEntry origin={view} search={search}/><p role="alert">{error}</p>{encryptedCourses && <Link to="/settings/course-access">课程授权与下载</Link>}</section>;
  if (!index) return <section><OffscreenEntry origin={view} search={search}/><p>正在读取玩法…</p></section>;
  if (!index.runtime_gate.runtime_enabled) return <section><OffscreenEntry origin={view} search={search}/><p>课程暂未开放。</p></section>;
  const availableWays = playways.filter(way => way.mode !== 'rhyme' || (index.listening_programs ?? []).some(program => program.kind === 'rhyme' && (way.scenes as readonly string[]).includes(program.scene_id)));
  const choice=index.scenes.find(scene=>scene.scene_id==='D14'&&(scene.choice_practice||scene.segmented));
  const choiceCover=choice?.choice_practice?.options[0]?.image??index.event_frames.find(frame=>frame.scene_id==='D14')?.image;
  const book=index.scenes.find(scene=>scene.licensed_level_id==='SP.READALOUD');
  const bookCover=book&&index.event_frames.find(frame=>frame.scene_id===book.scene_id)?.image;
  const hit=(...text:string[])=>!search||text.some(t=>t.toLocaleLowerCase().includes(search));
  return <section className="home-playways ux-learning-ways ux-v34-ways"><h1 tabIndex={-1} className="ux-sr-only">学习</h1><nav className="ux-learning-discovery ux-kid-learning" aria-label="学习目录"><Link className="kid-learning-entry" to="/kids" state={{kidOrigin:location}}>儿童模式</Link><button type="button" aria-pressed={view==='scenes'} onClick={()=>selectView('scenes')}>按场景</button><button type="button" aria-pressed={view==='ways'} onClick={()=>selectView('ways')}>按玩法</button></nav>
    <form className="course-search" role="search" onSubmit={event=>{event.preventDefault();setSearch(String(new FormData(event.currentTarget).get('q')??'').trim().toLocaleLowerCase());}}><div className="course-search-field"><input key={search} aria-label="搜索玩法或课程" name="q" type="search" defaultValue={search} placeholder="输入玩法、场景或单词"/><button type="submit">搜索</button></div></form>
    {view==='scenes' ? <Suspense fallback={<p>正在读取场景…</p>}><SceneDirectory title="按场景找内容" showSearch={false}/></Suspense> : <>
      <section><h2>孩子练一练</h2>{hit('听音选图','先听一句，再从图片中选择')&&<WayCard id="choice-practice" to="/play/choice-practice" label="听音选图" detail={choice?'先听一句，再从图片中选择。':'先听再选图；当前练习资源暂不可用。'} cover={choiceCover} state={{playwayReturn:{playId:'choice-practice',search:location.search}}}/>}
      {hit('自然拼读','听辨字母声音独立首读')&&<WayCard to="/learn?view=scenes&scope=phonics" label="自然拼读" detail="从听辨、字母与声音到独立首读。" graphic="phonics"/>}</section>
      <section><h2>家长陪伴</h2>{hit('文字与阅读','亲子共读阅读专项')&&<WayCard to="/learn?view=scenes&scope=reading" label="文字与阅读" detail="找亲子共读或阅读专项。" cover={bookCover} graphic="reading"/>}
      </section>
      <details><summary>更多已有玩法</summary><div className="row">{availableWays.filter(w=>hit(w.title,w.description)).map(w=><Link key={w.id} className="button-link" to={'/play/'+w.id} state={{playwayReturn:{playId:w.id,search:location.search}}}>{w.title}</Link>)}</div></details>
    </>}
  </section>;
}
function WayCard({id,to,label,detail,cover,graphic,state}:{id?:string;to:string;label:string;detail:string;cover?:string|undefined;graphic?:'phonics'|'reading';state?:unknown}) {
 return <Link id={id?'learn-playway-'+id:undefined} className="ux-v34-ways-card" to={to} state={state}><span aria-hidden="true" className="v34-cover">
  {cover?<CourseImage src={courseAssetBase+cover} alt="" loading="lazy" variant="thumbnail"/>:<svg viewBox="0 0 180 150" aria-hidden="true"><rect width="180" height="150" fill="#efe8d9"/>{graphic==='phonics'?<><rect x="20" y="51" width="140" height="54" rx="12" fill="#d9e7db"/><text x="90" y="84" textAnchor="middle" fontSize="25" fontWeight="700" fill="#204337">m a t</text></>:<path d="M90 56q-22-14-49-3v47q30-8 49 4 19-12 49-4V53q-27-11-49 3zm0 0v48" fill="#d9e7db" stroke="#356255" strokeWidth="4" strokeLinejoin="round"/>}</svg>}</span><span className="v34-copy"><span><strong>{label}</strong><small>{detail}</small></span><b aria-hidden="true">›</b></span></Link>;
}
export default function PlaywayPage() {
  const { playId } = useParams(); const { index, error } = useCourseIndex(playId === 'choice-practice' ? 'D14' : undefined);
  const location = useLocation(),navigate=useNavigate();
  const returnTo = (location.state as {playwayReturn?: {playId?:string;search?:string}} | null)?.playwayReturn;
  const validReturn = !!returnTo && returnTo.playId === playId;
  const fromHome=Boolean((location.state as {originHome?:boolean}|null)?.originHome);
  const back = {pathname:fromHome?'/today':'/learn',search:validReturn ? returnTo.search ?? '?view=ways' : fromHome?'':'?view=ways'};
  const way = playways.find(item => item.id === playId);
  if (error) return <section><p role="alert">{error}</p>{encryptedCourses && <Link to="/settings/course-access">课程授权与下载</Link>}</section>;
  if (!index) return <p>正在读取玩法…</p>;
  if (playId === 'choice-practice') {
    const choiceScenes=index.scenes.flatMap(scene=>scene.choice_practice?.options.length?[{id:scene.scene_id,title:scene.scene_id==='D14'?'交通工具':scene.title,practice:scene.choice_practice}]:[]);
    return <section className="ux-learning-way-detail"><Link className="ux-learning-back" to={back} state={validReturn ? {playwayReturn:returnTo} : undefined} onClick={e=>{if(fromHome&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();navigate(-1);}}}>{fromHome?'返回首页':'返回玩法'}</Link>
      {choiceScenes.length ? <ChoicePracticeDirectory scenes={choiceScenes} stopParent={stopOtherPlayback}/> : <><h1>听音选图</h1><p role="status">选图练习暂不可用，请检查课程资源。</p></>}</section>;
  }
  if (!way) return <section><h1>没有找到这个玩法</h1><Link to="/today">返回首页</Link></section>;
  const scenes = index.scenes.filter(s => (way.scenes as readonly string[]).includes(s.scene_id) && (way.mode !== 'rhyme' || (index.listening_programs ?? []).some(program => program.kind === 'rhyme' && program.scene_id === s.scene_id))); 
  return <section className="ux-learning-way-detail"><Link className="ux-learning-back" to={back} state={validReturn ? {playwayReturn:returnTo} : undefined}>返回玩法</Link><h1 tabIndex={-1}>{way.title}</h1><div className="ux-learning-prep"><p className="product-muted">家长陪同</p><p><strong>准备</strong>：{way.materials}</p><p>{way.description}</p></div><h2>试试这几步</h2><ol className="ux-learning-steps">{way.steps.map(step => <li key={step}>{step}</li>)}</ol><h2>选一个场景开始</h2>{!scenes.length && <p role="status">这个玩法对应的内容还在准备中。</p>}<div className="formal-grid">{scenes.map(scene => {
    const cover = index.event_frames.find(f => f.scene_id === scene.scene_id)?.image;
    return <Link key={scene.scene_id} className="formal-card" to={way.mode === 'rhyme' ? `/listen?kind=rhyme&scene=${scene.scene_id}` : `/courses/${scene.scene_id}?mode=${way.mode}&origin=play&play=${way.id}`}><div className="ux-learning-art">{cover && <CourseImage src={`${courseAssetBase}${cover}`} alt="" loading="lazy" variant="thumbnail"/>}</div><strong className="formal-card-title">{scene.title}</strong></Link>;
  })}</div><p className="product-muted">玩法只组织练习，不更改课程能力合同，不自动生成观察成绩。</p></section>;
}
