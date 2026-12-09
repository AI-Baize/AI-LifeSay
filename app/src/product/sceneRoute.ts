import type { EventFrame } from './formalCourseData';

/** Resolve authored decision pages into one continuous demonstration, without inventing edges. */
export function defaultSceneRoute(frames: readonly EventFrame[], followGraph: boolean): EventFrame[] {
  if (!followGraph) return frames.filter(frame => !frame.parent_select);
  const route: EventFrame[] = [];
  const visited = new Set<number>();
  let step: number | null | undefined = 0;
  while (typeof step === 'number' && !visited.has(step)) {
    const current: EventFrame | undefined = frames[step];
    if (!current) break;
    visited.add(step);
    if (!current.parent_select) route.push(current);
    // Include the first authored supplemental path when present, preserving the authored order.
    step = current.choices?.[0]?.target ?? current.next;
  }
  return route;
}
