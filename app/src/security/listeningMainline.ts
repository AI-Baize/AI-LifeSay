import type { RuntimeFrame } from './formalRuntimeSchema';

/** Build a recording-only queue along the first authored route, not every branch. */
export function listeningMainline(frames: readonly RuntimeFrame[], followRequiredChoices = false): number[] {
  const visited = new Set<number>();
  const playable: number[] = [];
  let position: number | null | undefined = 0;
  while (typeof position === 'number' && !visited.has(position)) {
    const frame: RuntimeFrame | undefined = frames[position];
    if (!frame || frame.hold_after_audio_ms || (frame.parent_select && !followRequiredChoices)) break;
    visited.add(position);
    if (!frame.parent_select) playable.push(position);
    // The same authored first choice is used by learning mode for required
    // choices. Optional continuations are not part of a passive session.
    if (frame.optional_choices || (frame.choices && !followRequiredChoices)) break;
    position = frame.choices?.[0]?.target ?? frame.next;
  }
  return playable;
}
