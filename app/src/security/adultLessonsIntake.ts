import pins from './r18-adult-source-pins.json';
export const R18_ADULT_PROFILE='lifesay-runtime-adult-lessons-v1';
export const R18_ADULT_VERSION='r18-1217-adult-word-twice-v1';
type Source={path:string;mime:string;bytes:number;sha256:string};
type Resource={path:string;mime:string;bytes:number;plaintext_sha256?:string};
type Manifest={profile?:string;level_id:string;level_version:string;release_status?:string;approval_ref?:string;resources:Resource[]};
type Cue={word:string;pass_number:number;start_ms:number;end_ms:number};
type Lesson={lessonId:string;title:string;role:'adult-preparation';autoplay:false;childFirstRead:false;image:string;tracks:readonly {kind:'adult-model-two-pass';audio:string;additionalPlayerDelayMs:0}[];words:readonly string[];cues:readonly Cue[]};
const sources=new Map<string,Source>(pins.resources.map(r=>[r.path,r]));
const fail=():never=>{throw Error('家长备课拼读资源与已审核版本不匹配')};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(x:unknown,keys:string[])=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const almost=(a:number,b:number)=>Math.abs(a-b)<=0.1;
export function assertR18AdultManifest(m:Manifest){
 if(m.profile!==R18_ADULT_PROFILE||m.level_id!=='SP.DECODING'||m.level_version!==R18_ADULT_VERSION||m.release_status!=='approved'||!m.approval_ref||!/^[A-Za-z0-9._-]{1,100}$/.test(m.approval_ref)||pins.schema!=='lifesay-r18-adult-pinned-sources-v1'||pins.role!=='adult-preparation'||pins.firstRead!==false||pins.autoplay!==false||pins.lessonIds.length!==35||sources.size!==105||m.resources.length!==sources.size)fail();
 const seen=new Set<string>();for(const r of m.resources){const p=sources.get(r.path);if(!p||seen.has(r.path)||r.mime!==p.mime||r.plaintext_sha256!==p.sha256||r.bytes!==p.bytes+16)fail();seen.add(r.path);}
 return true;
}
const hash=async (bytes:Uint8Array<ArrayBuffer>)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
// Caller must have verified formal v4 grant + exact signed archive, no URL or plaintext fallback.
export async function openR18Adult(read:(path:string)=>Promise<Uint8Array<ArrayBuffer>>,m:Manifest){
 assertR18AdultManifest(m);
 const verify=async(path:string)=>{const src=sources.get(path);if(!src)throw Error('未审核资源');const b=await read(path);if(b.length!==src.bytes||await hash(b)!==src.sha256){b.fill(0);fail();}return b;};
 const lessons:Lesson[]=[];
 for(const id of pins.lessonIds){
  const bytes=await verify('runtime/'+id+'.json');
  try{
   const l=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as Lesson;
   if(!exact(l,['lessonId','title','role','autoplay','childFirstRead','image','tracks','words','cues'])||l.lessonId!==id||typeof l.title!=='string'||!l.title.trim()||l.title.length>100||l.role!=='adult-preparation'||l.autoplay!==false||l.childFirstRead!==false||l.image!=='media/'+id+'-adult-card.webp'||!Array.isArray(l.tracks)||l.tracks.length!==1||!exact(l.tracks[0],['kind','audio','additionalPlayerDelayMs'])||l.tracks[0]?.kind!=='adult-model-two-pass'||l.tracks[0]?.audio!=='media/'+id+'--normal-word-twice.wav'||l.tracks[0]?.additionalPlayerDelayMs!==0||!Array.isArray(l.words)||!l.words.length||!l.words.every(w=>typeof w==='string'&&/^[A-Za-z'-]{1,40}$/.test(w))||!Array.isArray(l.cues)||l.cues.length!==l.words.length*2)fail();
   for(let i=0;i<l.cues.length;i++){const c=l.cues[i]!;const prev=l.cues[i-1];if(!exact(c,['word','pass_number','start_ms','end_ms'])||c.word!==l.words[Math.floor(i/2)]||c.pass_number!==1+i%2||!Number.isFinite(c.start_ms)||!Number.isFinite(c.end_ms)||c.end_ms<=c.start_ms||!almost(c.start_ms,prev?prev.end_ms+500:500))fail();}
   lessons.push(l);
  }finally{bytes.fill(0);}
 }
 const total=lessons.reduce((n,l)=>n+l.cues.length,0);
 if(total!==222)fail();
 return Object.freeze({lessons:Object.freeze(lessons),async previewImage(id:string){
   const lesson=lessons.find(x=>x.lessonId===id);if(!lesson)throw Error('课号不存在');
   const bytes=await verify(lesson.image);try{return URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));}finally{bytes.fill(0);}
 },async media(id:string,kind:'image'|'audio',adultConfirmed:boolean){
   if(adultConfirmed!==true)throw Error('请由家长明确打开备课内容');
   const l=lessons.find(x=>x.lessonId===id);if(!l)throw Error('课号不存在');
   const path=kind==='audio'?l.tracks[0]!.audio:l.image;
   const b=await verify(path);try{return URL.createObjectURL(new Blob([b],{type:kind==='audio'?'audio/wav':'image/webp'}));}finally{b.fill(0);}
 }});
}
