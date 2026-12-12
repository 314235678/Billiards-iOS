/* 相机参数网格试验：不同仰角 / 适配倍率 / FOV 下的竖屏构图 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'http://127.0.0.1:8792/index.html';
const OUT = path.join(__dirname, '..', 'shots7');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('ERR', e.message));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(URL, { waitUntil: 'load' });
  await sleep(900);
  await page.evaluate(() => document.getElementById('btnMatch').click());
  await sleep(1200);

  const combos = [
    [0.62, 0.94, 68], [0.75, 0.90, 64], [0.90, 0.86, 60],
    [1.05, 0.82, 56], [1.20, 0.80, 52], [0.90, 0.78, 60]
  ];
  for (const [elev, mul, fov] of combos) {
    await page.evaluate(([elev, mul, fov]) => {
      const v = BL.view;
      v.cam.elev = elev; v.cam.fov = fov;
      v.setMode('aim', BL.game.cue, Math.cos(BL.game.aimAngle), Math.sin(BL.game.aimAngle));
      v.cam.dist = v.cam.dist * mul;
    }, [elev, mul, fov]);
    await sleep(900);
    const name = `e${elev}-m${mul}-f${fov}.png`;
    await page.screenshot({ path: path.join(OUT, name) });
    console.log('done', name);
  }
  await browser.close();
})();
