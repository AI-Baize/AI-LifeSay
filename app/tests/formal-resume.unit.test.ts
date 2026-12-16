import {describe,expect,it} from 'vitest';
import {formalOffset,sceneFrames} from '../src/product/formalResume';
import {isLearningRecord} from '../src/product/learningHistory';
import type {CourseIndex,FormalScene,EventFrame} from '../src/product/formalCourseData';
const scene:FormalScene={scene_id:'D13',title:'同一小场景',category:'T07',runtime_enabled:true,licensed_level_id:'SG01.02',dialogue_lines:[],segmented:{packageId:'one',profile:'lifesay-runtime-v3',search:[],frames:2,lines:2}};
const frames:EventFrame[]=[{scene_id:'D13',event_frame_id:'first',index:1,branch_id:'common',line_ids:['a'],image:'a.webp',next:1},{scene_id:'D13',event_frame_id:'second',index:2,branch_id:'common',line_ids:['b'],image:'b.webp',next:null}];
const index:CourseIndex={revision_id:'base',runtime_gate:{runtime_enabled:true},groups:{T07:'幼儿园'},scenes:[scene],event_frames:frames,word_cards:[]};
const snapshot={sceneId:'D13',version:'one',slot:'scene',frameId:'second',branch:'common',mode:'parent'} as const;
describe('formal resume snapshot',()=>{
 it('validates the exact frame and same package',()=>{expect(sceneFrames(index,'D13',null,true).frames.map(f=>f.event_frame_id)).toEqual(['first','second']);expect(formalOffset(snapshot,index,scene)).toBe(1);expect(formalOffset({...snapshot,version:'another'},index,scene)).toBe(-1);});
 it('does not resume a removed or interactive-only frame',()=>{expect(formalOffset({...snapshot,frameId:'gone'},index,scene)).toBe(-1);expect(formalOffset(snapshot,index,scene,[{...frames[1]!,parent_select:true}])).toBe(-1);});
 it('rejects malformed persisted snapshot, but preserves older history-only rows',()=>{const base={id:'r1',title:'课程',kind:'场景学习',detail:'第 2 张',at:Date.now(),done:false};expect(isLearningRecord(base)).toBe(true);expect(isLearningRecord({...base,formal:snapshot})).toBe(true);expect(isLearningRecord({...base,formal:{...snapshot,sceneId:'../wrong'}})).toBe(false);});
});

