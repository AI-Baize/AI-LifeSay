import { useEffect, useState } from 'react';
import type {RuntimeParentMedia, RuntimeSpecialty} from '../security/formalRuntimeSchema';
import { encryptedCourses, readEncryptedIndex } from '../security/courseVault';

export type FormalLine = { line_id: string; source_order: number; speaker_label: string; text_en: string; text_zh?: string; audio_asset: string; audio_enabled: boolean; after_audio_asset?:string; branch_variants?: { branch_id: string; line_id: string; text_en: string; text_zh?: string; audio_asset: string }[] };
export type FormalScene = { scene_id: string; title: string; category: string; category_title?: string; age_interest?: string[]; runtime_enabled: boolean; licensed_level_id?:string; segmented?: { packageId: string; frames: number; lines: number; search: string[]; profile?:string }; dialogue_lines: FormalLine[]; parent_media?:RuntimeParentMedia[]; specialty?:RuntimeSpecialty; choice_practice?:{options:{image:string;audio:string;continuation?:string[]}[]} };
export type EventFrame = { scene_id: string; event_frame_id: string; index: number; branch_id: string; line_ids: string[]; image: string; parent_select?:true; optional_choices?:true; next?:number|null; choices?:{label:string;target:number}[]; hold_after_audio_ms?:number };
export type WordCard = { asset_id: string; word_en: string; audio_asset?: string | null; source_scenes: string[]; image: string; reveal?:'parent_after_demo' };
export type ListeningKind = 'immersion' | 'rhyme' | 'story' | 'song';
export type ListeningProgram = { id: string; scene_id: string; kind: ListeningKind; title: string; audio_mode: string; source: string; family?: {adultOnly:boolean;stage:string;transcript:{en:string;zh:string;audio?:string;prop?:string;image?:string;startMs?:number}[];cover?:string;guide?:string;activityId?:string}; lines: { id: string; text: string; audio_asset?: string; familyAudio?: string; translation?: string }[] };
export type CourseIndex = { revision_id: string; runtime_gate: { runtime_enabled: boolean; scope?: string }; groups: Record<string, string>; scenes: FormalScene[]; event_frames: EventFrame[]; word_cards: WordCard[]; listening_programs?: ListeningProgram[]; listening_availability?: { song?: { available: boolean; reason: string } }; unavailableLicensedScenes?: string[]; unavailableLicensedLevels?: string[] };
export const courseAssetBase = `${import.meta.env.BASE_URL}course-package/`;
export const formalPackageBase = `${courseAssetBase}formal-v1.1/`;

export function isAcceptance1128Label(value:string|undefined){
 const label=(value??'').normalize('NFKC').replace(/[\s_\-—·]/gu,'');
 return label.includes('1128')&&label.includes('验收');
}
export function withoutAcceptance1128(index:CourseIndex):CourseIndex{
 const excluded=new Set(index.scenes.filter(s=>[s.title,s.category_title??index.groups[s.category]].some(isAcceptance1128Label)).map(s=>s.scene_id));
 if(!excluded.size&&!Object.values(index.groups).some(isAcceptance1128Label))return index;
 const scenes=index.scenes.filter(s=>!excluded.has(s.scene_id));
 const groups=Object.fromEntries(Object.entries(index.groups).filter(([key,title])=>!isAcceptance1128Label(title)||scenes.some(s=>s.category===key)).map(([key,title])=>[key,isAcceptance1128Label(title)?scenes.find(s=>s.category===key)?.category_title??key:title]));
 return {...index,groups,scenes,event_frames:index.event_frames.filter(f=>!excluded.has(f.scene_id)),word_cards:index.word_cards.flatMap(c=>{const source_scenes=c.source_scenes.filter(id=>!excluded.has(id));return source_scenes.length?[{...c,source_scenes}]:[];}),listening_programs:index.listening_programs?.filter(p=>!excluded.has(p.scene_id)&&!isAcceptance1128Label(p.title))??[]};
}
let baseIndex: Promise<CourseIndex> | undefined;
const loadedIndexes = new Map<string, Promise<CourseIndex>>();
const snapshots = new Map<string, CourseIndex>();
let indexGeneration=0;
let builtinIds: Set<string> | undefined;
function currentKey(sceneId?:string):string|undefined {
 if (!builtinIds) return undefined;
 return sceneId && !builtinIds.has(sceneId) ? sceneId : '';
}
function snapshot(sceneId?:string):CourseIndex|undefined {
 const key=currentKey(sceneId);return key===undefined ? undefined : snapshots.get(key);
}
if(typeof window!=='undefined')window.addEventListener('lifesay-resources-changed', () => {
  indexGeneration++; builtinIds=undefined; loadedIndexes.clear(); snapshots.clear();
  if (encryptedCourses) baseIndex = undefined;
});

export async function loadIndex(sceneId?: string) {
  baseIndex ??= (encryptedCourses ? readEncryptedIndex<CourseIndex>() : fetch(`${formalPackageBase}learning-index.json`).then(response => {
    if (!response.ok) throw Error('Course package unavailable');
    return response.json() as Promise<CourseIndex>;
  }));
  const source = baseIndex;
  const generation=indexGeneration;
  let base: CourseIndex;
  try { base = await source; } catch (error) { if (baseIndex === source) baseIndex = undefined; throw error; }
  if (source !== baseIndex || generation!==indexGeneration) return loadIndex(sceneId);
  builtinIds=new Set(base.scenes.map(scene=>scene.scene_id));
  const key = sceneId && !base.scenes.some(scene => scene.scene_id === sceneId) ? sceneId : '';
  const existing = loadedIndexes.get(key);
  if (existing) return existing;
  const pending = source.then(base => {
    const first=base.event_frames.find(frame=>frame.event_frame_id==='SC-C01-004-E01');
    if(!first)return base;
    return {...base,event_frames:base.event_frames.filter(frame=>!(frame.scene_id==='SC-C01-004'&&frame.branch_id===first.branch_id&&['SC-C01-004-E02','SC-C01-004-E03'].includes(frame.event_frame_id)&&frame.line_ids.length===1&&frame.line_ids[0]==='SC-C01-004-L001'))};
  }).then(async base => import.meta.env.MODE === 'release-prep'
    ? (await import('../security/licensedSceneIndex')).mergeLicensedScenes(base, key || undefined)
    : base).then(async base => (await import('../security/freeR17Music')).withFreeR17Music(base)).then(withoutAcceptance1128).catch(error => {
    if (baseIndex === source) baseIndex = undefined;
    if (loadedIndexes.get(key) === pending) loadedIndexes.delete(key);
    throw error;
  });
  loadedIndexes.set(key, pending);
  void pending.then(value=>{if(generation===indexGeneration && loadedIndexes.get(key)===pending) snapshots.set(key,value);},()=>{});
  if (loadedIndexes.size > 9) {
    const oldestScene = [...loadedIndexes.keys()].find(id => id && id !== key);
    if (oldestScene) {loadedIndexes.delete(oldestScene);snapshots.delete(oldestScene);}
  }
  return pending;
}

export function useCourseIndex(activeSceneId?: string) {
  const [state, setState] = useState<{scene?:string; generation:number; index:CourseIndex}|null>(null);
  const index=snapshot(activeSceneId) ?? (state && state.generation===indexGeneration && state.scene===activeSceneId ? state.index : null);
  const [error, setError] = useState('');
  const [catalogNotice,setCatalogNotice]=useState('');
  useEffect(() => {
    let alive = true;let generation=0;
    const refresh=async()=>{
      const ticket=++generation;
      try{const next=await loadIndex(activeSceneId);if(alive&&ticket===generation){setState({...(activeSceneId ? {scene:activeSceneId}:{}),generation:indexGeneration,index:next});setError('');setCatalogNotice(next.unavailableLicensedLevels?.length || next.unavailableLicensedScenes?.length ? '部分授权课程暂未载入，请检查对应资源包。' : '');}}
      catch(error){if(alive&&ticket===generation)setError(encryptedCourses && error instanceof Error ? error.message : '课程暂时无法读取，请刷新页面重试。');}
    };
    void refresh();
    const invalidate=()=>{setState(null);void refresh();};
    window.addEventListener('lifesay-resources-changed',invalidate);
    return () => { alive = false;window.removeEventListener('lifesay-resources-changed',invalidate); };
  }, [activeSceneId]);
  return { index, error,catalogNotice };
}

