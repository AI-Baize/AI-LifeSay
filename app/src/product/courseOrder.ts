// Only order the known daily-flow scenes; leave unknown entries in their original slots.
const kindergartenOrder = ['D13', 'D14', 'X25-01', 'X25-03', 'D20', 'D21', 'X25-02'];
export function orderDailyFlow<T extends { scene_id: string }>(scenes: T[]): T[] {
  const known = scenes.filter(scene => kindergartenOrder.includes(scene.scene_id)).sort((a,b) => kindergartenOrder.indexOf(a.scene_id)-kindergartenOrder.indexOf(b.scene_id));
  let next = 0;
  return scenes.map(scene => kindergartenOrder.includes(scene.scene_id) ? known[next++]! : scene);
}
