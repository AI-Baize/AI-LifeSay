import { test } from 'vitest';
import assert from 'node:assert/strict';
import {eligibleListeningMediaScene as scene,eligibleListeningMediaItem as item} from '../src/security/r13ListeningMedia';
const candidate={scene_id:'R4-BOOK-01',licensed_level_id:'SP.READALOUD',runtime_enabled:true,segmented:{profile:'lifesay-runtime-v3'}};
const media={id:'R4-BOOK-01',kind:'story',pages:[{}]};
test('new staged reading only via matching licensed resource and exact story id',()=>{
  assert.ok(scene(candidate)); assert.ok(item(candidate,media));
  for(const s of [{...candidate,licensed_level_id:'SP.DECODING'},{...candidate,licensed_level_id:'SG01.01'},{...candidate,licensed_level_id:undefined},{...candidate,runtime_enabled:false},{...candidate,segmented:undefined},{...candidate,scene_id:'R4-BOOK-99'}]) assert.equal(item(s,media),false);
  for(const m of [{...media,kind:'rhythm'},{...media,kind:'vocabulary'},{...media,id:'OTHER'},{...media,pages:[]}]) assert.equal(item(candidate,m),false);
  assert.ok(item({...candidate,scene_id:'R4-BOOK-02'},{...media,id:'R4-BOOK-02'}));
});
test('existing allowed scenes and formats unchanged',()=>{
 for(const id of ['D13','D21','X03-01','X06-01','X11-01','X15-03','X23-01']){
  const s={...candidate,scene_id:id,licensed_level_id:'SG01.04'};
  assert.ok(item(s,media));assert.ok(item(s,{...media,kind:'rhythm'}));assert.equal(item(s,{...media,kind:'vocabulary'}),false);
 }
});


