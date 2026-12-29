import { lazy, Suspense, useEffect, useId, useState, type ReactNode } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { HashRouter, Link, Navigate, Route, Routes, useLocation, useNavigationType, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { activities, contentVersion, findActivity, isMarket, makeGroup, modeNames, type Activity } from './catalog';
import { localDate, localWeek, retained, useProductStore, type Experience } from './store';
import {experienceTime,historyWindow,inHistoryWindow,recentExperiences,resumableExperience,resumeExperienceUrl,type LearningRecord} from './learningHistory';
import './learning-v34.css';
import {useCourseIndex} from './formalCourseData';
import { FormalCourseList, FormalCourseScene } from './formalRouteEntry';
import {formalResumeUrl,useVerifiedFormalResume} from './formalResume';
import {kidFrames,kidGroups,kidQueue} from './kidReading';
import LearningPage from './LearningPage';
import { ParentDisclosure } from '../components/ParentDisclosure';
import { ErrorBoundary } from '../components/ErrorBoundary';
import Playway, { HomePlayways } from './HomePlayways';
import { HomeGuide } from './HomePreferences';
import { dismissTopModal } from './AppModal';
import { OffscreenEntry } from './OffscreenEntry';
import { CourseSearch } from './CourseSearch';
import './product.css';
import './ux-v21.css';
import './kid-reading.css';
import './offscreen-family.css';

const Legacy = import.meta.env.MODE !== 'market-free' && import.meta.env.MODE !== 'encrypted' && import.meta.env.MODE !== 'free' && import.meta.env.MODE !== 'release-prep' ? lazy(() => import('./LegacyBridge')) : null;
const Evening = import.meta.env.MODE !== 'market-free' && import.meta.env.MODE !== 'encrypted' && import.meta.env.MODE !== 'free' && import.meta.env.MODE !== 'release-prep' ? lazy(() => import('./LegacyEvening')) : null;
const KidsReading = lazy(() => import('./KidsReading'));
const Listening = lazy(() => import('./ListenCenter'));
const OffscreenFamily = lazy(() => import('./OffscreenFamily'));
function ListenOffscreenRedirect(){
  const [query]=useSearchParams();
  const tab=query.get("tab");
  return <Navigate replace to={"/listen?kind="+(tab==="music"?"rhyme":tab==="stories"?"story":"immersion")}/>;
}
const ListeningSchedules = lazy(() => import('./ListeningSchedules'));
const LicensedLearning = import.meta.env.MODE === 'release-prep' ? lazy(() => import('./LicensedLearning')) : null;
const ResourceCenter = import.meta.env.MODE === 'release-prep' ? lazy(() => import('../security/FormalResourceCenter')) : lazy(() => import('../security/ResourceCenter'));
const CourseAccess = import.meta.env.MODE === 'encrypted' ? lazy(() => import('../security/CourseAccess')) : null;
const ages = ['0至未满2岁', '2至未满3岁', '3至未满4岁', '4至未满6岁', '6至未满9岁', '9至未满12岁', '12至未满15岁', '15至未满18岁', '18至22岁'];
function Page({ title, children }: { title: string; children: ReactNode }) { return <section><h1 tabIndex={-1}>{title}</h1>{children}</section>; }
function Card({ activity }: { activity: Activity }) {
  return <Link className="product-card" to={`/learn/unit/${activity.id}`}><img src={activity.frames[0]?.image} alt={activity.title}/><div className="product-caption"><strong>{activity.title}</strong><span>1个活动</span></div></Link>;
}
function Modes({ activity, group = [activity.id] }: { activity: Activity; group?: string[] }) {
  const { pathname } = useLocation();
  return <div className="product-modes">{activity.modes.map(mode => <Link className="button-link" key={mode} state={{ returnTo: pathname }} to={`/learn/play/${activity.id}?mode=${mode}&group=${makeGroup(activity.id, group, mode).join(',')}`}>{modeNames[mode]}</Link>)}</div>;
}
function QuickLink({to,title,description,state}: {to:string;title:string;description:string;state?:unknown}) {
  const descriptionId = useId();
  return <Link className="ux-entry" to={to} state={state} aria-label={title} aria-describedby={descriptionId}><span><strong>{title}</strong><small id={descriptionId}>{description}</small></span><span aria-hidden="true">›</span></Link>;
}
function useVerifiedKidResume(candidate: LearningRecord|undefined) {
  const saved=candidate?.kid, id=saved?.position.ids[saved.position.scene];
  const {index,error}=useCourseIndex(id);
  if(!candidate||!saved||!index||error||!inHistoryWindow(candidate.at) || candidate.done)return undefined;
  const selected=kidQueue(kidGroups(index),saved.position.ids);
  const target=selected[saved.position.scene]?.scene;
  if(!target||selected.length!==saved.position.ids.length||selected.some((e,i)=>e.scene.scene_id!==saved.position.ids[i]||(e.scene.segmented?.packageId??index.revision_id)!==saved.versions[i]))return undefined;
  return kidFrames(target,index.event_frames)[saved.position.frame] ? candidate : undefined;
}
function HomeResume({legacy}:{legacy:Experience|undefined}) {
  const location=useLocation();
  const candidate=useProductStore(s=>s.data.learningHistory.find(e=>e.kid&&!e.done&&inHistoryWindow(e.at)));
  const kid=useVerifiedKidResume(candidate);
  const formalCandidate=useProductStore(s=>s.data.learningHistory.find(e=>e.formal&&!e.done&&inHistoryWindow(e.at)));
  const formal=useVerifiedFormalResume(formalCandidate);
  if(formal && formal.at>=(kid?.at??0) && formal.at>=(legacy?experienceTime(legacy)??0:0))return <section className="card ux-v34-resume" aria-label="上次学习"><div><strong>{formal.title}</strong><small>{formal.kind} · {formal.detail}</small></div><Link className="button-link primary" to={formalResumeUrl(formal,'home')}>继续上次</Link></section>;
  if(kid && (!legacy || kid.at>(experienceTime(legacy)??0)))return <section className="card ux-v34-resume" aria-label="上次学习"><div><strong>{kid.title}</strong><small>儿童模式 · {kid.detail}</small></div><Link className="button-link primary" to="/kids" state={{kidOrigin:location,historyId:kid.id}}>继续上次</Link></section>;
  if(!legacy)return null;
  const title=findActivity(legacy.group[legacy.unit]??'')?.title;
  return <section className="card ux-v34-resume" aria-label="上次学习"><div><strong>{title}</strong><small>{modeNames[legacy.mode]} · 第 {legacy.frame+1} 张</small></div><Link className="button-link primary" to={resumeExperienceUrl(legacy)} state={{returnTo:'/today'}}>继续上次</Link></section>;
}
function Home() {
  const location = useLocation();
  const prefs = useProductStore(state => state.data.prefs);
  const experiences=useProductStore(state=>state.data.experiences);
  const resume=recentExperiences(experiences).find(e=>resumableExperience(e));
  if (!FormalCourseList) return <LegacyHome/>;
  return <section className="ux-home" aria-labelledby="home-brand">
    <h1 id="home-brand" tabIndex={-1}>AI-LifeSay</h1>
    <nav className="ux-shortcuts ux-kid-home" aria-label="全局模式">
      <Link className="ux-entry" to="/kids" state={{kidOrigin:location}}><strong>儿童模式</strong></Link>
      <Link className="ux-entry" to="/learn?view=scenes"><strong>场景学习</strong></Link>
    </nav>
    <CourseSearch compact/>
    <HomeResume legacy={resume}/>
    <Suspense fallback={<p role="status">正在读取课程…</p>}><FormalCourseList key={prefs.age} embedded showSearch={false}/></Suspense>
    {prefs.ageConfirmed && ['A00','A01'].includes(prefs.age) && <OffscreenEntry origin="home"/>}

    <HomeGuide/>
  </section>;
}function LegacyHome() {
  const d = useProductStore(s => s.data), location = useLocation();
  const [guideOpen, setGuideOpen] = useState(() => { try { return localStorage.getItem('aienglish-first-guide-v1') !== 'done'; } catch { return true; } });
  const current = findActivity(d.selected) ?? activities[0];
  const resume = d.experiences.find(e => e.endedAt === null && e.version === contentVersion && e.group.every(id => !!findActivity(id)));
  return <Page title="一起学英语"><OffscreenEntry origin="home"/>
    {guideOpen && <section className="first-guide" aria-labelledby="first-guide-title"><div><span className="first-guide-kicker">第一次使用</span><h2 id="first-guide-title">三步开始一次轻松体验</h2><ol><li>选一张熟悉的图片。</li><li>点图片听一遍，也可以点句子前的喇叭重听。</li><li>陪孩子试一试，想结束时随时返回。</li></ol></div><button className="first-guide-dismiss" onClick={() => { try { localStorage.setItem('aienglish-first-guide-v1', 'done'); } catch { /* Keep the guide dismissible if storage is unavailable. */ } setGuideOpen(false); }}>开始体验</button></section>}
    {(location.state as { finished?: boolean } | null)?.finished && <p role="status" className="notice">本次体验已结束。体验进度与能力观察分开，不会自动打分。</p>}
    {!d.accepted && <p>先选一项内容试试，无需注册账号。</p>}
    {!isMarket && <div className="card formal-entry"><h2>首期正式课程</h2><p>按家庭、日常与幼儿园场景浏览30个课程主题，包含对话图片和点读词卡。</p><Link className="button-link primary" to="/courses">进入首期课程</Link></div>}
    {resume && <div className="card"><h2>继续上次</h2><p>{findActivity(resume.group[resume.unit] ?? '')?.title}</p><Link className="button-link primary" to={`/learn/play/${resume.group[0]}?mode=${resume.mode}&resume=${resume.id}`}>继续上次 · 第{resume.frame + 1}张</Link><p className="product-muted">恢复时静音，点图片再听。</p></div>}
    {current ? <><p className="product-muted">{resume ? '也可以换个方式' : '先试这一项'}</p><Card activity={current}/><Modes activity={current}/><Link to="/learn">换内容</Link></> : <EmptyContent/>}
    <div className="card"><h2>在生活中再试一次</h2><p>拿起玩偶、实物或图片，给孩子回应的时间。随时可以结束，不用学满时长。</p><Link to="/settings/weekly-goal">查看本周安排</Link></div>
    {Evening && <Suspense fallback={null}><Evening/></Suspense>}
  </Page>;
}
function EmptyContent() { return <div className="notice"><h2>暂时没有可发布的免费内容</h2><p>现有资源仍在审阅中。本版本没有将候选课程当作正式发布。</p><Link to="/settings/help">查看使用与版本说明</Link></div>; }
function Learn() {
  return <Suspense fallback={<p>读取玩法…</p>}><HomePlayways/></Suspense>;
}
function LegacyLearn() {
  const [query, setQuery] = useSearchParams(), prefs = useProductStore(s => s.data.prefs);
  const kind = query.get('track') === 'reading' ? 'reading' : 'speaking';
  const scope = query.get('scope') === 'all' ? 'all' : 'current';
  const search = query.get('q') ?? '';
  const list = activities.filter(a => a.kind === kind && a.title.includes(search));
  const setFilter = (key: string, value: string) => { const next = new URLSearchParams(query); next.set(key, value); setQuery(next, { replace: true }); };
  return <Page title="学习"><div className="row" aria-label="学习路径">{(['speaking', 'reading'] as const).filter(k => activities.some(a => a.kind === k)).map(k => <button key={k} aria-pressed={kind === k} onClick={() => setFilter('track', k)}>{k === 'speaking' ? '生活听说' : '文字与阅读'}</button>)}</div>
    <label>浏览范围<select value={scope} onChange={e => setFilter('scope', e.target.value)}><option value="current">当前起点</option><option value="all">全部可用</option></select></label>
    <p className="product-muted">兴趣年龄：{ages[Number(prefs.age.slice(1))] ?? '尚未选择'} · <Link to="/starting-point">调整起点</Link>。切换浏览范围不会修改起点。</p>
    {!isMarket && <p className="notice">这些是3–6岁内部候选，尚未标定多维难度，暂不按等级自动过滤或升级。其他年龄可浏览样例，尚无对应题材课程。</p>}
    {!isMarket && <div className="card formal-entry"><h2>首期正式课程</h2><p>30个主题场景，按家庭、日常生活和幼儿园分组。</p><Link className="button-link primary" to="/courses">浏览课程与图片</Link></div>}
    <form role="search" className="course-search" key={search} onSubmit={event => { event.preventDefault(); setFilter('q', String(new FormData(event.currentTarget).get('q') ?? '').trim()); }}><div className="course-search-field"><input aria-label="搜索课程" name="q" type="search" defaultValue={search} placeholder="按标题查找"/><button type="submit">搜索</button></div></form>
    {list.length ? <div className="product-grid">{list.map(a => <Card key={a.id} activity={a}/>)}</div> : activities.length ? <p role="status">当前范围没有匹配内容，请更换路径或清空搜索。</p> : <EmptyContent/>}
  </Page>;
}
function Detail() {
  const { unitId } = useParams(), d = useProductStore(s => s.data), a = findActivity(unitId ?? '');
  if (!a) return <Missing/>;
  return <Page title={a.title}><Link to="/learn">返回学习</Link><img className="product-hero" src={a.frames[0]?.image} alt={a.title}/><p>{a.goal}</p><p>准备：{a.materials}</p><Modes activity={a} group={makeGroup(a.id, d.group, 'child')}/>
    <Link to={`/learn/group?current=${a.id}`}>本次内容组 · 编辑顺序</Link>
    <ParentDisclosure title="换个玩法"><p>{a.kind === 'reading' ? '一起看图、指一指、用玩偶演故事。听懂故事不等于独立读字。' : a.offline}</p><p>玩法需保持本活动目标，改变任务时请选择对应内容。</p></ParentDisclosure>
    <ParentDisclosure title="看看这次怎么带"><p>{a.offline}</p><p>{a.boundary}</p></ParentDisclosure>
    <ParentDisclosure title="支持方式"><p>可以先示范、等一等、接受动作或中文参与。支持方式是建议，不必选择后才能开始。</p></ParentDisclosure>
    <ParentDisclosure title="本课材料与打印"><p>图帧：{a.frames.length}张。{a.kind === 'reading' ? '共读草稿，尚未定为自主阅读材料。' : '情境与示范语句。'}</p>{a.frames.map(f => <div key={f.id}>{f.lines.map(l => <p lang="en-US" key={l.id}>{l.text}</p>)}</div>)}<p>{a.boundary}</p><button onClick={() => window.print()}>打印活动说明</button></ParentDisclosure>
    {!isMarket && <button onClick={() => useProductStore.getState().select(a.id)}>设为首页内容</button>}
  </Page>;
}
function GroupEditor() {
  const [query] = useSearchParams(), d = useProductStore(s => s.data), navigate = useNavigate();
  const current = findActivity(query.get('current') ?? d.selected) ?? activities[0];
  const [ids, setIds] = useState(() => d.group.length ? d.group : current ? [current.id] : []);
  const [message, setMessage] = useState('');
  const change = (id: string, add: boolean) => { if (add && ids.length >= 5) { setMessage('本次最多选择5项活动。'); return; } setMessage(''); setIds(add ? [...ids, id] : ids.filter(x => x !== id)); };
  const move = (index: number, offset: number) => { const copy = [...ids]; const target = index + offset; if (!copy[index] || !copy[target]) return; [copy[index], copy[target]] = [copy[target]!, copy[index]!]; setIds(copy); };
  return <Page title="本次内容组"><p>选择并排列本次内容。只在这一组内接续，组尾停止，最多5项活动。</p><ol>{ids.map((id, i) => <li key={id}>{findActivity(id)?.title}<div className="row"><button disabled={i === 0} onClick={() => move(i, -1)}>上移</button><button disabled={i === ids.length - 1} onClick={() => move(i, 1)}>下移</button><button onClick={() => change(id, false)}>移除</button></div></li>)}</ol>
    <p>已选{ids.length}项，共{ids.reduce((n, id) => n + (findActivity(id)?.frames.length ?? 0), 0)}张图片；时长需以实际音轨为准。</p>
    {activities.map(a => <label key={a.id}><input type="checkbox" checked={ids.includes(a.id)} onChange={e => change(a.id, e.target.checked)}/>{a.title}</label>)}
    <p role="status">{message}</p><button className="primary" disabled={!ids.length} onClick={() => { if (useProductStore.getState().setGroup(ids)) navigate(`/learn/play/${ids[0]}?mode=child&group=${ids.join(',')}`); }}>保存并开始点读</button><p><Link to="/learn">取消并返回学习</Link></p>
  </Page>;
}
function Me() { return <section className="me-hub" aria-label="我的"><p className="product-muted">学习资料保存在这台设备，不需要账号。</p><div className="me-lanes">
  <section className="card"><h2>课程与设备</h2><div className="product-menu">{CourseAccess && <Link to="/settings/course-access">课程授权</Link>}<QuickLink to="/settings/resources" title="课程资源与设备申请" description="导入课包和许可、查看资源状态"/><QuickLink to="/settings/resources?view=request" title="设备申请" description="为本机生成申请，保存或私密分享"/> </div></section>
  <section className="card"><h2>学习与家长</h2><div className="product-menu"><QuickLink to="/starting-point" title="听说与阅读起点" description="兴趣年龄与听、说、读分别设置"/><QuickLink to="/settings/weekly-goal" title="家长周目标" description="为这一周留一个小目标"/><QuickLink to="/history/calendar" title="学习回顾" description="查看这台设备的体验记录"/></div></section>
  <section className="card"><h2>设置与帮助</h2><div className="product-menu"><QuickLink to="/settings" title="设置" description="自动播放、跟读停顿与记录"/><QuickLink to="/settings/data" title="本机数据说明" description="保存位置和清除数据的影响"/><QuickLink to="/settings/help" title="家长帮助" description="使用、离线与故障排查"/><QuickLink to="/about" title="关于与版本" description="已安装版本、运营与客服"/></div></section>
</div></section>; }
function StartingPoint() {
  const navigate = useNavigate(), prefs = useProductStore(s => s.data.prefs), [draft, setDraft] = useState(prefs), [saved, setSaved] = useState(false);
  const options = { listening: ['不确定，先体验', '熟悉现场词句', '能理解简短信息', '能跟随短故事'], speaking: ['不确定，先体验', '用熟悉词句回应', '简短来回交流', '几句连贯表达'], reading: ['不确定，先一起读', '看图和文字准备', '正在学字母音', '尝试自己读短句'] };
  return <Page title="听说与阅读起点"><Link className="ux-page-back" to="/me">‹ 返回我的</Link><p>由家长描述，不是标准化测评。听懂、表达和读字分开，不按播放次数升级。</p><form className="ux-panel ux-form" onSubmit={e => { e.preventDefault(); if (useProductStore.getState().preferences(draft)) navigate('/me'); }}>
    <label>兴趣年龄<select value={draft.age} onChange={e => { setDraft({ ...draft, age: e.target.value }); setSaved(false); }}>{ages.map((label, i) => <option key={i} value={`A${String(i).padStart(2, '0')}`}>{label}</option>)}</select></label>
    {(['listening', 'speaking', 'reading'] as const).map(key => <label key={key}>{{ listening: '听理解', speaking: '表达', reading: '文字与阅读' }[key]}<select value={draft[key]} onChange={e => { setDraft({ ...draft, [key]: e.target.value }); setSaved(false); }}>{options[key].map((label, i) => <option value={i === 0 ? 'unknown' : String(i)} key={i}>{label}</option>)}</select></label>)}
    <p>推荐依据是以上家长选择；现有候选材料尚未完成难度标注，不会自动评出RAZ、牛津或综合英语等级。</p><div className="row"><button className="primary">确认起点</button><Link to="/me">取消</Link></div>{saved && <p role="status">起点已保存在本机。</p>}</form>
  </Page>;
}
function WeeklyGoal() {
  const navigate = useNavigate();
  const goals = useProductStore(s => s.data.goals), [week, setWeek] = useState(localWeek()), [draft, setDraft] = useState<string | null>(null), [notice, setNotice] = useState('');
  const value = draft ?? goals.find(g => g.week === week && retained(g))?.text ?? '';
  return <Page title="家长周目标"><Link className="ux-page-back" to="/me">‹ 返回我的</Link><p>按周设置，不每天重复确认。最近一次保存起保留30天；旧目标时间不明时保留并标注。</p><section className="ux-panel ux-form" aria-label="填写周目标"><label>选择这一周的任意一天<input type="date" value={week} onChange={e => { if (e.target.value) { setWeek(localWeek(new Date(`${e.target.value}T12:00:00`).getTime())); setDraft(null); setNotice(''); } }}/></label><p>本周从{week}（周一）开始。</p>
    <label>这周想一起尝试什么<textarea maxLength={300} value={value} onChange={e => { setDraft(e.target.value); setNotice(''); }}/></label><p>{value.length}/300字</p><div className="row"><button className="primary" disabled={!value.trim()} onClick={() => { if (useProductStore.getState().saveGoal(week, value)) { setDraft(null); navigate('/me'); } }}>确认周目标</button><button onClick={() => { setDraft(null); navigate('/me'); }}>取消</button></div><p role="status">{notice}</p></section>
    <h2>最近保存的周目标</h2>{goals.filter(g => retained(g)).sort((a, b) => b.week.localeCompare(a.week)).map(g => <article className="card" key={g.week}><h3>从{g.week}开始的一周</h3><p>{g.text}</p><p className="product-muted">{g.savedAt === null ? '旧记录保存时间未知，重新保存后按30天保留。' : `保留至${new Date(g.savedAt + 30 * 86400000).toLocaleString()}`}</p><button onClick={() => { if (window.confirm('删除这条周目标？不会删除体验或表现记录。')) useProductStore.getState().deleteGoal(g.week); }}>删除目标</button></article>)}
    {!goals.some(g => retained(g)) && <p>还没有保存的周目标。</p>}
  </Page>;
}
function Settings() {
  const p = useProductStore(s => s.data.prefs), store = useProductStore();
  return <Page title="设置"><Link className="ux-page-back" to="/me">‹ 返回我的</Link><section className="ux-panel ux-form"><h2>学习播放</h2><label><input type="checkbox" checked={p.auto} onChange={e => store.preferences({ auto: e.target.checked })}/>进入带着做、点读、跟读时自动播放一次</label><p>带着做、点读和自己读手动翻页，前两种方式翻页后自动播放；跟读会自动接续，点击“暂停”可暂停，点“继续”接续。</p><label>跟读停顿<select value={p.echoPause} onChange={e => store.preferences({ echoPause: e.target.value as typeof p.echoPause })}><option value="short">短</option><option value="standard">标准</option><option value="long">长</option></select></label><p>跟读不使用麦克风，不录音、不评分。</p></section><section className="ux-panel ux-form"><h2>每日记录</h2><label><input type="checkbox" checked={p.daily} onChange={e => store.preferences({ daily: e.target.checked })}/>展示晚间记录入口</label><label>设备当地展示时间<input type="time" value={p.recordTime} onChange={e => store.preferences({ recordTime: e.target.value })}/></label><p>默认20:00。只有真实有效观察任务才提供表现记录，点读/跟读不生成待评分任务。不会发送系统通知。</p></section><QuickLink to="/settings/data" title="查看本机数据说明" description="了解这些设置保存在何处"/></Page>;
}
function History() {
  const location=useLocation();
  const d=useProductStore(s=>s.data), [range,setRange]=useState<'recent'|'today'|'date'>('recent'),[date,setDate]=useState('');
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const update=()=>{setNow(Date.now());useProductStore.getState().pruneHistory();};update();const timer=window.setInterval(update,60000);document.addEventListener('visibilitychange',update);return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',update);};},[]);
  const kid=useVerifiedKidResume(d.learningHistory.find(e=>e.kid&&!e.done&&inHistoryWindow(e.at,now)));
  const formal=useVerifiedFormalResume(d.learningHistory.find(e=>e.formal&&!e.done&&inHistoryWindow(e.at,now)));
  const rows=[
    ...recentExperiences(d.experiences,now).map(e=>({id:e.id,title:findActivity(e.group[e.unit]??'')?.title??'旧版本内容',at:experienceTime(e)!,kind:modeNames[e.mode],detail:'第 '+(e.frame+1)+' 张',status:e.endedAt?(e.reason==='group_done'?'已完成':'已结束'):(resumableExperience(e,now)?'可继续':'当前不可继续'),link:resumableExperience(e,now)?resumeExperienceUrl(e):undefined})),
    ...d.learningHistory.filter(e=>inHistoryWindow(e.at,now)).map(e=>({id:e.id, title:e.title, at:e.at,kind:e.kind,detail:e.detail,status:e.done?'已完成':kid?.id===e.id||formal?.id===e.id?'可继续':'有学习记录',link:formal?.id===e.id?formalResumeUrl(formal,'history'):undefined})),
  ].sort((a,b)=>b.at-a.at);
  const groups=new Map<string,typeof rows>();
  for(const entry of rows){const day=localDate(entry.at);if(range==='today'&&day!==localDate(now)||range==='date'&&day!==date)continue;const entries=groups.get(day)??[];entries.push(entry);groups.set(day,entries);}
  return <Page title="学习回顾"><Link className="ux-page-back" to="/me">‹ 返回我的</Link><p>这里记录体验事实，不表示已经掌握。</p>
    <section className="ux-panel ux-v34-history" aria-labelledby="learning-history-title"><h2 id="learning-history-title">学习历史</h2><p>这台设备仅保留最近 30 天。</p>
      <div className="row" aria-label="学习历史范围"><button type="button" aria-pressed={range==='recent'} onClick={()=>{setRange('recent');setDate('');}}>最近 30 天</button><button type="button" aria-pressed={range==='today'} onClick={()=>{setRange('today');setDate('');}}>今天</button></div>
      <label>查看某天 <input type="date" min={localDate(now-historyWindow+1)} max={localDate(now)} value={date} onChange={e=>{setDate(e.target.value);setRange(e.target.value?'date':'recent');}}/></label>
      {!groups.size && <p role="status">{range==='today'?'今天还没有学习记录。':'这个范围内还没有学习记录。'}</p>}
      {[...groups].map(([day,items])=><section key={day} className="ux-v34-history-day"><h3><time dateTime={day}>{day}</time></h3>{items.map(e=><article className="ux-v34-history-row" key={e.id}><div><strong>{e.title}</strong><small>{e.kind} · {e.detail}</small><small>{e.status}</small></div>{e.link?<Link className="button-link" to={e.link} state={{returnTo:'/history/calendar'}}>继续</Link>:kid?.id===e.id?<Link className="button-link" to="/kids" state={{kidOrigin:location,historyId:kid.id}}>继续</Link>:null}</article>)}</section>)}
    </section><h2>家长表现记录</h2><p>候选练习尚未接入正式观察合同，不提供独立／帮助后／暂未打分入口。</p>{Legacy && <Link to="/records">查看旧版本的活动与观察记录</Link>}<p><Link to="/me">返回我的</Link></p>
  </Page>;
}
function DataPage() { return <Page title="本机数据"><p>偏好、周目标和体验位置保存在这台设备。清除网站或应用数据可能丢失。</p><Link to="/me">返回我的</Link></Page>; }
function Help() { return <Page title="家长帮助"><h2>如何开始</h2><p>首页可直接浏览免费场景，也可以调整起点。学习页展开大场景后进入小场景。普通详情支持家长带读。儿童模式从首页或学习进入，可多选场景，再用跟读或点读。跟读不录音、不评分。</p><h2>没有声音怎么办</h2><p>检查设备音量并点喇叭重试。产品统一使用这台设备当前选定的本机英语声线；设备没有可用声线时会明确提示。听一听会按故事内容放慢语速并调整停顿和轻微语调。</p><h2>免费与付费交付</h2><p>{import.meta.env.MODE==='release-prep' ? (import.meta.env.VITE_GITHUB_RELEASE === '1' ? '本版内置30个免费场景，无需设备许可。后续开放的新增课程通过加密包和本机许可交付。' : '本地测试版保留原30免费场景。新增课程通过独立小级密文包与本机设备许可导入，授权后并入场景目录；请使用我的→课程资源与设备申请。') : CourseAccess ? '本版为独立加密验证版。请在我的→课程授权导出设备请求，由管理员核验权益后签发许可，再导入并下载课程。每个家长账号最多3个设备身份；已激活设备的课程无使用到期日。' : '本版没有付费解锁、兑换码或付费课程导入。付费资源独立交付；免费市场版不接受付费许可。'}</p><h2>家长说明</h2><p>支持方式只是文字建议，不需要选择才能开始。设备当地20:00可选记录，只针对真实可观察活动，不把点读或跟读当作能力成绩。</p><p><Link to="/me">返回我的</Link></p></Page>; }
function About() { const [version,setVersion]=useState<string>(); useEffect(()=>{let active=true;if(Capacitor.isNativePlatform())void NativeApp.getInfo().then(info=>{if(active)setVersion(`${info.version}（${info.build}）`);}).catch(()=>{});return()=>{active=false;};},[]); if (import.meta.env.MODE === 'release-prep') return <Page title="关于与版本"><p>{version ? 'AI LifeSay ' + version : Capacitor.isNativePlatform() ? 'AI LifeSay · 读取应用版本' : import.meta.env.VITE_FORMAL_TRUST_PREVIEW === '1' ? 'AI LifeSay 0.95 · 正式身份联测' : import.meta.env.VITE_GITHUB_RELEASE === '1' ? 'AI LifeSay · 网页预览' : import.meta.env.VITE_ACCEPTANCE_VERSION_LABEL ? 'AI LifeSay ' + import.meta.env.VITE_ACCEPTANCE_VERSION_LABEL + ' · 本地签发联测' : import.meta.env.VITE_LOCAL_REVIEW === '1031' ? 'AI LifeSay 1.2.1105-update-v3（1109）· 11.05内容基线更新测试版' : 'AI LifeSay 1.0.0'}</p><p>运营：AI白泽 · 客服：aibaize@yeah.net</p><p>免费内容：原有 C01、C02、C03 共30个场景，无需密钥。{import.meta.env.VITE_GITHUB_RELEASE !== '1' && '当前为本地准备版本，公开发行签审尚未完成。'}</p><p>首期面向3–6岁；0–22岁是衔接规划。学习资料默认保存在本机，清除应用数据可能丢失。系统和设备组件的行为需要在目标设备验证。</p><p><Link to="/me">返回我的</Link></p></Page>; return <Page title="关于与版本"><p>产品代码 PD-1.0 · 内容版本{contentVersion}</p><p>{isMarket ? '免费体验构建：C01、C02无需密钥；当前为本地预览，公开发行签审仍待完成。' : '内部候选构建：教学、语言、视觉、音频及家庭验证分别待完成。'}</p><p>首期3–6岁；0–22岁是衔接规划，并非已经拥有全龄课程。学习资料默认本机，跟读不采集声音，不接广告、支付或第三方营销SDK。</p><p>离线网页资源是否保留取决于部署环境；当前浏览器版本不承诺锁屏连续播放或永久缓存。完整离线包和客户端能力需要目标设备验证。</p><p><Link to="/me">返回我的</Link></p></Page>; }
function Missing() { return <Page title="这份内容暂不可用"><p>可能是旧链接或内容版本变化。</p><Link to="/learn">返回学习</Link></Page>; }
function Compatibility() {
  if (Legacy) return <Suspense fallback={<p>读取旧版本资料…</p>}><Legacy/></Suspense>;
  return <Missing/>;
}
const scrollPositions = new Map<string, number>();
function Shell() {
  const location = useLocation(), ready = useProductStore(s => s.ready), error = useProductStore(s => s.error), blocked = useProductStore(s => s.blocked);
  const path = location.pathname, action = useNavigationType(), navigate = useNavigate();
  const kids = path === '/kids';
  const incomingOrigin = (location.state as {kidOrigin?: typeof location} | null)?.kidOrigin;
  const kidOrigin = kids && incomingOrigin && ['/today','/learn','/history/calendar'].includes(incomingOrigin.pathname) ? incomingOrigin : undefined;
  const leaveKids = () => kidOrigin ? navigate(-1) : navigate('/today',{replace:true});
  const browse = ['/today','/learn','/listen','/me','/courses','/learn/offscreen','/listen/offscreen'].includes(path);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = NativeApp.addListener('backButton', ({ canGoBack }) => {
      const focused = document.activeElement;
      if (document.documentElement.classList.contains('ime-visible') && focused instanceof HTMLElement) { focused.blur(); return; }
      if (dismissTopModal()) return;
      if (!window.dispatchEvent(new Event('lifesay-android-back', {cancelable:true}))) return;
      if (canGoBack) navigate(-1);
      else if (path !== '/today') navigate('/today', {replace:true});
      else void NativeApp.minimizeApp();
    });
    return () => { void handle.then(listener => listener.remove()); };
  }, [navigate, path]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const fit = () => {
      const el = document.activeElement;
      const editable = el instanceof HTMLElement && el.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]),[contenteditable=true]');
      document.documentElement.classList.toggle('ime-visible', !!editable && !!viewport && viewport.scale === 1 && window.innerHeight - viewport.height > 100);
    };
    viewport?.addEventListener('resize', fit);
    document.addEventListener('focusin', fit);
    document.addEventListener('focusout', fit);
    return () => { viewport?.removeEventListener('resize', fit); document.removeEventListener('focusin', fit); document.removeEventListener('focusout', fit); };
  }, []);
  const activeTab = kids ? kidOrigin?.pathname === '/learn' ? 'learn' : kidOrigin?.pathname === '/history/calendar' ? 'me' : 'home' : path === '/today' || path === '/' || ((path.startsWith('/courses/') || path.startsWith('/learn/offscreen')) && new URLSearchParams(location.search).get('origin') === 'home') ? 'home' : path.startsWith('/play/') || path.startsWith('/licensed/') || /^\/(learn|courses|stories|scenes|activity|themes)/.test(path) ? 'learn' : path.startsWith('/listen') ? 'listen' : 'me';
  useEffect(() => {
    const save = () => { if (browse) scrollPositions.set(path, window.scrollY); };
    const openHomeTab = path==='/today' && action==='PUSH' && (location.state as {showHomeTop?:boolean}|null)?.showHomeTop;
    const restore = !openHomeTab && browse && (action === 'POP' || scrollPositions.has(path)) ? scrollPositions.get(path) ?? 0 : 0;
    window.scrollTo(0, restore);
    const frame = requestAnimationFrame(() => { if (restore) window.scrollTo(0, restore); document.querySelector<HTMLElement>('main h1')?.focus({preventScroll:true}); });
    window.addEventListener('scroll', save, {passive:true});
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', save); };
  }, [path, action, browse]);
  if (!ready) return <main><p>读取本机资料…</p></main>;
  return <><main className="product-main">
    {error && !blocked && <div role="alert" className="product-error"><p>{error}</p></div>}
    {blocked ? <section className="ux-panel ux-recovery" aria-labelledby="recovery-title"><h1 tabIndex={-1} id="recovery-title">本机资料暂不可读</h1><p role="alert"><strong>已暂停写入。</strong> {error || '请先保留原始备份。'}</p><p>不要先清除本机资料。重新读取不会重建设备身份。</p><div className="row"><button className="primary" onClick={() => useProductStore.getState().exportData()}>导出原始备份</button><button onClick={() => useProductStore.getState().load()}>重新读取</button></div><details><summary>查看帮助</summary><p>保留导出的原始备份，再联系支持核查。不要把包含个人资料的原始文件发到公开聊天。</p></details></section> : <><div hidden={kids} className="product-route-content"><Routes location={kidOrigin ?? location}>
      <Route path="/" element={<Navigate to="/today" replace/>}/><Route path="/boot" element={<Navigate to="/today" replace/>}/><Route path="/welcome" element={<Navigate to="/today" replace/>}/>
      <Route path="/play/:playId" element={<Suspense fallback={<p>读取玩法…</p>}><Playway/></Suspense>}/><Route path="/today" element={<Home/>}/><Route path="/learn" element={<Learn/>}/><Route path="/explore" element={<Navigate to="/learn" replace/>}/>
      {FormalCourseList && <Route path="/courses" element={<Suspense fallback={<p>读取首期课程…</p>}><FormalCourseList/></Suspense>}/>}
      {FormalCourseScene && <Route path="/courses/:sceneId" element={<Suspense fallback={<p>读取场景课程…</p>}><FormalCourseScene/></Suspense>}/>}
      {LicensedLearning && <Route path="/licensed/:id" element={<Suspense fallback={<p>读取课程…</p>}><LicensedLearning/></Suspense>}/>}
      <Route path="/learn/unit/:unitId" element={<Detail/>}/><Route path="/learn/group" element={<GroupEditor/>}/><Route path="/learn/play/:unitId" element={<LearningPage/>}/><Route path="/stories/:storyId" element={<LearningPage/>}/>
      {CourseAccess && <Route path="/settings/course-access" element={<Suspense fallback={<p>读取授权…</p>}><CourseAccess/></Suspense>}/>}<Route path="/settings/resources" element={<Suspense fallback={<p>读取资源管理…</p>}><ResourceCenter/></Suspense>}/><Route path="/me" element={<Me/>}/><Route path="/starting-point" element={<StartingPoint/>}/><Route path="/settings/weekly-goal" element={<WeeklyGoal/>}/><Route path="/settings" element={<Settings/>}/><Route path="/settings/records" element={<Settings/>}/>
      <Route path="/settings/data" element={<DataPage/>}/><Route path="/settings/help" element={<Help/>}/><Route path="/about" element={<About/>}/><Route path="/history/calendar" element={<History/>}/><Route path="/daily-records" element={<Compatibility/>}/>
      <Route path="/resources" element={<Page title="本版本不提供课程导入"><p>付费课程独立交付，不在免费App内兑换或导入。</p><Link to="/learn">返回学习</Link></Page>}/>
      <Route path="/listen" element={Listening ? <Suspense fallback={<p>读取聆听内容…</p>}><Listening/></Suspense> : <Page title="听一听"><p>当前发行包没有可用的音频列表。</p><Link to="/learn">选择内容</Link></Page>}/>
      <Route path="/learn/offscreen" element={<Suspense fallback={<p role="status">读取活动卡…</p>}><OffscreenFamily/></Suspense>}/>
      <Route path="/learn/offscreen/:activityId" element={<Suspense fallback={<p role="status">读取活动卡…</p>}><OffscreenFamily/></Suspense>}/>
      <Route path="/listen/offscreen" element={<ListenOffscreenRedirect/>}/>
      <Route path="/listen/schedules" element={<Suspense fallback={<p>读取定时熏听…</p>}><ListeningSchedules/></Suspense>}/>
      <Route path="*" element={<Compatibility/>}/>
    </Routes></div>{kids && <Suspense fallback={<p role="status">正在打开儿童模式…</p>}><KidsReading leave={leaveKids} goTab={target=>navigate(target,{replace:true})} historyId={(location.state as {historyId?:string}|null)?.historyId}/></Suspense>}</>}
    </main><nav className="product-nav" aria-label="主导航">{[{ id: 'home', to: '/today', label: '首页' }, { id: 'learn', to: '/learn', label: '学习' }, { id: 'listen', to: '/listen', label: '听一听' }, { id: 'me', to: '/me', label: '我的' }].map(tab => <Link key={tab.id} to={tab.to} state={tab.id==='home'?{showHomeTop:true}:undefined} onClick={event=>{if(!kids)return;event.preventDefault();if(activeTab!==tab.id)window.dispatchEvent(new CustomEvent("lifesay-kids-tab",{detail:tab.to,cancelable:true}));}} className={activeTab === tab.id ? 'active' : ''} aria-current={activeTab === tab.id ? 'page' : undefined}>{tab.label}</Link>)}</nav></>;
}
export default function ProductApp() {
  useEffect(() => { useProductStore.getState().load(); const prune=()=>{if(!document.hidden)useProductStore.getState().pruneHistory();}; document.addEventListener('visibilitychange',prune); const timer=window.setInterval(prune,60000); const sync = (e: StorageEvent) => { if (e.key === 'aienglish-product-v1') useProductStore.getState().load(); }; window.addEventListener('storage', sync); return () => {window.removeEventListener('storage',sync);document.removeEventListener('visibilitychange',prune);window.clearInterval(timer);}; }, []);
  return <ErrorBoundary><HashRouter><Shell/></HashRouter></ErrorBoundary>;
}



