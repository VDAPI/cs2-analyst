/* eslint-disable @typescript-eslint/no-require-imports */
// node panele.cjs : html/*.html -> ../img/*.png (800 px × 1,6 = 1280 px)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
(async () => { const b = await chromium.launch({ executablePath: process.env.CHROMIUM || "/opt/pw-browsers/chromium" }), p = await b.newPage({ viewport: { width: 800, height: 400 }, deviceScaleFactor: 1.6 });
  for (const f of fs.readdirSync(path.join(__dirname, "html"))) { await p.goto("file://" + path.join(__dirname, "html", f)); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(__dirname, "../img", f.replace(".html", ".jpg")), type: "jpeg", quality: 88, fullPage: true }); }
  await b.close(); })();
