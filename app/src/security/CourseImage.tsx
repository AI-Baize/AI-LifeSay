import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { courseResourceUrl, encryptedCourses, releaseCourseUrl } from './courseVault';
import {isLicensedAsset} from './licensedAsset';
import repairedBookCover from '../assets/sc-c01-014-cover-repair.webp';

export function CourseImage({ src = '', alt = '', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const protectedSource=encryptedCourses||isLicensedAsset(src);
  const placeholder=useRef<HTMLSpanElement>(null);
  const [nearViewport,setNearViewport]=useState(false);
  const lazy=props.loading==='lazy';
  const [result, setResult] = useState<{ input: string; url: string; failed: boolean }>();
  useEffect(() => {
    if (!protectedSource || !lazy || nearViewport) return;
    const element=placeholder.current;
    if (!element || typeof IntersectionObserver==='undefined') { setNearViewport(true);return; }
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();setNearViewport(true);}
    },{rootMargin:'250px'});
    observer.observe(element);
    return ()=>observer.disconnect();
  },[protectedSource,lazy,nearViewport,src]);
  useEffect(() => {
    if (!protectedSource || !src || (lazy&&!nearViewport)) return;
    let alive = true; let blob = '';
    void courseResourceUrl(src).then(url => { blob = url; if (alive) setResult({ input: src, url, failed: false }); else releaseCourseUrl(url); }).catch(() => { if (alive) setResult({ input: src, url: '', failed: true }); });
    return () => { alive = false; releaseCourseUrl(blob); };
  }, [src,protectedSource,lazy,nearViewport]);
  if (!protectedSource) return <img src={src === `${import.meta.env.BASE_URL}course-package/event-frames/SC-C01-014-E01.webp` ? repairedBookCover : src} alt={alt} {...props}/>;
  if (result?.input !== src || !result.url) return <span ref={placeholder} className={props.className} role="img" aria-label={alt || '课程图片'} style={lazy?{display:'grid',placeItems:'center',width:'100%',aspectRatio:'16 / 9'}:undefined}>{result?.input === src && result.failed ? '图片读取失败，请检查课程下载。' : '正在读取图片…'}</span>;
  return <img src={result.url} alt={alt} {...props}/>;
}
