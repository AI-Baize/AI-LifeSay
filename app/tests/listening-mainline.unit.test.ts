import { describe, expect, it } from 'vitest';
import type { RuntimeFrame } from '../src/security/formalRuntimeSchema';
import { listeningMainline } from '../src/security/listeningMainline';

const frame = (fields: Partial<RuntimeFrame> = {}): RuntimeFrame => ({
  image: '', lines: [], next: null, ...fields,
});
const options = [{ label: 'first', target: 1 }, { label: 'alternate', target: 3 }];

describe('recordings from a licensed scene', () => {
  it('skips a silent opening choice and keeps the first authored path (D21)', () => {
    const pages = [frame({ parent_select: true, choices: options }), frame({ next: 2 }), frame(), frame()];
    expect(listeningMainline(pages, true)).toEqual([1, 2]);
  });
  it('keeps the spoken introduction and the first required continuation (D13)', () => {
    const pages = [frame({ choices: options }), frame({ next: 2 }), frame(), frame()];
    expect(listeningMainline(pages, true)).toEqual([0, 1, 2]);
  });
  it('stops after recording an optional-choice frame without following its branch', () => {
    expect(listeningMainline([frame({ optional_choices: true, choices: options }), frame()], true)).toEqual([0]);
  });
  it('leaves other interactive scenes on their original playback boundary', () => {
    expect(listeningMainline([frame({ parent_select: true, choices: options }), frame()])).toEqual([]);
    expect(listeningMainline([frame({ choices: options }), frame()])).toEqual([0]);
  });
  it('preserves linear scenes and does not pass an interactive dwell or an invalid edge', () => {
    expect(listeningMainline([frame({ next: 1 }), frame()])).toEqual([0, 1]);
    expect(listeningMainline([frame({ next: 1 }), frame({ next: 2, hold_after_audio_ms: 1000 }), frame()])).toEqual([0]);
    expect(listeningMainline([frame({ next: 5 })])).toEqual([0]);
    expect(listeningMainline([frame({ next: 0 })])).toEqual([0]);
  });
});
