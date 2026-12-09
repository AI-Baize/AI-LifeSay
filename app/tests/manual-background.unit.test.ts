import { beforeEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({play:vi.fn(),cacheClip:vi.fn(),discardCache:vi.fn(),licensedAudioBytes:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'android'},registerPlugin:()=>mocks}));
vi.mock('../src/product/formalCourseData',()=>({formalPackageBase:'/course/'}));
vi.mock('../src/security/courseVault',()=>({encryptedCourses:false,decryptCourseFile:vi.fn()}));
vi.mock('../src/security/licensedAsset',()=>({isLicensedAsset:(s:string)=>s.includes('__licensed'),licensedAudioBytes:mocks.licensedAudioBytes}));
import { startManualListening } from '../src/product/listeningNative';
const base={scenes:['A','B'],kind:'rhyme' as const,scene:1,line:0,positionMs:199};
beforeEach(()=>{vi.resetAllMocks();mocks.discardCache.mockResolvedValue(undefined);});
it('starts bundled files without cached copies', async()=>{
  expect(await startManualListening(base)).toBe(true);
  expect(mocks.play).toHaveBeenCalledWith(base);
  expect(mocks.cacheClip).not.toHaveBeenCalled();
});
it('stages authorized clips in the selected order and transfers cleanup ownership only once', async()=>{
  const first=new Uint8Array([1,2,3]),second=new Uint8Array([4,5,6]);
  mocks.licensedAudioBytes.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  expect(await startManualListening(base,[{id:'B',speed:1,assets:async()=>['__licensed/B/p1','__licensed/B/p2']}])).toBe(true);
  const request=mocks.play.mock.calls[0]![0];
  expect(request).toEqual({...base,cache:expect.any(String),caches:{B:{cache:expect.any(String),scene:0,speed:1}}});
  expect(mocks.cacheClip.mock.calls.map(x=>[x[0].cache,x[0].line,x[0].data])).toEqual([[request.cache,0,'AQID'],[request.cache,1,'BAUG']]);
  expect([...first,...second]).toEqual([0,0,0,0,0,0]);
  expect(mocks.discardCache).not.toHaveBeenCalled();
});
it('clears a partially sealed queue if navigating away during preparation', async()=>{
  let current=true;
  mocks.licensedAudioBytes.mockImplementationOnce(async()=>new Uint8Array([1,2,3]));
  mocks.cacheClip.mockImplementationOnce(async()=>{current=false;});
  expect(await startManualListening(base,[{id:'B',speed:1,assets:async()=>['__licensed/B/p1','__licensed/B/p2']}],()=>current)).toBe(false);
  expect(mocks.play).not.toHaveBeenCalled();
  expect(mocks.discardCache).toHaveBeenCalledWith({cache:mocks.cacheClip.mock.calls[0]![0].cache});
});
it('does not start if authorization fails, reports the error and cleans as needed', async()=>{
  mocks.licensedAudioBytes.mockRejectedValueOnce(Error('no license'));
  await expect(startManualListening(base,[{id:'B',speed:1,assets:async()=>['__licensed/B/p1']}])).rejects.toThrow('no license');
  expect(mocks.play).not.toHaveBeenCalled();
  expect(mocks.discardCache).toHaveBeenCalledOnce();
});