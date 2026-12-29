// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
const merge=vi.hoisted(()=>vi.fn(async (base:any,scene?:string)=>({...base,scene})));
vi.mock('../src/security/courseVault',()=>({encryptedCourses:false,readEncryptedIndex:vi.fn()}));
vi.mock('../src/security/licensedSceneIndex',()=>({mergeLicensedScenes:merge}));
vi.mock('../src/security/freeR17Music',()=>({withFreeR17Music:(x:any)=>x}));
const base={revision_id:'v1',runtime_gate:{runtime_enabled:true},groups:{},scenes:[{scene_id:'A'},{scene_id:'B'}],event_frames:[],word_cards:[]};
it('reuses built-in index across A B A and invalidates after resource changes',async()=>{
 vi.stubEnv('MODE','release-prep');
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>base})));
 const {loadIndex}=await import('../src/product/formalCourseData');
 const a=await loadIndex('A'),b=await loadIndex('B'),again=await loadIndex('A');
 expect(a).toBe(b);expect(again).toBe(a);expect(merge).toHaveBeenCalledTimes(1);
 await loadIndex('PAID');expect(merge).toHaveBeenCalledTimes(2);expect(merge.mock.calls[1]![1]).toBe('PAID');
 window.dispatchEvent(new Event('lifesay-resources-changed'));
 const changed=await loadIndex('A');expect(changed).not.toBe(a);expect(merge).toHaveBeenCalledTimes(3);
 expect(await loadIndex('B')).toBe(changed);
});
