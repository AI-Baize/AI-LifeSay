

import {describe,it,expect} from 'vitest';
import {parseFamilyCatalog,familyStages} from '../src/product/offscreenFamilyCatalog';
import {mergeFamilyListening} from '../src/product/familyListening';
import {listeningSceneGroups} from '../src/product/ListeningScenePicker';
import type {CourseIndex} from '../src/product/formalCourseData';

const index: CourseIndex={revision_id:'test',runtime_gate:{runtime_enabled:true},groups:{C01:'家庭生活'},scenes:[{scene_id:'ORIGINAL',category:'C01',title:'原场景',runtime_enabled:true,dialogue_lines:[]}],event_frames:[],word_cards:[],listening_programs:[{id:'original',scene_id:'ORIGINAL',kind:'immersion',title:'原场景',audio_mode:'recorded',source:'original',lines:[{id:'1',text:'Hello.',audio_asset:'audio/1.mp3'}]}]};
const stages=familyStages.map(x=>x.id);
const base=(stage:string,kind:string,n:number)=>({id:stage+'-'+kind+'-'+n,stage,title:'Fixture',audio:'audio/fixture.mp3'});
const family=parseFamilyCatalog({revision:'synthetic-only',
 lessons:stages.flatMap(stage=>Array.from({length:8},(_,i)=>({...base(stage,'LESSON',i),setup:'setup',action:'action',first:'first',revisit:'revisit',transfer:'transfer',accepted:'accepted',stop:'stop',lines:[{en:'Hello',zh:'fixture'}]}))),
 music:stages.map(stage=>({...base(stage,'MUSIC',0),how:'fixture',lyricsEn:['Hello'],lyricsZh:['fixture']})),
 stories:stages.map(stage=>({...base(stage,'STORY',0),how:'fixture',pages:[{en:'Hello',zh:'fixture',prop:'fixture',audio:'audio/fixture.mp3'}]}))
});
describe('family listening migration',()=>{
  it('moves all 50 entries into the corresponding existing picker groups, with expected fixture audio references and transcripts',()=>{
    const combined=mergeFamilyListening(index,family);
    for(const [kind,count] of [['immersion',40],['rhyme',5],['story',5]] as const){
      const programs=combined.listening_programs!.filter(p=>p.kind===kind&&p.family);
      expect(programs).toHaveLength(count);
      expect([...listeningSceneGroups(combined,kind).values()].flat().filter(s=>s.scene_id.startsWith('FAMILY-LISTEN-'))).toHaveLength(count);
      for(const program of programs){
        expect(program.lines).toHaveLength(1);
        expect(program.lines[0]!.familyAudio).toBe('audio/fixture.mp3');
        expect(program.family!.transcript.length).toBeGreaterThan(0);
        for(const page of program.family!.transcript)if(page.audio)expect(page.audio).toBe('audio/fixture.mp3');
      }
    }
    expect(combined.groups['FAMILY-LISTEN-E0']).toBe('亲子 · 0–5 个月');
    expect(combined.groups['FAMILY-LISTEN-E1']).toBe('亲子 · 6–11 个月');
    for (const stage of ['0–5 个月','6–11 个月']) {
      const items=combined.listening_programs!.filter(p=>p.family?.stage===stage);
      expect(items).toHaveLength(10);
      expect(items.every(p=>p.family?.adultOnly)).toBe(true);
    }
    expect(index.listening_programs).toHaveLength(1);
    expect(combined.listening_programs![0]).toBe(index.listening_programs![0]);
  });
  it('makes only E2 through E4 lesson audio eligible for timed listening',()=>{
    const scheduled=mergeFamilyListening(index,family,true);
    const added=scheduled.listening_programs!.filter(x=>x.family);
    expect(added).toHaveLength(24);
    expect(added.every(x=>x.kind==='immersion'&&!x.family!.adultOnly)).toBe(true);
    expect(new Set(added.map(x=>x.family!.stage)).size).toBe(3);
    expect([...listeningSceneGroups(scheduled,'immersion').values()].flat()).toHaveLength(25);
  });
});
