// node shot.js "<label>" <in.html | url-screens:desk.png,phone.png> <out.png>
// One picture per variant: 1280x900 desktop + 360x900 phone side by side, with a label. Also prints words visible on top and overflow.
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const [,, label, src, out] = process.argv;
(async () => { const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' }); let shots = [];
if (src.startsWith('png:')) shots = src.slice(4).split(',').map(f => fs.readFileSync(f).toString('base64'));
else for (const w of [1280, 360]) { const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1.5 }); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('requestfailed',r=>errs.push(r.url()));
  await p.goto('file://' + path.resolve(src)); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
  console.log(w, JSON.stringify(await p.evaluate(() => { const m = document.querySelector('#main') || document.body; return { slowa: m.innerText.split(/\s+/).filter(Boolean).length, ekrany: +(document.documentElement.scrollHeight/innerHeight).toFixed(2), scrollW: document.documentElement.scrollWidth }; })), errs);
  shots.push((await p.screenshot({ fullPage: false })).toString('base64')); await p.close(); }
const p = await b.newPage({ viewport: { width: 1720, height: 984 }, deviceScaleFactor: 1.25 });
await p.setContent(`<body style="margin:0;background:#050409;color:#F3F0FF;font:600 22px sans-serif"><div style="padding:14px 24px 14px;height:52px;box-sizing:border-box">${label}</div><div style="display:flex;gap:32px;padding:0 24px"><div style="width:1280px;height:900px;overflow:hidden;outline:1px solid #3a3352"><img style="width:1280px;display:block" src="data:image/png;base64,${shots[0]}"></div><div style="width:360px;height:900px;overflow:hidden;outline:1px solid #3a3352"><img style="width:360px;display:block" src="data:image/png;base64,${shots[1]}"></div></div></body>`);
await p.waitForTimeout(300); await p.screenshot({ path: out }); await b.close(); })();
