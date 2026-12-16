
import { describe, expect, it } from 'vitest';
import { familyAssetPath, familyAssetUrl, getFamilyOrigin, getFamilyStage, isAdultOnly, parseFamilyCatalog } from '../src/product/offscreenFamilyCatalog';
const lesson = {id:'AE03-E0-01',stage:'E0',title:'你好',audio:'audio/a.mp3',setup:'面对面',action:'轻声说',first:'先等候',revisit:'另一次说',transfer:'换一位熟悉家人',accepted:'无回应也可以',stop:'不适马上停',lines:[{en:'Hello.',zh:'你好。'}],word:{en:'hello',zh:'你好',action:'生活中问候',image:'img/a.svg',audio:'audio/b.mp3'}};
describe('offscreen family catalog', () => {
  it('selects editorial stages without letting user input escape origin routing', () => {
    expect(['E0','E1','E2','E3','E4'].map(x=>isAdultOnly(getFamilyStage(x)!))).toEqual([true,true,false,false,false]);
    expect(getFamilyStage('E5')).toBeUndefined();
    expect(getFamilyOrigin('https://other.test')).toBe('ways');
    expect(getFamilyOrigin('home')).toBe('home');
    expect(getFamilyOrigin('scenes')).toBe('scenes');
  });
  it('does not accept external or traversal audio or mismatched asset types', () => {
    for(const url of ['https://example.com/x.mp3','//e.test/x.mp3','../x.mp3','audio/../x.mp3','%2ex.mp3','audio\\\\foo.mp3','audio/a.mp3?q=1','file://a.mp3']) expect(familyAssetPath(url)).toBe(false);
    expect(familyAssetUrl('audio/clip.mp3')).toMatch(/offscreen-family\/audio\/clip\.mp3$/);
    expect(()=>parseFamilyCatalog({revision:'r',lessons:[{...lesson,audio:'image/a.svg'}]})).toThrow();
  });
  it('rejects missing core fields, unknown stage, or repeated IDs; optional media is backward-compatible', () => {
    const c=parseFamilyCatalog({revision:'r',lessons:[lesson]});
    expect(c.lessons[0]?.lines[0]?.en).toBe('Hello.');
    expect(c.music).toEqual([]);
    for(const bad of [{...lesson,lines:[]},{...lesson,stage:'SG01'},{...lesson,stop:''}])
      expect(()=>parseFamilyCatalog({revision:'r',lessons:[bad]})).toThrow();
    expect(()=>parseFamilyCatalog({revision:'r',lessons:[lesson,lesson]})).toThrow();
  });
});

