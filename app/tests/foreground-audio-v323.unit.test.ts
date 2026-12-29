// @vitest-environment jsdom
import {vi,it,expect,beforeEach} from 'vitest';
const m=vi.hoisted(()=>({status:vi.fn(),control:vi.fn(),protectedStatus:vi.fn(),protectedPause:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'android'},registerPlugin:(name:string)=>name==='LifeSayListening'?{status:m.status,control:m.control}:{foregroundPlaybackStatus:m.protectedStatus,pauseForForeground:m.protectedPause}}));
vi.mock('../src/product/offscreenFamilyCatalog',()=>({familyAssetUrl:()=>''}));
vi.mock('../src/product/formalCourseData',()=>({formalPackageBase:''}));
import {pauseManualForForeground} from '../src/product/listeningNative';
beforeEach(()=>{vi.resetAllMocks();m.protectedStatus.mockResolvedValue({playing:false});m.protectedPause.mockResolvedValue({paused:true});});
it('pauses a manual native listening queue and waits for confirmed pause without stopping it',async()=>{
 m.status.mockResolvedValueOnce({status:'playing',manual:true}).mockResolvedValue({status:'paused',manual:true});
 expect(await pauseManualForForeground()).toEqual({ok:true});
 expect(m.control).toHaveBeenCalledExactlyOnceWith({action:'pause'});
});
it('keeps timer priority, does not pause scheduled listening or start another lane',async()=>{
 m.status.mockResolvedValue({status:'playing',manual:false});
 expect((await pauseManualForForeground()).ok).toBe(false);expect(m.control).not.toHaveBeenCalled();expect(m.protectedPause).not.toHaveBeenCalled();
});
it('pauses the protected native media lane before starting current foreground; checks readback',async()=>{
 m.status.mockResolvedValue({status:'idle'});m.protectedStatus.mockResolvedValueOnce({playing:true}).mockResolvedValue({playing:false});
 expect(await pauseManualForForeground()).toEqual({ok:true});expect(m.protectedPause).toHaveBeenCalledTimes(1);expect(m.control).not.toHaveBeenCalled();
});
it('rejects stale request and protected media that has not paused',async()=>{
 m.status.mockResolvedValue({status:'idle'});m.protectedStatus.mockResolvedValue({playing:true});
 expect((await pauseManualForForeground()).ok).toBe(false);
 expect((await pauseManualForForeground(()=>false)).ok).toBe(false);
});