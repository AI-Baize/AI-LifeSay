import {useEffect,useState} from 'react';
import {CoursePlayback} from '../services/coursePlayback';
import {courseResourceUrl} from '../security/courseVault';
import type {RuntimeParentMedia} from '../security/formalRuntimeSchema';
import {CourseImage} from '../security/CourseImage';
import {courseAssetBase,formalPackageBase} from './formalCourseData';
export function ParentMedia({items:rawItems,player}:{items:RuntimeParentMedia[];player:CoursePlayback}){
 const [selected,setSelected]=useState(0);const [page,setPage]=useState(0);const [playing,setPlaying]=useState(false);const [paused,setPaused]=useState(false);const [error,setError]=useState('');
 const items=rawItems.filter(item=>item.kind!=='vocabulary'); const item=items[selected],current=item?.pages[page];
 useEffect(()=>()=>player.cancel(),[player]);
 if(!item||!current)return null;
 const stop=()=>{player.cancel();setPlaying(false);setPaused(false);};
 const play=async()=>{stop();const token=player.token;setPlaying(true);setError('');try{const url=await courseResourceUrl(`${formalPackageBase}${current.audio}`);if(token!==player.token){URL.revokeObjectURL(url);return;}if(!await player.play(url,token)&&token===player.token)setError('音频暂时无法播放');}catch{setError('音频暂时无法读取');}if(token===player.token)setPlaying(false);};
 return <details className="formal-wordcards" onToggle={e=>{if(!e.currentTarget.open)stop();}}><summary>本场景故事与音乐</summary><div>{items.map((entry,i)=><button key={entry.id} aria-pressed={i===selected} onClick={()=>{stop();setSelected(i);setPage(0);}}>{entry.title}</button>)}</div><p>{item.kind==='story'?'故事':'音乐'} · 第 {page+1} / {item.pages.length} 段</p>{current.image&&<CourseImage src={`${courseAssetBase}${current.image}`} alt={`${item.title}，第${page+1}页`}/>}<div><button onClick={()=>void play()}>播放本段</button><button disabled={!playing} onClick={()=>{if(paused){player.resume();setPaused(false);}else{player.pause();setPaused(true);}}}>{paused?'继续':'暂停'}</button><button disabled={page===0} onClick={()=>{stop();setPage(page-1);}}>上一段</button><button disabled={page===item.pages.length-1} onClick={()=>{stop();setPage(page+1);}}>下一段</button></div><p role="status">{error|| (paused?'已暂停':playing?'正在播放':'')}</p></details>;
}
