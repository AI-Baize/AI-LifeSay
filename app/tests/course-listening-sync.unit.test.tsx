// @vitest-environment jsdom
import {vi,it,expect,afterEach} from 'vitest';
import {act,cleanup,fireEvent,render} from '@testing-library/react';
import {CourseStoryPlayback,nativeQueueMatches} from '../src/product/ListenCenter';
const mock=vi.hoisted(()=>({ status:vi.fn(),seek:vi.fn(async()=>{}) }));
vi.mock('../src/product/listeningNative',()=>({androidListening:true,listeningNative:mock}));
vi.mock('../src/security/CourseImage',()=>({CourseImage:({src}:{src:string})=><img src={src} alt=""/>}));
afterEach(()=>{cleanup();vi.useRealTimers();});
for(const kind of ['story','rhythm'] as const) {
  it('follows native cue and image through gaps and page transitions: '+kind,async()=>{
    vi.useFakeTimers();
    const status=(line:number,positionMs:number)=>mock.status.mockResolvedValue({manual:true,status:'playing',identity:String.raw`["S\/M"]`,kind:kind==='story'?'story':'rhyme',line,positionMs});
    const line=(text:string,start=0.5)=>({text,start,end:start+0.4,speaker:'narrator'});
    status(0,0);
    const {container,getByRole}=render(<CourseStoryPlayback onStarted={()=>{}} entry={{
      scene:{scene_id:'S',title:'Test',runtime_enabled:true,category:'test',dialogue_lines:[]},
      media:{id:'M',title:'Test',kind,pages:[
        {image:'one.webp',audio:'one.wav',cues:[line('First'),line('Second',2)]},
        {image:'two.webp',audio:'two.wav',cues:[line('Third')]},
      ]},cover:'cover.webp',translations:new Map([['First','一'],['Second','二'],['Third','三']]),
    }}/>);
    const reading=()=>container.querySelector('article > .ux-story-text')!.textContent;
    const image=()=>container.querySelector('article > .ux-story-pictures img')!.getAttribute('src');
    const tick=()=>act(async()=>{await vi.advanceTimersByTimeAsync(205);});
    await tick();expect(reading()).toBe('First一');expect(image()).toMatch(/one.webp$/);
    expect(container.querySelector('details')!.open).toBe(true);
    expect(container.querySelectorAll('details li')).toHaveLength(2);
    status(0,2100);await tick();expect(reading()).toBe('Second二');
    status(0,3000);await tick();expect(reading()).toBe('Second二');
    status(1,0);await tick();expect(reading()).toBe('Third三');expect(image()).toMatch(/two.webp$/);
    fireEvent.click(getByRole('button',{name:/Second/}));expect(mock.seek).toHaveBeenLastCalledWith({scene:0,line:0,positionMs:2000});
  });
}

it('matches exact ordered native queue IDs, rejecting invalid or unrelated state',()=>{
  expect(nativeQueueMatches('["S/M","X"]','["S/M","X"]')).toBe(true);
  expect(nativeQueueMatches('["X","S/M"]','["S/M","X"]')).toBe(false);
  expect(nativeQueueMatches('["S/M-extra"]','["S/M"]')).toBe(false);
  expect(nativeQueueMatches('{"id":"S/M"}','["S/M"]')).toBe(false);
  expect(nativeQueueMatches('not JSON','["S/M"]')).toBe(false);
});
