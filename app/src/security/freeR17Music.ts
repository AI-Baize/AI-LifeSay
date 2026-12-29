import Dexie from 'dexie';
import {Capacitor} from '@capacitor/core';
import {sha256} from './protocol';
import type {CourseIndex} from '../product/formalCourseData';

// Only publisher-approved whole-archive digests go here. Do not pin the
// editorial ZIP, which deliberately uses a non-importable preview schema.
const innerPayloadSha='edea9ddb6f00f4692e1bc8a33a5b202aa78a82a30945eaabcb26cdf6ede71acb';
const signedReleaseSha='085f9a986e10ad9be67e6fbd3b115c0d0022e1233316a9898a51abf139be9c07';
const packagePublicSpki='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0QK+4zcCtRRrHQljM/DfUwUAbCbQjTXiwD6kWJsw+mgvDWWr1xJE3oTfmXOVGfi5OEaBje7LAdCF/+uhZMwQU1Hy7wNRddYAAY+sss2XDXfEvNiXWJK3mm9EYZ6+rkCAF3DIPLmwGFZE6d0g9FgNvl8L6gb8k2MQg/V+8Nqep8wD7aO1jQF+LvSqvZEyt2nCW/xNYjawIaPbLn7+9JyJhsiQtADwhroKpCWMYJl8zC3ZtpZMAU5CGTCucwq8OSt+RPh2VfZ100U4jP6nmraZVuGqNbUV1DCyuiJRN5B7ERgcvVkbvkC6OswhUIBBhQW9vLEf+wbV3SDv4oD7mv72MQIDAQAB';
const archiveLimit=24*1024*1024, fileLimit=2*1024*1024;
const reHash=/^[a-f0-9]{64}$/;
const reScene=/^SC-C0[1-3]-\d{3}$/;
const freeRef=/^(?:.*\/)?__free-r17\/([a-f0-9]{64})\/(SC-C0[1-3]-\d{3}-rhyme)\/(\d{2})\.wav$/;
export const isFreeR17Audio=(x:string)=>freeRef.test(x);
type Clip={lineId:string;text:string;file:string;sha256:string;bytes:number;seconds:number};
type Program={programId:string;sourceProgramId:string;sourceSceneId:string;lines:Clip[]};
type Pack={hash:string;revision:string;programs:Program[];files:Map<string,Uint8Array<ArrayBuffer>>};
const obj=(x:unknown): x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const sentence=(x:unknown,max=400):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const bytes=(s:ArrayBuffer,start:number,end:number)=>new Uint8Array(s.slice(start,end));
const decode=(b:Uint8Array)=>new TextDecoder('utf-8',{fatal:true}).decode(b);

export async function verifyFreeR17Music(buffer:ArrayBuffer,pins:readonly string[]):Promise<Pack>{
 if(buffer.byteLength<128||buffer.byteLength>archiveLimit)throw Error('免费音乐包大小无效');
 const hash=await sha256(buffer);
 if(!pins.includes(hash))throw Error('未找到此版本的正式免费音乐包校验记录');
 const v=new DataView(buffer), files=new Map<string,Uint8Array<ArrayBuffer>>();let pos=0;
 if(v.getUint32(buffer.byteLength-22,true)!==0x06054b50 || v.getUint16(buffer.byteLength-2,true)!==0)throw Error('音乐包目录无效');
 const central=v.getUint32(buffer.byteLength-6,true);
 if(central>=buffer.byteLength-22)throw Error('音乐包目录无效');
 while(pos<central){
  if(pos+30>central||v.getUint32(pos,true)!==0x04034b50)throw Error('免费音乐包格式无效');
  const flags=v.getUint16(pos+6,true),method=v.getUint16(pos+8,true),len=v.getUint32(pos+18,true),nameLen=v.getUint16(pos+26,true),extra=v.getUint16(pos+28,true);
  const st=pos+30+nameLen+extra;
  if((flags&~0x800)!==0||method!==0||len!==v.getUint32(pos+22,true)||len>fileLimit||!len||!nameLen||nameLen>150||st+len>central||files.size>=118)throw Error('免费音乐包文件格式无效');
  const name=decode(bytes(buffer,pos+30,pos+30+nameLen));
  if(!/^(?:manifest\.json|README\.md|media\/SC-C0[1-3]-\d{3}-rhyme\/\d{2}\.wav)$/.test(name)||files.has(name))throw Error('免费音乐包路径不受支持');
  files.set(name,bytes(buffer,st,st+len));pos=st+len;
 }
 const mBytes=files.get('manifest.json');
 if(!mBytes||mBytes.length>200000)throw Error('免费音乐包清单缺失');
 const m:unknown=JSON.parse(decode(mBytes));
 if(!obj(m)||m.schema!=='lifesay-free-offline-music-v1'||m.packageId!=='free-r17-legacy30'||m.distribution!=='free-app-import'||m.appImportAllowed!==true||
    m.paymentRequired!==false||m.deviceLicenseRequired!==false||m.audienceAgeYears!=='3-6'||m.mayWriteExistingMediaPaths!==false||!Array.isArray(m.replaces)||m.replaces.length||
    typeof m.revision!=='string'||!/^[A-Za-z0-9.-]{1,64}$/.test(m.revision)||!Array.isArray(m.programs)||m.programs.length!==30)throw Error('不是可导入的正式免费音乐包');
 const programs:Program[]=[],programIds=new Set<string>(),seen=new Set<string>();
 for(const z of m.programs){
  if(!obj(z)||typeof z.sourceSceneId!=='string'||!reScene.test(z.sourceSceneId)||z.sourceProgramId!==z.sourceSceneId+'-rhyme'||z.programId!=='free-r17-30:'+z.sourceProgramId||programIds.has(z.sourceProgramId)||!sentence(z.title,120)||z.playback!=='rhythmic-spoken'||!Array.isArray(z.lines)||!z.lines.length||z.lines.length>12)throw Error('免费音乐条目无效');
  programIds.add(z.sourceProgramId);
  const lines:Clip[]=[]; const lineIds=new Set<string>();
  for(const [i,l] of z.lines.entries()){
   const wanted='media/'+z.sourceProgramId+'/'+String(i+1).padStart(2,'0')+'.wav';
   if(!obj(l)||l.file!==wanted||(typeof l.lineId!=='string'||lineIds.has(l.lineId)||!(l.lineId===z.sourceProgramId+'-'+(i+1)||(l.lineId.startsWith(z.sourceSceneId+'-L')&&/^\d{3}$/.test(l.lineId.slice(-3))&&l.lineId.length===z.sourceSceneId.length+5)))||!sentence(l.text)||typeof l.sha256!=='string'||!reHash.test(l.sha256)||typeof l.bytes!=='number'||!Number.isSafeInteger(l.bytes)||typeof l.seconds!=='number'||!Number.isFinite(l.seconds)||l.seconds<=0||l.seconds>45||seen.has(wanted))throw Error('免费音乐音轨清单无效');
   const f=files.get(wanted);
   if(!f||f.length!==l.bytes||f.length<44||decode(f.subarray(0,4))!=='RIFF'||decode(f.subarray(8,12))!=='WAVE'||await sha256(f)!==l.sha256)throw Error('免费音乐音轨校验失败');
   seen.add(wanted);lineIds.add(l.lineId);lines.push({lineId:l.lineId,text:l.text,file:wanted,sha256:l.sha256,bytes:l.bytes,seconds:l.seconds});
  }
  programs.push({programId:z.programId,sourceProgramId:z.sourceProgramId,sourceSceneId:z.sourceSceneId,lines});
 }
 if(seen.size!==116||files.size!==seen.size+1+(files.has('README.md')?1:0))throw Error('免费音乐包缺少音轨或有额外文件');
 files.delete('manifest.json');files.delete('README.md');
 return {hash,revision:m.revision,programs,files};
}
function publicMusicMatch(base:CourseIndex,pack:Pack){
 const result=new Map<string,Program>();
 for(const x of pack.programs){
  const scene=base.scenes.find(s=>s.scene_id===x.sourceSceneId);
  const p=base.listening_programs?.find(s=>s.id===x.sourceProgramId&&s.scene_id===x.sourceSceneId&&s.kind==='rhyme'&&s.audio_mode==='melodic_rhyme'&&!s.family);
  if(!scene||!scene.runtime_enabled||scene.segmented||scene.licensed_level_id||!p||p.lines.length!==x.lines.length||!p.lines.every((l,i)=>l.id===x.lines[i]?.lineId&&l.text===x.lines[i]?.text&&(l.audio_asset?.startsWith('audio/rhyme-music/')||Boolean(l.audio_asset&&freeRef.exec(l.audio_asset)?.[2]===x.sourceProgramId))))return null;
  result.set(x.sourceProgramId,x);
 }
 return result;
}
export function overlayFreeR17Music(base:CourseIndex,pack:Pack):CourseIndex{
 const programs=publicMusicMatch(base,pack);
 if(!programs)return base;
 return {...base,listening_programs:base.listening_programs!.map(p=>{
  const a=programs.get(p.id);
  if(!a||p.kind!=='rhyme'||p.family||p.scene_id!==a.sourceSceneId)return p;
  return {...p,lines:p.lines.map((l,i)=>({...l,audio_asset:'__free-r17/'+pack.hash+'/'+a.lines[i]!.file.slice(6)}))};
 })};
}
const wrapperLimit=25*1024*1024;
function unb64(s:string){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
// Strict stored ZIP envelope; never interpret arbitrary filenames or extract paths.
async function verifySignedFreeR17Music(buffer:ArrayBuffer):Promise<Pack>{
 if(buffer.byteLength<256||buffer.byteLength>wrapperLimit)throw Error('正式免费音乐包大小无效');
 const v=new DataView(buffer),end=buffer.byteLength-22;
 if(v.getUint32(end,true)!==0x06054b50||v.getUint16(end+4,true)!==0||v.getUint16(end+6,true)!==0||v.getUint16(end+8,true)!==3||v.getUint16(end+10,true)!==3||v.getUint16(end+20,true)!==0)throw Error('正式免费音乐包目录无效');
 const cd=v.getUint32(end+16,true),size=v.getUint32(end+12,true);
 if(cd+size!==end||cd>=end)throw Error('正式免费音乐包边界无效');
 const wanted=new Map<string,number>([['release.json',200000],['release.sig',256],['payload.zip',archiveLimit]]);
 const files=new Map<string,{data:Uint8Array<ArrayBuffer>;offset:number;crc:number}>();
 let pos=0;
 while(pos<cd){
  if(pos+30>cd||v.getUint32(pos,true)!==0x04034b50)throw Error('正式免费音乐包条目无效');
  const flags=v.getUint16(pos+6,true),method=v.getUint16(pos+8,true),crc=v.getUint32(pos+14,true),len=v.getUint32(pos+18,true),plain=v.getUint32(pos+22,true),nameLen=v.getUint16(pos+26,true),extra=v.getUint16(pos+28,true);
  const start=pos+30+nameLen+extra;
  if((flags&~0x800)!==0||method!==0||len!==plain||!len||!nameLen||nameLen>64||extra!==0||start+len>cd)throw Error('正式免费音乐包条目边界无效');
  const name=decode(bytes(buffer,pos+30,pos+30+nameLen)),limit=wanted.get(name);
  if(!limit||len>limit||files.has(name))throw Error('正式免费音乐包条目不在允许范围');
  files.set(name,{data:bytes(buffer,start,start+len),offset:pos,crc});pos=start+len;
 }
 if(pos!==cd||files.size!==3)throw Error('正式免费音乐包不完整');
 const seen=new Set<string>();
 while(pos<end){
  if(pos+46>end||v.getUint32(pos,true)!==0x02014b50)throw Error('正式免费音乐包中央目录无效');
  const flags=v.getUint16(pos+8,true),method=v.getUint16(pos+10,true),crc=v.getUint32(pos+16,true),packed=v.getUint32(pos+20,true),plain=v.getUint32(pos+24,true),nameLen=v.getUint16(pos+28,true),extra=v.getUint16(pos+30,true),comment=v.getUint16(pos+32,true),disk=v.getUint16(pos+34,true),offset=v.getUint32(pos+42,true),next=pos+46+nameLen;
  if((flags&~0x800)!==0||method!==0||packed!==plain||!nameLen||nameLen>64||extra!==0||comment!==0||disk!==0||next>end)throw Error('正式免费音乐包中央目录边界无效');
  const name=decode(bytes(buffer,pos+46,next)),f=files.get(name);
  if(!f||seen.has(name)||f.offset!==offset||f.crc!==crc||f.data.length!==plain)throw Error('正式免费音乐包索引不一致');
  seen.add(name);pos=next;
 }
 if(pos!==end||seen.size!==3)throw Error('正式免费音乐包索引不完整');
 const raw=files.get('release.json')!.data,signature=files.get('release.sig')!.data,payload=files.get('payload.zip')!.data;
 if(signature.length!==256||await sha256(raw)!==signedReleaseSha||await sha256(payload)!==innerPayloadSha)throw Error('正式免费音乐包摘要不匹配');
 const key=await crypto.subtle.importKey('spki',unb64(packagePublicSpki),{name:'RSA-PSS',hash:'SHA-256'},false,['verify']);
 const domain=new TextEncoder().encode('lifesay-free-offline-music-release-v1\0');
 const message=new Uint8Array(domain.length+raw.length);message.set(domain);message.set(raw,domain.length);
 if(!await crypto.subtle.verify({name:'RSA-PSS',saltLength:32},key,signature,message))throw Error('正式免费音乐包签名无效');
 const manifest=JSON.parse(decode(raw));
 if(manifest.schema!=='lifesay-free-offline-music-release-v1'||manifest.project!=='aienglish'||manifest.appId!=='org.aibaize.lifesay'||manifest.scope!=='LS-MEDIA-FREE-LEGACY30'||manifest.policy!=='signed-free'||manifest.paymentRequired!==false||manifest.deviceLicenseRequired!==false||manifest.audienceAgeYears!=='3-6'||manifest.programs!==30||manifest.clips!==116||manifest.payloadBytes!==payload.byteLength||manifest.payloadSha256!==innerPayloadSha)throw Error('正式免费音乐包发行范围错误');
 return verifyFreeR17Music(payload.buffer,[innerPayloadSha]);
}
type Stored={id:string;archive:ArrayBuffer};
const db=new Dexie('lifesay-free-music-v1');
db.version(1).stores({downloads:'id'});
let active:Promise<Pack|null>|undefined;
export const freeR17ImportAvailable=()=>Capacitor.getPlatform()==='android'&&signedReleaseSha.length===64;
async function loaded(){
 if(!freeR17ImportAvailable())return null;
 active??=db.table<Stored>('downloads').get('free-r17-legacy30').then(x=>x?verifySignedFreeR17Music(x.archive):null).catch(()=>null);
 return active;
}
export async function importFreeR17Music(file:File,base:CourseIndex){
 if(!freeR17ImportAvailable())throw Error('此版本还未开放免费音乐包导入');
 if(file.size>wrapperLimit)throw Error('免费音乐包过大');
 const archive=await file.arrayBuffer(),pack=await verifySignedFreeR17Music(archive);
 if(!publicMusicMatch(base,pack))throw Error('音乐包与 App 的 30 首原场景不匹配');
 await db.table<Stored>('downloads').put({id:'free-r17-legacy30',archive});
 active=Promise.resolve(pack);
 window.dispatchEvent(new Event('lifesay-resources-changed'));
 return pack.revision;
}
export async function withFreeR17Music(base:CourseIndex){
 const p=await loaded();
 return p?overlayFreeR17Music(base,p):base;
}
export async function freeR17AudioBytes(ref:string){
 const x=freeRef.exec(ref),pack=await loaded();
 if(!x||!pack||pack.hash!==x[1])throw Error('免费音乐音轨未导入');
 const b=pack.files.get('media/'+x[2]+'/'+x[3]+'.wav');
 if(!b)throw Error('免费音乐音轨未找到');
 return b.slice();
}

