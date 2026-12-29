import {expect,it} from 'vitest';import {readFileSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';import {join} from 'node:path';import {assertControlledReaderManifest,CONTROLLED_PROFILE} from '../src/security/controlledReaderIntake';
const root=(process.env.LIFESAY_R22_FIXTURE_DIR || './private-fixtures/r22');
const pin='c906275869857be26c61a10db31a646dedf08e0753c3eb5863066648c7df4ece';
const bytes=readdirSync(root).filter(n=>n.endsWith('.json')).map(n=>readFileSync(join(root,n))).find(b=>createHash('sha256').update(b).digest('hex')===pin)!;
const files=JSON.parse(bytes.toString()).files as {file:string;bytes:number;sha256:string}[];
const m={schema:3,profile:CONTROLLED_PROFILE,release_status:'approved',approval_ref:'test-only-validator-example',level_id:'SP.DECODING',app_id:'org.aibaize.lifesay',product_id:'aienglish',resources:files.map(f=>({path:f.file,bytes:f.bytes+16,plaintext_sha256:f.sha256,mime:f.file.endsWith('.webp')?'image/webp':f.file.endsWith('.flac')?'audio/flac':'application/json'}))};
it('does not admit the intact earlier R22 candidate after the explicit R25 content pin update',()=>{
 expect(files).toHaveLength(265);
 expect(()=>assertControlledReaderManifest(m)).toThrow('受控读本资源与核准版本不一致');
});
