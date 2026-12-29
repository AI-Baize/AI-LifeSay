// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import KidsReading from '../src/product/KidsReading';
const mock=vi.hoisted(()=>({say:vi.fn(async()=>true),admit:vi.fn(async()=>({ok:true})),record:vi.fn(),cancel:vi.fn(),state:{data:{prefs:{echoPause:'short'},learningHistory:[]},recordLearning:vi.fn()}}));
vi.mock('@capacitor/app',()=>({App:{addListener:vi.fn(async()=>({remove:vi.fn()}))}}));
vi.mock('../src/product/listeningNative',()=>({androidListening:false,listeningNative:{status:vi.fn()},pauseManualForForeground:mock.admit,protectedBackgroundPlaying:vi.fn(async()=>false)}));
vi.mock('../src/product/store',()=>({useProductStore:Object.assign((fn:(s:any)=>unknown)=>fn(mock.state),{getState:()=>mock.state})}));
vi.mock('../src/services/audio',()=>({cancelAudio:vi.fn()}));
vi.mock('../src/security/courseVault',()=>({courseResourceUrl:vi.fn(async()=>'/local.wav'),releaseCourseUrl:vi.fn()}));
vi.mock('../src/security/CourseImage',()=>({CourseImage:({src,alt}:{src:string;alt:string})=><img src={src} alt={alt}/>}));
vi.mock('../src/services/coursePlayback',()=>({CoursePlayback:class {token=0;paused=false;cancel(){this.token++;this.paused=false;mock.cancel()}pause(){this.paused=true}resume(){this.paused=false}async wait(_n:number,token:number){return token===this.token}async say(t:string){return mock.say(t)}async play(){return true}}}));
vi.mock('../src/product/formalCourseData',()=>{
 const line=(line_id:string,text_en:string)=>({line_id,text_en,text_zh:'测试',audio_enabled:false});
 const scenes=[{scene_id:'A',title:'场景甲',category:'C01',category_title:'家庭',runtime_enabled:true,dialogue_lines:[line('a1','one'),line('a2','two'),line('a3','three')]},{scene_id:'B',title:'场景乙',category:'C01',category_title:'家庭',runtime_enabled:true,dialogue_lines:[line('b1','four')]}];
 const frame=(scene_id:string,i:number,line_ids:string[])=>({scene_id,index:i,event_frame_id:scene_id+i,branch_id:'common',image:scene_id+i+'.webp',line_ids});
 const index={revision_id:'fixture',runtime_gate:{runtime_enabled:true},groups:{C01:'家庭'},scenes,event_frames:[frame('A',0,['a1','a2']),frame('A',1,['a3']),frame('B',0,['b1'])],word_cards:[]};
 return {useCourseIndex:()=>({index,error:''}),courseAssetBase:'/images/',formalPackageBase:'/audio/'};
});
beforeEach(()=>{localStorage.clear();vi.clearAllMocks();mock.admit.mockResolvedValue({ok:true});Object.defineProperty(document,'hidden',{configurable:true,value:false});vi.stubGlobal('scrollTo',vi.fn());HTMLDialogElement.prototype.showModal=function(){this.open=true};HTMLDialogElement.prototype.close=function(){this.open=false};});
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
async function setup(){
 render(<KidsReading leave={vi.fn()} goTab={vi.fn()}/>);
 expect(screen.getByRole('button',{name:'听读'}).getAttribute('aria-pressed')).toBe('true');
 fireEvent.click(screen.getByRole('button',{name:/选择场景\s*›/}));
 fireEvent.click(screen.getByRole('button',{name:/家庭/}));
 fireEvent.click(screen.getByRole('checkbox',{name:'场景甲'}));fireEvent.click(screen.getByRole('checkbox',{name:'场景乙'}));
 fireEvent.click(screen.getByRole('button',{name:'完成选择'}));fireEvent.click(screen.getByRole('button',{name:'确认选择'}));fireEvent.click(screen.getByRole('button',{name:'开始阅读'}));
 await screen.findByRole('heading',{name:'场景甲'});expect(mock.say).not.toHaveBeenCalled();
}
it('default listen, whole page, per-line speaker, next image, next scene and save direct exit',async()=>{
 await setup();
 fireEvent.click(screen.getByRole('button',{name:/本页全部对话/}));expect(screen.getByRole('button',{name:/two/})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:/two/}));
 await waitFor(()=>expect(mock.say).toHaveBeenLastCalledWith('two'));
 await waitFor(()=>expect(screen.getByRole('button',{name:'▶ 重听'})).toBeTruthy());
 fireEvent.click(screen.getByRole('button',{name:'▶ 重听'}));await waitFor(()=>expect(mock.say).toHaveBeenLastCalledWith('two'));
 await waitFor(()=>expect(screen.getByRole('button',{name:'▶ 重听'})).toBeTruthy());
 fireEvent.click(screen.getByRole('button',{name:'下一张 ›'}));
 await waitFor(()=>expect(mock.say).toHaveBeenLastCalledWith('three'));await screen.findByRole('button',{name:'▶ 重听'});expect(screen.queryByRole('heading',{name:'阅读完成'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'完成 ›'}));await screen.findByText('这场读完啦！');expect(mock.say.mock.calls.map(x=>x[0])).toEqual(['two','one','two','three']);
 fireEvent.click(screen.getByRole('button',{name:'下一场'}));await screen.findByRole('heading',{name:'场景乙'});
 await waitFor(()=>expect(mock.say).toHaveBeenLastCalledWith('four'));await screen.findByRole('button',{name:'▶ 重听'});expect(screen.queryByRole('heading',{name:'阅读完成'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'完成 ›'}));await screen.findByRole('heading',{name:'阅读完成'});
 expect((screen.getByRole('button',{name:'下一场'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'结束本轮'}));await screen.findByRole('heading',{name:'准备今天的阅读'});
 expect(JSON.parse(localStorage.getItem('lifesay-kid-reading-v1')!).scene).toBe(1);expect(screen.getByRole('button',{name:'继续阅读'})).toBeTruthy();
});
it('opening does not create history; exiting direct preserves current position without F',async()=>{
 await setup();expect(mock.state.recordLearning).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'退出'}));await screen.findByRole('heading',{name:'准备今天的阅读'});
 expect(screen.queryByText('退出儿童模式？')).toBeNull();expect(JSON.parse(localStorage.getItem('lifesay-kid-reading-v1')!).frame).toBe(0);
});function drag(el:Element,dx:number,dy=0){
 const make=(type:string,x:number,y:number)=>Object.assign(new Event(type,{bubbles:true,cancelable:true}),{isPrimary:true,pointerId:1,button:0,clientX:x,clientY:y});
 fireEvent(el,make('pointerdown',200,100));fireEvent(el,make('pointerup',200+dx,100+dy));
}
it('left/right picture gestures and E left swipe are user controlled; vertical gestures do not switch',async()=>{
 await setup();
 const picture=()=>screen.getByRole('button',{name:'播放当前图片'}).parentElement!;
 drag(picture(),0,100);expect(mock.say).not.toHaveBeenCalled();
 drag(picture(),80);expect(mock.say).not.toHaveBeenCalled(); // first page boundary
 drag(picture(),-100);await waitFor(()=>expect(mock.say).toHaveBeenLastCalledWith('three'));await screen.findByRole('button',{name:'▶ 重听'});expect(screen.queryByRole('heading',{name:'阅读完成'})).toBeNull();drag(picture(),-100);await screen.findByText('本轮位置已保留');
 expect(mock.say).toHaveBeenLastCalledWith('three');
 const end=screen.getByRole('region',{name:'阅读完成'});drag(end,100);expect(mock.say).toHaveBeenLastCalledWith('three');
 drag(end,-100);await waitFor(()=>expect(mock.say).toHaveBeenLastCalledWith('four'));
 await screen.findByRole('button',{name:'▶ 重听'});drag(picture(),-100);await screen.findByText('这场读完啦！');
 drag(screen.getByRole('region',{name:'阅读完成'}),-100);expect(mock.say.mock.calls.map(x=>x[0])).toEqual(['three','four']);
});
it('mode precedes scene picker; prominent complete title and modal group cancel/apply',async()=>{
 render(<KidsReading leave={vi.fn()} goTab={vi.fn()}/>);
 const mode=screen.getByRole('heading',{name:'学习模式'}), select=screen.getByRole('button',{name:/选择场景\s*›/});
 expect(Boolean(mode.compareDocumentPosition(select)&Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
 fireEvent.click(select);
 expect(screen.getByRole('heading',{name:'选择场景'})).toBeTruthy();
 expect(screen.queryByRole('checkbox',{name:'场景甲'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/家庭/}));
 expect(screen.getByRole('dialog',{name:'家庭 · 选择小场景'})).toBeTruthy();
 fireEvent.click(screen.getByRole('checkbox',{name:'场景甲'}));fireEvent.click(screen.getByRole('button',{name:'取消'}));
 expect((screen.getByRole('button',{name:'确认选择'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:/家庭/}));
 expect((screen.getByRole('checkbox',{name:'场景甲'}) as HTMLInputElement).checked).toBe(false);
 fireEvent.click(screen.getByRole('checkbox',{name:'场景甲'}));fireEvent.click(screen.getByRole('button',{name:'完成选择'}));
 expect(screen.getByRole('button',{name:'已选 1'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'确认选择'}));expect(screen.getByRole('button',{name:'开始阅读'})).toBeTruthy();
});
it('last picture may be deliberately completed before audio finishes without marking unread scene complete',async()=>{
 localStorage.setItem('lifesay-kid-reading-v1',JSON.stringify({ids:['A'],scene:0,frame:1,mode:'tap',readFrames:[],versions:['fixture']}));
 render(<KidsReading leave={vi.fn()} goTab={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'继续阅读'}));await screen.findByRole('heading',{name:'场景甲'});
 expect(mock.say).not.toHaveBeenCalled();
 drag(screen.getByRole('button',{name:'播放当前图片'}).parentElement!,-100);
 expect(screen.getByText('本轮位置已保留')).toBeTruthy();expect(mock.say).not.toHaveBeenCalled();
 expect(mock.state.recordLearning).not.toHaveBeenCalled();
});
