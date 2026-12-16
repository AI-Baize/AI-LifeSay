import {useCallback,useEffect,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {App as NativeApp} from '@capacitor/app';
import {cancelAudio} from '../services/audio';
import {cancelSpeech} from '../services/tts';
import {androidListening,listeningNative} from './listeningNative';
import {familyAssetUrl} from './offscreenFamilyCatalog';

const playerMessage = { busy:'正在准备音频…', playing:'正在播放一次，播完即停。', finished:'已播放完毕。', stopped:'已停止。' };
type Notice = { track?:string; text:string; error?:boolean };

export function useFamilyPlayback() {
  const [notice,setNotice] = useState<Notice>({text:''});
  const audio = useRef<HTMLAudioElement|null>(null);
  const serial = useRef(0);
  const stop = useCallback((report = false) => {
    serial.current++;
    const clip = audio.current;
    audio.current = null;
    if (clip) {
      clip.onended = null; clip.onerror = null; clip.onpause = null;
      clip.pause(); clip.removeAttribute('src'); clip.load();
    }
    setNotice({text:report ? playerMessage.stopped : ''});
  }, []);
  useEffect(() => {
    const conceal = () => { if (document.hidden) stop(); };
    const leave = () => stop();
    document.addEventListener('visibilitychange', conceal);
    window.addEventListener('pagehide', leave);
    const appState = Capacitor.isNativePlatform() ? NativeApp.addListener('appStateChange',({isActive})=>{if(!isActive) stop();}) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', conceal);
      window.removeEventListener('pagehide', leave);
      if (appState) void appState.then(listener => listener.remove()).catch(()=>undefined);
      stop();
    };
  },[stop]);
  useEffect(() => {
    if (!androidListening || !notice.track || notice.text !== playerMessage.playing) return;
    // If a native timer begins during our foreground clip, yield to it without resuming.
    const check = () => {
      const clip = audio.current;
      const token = serial.current;
      if (!clip) return;
      void listeningNative.status().then(state => {
        if (audio.current === clip && serial.current === token && state.status === 'playing') stop(true);
      }).catch(()=>undefined);
    };
    const t = window.setInterval(check,500);
    return () => window.clearInterval(t);
  }, [notice.track,notice.text,stop]);

  const play = async (track:string) => {
    stop();
    const token = serial.current;
    const current = () => serial.current === token && !document.hidden;
    setNotice({track,text:playerMessage.busy});
    if (!current()) { stop(); return; }
    try {
      if (androidListening) {
        let state = await listeningNative.status();
        if (!current()) return;
        const active = (value: typeof state) => value.status === 'playing' || value.status === 'paused';
        if (active(state) && state.manual) {
          await listeningNative.control({action:'stop'});
          // Native stop is dispatched asynchronously. Do not overlap its audio.
          for (let retry = 0; current() && active(state) && state.manual && retry < 15; retry++) {
            await new Promise(resolve => window.setTimeout(resolve, 60));
            if (!current()) return;
            state = await listeningNative.status();
          }
          if (!current()) return;
        }
        if (active(state)) {
          setNotice({text:state.manual ? '上一段音频正在停止，请稍后再试听。' : '定时熏听正在运行，请等它结束后再试听。'});
          return;
        }
      }
      cancelAudio(); cancelSpeech();
      const clip = new Audio(familyAssetUrl(track));
      clip.loop = false;
      audio.current = clip;
      clip.onended = () => { if(current()) { stop(); setNotice({text:playerMessage.finished}); } };
      clip.onerror = () => { if(current()) { stop(); setNotice({text:'音频暂不可用，可按文字带领。',error:true}); } };
      // Audio-focus/OS pauses never become an implicit resume.
      clip.onpause = () => { if(current() && !clip.ended) stop(true); };
      await clip.play();
      if (!current()) return;
      setNotice({track,text:playerMessage.playing});
    } catch {
      if (current()) { stop(); setNotice({text:'音频未能播放，请重试或按文字带领。',error:true}); }
    }
  };
  return { notice, play, stop };
}
type Playback = ReturnType<typeof useFamilyPlayback>;

export function PlayOnce({audio,label,playback}: {audio:string; label:string; playback:Playback}) {
  const owns = playback.notice.track === audio;
  return <button type="button" className="offscreen-play-once" data-offscreen-audio={audio}
    onClick={() => owns ? playback.stop(true) : void playback.play(audio)} aria-label={owns ? '停止：'+label : label}>
    {owns ? '停止试听' : label}
  </button>;
}
