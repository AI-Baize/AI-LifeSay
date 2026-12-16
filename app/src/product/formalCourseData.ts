import { useEffect, useState } from 'react';
import type {RuntimeParentMedia, RuntimeSpecialty} from '../security/formalRuntimeSchema';
import { encryptedCourses, readEncryptedIndex } from '../security/courseVault';

export type FormalLine = { line_id: string; source_order: number; speaker_label: string; text_en: string; text_zh?: string; audio_asset: string; audio_enabled: boolean; after_audio_asset?:string; branch_variants?: { branch_id: string; line_id: string; text_en: string; text_zh?: string; audio_asset: string }[] };
export type FormalScene = { scene_id: string; title: string; category: string; category_title?: string; age_interest?: string[]; runtime_enabled: boolean; licensed_level_id?:string; segmented?: { packageId: string; frames: number; lines: number; search: string[]; profile?:string }; dialogue_lines: FormalLine[]; parent_media?:RuntimeParentMedia[]; specialty?:RuntimeSpecialty; choice_practice?:{options:{image:string;audio:string}[]} };
export type EventFrame = { scene_id: string; event_frame_id: string; index: number; branch_id: string; line_ids: string[]; image: string; parent_select?:true; optional_choices?:true; next?:number|null; choices?:{label:string;target:number}[]; hold_after_audio_ms?:number };
export type WordCard = { asset_id: string; word_en: string; audio_asset?: string | null; source_scenes: string[]; image: string; reveal?:'parent_after_demo' };
export type ListeningKind = 'immersion' | 'rhyme' | 'story' | 'song';
export type ListeningProgram = { id: string; scene_id: string; kind: ListeningKind; title: string; audio_mode: string; source: string; family?: {adultOnly:boolean;stage:string;transcript:{en:string;zh:string;audio?:string;prop?:string;image?:string;startMs?:number}[];cover?:string;guide?:string;activityId?:string}; lines: { id: string; text: string; audio_asset?: string; familyAudio?: string; translation?: string }[] };
export type CourseIndex = { revision_id: string; runtime_gate: { runtime_enabled: boolean; scope?: string }; groups: Record<string, string>; scenes: FormalScene[]; event_frames: EventFrame[]; word_cards: WordCard[]; listening_programs?: ListeningProgram[]; listening_availability?: { song?: { available: boolean; reason: string } }; unavailableLicensedScenes?: string[]; unavailableLicensedLevels?: string[] };
export const courseAssetBase = `${import.meta.env.BASE_URL}course-package/`;
export const formalPackageBase = `${courseAssetBase}formal-v1.1/`;

let baseIndex: Promise<CourseIndex> | undefined;
const loadedIndexes = new Map<string, Promise<CourseIndex>>();
if(typeof window!=='undefined')window.addEventListener('lifesay-resources-changed', () => {
  loadedIndexes.clear();
  if (encryptedCourses) baseIndex = undefined;
});

function loadIndex(sceneId?: string) {
  const key = sceneId ?? '';
  const existing = loadedIndexes.get(key);
  if (existing) return existing;
  baseIndex ??= (encryptedCourses ? readEncryptedIndex<CourseIndex>() : fetch(`${formalPackageBase}learning-index.json`).then(response => {
    if (!response.ok) throw Error('Course package unavailable');
    return response.json() as Promise<CourseIndex>;
  }));
  const source = baseIndex;
  const pending = source.then(base => {
    const first=base.event_frames.find(frame=>frame.event_frame_id==='SC-C01-004-E01');
    if(!first)return base;
    return {...base,event_frames:base.event_frames.filter(frame=>!(frame.scene_id==='SC-C01-004'&&frame.branch_id===first.branch_id&&['SC-C01-004-E02','SC-C01-004-E03'].includes(frame.event_frame_id)&&frame.line_ids.length===1&&frame.line_ids[0]==='SC-C01-004-L001'))};
  }).then(async base => import.meta.env.MODE === 'release-prep'
    ? (await import('../security/licensedSceneIndex')).mergeLicensedScenes(base, sceneId)
    : base).catch(error => {
    if (baseIndex === source) baseIndex = undefined;
    if (loadedIndexes.get(key) === pending) loadedIndexes.delete(key);
    throw error;
  });
  loadedIndexes.set(key, pending);
  if (loadedIndexes.size > 9) {
    const oldestScene = [...loadedIndexes.keys()].find(id => id && id !== key);
    if (oldestScene) loadedIndexes.delete(oldestScene);
  }
  return pending;
}

export function useCourseIndex(activeSceneId?: string) {
  const [index, setIndex] = useState<CourseIndex | null>(null);
  const [error, setError] = useState('');
  const [catalogNotice,setCatalogNotice]=useState('');
  useEffect(() => {
    let alive = true;let generation=0;
    const refresh=async()=>{
      const ticket=++generation;
      try{const next=await loadIndex(activeSceneId);if(alive&&ticket===generation){setIndex(next);setError('');setCatalogNotice(next.unavailableLicensedLevels?.length || next.unavailableLicensedScenes?.length ? '部分授权课程暂未载入，请检查对应资源包。' : '');}}
      catch(error){if(alive&&ticket===generation)setError(encryptedCourses && error instanceof Error ? error.message : '课程暂时无法读取，请刷新页面重试。');}
    };
    void refresh();
    window.addEventListener('lifesay-resources-changed',refresh);
    return () => { alive = false;window.removeEventListener('lifesay-resources-changed',refresh); };
  }, [activeSceneId]);
  return { index, error,catalogNotice };
}

