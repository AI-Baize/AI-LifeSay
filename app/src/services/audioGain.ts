import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Doubles the previous HTML playback gain before its existing peak compressor when Web Audio
 * is available. Native Android listening has its own LoudnessEnhancer path.
 * Browsers which cannot start an AudioContext keep the original direct output.
 */
type AudioWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};
type MediaRoute = {
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  limiter: DynamicsCompressorNode;
  connected: boolean;
};

let context: AudioContext | null = null;
const routes = new WeakMap<HTMLMediaElement, MediaRoute>();
const noop = () => {};
const playbackMultiplier = 2;

export function mediaPlaybackGain(current = 0, max = 0): number {
  const previousGain = max > 0 && current / max >= 0.8 ? 2 : 1.5;
  return previousGain * playbackMultiplier;
}
const volumePlugin = registerPlugin<{ getMediaVolume(): Promise<{ current: number; max: number }> }>('LifeSayVolume');

async function updateAndroidGain(route: MediaRoute): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  try {
    const { current, max } = await volumePlugin.getMediaVolume();
    if (route.connected && max > 0) route.gain.gain.value = mediaPlaybackGain(current, max);
  } catch { /* Preserve the existing gain if volume state is unavailable. */ }
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const host = window as AudioWindow;
  const Context = host.AudioContext ?? host.webkitAudioContext;
  if (!Context) return null;
  try {
    context ??= new Context();
    return context;
  } catch {
    return null;
  }
}

/** Attach a gain and peak-compression route; callers must invoke the returned release on finish. */
export async function attachPlaybackGain(media: HTMLMediaElement): Promise<() => void> {
  const ctx = getContext();
  if (!ctx) return noop;
  try {
    if (ctx.state !== 'running') {
      // Never let a blocked autoplay policy delay or silence the original
      // direct media path indefinitely.
      await Promise.race([
        ctx.resume().catch(() => undefined),
        new Promise<void>(resolve => window.setTimeout(resolve, 150)),
      ]);
    }
  } catch {
    return noop;
  }
  if (ctx.state !== 'running') return noop;

  let route = routes.get(media);
  try {
    if (!route) {
      route = {
        source: ctx.createMediaElementSource(media),
        gain: ctx.createGain(),
        limiter: ctx.createDynamicsCompressor(),
        connected: false,
      };
      route.gain.gain.value = mediaPlaybackGain();
      route.limiter.threshold.value = -1.5;
      route.limiter.knee.value = 0;
      route.limiter.ratio.value = 10;
      route.limiter.attack.value = 0.003;
      route.limiter.release.value = 0.1;
      routes.set(media, route);
    }
    if (!route.connected) {
      route.source.connect(route.gain);
      route.gain.connect(route.limiter);
      route.limiter.connect(ctx.destination);
      route.connected = true;
    }
  } catch {
    // If the browser created a source node before rejecting the gain route,
    // preserve sound by routing that node directly to the device output.
    try {
      route?.source.connect(ctx.destination);
    } catch {
      // Keep the playback result non-fatal; unsupported Web Audio is reported
      // by the platform and remains a device-specific listening check.
    }
    return noop;
  }

  await updateAndroidGain(route);
  const volumeTimer = Capacitor.getPlatform() === 'android'
    ? window.setInterval(() => { void updateAndroidGain(route); }, 500) : undefined;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    window.clearInterval(volumeTimer);
    try { route?.source.disconnect(); } catch { /* already disconnected */ }
    try { route?.gain.disconnect(); } catch { /* already disconnected */ }
    try { route?.limiter.disconnect(); } catch { /* already disconnected */ }
    if (route) route.connected = false;
  };
}

/** Resume a suspended gain context when a user returns to playback. */
export async function resumePlaybackGain(): Promise<void> {
  if (!context || context.state === 'running') return;
  try { await context.resume(); } catch { /* direct media playback remains available */ }
}
