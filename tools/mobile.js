/* 手机横屏尺寸下的布局检查 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = path.join(__dirname, '..', 'shots4');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const fs = require('fs');
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  for (const [name, w, h, scale] of [['iphone14-land', 844, 390, 2], ['iphoneSE-land', 667, 375, 2], ['ipad-land', 1024, 768, 1]]) {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: scale, isMobile: true, hasTouch: true });
    await page.goto('http://127.0.0.1:8791/index.html', { waitUntil: 'load' });
    await sleep(1500);
    await page.screenshot({ path: path.join(OUT, name + '-start.png') });
    await page.evaluate(() => { document.getElementById('btnMatch').click(); });
    await sleep(1600);
    await page.screenshot({ path: path.join(OUT, name + '-game.png') });
    console.log(name, 'errors:', errs.length ? errs : 'none');
    await page.close();
  }
  await browser.close();
})();
