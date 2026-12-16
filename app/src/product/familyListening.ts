import {useEffect,useMemo,useState} from 'react';
import type {CourseIndex, FormalScene, ListeningProgram} from './formalCourseData';
import {familyStages,isAdultOnly,loadFamilyCatalog,type FamilyCatalog} from './offscreenFamilyCatalog';

export const familyListeningId=(id:string)=>'FAMILY-LISTEN-'+id;
export function mergeFamilyListening(index:CourseIndex,catalog:FamilyCatalog,scheduled=false):CourseIndex {
  const entries=[
    ...catalog.lessons.map(entry=>({entry,kind:'immersion' as const,transcript:entry.lines,cover:entry.image ?? entry.word?.image,guide:entry.action,activityId:entry.id})),
    ...catalog.music.map(entry=>({entry,kind:'rhyme' as const,transcript:entry.lyricsEn.map((en,i)=>({en,zh:entry.lyricsZh[i]!})),cover:entry.image,guide:entry.how,activityId:undefined})),
    ...catalog.stories.map(entry=>({entry,kind:'story' as const,transcript:entry.pages,cover:entry.image,guide:[entry.how,entry.setup].filter(Boolean).join(" "),activityId:undefined})),
  ];
  const scenes:FormalScene[]=[];
  const programs:ListeningProgram[]=[];
  const groups={...index.groups};
  const occupied=new Set([...index.scenes.map(s=>s.scene_id),...(index.listening_programs??[]).map(p=>p.scene_id)]);
  for(const {entry,kind,transcript,cover,guide,activityId} of entries) {
    const adultOnly=isAdultOnly(entry.stage);
    if(scheduled&&(kind!=='immersion'||adultOnly))continue;
    const id=familyListeningId(entry.id);
    if(occupied.has(id))continue;
    occupied.add(id);
    const stage=familyStages.find(stage=>stage.id===entry.stage)!;
    const category='FAMILY-LISTEN-'+stage.id;
    const category_title='亲子 · '+stage.age;
    groups[category]=category_title;
    scenes.push({scene_id:id,title:entry.title,category,category_title,runtime_enabled:true,dialogue_lines:[]});
    programs.push({id,scene_id:id,title:entry.title,kind,source:'family_listening',audio_mode:'family_recording',
      family:{adultOnly,stage:stage.age,transcript,guide,...(activityId?{activityId}:{}),...(cover?{cover}:{})},
      lines:[{id:id+'-full',text:transcript.map(line=>line.en).join(' '),familyAudio:entry.audio}]});
  }
  return {...index,groups,scenes:[...index.scenes,...scenes],listening_programs:[...(index.listening_programs??[]),...programs]};
}

export function useFamilyListening(index:CourseIndex|null,scheduled=false) {
  const [family,setFamily]=useState<FamilyCatalog>();
  useEffect(()=>{
    let alive=true;
    loadFamilyCatalog().then(value=>{if(alive)setFamily(value);}).catch(()=>{});
    return ()=>{alive=false;};
  },[]);
  return useMemo(()=>index&&family?mergeFamilyListening(index,family,scheduled):index,[index,family,scheduled]);
}
