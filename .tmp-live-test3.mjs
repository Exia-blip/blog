const base='http://127.0.0.1:9223';
const t=(await (await fetch(base+'/json/new?https://blog-err.pages.dev/p/url-to-pixel/',{method:'PUT'})).json());
const ws=new WebSocket(t.webSocketDebuggerUrl);
let id=0;const pend=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}};
await new Promise(r=>ws.onopen=r);
const send=(m,p={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method:m,params:p}));});
const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.result&&r.result.result?r.result.result.value:JSON.stringify(r);};
await new Promise(r=>setTimeout(r,5000));
await ev(`document.querySelector('a.image-link').click();'x'`);
await new Promise(r=>setTimeout(r,4000));
console.log(await ev(`(()=>{
  const p=document.querySelector('.pswp');
  if(!p) return 'no pswp';
  const imgs=[...p.querySelectorAll('img')].map(i=>({cls:i.className,src:i.src,w:i.naturalWidth}));
  return JSON.stringify({cls:p.className, items:p.querySelectorAll('.pswp__item').length, imgs, slides:p.querySelectorAll('.pswp__slide').length, html:p.querySelector('.pswp__container')?p.querySelector('.pswp__container').innerHTML.slice(0,300):null});
})()`));
await send('Page.close');ws.close();
