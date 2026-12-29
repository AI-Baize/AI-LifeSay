// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({list:vi.fn(),catalog:vi.fn(),scene:vi.fn(),runtime:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true}}));
vi.mock('../src/security/formalLevelImport',()=>({listFormalLevels:m.list,openFormalCatalog:m.catalog,openFormalScene:m.scene,openFormalRuntime:m.runtime}));
const base:any={revision_id:'base',runtime_gate:{runtime_enabled:true},groups:{},scenes:[],event_frames:[],word_cards:[],listening_programs:[]};
const entry=(id:string)=>({scene_id:id,title:id,category:'C01',category_title:'家庭',frame_count:1,line_count:1,search:[],cover:'x.webp'});
const opened={frames:[],word_cards:[],parent_media:[]};
it('records authorized package calls, fallback, and exclusion of unauthorized packages',async()=>{
 const rows=Array.from({length:40},(_,i)=>({id:'p'+i,level:'SG01',version:String(100-i),profile:'lifesay-runtime-v3',authorized:true}));
 rows.push({id:'no-access',level:'SG02',version:'999',profile:'lifesay-runtime-v3',authorized:false});
 m.list.mockResolvedValue(rows);m.catalog.mockImplementation(async(id:string)=>id==='p0'||id==='p1'?[entry('target')]:[entry('scene-'+id)]);
 m.scene.mockImplementation(async(id:string)=>{if(id==='p0')throw Error('corrupt');return opened});
 const {mergeLicensedScenes}=await import('../src/security/licensedSceneIndex');
 const start=performance.now();const directory=await mergeLicensedScenes(base);const directoryMs=performance.now()-start;
 expect(directory.scenes.find(x=>x.scene_id==='target')?.segmented?.packageId).toBe('p0');expect(m.catalog).toHaveBeenCalledTimes(40);
 m.catalog.mockClear();const now=performance.now();const details=await mergeLicensedScenes(base,'target');const detailMs=performance.now()-now;
 expect(details.scenes.find(x=>x.scene_id==='target')?.segmented?.packageId).toBe('p1');expect(details.unavailableLicensedScenes).toContain('target');expect(m.scene.mock.calls.map(x=>x[0])).toEqual(['p0','p1']);expect(m.catalog).toHaveBeenCalledTimes(40);expect(m.catalog).not.toHaveBeenCalledWith('no-access');
 process.stdout.write(JSON.stringify({fixture:'40 authorized, 1 unauthorized, 2 duplicate candidates',directoryMs:Number(directoryMs.toFixed(3)),detailMs:Number(detailMs.toFixed(3)),directoryCatalogCalls:40,detailCatalogCalls:m.catalog.mock.calls.length,detailSceneCalls:m.scene.mock.calls.length})+'\n');
});
