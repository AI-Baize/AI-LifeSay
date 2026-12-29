// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,fireEvent,waitFor} from '@testing-library/react';
import {StandaloneListenEntry,type StandalonePort} from '../src/product/StandaloneListenEntry';
vi.mock('../src/product/StandaloneProofExchange',()=>({StandaloneProofExchange:()=>null}));
afterEach(cleanup);
it('does not infer caregiver consent or use a preschool age for younger children, and joins stored titles as cards after verified opening',async()=>{
 const song={id:'song',title:'新音乐',kind:'rhythm' as const,pages:[{image:'a.webp',audio:'a.wav',cues:[]}]};
 const openStored=vi.fn(async()=>({handle:'h',scope:'scope',catalogDigest:'digest',catalog:[song]}));
 const closeArchive=vi.fn(async()=>{});
 const port:StandalonePort={status:async()=>({available:true}),openFromPicker:vi.fn(),listStored:async()=>({stored:[{archiveHash:'archive',scope:'scope',kind:'rhythm',paid:true}]}),openStored,closeArchive,readImage:async()=>({mime:'image/webp',data:btoa('RIFF0000WEBP')}),playProtected:vi.fn(),stop:vi.fn()};
 const {rerender,queryByText,getByRole}=render(<StandaloneListenEntry onlyKind="rhythm" port={port} catalogOnly catalogAge="12" catalogCaregiver/>);
 await waitFor(()=>expect(queryByText(/实际月龄/)).toBeTruthy());
 expect(openStored).not.toHaveBeenCalled();
 rerender(<StandaloneListenEntry onlyKind="rhythm" port={port} catalogOnly catalogAge="40" catalogCaregiver={false}/>);
 await waitFor(()=>expect(queryByText(/确认家长陪同/)).toBeTruthy());expect(openStored).not.toHaveBeenCalled();
 rerender(<StandaloneListenEntry onlyKind="rhythm" port={port} catalogOnly catalogAge="40" catalogCaregiver/>);
 await waitFor(()=>expect(getByRole('button',{name:/新音乐/})).toBeTruthy());
 expect(openStored).toHaveBeenCalledWith({archiveHash:'archive',requestedKind:'rhythm',ageMonths:40,caregiverPresent:true});
 expect(closeArchive).toHaveBeenCalledWith({handle:'h'});
 expect(queryByText('已导入资源')).toBeNull();expect(queryByText('导入音乐资源')).toBeNull();
 rerender(<StandaloneListenEntry onlyKind="rhythm" port={port} catalogOnly catalogAge="40" catalogCaregiver filter="not found"/>);
 expect(queryByText('新音乐')).toBeNull();
 rerender(<StandaloneListenEntry onlyKind="rhythm" port={port} catalogOnly catalogAge="40" catalogCaregiver filter="新"/>);
 fireEvent.click(getByRole('button',{name:/新音乐/}));
 await waitFor(()=>expect(getByRole('article',{name:'新音乐'})).toBeTruthy());
 expect(openStored).toHaveBeenCalledTimes(2);
});