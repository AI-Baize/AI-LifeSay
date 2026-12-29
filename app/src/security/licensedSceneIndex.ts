import {diagnosticSpan,diagnosticCount,diagnosticMark} from '../product/performanceDiagnostics';
import { Capacitor } from '@capacitor/core';
import { listFormalLevels, openFormalCatalog, openFormalRuntime, openFormalScene } from './formalLevelImport';
import legacy from './legacySceneCatalog.json';
import { validateRuntimeScenes, type RuntimeFrame, type RuntimeScene } from './formalRuntimeSchema';
import { listeningMainline } from './listeningMainline';
import type { CourseIndex, FormalScene, EventFrame, ListeningProgram } from '../product/formalCourseData';

const mediaReference = (packageId: string, path: string) => `__licensed/${encodeURIComponent(packageId)}/${path}`;
const isSpecialtyProgram = (levelId?: string) => /^(?:SP\.READALOUD|SP\.DECODING)$/.test(levelId ?? '');

function sceneContent(packageId: string, sceneId: string, pages: RuntimeFrame[], indexes: number[]) {
 const lines: FormalScene['dialogue_lines'] = [];
 const frames: EventFrame[] = [];
 for (const [position, frameIndex] of indexes.entries()) {
  const frame = pages[frameIndex]!;
  const ids = frame.lines.map((line, i) => {
   const id = `${sceneId}-F${frameIndex}-L${i}`;
   lines.push({line_id:id,source_order:lines.length+1,speaker_label:line.speaker,text_en:line.text_en,text_zh:line.text_zh,audio_asset:mediaReference(packageId,line.audio),audio_enabled:true,...(line.after_audio?{after_audio_asset:mediaReference(packageId,line.after_audio)}:{})});
   return id;
  });
  frames.push({scene_id:sceneId,event_frame_id:`${sceneId}-F${frameIndex}`,index:position+1,branch_id:'common',line_ids:ids,...(frame.parent_select ? {parent_select:true as const} : {}),...(frame.optional_choices ? {optional_choices:true as const} : {}),...(frame.next !== undefined ? {next:frame.next} : {}),...(frame.choices ? {choices:frame.choices} : {}),...(frame.hold_after_audio_ms ? {hold_after_audio_ms:frame.hold_after_audio_ms} : {}),image:frame.image ? `formal-v1.1/${mediaReference(packageId,frame.image)}` : ''});
 }
 return {lines, frames};
}

export async function loadSegmentedListening(scene: FormalScene): Promise<ListeningProgram['lines']> {
 if (!scene.segmented) throw Error('没有找到分场景课程');
 const opened = await openFormalScene(scene.segmented.packageId, scene.scene_id);
 // These two signed kindergarten scenes have a complete, recording-only
 // first path. Keep the existing boundaries for other interactive lessons.
 const hasPassiveDefault = scene.category === 'T07' && (scene.scene_id === 'D13' || scene.scene_id === 'D21');
 const indexes = scene.segmented.profile === 'lifesay-runtime-v3' ? listeningMainline(opened.frames, hasPassiveDefault) : opened.frames.map((_, position) => position);
 if(opened.specialty||opened.choice_practice)return [];
 return sceneContent(scene.segmented.packageId, scene.scene_id, opened.frames, indexes).lines
  .map(line => ({id:line.line_id,text:line.text_en,audio_asset:line.audio_asset,...(line.text_zh ? {translation:line.text_zh} : {})}));
}

export async function mergeLicensedScenes(base: CourseIndex, activeSceneId?: string): Promise<CourseIndex> {
 if (!Capacitor.isNativePlatform()) return base;
 const listTime=diagnosticSpan('list_levels');
 let listed:Awaited<ReturnType<typeof listFormalLevels>>;try{listed=await listFormalLevels();listTime();}catch(e){listTime(false);throw e;}
 const traversalTime=diagnosticSpan('traversal');
 const rows = listed.filter(row => row.authorized).sort((a,b) => b.version.localeCompare(a.version,undefined,{numeric:true}));
 const scenes = [...base.scenes], frames = [...base.event_frames], programs = [...(base.listening_programs ?? [])], wordCards = [...base.word_cards];
 const groups = {...base.groups}, seen = new Set(scenes.map(scene => scene.scene_id));
 const unavailableLicensedLevels: string[] = [], unavailableLicensedScenes: string[] = [];
 const add = (scene: FormalScene, categoryTitle: string, pages: EventFrame[]) => {
  if (seen.has(scene.scene_id)) return;
  // Preserve the authenticated theme name with its scene; different packages may reuse a category code.
  scene.category_title = categoryTitle;
  seen.add(scene.scene_id);
  groups[scene.category] = categoryTitle;
  scenes.push(scene);
  frames.push(...pages);
  if (!isSpecialtyProgram(scene.licensed_level_id) && scene.scene_id !== 'D14') programs.push({id:`${scene.scene_id}-immersion`,scene_id:scene.scene_id,kind:'immersion',title:scene.title,audio_mode:'recorded_dialogue',source:'authorized_runtime_mainline',lines:scene.segmented ? [] : scene.dialogue_lines.map(line=>({id:line.line_id,text:line.text_en,audio_asset:line.audio_asset,...(line.text_zh ? {translation:line.text_zh} : {})}))});
 };
 // A supplement can add scenes to a level without replacing its previously
 // licensed scenes. The newest authorized definition still wins per scene ID.
 for (const row of rows) {
  diagnosticCount('rows');
  // The separate text-first format cannot become a classic scene.
  if(row.profile==='lifesay-runtime-controlled-reader-v1'||row.profile==='lifesay-runtime-adult-lessons-v1') continue;
  try {
   if (row.profile === 'lifesay-runtime-v2' || row.profile === 'lifesay-runtime-v3') {
    diagnosticCount('catalogs');
    for (const entry of await openFormalCatalog(row.id)) {
     if (seen.has(entry.scene_id)) continue;
     const scene: FormalScene = {scene_id:entry.scene_id,title:entry.title,category:entry.category,runtime_enabled:true,licensed_level_id:row.level,
      segmented:{packageId:row.id,frames:entry.frame_count,lines:entry.line_count,search:entry.search,profile:row.profile},dialogue_lines:[]};
     let pages: EventFrame[] = [{scene_id:entry.scene_id,event_frame_id:`${entry.scene_id}-cover`,index:1,branch_id:'common',line_ids:[],image:`formal-v1.1/${mediaReference(row.id,entry.cover)}`}];
     if (activeSceneId === entry.scene_id) {
      try {
       const sceneTime=diagnosticSpan('open_scene');
       let opened:Awaited<ReturnType<typeof openFormalScene>>;try{opened=await openFormalScene(row.id,entry.scene_id);sceneTime();}catch(e){sceneTime(false);throw e;}
       const content = sceneContent(row.id, entry.scene_id, opened.frames, opened.frames.map((_, i) => i));
       scene.dialogue_lines = content.lines;
       if(opened.specialty)scene.specialty={...opened.specialty,pages:opened.specialty.pages.map(page=>({...page,...(page.image?{image:`formal-v1.1/${mediaReference(row.id,page.image)}`} : {}),...(page.feedback_image?{feedback_image:`formal-v1.1/${mediaReference(row.id,page.feedback_image)}`} : {}),prompts:page.prompts.map(line=>({...line,audio:mediaReference(row.id,line.audio)})),feedback:page.feedback.map(line=>({...line,audio:mediaReference(row.id,line.audio)}))}))};
       if(entry.scene_id==='D14' && opened.choice_practice)scene.choice_practice={options:opened.choice_practice.options.map(o=>{
        const index=opened.frames.findIndex(frame=>frame.lines.some(line=>line.audio===o.audio));
        const subsequent:string[]=[]; const visited=new Set<number>();let cursor:number|null=index;
        while(cursor!==null&&cursor>=0&&cursor<opened.frames.length&&!visited.has(cursor)){
          visited.add(cursor);const frame:RuntimeFrame=opened.frames[cursor]!;
          const start=cursor===index?frame.lines.findIndex(line=>line.audio===o.audio)+1:0;
          subsequent.push(...frame.lines.slice(start).map(line=>mediaReference(row.id,line.audio)));
          cursor=typeof frame.next==='number'?frame.next:null;
        }
        return {image:`formal-v1.1/${mediaReference(row.id,o.image)}`,audio:mediaReference(row.id,o.audio),continuation:subsequent};
       })};
       scene.parent_media=opened.parent_media.map(item=>({...item,pages:item.pages.map(page=>({...page,...(page.image?{image:`formal-v1.1/${mediaReference(row.id,page.image)}`} : {}),audio:mediaReference(row.id,page.audio)}))}));
       pages = content.frames;
       wordCards.push(...opened.word_cards.map(card=>({asset_id:card.id,word_en:card.word_en,source_scenes:[entry.scene_id],image:`formal-v1.1/${mediaReference(row.id,card.image)}`,audio_asset:mediaReference(row.id,card.audio),reveal:card.reveal})));
      } catch { unavailableLicensedScenes.push(entry.scene_id); continue; }
     }
     add(scene, entry.category_title, pages);
    }
   } else {
    diagnosticCount('legacy_runtime');const opened = await openFormalRuntime(row.id);
    const definitions = opened.lesson.scenes ?? (legacy as Record<string, RuntimeScene[]>)[row.id.split(':')[1]!];
    for (const entry of validateRuntimeScenes(definitions, opened.lesson.frames.length)) {
     const content = sceneContent(row.id, entry.scene_id, opened.lesson.frames, entry.frame_indexes);
     add({scene_id:entry.scene_id,title:entry.title,category:entry.category,runtime_enabled:true,licensed_level_id:row.level,dialogue_lines:content.lines},entry.category_title,content.frames);
    }
   }
  } catch { unavailableLicensedLevels.push(row.level); }
 }
 traversalTime();diagnosticMark('traversal_counts');
 return {...base,groups,scenes,event_frames:frames,word_cards:wordCards,listening_programs:programs,unavailableLicensedScenes,unavailableLicensedLevels};
}

