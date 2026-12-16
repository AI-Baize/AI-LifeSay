import {useCourseIndex,type CourseIndex,type FormalScene,type EventFrame} from './formalCourseData';
import type {FormalPosition,LearningRecord} from './learningHistory';
import {inHistoryWindow} from './learningHistory';
import {defaultSceneRoute} from './sceneRoute';

export function sceneVersion(index:CourseIndex,scene:FormalScene) {
 const reference=scene.dialogue_lines.find(x=>x.audio_asset.includes('__licensed/'))?.audio_asset ??
   index.event_frames.find(x=>x.scene_id===scene.scene_id&&x.image.includes('__licensed/'))?.image;
 return scene.segmented?.packageId ?? reference?.match(/__licensed\/([^/]+)\//)?.[1] ?? (scene.licensed_level_id ? undefined : index.revision_id);
}
export function sceneFrames(index:CourseIndex|undefined|null,sceneId:string,branch:string|null,graph:boolean) {
 const all=index?.event_frames.filter(f=>f.scene_id===sceneId).sort((a,b)=>a.index-b.index)??[];
 const branches=[...new Set(all.map(f=>f.branch_id).filter(id=>!['common-close','common-end'].includes(id)))];
 const active=branch&&branches.includes(branch)?branch:branches.find(id=>id!=='common')??branches[0]??'common';
 const frames=defaultSceneRoute(graph||branches.every(id=>id==='common')?all:all.filter(f=>['common',active,'common-close','common-end'].includes(f.branch_id)),graph);
 return {frames,active};
}
export function formalOffset(saved:FormalPosition,index:CourseIndex,scene:FormalScene,frames?:EventFrame[]) {
 if(!index.runtime_gate.runtime_enabled || !scene.runtime_enabled || scene.scene_id!==saved.sceneId || sceneVersion(index,scene)!==saved.version)return -1;
 if(saved.slot==='specialty')return scene.specialty?.pages[saved.page] ? saved.page : -1;
 if(scene.specialty||scene.choice_practice||scene.scene_id==='D14')return -1;
 return (frames??sceneFrames(index,scene.scene_id,saved.branch,scene.segmented?.profile==='lifesay-runtime-v3').frames).findIndex(f=>f.event_frame_id===saved.frameId&&!f.parent_select);
}
export function useVerifiedFormalResume(candidate:LearningRecord|undefined) {
 const saved=candidate?.formal;const {index,error}=useCourseIndex(saved?.sceneId);
 if(!saved||!candidate||!index||error||!inHistoryWindow(candidate.at)||candidate.done)return undefined;
 const scene=index.scenes.find(s=>s.scene_id===saved.sceneId);
 return scene&&formalOffset(saved,index,scene)>=0?candidate:undefined;
}
export function formalResumeUrl(record:LearningRecord,from:'home'|'history') {
 return '/courses/'+encodeURIComponent(record.formal!.sceneId)+'?'+new URLSearchParams({origin:from,resume:record.id});
}

