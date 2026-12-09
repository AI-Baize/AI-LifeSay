import { courseResourceUrl, releaseCourseUrl } from './courseVault';
import publicThumbnails from './course-thumbnails.json';

const publicPaths: Readonly<Record<string, string>> = publicThumbnails;
const base = import.meta.env.BASE_URL;
export function bundledThumbnail(src: string): string | undefined {
  const prefix = base + 'course-package/';
  if (!src.startsWith(prefix)) return undefined;
  const image = publicPaths[src.slice(prefix.length)];
  return typeof image === 'string' ? base + 'course-thumbnails/' + image : undefined;
}

const cache = new Map<string, Blob>();
const inflight = new Map<string, Promise<Blob>>();
let generation = 0;
let cachedBytes = 0;
const maxBytes = 6 * 1024 * 1024;
const maxEntries = 96;
if (typeof window !== 'undefined') window.addEventListener('lifesay-resources-changed', () => {
  generation++; cache.clear(); inflight.clear(); cachedBytes = 0;
});

let active = 0;
const waiting: (() => void)[] = [];
async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (active >= 3) await new Promise<void>(resolve => waiting.push(resolve));
  else active++;
  try { return await job(); }
  finally {
    const next = waiting.shift();
    if (next) next(); else active--;
  }
}

async function reduceImage(original: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || original.size < 40 * 1024) return original;
  try {
    const image = await createImageBitmap(original);
    try {
      const scale = Math.min(1, 480 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return original;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const thumbnail = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', .74));
      canvas.width = canvas.height = 0;
      return thumbnail && thumbnail.size < original.size ? thumbnail : original;
    } finally { image.close(); }
  } catch { return original; }
}

export async function protectedThumbnail(src: string): Promise<string> {
  const revision = generation;
  const hit = cache.get(src);
  if (hit) {
    cache.delete(src); cache.set(src, hit);
    return URL.createObjectURL(hit);
  }
  let job = inflight.get(src);
  if (!job) {
    const pending = limited(async () => {
      if (revision !== generation) throw Error('课程资源已更新');
      const source = await courseResourceUrl(src);
      let thumbnail: Blob;
      try {
        const original = await (await fetch(source)).blob();
        thumbnail = await reduceImage(original);
      } finally { releaseCourseUrl(source); }
      if (revision !== generation) throw Error('课程资源已更新');
      if (thumbnail.size <= maxBytes) {
        cache.set(src, thumbnail); cachedBytes += thumbnail.size;
        while (cache.size > maxEntries || cachedBytes > maxBytes) {
          const first = cache.entries().next().value;
          if (!first) break;
          cache.delete(first[0]); cachedBytes -= first[1].size;
        }
      }
      return thumbnail;
    });
    inflight.set(src, pending);
    const clear = () => { if (inflight.get(src) === pending) inflight.delete(src); };
    void pending.then(clear, clear);
    job = pending;
  }
  const blob = await job;
  if (revision !== generation) throw Error('课程资源已更新');
  return URL.createObjectURL(blob);
}
