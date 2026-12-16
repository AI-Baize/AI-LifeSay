import type {RuntimeSpecialty} from '../security/formalRuntimeSchema';

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('en', {granularity:'sentence'}) : null;
const speechTag = /^(?:[A-Z]\p{L}+(?:\s+[A-Z]\p{L}+)?|[Hh]e|[Ss]he|[Tt]hey|[Ww]e|I)\s+(?:says|said|asks|asked|replies|replied|answers|answered|whispers|whispered)[.!]$/u;
function sentenceParts(raw: string): string[] {
 const lines=raw.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean);
 return lines.flatMap(line=>{
  const parts=segmenter ? Array.from(segmenter.segment(line), s=>s.segment)
   : line.replace(/([.!?]+["”’)\]]*)\s+/gu,'$1\u0000').split('\u0000');
  const result:string[]=[];
  for(const text of parts) {
   const part=text.trim();
   if(result.length && /[?!][”"]$/u.test(result[result.length-1]!) && speechTag.test(part)) {
    // “Can you help?” Daisy asks. is one scripted utterance, not two.
    result[result.length-1]+=' '+part;
   } else if(part)result.push(part);
  }
  return result;
 });
}
function sentenceKey(raw:string) {
 return raw.normalize('NFKC').replace(/[‘’]/gu,"'").replace(/[“”]/gu,'"')
  .replace(/^[\s"'([{]+|[\s"')\]}.!?]+$/gu,'').trim().replace(/\s+/gu,' ').toLowerCase();
}

export function summarizeSpecialty(specialty:RuntimeSpecialty) {
 const images=new Set<string>();
 let sentences=0;
 for(const page of specialty.pages) {
  if(page.image)images.add(page.image);
  if(page.feedback_image)images.add(page.feedback_image);
  // Reading text is often repeated verbatim by a prompt track. Count the
  // language once on that page, but keep a deliberate repeat on a later page.
  const language=new Set<string>();
  for(const text of [page.text??'',...page.prompts.map(line=>line.text),...page.feedback.map(line=>line.text)]) {
   for(const part of sentenceParts(text)) {
    const key=sentenceKey(part);
    if(key && /[a-z]/iu.test(key))language.add(key);
   }
  }
  sentences+=language.size;
 }
 return {pages:specialty.pages.length,images:images.size,sentences};
}
export type SpecialtyStats=ReturnType<typeof summarizeSpecialty>;
