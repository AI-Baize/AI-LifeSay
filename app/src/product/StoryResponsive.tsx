import { CourseImage } from '../security/CourseImage';
import { courseAssetBase, type CourseIndex, type FormalScene, type ListeningProgram } from './formalCourseData';
import { familyAssetUrl } from './offscreenFamilyCatalog';

type BilingualLine = {text_en:string;text_zh?:string};
export function storyCueTranslations(lines:readonly BilingualLine[]) {
  const found=new Map<string,string>(), conflicts=new Set<string>();
  for(const line of lines){
    const en=line.text_en.trim(), zh=line.text_zh?.trim();
    if(!en || !zh || conflicts.has(en)) continue;
    if(found.has(en) && found.get(en)!==zh){found.delete(en);conflicts.add(en);}
    else found.set(en,zh);
  }
  return found;
}
export function storyCueAt(cues:readonly {start:number}[], seconds:number) {
  if(!cues.length) return -1;
  for(let i=cues.length-1;i>=0;i--) if(seconds>=cues[i]!.start) return i;
  return 0;
}
export function storyLineView(index:CourseIndex, scene:FormalScene|undefined, line:ListeningProgram['lines'][number]) {
  const source=scene?.dialogue_lines.find(item=>item.line_id===line.id && item.text_en.trim()===line.text.trim());
  const images=[...new Set(index.event_frames.filter(frame=>frame.scene_id===scene?.scene_id && frame.line_ids.includes(line.id) && frame.image)
    .sort((a,b)=>a.index-b.index).map(frame=>frame.image))];
  return {en:line.text,zh:line.translation?.trim() || source?.text_zh?.trim(),images};
}

export function StoryPictures({sources,family,lazy=false}:{sources:readonly string[];family?:string|undefined;lazy?:boolean}) {
  if(!family && !sources.length) return null;
  return <div className={'ux-story-pictures'+(!family && sources.length>1?' has-multiple':'')}>
    {family ? <img src={familyAssetUrl(family)} alt="" loading={lazy?'lazy':'eager'}/>
      : sources.map(src=><CourseImage key={src} src={courseAssetBase+src} alt="" variant="detail" loading={lazy?'lazy':'eager'}/>)}
  </div>;
}
export function StoryText({en,zh,asSpan=false}:{en?:string|undefined;zh?:string|undefined;asSpan?:boolean}) {
  if(!en?.trim() && !zh?.trim()) return null;
  const Tag=asSpan?'span':'div';
  return <Tag className="ux-story-text">
    {en?.trim() && <span className="ux-story-en" lang="en-US">{en}</span>}
    {zh?.trim() && <span className="ux-story-zh" lang="zh-CN">{zh}</span>}
  </Tag>;
}


