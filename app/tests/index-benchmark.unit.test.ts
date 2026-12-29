// @vitest-environment jsdom
import {it,vi} from 'vitest';
vi.mock('../src/security/courseVault',()=>({encryptedCourses:false,readEncryptedIndex:vi.fn()}));
const mock=vi.hoisted(()=>({count:0}));
vi.mock('../src/security/licensedSceneIndex',()=>({mergeLicensedScenes:async(b:any)=>{mock.count++;await new Promise(r=>setTimeout(r,8));return {...b}}}));
vi.mock('../src/security/freeR17Music',()=>({withFreeR17Music:(x:any)=>x}));
it('records simulated index work with 8ms mocked merge',async()=>{
 vi.stubEnv('MODE','release-prep');vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({revision_id:'v',runtime_gate:{runtime_enabled:true},groups:{},scenes:[{scene_id:'A'},{scene_id:'B'}],event_frames:[],word_cards:[]})})));
 const {loadIndex}=await import('../src/product/formalCourseData');
 for(const mode of ['builtin','paid']){const samples=[];mock.count=0;window.dispatchEvent(new Event('lifesay-resources-changed'));for(let i=0;i<10;i++){const start=performance.now();await loadIndex(mode==='builtin'?(i%2?'A':'B'):'paid'+i);samples.push(Number((performance.now()-start).toFixed(2)))}process.stdout.write(JSON.stringify({mode,samples,mergeCalls:mock.count})+"\n");}
});
