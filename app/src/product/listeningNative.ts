import { Capacitor, registerPlugin } from '@capacitor/core';
import { formalPackageBase, type ListeningKind, type CourseIndex } from './formalCourseData';

export interface ListeningPlan {
  id: string;
  time: string;
  scenes: string[];
  playCount?: number;
  repeat: 'once' | 'weekly' | 'workday' | 'holiday';
  days: number[];
  enabled: boolean;
  vibrate: boolean;
  note: string;
  onceAt: number;
  nextAt?: number;
  lastAt?: number;
  audioCache?: string;
  cachedScenes?: Record<string,number>;
  lastStatus?: 'triggered' | 'played' | 'missed' | 'failed';
}

interface Plans {
  plans: ListeningPlan[];
  exact: boolean;
  registeredAt: number;
}

export const androidListening = Capacitor.getPlatform() === 'android';
export const listeningNative = registerPlugin<{
  list(): Promise<Plans>;
  save(options: { plan: ListeningPlan }): Promise<Plans>;
  cacheClip(options: {cache:string;scene:number;line:number;data:string}): Promise<void>;
  discardCache(options: {cache:string}): Promise<void>;
  remove(options: { id: string }): Promise<Plans>;
  alarmPermission(): Promise<void>;
  calendar(options: { request: boolean }): Promise<{ granted: boolean; names: string[] }>;
  addToCalendar(options: { at: number; title: string }): Promise<void>;
  play(options: { scenes: string[]; kind: ListeningKind; scene: number; line: number }): Promise<void>;
  control(options: { action: 'pause' | 'resume' | 'stop' }): Promise<void>;
  status(): Promise<{ status?: 'playing' | 'paused' | 'complete' | 'error' | 'idle'; identity?: string; kind?: ListeningKind; scene?: number; line?: number }>;
}>('LifeSayListening');

/** The web vault authorizes each clip first. Only the device-sealed snapshot is used in the background. */
export async function saveListeningPlan(plan: ListeningPlan,index?: CourseIndex | null): Promise<Plans> {
  if (!plan.enabled) return listeningNative.save({plan});
  if (!index) throw new Error('课程还在读取，请稍后重新保存。');
  const {encryptedCourses,decryptCourseFile} = await import('../security/courseVault');
  const {isLicensedAsset,licensedAudioBytes} = await import('../security/licensedAsset');
  const cache = crypto.randomUUID();
  const cachedScenes: Record<string,number> = Object.create(null);
  const queue = {...plan, audioCache: '', cachedScenes};
  try {
    for (const id of plan.scenes) {
      const scene = index.scenes.find(row => row.scene_id === id);
      const program = index.listening_programs?.find(row => row.kind === 'immersion' && row.scene_id === id);
      if (!scene || !program) throw new Error('场景暂不可用，请重新选择。');
      const privateAudio = Boolean(encryptedCourses || scene.licensed_level_id || scene.segmented || !program.lines.length || !program.lines.every(line => line.audio_asset?.startsWith('audio/')));
      if (!privateAudio) continue;
      const lines = scene.segmented ? await (await import('../security/licensedSceneIndex')).loadSegmentedListening(scene) : program.lines;
      if (!lines.length || lines.some(line => !line.audio_asset)) throw new Error(`「${scene.title}」暂无可定时播放的音频。`);
      if (lines.length > 500) throw new Error(`「${scene.title}」超过单场景定时音频上限。`);
      const sceneSlot = Object.keys(cachedScenes).length;
      for (const [clipSlot,line] of lines.entries()) {
        const path = formalPackageBase + line.audio_asset;
        const bytes = isLicensedAsset(path) ? await licensedAudioBytes(path) :
          encryptedCourses ? new Uint8Array((await decryptCourseFile('formal-v1.1/'+line.audio_asset)).bytes) : await (async()=>{
            const response = await fetch(path);
            if (!response.ok) throw new Error(`「${scene.title}」的定时音频读取失败。`);
            return new Uint8Array(await response.arrayBuffer());
          })();
        try {
          if (bytes.byteLength > 8*1024*1024) throw new Error('单段定时音频过大');
          const chunks:string[] = [];
          for(let i=0;i<bytes.length;i+=0x6000) chunks.push(String.fromCharCode(...bytes.subarray(i,i+0x6000)));
          await listeningNative.cacheClip({cache,scene:sceneSlot,line:clipSlot,data:btoa(chunks.join(''))});
        } finally { bytes.fill(0); }
      }
      cachedScenes[id] = sceneSlot;
      queue.audioCache = cache;
    }
    return await listeningNative.save({plan:queue});
  } catch (error) {
    await listeningNative.discardCache({cache}).catch(() => undefined);
    throw error;
  }
}
