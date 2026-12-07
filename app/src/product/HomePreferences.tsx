import { useState,useRef } from 'react';
import { AppModal } from './AppModal';
import themeOptions from './themeOptions.json';
import { useProductStore } from './store';

export const interestAges = ['0至未满2岁', '2至未满3岁', '3至未满4岁', '4至未满6岁', '6至未满9岁', '9至未满12岁', '12至未满15岁', '15至未满18岁', '18至22岁'];
export function StartingPointControl(){
 const prefs=useProductStore(s=>s.data.prefs);const [open,setOpen]=useState(false);const [age,setAge]=useState(prefs.age);const [interests,setInterests]=useState<string[]>([]);const [notice,setNotice]=useState('');const trigger=useRef<HTMLButtonElement>(null);
 return <><button ref={trigger} type="button" className="interest-age-entry" onClick={()=>{setAge(prefs.age);setInterests([...(prefs.interests??[])]);setNotice('');setOpen(true);}}>调整起点</button>{open&&<AppModal title="调整起点" className="starting-point-dialog" onClose={()=>setOpen(false)} initialFocus="#starting-point-age" restoreFocusRef={trigger}><p>按兴趣和年龄浏览内容，不代表英语能力测评。</p><form onSubmit={e=>{e.preventDefault();e.stopPropagation();if(useProductStore.getState().preferences({age,ageConfirmed:true,interests})){setOpen(false);}else setNotice('保存失败，原起点未更改，请重试。');}}><label htmlFor="starting-point-age">兴趣年龄</label><select id="starting-point-age" value={age} onChange={e=>setAge(e.target.value)}>{interestAges.map((label,i)=><option key={i} value={`A${String(i).padStart(2,'0')}`}>{label}</option>)}</select><fieldset><legend>感兴趣的主题</legend><p>不选具体主题时展示全部主题。</p><label><input type="checkbox" checked={!interests.length} onChange={()=>setInterests([])}/>全部主题</label>{Object.entries(themeOptions).map(([id,title])=><label key={id}><input type="checkbox" checked={interests.includes(id)} onChange={e=>setInterests(current=>e.target.checked?[...current,id]:current.filter(x=>x!==id))}/>{title}</label>)}</fieldset><p role="status">{notice}</p><div className="starting-point-actions"><button type="button" onClick={()=>setOpen(false)}>取消</button><button className="primary" type="submit">确定</button></div></form></AppModal>}</>;
}
export function HomeGuide() {
  const [step, setStep] = useState(() => { try { return localStorage.getItem('aienglish-home-guide-v2') === 'done' ? -1 : 0; } catch { return 0; } });
  const close = () => { try { localStorage.setItem('aienglish-home-guide-v2', 'done'); } catch { /* Still allow dismissal. */ } setStep(-1); };
  if (step < 0) return null;
  const steps = [{ title: '先看看免费场景', text: '首次打开会展示3至未满4岁的免费场景。也可以点调整起点，按兴趣和年龄浏览。' }, { title: '选择场景或玩法', text: '首页展开大场景选择内容；点底部学习可以选择玩法。' }, { title: '按自己的节奏学', text: '带着做由家长引导，点读让孩子自己点击，跟读会接续播放，自己读只在点句子时发声。底部导航随时可用。' }];
  return <section className="first-guide" aria-label="首次使用引导"><div><span className="first-guide-kicker">首次使用 · {step + 1}/3</span><h2>{steps[step]!.title}</h2><p>{steps[step]!.text}</p></div><div className="row"><button onClick={close}>跳过引导</button><button className="primary" onClick={() => step === 2 ? close() : setStep(step + 1)}>{step === 2 ? '完成引导' : '下一步'}</button></div></section>;
}
