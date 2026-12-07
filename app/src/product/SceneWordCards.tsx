import {useState} from 'react';
import {DisclosureCue} from '../components/DisclosureCue';
import {CourseImage} from '../security/CourseImage';
import {courseAssetBase, type WordCard} from './formalCourseData';

export function SceneWordCards({cards,dialogue,showTip,onPlay,canPlay}:{
  cards:WordCard[]; dialogue?:string[]; showTip?:boolean;
  onPlay:(card:WordCard)=>void; canPlay?:(card:WordCard)=>boolean;
}){
  const [open,setOpen] = useState(true);
  if(!cards.length) return null;

  // The release data does not have a core/supplement flag. Retain the existing
  // dialogue membership rule across the whole scene, including its variants.
  const isExtension=(card:WordCard)=>{
    if(!dialogue?.length)return false;
    const pattern=new RegExp('(^|[^a-z])'+card.word_en.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^a-z]|$)','i');
    return !dialogue.some(line=>pattern.test(line));
  };
  const dialogueCards=cards.filter(card=>!isExtension(card));
  const extensionCards=cards.filter(isExtension);
  const grid=(items:WordCard[])=><div className="formal-word-grid">{items.map(card=>
    <button type="button" key={card.asset_id} disabled={canPlay ? !canPlay(card) : false} onClick={()=>onPlay(card)}>
      <CourseImage src={courseAssetBase+card.image} alt="" loading="lazy"/>
      <span lang="en-US">{card.word_en}</span>
    </button>)}</div>;
  return <details className="formal-wordcards" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary><span>本场景词卡 · {cards.length}张</span><DisclosureCue/></summary>
    {showTip && <p className="wordcard-tip">点击图片即可播放单词</p>}
    {dialogueCards.length>0 && grid(dialogueCards)}
    {extensionCards.length>0 && <section aria-label="扩展词" className="formal-extension-words"><h3>扩展词</h3>{grid(extensionCards)}</section>}
  </details>;
}
