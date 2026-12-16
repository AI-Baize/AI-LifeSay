import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import {useFamilyListening} from './familyListening';
import { useCourseIndex } from './formalCourseData';
import { listeningSceneGroups, ListeningScenePicker } from './ListeningScenePicker';
import { androidListening, listeningNative, saveListeningPlan, type ListeningPlan } from './listeningNative';
import { AppModal } from './AppModal';
import './listeningSchedules.css';

const weekdays = ['周一','周二','周三','周四','周五','周六','周日'];
const repeatOptions = [
  ['once','仅一次'], ['daily','每天'], ['weekday','周一至周五'], ['weekend','周末'],
  ['workday','法定工作日'], ['holiday','法定节假日'], ['weekly','自定义星期'],
] as const;
type RepeatOption = typeof repeatOptions[number][0];

function repeatLabel(plan: ListeningPlan) {
  if (plan.repeat !== 'weekly') return repeatOptions.find(([key]) => key === plan.repeat)?.[1];
  if (plan.days.length === 7) return '每天';
  if (plan.days.join() === '1,2,3,4,5') return '周一至周五';
  if (plan.days.join() === '6,7') return '周末';
  return plan.days.map(day => weekdays[day-1]).join('、');
}

function newPlan(): ListeningPlan {
  return { id: crypto.randomUUID(), time: '19:30', scenes: [], repeat: 'once', days: [],
    enabled: true, vibrate: false, note: '', onceAt: 0, playCount: 3 };
}

function timePart(value: number) {
  return String(value).padStart(2,'0');
}

const timeRowHeight = 44;

function TimeColumn({label,value,limit,onChange,offset=0,loop=false}: {
  label:string;value:number;limit:number;onChange:(value:number)=>void;offset?:number;loop?:boolean;
}) {
  const wheel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; startY: number; startTop: number; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const normalize = (next: number) => loop ? (next % limit + limit) % limit : Math.max(0,Math.min(limit-1,next));
  // Render a copy on each side of the resting copy. At a seam rebase to the
  // equivalent middle position, preserving both neighboring rows and drag distance.
  const center = (next: number) => ((loop ? limit : 0) + next) * timeRowHeight;
  useLayoutEffect(() => {
    if (wheel.current && !drag.current?.moved) wheel.current.scrollTop = center(value);
  },[value,limit,loop]);
  const select = (next: number) => {
    const selected = normalize(next);
    if (wheel.current) wheel.current.scrollTop = center(selected);
    onChange(selected);
  };
  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = drag.current;
    if (gesture?.id !== event.pointerId) return;
    drag.current = null;
    if (gesture.moved) select(Math.round(event.currentTarget.scrollTop/timeRowHeight));
  };
  useEffect(() => {
    const element = wheel.current;
    if (!element) return;
    const scroll = (event: WheelEvent) => {
      if (!event.deltaY || drag.current) return;
      event.preventDefault();
      select(Math.round(element.scrollTop/timeRowHeight) + Math.sign(event.deltaY));
    };
    element.addEventListener('wheel',scroll,{passive:false});
    return () => element.removeEventListener('wheel',scroll);
  },[limit,loop,onChange]);
  const row = (index: number) => (loop ? index % limit : index);
  // Exactly one physical row is in the visual center even when the center
  // crosses into a neighboring copy just before the next rebase.
  const [draggingRow,setDraggingRow] = useState<number | null>(null);
  const activeRow = draggingRow ?? (loop ? limit : 0) + value;
  const endGesture = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    finishDrag(event);
    setDraggingRow(null);
  };
  return <div className="schedule-time-column">
    <span>{label}</span>
    <div ref={wheel} className="schedule-time-wheel" role="spinbutton" tabIndex={0}
      aria-label={label} aria-valuemin={offset} aria-valuemax={limit-1+offset} aria-valuenow={value+offset}
      aria-valuetext={offset ? String(value+offset) : timePart(value)}
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        ignoreClick.current = false;
        drag.current = {id:event.pointerId,startY:event.clientY,startTop:event.currentTarget.scrollTop,moved:false};
      }}
      onPointerMove={event => {
        const gesture = drag.current;
        if (gesture?.id !== event.pointerId) return;
        const delta = gesture.startY - event.clientY;
        if (!gesture.moved) {
          if (Math.abs(delta) < 6) return;
          gesture.moved = true;
          ignoreClick.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        const target = gesture.startTop + delta;
        const period = limit * timeRowHeight;
        event.currentTarget.scrollTop = loop ? period + ((target % period + period) % period) : target;
        const physical = Math.round(event.currentTarget.scrollTop/timeRowHeight);
        setDraggingRow(physical);
        const selected = normalize(physical);
        if (selected !== value) onChange(selected);
      }}
      onPointerUp={endGesture} onPointerCancel={endGesture}
      onLostPointerCapture={event => {
        if (event.target === event.currentTarget) endGesture(event);
      }}
      onPointerLeave={event => { if (event.pointerType === 'mouse' && !drag.current?.moved) endGesture(event); }}
      onClickCapture={event => {
        if (!ignoreClick.current) return;
        ignoreClick.current = false;
        event.stopPropagation();
      }}
      onKeyDown={event => {
        const keys: Partial<Record<string,number>> = {ArrowUp:value+1,ArrowDown:value-1,Home:0,End:limit-1};
        const next = keys[event.key];
        if (next!==undefined) { event.preventDefault(); select(next); }
      }}>
      {Array.from({length:limit*(loop ? 3 : 1)},(_,i) => <button className={i===activeRow ? 'selected' : undefined}
        key={i} type="button" tabIndex={-1} aria-hidden="true" onClick={() => select(row(i))}>{offset ? row(i)+offset : timePart(row(i))}</button>)}
    </div>
  </div>;
}

const executionLabels = {triggered:'已触发，正在准备播放',played:'已开始播放',missed:'未在有效时间内触发',failed:'播放启动失败'};

export default function ListeningSchedules() {
  const { index:baseIndex } = useCourseIndex();
  const index=useFamilyListening(baseIndex,true);
  const [plans,setPlans] = useState<ListeningPlan[]>([]);
  const [exact,setExact] = useState(false);
  const [registeredAt,setRegisteredAt] = useState(0);
  const [loaded,setLoaded] = useState(false);
  const [permissionPrompt,setPermissionPrompt] = useState(false);
  const promptedThisVisit = useRef(false);
  const [confirmDelete,setConfirmDelete] = useState(false);
  const [draft,setDraft] = useState<ListeningPlan>();
  const [editingExisting,setEditingExisting] = useState(false);
  const [panel,setPanel] = useState<'editor'|'repeat'|'count'>('editor');
  const beforePanel = useRef<ListeningPlan>(undefined);
  const openPanel = (target: 'repeat'|'count') => {
    beforePanel.current = draft; setPanel(target); setError('');
    if (target === 'repeat') void listeningNative.calendar({request:false}).then(setCalendar).catch(() => {});
  };
  const [pickerOpen,setPickerOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [calendar,setCalendar] = useState<{ granted: boolean; names: string[] }>();
  const groups = listeningSceneGroups(index, 'immersion');
  const scenes = [...groups.values()].flat();
  const familySelected=!!draft?.scenes.some(id=>id.startsWith('FAMILY-LISTEN-'));
  const title = (plan: ListeningPlan) => plan.note || scenes.find(scene => scene.scene_id === plan.scenes[0])?.title || '熏听';
  const report = (reason: unknown) => {
    const message = reason && typeof reason === 'object' && 'message' in reason
      ? String(reason.message) : String(reason);
    setError(message);
    window.scrollTo({top:0,behavior:'auto'});
  };

  useEffect(() => {
    if (!androidListening) return;
    let current = true;
    const refresh = () => {
      if (document.hidden) return;
      void listeningNative.list().then(value => {
        if (!current) return;
        setPlans(value.plans); setExact(value.exact); setRegisteredAt(value.registeredAt); setLoaded(true);
        if (value.exact) setPermissionPrompt(false);
        else if (!promptedThisVisit.current) {
          promptedThisVisit.current = true;
          setPermissionPrompt(true);
        }
      }).catch(reason => { if (current) report(reason); });
    };
    refresh();
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('focus',refresh);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('focus',refresh);
    };
  },[]);

  const save = async (plan: ListeningPlan, leaveEditor: boolean) => {
    setBusy(true); setError('');
    try {
      const next = { ...plan, note: plan.note.trim() };
      if (next.repeat === 'once' && next.enabled && (leaveEditor || next.onceAt <= Date.now())) {
        const date = new Date();
        const [h = 0,m = 0] = next.time.split(':').map(Number);
        date.setHours(h,m,0,0);
        if (date.getTime() <= Date.now()) date.setDate(date.getDate()+1);
        next.onceAt = date.getTime();
      }
      const value = await saveListeningPlan(next,index);
      setPlans(value.plans); setExact(value.exact); setRegisteredAt(value.registeredAt);
      if (leaveEditor) setDraft(undefined);
    } catch (reason) { report(reason); }
    finally { setBusy(false); }
  };
  const update = (patch: Partial<ListeningPlan>) => setDraft(previous => previous && {...previous,...patch});
  const setRepeat = async (option: RepeatOption) => {
    if (option === 'workday' || option === 'holiday') {
      try {
        const state = await listeningNative.calendar({request:false});
        setCalendar(state);
        if (!state.granted) { report('请授权手机日历~'); return; }
      } catch (reason) { report(reason); return; }
    }
    setError('');
    const days = option === 'daily' ? [1,2,3,4,5,6,7] : option === 'weekday' ? [1,2,3,4,5] :
      option === 'weekend' ? [6,7] : draft?.days.length ? draft.days : [1];
    update({ repeat: option === 'once' || option === 'workday' || option === 'holiday' ? option : 'weekly', days });
  };
  const edit = (plan?: ListeningPlan) => {
    setDraft(plan ?? newPlan()); setEditingExisting(Boolean(plan)); setPanel('editor'); setError('');
  };
  const back = () => {
    setError('');
    if (panel !== 'editor') { setDraft(beforePanel.current); setPanel('editor'); }
    else setDraft(undefined);
  };
  useEffect(() => {
    const localBack = (event: Event) => {
      if (!draft) return;
      event.preventDefault();
      if (busy) return;
      setError('');
      if (panel !== 'editor') { setDraft(beforePanel.current); setPanel('editor'); }
      else setDraft(undefined);
    };
    window.addEventListener('lifesay-android-back', localBack);
    return () => window.removeEventListener('lifesay-android-back', localBack);
  }, [busy,draft,panel]);
  const latest = plans.filter(plan => plan.lastAt && plan.lastStatus).sort((a,b) => (b.lastAt ?? 0) - (a.lastAt ?? 0))[0];
  const next = plans.filter(plan => plan.enabled && plan.nextAt).sort((a,b)=>(a.nextAt ?? 0)-(b.nextAt ?? 0))[0];
  const [hour = 0,minute = 0] = (draft?.time ?? '00:00').split(':').map(Number);
  const upcoming = registeredAt ? new Date(registeredAt) : undefined;
  const registeredPlan = exact ? plans.find(plan => plan.enabled && plan.nextAt === registeredAt) : undefined;
  const conflict = !!error && /当前时间|重复|冲突|已设置闹钟/.test(error);
  const canSave = !!draft && !busy && !!draft.time && !!draft.scenes.length && (draft.repeat !== 'weekly' || !!draft.days.length);
  const removePlan = async (id: string) => {
    setConfirmDelete(false); setBusy(true);
    try {const value = await listeningNative.remove({id});setPlans(value.plans);setExact(value.exact);setRegisteredAt(value.registeredAt);setDraft(undefined);}
    catch (reason) {report(reason);}
    finally {setBusy(false);}
  };
  const timeError = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (conflict && draft && panel === 'editor') timeError.current?.focus(); }, [conflict,draft?.id,panel]);
  const upcomingLabel = upcoming && (upcoming.toDateString() === new Date().toDateString() ?
    `今天 ${timePart(upcoming.getHours())}:${timePart(upcoming.getMinutes())}` : upcoming.toLocaleString());
  return <section className="listening-schedules">
    <div className={`schedule-header${draft ? ' schedule-header-centered' : ''}`}>
      {draft ? <button className="schedule-back" onClick={back} disabled={busy}>{panel !== 'editor' ? '‹ 返回' : '取消'}</button> : <Link className="schedule-back" aria-label="返回听一听" to="/listen">‹</Link>}
      <h1 tabIndex={-1}>{!draft ? '定时熏听' : panel === 'repeat' ? '重复' : panel === 'count' ? '播放次数' : editingExisting ? '编辑定时熏听' : '添加定时熏听'}</h1>
      {androidListening && !draft && <button aria-label="添加" className="primary" onClick={() => edit()}>＋ 添加</button>}
    </div>
    {error && !(conflict && draft && panel === 'editor') && <p className="schedule-error" role="alert">{error}</p>}
    {!androidListening && <p role="status">请在 Android 应用中设置定时熏听。</p>}
    {androidListening && !draft && <>
      {loaded && !exact && <div className="notice" role="status"><p>任务已开启后仍需允许「闹钟和提醒」，才能到点播放。</p><button onClick={() => void listeningNative.alarmPermission().catch(report)}>开启权限</button></div>}
      {exact && upcoming && <div className="schedule-next"><span>下一次播放</span><strong>{upcomingLabel}</strong>{registeredPlan && <p>{title(registeredPlan)} · {registeredPlan.playCount ?? 1} 次</p>}</div>}
      {exact && next && !upcoming && <p role="alert">系统尚未登记下次播放，请检查「闹钟和提醒」权限。</p>}
      <h2>我的定时</h2>
      {!loaded ? <p role="status">正在读取本机计划…</p> : !plans.length && <div className="card schedule-empty"><p>暂无定时熏听。</p><button onClick={() => edit()}>添加第一条计划</button></div>}
      {plans.map(plan => <article className="card schedule-item" key={plan.id}>
        <button className="schedule-open" onClick={() => edit(plan)}><strong>{plan.time}</strong><span>{title(plan)}</span><small>{repeatLabel(plan)} · {plan.scenes.length} 个场景{plan.enabled && !plan.nextAt ? ' · 暂无可用日期' : ''}</small>
          <small>{plan.enabled ? !exact ? '计划已开启 · 未授予系统闹钟权限' : plan.nextAt ? '计划已开启' : '计划已开启 · 暂无可用日期' : '计划已停用'}</small>
          {plan.lastStatus && <small>上次 · {executionLabels[plan.lastStatus]}</small>}
        </button>
        <label className="schedule-switch"><input type="checkbox" role="switch" aria-label={title(plan)} checked={plan.enabled} disabled={busy} onChange={event => void save({...plan,enabled:event.currentTarget.checked},false)}/></label>
      </article>)}
      <section className="schedule-previous" aria-labelledby="schedule-recent-title"><h2 id="schedule-recent-title">上次执行</h2>
        {latest?.lastStatus && latest.lastAt ? <><p>{new Date(latest.lastAt).toLocaleString()} · {executionLabels[latest.lastStatus]}</p><p className="product-muted">{title(latest)}。已开始播放不等于已播完。</p></> : <p className="product-muted">暂无执行记录。</p>}
      </section>
    </>}
    {draft && panel === 'editor' && <div className="schedule-fields">
      <div className="schedule-time" role="group" aria-label="时间" aria-describedby={conflict ? 'schedule-time-error' : undefined}>
        <TimeColumn label="时" value={hour} limit={24} loop onChange={value => setDraft(previous =>
          previous && {...previous,time:`${timePart(value)}:${previous.time.slice(3)}`})}/>
        <TimeColumn label="分" value={minute} limit={60} loop onChange={value => setDraft(previous =>
          previous && {...previous,time:`${previous.time.slice(0,2)}:${timePart(value)}`})}/>
      </div>
      {conflict && <div className="schedule-conflict"><p className="schedule-error" id="schedule-time-error" role="alert" ref={timeError} tabIndex={-1}>{error}</p><p>草稿仍保留。调整时间或重复规则后再保存。</p><div className="row"><button onClick={() => document.querySelector<HTMLElement>('.schedule-time [role=spinbutton]')?.focus()}>修改时间</button><button onClick={() => openPanel('repeat')}>修改重复</button></div></div>}
      <button className="schedule-field" onClick={() => openPanel('repeat')}><span><strong>重复</strong><small>{repeatLabel(draft) || '请选择重复日期'}</small></span><span aria-hidden="true">›</span></button>
      <button className="schedule-field" aria-haspopup="dialog" aria-expanded={pickerOpen} onClick={() => setPickerOpen(true)}><span><strong>场景</strong><small>{draft.scenes.length ? (index?.scenes.find(scene => scene.scene_id === draft.scenes[0])?.title ?? '所选场景') + ' · 已选 ' + draft.scenes.length + ' 个' : '请选择场景'}</small></span><span aria-hidden="true">›</span></button>
      <button className="schedule-field" disabled={familySelected} onClick={() => openPanel('count')}><span><strong>播放次数</strong><small>{familySelected?'1 次（含亲子场景）':(draft.playCount ?? 1)+' 次（可选 1–10 次）'}</small></span><span aria-hidden="true">›</span></button>
      <label className="schedule-field"><span><strong>震动</strong><small>{draft.vibrate ? '已开启 · 震动 10 秒' : '已关闭 · 开启后震动 10 秒'}</small></span><input role="switch" type="checkbox" checked={draft.vibrate} onChange={event => update({vibrate:event.currentTarget.checked})}/></label>
      <label className="schedule-field schedule-note"><span><strong>备注</strong><small>{draft.note.length}/40</small></span><input value={draft.note} maxLength={40} placeholder="默认使用首个场景名称" onChange={event => update({note:event.currentTarget.value})}/></label>
      <p className="product-muted">所选场景按顺序播放 {familySelected?1:draft.playCount ?? 1} 次后结束。</p>
      {!exact && <p className="schedule-local-note">可以先保存计划；允许「闹钟和提醒」后才能到点播放。</p>}
      <div className="schedule-dock"><button className="primary" disabled={!canSave} onClick={() => void save(draft,true)}>{busy ? '正在保存…' : '保存定时'}</button></div>
      {editingExisting && !!draft.nextAt && <button disabled={busy} onClick={() => void listeningNative.addToCalendar({at:draft.nextAt!,title:title(draft)}).catch(report)}>将已保存的下次熏听添加到手机日历</button>}
      {editingExisting && <button className="schedule-delete" disabled={busy} onClick={() => setConfirmDelete(true)}>删除定时</button>}
      {confirmDelete && <AppModal title="删除这条定时熏听？" className="starting-point-dialog" onClose={() => setConfirmDelete(false)} initialFocus="#keep-schedule">
        <p>只删除这条计划，不影响其他计划或课程。</p><div className="starting-point-actions"><button id="keep-schedule" onClick={() => setConfirmDelete(false)}>取消</button><button className="primary" onClick={() => void removePlan(draft.id)}>确认删除</button></div>
      </AppModal>}
    </div>}
    {draft && panel === 'count' && <div className="schedule-count">
      <TimeColumn label="播放次数" value={(draft.playCount ?? 1)-1} limit={10} offset={1} onChange={value => update({playCount:value+1})}/>
      <p className="product-muted">按顺序播放，到指定次数后停止。</p><div className="schedule-dock"><button className="primary" onClick={() => setPanel('editor')}>确定次数</button></div>
    </div>}
    {draft && panel === 'repeat' && <>
      <h2>常用重复</h2><div className="schedule-repeat">{repeatOptions.slice(0,4).map(([id,label]) => <label key={id}>
        <input name="repeat" type="radio" checked={repeatLabel(draft) === label} onChange={() => void setRepeat(id)}/><span>{label}</span>
      </label>)}</div>
      <h2>法定工作日与节假日</h2>
      <div className="schedule-repeat">{repeatOptions.slice(4,6).map(([id,label]) => <label key={id}>
        <input name="repeat" type="radio" checked={repeatLabel(draft) === label} disabled={!calendar?.granted} onChange={() => void setRepeat(id)}/><span>{label}</span>
      </label>)}</div>
      {!calendar?.granted && <p className="schedule-local-note">未授权手机日历，暂不能选择法定日期。其他重复方式不受影响。</p>}
      <button className="schedule-field schedule-calendar" onClick={() => void listeningNative.calendar({request:true}).then(state => { setCalendar(state); if (state.granted) setError(''); else report('请授权手机日历~'); }).catch(report)}>手机日历 <span>{calendar?.granted ? '已授权' : '授权读取'} ›</span></button>
      {calendar?.granted && <p>{calendar.names.length ? `可用日历：${calendar.names.join('、')}` : '手机没有可见日历。'}</p>}
      {calendar && !calendar.granted && <p>手机日历读取权限未开启。</p>}
      <h2 className="schedule-weekdays-title">自定义星期</h2>
      <div className="schedule-days" aria-label="按星期重复">{weekdays.map((day,i) => <button key={day} aria-pressed={draft.repeat === 'weekly' && draft.days.includes(i+1)} onClick={() => {
        const days = new Set(draft.repeat === 'weekly' ? draft.days : []);
        if (days.has(i+1)) days.delete(i+1); else days.add(i+1);
        update({repeat:'weekly',days:[...days].sort()});
      }}>{day}</button>)}</div>
      <p className="product-muted">法定日期按中国大陆 2026–2027 年放假调休安排执行。</p>
      <div className="schedule-dock"><button className="primary" disabled={draft.repeat === 'weekly' && !draft.days.length} onClick={() => setPanel('editor')}>确定重复</button></div>
    </>}
    {androidListening && !exact && permissionPrompt && <AppModal title="允许「闹钟和提醒」" className="starting-point-dialog" role="alertdialog" descriptionId="schedule-permission-description" initialFocus="#schedule-permission-later" onClose={() => setPermissionPrompt(false)}>
        <p id="schedule-permission-description">授予权限后，定时熏听才能在设定时间播放，锁屏时也能触发。你可以先保存计划，稍后再授权。</p>
        <div className="starting-point-actions">
          <button id="schedule-permission-later" onClick={() => setPermissionPrompt(false)}>稍后</button>
          <button className="primary" onClick={() => {
            setPermissionPrompt(false);
            void listeningNative.alarmPermission().catch(report);
          }}>去授权</button>
        </div>
    </AppModal>}
    {draft && pickerOpen && <ListeningScenePicker groups={groups} labels={index?.groups ?? {}} selected={draft.scenes}
      onConfirm={ids => { update({scenes:ids}); setPickerOpen(false); }} onCancel={() => setPickerOpen(false)}/>}
  </section>;
}
