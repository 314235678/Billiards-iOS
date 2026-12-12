/* 竖屏（iPhone 尺寸）界面 & 交互流程截图：点球瞄准 / 拖动不击球 / 拉杆出杆 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'http://127.0.0.1:8792/index.html';
const OUT = path.join(__dirname, '..', 'shots6');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(URL, { waitUntil: 'load' });
  await sleep(1200);
  await page.screenshot({ path: path.join(OUT, '1-start.png') });

  await page.evaluate(() => document.getElementById('btnMatch').click());
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, '2-game.png') });

  // 点一颗目标球（用游戏内坐标反投影，保证点到球）
  const pt = await page.evaluate(() => {
    const v = BL.view, r = document.getElementById('cv').getBoundingClientRect();
    // 找一颗在台面上的球，投影到屏幕
    const b = BL.game.balls.find(b => b.number === 1 && b.active) || BL.game.balls[5];
    const THREE = window.THREE;
    const p = new THREE.Vector3(b.x, 0.0286, b.z).project(v.camera);
    return { n: b.number, x: (p.x * 0.5 + 0.5) * r.width, y: (-p.y * 0.5 + 0.5) * r.height };
  });
  console.log('点球坐标', pt);
  await page.touchscreen.tap(pt.x, pt.y);
  await sleep(1200);
  const afterTap = await page.evaluate(() => ({
    target: BL.app.target ? BL.app.target.number : null,
    angle: +BL.game.aimAngle.toFixed(3),
    shots: BL.game.stats.shots, phase: BL.game.phase, camMode: BL.view.cam.mode
  }));
  console.log('点球后：', JSON.stringify(afterTap));
  await page.screenshot({ path: path.join(OUT, '3-tap-target.png') });

  // 左右拖动：只改角度，不能击球
  const before = await page.evaluate(() => ({ a: BL.game.aimAngle, s: BL.game.stats.shots }));
  await page.touchscreen.touchStart(200, 500);
  for (let i = 1; i <= 12; i++) await page.touchscreen.touchMove(200 + i * 8, 500);
  await page.touchscreen.touchEnd();
  await sleep(600);
  const afterDrag = await page.evaluate(() => ({ a: BL.game.aimAngle, s: BL.game.stats.shots }));
  console.log('拖动前后：', JSON.stringify({ before, afterDrag }), '角度变了=', Math.abs(afterDrag.a - before.a) > 0.01, '杆数没变=', afterDrag.s === before.s);
  await page.screenshot({ path: path.join(OUT, '4-drag-aim.png') });

  // 拉杆蓄力（从力度条往下拉）再看一眼
  const box = await page.evaluate(() => {
    const r = document.getElementById('powerTrack').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + 20, h: r.height };
  });
  await page.touchscreen.touchStart(box.x, box.y);
  for (let i = 1; i <= 10; i++) await page.touchscreen.touchMove(box.x, box.y + i * (box.h * 0.55 / 10));
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, '5-charge.png') });
  const p = await page.evaluate(() => ({ power: BL.UI.power }));
  console.log('蓄力：', JSON.stringify(p));
  await page.touchscreen.touchEnd();
  await sleep(3000);
  const afterShot = await page.evaluate(() => ({ shots: BL.game.stats.shots, phase: BL.game.phase }));
  console.log('出杆后：', JSON.stringify(afterShot));
  await page.screenshot({ path: path.join(OUT, '6-after-shot.png') });

  console.log('错误:', errs.length ? errs : '无');
  await browser.close();
})();
