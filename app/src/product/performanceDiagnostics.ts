// Diagnostic timings contain no scene IDs, text, asset paths or license data.
type Session={id:string;start:number;counts:Record<string,number>;ready:boolean};
let current:Session|undefined;
export function diagnosticStart(){
 try {const id=Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>x.toString(16).padStart(2,'0')).join('');current={id,start:performance.now(),counts:{},ready:false};diagnosticMark('click');} catch {current=undefined;}
}
export function diagnosticEnsure(){if(!current)diagnosticStart();}
export function diagnosticCount(name:string){try{if(current&&!current.ready)current.counts[name]=(current.counts[name]??0)+1;}catch{}}
export function diagnosticSpan(name:string){const session=current,t=performance.now();return (ok=true)=>{try{if(session&&session===current&&!session.ready)console.info('LifeSayPerf',JSON.stringify({session:session.id,stage:name,ms:+(performance.now()-session.start).toFixed(2),duration:+(performance.now()-t).toFixed(2),ok}));}catch{}};}
export function diagnosticMark(stage:string){try{if(current&&!current.ready)console.info('LifeSayPerf',JSON.stringify({session:current.id,stage,ms:+(performance.now()-current.start).toFixed(2),counts:current.counts}));}catch{}}
export function diagnosticImageReady(img:HTMLImageElement){try{const session=current;if(!session||session.ready)return;const start=performance.now();void (typeof img.decode==='function'?img.decode():Promise.resolve()).then(()=>{if(session!==current||!img.isConnected)return;diagnosticMark('image_decoded');requestAnimationFrame(()=>{const section=img.closest('.formal-scene');const image=img.naturalWidth>0;const title=!!section?.querySelector('h1');const text=!!section?.querySelector('.formal-dialogue button');const control=!!section?.querySelector('[aria-label="翻页与播放"] button:not(:disabled)');if(image&&title&&text&&control){diagnosticMark('content_ready');session.ready=true;}});},()=>{diagnosticMark('decode_failed')});}catch{}}
