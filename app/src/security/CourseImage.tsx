import {diagnosticSpan} from '../product/performanceDiagnostics';
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { courseResourceUrl, encryptedCourses, releaseCourseUrl } from './courseVault';
import {isLicensedAsset} from './licensedAsset';
import {bundledThumbnail, protectedThumbnail} from './courseThumbnails';
import repairedBookCover from '../assets/sc-c01-014-cover-repair.webp';

type CourseImageProps = ImgHTMLAttributes<HTMLImageElement> & { variant?: 'thumbnail' | 'detail' };

export function CourseImage({ src = '', alt = '', variant = 'detail', ...props }: CourseImageProps) {
  const protectedSource=encryptedCourses||isLicensedAsset(src);
  const placeholder=useRef<HTMLSpanElement>(null);
  const [nearViewport,setNearViewport]=useState(false);
  const lazy=props.loading==='lazy';
  const tiny=variant==='thumbnail';
  const [imageFallback,setImageFallback]=useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ input: string; revision: number; url: string; failed: boolean }>();
  useEffect(() => {
    if (!protectedSource) return;
    const refresh = () => setRevision(r => r + 1);
    window.addEventListener('lifesay-resources-changed', refresh);
    return () => window.removeEventListener('lifesay-resources-changed', refresh);
  }, [protectedSource]);
  useEffect(() => {
    if (!protectedSource || !lazy || nearViewport) return;
    const element=placeholder.current;
    if (!element || typeof IntersectionObserver==='undefined') { setNearViewport(true);return; }
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();setNearViewport(true);}
    },{rootMargin:'150px 0px'});
    observer.observe(element);
    return ()=>observer.disconnect();
  },[protectedSource,lazy,nearViewport,src]);
  useEffect(() => {
    if (!protectedSource || !src || (lazy&&!nearViewport)) return;
    let alive = true; let blob = '';
    const endImage=diagnosticSpan('image_resource');
    const getImage = async () => {
      if (!tiny) return courseResourceUrl(src);
      try { return await protectedThumbnail(src); }
      catch { if (alive) return courseResourceUrl(src); throw Error('Asset no longer displayed'); }
    };
    void getImage().then(url => { endImage();blob = url; if (alive) setResult({ input: src, revision, url, failed: false }); else releaseCourseUrl(url); }).catch(() => { endImage(false);if (alive) setResult({ input: src, revision, url: '', failed: true }); });
    return () => { alive = false; releaseCourseUrl(blob); };
  }, [src,protectedSource,lazy,nearViewport,tiny,revision]);
  if (!protectedSource) {
    const full = src === `${import.meta.env.BASE_URL}course-package/event-frames/SC-C01-014-E01.webp` ? repairedBookCover : src;
    const thumbnail = tiny && imageFallback !== src ? bundledThumbnail(src) : undefined;
    return <img src={thumbnail ?? full} alt={alt} decoding="async" {...props} onError={event=>{ if(thumbnail)setImageFallback(src); else props.onError?.(event); }}/>;
  }
  const current=result?.input===src && result.revision===revision ? result : undefined;
  if (!current?.url) return <span ref={placeholder} className={props.className} role={alt?'img':undefined} aria-label={alt||undefined} aria-hidden={tiny&&!alt?true:undefined}
    style={lazy?{display:'grid',placeItems:'center',width:'100%',aspectRatio:tiny?'4 / 3':'16 / 9'}:undefined}>{!tiny && (current?.failed ? '图片读取失败，请检查课程下载。' : '正在读取图片…')}</span>;
  return <img src={current.url} alt={alt} decoding="async" {...props}/>;
}
