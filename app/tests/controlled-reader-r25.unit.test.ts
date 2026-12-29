import {expect,it} from 'vitest';import {readFileSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';import {join} from 'node:path';import {assertControlledReaderManifest,openReaderR21,CONTROLLED_PROFILE} from '../src/security/controlledReaderIntake';
const root=(process.env.LIFESAY_R25_FIXTURE_DIR || './private-fixtures/r25');
const pin='0d8c9eea3459d4a908fb12e35b846ffbe2b04392a6c6ced5b84a6c95e9907311';
const bytes=readdirSync(root).filter(n=>n.endsWith('.json')).map(n=>readFileSync(join(root,n))).find(b=>createHash('sha256').update(b).digest('hex')===pin)!;
const files=JSON.parse(bytes.toString()).files as {file:string;bytes:number;sha256:string}[];
const m={schema:3,profile:CONTROLLED_PROFILE,release_status:'approved',approval_ref:'test-only-validator-example',level_id:'SP.DECODING',app_id:'org.aibaize.lifesay',product_id:'aienglish',resources:files.map(f=>({path:f.file,bytes:f.bytes+16,plaintext_sha256:f.sha256,mime:f.file.endsWith('.webp')?'image/webp':f.file.endsWith('.flac')?'audio/flac':'application/json'}))};
it('is an exact additive approved-only profile admission, never classic or a duplicate',()=>{
 expect(assertControlledReaderManifest(m)).toEqual(files);
 for(const props of [{profile:'lifesay-runtime-v3'},{release_status:'internal_test'},{level_id:'SP.HIK'},{resources:[m.resources[1],...m.resources.slice(1)]},{resources:[{...m.resources[0],plaintext_sha256:'f'.repeat(64)},...m.resources.slice(1)]}])expect(()=>assertControlledReaderManifest({...m,...props} as typeof m)).toThrow();
});
it('opens only catalog and first pages until explicit adult confirmation, then authenticates the three exact media variants',async()=>{
 const reads:string[]=[];const rd=await openReaderR21(async p=>{reads.push(p);return readFileSync(join(root,'runtime',p));},assertControlledReaderManifest(m));
 const b=await rd.openBook('R13-DR-02');
 await expect(b.revealAfter(true)).rejects.toThrow();for(let i=0;i<4;i++)expect(b.readPage(i)).toBeTruthy();await expect(b.revealAfter(false)).rejects.toThrow();
 expect(reads).toHaveLength(2);expect(reads.every(p=>p==='catalog.json'||p.startsWith('first/'))).toBe(true);
 const a=await b.revealAfter(true);
 expect(Buffer.from(await a.pages[1]!.openImage()).subarray(8,12).toString()).toBe('WEBP');
 expect(Buffer.from(await a.pages[1]!.openAudio()).subarray(0,4).toString()).toBe('fLaC');
 expect(Buffer.from(await a.openWhole()).subarray(0,4).toString()).toBe('fLaC');
});
it('rejects prior manifest and mixed old/new art or sound while binding changed book page 2',async()=>{
 const oldRoot=(process.env.LIFESAY_R22_FIXTURE_DIR || './private-fixtures/r22');
 const oldSha='c906275869857be26c61a10db31a646dedf08e0753c3eb5863066648c7df4ece';
 const previousRaw=readdirSync(oldRoot).filter(n=>n.endsWith('.json')).map(n=>readFileSync(join(oldRoot,n))).find(b=>createHash('sha256').update(b).digest('hex')===oldSha)!;
 const previous=new Map<string,{file:string;bytes:number;sha256:string}>(JSON.parse(previousRaw.toString()).files.map((f:{file:string;bytes:number;sha256:string})=>[f.file,f]));
 const pathArt='media/art/R13-DR-02-P02.webp',pathSound='media/audio/R13-DR-02-P02.flac';
 for(const path of [pathArt,pathSound]){
  expect(files.find(f=>f.file===path)?.sha256).not.toBe(previous.get(path)?.sha256);
  const legacy=m.resources.map(row=>row.path===path?{...row,bytes:previous.get(path)!.bytes+16,plaintext_sha256:previous.get(path)!.sha256}:row);
  expect(()=>assertControlledReaderManifest({...m,resources:legacy})).toThrow();
  const r=await openReaderR21(async f=>readFileSync(f===path?join(oldRoot,'app-resource-payload',f):join(root,'runtime',f)),assertControlledReaderManifest(m));
  const b=await r.openBook('R13-DR-02');for(let i=0;i<4;i++)b.readPage(i);
  const a=await b.revealAfter(true);
  await expect(path===pathArt?a.pages[1]!.openImage():a.pages[1]!.openAudio()).rejects.toThrow('signed bytes mismatch');
 }
 expect(()=>assertControlledReaderManifest({...m,resources:m.resources.map(row=>({...row,bytes:previous.get(row.path)!.bytes+16,plaintext_sha256:previous.get(row.path)!.sha256}))})).toThrow();
});
