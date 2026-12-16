
export const familyStages = [
  { id:'E0', age:'0–5 个月', title:'回应与安定' },
  { id:'E1', age:'6–11 个月', title:'共同注意' },
  { id:'E2', age:'12–17 个月', title:'一个动作' },
  { id:'E3', age:'18–23 个月', title:'选择与轮流' },
  { id:'E4', age:'24–35 个月', title:'两步与一次澄清' },
] as const;

export type FamilyStage = (typeof familyStages)[number]['id'];
type Entry = { id:string; stage:FamilyStage; title:string; audio:string; image?:string };
type TextPair = { en:string; zh:string };
type Word = TextPair & { action:string; image?:string; audio?:string };
export type FamilyLesson = Entry & { setup:string; action:string; first:string; revisit:string; transfer:string; accepted:string; stop:string; lines:TextPair[]; word?:Word };
export type FamilyMusic = Entry & { how:string; lyricsEn:string[]; lyricsZh:string[] };
type Page = TextPair & { prop:string; audio?:string; image?:string; startMs?:number };
export type FamilyStory = Entry & { how:string; setup?:string; pages:Page[] };
export type FamilyCatalog = { revision:string; lessons:FamilyLesson[]; music:FamilyMusic[]; stories:FamilyStory[] };

export function familyAssetPath(value:unknown): value is string {
  return typeof value === 'string' && value.length <= 180 && /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:mp3|wav|svg|webp|png|jpe?g)$/i.test(value);
}
const isAudio = (value:unknown):value is string => familyAssetPath(value) && /\.(?:mp3|wav)$/i.test(value);
const isImage = (value:unknown):value is string => familyAssetPath(value) && /\.(?:svg|webp|png|jpe?g)$/i.test(value);
export function familyAssetUrl(path:string) {
  if (!familyAssetPath(path)) throw new Error('无效离屏资源路径');
  return import.meta.env.BASE_URL + 'offscreen-family/' + path;
}
export function getFamilyStage(value:unknown): FamilyStage | undefined {
  return familyStages.find(stage => stage.id === value)?.id;
}
export function isAdultOnly(stage: FamilyStage) { return stage === 'E0' || stage === 'E1'; }
export function familyStoryPageAt(pages: readonly { startMs?: number }[], positionMs: number) {
  let current=0;
  for(let i=1;i<pages.length;i++){
    const start=pages[i]?.startMs;
    if(start===undefined || positionMs<start)break;
    current=i;
  }
  return current;
}
export function getFamilyOrigin(value:unknown): 'home'|'scenes'|'ways' {
  return value === 'home' || value === 'scenes' ? value : 'ways';
}
const row = (v:unknown):v is Record<string,unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const txt = (v:unknown):v is string => typeof v === 'string' && !!v.trim() && v.length < 2000;
const pair = (v:unknown): v is TextPair => row(v) && txt(v.en) && txt(v.zh);
const base = (v:Record<string,unknown>) => typeof v.id === 'string' && /^[A-Z0-9-]{2,60}$/.test(v.id) && !!getFamilyStage(v.stage) && txt(v.title) && isAudio(v.audio) && (v.image === undefined || isImage(v.image));
const lesson = (v:unknown): v is FamilyLesson => row(v) && base(v) &&
  [v.setup,v.action,v.first,v.revisit,v.transfer,v.accepted,v.stop].every(txt) &&
  Array.isArray(v.lines) && v.lines.length >= 1 && v.lines.every(pair) &&
  (v.word === undefined || (row(v.word) && txt(v.word.en) && txt(v.word.zh) && txt(v.word.action) &&
    (v.word.image === undefined || isImage(v.word.image)) &&
    (v.word.audio === undefined || isAudio(v.word.audio))));
const music = (v:unknown):v is FamilyMusic => row(v) && base(v) && txt(v.how) &&
  Array.isArray(v.lyricsEn) && Array.isArray(v.lyricsZh) && v.lyricsEn.length === v.lyricsZh.length &&
  v.lyricsEn.length >= 1 && v.lyricsEn.every(txt) && v.lyricsZh.every(txt);
const story = (v:unknown):v is FamilyStory => row(v) && base(v) && txt(v.how) &&
  (v.setup === undefined || txt(v.setup)) && Array.isArray(v.pages) && v.pages.length >= 1 &&
  v.pages.every(p => row(p) && txt(p.en) && txt(p.zh) && txt(p.prop) && (p.audio === undefined || isAudio(p.audio)) && (p.image === undefined || isImage(p.image)) && (p.startMs===undefined || (typeof p.startMs==="number" && Number.isSafeInteger(p.startMs) && p.startMs>=0 && p.startMs<600000))) &&
  (!v.pages.some(p=>row(p)&&p.startMs!==undefined) || v.pages.every((p,i,all)=>row(p)&&typeof p.startMs==="number"&&(i===0||p.startMs>Number(all[i-1]?.startMs))));

/** Standalone curated material, never merged into standard activity/alarms catalogs. */
export function parseFamilyCatalog(v:unknown): FamilyCatalog {
  if (!row(v) || !txt(v.revision) || !Array.isArray(v.lessons) || !v.lessons.length || !v.lessons.every(lesson) ||
    (v.music !== undefined && (!Array.isArray(v.music) || !v.music.every(music))) ||
    (v.stories !== undefined && (!Array.isArray(v.stories) || !v.stories.every(story)))) throw new Error('离屏课程目录格式有误。');
  const ids = [...v.lessons,...(v.music ?? []),...(v.stories ?? [])].map(e => e.id);
  if (new Set(ids).size !== ids.length) throw new Error('离屏课程目录包含重复项目。');
  return { revision:v.revision, lessons:v.lessons, music:v.music ?? [], stories:v.stories ?? [] };
}
let task: Promise<FamilyCatalog> | undefined;
export function loadFamilyCatalog() {
  if (!task) task = fetch(import.meta.env.BASE_URL + 'offscreen-family/catalog.json').then(response => {
    if (!response.ok) throw new Error('离屏课程资料暂不可用。');
    return response.json() as Promise<unknown>;
  }).then(parseFamilyCatalog).catch(error => { task = undefined; throw error; });
  return task;
}


