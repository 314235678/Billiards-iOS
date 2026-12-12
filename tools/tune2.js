const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const OUT = path.join(__dirname, '..', 'shots7');
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto('http://127.0.0.1:8792/index.html', { waitUntil: 'load' });
  await sleep(1000);
  await p.evaluate(() => document.getElementById('btnMatch').click());
  await sleep(1500);
  for (const z of [1.0, 1.06, 1.12]) {
    await p.evaluate(z => { BL.view.cam.zoomMul = z; }, z);
    await sleep(900);
    await p.screenshot({ path: path.join(OUT, 'z' + z + '.png') });
    console.log('z', z);
  }
  await b.close();
})();
