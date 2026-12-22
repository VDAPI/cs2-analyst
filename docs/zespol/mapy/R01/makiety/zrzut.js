// node zrzut.js <plik.html> <nazwa-bez-rozszerzenia>  -> ../img/<nazwa>-1280.png i -360.png (makieta ustawia document.body.dataset.ready='1')
const { chromium } = require('playwright'); const path = require('path');
(async () => { const [f, n] = process.argv.slice(2); const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--allow-file-access-from-files'] });
  await Promise.all([[1280, 800], [360, 760]].map(async ([w, h]) => { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    p.on('pageerror', e => console.log(w, 'ERR', e.message)); p.on('requestfailed', r => console.log(w, 'FAIL', r.url()));
    await p.goto('file://' + path.resolve(f)); await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 15000 });
    const sw = await p.evaluate(() => document.documentElement.scrollWidth); if (sw > w) console.log('SCROLL X', w, sw);
    await p.screenshot({ path: path.join(__dirname, '../img', `${n}-${w}.png`) }); })); await b.close(); console.log('ok', n); })();
