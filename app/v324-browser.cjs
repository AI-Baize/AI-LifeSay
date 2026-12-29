const {chromium}=require('playwright'),path=require('path'),fs=require('fs');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage({viewport:{width:390,height:844}});
p.on('pageerror',e=>{console.log('PAGE_ERROR',e.message);process.exitCode=1});
await p.route('**/*',r=>{const u=new URL(r.request().url());const f=path.resolve('dist','.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));return f.startsWith(path.resolve('dist')+path.sep)&&fs.existsSync(f)?r.fulfill({path:f}):r.abort()});
await p.goto('http://localhost/#/today');await p.locator('.ux-kid-home').getByText('儿童模式',{exact:true}).click({timeout:15000});
await p.getByRole('heading',{name:'准备今天的阅读'}).waitFor();
await p.screenshot({path:'../../setup-390.png'});
const order=await p.evaluate(()=>{const mode=document.querySelector('.kid-mode-section');const select=document.querySelector('.kid-select');return {modeBottom:mode.getBoundingClientRect().bottom,selectTop:select.getBoundingClientRect().top}});
if(order.modeBottom>=order.selectTop) throw Error('MODE_ORDER');console.log('MODE',order);
await p.getByRole('button',{name:/选择场景.*›/}).click();await p.getByRole('heading',{name:'选择场景',exact:true}).waitFor();
for(const width of [320,360,390,430]){await p.setViewportSize({width,height:844});const s=await p.evaluate(()=>{const d=document.querySelector('.kid-picker');const t=d.querySelector('h2');let r=document.createRange();r.selectNodeContents(t);let tr=r.getBoundingClientRect(),dr=d.getBoundingClientRect(),br=d.querySelector('.ux-learning-back').getBoundingClientRect();return {width:innerWidth, title:t.textContent,titleWidth:tr.width,headerLeft:tr.left,headerRight:tr.right,pickerWidth:dr.width,backRight:br.right,scrollWidth:d.scrollWidth}});console.log('TITLE',s);if(s.title!=='选择场景'||s.headerLeft<s.backRight||s.headerRight>width||s.scrollWidth>width)throw Error('TITLE_CLIP')}
await p.setViewportSize({width:390,height:844});await p.screenshot({path:'../../picker-390.png'});
await p.getByRole('button',{name:/家庭/}).first().click();await p.getByRole('dialog',{name:/家庭.*选择小场景/}).waitFor();
for(const width of [320,360,390,430]){await p.setViewportSize({width,height:844});const s=await p.evaluate(()=>{const d=document.querySelector('.kid-scene-dialog');const opts=d.querySelector('.kid-scene-options');const actions=d.querySelector('.kid-scene-actions');const dr=d.getBoundingClientRect(),ar=actions.getBoundingClientRect();return {width:innerWidth,dialogWidth:dr.width,dialogBottom:dr.bottom,scrollWidth:d.scrollWidth,listScrollable:opts.scrollHeight>opts.clientHeight,actionsBottom:ar.bottom,coverCount:d.querySelectorAll('img').length}});console.log('POPUP',s);if(s.dialogWidth>width||s.scrollWidth>s.dialogWidth+1||s.dialogBottom>844||s.actionsBottom>844||!s.listScrollable||!s.coverCount)throw Error('POPUP_LAYOUT')}
await p.setViewportSize({width:390,height:844});await p.waitForFunction(()=>[...document.querySelectorAll('.kid-scene-dialog img')].some(x=>x.naturalWidth>0));
await p.locator('.kid-scene-dialog .kid-option input').nth(1).check();await p.locator('.kid-scene-dialog .kid-option input').nth(2).check();await p.screenshot({path:'../../scene-popup-390.png'});
await p.getByRole('button',{name:'完成选择'}).click();await p.getByRole('button',{name:'确认选择'}).click();await p.getByRole('button',{name:'开始阅读'}).click();await p.locator('.kid-picture img').waitFor();
await p.waitForFunction(()=>document.querySelector('.kid-picture img')?.naturalWidth>0);
for(const width of [320,360,390,430]){await p.setViewportSize({width,height:844});const stats=await p.evaluate(()=>{const dock=document.querySelector('.kid-reader-dock'),nav=document.querySelector('.product-nav');return {width:innerWidth,document:document.documentElement.scrollWidth,controls:[...dock.querySelectorAll('button')].map(x=>({label:x.textContent,visible:x.getBoundingClientRect().bottom<=innerHeight&&x.getBoundingClientRect().top>=0})),navHidden:getComputedStyle(nav).display==='none',picture:document.querySelector('.kid-picture img').naturalWidth}});console.log('READER',stats);if(stats.document>width||!stats.navHidden||stats.controls.some(x=>!x.visible)||!stats.picture)throw Error('READER_LAYOUT_FAIL')}
await p.setViewportSize({width:390,height:844});
for(let i=0;i<5;i++){await p.getByRole('button',{name:'下一张 ›'}).click();}
await p.getByText(/第 6 \/ 6 张/).waitFor();await p.screenshot({path:'../../last-390.png'});
if(await p.getByRole('heading',{name:'阅读完成'}).count())throw Error('PREMATURE_FINISH');
const rect=await p.locator('.kid-picture').boundingBox();await p.mouse.move(rect.x+rect.width*.8,rect.y+rect.height*.5);await p.mouse.down();await p.mouse.move(rect.x+rect.width*.2,rect.y+rect.height*.5,{steps:8});await p.mouse.up();
await p.getByRole('heading',{name:'阅读完成'}).waitFor();await p.screenshot({path:'../../finish-390.png'});
await p.getByRole('button',{name:'结束本轮'}).click();await p.getByRole('heading',{name:'准备今天的阅读'}).waitFor();
const resume=await p.evaluate(()=>JSON.parse(localStorage.getItem('lifesay-kid-reading-v1')));
console.log('SAVED',resume);if(resume.frame!==5)throw Error('POSITION_NOT_PRESERVED');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})


