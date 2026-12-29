// @vitest-environment jsdom
import React, {Suspense} from 'react';
import {act,cleanup,render,screen} from '@testing-library/react';
import {flushSync} from 'react-dom';
import {afterEach,expect,it,vi} from 'vitest';
const stats=vi.hoisted(()=>({moduleLoads:0}));
vi.mock('../src/product/FormalLearning',()=>{stats.moduleLoads++;return {FormalCourseListPage:({title='list'}:{title?:string})=><p>{title}</p>,FormalCourseScenePage:()=><p>scene-ready</p>}});
import {FormalCourseList,FormalCourseScene} from '../src/product/formalRouteEntry';
afterEach(cleanup);
const list=(title:string)=><Suspense fallback={<p>loading</p>}><FormalCourseList title={title}/></Suspense>;
const scene=()=> <Suspense fallback={<p>loading</p>}><FormalCourseScene/></Suspense>;
it('directory then first detail uses the same resolved lazy route; no second suspense fallback',async()=>{
  const v=render(list('home-list'));await screen.findByText('home-list');
  await act(async()=>{flushSync(()=>v.rerender(scene()));expect(screen.getByText('scene-ready')).toBeTruthy();expect(screen.queryByText('loading')).toBeNull();});
  await act(async()=>{flushSync(()=>v.rerender(list('learn-list')));expect(screen.getByText('learn-list')).toBeTruthy();expect(screen.queryByText('loading')).toBeNull()});
  expect(stats.moduleLoads).toBe(1);
});
