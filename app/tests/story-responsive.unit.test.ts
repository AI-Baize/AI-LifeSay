import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {storyCueAt,storyCueTranslations,storyLineView} from '../src/product/StoryResponsive';
import type { CourseIndex } from '../src/product/formalCourseData';
const index=JSON.parse(readFileSync('public/course-package/formal-v1.1/learning-index.json','utf8')) as CourseIndex;
describe('story presentation provenance',()=>{
 it('maps all 14 shipped cues to the exact source translation and corresponding image(s)',()=>{
  const stories=index.listening_programs!.filter(x=>x.kind==='story');
  const rows=stories.flatMap(p=>p.lines.map(line=>storyLineView(index,index.scenes.find(x=>x.scene_id===p.scene_id),line)));
  expect(rows).toHaveLength(14);
  expect(rows.every(x=>x.zh?.trim()&&x.images.length)).toBe(true);
  expect(rows.filter(x=>x.images.length===2).length).toBeGreaterThan(0);
  const program=stories[0]!,scene=index.scenes.find(x=>x.scene_id===program.scene_id),line=program.lines[0]!;
  expect(storyLineView(index,scene,{...line,text:line.text+' edited'}).zh).toBeUndefined();
 });
 it('allows only unambiguous source translations in imported stories',()=>{
   const map=storyCueTranslations([{text_en:'Read it.',text_zh:'读一读。'},{text_en:' Read it. ',text_zh:'读一读。'},{text_en:'It is blue.',text_zh:'它是蓝色的。'},{text_en:'It is blue.',text_zh:'它很忧郁。'},{text_en:'It is blue.',text_zh:'它是蓝色的。'}]);
   expect(map.get('Read it.')).toBe('读一读。');
   expect(map.has('It is blue.')).toBe(false);
   expect(map.has('Read it!')).toBe(false);
 });
});


it('keeps the last story cue during a narration gap',()=>{
 const cues=[{start:.4},{start:2},{start:5}];
 expect([0,.5,3,4.9,5,9].map(t=>storyCueAt(cues,t))).toEqual([0,0,1,1,2,2]);
 expect(storyCueAt([],2)).toBe(-1);
});
