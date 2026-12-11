const puppeteer = require('puppeteer-core');
const path = require('path');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = path.join(__dirname, '..', 'shots5');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const fs = require('fs');
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    defaultViewport: { width: 844, height: 390, deviceScaleFactor: 2 }
  });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://127.0.0.1:8791/index.html', { waitUntil: 'load' });
  await sleep(1400);
  await page.screenshot({ path: path.join(OUT, 'a-start.png') });
  await page.click('#btnMatch');
  await sleep(900);

  // 开球
  await page.mouse.move(420, 200); await page.mouse.down();
  for (let i = 1; i <= 9; i++) { await page.mouse.move(420, 200 + i * 10); await sleep(16); }
  await page.mouse.up();
  for (let i = 0; i < 60; i++) { const p = await page.evaluate(() => BL.game.phase); if (p !== 'rolling') break; await sleep(400); }
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, 'b-after-break.png') });

  // 摆一个能看清辅助线的瞄准：对准最近的球
  await page.evaluate(() => {
    const g = BL.game;
    const tgt = g.balls.filter(b => b.active && b.number !== 0)[0];
    g.aimAt(tgt.x, tgt.z);
  });
  await sleep(700);
  await page.screenshot({ path: path.join(OUT, 'c-aim-assist.png') });

  // 力度条 60%
  await page.evaluate(() => BL.app.setPowerFromBar(0.6));
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, 'd-power.png') });

  // 击球视角
  await page.evaluate(() => { BL.app.setPowerFromBar(0); BL.app.cycleView(); });
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'e-cueview.png') });

  // 菜单
  await page.evaluate(() => { document.getElementById('btnMenu').click(); });
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, 'f-menu.png') });

  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
})();
