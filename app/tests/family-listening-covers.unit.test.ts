import {existsSync} from 'node:fs';
import {expect,it} from 'vitest';
import {familyStoryPageAt} from '../src/product/offscreenFamilyCatalog';
import {mergeFamilyListening} from '../src/product/familyListening';
import type {CourseIndex} from '../src/product/formalCourseData';
it('keeps the unapproved family catalog out of the public release without changing the listening index',()=>{
 expect(existsSync('public/offscreen-family/catalog.json')).toBe(false);
 const index:CourseIndex={revision_id:'public',runtime_gate:{runtime_enabled:true},groups:{},scenes:[],event_frames:[],word_cards:[],listening_programs:[]};
 expect(mergeFamilyListening(index,{revision:"empty-fixture",lessons:[],music:[],stories:[]})).toEqual(index);
});
it('maps exact cue timings and freezes before the next boundary',()=>{
 const p=[{startMs:500},{startMs:1900},{startMs:3000}];
 expect([0,500,1899,1900,2999,3000,9000].map(t=>familyStoryPageAt(p,t))).toEqual([0,0,0,1,1,2,2]);
});
