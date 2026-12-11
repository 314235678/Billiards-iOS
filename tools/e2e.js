/* 端到端测试：真实 Chrome + 真实指针事件 + 状态读取（node tools/e2e.js） */
const puppeteer = require('puppeteer-core');
const path = require('path');

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'http://127.0.0.1:8791/index.html';
const OUT = path.join(__dirname, '..', 'shots');

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const fs = require('fs');
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 }
  });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() === 'error') errs.push('console: ' + m.text());
  });

  await page.goto(URL, { waitUntil: 'load' });
  await sleep(1200);
  await page.screenshot({ path: path.join(OUT, '01-start.png') });

  // 进入 8 球对打
  await page.click('#btnMatch');
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, '02-aim.png') });

  const st = () => page.evaluate(() => {
    const g = BL.game;
    let mv = 0;
    g.balls.forEach(b => { if (b.active) mv = Math.max(mv, Math.hypot(b.vx, b.vz)); });
    return {
      phase: g.phase, turn: g.turn, over: g.over, winner: g.winner,
      shots: g.stats.shots, assist: g.assist, ai: g.aiLevel,
      angle: +g.aimAngle.toFixed(3), mv: +mv.toFixed(3), t: +g.world.time.toFixed(2),
      alive: g.balls.filter(b => b.active).length,
      result: g.lastResult ? { foul: g.lastResult.foul, reason: g.lastResult.reason, potted: g.lastResult.potted } : null,
      cam: BL.game && window.BL ? document.getElementById('btnView').textContent : ''
    };
  });

  console.log('初始:', JSON.stringify(await st()));

  /* ---- 瞄准：横向拖动 ---- */
  await page.mouse.move(660, 400);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(660 - i * 10, 400);
  console.log('拖动瞄准后:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '03-aimed.png') });

  /* ---- 蓄力 + 击球 ---- */
  for (let i = 1; i <= 8; i++) await page.mouse.move(580, 400 + i * 16);
  await sleep(200);
  await page.screenshot({ path: path.join(OUT, '04-power.png') });
  await page.mouse.up();
  await sleep(300);
  console.log('出杆后:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '05-break.png') });

  /* ---- 等开球结束 ---- */
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    const s = await st();
    if (s.phase !== 'rolling') { console.log('开球结束于', ((i + 1) * 0.5).toFixed(1) + 's:', JSON.stringify(s)); break; }
    if (i === 29) console.log('开球仍未停:', JSON.stringify(s));
  }
  await page.screenshot({ path: path.join(OUT, '06-after-break.png') });

  /* ---- 观察 AI 回合 ---- */
  await sleep(2500);
  console.log('AI 回合:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '07-ai.png') });

  await sleep(6000);
  console.log('AI 出杆后:', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, '08-after-ai.png') });

  /* ---- 交互细节测试：两根手指转视角 / 捏合 ---- */
  await page.evaluate(() => { BL.app.cycleView(); });
  await sleep(800);
  await page.screenshot({ path: path.join(OUT, '09-view2.png') });
  await page.evaluate(() => { BL.app.cycleView(); });
  await sleep(800);
  await page.screenshot({ path: path.join(OUT, '10-view3.png') });

  /* ---- 打开菜单 ---- */
  await page.click('#btnMenu');
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, '11-menu.png') });

  console.log('\n错误汇总:', errs.length ? errs : '无');
  await browser.close();
})();
