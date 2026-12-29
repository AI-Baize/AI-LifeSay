import {describe,expect,it} from 'vitest';
import {kidSceneCover,kidFrames,kidGroupBounds,kidGroups,kidQueue,kidSwipe,validKidPosition} from '../src/product/kidReading';
import type {CourseIndex, EventFrame, FormalScene} from '../src/product/formalCourseData';

const row=(id:string,category='C01',extras:Partial<FormalScene>={}):FormalScene=>({scene_id:id,title:id,category,runtime_enabled:true,dialogue_lines:[],...extras});
const page=(id:string,i=0,extras:Partial<EventFrame>={}):EventFrame=>({scene_id:id,event_frame_id:id+'-'+i,index:i,branch_id:'common',image:'abc.webp',line_ids:['line'],...extras});
const fixture=(scenes:FormalScene[]):CourseIndex=>({revision_id:'test',runtime_gate:{runtime_enabled:true},groups:{C01:'家庭生活',C02:'日常生活'},scenes,event_frames:scenes.map(scene=>page(scene.scene_id)),word_cards:[]});
describe('children reading V3.1',()=>{
  it('uses course catalog order and only includes checked items across groups',()=>{
    const groups=kidGroups(fixture([row('z','C02'),row('a'),row('b'),row('c')]));
    const q=kidQueue(groups,['z','c','a','a','missing']);
    expect(q.map(item=>item.scene.scene_id)).toEqual(['a','c','z']);
    expect(kidGroupBounds(q,1)).toEqual({first:0,last:1});
    expect(kidGroupBounds(q,2)).toEqual({first:2,last:2});
  });
  it('does not include unavailable scenes, interactive D14 or specialized reading',()=>{
    const index=fixture([row('D14','T07'),row('reading','SP'),row('locked','C01',{runtime_enabled:false}),row('loaded'),row('missing')]);
    index.event_frames=index.event_frames.filter(frame=>frame.scene_id!=='missing');
    expect([...kidGroups(index).values()].flat().map(row=>row.scene_id)).toEqual(['loaded']);
    index.runtime_gate.runtime_enabled=false;
    expect(kidGroups(index).size).toBe(0);
  });
  it('keeps authored dialogue order and omits empty/selection frames',()=>{
    const scene=row('A','T07',{segmented:{packageId:'pkg',frames:3,lines:2,search:[],profile:'lifesay-runtime-v3'}});
    const frames=[page('A',0,{parent_select:true,choices:[{label:'start',target:2}]}),page('A',1,{next:null}),page('A',2,{next:1})];
    expect(kidFrames(scene,frames).map(page=>page.index)).toEqual([2,1]);
  });
  it('only maps meaningful horizontal drags',()=>{
    expect(kidSwipe(-70,10)).toBe(1);expect(kidSwipe(70,10)).toBe(-1);expect(kidSwipe(25,0)).toBe(0);expect(kidSwipe(70,70)).toBe(0);
  });
  it('validates persisted mode, position and queue',()=>{
    expect(validKidPosition({ids:['a'],scene:0,frame:2,mode:'tap'})).toBe(true);
    expect(validKidPosition({ids:['a','a'],scene:0,frame:2,mode:'tap'})).toBe(false);
    expect(validKidPosition({ids:['a'],scene:1,frame:2,mode:'tap'})).toBe(false);
    expect(validKidPosition({ids:['a'],scene:0,frame:-1,mode:'tap'})).toBe(false);
    expect(validKidPosition({ids:['a'],scene:0,frame:0,mode:'read'})).toBe(false);
  });
});

it('uses authenticated segmented catalog covers with empty line ids, never a neighboring scene',()=>{
 const paid=row('paid','T07',{segmented:{packageId:'pkg',frames:3,lines:2,search:[],profile:'lifesay-runtime-v3'}});
 const frames=[page('other',0,{image:'unrelated.webp'}),page('paid',1,{event_frame_id:'paid-cover',line_ids:[],image:'formal-v1.1/__licensed/pkg/cover.webp'})];
 expect(kidFrames(paid,frames)).toEqual([]);
 expect(kidSceneCover(paid,frames)).toBe('formal-v1.1/__licensed/pkg/cover.webp');
 expect(kidSceneCover(paid,[frames[0]!])).toBeUndefined();
});
