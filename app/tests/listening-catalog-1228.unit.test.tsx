// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,fireEvent,waitFor} from '@testing-library/react';
import {useState} from 'react';
import {ListeningAgeFilter,matchesAgeStage,schoolAgeSelected,type AgeSelection} from '../src/product/ListeningAgeFilter';
import {StandaloneListenEntry,type StandalonePort} from '../src/product/StandaloneListenEntry';
vi.mock('../src/product/StandaloneProofExchange',()=>({StandaloneProofExchange:()=>null}));
afterEach(cleanup);
function Probe(){const [selection,S]=useState<AgeSelection>([]),[age,A]=useState(''),[caregiver,C]=useState(false);return <><ListeningAgeFilter selection={selection} actualAge={age} caregiver={caregiver} onSelection={s=>{S(s);A('');C(false)}} onAge={a=>{A(a);C(false)}} onCaregiver={C}/><output>{JSON.stringify(selection)}</output></>}
it('lets users combine age ranges, select all and restrict actual admission age to selected preschool ages',()=>{
 const {getByRole,queryByRole,getByText}=render(<Probe/>);fireEvent.click(getByRole('button',{name:'孩子月龄，多选'}));
 fireEvent.click(getByRole('checkbox',{name:'0–5 个月'}));fireEvent.click(getByRole('checkbox',{name:'24–35 个月'}));
 expect(getByRole('status').textContent).toContain('24');expect(queryByRole('combobox')).toBeNull();
 fireEvent.click(getByRole('checkbox',{name:'48–59 个月'}));fireEvent.click(getByText('查看更多亲子音乐'));const select=getByRole('combobox') as HTMLSelectElement;
 expect([...select.options].map(x=>x.value)).toEqual(['',...Array.from({length:12},(_,i)=>String(48+i))]);
 fireEvent.change(select,{target:{value:'50'}});fireEvent.click(getByRole('checkbox',{name:'家长陪同使用'}));
 fireEvent.click(getByRole('checkbox',{name:'全部（0–71 个月）'}));expect(getByRole('status').textContent).toBe('[]');
 expect((getByRole('combobox') as HTMLSelectElement).value).toBe('');expect(queryByRole('checkbox',{name:'家长陪同使用'})).toBeNull();fireEvent.click(getByRole('button',{name:'完成'}));expect(getByRole('button',{name:'孩子月龄，多选'}).textContent).toContain('全部');
 expect(matchesAgeStage([1,25],'0–5 个月')).toBe(true);expect(matchesAgeStage([1,25],'6–11 个月')).toBe(false);expect(schoolAgeSelected([1,25])).toBe(false); fireEvent.click(getByRole('button',{name:'孩子月龄，多选'}));fireEvent.click(getByRole('button',{name:'按具体月龄选择'}));fireEvent.click(getByRole('checkbox',{name:'36 月',exact:true}));fireEvent.click(getByRole('checkbox',{name:'71 月',exact:true}));if(!queryByRole('combobox'))fireEvent.click(getByText('查看更多亲子音乐'));expect([...((getByRole('combobox') as HTMLSelectElement).options)].map(o=>o.value)).toEqual(['','36','71']);
});
it('joins only verified story catalog records, applies search and deduplicates identical scope/item',async()=>{
 const item={id:'story-1',title:'测试故事',kind:'story' as const,pages:[{image:'a.webp',audio:'a.wav',cues:[]}]};
 const openStored=vi.fn(async()=>({handle:'h',scope:'scope',catalogDigest:'d',catalog:[item]}));
 const port:StandalonePort={status:async()=>({available:true}),openFromPicker:vi.fn(),listStored:async()=>({stored:['one','two'].map(archiveHash=>({archiveHash,scope:'scope',kind:'story',paid:true}))}),openStored,closeArchive:vi.fn(async()=>{}),readImage:async()=>({mime:'image/webp',data:btoa('RIFF0000WEBP')}),playProtected:vi.fn(),stop:vi.fn(async()=>{})};
 const {getByRole,queryByText,rerender}=render(<StandaloneListenEntry port={port} onlyKind="story" catalogOnly catalogAge="50" catalogCaregiver filter="测试"/>);
 await waitFor(()=>expect(getByRole('button',{name:/测试故事/})).toBeTruthy());expect(queryByText('已导入资源')).toBeNull();expect(queryByText('导入故事资源')).toBeNull();
 fireEvent.click(getByRole('button',{name:/测试故事/}));await waitFor(()=>expect(getByRole('article',{name:'测试故事'})).toBeTruthy());expect(getByRole('button',{name:'返回'})).toBeTruthy();
 fireEvent.click(getByRole('button',{name:'返回'}));await waitFor(()=>expect(getByRole('button',{name:/测试故事/})).toBeTruthy());
 rerender(<StandaloneListenEntry port={port} onlyKind="story" catalogOnly catalogAge="50" catalogCaregiver filter="其他"/>);expect(queryByText('测试故事')).toBeNull();
});
