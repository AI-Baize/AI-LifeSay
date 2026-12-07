import { cancelSpeech, speak } from './tts';
import { releaseCourseUrl } from '../security/courseVault';
import { attachPlaybackGain, resumePlaybackGain } from './audioGain';

/** One cancellable session: pause holds audio, speech and every inter-line/page wait. */
export class CoursePlayback {
  token = 0;
  paused = false;
  private audio: HTMLAudioElement | null = null;
  private audioReady = false;
  private releaseGain: (()=>void)|null = null;
  private finish: ((ok: boolean) => void) | null = null;
  private speech = false;
  cancel() {
    this.token++; this.paused = false;
    const audio = this.audio;
    audio?.pause();
    this.finish?.(false); this.finish = null;
    this.releaseGain?.(); this.releaseGain = null;
    if (audio) audio.src = '';
    this.audio = null; this.audioReady = false; this.speech = false; cancelSpeech();
  }
  pause() { this.paused = true; this.audio?.pause(); if (this.speech) window.speechSynthesis?.pause(); }
  resume() {
    this.paused = false;
    const audio = this.audio;
    void resumePlaybackGain().then(() => {
      if (audio && this.audio === audio && this.audioReady && !this.paused) return audio.play();
      return undefined;
    }).catch(() => this.finish?.(false));
    if (this.speech) window.speechSynthesis?.resume();
  }
  async wait(ms: number, token: number) {
    let remaining = ms;
    while (token === this.token && (remaining > 0 || this.paused)) {
      await new Promise(resolve => window.setTimeout(resolve, 100));
      if (!this.paused) remaining -= 100;
    }
    return token === this.token;
  }
  async play(url: string, token: number, rate = 1, timeline?: {startAt?: number; onTime?: (seconds: number) => void}) {
    if (!await this.wait(0, token)) { releaseCourseUrl(url); return false; }
    return await new Promise<boolean>(resolve => {
      const audio = new Audio(url); this.audio = audio; this.audioReady = false; audio.playbackRate = rate;
      let ended = false;
      let releaseGain = () => {};
      const onTime = () => { if (!ended && token === this.token && !this.paused) timeline?.onTime?.(audio.currentTime); };
      if (timeline?.onTime) audio.addEventListener('timeupdate',onTime);
      const offset = timeline?.startAt ?? 0;
      let finishMetadata: ((ready: boolean) => void) | undefined;
      const metadata = () => finishMetadata?.(true);
      const end = (ok: boolean) => {
        if (ended) return;
        ended = true;
        finishMetadata?.(false);
        if (timeline?.onTime) audio.removeEventListener('timeupdate',onTime);
        if (finishMetadata) audio.removeEventListener('loadedmetadata',metadata);
        releaseGain();
        if (this.releaseGain === releaseGain) this.releaseGain = null;
        releaseCourseUrl(url);
        if (this.audio === audio) { this.audio = null; this.audioReady = false; this.finish = null; }
        resolve(ok);
      };
      this.finish = end; audio.onended = () => end(true); audio.onerror = () => end(false); audio.onabort = () => end(false);
      const start = async () => {
        if (offset > 0) {
          const ready = audio.readyState >= 1 || await new Promise<boolean>(metadataReady => {
            finishMetadata = metadataReady;
            audio.addEventListener('loadedmetadata',metadata, {once:true});
          });
          if (!ready || ended || token !== this.token) { end(false); return; }
          try { audio.currentTime = Math.min(offset, Number.isFinite(audio.duration) ? Math.max(0,audio.duration - .01) : offset); }
          catch { end(false); return; }
          onTime();
        }
        if (ended || token !== this.token || this.audio !== audio || !await this.wait(0, token)) { end(false); return; }
        this.audioReady = true;
        await audio.play().catch(() => end(false));
      };
      void attachPlaybackGain(audio).then(release => {
        if (ended || token !== this.token || this.audio !== audio) { release(); end(false); return; }
        releaseGain = release;
        this.releaseGain = releaseGain;
        return start();
      }, () => start()).catch(() => end(false));
    });
  }
  async say(text: string, token: number) {
    if (!await this.wait(0, token)) return false;
    this.speech = true; const result = await speak(text); this.speech = false;
    return result.ok && await this.wait(0, token);
  }
}
