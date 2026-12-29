// @vitest-environment jsdom
import React from 'react';
import {act,cleanup,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({merge:vi.fn(),resolve:undefined as undefined|((x:any)=>void)}));
vi.mock('../src/security/courseVault',()=>({encryptedCourses:false,readEncryptedIndex:vi.fn()}));
vi.mock('../src/security/licensedSceneIndex',()=>({mergeLicensedScenes:mock.merge}));
vi.mock('../src/security/freeR17Music',()=>({withFreeR17Music:(x:any)=>x}));
const base={revision_id:'base',runtime_gate:{runtime_enabled:true},groups:{},scenes:[{scene_id:'A'},{scene_id:'B'}],event_frames:[],word_cards:[]};
afterEach(()=>cleanup());
it('renders resolved directory synchronously for A → B → list and isolates paid scene',async()=>{
 vi.stubEnv('MODE','release-prep');vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>base})));
 mock.merge.mockImplementation(async (b:any,id?:string)=>({...b,revision_id:id??'directory'}));
 const {useCourseIndex}=await import('../src/product/formalCourseData');
 const seen:string[]=[];
 function View({id}:{id?:string}){const {index}=useCourseIndex(id);seen.push(index?.revision_id??'loading');return <span>{index?.revision_id??'loading'}</span>}
 const v=render(<View/>);await screen.findByText('directory');
 seen.length=0;v.rerender(<View id="A"/>);expect(seen[0]).toBe('directory');
 seen.length=0;v.rerender(<View id="B"/>);expect(seen[0]).toBe('directory');
 seen.length=0;v.rerender(<View/>);expect(seen[0]).toBe('directory');
 seen.length=0;v.rerender(<View id="PAID"/>);expect(seen[0]).toBe('loading');await screen.findByText('PAID');
 act(()=>window.dispatchEvent(new Event('lifesay-resources-changed')));await waitFor(()=>expect(mock.merge).toHaveBeenCalledTimes(3));
});
it('does not publish old generation data when a resource change races an async read',async()=>{
 vi.stubEnv('MODE','release-prep');let resolve!: (x:any)=>void;
 mock.merge.mockImplementationOnce(()=>new Promise(r=>{resolve=r})).mockImplementation(async(b:any)=>({...b,revision_id:'new'}));
 const {loadIndex}=await import('../src/product/formalCourseData');
 act(()=>window.dispatchEvent(new Event('lifesay-resources-changed')));
 const old=loadIndex('A');await waitFor(()=>expect(resolve).toBeDefined());
 act(()=>window.dispatchEvent(new Event('lifesay-resources-changed')));
 const fresh=await loadIndex('A');resolve({...base,revision_id:'old'});await old;
 expect(fresh.revision_id).toBe('new');expect((await loadIndex('B')).revision_id).toBe('new');
});
it('clears a paid snapshot on revocation and never returns it for another paid scene',async()=>{
 vi.stubEnv('MODE','release-prep');let allowed=true;
 mock.merge.mockImplementation(async(b:any,id?:string)=>({...b,revision_id:id&&allowed?id:'denied'}));
 const {loadIndex}=await import('../src/product/formalCourseData');
 act(()=>window.dispatchEvent(new Event('lifesay-resources-changed')));
 expect((await loadIndex('PAID1')).revision_id).toBe('PAID1');
 expect((await loadIndex('PAID2')).revision_id).toBe('PAID2');
 allowed=false;act(()=>window.dispatchEvent(new Event('lifesay-resources-changed')));
 expect((await loadIndex('PAID1')).revision_id).toBe('denied');
});
