import {describe,expect,it} from 'vitest';
import {experienceTime,historyWindow,inHistoryWindow,isLearningRecord,recentExperiences,resumableExperience} from '../src/product/learningHistory';
import type {Experience} from '../src/product/store';
const now=Math.max(1735689600000,historyWindow*2);
const experience=(opts:Partial<Experience>={}):Experience=>({id:'example',version:'no-longer-available',group:['hello'],mode:'child',frame:0,unit:0,startedAt:now-3000,updatedAt:now-1000,endedAt:null,reason:'interrupted',localDate:'2025-01-01',timezone:'Asia/Shanghai',...opts});
describe('30 day learning history',()=>{
 it('does not extend retention for clock skew or exact cutoff',()=>{expect(inHistoryWindow(now-historyWindow,now)).toBe(false);expect(inHistoryWindow(now-historyWindow+1,now)).toBe(true);expect(inHistoryWindow(now+1,now)).toBe(false);expect(inHistoryWindow(NaN,now)).toBe(false);});
 it('does not count an opened page or extend a qualified record on later automatic progress',()=>{expect(experienceTime(experience())).toBeUndefined();expect(recentExperiences([experience({qualifiedAt:now-historyWindow,frame:2})],now)).toHaveLength(0);});
 it('retains dated legacy progress and rejects outdated resume links',()=>{const e=experience({frame:1});expect(recentExperiences([e],now)).toEqual([e]);expect(resumableExperience(e,now)).toBe(false);});
 it('allows a record without resume and fails closed on an invalid child position',()=>{const base={id:'log1',title:'测试',kind:'儿童模式',detail:'跟读',at:now,done:false};expect(isLearningRecord(base)).toBe(true);expect(isLearningRecord({...base,kid:{position:{ids:['scene'],mode:'tap',scene:0,frame:1},versions:[]}})).toBe(false);});
});

