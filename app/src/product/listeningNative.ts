import { Capacitor, registerPlugin } from '@capacitor/core';
import { familyAssetUrl } from './offscreenFamilyCatalog';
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
  cachedSceneTitles?: Record<string,string>;
  lastStatus?: 'triggered' | 'played' | 'missed' | 'failed';
}

interface Plans {
  plans: ListeningPlan[];
  exact: boolean;
  registeredAt: number;
}

type CachedScene = {cache:string;scene:number;speed:number;title?:string};
type NativeStart = { scenes:string[];kind:ListeningKind;scene:number;line:number;positionMs?:number; repeatQueue?:boolean };
export type NativeListeningStatus = {status?: 'playing'|'paused'|'complete'|'error'|'idle'; identity?:string;kind?:ListeningKind;scene?:number;line?:number;positionMs?:number;manual?:boolean};
export const androidListening = Capacitor.getPlatform() === 'android';
export const listeningNative = registerPlugin<{
  readerQuiet(options:{token:string;active:boolean}):Promise<void>;
  list(): Promise<Plans>;
  save(options: { plan: ListeningPlan }): Promise<Plans>;
  cacheClip(options: {cache:string;scene:number;line:number;data:string}): Promise<void>;
  discardCache(options: {cache:string}): Promise<void>;
  remove(options: { id: string }): Promise<Plans>;
  alarmPermission(): Promise<void>;
  calendar(options: { request: boolean }): Promise<{ granted: boolean; names: string[] }>;
  addToCalendar(options: { at: number; title: string }): Promise<void>;
  play(options: NativeStart & {cache?:string;caches?:Record<string,CachedScene>}): Promise<void>;
  seek(options: {scene:number;line:number;positionMs?:number}): Promise<void>;
  control(options: { action: 'pause' | 'resume' | 'stop' }): Promise<void>;
  status(): Promise<NativeListeningStatus>;
}>('LifeSayListening');

/** The web vault authorizes each clip first. Only the device-sealed snapshot is used in the background. */
export async function saveListeningPlan(plan: ListeningPlan,index?: CourseIndex | null): Promise<Plans> {
  if (!plan.enabled) return listeningNative.save({plan});
  if (!index) throw new Error('课程还在读取，请稍后重新保存。');
  const {encryptedCourses,decryptCourseFile} = await import('../security/courseVault');
  const {isLicensedAsset,licensedAudioBytes} = await import('../security/licensedAsset');
  const cache = crypto.randomUUID();
  const cachedScenes: Record<string,number> = Object.create(null);
  const cachedSceneTitles: Record<string,string> = Object.create(null);
  const hasFamily=plan.scenes.some(id=>id.startsWith("FAMILY-LISTEN-"));
  const queue = {...plan, ...(hasFamily?{playCount:1}:{}), audioCache: '', cachedScenes,cachedSceneTitles};
  try {
    for (const id of plan.scenes) {
      const scene = index.scenes.find(row => row.scene_id === id);
      const program = index.listening_programs?.find(row => row.kind === 'immersion' && row.scene_id === id);
      if (!scene || !program || (id.startsWith('FAMILY-LISTEN-') && (!program.family || program.family.adultOnly))) throw new Error('场景暂不可用，请重新选择。');
      const privateAudio = Boolean(encryptedCourses || scene.licensed_level_id || scene.segmented || !program.lines.length || !program.lines.every(line => line.audio_asset?.startsWith('audio/')));
      if (!privateAudio) continue;
      const lines = scene.segmented ? await (await import('../security/licensedSceneIndex')).loadSegmentedListening(scene) : program.lines;
      if (!lines.length || lines.some(line => !line.audio_asset && !(program.family && line.familyAudio))) throw new Error(`「${scene.title}」暂无可定时播放的音频。`);
      if (lines.length > 500) throw new Error(`「${scene.title}」超过单场景定时音频上限。`);
      const sceneSlot = Object.keys(cachedScenes).length;
      for (const [clipSlot,line] of lines.entries()) {
        const path = formalPackageBase + line.audio_asset;
        const bytes = program.family && line.familyAudio ? await readFamilyAudio(line.familyAudio) :
          isLicensedAsset(path) ? await licensedAudioBytes(path) :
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
      cachedSceneTitles[id] = scene.title;
      queue.audioCache = cache;
    }
    return await listeningNative.save({plan:queue});
  } catch (error) {
    await listeningNative.discardCache({cache}).catch(() => undefined);
    throw error;
  }
}


async function readFamilyAudio(path:string) {
  if (!/\.(mp3|wav)$/i.test(path)) throw Error('亲子音频路径无效。');
  const r=await fetch(familyAssetUrl(path));
  if(!r.ok)throw Error('无法读取亲子音频。');
  return new Uint8Array(await r.arrayBuffer());
}

export type ManualAudioScene = { id:string; speed:number; title?:string; family?:boolean; assets:() => Promise<string[]> };
let requestGeneration=0;
/** Same app-private, device-sealed cache as schedules; manual ownership ends with its native player. */
export async function startManualListening(start:NativeStart, protectedScenes:ManualAudioScene[] = [], current=()=>true) {
  const generation=++requestGeneration;
  const alive=()=>generation===requestGeneration && current();
  const caches:Record<string,CachedScene>=Object.create(null);
  const cache=protectedScenes.length ? crypto.randomUUID() : undefined;
  let handedOff=false;
  try {
    if (cache) {
      const {encryptedCourses,decryptCourseFile} = await import('../security/courseVault');
      const {isLicensedAsset,licensedAudioBytes} = await import('../security/licensedAsset');
      for (const [scene,entry] of protectedScenes.entries()) {
        if (!alive()) return false;
        const assets=await entry.assets();
        if (!assets.length || assets.length>500 || assets.some(value=>!value)) throw Error('所选场景没有可在后台播放的录制音频。');
        for (const [line,asset] of assets.entries()) {
          if (!alive()) return false;
          const path=formalPackageBase+asset;
          const bytes=entry.family ? await readFamilyAudio(asset) : asset.startsWith('__free-r17/') ? await (await import('../security/freeR17Music')).freeR17AudioBytes(asset) : isLicensedAsset(path) ? await licensedAudioBytes(path) :
            encryptedCourses ? new Uint8Array((await decryptCourseFile('formal-v1.1/'+asset)).bytes) :
            await (async()=>{const r=await fetch(path);if(!r.ok)throw Error('无法读取音频。');return new Uint8Array(await r.arrayBuffer());})();
          try {
            if (!alive()) return false;
            if (bytes.byteLength>8*1024*1024) throw Error('单条音频过大，暂不能后台播放。');
            const chunks:string[]=[];
            for(let i=0;i<bytes.length;i+=0x6000) chunks.push(String.fromCharCode(...bytes.subarray(i,i+0x6000)));
            await listeningNative.cacheClip({cache,scene,line,data:btoa(chunks.join(''))});
          } finally {bytes.fill(0);}
        }
        caches[entry.id]={cache,scene,speed:entry.speed,...(entry.title ? {title:entry.title} : {})};
      }
    }
    if (!alive()) return false;
    await listeningNative.play({...start,...(cache ? {cache,caches} : {})});
    handedOff=true;
    return true;
  } finally {
    if (cache && !handedOff) await listeningNative.discardCache({cache}).catch(()=>undefined);
  }
}

const protectedForeground=registerPlugin<{pauseForForeground():Promise<{paused:boolean}>;foregroundPlaybackStatus():Promise<{playing:boolean}>}>('LifeSayStandaloneProtected');
export async function protectedBackgroundPlaying(){return androidListening&&(await protectedForeground.foregroundPlaybackStatus()).playing;}
/** Pause only manual background lists; keep scheduled playback priority. */
export async function pauseManualForForeground(alive=()=>true):Promise<{ok:true}|{ok:false;message:string}> {
  if(!androidListening)return {ok:true};
  let state=await listeningNative.status();
  if(!alive())return {ok:false,message:'播放已取消。'};
  if(state.status==='playing'&&!state.manual)return {ok:false,message:'定时熏听正在播放，结束后可重试。'};
  if(await protectedBackgroundPlaying()){if(!alive())return {ok:false,message:'播放已取消。'};const paused=await protectedForeground.pauseForForeground();if(!paused.paused||await protectedBackgroundPlaying())return {ok:false,message:'后台课程音乐或故事尚未暂停，请重试。'};}
  if(!alive())return {ok:false,message:'播放已取消。'};
  if(state.status==='playing'&&state.manual){
    await listeningNative.control({action:'pause'});
    for(let attempt=0;attempt<15&&alive();attempt++){
      state=await listeningNative.status();
      if(state.status!=='playing')return {ok:true};
      if(!state.manual)return {ok:false,message:'定时熏听正在播放，结束后可重试。'};
      await new Promise(resolve=>setTimeout(resolve,60));
    }
    return {ok:false,message:'上一列表尚未暂停，请重试。'};
  }
  return {ok:true};
}
