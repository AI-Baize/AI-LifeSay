// @vitest-environment jsdom
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {bundledThumbnail,protectedThumbnail} from '../src/security/courseThumbnails';
import {courseResourceUrl,releaseCourseUrl} from '../src/security/courseVault';

vi.mock('../src/security/courseVault',()=>({courseResourceUrl:vi.fn(async()=> 'blob:authorized-original'),releaseCourseUrl:vi.fn()}));

describe('scene thumbnails',()=>{
  beforeEach(()=>{
    window.dispatchEvent(new Event('lifesay-resources-changed'));
    vi.clearAllMocks();
    let seq=0;
    vi.stubGlobal('fetch',vi.fn(async()=>({blob:async()=>new Blob(['authorized image bytes'],{type:'image/webp'})})));
    vi.stubGlobal('URL',Object.assign(class extends URL {},{createObjectURL:vi.fn(()=> 'blob:thumbnail-'+(++seq))}));
  });
  it('maps known public covers only, not licensed or unknown files',()=>{
    expect(bundledThumbnail('/course-package/event-frames/SC-C01-014-E01.webp')).toMatch(/^\/course-thumbnails\//);
    expect(bundledThumbnail('/course-package/formal-v1.1/__licensed/package/media/x.webp')).toBeUndefined();
    expect(bundledThumbnail('/course-package/unknown.webp')).toBeUndefined();
  });
  it('deduplicates concurrent reads, gives each card a revocable URL, and invalidates the cache after resource changes',async()=>{
    const src='/course-package/protected.webp';
    const pair=await Promise.all([protectedThumbnail(src),protectedThumbnail(src)]);
    expect(pair[0]).not.toBe(pair[1]);
    await protectedThumbnail(src);
    expect(courseResourceUrl).toHaveBeenCalledTimes(1);
    expect(releaseCourseUrl).toHaveBeenCalledWith('blob:authorized-original');
    window.dispatchEvent(new Event('lifesay-resources-changed'));
    await protectedThumbnail(src);
    expect(courseResourceUrl).toHaveBeenCalledTimes(2);
  });
});