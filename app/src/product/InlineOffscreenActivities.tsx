import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Link,useLocation,useSearchParams} from 'react-router-dom';
import {familyAssetUrl,familyStages,getFamilyStage,isAdultOnly,loadFamilyCatalog,type FamilyCatalog} from './offscreenFamilyCatalog';

export function InlineOffscreenActivities() {
  const location=useLocation();
  const [query,setQuery]=useSearchParams();
  const stage=getFamilyStage(query.get('familyAge'));
  const [catalog,setCatalog]=useState<FamilyCatalog|null>(null);
  const [error,setError]=useState(false),[attempt,retry]=useState(0);
  const root=useRef<HTMLElement>(null);
  useEffect(()=>{let active=true;setError(false);loadFamilyCatalog().then(c=>{if(active)setCatalog(c);}).catch(()=>{if(active)setError(true);});return()=>{active=false;};},[attempt]);
  const from=(location.state as {offscreenCard?: string}|null)?.offscreenCard;
  useLayoutEffect(()=>{if(!from||!catalog)return;const frame=requestAnimationFrame(()=>{const card=document.getElementById('inline-family-'+from);card?.scrollIntoView({block:'center'});card?.focus({preventScroll:true});}); return ()=>cancelAnimationFrame(frame);},[catalog,from]);
  const choose=(id:string)=>setQuery(cur=>{const n=new URLSearchParams(cur); n.set('familyAge',id);return n;},{replace:true,preventScrollReset:true});
  const lessons=stage?catalog?.lessons.filter(l=>l.stage===stage)??[]:[];
  return <section className="ux-v34-family" ref={root} aria-labelledby="v34-offscreen-title">
    <div className="ux-v34-section-heading"><h3 id="v34-offscreen-title">离屏活动</h3><span className="offscreen-badge">免费 · 未满 3 岁</span></div>
    <p>先选月龄。家长看完做法，关屏后一起玩。</p>
    <div role="group" aria-label="活动月龄" className="ux-v34-family-ages">{familyStages.map(s=><button type="button" key={s.id} aria-pressed={stage===s.id} onClick={()=>choose(s.id)}>{s.age}</button>)}</div>
    {error?<p role="alert">活动暂时无法读取。 <button type="button" onClick={()=>retry(n=>n+1)}>重试</button></p>:!catalog?<p role="status">正在读取离屏活动…</p>:
      stage?<><p className="ux-v34-family-note">{isAdultOnly(stage)?'仅家长预习：先看做法或听示范，不给孩子播放。':'家长在场：按需短听一次，开始活动后关屏。'}</p>{!lessons.length&&<p role="status">这个月龄暂无活动。</p>}
        <div className="ux-v34-family-list">{lessons.map(lesson=><Link id={'inline-family-'+lesson.id} className="ux-v34-family-card" key={lesson.id} to={'/learn/offscreen/'+lesson.id+'?'+new URLSearchParams({age:stage,origin:'ways',inline:'1'})} state={{offscreenCard:lesson.id, offscreenListSearch:location.search}}>
          {(lesson.image ?? lesson.word?.image)&&<img src={familyAssetUrl((lesson.image ?? lesson.word?.image)!)} alt="" loading="lazy"/>}<strong>{lesson.title}</strong><span>{lesson.setup}</span>
        </Link>)}</div></>:<p className="ux-v34-family-note">选择月龄后，在这里查看活动卡。</p>}
  </section>;
}

