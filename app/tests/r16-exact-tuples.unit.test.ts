import {expect,it} from 'vitest';
import {eligibleListeningMediaItem,eligibleListeningMediaScene} from '../src/security/r13ListeningMedia';
it('admits only the 3 exact tuples without altering legacy stories or gates',()=>{
 const pairs=[['SG01.02','P11-L06','P10-MUS-06'],['SG01.03','P11-L04','P10-MUS-04'],['SG02.03','P11-L02','P10-MUS-02']];
 for(const [level,id,media] of pairs){
  const s={scene_id:id,licensed_level_id:level,runtime_enabled:true,segmented:{}};
  expect(eligibleListeningMediaScene(s)).toBe(true);
  expect(eligibleListeningMediaScene({...s,licensed_level_id:'SG02.01'})).toBe(false);
  expect(eligibleListeningMediaScene({...s,segmented:undefined})).toBe(false);
  expect(eligibleListeningMediaScene({...s,runtime_enabled:false})).toBe(false);
  const yes={id:media,kind:'rhythm',pages:[{}]};
  expect(eligibleListeningMediaItem(s,yes)).toBe(true);
  expect(eligibleListeningMediaItem(s,{...yes,kind:'story'})).toBe(false);
  expect(eligibleListeningMediaItem(s,{...yes,id:media+'-edit'})).toBe(false);
  expect(eligibleListeningMediaItem(s,{...yes,pages:[]})).toBe(false);
 }
 const legacy={scene_id:'R4-BOOK-01',licensed_level_id:'SP.READALOUD',runtime_enabled:true,segmented:{}};
 expect(eligibleListeningMediaItem(legacy,{id:'R4-BOOK-01',kind:'story',pages:[{}]})).toBe(true);
 expect(eligibleListeningMediaItem(legacy,{id:'R4-BOOK-01',kind:'rhythm',pages:[{}]})).toBe(false);
});
