// node zrzut.js <rzecz> <litera> <plik.html>  → ../img/<rzecz>-<litera>.png (1280 px + 360 px obok siebie) + -m.png (sam telefon)
// Wypisuje poziomy przepełnienie i liczbę słów.
const path = require('path'); const { chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright')); // globalny: wersja z repo nie ma tu przeglądarki
(async () => {
  const [rzecz, lit, plik] = process.argv.slice(2); const img = path.join(__dirname, '..', 'img'); const url = 'file://' + path.resolve(plik);
  const b = await chromium.launch(); const shots = [];
  for (const [w, h] of [[1280, 800], [360, 740]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); await p.goto(url); await p.evaluate(() => document.fonts.ready);
    const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, slowa: ((document.querySelector('main') || document.body).innerText.match(/\S+/g) || []).length }));
    console.log(w + 'px', JSON.stringify(m), m.sw > w ? 'BŁĄD: poziomy scroll' : 'ok');
    await p.setViewportSize({ width: w, height: Math.max(h, m.h) }); shots.push({ w, h: Math.max(h, m.h), d: (await p.screenshot()).toString('base64') }); await p.close();
  }
  const H = Math.max(...shots.map(s => s.h)); const p = await b.newPage({ viewport: { width: 1280 + 360 + 72, height: H + 88 }, deviceScaleFactor: 1.5 });
  await p.setContent(`<body style="margin:0;background:#1d1a2b;padding:0 24px 24px"><div style="height:64px;display:flex;align-items:center;font:700 26px sans-serif;color:#C6FF3D">${lit.toUpperCase()}</div><div style="display:flex;gap:24px;align-items:flex-start">${shots.map(s => `<img style="width:${s.w}px;border-radius:10px" src="data:image/png;base64,${s.d}">`).join('')}</div></body>`);
  await p.waitForTimeout(300); await p.screenshot({ path: path.join(img, `${rzecz}-${lit}.png`) }); await b.close();
})();
