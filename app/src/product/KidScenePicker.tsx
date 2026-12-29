import {useState} from 'react';
import {AppModal} from './AppModal';
import {CourseImage} from '../security/CourseImage';
import {courseAssetBase,type CourseIndex,type FormalScene} from './formalCourseData';
import {kidSceneCover,kidQueue} from './kidReading';

function SceneThumb({scene,index}:{scene:FormalScene;index:CourseIndex}) {
 const src=kidSceneCover(scene,index.event_frames);
 return <span className="kid-option-art">{src?<CourseImage variant="thumbnail" loading="lazy" src={courseAssetBase+src} alt=""/>:<span className="kid-no-art">暂无封面</span>}</span>;
}
export function KidScenePicker({groups,index,selected,onConfirm,onCancel}:{groups:Map<string,FormalScene[]>;index:CourseIndex;selected:string[];onConfirm:(ids:string[])=>void;onCancel:()=>void}){
 const [draft,setDraft]=useState(selected);const [filter,setFilter]=useState('');const [view,setView]=useState<'common'|'all'|'picked'>('common');
 const [activeKey,setActiveKey]=useState<string|null>(null);const [groupDraft,setGroupDraft]=useState<string[]>([]);
 const count=kidQueue(groups,draft).length;const query=filter.trim().toLowerCase();
 const rows=[...groups].map(([key,scenes])=>({key,scenes,title:scenes[0]?.category_title??index.groups[scenes[0]?.category??'']??'其他场景'})).filter(g=>view!=='picked'||g.scenes.some(s=>draft.includes(s.scene_id)));
 const visible=rows.filter(g=>!query||g.title.toLowerCase().includes(query)||g.scenes.some(s=>s.title.toLowerCase().includes(query)));
 const active=rows.find(g=>g.key===activeKey);
 const matches=(g:typeof rows[number])=>g.scenes.filter(s=>(view!=='picked'||draft.includes(s.scene_id))&&(!query||g.title.toLowerCase().includes(query)||s.title.toLowerCase().includes(query)));
 const openGroup=(key:string)=>{setGroupDraft([...draft]);setActiveKey(key);};
 const closeGroup=()=>setActiveKey(null);
 const applyGroup=()=>{setDraft(groupDraft);closeGroup();};
 const scenes=active?matches(active):[];
 const selectedHere=scenes.filter(s=>groupDraft.includes(s.scene_id)).length;
 return <><AppModal className="kid-picker" title="选择场景" titleClassName="kid-picker-title" onClose={onCancel}>
 <button className="ux-learning-back" onClick={onCancel}>‹ 返回</button>
 <input type="search" aria-label="搜索主题或场景" placeholder="搜索主题或场景" value={filter} onChange={e=>setFilter(e.currentTarget.value)}/>
 <div className="kid-mode-row"><button className={view==='common'?'primary':''} aria-pressed={view==='common'} onClick={()=>setView('common')}>常用</button><button className={view==='all'?'primary':''} aria-pressed={view==='all'} onClick={()=>setView('all')}>全部主题</button><button className={view==='picked'?'primary':''} aria-pressed={view==='picked'} onClick={()=>setView('picked')}>已选 {count}</button></div>
 <h3>推荐选 1–3 个</h3><div className="kid-picker-grid">{(view==='common'&&!query?visible.slice(0,2):visible).map(g=><button key={g.key} className="kid-theme" aria-haspopup="dialog" onClick={()=>openGroup(g.key)}><SceneThumb scene={g.scenes[0]!} index={index}/><strong>{g.title}</strong><small>{g.scenes.length} 场{g.scenes.some(s=>draft.includes(s.scene_id))?' · 已选 '+g.scenes.filter(s=>draft.includes(s.scene_id)).length:''}</small></button>)}</div>
 {!visible.length&&<p role="status">没有匹配场景。</p>}
 <div className="kid-start"><span role="status">已选 {count} 个小场景</span><button className="primary" disabled={!count} onClick={()=>onConfirm(kidQueue(groups,draft).map(e=>e.scene.scene_id))}>确认选择</button></div></AppModal>
 {active&&<AppModal className="kid-scene-dialog" title={active.title+' · 选择小场景'} onClose={closeGroup}>
 <p className="kid-dialog-summary" role="status">已选 {selectedHere}/{scenes.length} 个小场景</p>
 <div className="kid-scene-options">
 {view!=='picked'&&<label className="kid-option kid-select-all"><span>{query?'全部匹配小场景':'全部小场景'}</span><input type="checkbox" checked={scenes.length>0&&scenes.every(sc=>groupDraft.includes(sc.scene_id))} onChange={e=>{const checked=e.currentTarget.checked,ids=scenes.map(sc=>sc.scene_id);setGroupDraft(v=>checked?[...new Set([...v,...ids])]:v.filter(id=>!ids.includes(id)));}}/></label>}
 {scenes.map(scene=><label className="kid-option" key={scene.scene_id}><SceneThumb scene={scene} index={index}/><span className="kid-option-title">{scene.title}</span><input type="checkbox" checked={groupDraft.includes(scene.scene_id)} onChange={e=>{const checked=e.currentTarget.checked;setGroupDraft(v=>checked?[...new Set([...v,scene.scene_id])]:v.filter(id=>id!==scene.scene_id));}}/></label>)}
 </div><div className="kid-scene-actions"><button onClick={closeGroup}>取消</button><button className="primary" onClick={applyGroup}>完成选择</button></div></AppModal>}
 </>
}
