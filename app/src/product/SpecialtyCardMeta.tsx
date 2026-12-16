import {useEffect,useRef,useState} from 'react';
import type {FormalScene} from './formalCourseData';
import {summarizeSpecialty,type SpecialtyStats} from './specialtyStats';

export function SpecialtyCardMeta({scene}:{scene:FormalScene}) {
 const node=useRef<HTMLSpanElement>(null);
 const [visible,setVisible]=useState(false);
 const [generation,setGeneration]=useState(0);
 const [loaded,setLoaded]=useState<{generation:number; stats:SpecialtyStats|null}>();
 const packageId=scene.segmented?.packageId;
 const sceneId=scene.scene_id;
 useEffect(()=>{
  if(scene.specialty || !packageId || !node.current)return;
  if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}
  },{rootMargin:'100px'});
  observer.observe(node.current);
  return ()=>observer.disconnect();
 },[scene.specialty,packageId]);
 useEffect(()=>{
  const refresh=()=>setGeneration(i=>i+1);
  window.addEventListener('lifesay-resources-changed',refresh);
  return ()=>window.removeEventListener('lifesay-resources-changed',refresh);
 },[]);
 useEffect(()=>{
  if(!visible||!packageId||scene.specialty)return;
  let live=true;
  void import('../security/formalLevelImport').then(m=>m.openFormalScene(packageId,sceneId))
   .then(opened=>{if(live)setLoaded({generation,stats:opened.specialty ? summarizeSpecialty(opened.specialty) : null});})
   .catch(()=>{if(live)setLoaded({generation,stats:null});});
  return ()=>{live=false;};
 },[visible,packageId,sceneId,generation,scene.specialty]);
 const stats=scene.specialty ? summarizeSpecialty(scene.specialty) : loaded?.generation===generation ? loaded.stats : null;
 const kind=scene.specialty?.kind==='decoding'||scene.licensed_level_id==='SP.DECODING' ? '拼读专项' : '阅读专项';
 return <span ref={node} className="formal-card-meta">{stats
  ? <>{stats.pages}页 · {stats.images}张图 · {stats.sentences}句</>
  : kind}</span>;
}
