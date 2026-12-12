const puppeteer = require('puppeteer-core');
const path = require('path'); const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const OUT = path.join(__dirname, '..', 'preview');
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto('http://127.0.0.1:8792/index.html', { waitUntil: 'load' });
  await sleep(1200);
  await p.screenshot({ path: path.join(OUT, 'f1-start.png') });
  await p.evaluate(() => document.getElementById('btnMatch').click());
  await sleep(1600);
  // 换成清台球型，球散开更好演示
  await p.evaluate(() => { BL.game.mode = 'practice'; BL.app.nextDrill(); });
  await sleep(600);
  await p.evaluate(() => { BL.app.nextDrill(); BL.app.nextDrill(); BL.app.nextDrill(); BL.app.nextDrill(); });
  await sleep(1600);
  await p.screenshot({ path: path.join(OUT, 'f2-drill.png') });
  const t = await p.evaluate(() => {
    const v = BL.view, r = document.getElementById('cv').getBoundingClientRect();
    const cands = BL.game.balls.filter(x => x.active && x.number !== 0);
    let best = cands[0], bd = -1;
    for (const x of cands) {
      const a = Math.atan2(x.z - BL.game.cue.z, x.x - BL.game.cue.x);
      const d = Math.abs(Math.atan2(Math.sin(a - BL.game.aimAngle), Math.cos(a - BL.game.aimAngle)));
      if (d > bd) { bd = d; best = x; }
    }
    const q = new THREE.Vector3(best.x, 0.0286, best.z).project(v.camera);
    return { n: best.number, x: (q.x * .5 + .5) * r.width, y: (-q.y * .5 + .5) * r.height };
  });
  await p.touchscreen.tap(t.x, t.y);
  await sleep(1400);
  await p.screenshot({ path: path.join(OUT, 'f3-tapped.png') });
  console.log('tapped', t.n);
  await b.close();
})();
