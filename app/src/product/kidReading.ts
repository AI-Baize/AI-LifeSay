import {orderDailyFlow} from './courseOrder';
import type {CourseIndex, EventFrame, FormalScene} from './formalCourseData';
import {defaultSceneRoute} from './sceneRoute';

export type KidMode = 'echo' | 'tap';
export type KidPosition = {ids: string[]; mode: KidMode; scene: number; frame: number; readFrames?: number[]; versions?: string[]};
export function kidGroups(index: CourseIndex | null) {
  const groups = new Map<string, FormalScene[]>();
  if (!index?.runtime_gate.runtime_enabled) return groups;
  const imageScenes = new Set(index.event_frames.filter(frame => frame.image && !frame.parent_select && frame.line_ids.length).map(frame => frame.scene_id));
  const ordered = [...new Set(['C01', 'C02', 'C03', ...index.scenes.map(scene => scene.category).sort()])];
  const seen = new Set<string>();
  for (const category of ordered) {
    const group = index.scenes.filter(scene => scene.category === category && scene.runtime_enabled && !scene.specialty && !scene.choice_practice && scene.scene_id !== 'D14' &&
      !category.startsWith('SP') && !scene.licensed_level_id?.startsWith('SP.') && (scene.segmented ? scene.segmented.frames > 0 && scene.segmented.lines > 0 : imageScenes.has(scene.scene_id)));
    for (const scene of category === 'T07' ? orderDailyFlow(group) : group) {
      if (seen.has(scene.scene_id)) continue;
      seen.add(scene.scene_id);
      const key = JSON.stringify([category, scene.category_title ?? index.groups[category] ?? category]);
      const values = groups.get(key) ?? [];
      values.push(scene);
      groups.set(key, values);
    }
  }
  return groups;
}
export function kidQueue(groups: Map<string, FormalScene[]>, requested: readonly string[]) {
  const ids = new Set(requested);
  return [...groups].flatMap(([group, scenes]) => scenes.filter(scene => ids.has(scene.scene_id)).map(scene => ({group, scene})));
}
export function kidFrames(scene: FormalScene, allFrames: EventFrame[]) {
  const sorted = allFrames.filter(frame => frame.scene_id === scene.scene_id).sort((a,b) => a.index-b.index);
  const graph = scene.segmented?.profile === 'lifesay-runtime-v3';
  const branch = sorted.find(frame => !['common','common-close','common-end'].includes(frame.branch_id))?.branch_id;
  const candidates = graph || !branch ? sorted : sorted.filter(frame => ['common','common-close','common-end',branch].includes(frame.branch_id));
  return defaultSceneRoute(candidates, graph).filter(frame => frame.image && frame.line_ids.length);
}
// Catalog-only signed covers intentionally have no dialogue lines.
export function kidSceneCover(scene: FormalScene, allFrames: EventFrame[]) {
  const frames = allFrames.filter(frame => frame.scene_id === scene.scene_id);
  if (scene.segmented) {
    const catalog = frames.find(frame => frame.event_frame_id === scene.scene_id + '-cover' && frame.image);
    if (catalog) return catalog.image;
  }
  return kidFrames(scene, frames)[0]?.image ?? frames.find(frame => frame.image)?.image;
}
export function kidSwipe(dx: number, dy: number) {
  return Math.abs(dx) >= 38 && Math.abs(dx) >= Math.abs(dy)*1.35 ? (dx < 0 ? 1 : -1) : 0;
}
export function kidGroupBounds(queue: ReturnType<typeof kidQueue>, scene: number) {
  const key = queue[scene]?.group;
  let first = scene, last = scene;
  while (first > 0 && queue[first-1]?.group === key) first--;
  while (last+1 < queue.length && queue[last+1]?.group === key) last++;
  return {first,last};
}
export function validKidPosition(input: unknown): input is KidPosition {
  if (!input || typeof input !== 'object') return false;
  const value = input as KidPosition;
  return Array.isArray(value.ids) && value.ids.length > 0 && value.ids.every(id => typeof id === 'string') &&
    new Set(value.ids).size === value.ids.length && ['echo','tap'].includes(value.mode) &&
    Number.isSafeInteger(value.scene) && value.scene >= 0 && value.scene < value.ids.length &&
    Number.isSafeInteger(value.frame) && value.frame >= 0 &&
    (value.readFrames===undefined || Array.isArray(value.readFrames)&&value.readFrames.every(n=>Number.isSafeInteger(n)&&n>=0)&&new Set(value.readFrames).size===value.readFrames.length) &&
    (value.versions===undefined || Array.isArray(value.versions)&&value.versions.length===value.ids.length&&value.versions.every(v=>typeof v==='string'));
}
