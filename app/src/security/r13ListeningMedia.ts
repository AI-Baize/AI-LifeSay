const legacyIds = new Set(['D13', 'D21', 'X03-01', 'X06-01', 'X11-01', 'X15-03', 'X23-01']);
const supplementalReadAloudIds = new Set(['R4-BOOK-01', 'R4-BOOK-02']);

const r16LicensedRhythm = new Map([
  ['SG01.02:P11-L06', 'P10-MUS-06'],
  ['SG01.03:P11-L04', 'P10-MUS-04'],
  ['SG02.03:P11-L02', 'P10-MUS-02'],
]);
const r16Key = (s: MediaScene) => s.licensed_level_id + ':' + s.scene_id;

type MediaScene = {scene_id: string; licensed_level_id?: string; runtime_enabled?: boolean; segmented?: unknown};

export function eligibleListeningMediaScene(scene: MediaScene) {
  return Boolean(scene.runtime_enabled && scene.licensed_level_id && scene.segmented &&
    (legacyIds.has(scene.scene_id) || r16LicensedRhythm.has(r16Key(scene)) || (scene.licensed_level_id === 'SP.READALOUD' && supplementalReadAloudIds.has(scene.scene_id))));
}

export function eligibleListeningMediaItem(scene: MediaScene, item: {id: string; kind: string; pages?: readonly unknown[]}) {
  return eligibleListeningMediaScene(scene) && Boolean(item.pages?.length) &&
    (r16LicensedRhythm.has(r16Key(scene)) ? item.kind === 'rhythm' && item.id === r16LicensedRhythm.get(r16Key(scene)) : legacyIds.has(scene.scene_id) ? item.kind === 'story' || item.kind === 'rhythm' : item.kind === 'story' && item.id === scene.scene_id);
}


