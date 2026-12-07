import type { Manifest } from './formalLevelImport';
export type RuntimeLine={speaker:string;text_en:string;text_zh:string;audio:string;after_audio?:string};
export type RuntimeFrame={image:string;lines:RuntimeLine[];parent_select?:true;optional_choices?:true; next?:number | null; choices?:{label:string;target:number}[]; hold_after_audio_ms?:number};
export type RuntimeScene={scene_id:string;title:string;category:string;category_title:string;frame_indexes:number[]};
export type RuntimeChoicePractice={options:{image:string;audio:string}[]};
export type RuntimeCard={id:string;word_en:string;image:string;audio:string;reveal:'parent_after_demo'};
export type RuntimeParentMedia={id:string;title:string;kind:'story'|'rhythm'|'vocabulary';pages:{image?:string;audio:string;cues:{start:number;end:number;text:string;speaker:string}[]}[]};
export type SpecialtyLine={text:string;audio:string};
export type SpecialtyPage={image?:string;feedback_image?:string;text?:string;prompts:SpecialtyLine[];feedback:SpecialtyLine[]};
export type RuntimeSpecialty={kind:'read_aloud'|'decoding';pages:SpecialtyPage[]};
export type RuntimeLesson={schema:'lifesay-runtime-course-v1'|'lifesay-runtime-course-v2';level_id:string;level_version:string;approval_ref:string;title:string;frames:RuntimeFrame[];scenes?:RuntimeScene[];word_cards?:RuntimeCard[];parent_media?:RuntimeParentMedia[];specialty?:RuntimeSpecialty;choice_practice?:RuntimeChoicePractice};
export const runtimeCatalogPath = 'runtime/catalog.json';
export const runtimeScenePath = (id: string) => `runtime/scenes/${id}.json`;
export const maxRuntimeScenes = 128;
export const maxRuntimeJsonBytes = 1024 * 1024;
export type RuntimeCatalogScene = {
 scene_id: string; title: string; category: string; category_title: string;
 cover: string; frame_count: number; line_count: number; search: string[];
};
const exact=(value:unknown,keys:string[]): value is Record<string,unknown> => !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join('|')===[...keys].sort().join('|');
const clean=(v:unknown,max:number):v is string=>typeof v==='string' && v.trim().length>0 && v.length<=max && ![...v].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127||c==='<'||c==='>') && !/(?:https?:\/\/|file:|[a-z]:\\|\.\.\/|<script)/i.test(v);
const resourcePath=(v:unknown):v is string=>typeof v==='string' && /^media\/[a-zA-Z0-9_-]+\.(?:png|webp|jpg|mp3|wav)$/.test(v);

export function validateRuntimeCatalog(raw: unknown, manifest: Manifest): RuntimeCatalogScene[] {
 if (!exact(raw, ['schema', 'level_id', 'level_version', 'approval_ref', 'scenes']) ||
     raw.schema !== manifest.profile || !['lifesay-runtime-v2','lifesay-runtime-v3'].includes(raw.schema as string) || raw.level_id !== manifest.level_id ||
     raw.level_version !== manifest.level_version || raw.approval_ref !== manifest.approval_ref ||
     !Array.isArray(raw.scenes) || !raw.scenes.length || raw.scenes.length > maxRuntimeScenes) throw Error('课程目录格式无效');
 const resources = new Map(manifest.resources.map(resource => [resource.path, resource]));
 const ids = new Set<string>();
 const categories = new Map<string, string>();
 const scenes: RuntimeCatalogScene[] = [];
 for (const scene of raw.scenes) {
  if (!exact(scene, ['scene_id', 'title', 'category', 'category_title', 'cover', 'frame_count', 'line_count', 'search']) ||
      typeof scene.scene_id !== 'string' || !/^[A-Za-z0-9-]{1,80}$/.test(scene.scene_id) || ids.has(scene.scene_id) ||
      !clean(scene.title, 100) || typeof scene.category !== 'string' || !(/^(?:C0[1-3]|T(?:0[1-9]|1[0-9]|2[0-4]))$/.test(scene.category)||(['SP.READALOUD','SP.DECODING'].includes(manifest.level_id)&&scene.category==='SP')) ||
      !clean(scene.category_title, 100) || !resourcePath(scene.cover) ||
      !resources.get(scene.cover)?.mime.startsWith('image/') || !resources.has(runtimeScenePath(scene.scene_id)) ||
      typeof scene.frame_count !== 'number' || !Number.isInteger(scene.frame_count) || scene.frame_count < 1 || scene.frame_count > 20 ||
      typeof scene.line_count !== 'number' || !Number.isInteger(scene.line_count) || scene.line_count < (raw.schema === 'lifesay-runtime-v3' ? 1 : scene.frame_count) || scene.line_count > Math.min(120, scene.frame_count * 12) ||
      !Array.isArray(scene.search) || scene.search.length > 240 || !scene.search.every(term => clean(term, 400))) throw Error('场景目录字段无效');
  if (categories.has(scene.category) && categories.get(scene.category) !== scene.category_title) throw Error('课程主题名称不一致');
  categories.set(scene.category, scene.category_title);
  ids.add(scene.scene_id);
  scenes.push(scene as RuntimeCatalogScene);
 }
 if (manifest.resources.filter(resource => resource.path.startsWith('runtime/scenes/')).length !== ids.size) throw Error('场景目录与签名清单不一致');
 return scenes;
}
export function validateRuntimeScenes(raw:unknown,frameCount:number):RuntimeScene[]{
 if(!Array.isArray(raw)||raw.length<1||raw.length>20)throw Error('场景目录格式无效');
 const ids=new Set<string>(),used=new Set<number>();const scenes:RuntimeScene[]=[];
 for(const s of raw){
  if(!exact(s,['scene_id','title','category','category_title','frame_indexes'])||typeof s.scene_id!=='string'||!/^[A-Za-z0-9-]{1,80}$/.test(s.scene_id)||ids.has(s.scene_id)||!clean(s.title,100)||typeof s.category!=='string'||!/^(?:C0[1-3]|T(?:0[1-9]|1[0-9]|2[0-4]))$/.test(s.category)||!clean(s.category_title,100)||!Array.isArray(s.frame_indexes)||!s.frame_indexes.length)throw Error('场景目录字段无效');
  ids.add(s.scene_id);for(const i of s.frame_indexes){if(!Number.isInteger(i)||i<0||i>=frameCount||used.has(i))throw Error('场景分页对应无效');used.add(i);}
  scenes.push({scene_id:s.scene_id,title:s.title,category:s.category,category_title:s.category_title,frame_indexes:s.frame_indexes as number[]});
 }
 if(used.size!==frameCount)throw Error('场景分页不完整');return scenes;
}
export function validateRuntimeLesson(raw:unknown,manifest:Manifest):RuntimeLesson{
 const keys=['schema','level_id','level_version','approval_ref','title','frames'];
 if(!exact(raw,[...keys,...(raw&&typeof raw==='object'&&'scenes' in raw?['scenes']:[]),...(raw&&typeof raw==='object'&&'word_cards' in raw?['word_cards']:[]),...(raw&&typeof raw==='object'&&'parent_media' in raw?['parent_media']:[]),...(raw&&typeof raw==='object'&&'specialty' in raw?['specialty']:[]),...(raw&&typeof raw==='object'&&'choice_practice' in raw?['choice_practice']:[])])||!['lifesay-runtime-course-v1','lifesay-runtime-course-v2'].includes(raw.schema as string)||((manifest.profile==='lifesay-runtime-v3') !== (raw.schema==='lifesay-runtime-course-v2'))||raw.level_id!==manifest.level_id||raw.level_version!==manifest.level_version||raw.approval_ref!==manifest.approval_ref||!clean(raw.approval_ref,100)||!clean(raw.title,100)||!Array.isArray(raw.frames)||raw.frames.length<1||raw.frames.length>20)throw Error('课程运行数据格式无效');
 const resources=new Map(manifest.resources.map(r=>[r.path,r]));const frameCount=raw.frames.length;let count=0;const frames:RuntimeFrame[]=[];
 for(const f of raw.frames){
  const extended=raw.schema==='lifesay-runtime-course-v2';
  const allowed=['image','lines',...(extended?['next','choices','hold_after_audio_ms','parent_select','optional_choices']:[])];
  if(!f||typeof f!=='object'||Array.isArray(f)||Object.keys(f).some(k=>!allowed.includes(k))||!('image' in f)||!('lines' in f)||!(resourcePath(f.image)||(extended&&f.image===null&&f.parent_select===true))||!Array.isArray(f.lines)||(!f.lines.length&&!(extended&&f.parent_select===true))||f.lines.length>12)throw Error('课程图片或语句格式无效');
  if(f.image!==null){const img=resources.get(f.image);if(!img||!['image/png','image/webp','image/jpeg'].includes(img.mime))throw Error('课程图片未包含在签名清单');}
  if('parent_select' in f && (f.parent_select!==true||f.image!==null||f.lines.length!==0||!('choices' in f)||'hold_after_audio_ms' in f))throw Error('家长预选页格式无效');
  const lines:RuntimeLine[]=[];for(const l of f.lines){
   if(!exact(l,['speaker','text_en','text_zh','audio',...(raw.schema==='lifesay-runtime-course-v2' && l && typeof l==='object' && 'after_audio' in l?['after_audio']:[])])||!clean(l.speaker,60)||!clean(l.text_en,400)||!clean(l.text_zh,400)||!resourcePath(l.audio))throw Error('课程语句格式无效');
   const a=resources.get(l.audio);if(!a||!['audio/mpeg','audio/wav'].includes(a.mime))throw Error('课程音频未包含在签名清单');
   if('after_audio' in l && (!resourcePath(l.after_audio)||!['audio/mpeg','audio/wav'].includes(resources.get(l.after_audio)?.mime ?? '')))throw Error('课程音效未包含在签名清单');
   if(++count>120)throw Error('课程语句过多');lines.push({speaker:l.speaker,text_en:l.text_en,text_zh:l.text_zh,audio:l.audio,...('after_audio' in l?{after_audio:l.after_audio as string}:{})});
  }
  if(extended){
   if('optional_choices' in f && (f.optional_choices!==true||!('choices' in f)||'next' in f||f.parent_select===true))throw Error('可选后续格式无效');
   if(!('next' in f) && !('choices' in f)) throw Error('课程分页缺少明确跳转');
   if(('next' in f && f.next!==null && (!Number.isInteger(f.next)||Number(f.next)<0||Number(f.next)>=frameCount)) ||
    ('choices' in f && (!Array.isArray(f.choices)||f.choices.length<(f.optional_choices===true?1:2)||f.choices.length>6||f.choices.some((c:unknown)=>!exact(c,['label','target'])||!clean(c.label,100)||!Number.isInteger(c.target)||Number(c.target)<0||Number(c.target)>=frameCount))) ||
    ('choices' in f && 'next' in f) || ('hold_after_audio_ms' in f && (!Number.isInteger(f.hold_after_audio_ms)||Number(f.hold_after_audio_ms)<0||Number(f.hold_after_audio_ms)>120000))) throw Error('课程分支或等待时间无效');
  }
  frames.push({image:f.image ?? '',lines,...('parent_select' in f?{parent_select:true as const}:{}),...('optional_choices' in f?{optional_choices:true as const}:{}),...('next' in f?{next:f.next as number|null}:{}),...('choices' in f?{choices:f.choices as {label:string;target:number}[]}:{}),...('hold_after_audio_ms' in f?{hold_after_audio_ms:f.hold_after_audio_ms as number}:{})});
 }
 let word_cards:RuntimeCard[]|undefined;
 if('word_cards' in raw){
  if(raw.schema!=='lifesay-runtime-course-v2'||!Array.isArray(raw.word_cards)||raw.word_cards.length>50)throw Error('词卡格式无效');
  const ids=new Set<string>();word_cards=raw.word_cards.map((c:unknown)=>{if(!exact(c,['id','word_en','image','audio','reveal'])||!clean(c.id,80)||ids.has(c.id)||!clean(c.word_en,100)||c.reveal!=='parent_after_demo'||!resourcePath(c.image)||!resourcePath(c.audio)||!resources.get(c.image)?.mime.startsWith('image/')||!resources.get(c.audio)?.mime.startsWith('audio/'))throw Error('词卡资源无效');ids.add(c.id);return c as RuntimeCard;});
 }
 let parent_media:RuntimeParentMedia[]|undefined;
 if('parent_media' in raw){
  if(raw.schema!=='lifesay-runtime-course-v2'||!Array.isArray(raw.parent_media)||raw.parent_media.length>10)throw Error('家长试听格式无效');
  const ids=new Set<string>();parent_media=raw.parent_media.map((item:unknown)=>{
   if(!exact(item,['id','title','kind','pages'])||!clean(item.id,80)||ids.has(item.id)||!clean(item.title,100)||!['story','rhythm','vocabulary'].includes(item.kind as string)||!Array.isArray(item.pages)||!item.pages.length||item.pages.length>12)throw Error('家长试听格式无效');ids.add(item.id);
   for(const p of item.pages){if(!p||typeof p!=='object'||Array.isArray(p)||!exact(p,'image' in p?['image','audio','cues']:['audio','cues'])||!resourcePath(p.audio)||!resources.get(p.audio)?.mime.startsWith('audio/')||('image' in p&&(!resourcePath(p.image)||!resources.get(p.image)?.mime.startsWith('image/')))||(item.kind==='story'&&!('image' in p))||!Array.isArray(p.cues)||!p.cues.length||p.cues.length>40)throw Error('家长试听资源无效');let end=0;for(const c of p.cues){if(!exact(c,['start','end','text','speaker'])||typeof c.start!=='number'||typeof c.end!=='number'||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<end||c.end<=c.start||c.end>1800||!clean(c.text,400)||!clean(c.speaker,60))throw Error('家长试听时间轴无效');end=c.end;}}
   return item as RuntimeParentMedia;
  });
 }
 let choice_practice:RuntimeChoicePractice|undefined;
 if('choice_practice' in raw){
  const v=raw.choice_practice;
  if(manifest.profile!=='lifesay-runtime-v3'||!((manifest.release_status==='internal_test'&&manifest.approval_ref==='INTERNAL-TEST-ONLY')||manifest.release_status==='approved')||manifest.level_id!=='SG02.03'||!exact(v,['options'])||!Array.isArray(v.options)||v.options.length!==5)throw Error('图片练习格式无效');
  for(const o of v.options)if(!exact(o,['image','audio'])||!resourcePath(o.image)||!resourcePath(o.audio)||!resources.get(o.image)?.mime.startsWith('image/')||!resources.get(o.audio)?.mime.startsWith('audio/'))throw Error('图片练习资源无效');
  if(new Set(v.options.map((o:{image:string})=>o.image)).size!==5||new Set(v.options.map((o:{audio:string})=>o.audio)).size!==5)throw Error('图片练习资源重复');
  choice_practice=v as RuntimeChoicePractice;
 }
 let specialty:RuntimeSpecialty|undefined;
 if('specialty' in raw){
  const v=raw.specialty;
  if(!['SP.READALOUD','SP.DECODING'].includes(manifest.level_id)||manifest.profile!=='lifesay-runtime-v3'||!((manifest.release_status==='internal_test'&&manifest.approval_ref==='INTERNAL-TEST-ONLY')||manifest.release_status==='approved')||!exact(v,['kind','pages'])||!['read_aloud','decoding'].includes(v.kind as string)||!Array.isArray(v.pages)||!v.pages.length||v.pages.length>20)throw Error('专项课程格式无效');
  for(const p of v.pages){if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['image','feedback_image','text','prompts','feedback'].includes(k))||!Array.isArray(p.prompts)||!Array.isArray(p.feedback)||p.prompts.length>12||p.feedback.length>12||('text' in p&&!clean(p.text,1000)))throw Error('专项分页无效');
   for(const key of ['image','feedback_image'])if(key in p&&(!resourcePath(p[key])||!resources.get(p[key])?.mime.startsWith('image/')))throw Error('专项图片无效');
   for(const line of [...p.prompts,...p.feedback])if(!exact(line,['text','audio'])||!clean(line.text,400)||!resourcePath(line.audio)||!resources.get(line.audio)?.mime.startsWith('audio/'))throw Error('专项音频无效');
  }
  specialty=v as RuntimeSpecialty;
 } else if(['SP.READALOUD','SP.DECODING'].includes(manifest.level_id)) throw Error('专项课程缺少受控阅读数据');
 if(raw.schema==='lifesay-runtime-course-v2'){
  const visited=new Set<number>(), visiting=new Set<number>();
  const visit=(i:number):void=>{if(visiting.has(i))throw Error('课程分页存在循环');if(visited.has(i))return;visiting.add(i);const f=frames[i]!;for(const target of f.choices?.map(c=>c.target) ?? (typeof f.next==='number'?[f.next]:[]))visit(target);visiting.delete(i);visited.add(i);};
  visit(0);if(visited.size!==frames.length)throw Error('课程分页存在无法到达的页面');
 }
 return {schema:raw.schema as RuntimeLesson['schema'],level_id:manifest.level_id,level_version:manifest.level_version,approval_ref:raw.approval_ref,title:raw.title,frames,...(raw.scenes?{scenes:validateRuntimeScenes(raw.scenes,frames.length)}:{}),...(word_cards?{word_cards}:{}),...(parent_media?{parent_media}:{}),...(specialty?{specialty}:{}),...(choice_practice?{choice_practice}:{})};
}
