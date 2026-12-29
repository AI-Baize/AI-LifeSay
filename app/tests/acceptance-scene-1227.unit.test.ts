import {expect,it,vi} from 'vitest';
vi.mock('../src/security/courseVault',()=>({encryptedCourses:false,readEncryptedIndex:vi.fn()}));
import {withoutAcceptance1128,type CourseIndex} from '../src/product/formalCourseData';
it('hides 1128 test-labelled scenes and their orphan playback/cards without removing ordinary courses or shared cards',()=>{
 const test={scene_id:'qa',title:'1128 导入验收',category:'QA',runtime_enabled:true,dialogue_lines:[]};
 const normal={scene_id:'legit',title:'生活场景',category:'C01',runtime_enabled:true,dialogue_lines:[]};
 const shared={scene_id:'shared',title:'真实课程1128',category:'QA',category_title:'家庭生活',runtime_enabled:true,dialogue_lines:[]};
 const makeFrame=(id:string)=>({scene_id:id,event_frame_id:id,index:1,branch_id:'common',line_ids:[],image:'image.webp'});
 const makeProgram=(id:string)=>({id,scene_id:id,kind:'immersion' as const,title:id,audio_mode:'recorded',source:'test',lines:[]});
 const input:CourseIndex={revision_id:'x',runtime_gate:{runtime_enabled:true},groups:{QA:'1128 导入验收',C01:'生活场景'},scenes:[test,normal,shared],event_frames:[makeFrame('qa'),makeFrame('legit'),makeFrame('shared')],word_cards:[{asset_id:'qa-word',word_en:'a',source_scenes:['qa'],image:'a.webp'},{asset_id:'shared-word',word_en:'b',source_scenes:['qa','legit'],image:'b.webp'}],listening_programs:[makeProgram('qa'),makeProgram('legit'),makeProgram('shared')]};
 const next=withoutAcceptance1128(input);
 expect(next.scenes.map(x=>x.scene_id)).toEqual(['legit','shared']);
 expect(next.groups.QA).toBe('家庭生活');expect(next.event_frames.map(x=>x.scene_id)).toEqual(['legit','shared']);
 expect(next.listening_programs?.map(x=>x.scene_id)).toEqual(['legit','shared']);expect(next.word_cards).toHaveLength(1);expect(next.word_cards[0]?.source_scenes).toEqual(['legit']);expect(input.scenes).toHaveLength(3);
});

