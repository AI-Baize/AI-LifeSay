// @vitest-environment jsdom
import {vi,it,expect,afterEach} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import FormalResourceCenter from '../src/security/FormalResourceCenter';
const x=vi.hoisted(()=>({quiet:vi.fn(()=>Promise.resolve()),confirm:vi.fn(()=>Promise.resolve({pages:[]})),cancelSpeech:vi.fn()}));
vi.mock('../src/product/listeningNative',()=>({androidListening:true,listeningNative:{readerQuiet:x.quiet}}));
vi.mock('../src/services/tts',()=>({cancelSpeech:x.cancelSpeech}));
vi.mock('../src/security/formalLevelImport',()=>({listFormalLevels:async()=>[],openFormalControlledReader:async()=>({catalog:[{id:'A',title:'SECRET HINT',count:4}],openBook:async()=>({count:4,readPage:(i:number)=>'p'+i,revealAfter:x.confirm})})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const start=()=>render(<MemoryRouter initialEntries={['/settings/resources?reader=SP.DECODING%3Aabcd']}><FormalResourceCenter/></MemoryRouter>);
it('enters through resource reader, waits for native quiet, omits answers and stops HTML/TTS throughout first read',async()=>{
 let accept!:()=>void;x.quiet.mockImplementationOnce(()=>new Promise(resolve=>{accept=resolve}));
 const existing=document.createElement('audio');const pause=vi.spyOn(existing,'pause').mockImplementation(()=>undefined);document.body.append(existing);
 try{start();fireEvent.click(await screen.findByRole('button',{name:/SECRET HINT/}));
 await screen.findByText('正在进入安静阅读…');expect(screen.queryByText('p0')).toBeNull();expect(pause).toHaveBeenCalledOnce();expect(x.cancelSpeech).toHaveBeenCalledOnce();
 accept();await screen.findByText('p0');expect(screen.queryByText(/SECRET HINT|第 1 \/ 4 页/)).toBeNull();
 fireEvent(existing,new Event('play'));expect(pause).toHaveBeenCalledTimes(2);
 for(let i=0;i<3;i++)fireEvent.click(screen.getByRole('button',{name:'下一页'}));
 fireEvent.click(screen.getByRole('button',{name:'家长确认：已完成首次阅读'}));
 await screen.findByRole('heading',{name:'SECRET HINT'});
 await waitFor(()=>expect(x.quiet.mock.calls.map((c:any)=>c[0].active)).toEqual([true,false]));
 expect(screen.getByRole('button',{name:'打开全书音频'})).toBeTruthy();
 }finally{existing.remove();}
});
it('returns to catalog without reopening background audio',async()=>{
 start();fireEvent.click(await screen.findByRole('button',{name:/SECRET HINT/}));await screen.findByText('p0');
 fireEvent.click(screen.getByRole('button',{name:'退出首读'}));await screen.findByRole('button',{name:/SECRET HINT/});
 await waitFor(()=>expect(x.quiet.mock.calls.map((c:any)=>c[0].active)).toEqual([true,false]));expect(x.confirm).not.toHaveBeenCalled();
});
