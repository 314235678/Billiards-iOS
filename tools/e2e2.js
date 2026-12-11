/* 完整流程测试：开球 → AI 回合 → 自由球摆球 → 结束面板 → 练习模式 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'http://127.0.0.1:8791/index.html?lowfx=1';
const OUT = path.join(__dirname, '..', 'shots2');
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
  await sleep(1000);

  const st = () => page.evaluate(() => {
    const g = BL.game;
    return {
      phase: g.phase, turn: g.turn, over: g.over, winner: g.winner, shots: g.stats.shots,
      angle: +g.aimAngle.toFixed(3), t: +g.world.time.toFixed(2),
      alive: g.balls.filter(b => b.active).length,
      groups: g.players.map(p => p.group),
      result: g.lastResult ? { foul: g.lastResult.foul, reason: g.lastResult.reason, potted: g.lastResult.potted } : null,
      hand: g.ballInHand
    };
  });

  async function waitIdle(max) {
    for (let i = 0; i < max; i++) {
      const s = await st();
      if (s.phase !== 'rolling') return s;
      await sleep(500);
    }
    return await st();
  }

  await page.click('#btnMatch');
  await sleep(700);

  /* 开球：直接向下拉（不横向拖，瞄准线保持朝向球堆） */
  await page.mouse.move(640, 330);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(640, 330 + i * 19);
  await sleep(150);
  await page.screenshot({ path: path.join(OUT, '01-power.png') });
  await page.mouse.up();
  await sleep(400);
  console.log('出杆:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '02-break.png') });

  let s = await waitIdle(120);
  console.log('开球结束:', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, '03-after-break.png') });

  /* AI 回合 */
  for (let i = 0; i < 40; i++) {
    const x = await st();
    if (x.turn === 1 && x.phase === 'aim') break;
    await sleep(500);
  }
  await sleep(2500);
  console.log('AI 瞄准:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '04-ai-aim.png') });

  for (let i = 0; i < 60; i++) {
    const x = await st();
    if (x.shots >= 2) break;
    await sleep(500);
  }
  console.log('AI 出杆:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '05-ai-shot.png') });
  s = await waitIdle(120);
  console.log('AI 杆结束:', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, '06-ai-done.png') });

  /* 自由球：如果轮到人类且有自由球，测试摆球 */
  if (s.phase === 'placing') {
    await page.screenshot({ path: path.join(OUT, '07-placing.png') });
    await page.mouse.click(500, 380);
    await sleep(600);
    console.log('摆球后:', JSON.stringify(await st()));
  }

  /* 结束面板 */
  await page.evaluate(() => BL.debug.showOver(true));
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, '08-win.png') });
  await page.evaluate(() => BL.debug.hideOver());

  /* 练习模式 */
  await page.evaluate(() => { document.getElementById('btnMenu').click(); });
  await sleep(400);
  await page.evaluate(() => { document.querySelector('#segMode button[data-v=practice]').click(); });
  await sleep(900);
  await page.evaluate(() => { BL.app.setPowerFromBar(0.6); BL.app.commitBarShot(); });
  await sleep(500);
  console.log('练习模式:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '09-practice.png') });

  console.log('错误:', errs.length ? errs : '无');
  await browser.close();
})();
