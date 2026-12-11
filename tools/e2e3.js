/* 针对 AI 回合 / 自由球 / 结束面板 的定向测试 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'http://127.0.0.1:8791/index.html?lowfx=1';
const OUT = path.join(__dirname, '..', 'shots3');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const fs = require('fs');
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 }
  });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(URL, { waitUntil: 'load' });
  await sleep(900);

  const st = () => page.evaluate(() => {
    const g = BL.game;
    return { phase: g.phase, turn: g.turn, shots: g.stats.shots, t: +g.world.time.toFixed(2),
      angle: +g.aimAngle.toFixed(2), hand: g.ballInHand,
      groups: g.players.map(p => p.group),
      result: g.lastResult ? { foul: g.lastResult.foul, r: g.lastResult.reason, p: g.lastResult.potted } : null };
  });
  const waitIdle = async (n) => { for (let i = 0; i < n; i++) { const s = await st(); if (s.phase !== 'rolling') return s; await sleep(500); } return st(); };

  await page.click('#btnMatch');
  await sleep(600);
  // 开球
  await page.mouse.move(640, 330); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(640, 330 + i * 19);
  await page.mouse.up();
  await sleep(300);
  let s = await waitIdle(140);
  console.log('开球结束:', JSON.stringify(s));

  /* 强制轮到 AI，观察它自己出杆 */
  await page.evaluate(() => { const g = BL.game; g.turn = 1; g.phase = 'aim'; g.onEvent({ type: 'state' }); });
  await sleep(3000);
  console.log('AI 计划后:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '01-ai-aim.png') });

  for (let i = 0; i < 80; i++) { const x = await st(); if (x.shots >= 2) break; await sleep(500); }
  console.log('AI 出杆:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '02-ai-break.png') });
  s = await waitIdle(140);
  console.log('AI 杆结束:', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, '03-ai-done.png') });

  /* 人类自由球：造一个碰不到球的位置让对方犯规，直接构造 placing 状态 */
  await page.evaluate(() => {
    const g = BL.game;
    g.turn = 0; g.ballInHand = true; g.phase = 'placing';
    g.respotCue(true);
    g.onEvent({ type: 'state' });
  });
  await sleep(800);
  await page.screenshot({ path: path.join(OUT, '04-placing.png') });
  await page.mouse.move(700, 400);
  await page.mouse.move(720, 420);
  await page.mouse.click(720, 420);
  await sleep(800);
  console.log('人类摆球后:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '05-placed.png') });

  /* 结束面板 */
  await page.evaluate(() => BL.debug.showOver(true));
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, '06-over.png') });
  await page.evaluate(() => BL.debug.hideOver());

  /* 菜单 */
  await page.click('#btnMenu'); await sleep(500);
  await page.screenshot({ path: path.join(OUT, '07-menu.png') });
  console.log('错误:', errs.length ? errs : '无');
  await browser.close();
})();
