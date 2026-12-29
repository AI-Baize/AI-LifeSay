import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent} from 'react';
import {App as NativeApp} from '@capacitor/app';
import {SpeakerIcon} from '../components/SpeakerIcon';

import {CourseImage} from '../security/CourseImage';
import {courseResourceUrl, releaseCourseUrl} from '../security/courseVault';
import {cancelAudio} from '../services/audio';
import {CoursePlayback} from '../services/coursePlayback';
import {courseAssetBase, formalPackageBase, useCourseIndex, type EventFrame, type FormalLine} from './formalCourseData';
import {kidFrames, kidGroups, kidQueue, kidSwipe, validKidPosition, type KidMode, type KidPosition} from './kidReading';
import {androidListening, listeningNative, pauseManualForForeground, protectedBackgroundPlaying} from './listeningNative';
import {KidScenePicker} from './KidScenePicker';
import {useProductStore} from './store';
import {inHistoryWindow,type LearningRecord} from './learningHistory';


const progressKey = 'lifesay-kid-reading-v1';
const modeLabel = (mode: KidMode) => mode === 'echo' ? '跟读' : '听读';
function loadProgress() {
  try {const parsed: unknown = JSON.parse(localStorage.getItem(progressKey) ?? 'null'); return validKidPosition(parsed) ? parsed : null;}
  catch {return null;}
}
function putProgress(value: KidPosition | null) {
  try {if (value) localStorage.setItem(progressKey, JSON.stringify(value)); else localStorage.removeItem(progressKey);} catch { /* Reading still works without persistent storage. */ }
}

export default function KidsReading({leave, goTab, historyId}: {leave: () => void; goTab: (target: string) => void; historyId?:string|undefined}) {
  const resumeEntry=useProductStore(state=>historyId?state.data.learningHistory.find(e=>e.id===historyId):undefined);
  const resumeScene=resumeEntry?.kid?.position.ids[resumeEntry.kid.position.scene];
  const {index,error} = useCourseIndex();
  const resumeIndex=useCourseIndex(resumeScene);
  const groups = useMemo(() => kidGroups(index), [index]);
  const [selection,setSelection] = useState<string[]>([]);
  const [mode,setMode] = useState<KidMode>('tap');
  const [saved,setSaved] = useState(loadProgress);
  const [session,setSession] = useState<KidPosition|null>(null);
  const [auto,setAuto] = useState(false);
  const [picker,setPicker] = useState(false);
  const [notice,setNotice] = useState('');
  const sessionRef=useRef<KidPosition|null>(null);
  const shell = useRef<HTMLElement>(null);
  const journalId=useRef<string|undefined>(undefined);
  const usedHistory=useRef(false);
  const queue = useMemo(() => kidQueue(groups,session?.ids ?? []),[groups,session?.ids]);
  const selected = kidQueue(groups,selection);
  const missing = selection.length - selected.length;
  const valid = Boolean(session&&index&&queue.length===session.ids.length&&session.ids.every((id,i)=>queue[i]?.scene.scene_id===id)&&(!session.versions||session.versions.every((v,i)=>v===(queue[i]?.scene.segmented?.packageId??index.revision_id))));
  const item = session && valid ? queue[session.scene] : undefined;
  const requestExit = useCallback((target = '') => {if(sessionRef.current){putProgress(sessionRef.current);setSaved(sessionRef.current);sessionRef.current=null;setSession(null);setNotice('');}else if(target)goTab(target);else leave();},[goTab,leave,session]);
  useEffect(() => {
    const back = (event: Event) => { event.preventDefault(); requestExit(); };
    const tab = (event: Event) => { event.preventDefault(); requestExit((event as CustomEvent<string>).detail); };
    window.addEventListener('lifesay-android-back',back);
    window.addEventListener('lifesay-kids-tab',tab);
    return () => {window.removeEventListener('lifesay-android-back',back); window.removeEventListener('lifesay-kids-tab',tab);};
  },[requestExit]);
  useLayoutEffect(() => {window.scrollTo(0,0); shell.current?.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});},[Boolean(session)]);
  const update = useCallback((value: KidPosition) => {sessionRef.current=value;setSession(value);setSaved(value);putProgress(value);},[]);
  const log=(value:KidPosition,done=false,keepTime=false)=>{
    if(!index)return;const current=kidQueue(groups,value.ids);const scene=current[value.scene]?.scene;
    if(!scene||current.length!==value.ids.length)return;
    journalId.current??=globalThis.crypto?.randomUUID?.()??('kid-'+Date.now()+'-'+Math.random().toString(36).slice(2));
    const at=keepTime?useProductStore.getState().data.learningHistory.find(e=>e.id===journalId.current)?.at:Date.now();if(at===undefined)return;
    useProductStore.getState().recordLearning({id:journalId.current,title:scene.title,kind:'儿童模式',detail:modeLabel(value.mode)+' · 第 '+(value.frame+1)+' 张',at,done,...(!done?{kid:{position:value,versions:current.map(e=>e.scene.segmented?.packageId??index.revision_id)}}:{})});
  };
  const begin = (resume: boolean) => {
    if (!index || error) return;
    const requested:KidPosition|null = resume ? saved : {ids:selected.map(entry=>entry.scene.scene_id),mode,scene:0,frame:0,readFrames:[],versions:selected.map(e=>e.scene.segmented?.packageId??index.revision_id)};
    const checked = requested && kidQueue(groups,requested.ids);
    if (!requested || !checked || !checked.length || (!resume && missing) || checked.length !== requested.ids.length || requested.ids.some((id,i)=>id!==checked[i]?.scene.scene_id)||requested.versions?.some((v,i)=>v!==(checked[i]?.scene.segmented?.packageId??index.revision_id))) {
      setNotice('所选课程有变动，请重新选择可用场景。'); return;
    }
    if(!resume||useProductStore.getState().data.learningHistory.find(e=>e.id===journalId.current)?.done)journalId.current=undefined;
    setNotice(''); setSelection(requested.ids); setMode(requested.mode); setAuto(!resume && requested.mode==='echo'); update({...requested,versions:requested.versions??checked.map(e=>e.scene.segmented?.packageId??index.revision_id)});
  };
  useEffect(()=>{
    if(!historyId||!index||usedHistory.current)return;
    if(resumeScene&&!resumeIndex.index&&!resumeIndex.error)return;
    if(error||resumeIndex.error){usedHistory.current=true;setNotice('上次的课程暂不可用。');return;}
    usedHistory.current=true;
    const entry:LearningRecord|undefined=useProductStore.getState().data.learningHistory.find(e=>e.id===historyId);
    const savedRun=entry?.kid;
    const selectedRun=savedRun?kidQueue(groups,savedRun.position.ids):[];
    if(!entry||!savedRun||entry.done||!inHistoryWindow(entry.at)||selectedRun.length!==savedRun.position.ids.length||
      selectedRun.some((e,i)=>e.scene.scene_id!==savedRun.position.ids[i]||(e.scene.segmented?.packageId??index.revision_id)!==savedRun.versions[i])){
      setNotice('上次的课程或资源版本已变更，请重新选择。');return;
    }
    const active=resumeIndex.index?.scenes.find(x=>x.scene_id===resumeScene);
    if(!active || !resumeIndex.index || !kidFrames(active,resumeIndex.index.event_frames)[savedRun.position.frame]){setNotice('上次的位置不可用，请重新选择。');return;}
    journalId.current=entry.id;setAuto(false);setSelection(savedRun.position.ids);setMode(savedRun.position.mode);update({...savedRun.position,versions:savedRun.versions});
  },[historyId,index,error,groups,update,resumeScene,resumeIndex.index,resumeIndex.error]);
  const savedId=saved?.ids[saved.scene];
  const savedDetails=useCourseIndex(!session?savedId:undefined);
  const savedItem=Array.from(groups.values()).flat().find(e=>e.scene_id===savedId);
  const savedScene=savedDetails.index?.scenes.find(e=>e.scene_id===savedId);
  const savedFrames=savedScene&&savedDetails.index?kidFrames(savedScene,savedDetails.index.event_frames):[];
  const savedFrame=saved&&savedFrames[saved.frame];
  const savedAvailable=Boolean(saved&&savedItem&&savedFrame&&index&&(!saved.versions||saved.versions[saved.scene]===(savedItem.segmented?.packageId??index.revision_id)));
  const returnSetup = () => {sessionRef.current=null;setSession(null);setNotice('');};
  if (!session) return <section className="kid-page kid-setup kid-v323" ref={shell}>
    <div className="kid-top"><button className="ux-learning-back" onClick={leave}>‹ 返回</button><span>家长准备</span></div>
    <header><h1 tabIndex={-1}>准备今天的阅读</h1><p>选好后，把手机交给孩子。</p></header>
    {saved&&savedItem&&<div className="kid-card"><b>继续上次</b>
      {savedFrame&&<div className="kid-resume-art"><CourseImage src={courseAssetBase+savedFrame.image} alt={savedItem.title}/></div>}
      <p><strong>{savedItem.title}</strong> · {saved.frame+1}{savedFrames.length?'/'+savedFrames.length+' 张':' 张'}</p>
      <small>{modeLabel(saved.mode)} · 保留原位置</small><button className="primary kid-wide" disabled={!savedAvailable||!!error} onClick={()=>begin(true)}>继续阅读</button></div>}
    <div className="kid-card"><b>新一轮阅读</b>
      <div className="kid-mode-section"><h2>学习模式</h2>
      <div className="kid-mode-row" role="group" aria-label="学习模式">
      <button className={mode==='echo'?'primary':''} aria-pressed={mode==='echo'} onClick={()=>setMode('echo')}>跟读</button>
      <button className={mode==='tap'?'primary':''} aria-pressed={mode==='tap'} onClick={()=>setMode('tap')}>听读</button></div>
      <p className="kid-hint">{mode==='tap'?'左右滑图自动播放；点喇叭听单句。':'听示范后跟读，也可以只听。'}</p></div>
      <button className="kid-select" disabled={!index||!!error} onClick={()=>setPicker(true)}>选择场景　› {selected.length?<small>已选 {selected.length} 个小场景</small>:null}</button></div>
    {!index&&!error&&<p role="status">正在读取可用场景…</p>}
    {index&&!groups.size&&<p role="status">暂无可读场景。</p>}
    {(error||notice||!!missing)&&<p role="alert">{error||notice||'部分所选课程暂不可用，请重新选择。'}</p>}
    <div className="kid-start"><button className={selected.length?'primary':''} disabled={!selected.length||!!missing||!!error} onClick={()=>begin(false)}>{selected.length?'开始阅读':'选择场景后开始'}</button></div>
    {picker&&index&&<KidScenePicker groups={groups} index={index} selected={selection} onCancel={()=>setPicker(false)} onConfirm={ids=>{setSelection(ids);setNotice('');setPicker(false);}}/>}
  </section>;
  const advance=(next:number)=>{if(next>=queue.length||!valid)return;journalId.current=undefined;setAuto(true);update({...session,scene:next,frame:0,readFrames:[]});window.scrollTo({top:0,behavior:'instant'});};
  const onRead=(at:number,whole:boolean,last:boolean,totalFrames:number)=>{
    const now=sessionRef.current;if(!now)return;
    const prior=(now.readFrames??[]).filter(n=>n>=0&&n<totalFrames);const readFrames=whole?[...new Set([...prior,at])]:prior;
    const value={...now,frame:at,readFrames};update(value);log(value,whole&&last&&readFrames.length===totalFrames);
  };
  const replay=()=>{journalId.current=undefined;update({...session,frame:0,readFrames:[]});};
  return <section className="kid-page kid-reader kid-v323" ref={shell}>
    {valid&&item&&!error?<KidLesson key={item.scene.scene_id} sceneId={item.scene.scene_id} position={session} auto={auto}
      onExit={()=>requestExit()} onFrame={frame=>{const current=sessionRef.current;if(current){const next={...current,frame};update(next);if(journalId.current)log(next,false,true);}}}
      onRead={onRead} total={queue.length} nextCaption={queue[session.scene+1]?.scene.title} nextSceneId={queue[session.scene+1]?.scene.scene_id}
      onNext={()=>advance(session.scene+1)} onReplay={replay} onComplete={returnSetup}/>
      :<><h1 tabIndex={-1}>场景暂不可用</h1><p role="alert">课程资源已变化，请返回设置重新选择。</p><button onClick={returnSetup}>返回儿童模式设置</button></>}
  </section>;
}

function KidLesson({sceneId,position,auto,onExit,onFrame,onRead,total,nextCaption,nextSceneId,onNext,onReplay,onComplete}: {
  sceneId:string; position:KidPosition; auto:boolean; onExit:()=>void; onFrame:(frame:number)=>void; onRead:(at:number,whole:boolean,last:boolean,totalFrames:number)=>void;
  total:number; nextCaption:string|undefined; nextSceneId:string|undefined; onNext:()=>void; onReplay:()=>void; onComplete:()=>void;
}) {
  const {index,error} = useCourseIndex(sceneId);
  const prefs = useProductStore(state=>state.data.prefs);
  const scene = index?.scenes.find(row=>row.scene_id===sceneId);
  const frames = useMemo(()=>scene && index ? kidFrames(scene,index.event_frames):[],[scene,index]);
  const number = Math.min(position.frame,Math.max(0,frames.length-1));
  const frame = frames[number];
  const [player] = useState(()=>new CoursePlayback());
  const [playing,setPlaying] = useState(false);
  const [paused,setPaused] = useState(false);
  const [message,setMessage] = useState('');
  const [failed,setFailed] = useState(false);
  const [active,setActive] = useState('');
  const [done,setDone] = useState(false);
  const [expanded,setExpanded]=useState(false);
  const [selectedLine,setSelectedLine]=useState('');
  const [ended,setEnded]=useState(false);
  const resumeTarget=useRef<{frame:EventFrame;at:number;line?:FormalLine}|null>(null);
  const nextDetails=useCourseIndex(done?nextSceneId:undefined);
  const nextRecord=nextDetails.index?.scenes.find(row=>row.scene_id===nextSceneId);
  const canAdvance=Boolean(done&&nextSceneId&&nextRecord&&nextDetails.index&&!nextDetails.error&&kidFrames(nextRecord,nextDetails.index.event_frames).length);
  const started = useRef(false);
  const advanceLocked = useRef(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const pointer = useRef<{id:number;x:number;y:number}|null>(null);
  const turnAt = useRef(-Infinity);
  const playable = Boolean(scene && frame && !scene.specialty && !scene.choice_practice && !error);
  const getLines = useCallback((item:EventFrame) => item.line_ids.flatMap(id=>{
    const line=scene?.dialogue_lines.find(row=>row.line_id===id);
    if (!line) return [];
    const variant = line.branch_variants?.find(row=>row.branch_id===item.branch_id);
    return [variant ? {...line,...variant} : line];
  }),[scene]);
  const playLine = useCallback(async (line:FormalLine, token:number) => {
    if (!line.audio_enabled || !line.audio_asset) return player.say(line.text_en,token);
    const playAsset = async (path:string) => {
      let url:string;
      try {url=await courseResourceUrl(formalPackageBase+path);} catch {return false;}
      if (token!==player.token) {releaseCourseUrl(url);return false;}
      return player.play(url,token);
    };
    return await playAsset(line.audio_asset) && (!line.after_audio_asset || await playAsset(line.after_audio_asset));
  },[player]);
  const stop = useCallback((clearPause=true)=>{
    player.cancel(); busy.current=false;setPlaying(false);setActive('');if(clearPause)setPaused(false);
  },[player]);
  const suspend = useCallback(()=>{
    if(busy.current){stop();setPaused(true);}

  },[stop]);
  const markDone = useCallback(()=>{advanceLocked.current=false;setDone(true);},[]);
  const run = useCallback(async (target:EventFrame, at:number, single?:FormalLine, _manual=false) => {
    if (!playable || !mounted.current || document.hidden) return;
    started.current=true;stop();cancelAudio();resumeTarget.current={frame:target,at,...(single?{line:single}:{})};setEnded(false);
    const token=player.token;
    busy.current=true;setPlaying(true);setFailed(false);setMessage('');
    const alive=()=>mounted.current && token===player.token;
    const fail=(text:string)=>{if(alive()){busy.current=false;setPlaying(false);setFailed(true);setMessage(text);}};
    try {
      const admission=await pauseManualForForeground(alive);
      if(!alive())return;
      if(!admission.ok){fail(admission.message);return;}
      const lines=single?[single]:getLines(target);
      if(!lines.length){fail('这张图没有可读语句，请家长检查资源。');return;}
      for(const line of lines){
        if(!await player.wait(0,token) || !alive())return;
        setActive(line.line_id);setSelectedLine(line.line_id);setMessage('');
        if(!await playLine(line,token)){fail('这句暂时播不了，请重试或请家长检查课程资源。');return;}
        if(!alive())return;
        if(!single && position.mode==='echo'){
          setMessage('轮到你跟读，也可以只听。');
          const pause=prefs.echoPause==='long'?2200:prefs.echoPause==='short'?900:1500;
          if(!await player.wait(Math.min(10000,pause+line.text_en.trim().split(/\s+/).length*300),token))return;
        }
      }
      if(!single && target.hold_after_audio_ms && !await player.wait(target.hold_after_audio_ms,token))return;
      if(!alive())return;
      onRead(at,!single,at===frames.length-1,frames.length);
      setMessage('');setActive('');busy.current=false;setPlaying(false);setEnded(true);
      if(single)return;
      if(at===frames.length-1)return; // Stay until the child intentionally advances.
      if(position.mode==='echo'){
        busy.current=true;setPlaying(true);
        if(!await player.wait(1100,token)||!alive())return;
        onFrame(at+1);const next=frames[at+1];if(next)void run(next,at+1);
      }
    } catch {fail('音频暂时无法播放，请重试。');}
  },[auto,frames,getLines,onRead,onFrame,playLine,playable,player,position.mode,prefs.echoPause,stop]);
  useEffect(()=>{
    mounted.current=true;
    const hidden=()=>{if(document.hidden)suspend();};
    const detach=androidListening ? NativeApp.addListener('appStateChange',state=>{if(!state.isActive)suspend();}):null;
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('lifesay-resources-changed',suspend);
    const monitor=androidListening?window.setInterval(()=>{if(!busy.current)return;const token=player.token;void Promise.all([listeningNative.status(),protectedBackgroundPlaying()]).then(([state,protectedPlaying])=>{if(mounted.current && token===player.token && busy.current && (state.status==='playing'||protectedPlaying)){suspend();setMessage(state.manual?'已为其他播放暂停。':'已为定时熏听暂停。');}}).catch(()=>undefined);},350):undefined;
    return ()=>{mounted.current=false;player.cancel();busy.current=false;document.removeEventListener('visibilitychange',hidden);window.removeEventListener('lifesay-resources-changed',suspend);if(detach)void detach.then(listener=>listener.remove());window.clearInterval(monitor);};
  },[player,suspend]);
  useEffect(()=>{if(auto && playable && frame && !started.current){started.current=true;void run(frame,number);}},[auto,frame,number,playable,run]);
  const nextScene=useCallback(()=>{if(advanceLocked.current||!canAdvance)return;advanceLocked.current=true;stop();onNext();},[canAdvance,onNext,stop]);
  if(error || (index && !playable)) return <><h1 tabIndex={-1}>场景暂不可用</h1><p role="alert">{error || '此场景需要互动或资源尚未载入。'}</p><button onClick={onExit}>退出</button></>;
  if(!scene||!frame)return <><h1 tabIndex={-1}>正在读取场景…</h1><button onClick={onExit}>退出</button></>;
  const flip=(delta:number)=>{
    if(done)return;
    const next=number+delta;
    if(next===frames.length&&delta===1){started.current=true;stop();setFailed(false);setMessage('');markDone();return;}
    if(next<0 || next>=frames.length)return;
    started.current=true;stop();setFailed(false);setMessage('');setExpanded(false);setSelectedLine('');onFrame(next);void run(frames[next]!,next);
  };
  const finishPointer=(event:PointerEvent<HTMLDivElement>)=>{
    const start=pointer.current; pointer.current=null;
    if(start?.id!==event.pointerId)return;
    const dx=event.clientX-start.x,dy=event.clientY-start.y,delta=kidSwipe(dx,dy);
    if(Math.abs(dx)>10 || Math.abs(dy)>10)turnAt.current=performance.now();
    if(delta)flip(delta);
  };
  const reread=()=>{advanceLocked.current=false;setDone(false);stop();setMessage('');setFailed(false);setExpanded(false);setSelectedLine('');onReplay();void run(frames[0]!,0);};
  const toggle=()=>{
    if(paused||player.paused){if(busy.current){const token=player.token;void pauseManualForForeground(()=>mounted.current&&token===player.token).then(res=>{if(token!==player.token||!mounted.current)return;if(res.ok){player.resume();setPaused(false);}else setMessage(res.message);}).catch(()=>setMessage('音频暂时无法恢复，请重试。'));}else {const target=resumeTarget.current;void run(target?.frame??frame,target?.at??number,target?.line);}}
    else if(busy.current){player.pause();setPaused(true);}
    else void run(frame,number);
  };
  const last = number===frames.length-1;
  const lines=getLines(frame);
  const displayLine=lines.find(line=>line.line_id===(active||selectedLine))??lines[0];
  const completeScene=frames.every((_,i)=>(position.readFrames??[]).includes(i));
  const lineButton=(line:FormalLine)=><button key={line.line_id} className={'formal-line '+(active===line.line_id?'is-active':'')} onClick={()=>void run(frame,number,line,true)}><SpeakerIcon/><span><span lang="en-US">{line.text_en}</span>{line.text_zh&&<span className="formal-translation">{line.text_zh}</span>}</span></button>;
  return <>
    <div className="kid-top kid-reader-title"><h1 tabIndex={-1}>{done?'阅读完成':scene.title}</h1><button className="ux-learning-back" onClick={onExit}>退出</button></div>
    {done?<section className="kid-finish" aria-label="阅读完成" onPointerDown={e=>{if(e.isPrimary&&e.button===0&&!(e.target as HTMLElement).closest('button'))pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY};}} onPointerCancel={()=>{pointer.current=null;}} onPointerUp={e=>{const p=pointer.current;pointer.current=null;if(p?.id===e.pointerId&&kidSwipe(e.clientX-p.x,e.clientY-p.y)===1)nextScene();}}>
      <div className="kid-outcome"><span aria-hidden="true">🌟</span><h2>{completeScene?'这场读完啦！':'本轮位置已保留'}</h2><p>{scene.title} · {number+1} / {frames.length} 张</p><small>本轮 {position.scene+1} / {total} 个小场景</small></div>
      {nextCaption&&<div className="kid-card"><small>接下来</small><b>{nextCaption}</b><p className="kid-hint">{canAdvance?'想继续就点下一场，或左滑本页。':nextDetails.error?'下一场暂不可用。':'正在确认下一场资源…'}</p></div>}
      <button onClick={reread}>再读一遍</button>
      <div className="kid-finish-dock"><button className="primary" disabled={!canAdvance} onClick={nextScene}>下一场</button><button onClick={()=>{stop();onComplete();}}>结束本轮</button></div>
    </section>:<>
    <div className="kid-frame-meta"><p>第 {number+1} / {frames.length} 张　·　{modeLabel(position.mode)}</p></div>
    <div className="kid-progress" aria-hidden="true"><i style={{width:((number+1)/frames.length*100)+'%'}}/></div>
    <div className="kid-picture" onPointerDown={event=>{if(!event.isPrimary||event.button!==0)return;turnAt.current=-Infinity;pointer.current={id:event.pointerId,x:event.clientX,y:event.clientY};}} onPointerUp={finishPointer} onPointerCancel={()=>{pointer.current=null;}}
      onClickCapture={event=>{if(performance.now()-turnAt.current<420){event.preventDefault();event.stopPropagation();}}}>
      <button className="formal-picture" aria-label="播放当前图片" onClick={()=>void run(frame,number)}><CourseImage src={courseAssetBase+frame.image} alt={scene.title+'，第 '+(number+1)+' 张'}/></button>
    </div>
    <div className="kid-dots" aria-hidden="true">{frames.length<=12?frames.map((_,i)=>i===number?'●':'○').join(' '):(number+1)+'/'+frames.length}</div>
    <p className="kid-hint">{last?'左滑进入完成页 · 右滑上一张':'左滑下一张 · 右滑上一张'}</p>
    {displayLine&&<div className="kid-card kid-current-line">{position.mode==='echo'&&<p>{message||'听示范后跟读'}</p>}{lineButton(displayLine)}</div>}
    {position.mode==='tap'&&<div className="kid-card"><button className="kid-dialogue-toggle" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>本页全部对话 {expanded?'▴':'▾'}　<small>{lines.length}句</small></button>{expanded&&<div className="formal-dialogue">{lines.map(lineButton)}</div>}</div>}
    {position.mode==='echo'&&displayLine&&<div className="kid-mode-row"><button onClick={()=>void run(frame,number,displayLine,true)}>↻ 再听一句</button><button disabled={lines.indexOf(displayLine)===lines.length-1} onClick={()=>{const n=lines[lines.indexOf(displayLine)+1];if(n)void run(frame,number,n,true);}}>下一句 ›</button></div>}
    {(message||paused||failed)&&<p className="kid-status" role="status">{paused?'已暂停':message}</p>}
    <div className="kid-reader-dock" aria-label="翻页与播放"><button disabled={number===0} onClick={()=>flip(-1)}>‹ 上一张</button><button className="primary" onClick={toggle}>{paused?'▶ 继续':playing?'Ⅱ 暂停':ended?'▶ 重听':'▶ 播放'}</button><button onClick={()=>flip(1)}>{last?'完成 ›':'下一张 ›'}</button></div>
    {failed&&<button onClick={()=>void run(frame,number)}>重试本页</button>}
    </>}
  </>;
}
