import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCourseIndex, courseAssetBase as assetBase, formalPackageBase as formalBase, type CourseIndex, type FormalScene, type ListeningKind, type ListeningProgram } from './formalCourseData';
import { ChevronIcon, DisclosureCue } from '../components/DisclosureCue';
import { cancelSpeech, speak } from '../services/tts';
import { CourseImage } from '../security/CourseImage';
import { courseResourceUrl, encryptedCourses, releaseCourseUrl } from '../security/courseVault';
import { androidListening, listeningNative, startManualListening } from './listeningNative';
import { listeningSceneGroups, ListeningScenePicker } from './ListeningScenePicker';
import { useFamilyListening } from './familyListening';
import { PlayOnce,useFamilyPlayback } from './useFamilyPlayback';
import { App as NativeApp } from '@capacitor/app';
import { familyAssetUrl, familyStoryPageAt } from './offscreenFamilyCatalog';
import { CoursePlayback } from '../services/coursePlayback';
import type { RuntimeParentMedia } from '../security/formalRuntimeSchema';
import { eligibleListeningMediaItem, eligibleListeningMediaScene } from '../security/r13ListeningMedia';
import { storyCueAt, storyCueTranslations, storyLineView, StoryPictures, StoryText } from './StoryResponsive';
import './ux-listen.css';

const kinds: { id: ListeningKind; label: string }[] = [{ id: 'immersion', label: '熏听' }, { id: 'rhyme', label: '音乐' }, { id: 'story', label: '故事' }];
const recentListening = new Map<ListeningKind, { query: string; title: string; segments: number }>();

type CourseStoryEntry = {scene: FormalScene; media: RuntimeParentMedia; cover: string | undefined; translations: ReadonlyMap<string,string>};

export function storyDisplayTitle(title: string) {
  const original = title.trim();
  const knownActionTitles: Record<string, string> = {'听自制睡前小故事':'自制睡前小故事','听睡前小故事':'睡前小故事','听看昼夜故事':'昼夜故事'};
  return knownActionTitles[original] ?? (original.replace(/^听(?:\s*[：:·—-]\s*|\s+)(?=\S)/u, '') || original);
}

function chinesePart(title: string) {
  const withoutCode = title.trim().replace(/^RHY(?:[-_.][A-Z0-9]+)+\b[\s:：-]*/iu,'');
  const han = /\p{Script=Han}/u;
  const candidates = withoutCode.split(/\r?\n|[|｜／]|\s+\/\s+|\s+[-–—]\s+|[（(]|[）)]/u).filter(value => han.test(value));
  return (candidates[0] ?? '').replace(/^[^\p{Script=Han}]+|[^\p{Script=Han}]+$/gu,'')
    .replace(/[A-Za-z]+(?:[ .'’-]+[A-Za-z]+)*/gu,'').replace(/\s{2,}/gu,' ').trim();
}

const musicDisplayTitle = (title: string) => title.replace(/熏听韵律|韵律/gu, '音乐');

function courseMediaDisplayTitle({scene,media}: CourseStoryEntry) {
  const title = storyDisplayTitle(chinesePart(media.title));
  const label = media.kind === 'rhythm' ? '音乐' : '故事';
  if (title && !/^(?:故事|熏听韵律|韵律|音乐|家长试听|试听)(?:[\s·]*(?:家长试听|试听))?$/u.test(title)) return media.kind === 'rhythm' ? musicDisplayTitle(title) : title;
  const baseTitle = storyDisplayTitle(chinesePart(scene.title));
  const sceneTitle = media.kind === 'rhythm' ? musicDisplayTitle(baseTitle) : baseTitle;
  return sceneTitle ? (sceneTitle.endsWith(label) ? sceneTitle : `${sceneTitle} · ${label}`) : label;
}

function listeningTitle(program: ListeningProgram, scene?: FormalScene) {
  const title = program.title?.trim();
  const genericRhythm = program.kind === 'rhyme' && /^(?:熏听韵律|韵律|音乐)$/u.test(title ?? '');
  const genericImmersion = program.kind === 'immersion' && /^(?:场景)?熏听$/u.test(title ?? '');
  const display = (!title || genericRhythm || genericImmersion || /^(?:SC-)?[A-Z]+\d+(?:[-.]\w+)+$/i.test(title)) && scene?.title ? scene.title : title || scene?.title || '';
  return program.kind === 'story' ? storyDisplayTitle(display) : program.kind === 'rhyme' ? musicDisplayTitle(display) : display;
}

function useCourseStoryEntries(index: CourseIndex, load: boolean) {
  const [result, setResult] = useState<{index: CourseIndex; entries: CourseStoryEntry[]} | null>(null);
  useEffect(() => {
    if (!load) return;
    let current = true;
    const candidates = index.scenes.filter(eligibleListeningMediaScene);
    void import('../security/formalLevelImport').then(async ({ openFormalScene }) => {
      const results = await Promise.all(candidates.map(async scene => {
        try {
          const packageId = scene.segmented!.packageId;
          const {parent_media, frames} = await openFormalScene(packageId, scene.scene_id);
          const translations = storyCueTranslations(frames.flatMap(frame => frame.lines));
          const mediaPath = (path: string) => `__licensed/${encodeURIComponent(packageId)}/${path}`;
          const sceneCover = index.event_frames.find(frame => frame.scene_id === scene.scene_id)?.image;
          return parent_media.filter(item => eligibleListeningMediaItem(scene, item)).map(item => {
            const pages = item.pages.map(page => ({...page, audio: mediaPath(page.audio),
              ...(page.image ? { image: `formal-v1.1/${mediaPath(page.image)}` } : {})}));
            return {scene, media: {...item, pages}, cover: pages.find(page => page.image)?.image ?? sceneCover, translations};
          });
        } catch { return []; }
      }));
      if (current) setResult({index, entries: results.flat()});
    }).catch(() => { if (current) setResult({index, entries: []}); });
    return () => { current = false; };
  }, [index, load]);
  return result?.index === index ? result.entries : null;
}

export function nativeQueueMatches(actual: string | undefined, expected: string) {
  if (!actual) return false;
  try {
    const left: unknown = JSON.parse(actual);
    const right: unknown = JSON.parse(expected);
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((id, index) => typeof id === 'string' && id === right[index]);
  } catch { return false; }
}

export function CourseStoryPlayback({entry, onStarted}: {entry: CourseStoryEntry; onStarted: (title: string, segments: number) => void}) {
  const {media,cover,translations} = entry;
  const [player] = useState(() => new CoursePlayback());
  const [page,setPage] = useState(0);
  const [cueIndex,setCueIndex] = useState(0);
  const startAt = useRef(0);
  const [playing,setPlaying] = useState(false);
  const [paused,setPaused] = useState(false);
  const [error,setError] = useState('');
  const title = courseMediaDisplayTitle(entry);
  const segment = media.pages[page] ?? media.pages[0]!;
  const picture = segment.image || cover;
  const cue = segment.cues[cueIndex] ?? segment.cues[0];
  const pictureCount = new Set(media.pages.map(item => item.image ?? cover).filter(Boolean)).size;
  const lineCount = media.pages.reduce((sum, item) => sum + item.cues.length, 0);
  const nativeId = entry.scene.scene_id + '/' + media.id;
  const nativeKind = media.kind === 'story' ? 'story' : 'rhyme';
  const nativeIdentity = JSON.stringify([nativeId]);
  const staged = useRef(0);
  const [preparing,setPreparing] = useState(false);
  useEffect(() => () => {staged.current++;player.cancel();}, [player]);
  useEffect(() => {
    if (!androidListening) return;
    let active=true;
    let checking=false;
    const sync=()=>{if(!document.hidden && !checking) {
      checking=true;
      const generation=staged.current;
      void listeningNative.status().then(value=>{
      if (!active || generation!==staged.current) return;
      const matches=value.manual && value.kind===nativeKind && nativeQueueMatches(value.identity,nativeIdentity);
      const playingNow=matches && (value.status==='playing' || value.status==='paused');
      setPlaying(Boolean(playingNow));
      setPaused(Boolean(playingNow && value.status==='paused'));
      if (matches && value.status==='error') setError('无法播放后台音频，请检查课程资源。');
      if (playingNow) {
        const segmentIndex=Math.max(0,Math.min(media.pages.length-1,value.line ?? 0));
        const seconds=(value.positionMs ?? 0)/1000;
        setPage(segmentIndex);
        const cues=media.pages[segmentIndex]?.cues ?? [];
        setCueIndex(storyCueAt(cues,seconds));
        if (value.positionMs!==undefined) onStarted(title,media.pages.length);
      }
    }).catch(()=>undefined).finally(()=>{checking=false;});}};
    sync();const interval=window.setInterval(sync,200);
    document.addEventListener('visibilitychange',sync);
    return ()=>{active=false;window.clearInterval(interval);document.removeEventListener('visibilitychange',sync);};
  },[nativeIdentity,nativeKind,media.pages,title]);
  const stop = () => {
    staged.current++;
    setPreparing(false);
    player.cancel(); setPlaying(false); setPaused(false);
  };
  const play = async (firstPage = page, firstStart = startAt.current) => {
    if (androidListening) {
      const generation=++staged.current;
      setPreparing(true);setError('');
      const current=()=>generation===staged.current;
      try {
        await startManualListening({scenes:[nativeId],kind:nativeKind,scene:0,line:firstPage,positionMs:Math.round(firstStart*1000)},
          [{id:nativeId,speed:1,title,assets:async()=>media.pages.map(item=>item.audio)}],current);
      } catch {if(current())setError('无法准备后台音频，请检查课程授权与资源。');}
      finally {if(current())setPreparing(false);}
      return;
    }
    stop();
    const token = player.token;
    setPlaying(true);
    setError('');
    try {
      for (let next = firstPage, offset = firstStart; token === player.token; next = (next + 1) % media.pages.length, offset = 0) {
        const current = media.pages[next]!;
        const updateCue = (seconds: number) => {
          if (token !== player.token) return;
          setCueIndex(storyCueAt(current.cues,seconds));
        };
        setPage(next);
        startAt.current = offset;
        updateCue(offset);
        const url = await courseResourceUrl(`${formalBase}${current.audio}`);
        if (token !== player.token) { releaseCourseUrl(url); return; }
        if (!await player.play(url, token, 1, {startAt: offset, onTime: updateCue})) {
          if (token === player.token) throw Error('音频暂时无法播放。');
          return;
        }
        onStarted(title, media.pages.length);
        if (!await player.wait(150,token)) return;
      }
    } catch {
      if (token === player.token) { setError('音频暂时无法播放。请检查课程授权与资源。'); stop(); }
    }
  };
  const selectPoint = (nextPage: number, nextCue = -1) => {
    const point = media.pages[nextPage]?.cues[nextCue]?.start ?? 0;
    if (androidListening && playing) {
      void listeningNative.seek({scene:0,line:nextPage,positionMs:Math.round(point*1000)}).catch(()=>setError('无法切换后台音频。'));
      return;
    }
    if (preparing) return;
    const continuePlaying = playing && !paused;
    stop();
    setPage(nextPage);
    setCueIndex(Math.max(nextCue,0));
    startAt.current = point;
    if (continuePlaying) void play(nextPage, point);
  };
  return <article className="card listen-player listen-course-story ux-story-detail" aria-label={title}>
    <h2>{title}</h2>
    {<StoryPictures sources={picture ? [picture] : []}/>}
    <div className="ux-listen-player-status">
      <span>{media.kind === 'story' ? '故事' : '音乐'} · 第 {page + 1} / {media.pages.length} 段</span>
      <span role="status">{playing ? paused ? '已暂停' : '播放中' : '未开始'}</span>
    </div>
    <StoryText en={cue?.text} zh={cue && translations.get(cue.text.trim())}/>
    <p className="product-muted">{pictureCount} 张配图 · {lineCount} 句{pictureCount === 1 && lineCount > 1 ? ' · 本课程共用一张图，语句随播放切换' : ''}</p>
    <div className="row ux-listen-transport" role="group" aria-label="播放控制">
      <button disabled={page===0} onClick={() => selectPoint(page-1)}>上一段</button>
      <button className="primary" disabled={preparing} onClick={() => {
        if (!playing) void play();
        else if (androidListening) void listeningNative.control({action:paused ? 'resume' : 'pause'}).catch(()=>setError('无法控制后台播放。'));
        else if (paused) { player.resume(); setPaused(false); }
        else { player.pause(); setPaused(true); }
      }}>{preparing ? '正在准备…' : playing ? paused ? '继续' : '暂停' : '开始播放'}</button>
      <button disabled={page===media.pages.length-1} onClick={() => selectPoint(page+1)}>下一段</button>
      {preparing && <button className="ux-listen-stop" onClick={stop}>取消准备</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {lineCount > 0 && <details className="listen-queue ux-story-queue" open>
      <summary><strong>查看全部语句</strong><DisclosureCue/></summary>
      <ol>{media.pages.map((item,p) => <li key={p}>
        <p className="ux-story-segment">第 {p+1} 段</p>
        {item.image && <StoryPictures sources={[item.image]} lazy/>}
        {item.cues.map((line,c) => <button key={c} type="button" className={p===page && c===cueIndex ? 'is-active' : undefined}
          aria-current={p===page && c===cueIndex ? 'true' : undefined} onClick={() => selectPoint(p,c)}>
          <StoryText asSpan en={line.text} zh={translations.get(line.text.trim())}/>
        </button>)}
      </li>)}</ol>
    </details>}
  </article>;
}

function ListeningCover({cover,title,thumbnail=false,familyCover}: {cover?: string | undefined; title?: string | undefined; thumbnail?: boolean; familyCover?:string|undefined}) {
  return <div className="ux-listen-cover">
    {familyCover ? <img src={familyAssetUrl(familyCover)} alt="" loading={thumbnail?'lazy':undefined}/> : cover ? <CourseImage src={`${assetBase}${cover}`} alt={title ?? ''} variant={thumbnail ? 'thumbnail' : 'detail'} loading={thumbnail ? 'lazy' : undefined}/> : <span aria-hidden="true">♪</span>}
  </div>;
}

function StoryCard({cover,title,subtitle,onSelect,familyCover}: {cover: string | undefined; title: string; subtitle?: string | undefined; onSelect: () => void; familyCover?:string|undefined}) {
  return <button type="button" className="listen-scene-card" aria-label={title} onClick={onSelect}>
    <ListeningCover cover={cover} familyCover={familyCover} thumbnail/>
    <strong>{title}</strong>{subtitle && <small>{subtitle}</small>}
  </button>;
}

function CourseStories({index,sceneId,mediaId,onSelect,onlyKind,hasBuiltIn,onStarted}: {
  index: CourseIndex; sceneId?: string | undefined; mediaId?: string; onSelect: (entry: CourseStoryEntry) => void; hasBuiltIn?: boolean;
  onlyKind: 'rhythm' | 'story'; onStarted: (title: string, segments: number) => void;
}) {
  const entries = useCourseStoryEntries(index, true)?.filter(entry => entry.media.kind === onlyKind);
  if (mediaId !== undefined) {
    if (!entries) return <p role="status">正在读取{onlyKind === 'rhythm' ? '音乐' : '故事'}…</p>;
    const entry = entries.find(({scene,media}) => scene.scene_id === sceneId && media.id === mediaId);
    return entry
      ? <CourseStoryPlayback key={JSON.stringify([sceneId,mediaId,entry.scene.segmented?.packageId])} entry={entry} onStarted={onStarted}/>
      : <div className="card"><p role="alert">这段故事或音乐暂不可用，请检查课程授权和资源。</p><Link to="/settings/resources">查看课程资源</Link></div>;
  }
  if (!entries) return hasBuiltIn ? null : <p role="status" className="ux-listen-catalog-status">正在读取{onlyKind === 'rhythm' ? '音乐' : '故事'}…</p>;
  if (!entries.length && !hasBuiltIn) return <div className="card ux-listen-catalog-status"><p role="status">暂时没有可播放的{onlyKind === 'rhythm' ? '音乐' : '故事'}。</p><Link to="/settings/resources">查看课程资源</Link></div>;
  if (!entries.length) return null;
  return <section className="ux-listen-catalog-group"><h2>{onlyKind === 'rhythm' ? '课程音乐' : '课程故事'}</h2><div className="ux-listen-grid">{entries.map(entry =>
    <StoryCard key={JSON.stringify([entry.scene.scene_id,entry.media.id])} title={courseMediaDisplayTitle(entry)}
      cover={entry.cover} subtitle={entry.media.pages.length + ' 段'} onSelect={() => onSelect(entry)}/>)}</div></section>;
}

export default function ListenCenter() {
  const { index:baseIndex, error } = useCourseIndex();
  const index=useFamilyListening(baseIndex);
  const [query, setQuery] = useSearchParams();
  const [pickerOpen, setPickerOpen] = useState(false);
  if (error) return <section><h1 className="sr-only" tabIndex={-1}>听一听</h1><p role="alert">{error}</p>{encryptedCourses && <Link to="/settings/course-access">课程授权与下载</Link>}</section>;
  if (!index) return <section><h1 className="sr-only" tabIndex={-1}>听一听</h1><p>正在读取场景内容…</p></section>;
  if (!index.runtime_gate.runtime_enabled) return <section><h1 className="sr-only" tabIndex={-1}>听一听</h1><p>课程暂未开放。</p></section>;
  const kind = kinds.find(item => item.id === query.get('kind'))?.id ?? 'immersion';
  const requested = query.getAll('scene');
  const programs = index.listening_programs ?? [];
  const availablePrograms = programs.filter(program => program.kind === kind);
  const groups = listeningSceneGroups(index, kind);
  const availableScenes = [...groups.values()].flat();
  const availableGroups = [...groups.keys()];
  const requestedSet = new Set(requested);
  const requestedScenes = availableScenes.filter(scene => requestedSet.has(scene.scene_id) || requestedSet.has(scene.category) || (scene.licensed_level_id && requestedSet.has(scene.licensed_level_id)));
  const selected = new Set((requested.length ? requestedScenes : groups.get(availableGroups[0] ?? '') ?? []).map(scene => scene.scene_id));
  const queue = availablePrograms.filter(program => selected.has(program.scene_id));
  const invalidSelection=(ids:string[])=>{
    const entries=availablePrograms.filter(program=>ids.includes(program.scene_id));
    return entries.some(program=>program.family?.adultOnly)&&entries.some(program=>!program.family?.adultOnly)
      ? '仅成人备课的音频须单独选择，不与其他内容混播。' : undefined;
  };
  const hasMixedAdultQueue=!!invalidSelection([...selected]);
  const sceneLabel=(scene:FormalScene)=>{
    const title=kind==='story' ? storyDisplayTitle(scene.title) : kind==='rhyme' ? musicDisplayTitle(scene.title) : scene.title;
    return availablePrograms.find(program=>program.scene_id===scene.scene_id)?.family?.adultOnly ? title+'（仅成人备课）' : title;
  };
  const choose = (scene: string[], nextKind = kind) => {
    setPickerOpen(false);
    setQuery({ scene, kind: nextKind, view: 'play' });
  };
  const courseMedia = kind === 'story' || kind === 'rhyme' ? query.get('courseMedia') : null;
  const openCourseMedia = (entry: CourseStoryEntry) => {
    setPickerOpen(false);
    setQuery({ kind: kind === 'rhyme' ? 'rhyme' : 'story', scene: entry.scene.scene_id, courseMedia: entry.media.id, view: 'play' });
  };
  const catalogHome = query.get('view') !== 'play' && !requested.length && courseMedia === null;
  const recent = recentListening.get(kind);
  const onStarted = (title: string, segments: number) => recentListening.set(kind, {query: query.toString(), title, segments});
  const returnToCatalog = () => {setPickerOpen(false); setQuery({kind});};
  const kindLabel = kinds.find(item => item.id === kind)!.label;
  const backLabel = kind === 'story' ? '返回故事首页' : '返回' + kindLabel;
  const picker = <>
    <button aria-haspopup="dialog" aria-expanded={pickerOpen} onClick={() => setPickerOpen(true)}>选择场景</button>
    {pickerOpen && <ListeningScenePicker groups={groups} labels={index.groups} selected={catalogHome ? [] : [...selected]} onConfirm={choose}
      onCancel={() => setPickerOpen(false)} sceneLabel={sceneLabel} validateSelection={invalidSelection}/>}
  </>;
  const actions = <div className="row ux-listen-actions" aria-label="聆听设置">
    <Link className="button-link listen-schedule-link" to="/listen/schedules">定时熏听</Link>
    {groups.size > 0 && picker}
  </div>;
  const programCards = (list: ListeningProgram[]) => list.map(program => <StoryCard key={program.id}
    cover={index.event_frames.find(frame => frame.scene_id === program.scene_id)?.image}
    title={listeningTitle(program,index.scenes.find(scene => scene.scene_id === program.scene_id))}
    familyCover={program.family?.cover}
    subtitle={program.family ? program.family.stage+' · '+(program.family.adultOnly?'仅成人备课':'家长陪听') : program.lines.length ? program.lines.length + ' 段' : undefined}
    onSelect={() => choose([program.scene_id], kind)}/>);
  return <section className={'listen-center' + (catalogHome ? ' ux-listen-home' : ' ux-listen-detail')}>
    {catalogHome ? <>
      <h1 className="sr-only" tabIndex={-1}>听一听</h1>
      <div className="listen-kind-tabs" role="group" aria-label="聆听类型">{kinds.map(item => <button key={item.id} aria-pressed={kind === item.id} onClick={() => {
        setPickerOpen(false); setQuery({ kind: item.id }, {replace: true});
      }}>{item.label}</button>)}</div>
      {actions}
      {recent && <section className="ux-listen-recent"><h2>最近播放</h2><button type="button" onClick={() => setQuery(new URLSearchParams(recent.query))}>
        <span className="ux-listen-icon" aria-hidden="true">♪</span><span><strong>{recent.title}</strong><small>{kindLabel}{recent.segments > 0 ? ' · ' + recent.segments + ' 段' : ''}</small></span><span aria-hidden="true">›</span>
      </button></section>}
      {kind === 'immersion' ? <section className="ux-listen-catalog"><h2>按主题找场景</h2>
        {!availablePrograms.length && <p className="card" role="status">暂时没有可播放的熏听场景。</p>}
        {[...groups].map(([key, scenes]) => <section className="ux-listen-catalog-group" key={key}>
          <h3>{scenes[0]?.category_title || index.groups[scenes[0]?.category ?? ''] || '其他场景'}</h3>
          <div className="ux-listen-grid">{programCards(availablePrograms.filter(program => scenes.some(scene => scene.scene_id === program.scene_id)))}</div>
        </section>)}
      </section> : <>
        {availablePrograms.length > 0 && <section className="ux-listen-catalog-group"><h2>{kind === 'rhyme' ? '按场景听音乐' : '短故事'}</h2>
          <div className="ux-listen-grid">{programCards(availablePrograms)}</div></section>}
        <CourseStories index={index} onSelect={openCourseMedia} onStarted={onStarted} onlyKind={kind === 'rhyme' ? 'rhythm' : 'story'} hasBuiltIn={availablePrograms.length > 0}/>
      </>}
    </> : <>
      <h1 tabIndex={-1} className="sr-only">播放详情</h1>
      <button className="story-back" onClick={returnToCatalog}><span aria-hidden="true">‹ </span>{backLabel}</button>
      {courseMedia !== null ? <CourseStories index={index} sceneId={requested[0]} mediaId={courseMedia} onSelect={openCourseMedia} onStarted={onStarted} onlyKind={kind === 'rhyme' ? 'rhythm' : 'story'}/>
      : hasMixedAdultQueue ? <p className="card" role="status">仅成人备课的音频不可与其他内容混播。请返回选择场景，单独选择成人备课内容。</p>
      : queue.length ? <ListeningSession key={JSON.stringify([kind, ...queue.map(program => program.id)])} queue={queue} index={index} onStarted={onStarted}/>
      : <div className="card listen-empty" role="status"><p>当前没有可播放的场景，请返回选择其他内容。</p></div>}
    </>}
  </section>;
}

function ListeningSession({ queue, index, onStarted }: { queue: ListeningProgram[]; index: CourseIndex; onStarted: (title: string, segments: number) => void }) {
  const pagePlayback=useFamilyPlayback();
  const stopPagePreview=pagePlayback.stop;
  const [programIndex, setProgramIndex] = useState(0);
  const [trackIndex, setTrackIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [waiting, setWaiting] = useState(false);

  const [completed, setCompleted] = useState(false);
  const [otherPlayback, setOtherPlayback] = useState<'playing' | 'paused'>();
  const [error, setError] = useState('');
  const generation = useRef(0);
  const pauseRef = useRef(false);
  const lastInteraction = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pending = useRef<((ok: boolean) => void) | null>(null);
  const program = queue[programIndex]!;
  const [loaded, setLoaded] = useState<{id: string; lines: ListeningProgram['lines']} | null>(null);
  const tracks = loaded?.id === program.id ? loaded.lines : program.lines;
  const track = tracks[trackIndex];
  const scene = index.scenes.find(scene => scene.scene_id === program.scene_id);
  const groupTitle = scene && index.groups[scene.category];
  const sceneOrder = [...new Set(queue.map(item => item.scene_id))];
  const cover = index.event_frames.find(frame => frame.scene_id === program.scene_id)?.image;
  const [familyPosition,setFamilyPosition]=useState({id:'',ms:0});
  const familyStory=program.kind==='story' ? program.family : undefined;
  const familyPage=familyStory ? familyStoryPageAt(familyStory.transcript,familyPosition.id===program.id ? familyPosition.ms : 0) : 0;
  const familyStoryLine=familyStory && !familyStory.adultOnly ? familyStory.transcript[familyPage] : undefined;
  const activeFamilyImage=familyStoryLine?.image;
  const isStory=program.kind==='story';
  const activeStoryLine=isStory && !familyStory && track ? storyLineView(index,scene,track) : undefined;
  const adultQueue=queue.some(item=>item.family?.adultOnly);
  const familyQueue=queue.some(item=>item.family);
  const nativeQueue = androidListening && !adultQueue && queue.every(item =>
    index.scenes.find(value => value.scene_id === item.scene_id)?.segmented ||
    (item.lines.length > 0 && item.lines.every(line => !!line.audio_asset || !!(item.family && line.familyAudio))));
  const [preparing,setPreparing]=useState(false);
  const identity = JSON.stringify(sceneOrder);
  const kind = queue[0]!.kind;
  const repeatQueue = !familyQueue && kinds.some(item => item.id === kind);
  useEffect(() => {
    if (!androidListening) return;
    let current = true;
    const sync = () => {
      if (document.hidden) return;
      void listeningNative.status().then(value => {
        if (!current) return;
        const active = value.status === 'playing' || value.status === 'paused';
        const matches = nativeQueue && value.manual && nativeQueueMatches(value.identity,identity) && value.kind === kind;
        setOtherPlayback(active && !matches ? value.status as 'playing' | 'paused' : undefined);
        if (!matches) {
          if (nativeQueue) { setPlaying(false); setPaused(false); setCompleted(false); }
          return;
        }
        setPlaying(active); setPaused(value.status === 'paused'); setCompleted(value.status === 'complete');
        if (active) {
          setProgramIndex(value.scene ?? 0); setTrackIndex(value.line ?? 0);
          const currentProgram = queue[value.scene ?? 0];
          if (currentProgram?.kind==='story' && currentProgram.family && !currentProgram.family.adultOnly && value.positionMs!==undefined)
            setFamilyPosition({id:currentProgram.id,ms:value.positionMs});
          if (value.status === 'playing' && currentProgram) {
            onStarted(listeningTitle(currentProgram, index.scenes.find(item => item.scene_id === currentProgram.scene_id)), currentProgram.lines.length);
          }
        }
        if (value.status === 'error') setError('音频播放失败，请检查手机声音设置。');
      }).catch(() => {});
    };
    sync();
    const timer = window.setInterval(sync,500);
    document.addEventListener('visibilitychange',sync);
    return () => { current = false; window.clearInterval(timer); document.removeEventListener('visibilitychange',sync); };
  },[identity,kind,nativeQueue]);
  useEffect(() => {
    if (!scene?.segmented || (playing && !nativeQueue) || loaded?.id === program.id) return;
    let current = true;
    void import('../security/licensedSceneIndex').then(module => module.loadSegmentedListening(scene)).then(lines => {
      if (current) {setLoaded({id: program.id, lines});if(!lines.length)setError('此场景的练习需要互动，请在学习中打开。');}
    }).catch(() => { if (current) setError('当前场景暂未载入，请检查对应资源包。'); });
    return () => { current = false; };
  }, [scene, playing, nativeQueue, loaded?.id, program.id]);
  const halt = useCallback(() => {
    generation.current++;
    pending.current?.(false);
    cancelSpeech();
    pauseRef.current = false;
  }, []);
  const stop = () => { halt(); setPaused(false); setPlaying(false); setWaiting(false); };
  useEffect(() => halt, [halt]);
  useEffect(()=>{
    if(!adultQueue)return;
    const hidden=()=>{
      if(!document.hidden)return;
      halt(); setPaused(false); setPlaying(false); setWaiting(false);
    };
    document.addEventListener('visibilitychange',hidden);
    const background=androidListening?NativeApp.addListener('appStateChange',({isActive})=>{
      if(!isActive){halt();setPaused(false);setPlaying(false);setWaiting(false);}
    }):undefined;
    return ()=>{
      document.removeEventListener('visibilitychange',hidden);
      if(background)void background.then(listener=>listener.remove()).catch(()=>{});
    };
  },[adultQueue,halt]);
  const wait = async (milliseconds: number, token: number, idle = false) => {
    if (idle) lastInteraction.current = Date.now();
    let remaining = milliseconds;
    while (token === generation.current && (pauseRef.current || (idle ? Date.now() - lastInteraction.current < milliseconds : remaining > 0))) {
      await new Promise(resolve => window.setTimeout(resolve, 100));
      if (pauseRef.current) { if (idle) lastInteraction.current = Date.now(); }
      else if (!idle) remaining -= 100;
    }
  };
  const playLoop = async (startProgram = completed ? 0 : programIndex, startTrack = completed ? 0 : trackIndex) => {
    stopPagePreview(); stop(); setError(''); setCompleted(false); setFamilyPosition({id:'',ms:0});
    const token = generation.current;
    if (nativeQueue) {
      setPreparing(true);
      const current=()=>token===generation.current;
      try {
        await startManualListening({scenes:sceneOrder,kind,scene:startProgram,line:startTrack,repeatQueue},queue.flatMap(item=>{
          if(item.family) return [{id:item.scene_id,speed:1,title:listeningTitle(item),family:true,assets:async()=>item.lines.map(line=>line.familyAudio??'')}];
          const source=index.scenes.find(scene=>scene.scene_id===item.scene_id);
          if (!encryptedCourses && !source?.segmented && item.lines.every(line=>line.audio_asset?.startsWith('audio/'))) return [];
          const speed=item.audio_mode==='melodic_rhyme' ? 1 : item.scene_id==='SC-C01-009' ? .8 : .9;
          return [{id:item.scene_id,speed,title:listeningTitle(item,source),assets:async()=>{
            const lines=source?.segmented ? await (await import('../security/licensedSceneIndex')).loadSegmentedListening(source) : item.lines;
            return lines.map(line=>line.audio_asset ?? '');
          }}];
        }),current);
      } catch { if (current()) setError('无法启动后台播放，请检查课程资源。'); }
      finally {if(current())setPreparing(false);}
      return;
    }
    setPlaying(true);
    if (androidListening) {
      try {
        if(adultQueue) {
          const state=await listeningNative.status();
          if(token!==generation.current)return;
          if(!state.manual&&(state.status==='playing'||state.status==='paused')){
            setError('定时熏听正在运行，结束后再试听。');setPlaying(false);return;
          }
        }
        await listeningNative.control({action:'stop'});
      }
      catch {
        if (token === generation.current) { setError('无法停止后台播放。'); setPlaying(false); }
        return;
      }
    }
    let pi = startProgram; let firstTrack = startTrack;
    while (token === generation.current) {
      const current = queue[pi]!;
      let lines = current.id === loaded?.id ? loaded.lines : current.lines;
      const nextScene = index.scenes.find(item => item.scene_id === current.scene_id);
      if (!lines.length && nextScene?.segmented) {
        try {
          const module = await import('../security/licensedSceneIndex');
          lines = await module.loadSegmentedListening(nextScene);
        } catch {
          if (token === generation.current) { setError('当前场景暂未载入，请检查对应资源包。'); setPlaying(false); }
          return;
        }
      }
      if (token !== generation.current) return;
      if (!lines.length) {
        if(pi+1<queue.length){pi++;firstTrack=0;continue;}
        setError('剩余场景没有可独立播放的语句，互动练习请在学习中打开。');setPlaying(false);return;
      }
      if (nextScene?.segmented) setLoaded({id:current.id, lines});
      const bedtime = current.scene_id === 'SC-C01-009';
      setProgramIndex(pi); setWaiting(false);
      for (let ti = firstTrack; ti < lines.length; ti++) {
        if (token !== generation.current) return;
        await wait(0, token); if (token !== generation.current) return;
        const line = lines[ti]!; setTrackIndex(ti);
        let ok: boolean;
        if (line.audio_asset || (current.family && line.familyAudio)) {
          let url: string;
          const familyAudio = current.family && line.familyAudio;
          try { url = familyAudio ? familyAssetUrl(familyAudio) : await courseResourceUrl(`${formalBase}${line.audio_asset}`); }
          catch {
            if (token === generation.current) { setError('课程音频尚未下载或读取失败，请到课程授权页检查。'); setPlaying(false); }
            return;
          }
          await wait(0, token);
          if (token !== generation.current) { if(!familyAudio)releaseCourseUrl(url); return; }
          ok = await new Promise<boolean>(resolve => {
            const audio = new Audio(url); audioRef.current = audio;
            if (familyAudio && current.kind==='story' && !current.family?.adultOnly) {
              audio.ontimeupdate=()=>{if(token===generation.current)setFamilyPosition({id:current.id,ms:audio.currentTime*1000});};
              setFamilyPosition({id:current.id,ms:0});
            }
            audio.playbackRate = familyAudio ? 1 : current.audio_mode === 'melodic_rhyme' ? 1 : bedtime ? 0.8 : 0.9;
            const finish = (result: boolean) => {
              if (audioRef.current !== audio) return;
              audioRef.current = null;
              pending.current = null;
              audio.onended = audio.onerror = audio.onabort = audio.ontimeupdate = null;
              audio.pause();
              audio.removeAttribute('src');
              audio.load();
              if(!familyAudio)releaseCourseUrl(url);
              resolve(result);
            };
            pending.current = finish;
            audio.onended = () => finish(true); audio.onerror = () => finish(false); audio.onabort = () => finish(false);
            audio.play().then(() => onStarted(listeningTitle(current,nextScene),lines.length)).catch(() => finish(false));
          });
        } else {
          const quiet = bedtime || /night|sleep|moon|rest/i.test(line.text);
          ok = (await speak(line.text, { rate: quiet ? 0.76 : 0.84, pitch: quiet ? 0.92 : 1 })).ok;
        }
        if (token !== generation.current) return;
        if (ok) onStarted(listeningTitle(current,nextScene),lines.length);
        if (!ok) { setError('暂时无法播放，请检查设备声音和本机英语语音设置。'); setPlaying(false); return; }
        if (ti < lines.length - 1) await wait(300, token);
      }
      if (!repeatQueue && pi === queue.length - 1) { stop(); setCompleted(true); return; }
      setWaiting(true);
      await wait(1200, token);
      if (token !== generation.current) return;
      pi = (pi + 1) % queue.length; firstTrack = 0; setTrackIndex(0);
    }
  };
  const selectTrack = (value: number) => {
    if (preparing) return;
    if (nativeQueue && playing) {
      void listeningNative.seek({scene:programIndex,line:value}).catch(() => setError('无法切换音频。'));
      return;
    }
    if (playing && !paused) {
      setTrackIndex(value);
      void playLoop(programIndex,value);
      return;
    }
    stop(); setCompleted(false); setError(''); setTrackIndex(value);
  };
  const togglePause = () => {
    if (nativeQueue) {
      void listeningNative.control({action:paused ? 'resume' : 'pause'}).catch(() => setError('无法控制后台播放。'));
    } else if (paused) { pauseRef.current = false; if (audioRef.current) void audioRef.current.play(); window.speechSynthesis?.resume(); setPaused(false); }
    else { pauseRef.current = true; audioRef.current?.pause(); window.speechSynthesis?.pause(); setPaused(true); }
  };
  return <section onPointerDownCapture={() => { lastInteraction.current = Date.now(); }}>
    {otherPlayback && <div className="notice"><p>手机正在播放另一组场景。</p><button onClick={() => void listeningNative.control({action:otherPlayback === 'paused' ? 'resume' : 'pause'}).catch(() => setError('无法控制后台播放。'))}>{otherPlayback === 'paused' ? '继续后台播放' : '暂停后台播放'}</button></div>}
    <article className={"listen-player card"+(isStory ? " ux-story-detail" : "")}>
      <h2>{listeningTitle(program,scene)}</h2>
      {isStory ? <StoryPictures sources={activeStoryLine?.images.length ? activeStoryLine.images : cover ? [cover] : []}
        family={activeFamilyImage ?? familyStory?.cover}/> : <ListeningCover cover={cover} familyCover={program.family?.cover} title={listeningTitle(program,scene)}/>}
      {program.family?<p className="product-muted">{program.family.stage} · {program.family.adultOnly?'仅成人备课，请不要播放给孩子听':'家长陪听，孩子不想继续时请停止'}</p>:<p className="product-muted">{program.audio_mode === 'melodic_rhyme' ? '原创旋律伴奏 · 慢速念读' : program.audio_mode === 'device_tts' ? '本机朗读 · 非演唱' : '课程音频'} · 慢速 · 句间留白</p>}
      <div className="ux-listen-player-status"><span>{tracks.length ? `第 ${trackIndex + 1} / ${tracks.length} 段` : '正在读取语句'}</span><span role="status">{completed ? '本次已播完' : paused ? '已暂停' : waiting ? queue.length > 1 ? '稍候接续下一个场景' : '稍候再次播放本场景' : playing ? '播放中' : '未开始'}</span></div>
      {familyStory&&!familyStory.adultOnly&&<p className="product-muted">故事图卡 {familyPage+1} / {familyStory.transcript.length}</p>}
      {program.family?.guide&&<p className="product-muted">{program.family.guide}</p>}
      {program.family?.activityId&&<Link className="button-link" to={'/learn/offscreen/'+program.family.activityId+'?from=listen&listenScene='+program.scene_id}>查看活动做法</Link>}
      {familyStoryLine && <StoryText en={familyStoryLine.en} zh={familyStoryLine.zh}/>}
      {activeStoryLine && <StoryText en={activeStoryLine.en} zh={activeStoryLine.zh}/>}
      {!program.family && !isStory && <p lang="en-US" className="listen-line">{track?.text}</p>}
      <div className="row ux-listen-transport" role="group" aria-label="播放控制"><button disabled={trackIndex === 0} onClick={() => selectTrack(trackIndex - 1)}>上一段</button>{playing ? <button className="primary" onClick={togglePause}>{paused ? '继续' : '暂停'}</button> : <button className="primary" disabled={preparing} onClick={() => void playLoop()}>{preparing ? '正在准备…' : '开始播放'}</button>}<button disabled={trackIndex >= tracks.length - 1} onClick={() => selectTrack(trackIndex + 1)}>下一段</button></div>
      {preparing && <button className="ux-listen-stop" onClick={() => {halt();setPreparing(false);}}>取消准备</button>}
      {error && <p role="alert">{error}</p>}
    </article>
    <p className="product-muted">
      <span className="listen-scene-progress">{groupTitle && `${groupTitle} · `}第{sceneOrder.indexOf(program.scene_id) + 1}/{sceneOrder.length}个小场景</span>；
      {program.kind === 'immersion' && sceneOrder.length > 1 && <br/>}
      {nativeQueue ? '锁屏后继续播放。' : '当前内容支持在本页播放。'}{repeatQueue ? '按所选顺序循环播放。' : '播完一轮后结束。'}
    </p>


    {program.family?<details className={"listen-queue"+(isStory ? " ux-story-queue" : "")} open={Boolean(familyStory&&!familyStory.adultOnly)||undefined}><summary><span><strong>查看全部语句</strong></span><DisclosureCue/></summary><ol>{program.family.transcript.map((line,i)=><li key={i}>{isStory ? <>{line.image && <StoryPictures family={line.image} sources={[]} lazy/>}<StoryText en={line.en} zh={line.zh}/></> : <><p lang="en-US">{line.en}</p><p>{line.zh}</p></>}{line.prop&&<p>{line.prop}</p>}{line.audio&&<PlayOnce audio={line.audio} label={"第 "+(i+1)+" 页试听"} playback={{...pagePlayback,play:async path=>{stop();await pagePlayback.play(path);}}}/>}</li>)}</ol>{pagePlayback.notice.text&&<p role={pagePlayback.notice.error?"alert":"status"}>{pagePlayback.notice.text}</p>}</details>:isStory?<details className="listen-queue ux-story-queue"><summary><strong>查看全部语句</strong><DisclosureCue/></summary><ol>{tracks.map((line,i)=>{
      const view=storyLineView(index,scene,line);
      return <li key={line.id}><p className="ux-story-segment">第 {i+1} 段</p>{view.images.length>0 && <StoryPictures sources={view.images} lazy/>}
        <button type="button" className={i===trackIndex?'is-active':undefined} aria-current={i===trackIndex?'true':undefined} onClick={()=>selectTrack(i)}><StoryText asSpan en={view.en} zh={view.zh}/></button></li>;
    })}</ol></details>:<details className="listen-queue"><summary><span><strong>播放队列</strong><small>查看全部语句</small></span><DisclosureCue/></summary><ol>{tracks.map((line, i) => <li key={line.id}><button className={i === trackIndex ? 'is-active' : ''} onClick={() => selectTrack(i)} lang="en-US">{line.text}</button></li>)}</ol><button className="parent-disclosure-close" onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}><ChevronIcon up/>收起</button></details>}
  </section>;
}

