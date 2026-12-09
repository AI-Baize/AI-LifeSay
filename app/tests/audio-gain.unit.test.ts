import {describe,expect,it} from 'vitest';
import {mediaPlaybackGain} from '../src/services/audioGain';

describe('recorded audio gain policy',()=>{
 it('doubles the old normal and high-gain targets without changing the threshold',()=>{
  expect(mediaPlaybackGain()).toBe(3);
  expect(mediaPlaybackGain(7,10)).toBe(3);
  expect(mediaPlaybackGain(8,10)).toBe(4);
  expect(mediaPlaybackGain(10,10)).toBe(4);
 });
 it('falls back to the normal target without a system volume reading',()=>{
  expect(mediaPlaybackGain(5,0)).toBe(3);
 });
});