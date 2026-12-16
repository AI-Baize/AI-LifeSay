import {PlayOnce,useFamilyPlayback} from './useFamilyPlayback';
type Playback=ReturnType<typeof useFamilyPlayback>;
import {familyListeningId} from './familyListening';

import { useEffect, useId, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { familyAssetUrl, familyStages, getFamilyOrigin, getFamilyStage, isAdultOnly, loadFamilyCatalog, type FamilyCatalog, type FamilyLesson, type FamilyStage } from './offscreenFamilyCatalog';
import './offscreen-family.css';
import {useLearningRecord} from './useLearningRecord';

function StageBadge({stage}: {stage:FamilyStage}) {
  return <span className="offscreen-badge">{isAdultOnly(stage) ? '仅成人备课' : '家长陪同，短听一次'}</span>;
}
function FamilyImage({path}: {path:string}) {
  return <img className="offscreen-word-image" src={familyAssetUrl(path)} alt="" loading="lazy" />;
}
function Field({term,value}: {term:string; value:string}) {
  return <div><dt>{term}</dt><dd>{value}</dd></div>;
}
function Lesson({lesson, playback, fromListen, backQuery}: {lesson:FamilyLesson; playback:Playback; fromListen:boolean; backQuery:URLSearchParams}) {
  const record=useLearningRecord();
  const [marked,setMarked]=useState(false);
  const add = new URLSearchParams({age:lesson.stage, from:'listen', listenAge:backQuery.get('age') ?? lesson.stage});
  return <article className="ux-panel offscreen-lesson" id={lesson.id} data-offscreen-lesson={lesson.id}>
    <div className="offscreen-row"><h2>{lesson.title}</h2><StageBadge stage={lesson.stage}/></div>
    {!fromListen && lesson.image && <FamilyImage path={lesson.image}/>}
    {!fromListen && <dl className="offscreen-fields">
      <Field term="准备什么" value={lesson.setup}/>
      <Field term="怎么带领" value={lesson.action}/>
      <Field term="第一次" value={lesson.first}/>
      <Field term="另一次" value={lesson.revisit}/>
      <Field term="只换一项" value={lesson.transfer}/>
      <Field term="可以怎样回应" value={lesson.accepted}/>
      <Field term="什么时候停" value={lesson.stop}/>
    </dl>}
    {!fromListen && !isAdultOnly(lesson.stage) && <button type="button" disabled={marked} onClick={()=>{if(record({title:lesson.title,kind:'离屏活动',detail:'家长确认已做',done:true}))setMarked(true);}}>{marked?'已记入学习历史':'家长确认已完成活动'}</button>}
    <h3>成人可说</h3>
    <ul className="offscreen-lines">{lesson.lines.map((line,i) => <li key={i}><span lang="en-US">{line.en}</span><span>{line.zh}</span></li>)}</ul>
    <PlayOnce audio={lesson.audio} label={(isAdultOnly(lesson.stage) ? '成人试听：' : '短听一次：')+lesson.title} playback={playback}/>
    {fromListen ? <Link className="button-link" to={'/learn/offscreen/'+lesson.id+'?'+add.toString()}>查看活动做法</Link> :
      lesson.word && <section className="offscreen-word" aria-label="本课词卡">
        <h3>本课词卡</h3>
        {lesson.word.image && <FamilyImage path={lesson.word.image}/>}
        <p><strong lang="en-US">{lesson.word.en}</strong> · {lesson.word.zh}</p><p>{lesson.word.action}</p>
        {lesson.word.audio && <PlayOnce audio={lesson.word.audio} label={'词卡试听：'+lesson.word.en} playback={playback}/>}
      </section>}
  </article>;
}

export default function OffscreenFamily({listen = false}: {listen?:boolean}) {
  const location = useLocation();
  const [query,setQuery] = useSearchParams();
  const { activityId: id } = useParams();
  const [catalog,setCatalog] = useState<FamilyCatalog|null>(null);
  const [loadError,setLoadError] = useState(false);
  const [retry,setRetry] = useState(0);
  const playback = useFamilyPlayback();
  const {stop} = playback;
  const ageLabel = useId();
  const origin = getFamilyOrigin(query.get('origin'));
  const search = (query.get('q') ?? '').trim().slice(0,80).toLocaleLowerCase();
  const media = listen && query.get('tab') === 'music' ? 'music' : listen && query.get('tab') === 'stories' ? 'stories' : 'lessons';
  const stage = getFamilyStage(query.get('age'));
  const lesson = catalog?.lessons.find(item => item.id === id);
  const fromListen = query.get('from') === 'listen';
  useEffect(() => {
    let live = true;
    setLoadError(false);
    loadFamilyCatalog().then(data => { if(live) setCatalog(data); }).catch(() => { if(live) setLoadError(true); });
    return () => { live = false; };
  },[retry]);
  useEffect(() => () => stop(),[location.key,stop]);
  const updateQuery = (key:string,value:string) => {
    stop();
    setQuery(cur => {
      const next = new URLSearchParams(cur);
      if(value) next.set(key,value); else next.delete(key);
      return next;
    },{replace:true,preventScrollReset:true});
  };
  const level = [...familyStages].map(s=>s.id);
  const selected = stage ? [stage] : level;
  const directoryQuery = new URLSearchParams(query);
  directoryQuery.delete('from'); directoryQuery.delete('listenAge');
  const originBack = origin === 'home' ? '/today' : origin === 'scenes' ? '/learn?view=scenes' : '/learn';
  const returnQuery = new URLSearchParams();
  const listenAge = getFamilyStage(query.get('listenAge'));
  if (listenAge) returnQuery.set('age',listenAge);
  const inlineBack=!listen && id && query.get('inline')==='1' && !fromListen;
  const inlineState=location.state as {offscreenCard?:string;offscreenListSearch?:string}|null;
  const back = inlineBack ? '/learn'+(inlineState?.offscreenListSearch ?? '?view=ways&familyAge='+(lesson?.stage??stage??'')) : listen ? '/listen' : id ? fromListen ? '/listen?kind=immersion'+(query.get('listenScene')===familyListeningId(id)?'&view=play&scene='+familyListeningId(id):'') : '/learn/offscreen?'+directoryQuery.toString() : originBack;
  const backTitle = listen ? '返回听一听' : id ? fromListen ? '返回熏听' : '返回活动列表' : origin === 'home' ? '返回首页' : origin === 'scenes' ? '返回场景学习' : '返回玩法';
  return <section className="offscreen-family" aria-label={listen ? '亲子短听' : '亲子离屏活动'}>
    <Link className="ux-page-back" to={back} state={inlineBack ? {offscreenCard:inlineState?.offscreenCard??id}:undefined}>‹ {backTitle}</Link>
    <header className="offscreen-header"><p className="product-muted">0 至未满 3 岁 · 家长带领</p>
      <h1 tabIndex={-1}>{listen ? '亲子短听' : id ? '离屏活动卡' : '亲子离屏活动'}</h1>
      <p>{listen ? '先由成人选一条。手动播一次，退出或息屏停止，不进入定时熏听。' : '成人先看，再关掉屏幕做。不打卡，不要求孩子跟读或开口。'}</p>
      <p className="product-muted">E0／E1 的音频只供成人备课。孩子不想继续时立即停止，不以英语回应换取照护。</p>
    </header>
    {!listen && !fromListen && <Link className="button-link" to={lesson?'/listen?kind=immersion&view=play&scene='+familyListeningId(lesson.id):'/listen?kind=immersion'}>去熏听</Link>}
    <div className="offscreen-status" role={playback.notice.error ? 'alert' : 'status'}>{playback.notice.text}</div>
    {loadError ? <p role="alert">离屏课程暂时无法打开。 <button type="button" onClick={()=>setRetry(x=>x+1)}>重试</button></p> : !catalog ? <p role="status">正在读取离屏课程…</p> :
      id ? lesson ? <Lesson lesson={lesson} playback={playback} fromListen={false} backQuery={query}/> : <p role="status">没有找到这张活动卡。</p> :
      <>
        {listen && <div className="offscreen-tabs" role="group" aria-label="亲子聆听类型">
          {([{id:'lessons',label:'情境短听'},...(catalog.music.length ? [{id:'music',label:'音乐带唱'}] : []),...(catalog.stories.length ? [{id:'stories',label:'陪读故事'}] : [])]).map(item => <button type="button" key={item.id} aria-pressed={media===item.id} onClick={()=>updateQuery('tab',item.id)}>{item.label}</button>)}
        </div>}
        <p id={ageLabel} className="product-muted">按月龄找活动。阶段仅供挑选，不用于评估儿童能力。</p>
        <div className="offscreen-tabs" role="group" aria-labelledby={ageLabel}>
          <button type="button" aria-pressed={!stage} onClick={()=>updateQuery('age','')}>全部月龄</button>
          {familyStages.map(s => <button type="button" key={s.id} aria-pressed={stage===s.id} onClick={()=>updateQuery('age',s.id)}>{s.age}</button>)}
        </div>
        {!listen && <form className="course-search" role="search" onSubmit={e=>{e.preventDefault();updateQuery('q',String(new FormData(e.currentTarget).get('q')??'').trim().slice(0,80));}}><label htmlFor="offscreen-search">找活动或词卡</label><div className="course-search-field"><input name="q" id="offscreen-search" type="search" defaultValue={query.get('q')??''} key={query.get('q')??''} placeholder="例如：给杯子、轮流" maxLength={80}/><button type="submit">搜索</button></div></form>}
        {selected.map(sid=>{
          const meta = familyStages.find(s => s.id === sid)!;
          const heading = meta.age+' · '+meta.title;
          if(media === 'music') {
            const rows = catalog.music.filter(x=>x.stage===sid);
            return rows.length ? <section className="offscreen-group" key={sid}><h2>{heading}</h2>{rows.map(item=><article className="ux-panel" key={item.id}><div className="offscreen-row"><h3>{item.title}</h3><StageBadge stage={sid}/></div><p>{item.how}</p>
              <ul className="offscreen-lines">{item.lyricsEn.map((en,i)=><li key={i}><span lang="en-US">{en}</span><span>{item.lyricsZh[i]}</span></li>)}</ul>
              <PlayOnce audio={item.audio} label={'伴奏试听：'+item.title} playback={playback}/></article>)}</section> : null;
          }
          if(media === 'stories') {
            const rows = catalog.stories.filter(x=>x.stage===sid);
            return rows.length ? <section className="offscreen-group" key={sid}><h2>{heading}</h2>{rows.map(item=><article className="ux-panel" key={item.id}><div className="offscreen-row"><h3>{item.title}</h3><StageBadge stage={sid}/></div><p>{item.how}</p>{item.setup && <p>{item.setup}</p>}
              <PlayOnce audio={item.audio} label={'整篇试听：'+item.title} playback={playback}/>
              <details onToggle={e=>{if(!e.currentTarget.open) stop();}}><summary>查看全部语句</summary><ol>{item.pages.map((page,i)=><li key={i}><p lang="en-US">{page.en}</p><p>{page.zh}</p><p>{page.prop}</p>{page.audio && <PlayOnce audio={page.audio} label={'第 '+(i+1)+' 页试听：'+item.title} playback={playback}/>}</li>)}</ol></details></article>)}</section> : null;
          }
          const rows=catalog.lessons.filter(item=>item.stage===sid && (!search || [item.title,item.id,item.word?.en,item.word?.zh,...item.lines.flatMap(x=>[x.en,x.zh])].some(x=>x?.toLocaleLowerCase().includes(search))));
          if (!rows.length) return null;
          return <section className="offscreen-group" key={sid} aria-label={heading}>
            <h2>{heading}</h2>{listen ? <div className="offscreen-list">{rows.map(item=><Lesson key={item.id} lesson={item} playback={playback} fromListen backQuery={query}/>)}</div> :
            <div className="formal-grid offscreen-grid">{rows.map(item=>{
              const detail = new URLSearchParams(query);
              return <Link className="formal-card offscreen-card" key={item.id} to={'/learn/offscreen/'+item.id+'?'+detail.toString()} id={'offscreen-link-'+item.id}>
                {(item.image ?? item.word?.image) && <FamilyImage path={(item.image ?? item.word?.image)!}/>}<strong>{item.title}</strong><span>{isAdultOnly(item.stage) ? '家长活动 · 仅成人备课' : '家长带领 · 含词卡和短听'}</span>
              </Link>;
            })}</div>}
          </section>;
        })}
        {media==='lessons' && search && !catalog.lessons.some(item=>selected.includes(item.stage) && [item.title,item.id,item.word?.en,item.word?.zh,...item.lines.flatMap(x=>[x.en,x.zh])].some(x=>x?.toLocaleLowerCase().includes(search))) && <p role="status">没找到匹配活动，可换个词试试。</p>}
      </>}
  </section>;
}


