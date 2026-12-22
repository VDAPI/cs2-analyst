// node R01/makiety/kit/shot.cjs plik.html [out-prefix]  → <prefix>-1280.png i <prefix>-360.png (scale 2), wypisuje poziomy scroll
const { chromium } = require('playwright'); const path=require('path');
(async()=>{const f=path.resolve(process.argv[2]),o=process.argv[3]||f.replace(/\.html$/,'');const b=await chromium.launch();
for(const w of [1280,360]){const p=await b.newPage({viewport:{width:w,height:w===360?760:800},deviceScaleFactor:2});p.on('pageerror',e=>console.log('JS ERROR',e.message));p.on('requestfailed',r=>console.log('FAILED',r.url()));await p.goto('file://'+f);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(250);
const H=await p.evaluate(()=>document.documentElement.scrollHeight);await p.setViewportSize({width:w,height:Math.max(H,w===360?760:800)});await p.waitForTimeout(120);
const m=await p.evaluate(()=>{const W=innerWidth;const bad=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>W+1&&!e.closest('svg')&&!e.closest('.tabs')&&!e.closest('[data-scroll]')}).slice(0,4).map(e=>e.className||e.tagName);return{sw:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,bad}});
await p.screenshot({path:`${o}-${w}.png`,fullPage:true});console.log(w,'scrollWidth',m.sw,'height',m.h,m.bad.length?'WYSTAJE: '+m.bad.join(', '):'ok');await p.close();}
await b.close()})();
