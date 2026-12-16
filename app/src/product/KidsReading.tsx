import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent} from 'react';
import {App as NativeApp} from '@capacitor/app';
import {SpeakerIcon} from '../components/SpeakerIcon';

import {CourseImage} from '../security/CourseImage';
import {courseResourceUrl, releaseCourseUrl} from '../security/courseVault';
import {cancelAudio} from '../services/audio';
import {CoursePlayback} from '../services/coursePlayback';
import {AppModal} from './AppModal';
import {courseAssetBase, formalPackageBase, useCourseIndex, type EventFrame, type FormalLine} from './formalCourseData';
import {kidFrames, kidGroupBounds, kidGroups, kidQueue, kidSwipe, validKidPosition, type KidMode, type KidPosition} from './kidReading';
import {androidListening, listeningNative} from './listeningNative';
import {ListeningScenePicker} from './ListeningScenePicker';
import {useProductStore} from './store';
import {inHistoryWindow,type LearningRecord} from './learningHistory';


const progressKey = 'lifesay-kid-reading-v1';
const modeLabel = (mode: KidMode) => mode === 'echo' ? '跟读' : '点读';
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
  const [mode,setMode] = useState<KidMode>('echo');
  const [saved,setSaved] = useState(loadProgress);
  const [session,setSession] = useState<KidPosition|null>(null);
  const [auto,setAuto] = useState(false);
  const [picker,setPicker] = useState(false);
  const [notice,setNotice] = useState('');
  const [exit,setExit] = useState<string|null>(null);
  const shell = useRef<HTMLElement>(null);
  const journalId=useRef<string|undefined>(undefined);
  const usedHistory=useRef(false);
  const queue = useMemo(() => kidQueue(groups,session?.ids ?? []),[groups,session?.ids]);
  const selected = kidQueue(groups,selection);
  const missing = selection.length - selected.length;
  const valid = Boolean(session && queue.length===session.ids.length && session.ids.every((id,i)=>queue[i]?.scene.scene_id===id));
  const item = session && valid ? queue[session.scene] : undefined;
  const requestExit = useCallback((target = '') => {if (session) setExit(target); else if (target) goTab(target); else leave();},[goTab,leave,session]);
  useEffect(() => {
    const back = (event: Event) => { event.preventDefault(); requestExit(); };
    const tab = (event: Event) => { event.preventDefault(); requestExit((event as CustomEvent<string>).detail); };
    window.addEventListener('lifesay-android-back',back);
    window.addEventListener('lifesay-kids-tab',tab);
    return () => {window.removeEventListener('lifesay-android-back',back); window.removeEventListener('lifesay-kids-tab',tab);};
  },[requestExit]);
  useLayoutEffect(() => {window.scrollTo(0,0); shell.current?.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});},[Boolean(session)]);
  const update = useCallback((value: KidPosition) => {setSession(value); setSaved(value); putProgress(value);},[]);
  const log=(value:KidPosition,done=false,keepTime=false)=>{
    if(!index)return;const current=kidQueue(groups,value.ids);const scene=current[value.scene]?.scene;
    if(!scene||current.length!==value.ids.length)return;
    journalId.current??=globalThis.crypto?.randomUUID?.()??('kid-'+Date.now()+'-'+Math.random().toString(36).slice(2));
    const at=keepTime?useProductStore.getState().data.learningHistory.find(e=>e.id===journalId.current)?.at:Date.now();if(at===undefined)return;
    useProductStore.getState().recordLearning({id:journalId.current,title:scene.title,kind:'儿童模式',detail:modeLabel(value.mode)+' · 第 '+(value.frame+1)+' 张',at,done,...(!done?{kid:{position:value,versions:current.map(e=>e.scene.segmented?.packageId??index.revision_id)}}:{})});
  };
  const begin = (resume: boolean) => {
    if (!index || error) return;
    const requested = resume ? saved : {ids:selected.map(entry=>entry.scene.scene_id),mode,scene:0,frame:0};
    const checked = requested && kidQueue(groups,requested.ids);
    if (!requested || !checked || !checked.length || (!resume && missing) || checked.length !== requested.ids.length || requested.ids.some((id,i)=>id!==checked[i]?.scene.scene_id)) {
      setNotice('所选课程有变动，请重新选择可用场景。'); return;
    }
    if(!resume)journalId.current=undefined;
    setNotice(''); setSelection(requested.ids); setMode(requested.mode); setAuto(!resume && requested.mode==='echo'); update(requested);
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
    journalId.current=entry.id;setAuto(false);setSelection(savedRun.position.ids);setMode(savedRun.position.mode);update(savedRun.position);
  },[historyId,index,error,groups,update,resumeScene,resumeIndex.index,resumeIndex.error]);
  const returnSetup = () => {setSession(null); setExit(null); setNotice('');};
  if (!session) return <section className="kid-page kid-setup" ref={shell}>
    <button className="ux-learning-back" onClick={leave}><span aria-hidden="true">‹ </span>返回</button>
    <header><h1 tabIndex={-1}>儿童模式</h1><p>先选场景，再选怎么读。</p></header>
    <div className="kid-step"><h2>01　选择场景</h2>
      <button disabled={!index || !!error} onClick={()=>setPicker(true)}>选择场景<small>{selected.length ? `已选 ${selected.length} 个小场景 · ${new Set(selected.map(entry=>entry.group)).size} 个大场景` : '可选择多个小场景'}</small></button>
    </div>
    <div className="kid-step"><h2>02　选择读法</h2><div className="kid-choices" role="group" aria-label="选择读法">
      <button aria-pressed={mode==='echo'} onClick={()=>setMode('echo')}>跟读<small>听一句，再跟一句</small></button>
      <button aria-pressed={mode==='tap'} onClick={()=>setMode('tap')}>点读<small>想听哪句，就点哪句</small></button>
    </div></div>
    {!index && !error && <p role="status">正在读取可用场景…</p>}
    {index && !groups.size && <p role="status">暂无可读场景。</p>}
    {(error || notice || !!missing) && <p role="alert">{error || notice || '部分所选课程暂不可用，请重新选择。'}</p>}
    <div className="kid-start">
      {saved && <button disabled={!index || !!error} onClick={()=>begin(true)}>继续上次</button>}
      <button className="primary" disabled={!selected.length || !!missing || !!error} onClick={()=>begin(false)}>开始</button>
    </div>
    {picker && <ListeningScenePicker groups={groups} labels={index?.groups ?? {}} selected={selection} onCancel={()=>setPicker(false)} onConfirm={ids=>{setSelection(ids);setNotice('');setPicker(false);}}/>}
  </section>;
  const bounds = kidGroupBounds(queue,session.scene);
  const advance = (next: number) => {setAuto(session.mode==='echo'); const position={...session,scene:next,frame:0}; update(position); if(journalId.current)log(position,false,true); window.scrollTo({top:0,behavior:'instant'});};
  const complete = () => {if(journalId.current)log(session,true);putProgress(null); setSaved(null); returnSetup();};
  return <section className="kid-page kid-reader" ref={shell}>
    {valid && item && !error ? <KidLesson key={item.scene.scene_id} sceneId={item.scene.scene_id} position={session} auto={auto}
      interrupted={exit!==null} onExit={()=>requestExit()} onFrame={(frame,manual)=>{const next={...session,frame};update(next);if(manual||journalId.current)log(next,false,!manual);}} onEngage={(frame)=>log({...session,frame})}
      groupLast={session.scene===bounds.last} groupFirst={bounds.first} total={queue.length}
      nextCaption={queue[session.scene+1]?.scene.title}
      nextGroupCaption={queue[bounds.last+1]?.scene.category_title ?? (queue[bounds.last+1] && index?.groups[queue[bounds.last+1]!.scene.category])}
      onNext={()=>advance(session.scene+1)} onReplayGroup={()=>{if(bounds.first===session.scene)return false;advance(bounds.first);return true;}} onComplete={complete}/>
      : <><h1 tabIndex={-1}>场景暂不可用</h1><p role="alert">课程资源已变化，请返回设置重新选择。</p><button onClick={returnSetup}>返回儿童模式设置</button></>}
    {exit!==null && <AppModal title="退出儿童模式？" onClose={()=>setExit(null)}><p>已暂停，保留本次阅读位置。</p><div className="kid-exit-actions"><button className="primary" onClick={()=>setExit(null)}>继续阅读</button><button onClick={()=>{if(exit)goTab(exit);else returnSetup();}}>退出并保留进度</button></div></AppModal>}
  </section>;
}

function KidLesson({sceneId,position,auto,interrupted,onExit,onFrame,onEngage,groupLast,groupFirst,total,nextCaption,nextGroupCaption,onNext,onReplayGroup,onComplete}: {
  sceneId:string; position:KidPosition; auto:boolean; interrupted:boolean; onExit:()=>void; onFrame:(frame:number,manual?:boolean)=>void;onEngage:(frame:number)=>void;
  groupLast:boolean; groupFirst:number; total:number; nextCaption:string|undefined; nextGroupCaption:string|undefined; onNext:()=>void; onReplayGroup:()=>boolean; onComplete:()=>void;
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
  const [countdown,setCountdown] = useState<number|null>(null);
  const [holdCountdown,setHoldCountdown] = useState(false);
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
    setHoldCountdown(true);
  },[stop]);
  const markDone = useCallback(()=>{advanceLocked.current=false;setDone(true);setHoldCountdown(false);setCountdown(groupLast?null:3);},[groupLast]);
  const run = useCallback(async (target:EventFrame, at:number, single?:FormalLine, manual=false) => {
    if (!playable || !mounted.current || document.hidden) return;
    started.current=true; stop(); cancelAudio();
    const token=player.token;
    busy.current=true;setPlaying(true);setFailed(false);setMessage('');
    const alive=()=>mounted.current && token===player.token;
    const fail=(text:string)=>{if(alive()){busy.current=false;setPlaying(false);setFailed(true);setMessage(text);}};
    try {
      if(androidListening){
        const native=await listeningNative.status();
        if(!alive())return;
        if(native.status==='playing' && !native.manual){fail('定时熏听正在播放，结束后可重试。');return;}
        if(native.status==='playing')await listeningNative.control({action:'pause'});
        if(!alive())return;
      }
      const lines=single?[single]:getLines(target);
      if(!lines.length){fail('这张图没有可读语句，请家长检查资源。');return;}
      for(const line of lines){
        if(!await player.wait(0,token) || !alive())return;
        setActive(line.line_id);setMessage('');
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
      if(manual||auto)onEngage(at);
      setMessage('');setActive('');
      if(single || position.mode==='tap'){busy.current=false;setPlaying(false);if(!single && at===frames.length-1)markDone();return;}
      if(at===frames.length-1){busy.current=false;setPlaying(false);markDone();return;}
      if(!await player.wait(1100,token) || !alive())return;
      onFrame(at+1);
      const next=frames[at+1];
      if(next) void run(next,at+1);
    } catch {fail('音频暂时无法播放，请重试。');}
  },[auto,frames,getLines,markDone,onEngage,onFrame,playLine,playable,player,position.mode,prefs.echoPause,stop]);
  useEffect(()=>{
    mounted.current=true;
    const hidden=()=>{if(document.hidden)suspend();};
    const detach=androidListening ? NativeApp.addListener('appStateChange',state=>{if(!state.isActive)suspend();}):null;
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('lifesay-resources-changed',suspend);
    const monitor=androidListening?window.setInterval(()=>{if(!busy.current)return;const token=player.token;void listeningNative.status().then(state=>{if(mounted.current && token===player.token && busy.current && state.status==='playing'&&!state.manual){suspend();setMessage('已为定时熏听暂停。');}}).catch(()=>undefined);},350):undefined;
    return ()=>{mounted.current=false;player.cancel();busy.current=false;document.removeEventListener('visibilitychange',hidden);window.removeEventListener('lifesay-resources-changed',suspend);if(detach)void detach.then(listener=>listener.remove());window.clearInterval(monitor);};
  },[player,suspend]);
  useEffect(()=>{if(interrupted)suspend();},[interrupted,suspend]);
  useEffect(()=>{if(auto && !interrupted && playable && frame && !started.current){started.current=true;void run(frame,number);}},[auto,frame,interrupted,number,playable,run]);
  const nextScene = useCallback(()=>{if(advanceLocked.current)return;advanceLocked.current=true;stop();onNext();},[onNext,stop]);
  useEffect(()=>{
    if(!done || groupLast || holdCountdown || interrupted || countdown===null)return;
    if(countdown===0){nextScene();return;}
    const timer=window.setTimeout(()=>setCountdown(countdown-1),1000);
    return ()=>window.clearTimeout(timer);
  },[countdown,done,groupLast,holdCountdown,interrupted,nextScene]);
  if(error || (index && !playable)) return <><h1 tabIndex={-1}>场景暂不可用</h1><p role="alert">{error || '此场景需要互动或资源尚未载入。'}</p><button onClick={onExit}>退出</button></>;
  if(!scene||!frame)return <><h1 tabIndex={-1}>正在读取场景…</h1><button onClick={onExit}>退出</button></>;
  const flip=(delta:number)=>{
    const next=number+delta; if(next<0 || next>=frames.length || done)return;
    const continueReading=position.mode==='echo' && busy.current && !paused && !player.paused;
    started.current=true;stop(!paused);setFailed(false);setMessage('');onFrame(next,true);if(continueReading)void run(frames[next]!,next);
  };
  const finishPointer=(event:PointerEvent<HTMLDivElement>)=>{
    const start=pointer.current; pointer.current=null;
    if(start?.id!==event.pointerId)return;
    const dx=event.clientX-start.x,dy=event.clientY-start.y,delta=kidSwipe(dx,dy);
    if(Math.abs(dx)>10 || Math.abs(dy)>10)turnAt.current=performance.now();
    if(delta)flip(delta);
  };
  const reread = () => {
    advanceLocked.current=false;setDone(false);setCountdown(null);setHoldCountdown(false);stop();setMessage('');setFailed(false);onFrame(0);
    if(position.mode==='echo')void run(frames[0]!,0);
  };
  const toggle = () => {
    if(paused || player.paused){if(busy.current){player.resume();setPaused(false);}else void run(frame,number);}
    else if(busy.current){player.pause();setPaused(true);}
  };
  const last = number===frames.length-1;
  const lines=getLines(frame);
  return <>
    <div className="kid-bar"><p className="formal-scene-code">{scene.scene_id} · {scene.category_title ?? index?.groups[scene.category] ?? scene.category}</p><button className="ux-learning-back" onClick={onExit}>退出</button></div>
    <h1 tabIndex={-1}>{scene.title}</h1>
    <div className="kid-frame-meta"><p>第 {number+1} / {frames.length} 张</p><span className="kid-mode">{modeLabel(position.mode)}</span></div>
    {done ? <section className="kid-finish" aria-label="阅读完成">
      <h2>{groupLast?'本组已选内容读完了':'这一小场读完了'}</h2>
      <p>本轮第 {position.scene+1} / {total} 个小场景</p>
      {groupLast ? <><p>{nextCaption ? `下一组：${nextGroupCaption ?? nextCaption}` : '本轮已选场景都读完了。'}</p><div>
        <button onClick={()=>{if(groupFirst===position.scene || !onReplayGroup())reread();}}>重读本组</button>
        {nextCaption ? <button className="primary" onClick={nextScene}>下一个大场景</button> : <button className="primary" onClick={onComplete}>返回儿童模式设置</button>}
      </div></> : <><p role="status">接下来：{nextCaption}{holdCountdown?' · 已暂停':` · ${countdown ?? 0} 秒后继续`}</p><div>
        <button className="primary" onClick={nextScene}>现在继续</button><button onClick={()=>setHoldCountdown(value=>!value)}>{holdCountdown?'继续倒计时':'暂停倒计时'}</button><button onClick={reread}>重读本场</button>
      </div></>}
    </section> : <>
    <div className="kid-picture" onPointerDown={event=>{if(!event.isPrimary || event.button!==0 || (event.target as HTMLElement).closest('.kid-arrow') || event.clientX<24||event.clientX>innerWidth-24)return;turnAt.current=-Infinity;pointer.current={id:event.pointerId,x:event.clientX,y:event.clientY};}} onPointerUp={finishPointer} onPointerCancel={()=>{pointer.current=null;}}
      onClickCapture={event=>{if(performance.now()-turnAt.current<420 && !(event.target as HTMLElement).closest('.kid-arrow')){event.preventDefault();event.stopPropagation();}}}>
      <button className="formal-picture" aria-label="播放当前图片" onClick={()=>{onEngage(number);void run(frame,number,undefined,true);}}><CourseImage src={courseAssetBase+frame.image} alt={`${scene.title}，第 ${number+1} 张`}/></button>
      <button className="kid-arrow prev" aria-label="图内上一张" disabled={number===0} onClick={()=>flip(-1)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
      <button className="kid-arrow next" aria-label="图内下一张" disabled={last} onClick={()=>flip(1)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
    </div>
    <p className="kid-hint">图片可左右滑动{position.mode==='tap'?'，点图片或语句播放':''}</p>
    <h2 className="ux-learning-dialogue-title">本页对话</h2>
    <div className="formal-dialogue" aria-label="当前图片对应的英语语句">{lines.map(line=><button key={line.line_id} className={`formal-line ${active===line.line_id?'is-active':''}`} onClick={()=>{onEngage(number);void run(frame,number,line,true);}}><SpeakerIcon/><span><span lang="en-US">{line.text_en}</span>{line.text_zh&&<span className="formal-translation">{line.text_zh}</span>}</span></button>)}</div>
    <p className="kid-status" role="status">{paused ? (message || '已暂停') : message}</p>
    <div className="formal-frame-controls" aria-label="翻页与播放"><button disabled={number===0} onClick={()=>flip(-1)}>上一张</button><button disabled={last} onClick={()=>flip(1)}>下一张</button><button disabled={!playing&&!paused} onClick={toggle}>{paused?'继续':'暂停'}</button></div>
    {failed && <button onClick={()=>void run(frame,number)}>重试本页</button>}
    {position.mode==='tap' && last && !failed && !playing && <button onClick={()=>{onEngage(number);markDone();}}>读完了</button>}
    </>}
  </>;
}
