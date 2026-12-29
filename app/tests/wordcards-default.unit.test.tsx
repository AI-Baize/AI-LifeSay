// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FormalCourseScenePage } from '../src/product/FormalLearning';
import type { CourseIndex, FormalScene, WordCard } from '../src/product/formalCourseData';

const fixture = vi.hoisted(() => ({index: null as CourseIndex|null, playback:vi.fn()}));
vi.mock('../src/product/formalCourseData', ()=>({
  useCourseIndex:()=>({index:fixture.index,error:'',catalogNotice:''}),
  courseAssetBase:'/course-package/',formalPackageBase:'/course-package/formal-v1.1/'
}));
vi.mock('../src/product/store',()=>({useProductStore:(pick:(state:unknown)=>unknown)=>pick({data:{prefs:{auto:false,echoPause:'standard'}}})}));
vi.mock('../src/security/courseVault',()=>({courseResourceUrl:(path:string)=>Promise.resolve(path),encryptedCourses:false,releaseCourseUrl:()=>undefined}));
vi.mock('../src/security/CourseImage',()=>({CourseImage:({src,alt}:{src:string,alt:string})=><img src={src} alt={alt}/>}));
vi.mock('../src/services/audio',()=>({cancelAudio:()=>undefined}));
vi.mock('../src/services/tts',()=>({cancelSpeech:()=>undefined}));
vi.mock('../src/services/coursePlayback',()=>({CoursePlayback:class {
  token=0;
  cancel(){this.token++;}
  pause(){}
  resume(){}
  play(){fixture.playback(); return Promise.resolve(true);}
  say(){fixture.playback(); return Promise.resolve(true);}
  wait(){return Promise.resolve(true);}
}}));

const sid='VOC-SCENE';
const card=(word_en:string, extra:Partial<WordCard>={}):WordCard=>({
  asset_id:word_en,word_en,image:word_en+'.webp',audio_asset:word_en+'.mp3',source_scenes:[sid],...extra
});
function enter(kind:'legacy'|'ordinary-v3'|'specialty-v3') {
 const scene:FormalScene={scene_id:sid,title:'找衣服',category:'house',runtime_enabled:true,dialogue_lines:[
   {line_id:'line-1',source_order:1,speaker_label:'妈妈',text_en:'Put on your hat.',audio_asset:'line.mp3',audio_enabled:true}
 ],...(kind!=='legacy'?{segmented:{packageId:'synthetic',frames:2,lines:1,search:[],profile:'lifesay-runtime-v3'}}:{})};
 if(kind==='specialty-v3') scene.specialty={kind:'decoding',pages:[
   {text:'Put on your hat.',prompts:[],feedback:[{text:'A separate demonstration.',audio:'feedback.mp3'}]},
   {text:'Now we go.',prompts:[],feedback:[]}
 ]};
 fixture.index={revision_id:'synthetic',runtime_gate:{runtime_enabled:true},groups:{house:'日常'},scenes:[scene],
   event_frames:[0,1].map(i=>({scene_id:sid,event_frame_id:'frame-'+i,branch_id:'common',index:i,line_ids:['line-1'],image:'hero.webp',...(kind==='legacy'?{}:{next:i===0?1:null})})),
   word_cards:[
     card('hat',kind==='legacy'?{}:{reveal:'parent_after_demo'}),
     card('coat',kind==='legacy'?{}:{reveal:'parent_after_demo'}),
     card('shoe',{source_scenes:['different-scene']}),
   ]};
 render(<MemoryRouter initialEntries={['/courses/'+sid+'?origin=play&play=read&mode=read']}><Routes><Route path="/courses/:sceneId" element={<FormalCourseScenePage/>}/></Routes></MemoryRouter>);
}
function visibleCards() {
 const disclosure=document.querySelector<HTMLDetailsElement>('details.formal-wordcards');
 expect(disclosure?.open).toBe(true);
 expect(screen.getByRole('button',{name:'hat'})).toBeTruthy();
 expect(within(screen.getByRole('region',{name:'扩展词'})).getByRole('button',{name:'coat'})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'shoe'})).toBeNull();
 expect(screen.queryByRole('button',{name:'播放本页后查看词卡'})).toBeNull();
}
afterEach(()=>{cleanup();fixture.playback.mockClear();});
describe('immediate whole-scene cards',()=>{
 it('keeps built-in cards and extensions open on the initial scene frame',()=>{
  enter('legacy');
  visibleCards();
 });
 it('shows authorized v3 cards even on first frame before playback and keeps them while paging',()=>{
  enter('ordinary-v3');
  visibleCards();
  expect(fixture.playback).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'下一张'}));
  visibleCards();
  expect(fixture.playback).not.toHaveBeenCalled();
 });
 it('shows specialty v3 cards on first page without opening or advancing the separate feedback',()=>{
  enter('specialty-v3');
  visibleCards();
  const parent = screen.getByText('查看示范').closest('details');
  expect(parent?.open).toBe(false);
  expect(fixture.playback).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'下一张'}));
  visibleCards();
 });
});

