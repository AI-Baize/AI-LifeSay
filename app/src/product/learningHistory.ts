import type {Experience} from './store';
import {contentVersion, findActivity} from './catalog';
import {validKidPosition, type KidPosition} from './kidReading';

export const historyWindow = 30 * 86400000;
export type FormalPosition = {sceneId:string;version:string;slot:'scene';frameId:string;branch:string;mode:'parent'|'echo'|'child'|'read'} |
  {sceneId:string;version:string;slot:'specialty';page:number};
export type LearningRecord = {
  id: string; title: string; kind: '场景学习'|'儿童模式'|'自然拼读'|'文字与阅读'|'听音选图'|'离屏活动'; detail: string;
  at: number; done: boolean; kid?:{position:KidPosition;versions:string[]}; formal?:FormalPosition;
};
const kinds: LearningRecord['kind'][] = ['场景学习','儿童模式','自然拼读','文字与阅读','听音选图','离屏活动'];
export const inHistoryWindow = (at: number, now = Date.now()) => Number.isFinite(at) && at > now - historyWindow && at <= now;
export function isFormalPosition(value:unknown):value is FormalPosition {
 if(!value||typeof value!=='object')return false;
 const f=value as FormalPosition;
 if(typeof f.sceneId!=='string'||!/^[A-Za-z0-9_.-]{1,100}$/.test(f.sceneId)||typeof f.version!=='string'||!f.version.length||f.version.length>240)return false;
 if(f.slot==='specialty')return Number.isSafeInteger(f.page)&&f.page>=0;
 return f.slot==='scene'&&typeof f.frameId==='string'&&f.frameId.length>0&&f.frameId.length<=180&&typeof f.branch==='string'&&f.branch.length<=100&&['parent','echo','child','read'].includes(f.mode);
}
export function isLearningRecord(item: unknown): item is LearningRecord {
  if (!item || typeof item !== 'object') return false;
  const r=item as LearningRecord;
  return typeof r.id==='string' && r.id.length>0 && r.id.length<=160 && typeof r.title==='string' && r.title.length>0 && r.title.length<=240 &&
    kinds.includes(r.kind) && typeof r.detail==='string' && r.detail.length<=120 && Number.isFinite(r.at) && typeof r.done==='boolean' && (r.formal===undefined || (!r.kid && ['场景学习','自然拼读','文字与阅读'].includes(r.kind) && isFormalPosition(r.formal))) && (r.kid===undefined || (r.kind==='儿童模式' && !!r.kid && validKidPosition(r.kid.position) && Array.isArray(r.kid.versions) &&
      r.kid.versions.length===r.kid.position.ids.length && r.kid.versions.every(x=>typeof x==='string' && x.length<=240)));
}
export const experienceTime = (e: Experience) => e.qualifiedAt ?? (e.frame > 0 || e.unit > 0 || e.reason === 'group_done' ? e.updatedAt : undefined);
export function recentExperiences(items: Experience[], now=Date.now()) {
  return items.filter(e => inHistoryWindow(experienceTime(e) ?? NaN,now)).sort((a,b) => experienceTime(b)!-experienceTime(a)!);
}
export function resumableExperience(e: Experience, now=Date.now()) {
  const at=experienceTime(e);
  return at!==undefined && inHistoryWindow(at,now) && e.endedAt===null && e.version===contentVersion && !!e.group.length &&
    e.group.every(id=>findActivity(id)?.modes.includes(e.mode)) && !!findActivity(e.group[e.unit] ?? '')?.frames[e.frame];
}
export const resumeExperienceUrl = (e: Experience) => '/learn/play/'+encodeURIComponent(e.group[0]!)+'?'+new URLSearchParams({mode:e.mode,resume:e.id});

