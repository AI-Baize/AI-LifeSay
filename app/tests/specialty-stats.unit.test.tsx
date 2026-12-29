// @vitest-environment jsdom
import React from 'react';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {FormalCourseListPage} from '../src/product/FormalLearning';
import {summarizeSpecialty} from '../src/product/specialtyStats';
import type {RuntimeSpecialty} from '../src/security/formalRuntimeSchema';
import type {CourseIndex,FormalScene} from '../src/product/formalCourseData';

const state=vi.hoisted(()=>({index:null as CourseIndex|null,open:vi.fn()}));
vi.mock('../src/product/formalCourseData',()=>({useCourseIndex:()=>({index:state.index,error:'',catalogNotice:''}),courseAssetBase:'/course-package/',formalPackageBase:'/course-package/formal-v1.1/'}));
vi.mock('../src/product/store',()=>({useProductStore:(pick:(arg:unknown)=>unknown)=>pick({data:{prefs:{age:'A02',interests:[]}}})}));
vi.mock('../src/security/formalLevelImport',()=>({openFormalScene:state.open}));
vi.mock('../src/security/CourseImage',()=>({CourseImage:()=>null}));
vi.mock('../src/security/courseVault',()=>({courseResourceUrl:vi.fn(),releaseCourseUrl:vi.fn(),encryptedCourses:false}));

const data:RuntimeSpecialty={kind:'read_aloud',pages:[
 {image:'media/a.webp',text:'Look at the cup. It is here.',prompts:[{text:'Look at the cup. It is here.',audio:'media/a.wav'}],feedback:[]},
 {image:'media/a.webp',text:'It is here.',prompts:[{text:'WHICH cup?',audio:'media/b.wav'}],feedback:[{text:'Look there!',audio:'media/c.wav'}],feedback_image:'media/b.webp'},
 {prompts:[],feedback:[]}
]};
const textOnly:RuntimeSpecialty={kind:'decoding',pages:[{text:'A cat sat. A dog ran.',prompts:[],feedback:[]}]};
const legacy:FormalScene={scene_id:'D7',title:'普通场景',category:'T07',runtime_enabled:true,dialogue_lines:[],segmented:{packageId:'normal',profile:'lifesay-runtime-v3',frames:2,lines:7,search:[]}};
const special:FormalScene={scene_id:'D30',title:'专项故事',category:'SP',runtime_enabled:true,dialogue_lines:[],licensed_level_id:'SP.READALOUD',segmented:{packageId:'approved',profile:'lifesay-runtime-v3',frames:1,lines:1,search:[]}};
function renderDirectory(s=special){
 state.index={revision_id:'test',runtime_gate:{runtime_enabled:true},groups:{SP:'家长专项',T07:'幼儿园'},scenes:[s,legacy],event_frames:[],word_cards:[]};
 return render(<MemoryRouter initialEntries={['/courses']}><FormalCourseListPage/></MemoryRouter>);
}
afterEach(()=>{cleanup();state.open.mockReset();vi.unstubAllGlobals()});
describe('specialty statistics',()=>{
 it('counts actual pages, unique images including feedback, and per-page unique English sentences',()=>{
  expect(summarizeSpecialty(data)).toEqual({pages:3,images:2,sentences:5});
 });
 it('does not fabricate cover art for text-only decoding or count blank markers',()=>{
  expect(summarizeSpecialty(textOnly)).toEqual({pages:1,images:0,sentences:2});
 });
 it('deduplicates capitalisation and punctuation variants within one page',()=>{
  expect(summarizeSpecialty({kind:'read_aloud',pages:[{text:'“Try again.”',prompts:[{text:'TRY AGAIN!',audio:'a'}],feedback:[{text:'Try again?',audio:'b'},{text:'…',audio:'c'}]}]})).toEqual({pages:1,images:0,sentences:1});
 });
 it('keeps a short reporting clause with a quoted question while retaining the next utterance',()=>{
  expect(summarizeSpecialty({kind:'read_aloud',pages:[{text:'“Can you hold the box?” Lina asks. “I’ll put the book in.”',prompts:[],feedback:[]}]})).toEqual({pages:1,images:0,sentences:2});
 });

 it('splits adjacent English sentences without browser Intl.Segmenter on the supported module code path',async()=>{
  const desc=Object.getOwnPropertyDescriptor(Intl,'Segmenter');
  try {
   Object.defineProperty(Intl,'Segmenter',{configurable:true,value:undefined});
   vi.resetModules();
   const fallback=(await import('../src/product/specialtyStats')).summarizeSpecialty;
   expect(fallback(textOnly)).toEqual({pages:1,images:0,sentences:2});
  } finally {if(desc)Object.defineProperty(Intl,'Segmenter',desc);}
 });
 it('uses the actual authorized specialty, without opening hidden cards or changing ordinary counts',async()=>{
  let see:((items:{isIntersecting:boolean}[])=>void)|undefined;
  vi.stubGlobal('IntersectionObserver',class{constructor(fn:typeof see){see=fn;}observe(){}disconnect(){}});
  state.open.mockResolvedValue({specialty:data});
  renderDirectory();
  expect(screen.getByText('阅读专项',{selector:'.formal-card-meta'})).toBeTruthy();
  expect(screen.getByText('2张图 · 7句')).toBeTruthy();
  expect(state.open).not.toHaveBeenCalled();
  const details=screen.getByText('阅读专项',{selector:'summary strong'}).closest('details')!;
  fireEvent.click(details.querySelector('summary')!);
  await act(async()=>see?.([{isIntersecting:true}]));
  expect(await screen.findByText('3页 · 2张图 · 5句')).toBeTruthy();
  expect(state.open).toHaveBeenCalledWith('approved','D30');
  expect(screen.queryByText('1张图 · 1句')).toBeNull();
  expect(screen.getByText('专项故事').closest('a')?.getAttribute('href')).toBe('/courses/D30');
 });
 it('falls back to a specialty label when authorized content fails and recomputes on resource change',async()=>{
  state.open.mockResolvedValueOnce({specialty:data}).mockRejectedValueOnce(new Error('not authorized'));
  renderDirectory();
  expect(await screen.findByText('3页 · 2张图 · 5句')).toBeTruthy();
  act(()=>window.dispatchEvent(new Event('lifesay-resources-changed')));
  expect(await screen.findByText('阅读专项',{selector:'.formal-card-meta'})).toBeTruthy();
  await waitFor(()=>expect(state.open).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('1张图 · 1句')).toBeNull();
 });
 it('does not let late results reinstate a stale count after resource changes',async()=>{
  let stale:((v:{specialty:RuntimeSpecialty})=>void)|undefined;
  state.open.mockImplementationOnce(()=>new Promise(r=>{stale=r})).mockResolvedValueOnce({specialty:textOnly});
  renderDirectory();
  await waitFor(()=>expect(state.open).toHaveBeenCalledTimes(1));
  act(()=>window.dispatchEvent(new Event('lifesay-resources-changed')));
  expect(await screen.findByText('1页 · 0张图 · 2句')).toBeTruthy();
  await act(async()=>stale?.({specialty:data}));
  expect(screen.queryByText('3页 · 2张图 · 5句')).toBeNull();
 });
});
