// @vitest-environment jsdom
import {it,expect,vi} from 'vitest';
import {diagnosticStart,diagnosticSpan,diagnosticCount,diagnosticMark} from '../src/product/performanceDiagnostics';
it('emits bounded diagnostic names and no runtime object data',()=>{
 const log=vi.spyOn(console,'info').mockImplementation(()=>{});diagnosticStart();diagnosticCount('cache_hit');const done=diagnosticSpan('open_scene');done(false);diagnosticMark('traversal_counts');
 expect(log.mock.calls.length).toBe(3);const records=log.mock.calls.map(c=>JSON.parse(String(c[1])));expect(records.map(x=>x.stage)).toEqual(['click','open_scene','traversal_counts']);expect(records[1].ok).toBe(false);expect(records[2].counts.cache_hit).toBe(1);expect(records.every(x=>/^[a-f0-9]{12}$/.test(x.session))).toBe(true);log.mockRestore();
});
