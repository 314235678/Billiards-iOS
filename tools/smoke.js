/* 单文件成品冒烟测试：开局 → 拉杆 → 出杆 → 落定 */
const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'],
    defaultViewport: { width: 844, height: 390, deviceScaleFactor: 2 }
  });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  // 注意：这里用 file:// 打开，验证「不依赖服务器也能跑」
  await p.goto('file:///E:/workbuddy/2026-12-11-16-59-28/billiards/www/index.html', { waitUntil: 'load' });
  await sleep(1500);
  const ok = await p.evaluate(() => !!(window.BL && BL.game && BL.app));
  await p.click('#btnPractice');
  await sleep(900);
  await p.mouse.move(420, 200); await p.mouse.down();
  for (let i = 1; i <= 10; i++) { await p.mouse.move(420, 200 + i * 12); await sleep(20); }
  await p.mouse.up();
  await sleep(2500);
  const s = await p.evaluate(() => ({ phase: BL.game.phase, shots: BL.game.stats.shots, t: +BL.game.world.time.toFixed(2) }));
  console.log('file:// 加载 =', ok, '| 状态', JSON.stringify(s), '| 错误', errs.length ? errs : '无');
  await b.close();
})();
