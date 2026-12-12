/* 全流程交互验证：点球瞄准 / 拖动不击球 / 拉杆出杆 / 悔球 / 球型练习 / 移球 / AI */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'http://127.0.0.1:8792/index.html';
const OUT = path.join(__dirname, '..', 'shots6');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => console.log((c ? '  ✅ ' : '  ❌ ') + m);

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
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(URL, { waitUntil: 'load' });
  await sleep(1100);

  const st = () => page.evaluate(() => ({
    phase: BL.game.phase, shots: BL.game.stats.shots, turn: BL.game.turn,
    angle: +BL.game.aimAngle.toFixed(4), mode: BL.game.mode,
    cam: BL.view.cam.mode, target: BL.app.target ? BL.app.target.number : null,
    power: +BL.UI.power.toFixed(2), drill: BL.game.drill,
    cue: [BL.game.cue.x.toFixed(3), BL.game.cue.z.toFixed(3)],
    hud: document.body.classList.contains('hud-off')
  }));

  console.log('—— 开始 8 球对打 ——');
  await page.evaluate(() => document.getElementById('btnMatch').click());
  await sleep(1400);
  let s = await st();
  ok(s.mode === 'match' && s.cam === 'aim', '开局进入对打 + 3D 击球视角');

  // 用世界坐标->屏幕坐标，点一颗不是正前方的球
  const tap = await page.evaluate(() => {
    const v = BL.view, r = document.getElementById('cv').getBoundingClientRect();
    const cands = BL.game.balls.filter(b => b.active && b.number !== 0);
    // 挑一颗偏离瞄准方向的
    let best = cands[0], bestd = 0;
    for (const b of cands) {
      const a = Math.atan2(b.z - BL.game.cue.z, b.x - BL.game.cue.x);
      const d = Math.abs(Math.atan2(Math.sin(a - BL.game.aimAngle), Math.cos(a - BL.game.aimAngle)));
      if (d > bestd) { bestd = d; best = b; }
    }
    const q = new THREE.Vector3(best.x, 0.0286, best.z).project(v.camera);
    return { n: best.number, x: (q.x * 0.5 + 0.5) * r.width, y: (-q.y * 0.5 + 0.5) * r.height,
             want: Math.atan2(best.z - BL.game.cue.z, best.x - BL.game.cue.x) };
  });
  await page.touchscreen.tap(tap.x, tap.y);
  await sleep(900);
  s = await st();
  const dAng = Math.abs(Math.atan2(Math.sin(s.angle - tap.want), Math.cos(s.angle - tap.want)));
  ok(s.target === tap.n, '点 ' + tap.n + ' 号球后目标锁定 = ' + s.target);
  ok(dAng < 0.03, '瞄准角度自动对准该球（误差 ' + dAng.toFixed(4) + ' rad）');
  ok(s.shots === 0, '点球不会出杆（杆数 ' + s.shots + '）');
  await page.screenshot({ path: path.join(OUT, 'v1-tap.png') });

  console.log('—— 拖动只改角度 ——');
  const before = await st();
  await page.touchscreen.touchStart(150, 520);
  for (let i = 1; i <= 14; i++) await page.touchscreen.touchMove(150 + i * 9, 520);
  await page.touchscreen.touchEnd();
  await sleep(500);
  s = await st();
  ok(Math.abs(s.angle - before.angle) > 0.02, '左右拖动改变了瞄准角度');
  ok(s.shots === before.shots, '松手没有出杆（杆数没变）');
  ok(s.target === null, '拖动后解除球锁定');

  console.log('—— 拉杆蓄力出杆 ——');
  const box = await page.evaluate(() => {
    const r = document.getElementById('powerTrack').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + 24, h: r.height };
  });
  await page.touchscreen.touchStart(box.x, box.y);
  for (let i = 1; i <= 8; i++) { await page.touchscreen.touchMove(box.x, box.y + i * 14); await sleep(25); }
  s = await st();
  ok(s.power > 0.1, '下拉蓄力到 ' + s.power);
  await page.screenshot({ path: path.join(OUT, 'v2-charge.png') });
  await page.touchscreen.touchEnd();
  await sleep(300);
  s = await st();
  ok(s.shots === before.shots + 1 && s.power === 0, '松手出杆（杆数 ' + s.shots + '，力度归零）');

  console.log('—— 等球停 ——');
  for (let i = 0; i < 90; i++) { await sleep(400); s = await st(); if (s.phase !== "rolling") break; }
  console.log('  停稳后状态:', JSON.stringify({ phase: s.phase, turn: s.turn, shots: s.shots }));
  await page.screenshot({ path: path.join(OUT, 'v3-after-shot.png') });

  console.log('—— 球型练习 ——');
  await page.evaluate(() => document.getElementById('btnDrill').click());
  await sleep(1300);
  s = await st();
  ok(s.mode === 'practice' && s.drill === 0, '切到球型练习 #' + s.drill);
  await page.screenshot({ path: path.join(OUT, 'v4-drill.png') });
  await page.evaluate(() => document.getElementById('btnDrill').click());
  await sleep(1300);
  s = await st();
  ok(s.drill === 1, '再点一次切到下一个球型 #' + s.drill);
  await page.screenshot({ path: path.join(OUT, 'v5-drill2.png') });

  console.log('—— 练习模式：出杆 → 悔球 ——');
  const b4 = await st();
  const box2 = await page.evaluate(() => {
    const r = document.getElementById('powerTrack').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + 24 };
  });
  await page.touchscreen.touchStart(box2.x, box2.y);
  for (let i = 1; i <= 8; i++) { await page.touchscreen.touchMove(box2.x, box2.y + i * 14); await sleep(25); }
  await page.touchscreen.touchEnd();
  for (let i = 0; i < 90; i++) { await sleep(400); s = await st(); if (s.phase !== "rolling") break; }
  const afterShot = await st();
  ok(afterShot.shots === b4.shots + 1 && afterShot.phase === 'aim', '练习模式出杆并停稳（杆数 ' + afterShot.shots + '）');
  await page.evaluate(() => document.getElementById('cardUndo').click());
  await sleep(700);
  s = await st();
  ok(s.shots === afterShot.shots - 1, '悔球把杆数退回（' + afterShot.shots + ' → ' + s.shots + '）');
  ok(s.phase === 'aim', '悔球后回到可瞄准状态：' + s.phase);

  console.log('—— AI 会自己出杆 ——');
  await page.evaluate(() => document.getElementById('btnMatch').click());
  await sleep(1600);
  // 直接把回合交给电脑，验证它会自己瞄准、自己出杆
  await page.evaluate(() => { BL.game.turn = 1; BL.game.phase = 'aim'; BL.game.onEvent({ type: 'state' }); });
  let aiShots = 0;
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    s = await st();
    if (s.shots > 0) { aiShots = s.shots; break; }
  }
  ok(aiShots > 0, 'AI 自动出杆了（杆数 ' + aiShots + '）');

  console.log('—— 移球模式 ——');
  // 先回到练习模式的 aim 阶段（自由球阶段点台面是「摆白球」，不是移球）；
  // 用两颗球的球型，台面空旷才拖得开
  await page.evaluate(() => document.getElementById('btnDrill').click());
  await sleep(900);
  await page.evaluate(() => document.getElementById('btnDrill').click());
  await sleep(1200);
  await page.evaluate(() => document.getElementById('btnMove').click());
  await sleep(500);
  const ballXY = await page.evaluate(() => {
    const v = BL.view, r = document.getElementById('cv').getBoundingClientRect();
    const b = BL.game.balls.find(b => b.active && b.number !== 0);
    const q = new THREE.Vector3(b.x, 0.0286, b.z).project(v.camera);
    return { n: b.number, x: (q.x * 0.5 + 0.5) * r.width, y: (-q.y * 0.5 + 0.5) * r.height, x0: b.x, z0: b.z };
  });
  await page.touchscreen.touchStart(ballXY.x, ballXY.y);
  for (let i = 1; i <= 10; i++) await page.touchscreen.touchMove(ballXY.x - i * 6, ballXY.y + i * 4);
  await page.touchscreen.touchEnd();
  await sleep(500);
  const moved = await page.evaluate(n => {
    const b = BL.game.balls.find(b => b.number === n);
    return [+b.x.toFixed(3), +b.z.toFixed(3)];
  }, ballXY.n);
  ok(Math.abs(moved[0] - ballXY.x0) > 0.01 || Math.abs(moved[1] - ballXY.z0) > 0.01,
    '移球模式拖动了 ' + ballXY.n + ' 号球 ' + JSON.stringify([ballXY.x0, ballXY.z0]) + ' → ' + JSON.stringify(moved));

  console.log('—— 显隐 / 3D 切换 ——');
  await page.evaluate(() => document.getElementById('cardHide').click());
  await sleep(400);
  ok((await st()).hud, '显隐：HUD 隐藏生效');
  await page.evaluate(() => document.getElementById('cardHide').click());
  await page.evaluate(() => document.getElementById('btnCam').click());
  await sleep(1200);
  ok((await st()).cam === 'top', '3D 按钮切到俯视');
  await page.screenshot({ path: path.join(OUT, 'v6-top.png') });
  await page.evaluate(() => document.getElementById('btnCam').click());
  await sleep(800);

  console.log('—— 横屏检查 ——');
  await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(1200);
  await page.screenshot({ path: path.join(OUT, 'v7-landscape.png') });
  ok(true, '横屏截图已生成');

  console.log('\n错误:', errs.length ? errs : '无');
  await browser.close();
})();
