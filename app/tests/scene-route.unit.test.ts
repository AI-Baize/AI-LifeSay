import { describe, expect, it } from 'vitest';
import { defaultSceneRoute } from '../src/product/sceneRoute';
import type { EventFrame } from '../src/product/formalCourseData';

function frame(index: number, patch: Partial<EventFrame> = {}): EventFrame {
  return {scene_id:'sample',event_frame_id:'page-'+index,index,branch_id:'common',line_ids:['line'],image:'frame.webp',...patch};
}
describe('default scene route without user choices', () => {
  it('skips preselection, selects the first choice, and retains the shared finish', () => {
    const pages = [frame(0,{parent_select:true,choices:[{label:'A',target:1},{label:'B',target:2}]}),
      frame(1,{next:3}),frame(2,{next:3}),frame(3,{next:null})];
    expect(defaultSceneRoute(pages,true).map(p => p.index)).toEqual([1,3]);
  });
  it('follows the first optional continuation and retains its audio hold', () => {
    const pages = [frame(0,{optional_choices:true,choices:[{label:'extra',target:1}]}),
      frame(1,{next:null,hold_after_audio_ms:600})];
    expect(defaultSceneRoute(pages,true)[1]?.hold_after_audio_ms).toBe(600);
  });
  it('stops on invalid or repeated targets and preserves sequential legacy pages', () => {
    expect(defaultSceneRoute([frame(0,{next:5})],true)).toHaveLength(1);
    const pages = [frame(0,{next:1}), frame(1,{parent_select:true,next:0}), frame(2)];
    expect(defaultSceneRoute(pages,true).map(p=>p.index)).toEqual([0]);
    expect(defaultSceneRoute(pages,false).map(p=>p.index)).toEqual([0,2]);
  });
});