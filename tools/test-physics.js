/* 物理引擎自检（node test-physics.js） */
const fs = require('fs');
const path = require('path');
eval(fs.readFileSync(path.join(__dirname, '../src/physics.js'), 'utf8'));
const P = globalThis.BL.Physics;

function mk(balls) { return P.makeWorld(balls); }
function report(name, ok, extra) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!ok) process.exitCode = 1;
}

/* ---------- 1. 开球：全部静止、不重叠、不出界 ---------- */
{
  const balls = P.rackBalls();
  const cue = balls[0];
  P.strike(cue, 1, 0, 6.6, 0, 0.35);
  const ev = P.newEvents();
  const w = mk(balls);
  const t = P.settle(w, ev, 1 / 480, 20);

  let overlap = 0, outside = 0, moving = 0;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active) continue;
    if (Math.abs(b.x) > P.A + 0.001 || Math.abs(b.z) > P.B + 0.001) outside++;
    if (Math.hypot(b.vx, b.vz) > 1e-3) moving++;
    for (let j = i + 1; j < balls.length; j++) {
      const c = balls[j];
      if (!c.active) continue;
      const d = Math.hypot(b.x - c.x, b.z - c.z);
      if (d < 2 * P.R - 1e-3) overlap++;
    }
  }
  report('开球后全部静止', moving === 0, `t=${t.toFixed(2)}s 移动球=${moving}`);
  report('开球无穿模重叠', overlap === 0, `重叠对=${overlap}`);
  report('开球不出界', outside === 0, `出界=${outside}`);
  report('开球有球散开', ev.ballHits > 8, `碰撞次数=${ev.ballHits} 落袋=${ev.potted.length}`);
}

/* ---------- 2. 定杆 / 跟进 / 缩杆 ---------- */
function shotRoll(oy, speed, dist) {
  dist = dist == null ? 0.85 : dist;
  const balls = [P.makeBall(0, -0.5, 0, 100), P.makeBall(1, -0.5 + dist, 0, 1)];
  P.strike(balls[0], 1, 0, speed, 0, oy);
  const ev = P.newEvents();
  const w = mk(balls);
  // 推进到碰撞后 0.22s，看母球速度（碰撞瞬间母球几乎停住，杆法效果在之后才体现）
  let hit = false, cbvx = 0, wait = 0;
  for (let i = 0; i < 4000; i++) {
    P.step(w, 1 / 480, ev);
    if (!hit && ev.firstHit !== null) hit = true;
    if (hit) {
      wait += 1 / 480;
      if (wait > 0.22) { cbvx = balls[0].vx; break; }
    }
  }
  return { cbvx, balls, ev };
}
{
  const stun = shotRoll(0, 2.4, 0.12);
  const draw = shotRoll(-0.5, 2.4);
  const follow = shotRoll(0.55, 2.4);
  report('中杆定杆（母球停住）', Math.abs(stun.cbvx) < 0.35, `vx=${stun.cbvx.toFixed(3)}`);
  report('低杆回缩（母球向后）', draw.cbvx < -0.25, `vx=${draw.cbvx.toFixed(3)}`);
  report('高杆跟进（母球向前）', follow.cbvx > 0.5, `vx=${follow.cbvx.toFixed(3)}`);
}

/* ---------- 3. 加塞影响库边反弹角 ---------- */
{
  function bounce(ox) {
    const balls = [P.makeBall(0, -0.8, 0.3, 100)];
    // 朝右上 45° 打，碰到长边 z=+B 反弹
    P.strike(balls[0], Math.SQRT1_2, Math.SQRT1_2, 2.2, ox, 0);
    const ev = P.newEvents();
    const w = mk(balls);
    let hitRail = false, angle = 0;
    for (let i = 0; i < 4000; i++) {
      P.step(w, 1 / 480, ev);
      if (!hitRail && ev.cueRail) { hitRail = true; }
      if (hitRail && balls[0].vz < -0.05) {
        angle = Math.atan2(-balls[0].vz, balls[0].vx) * 180 / Math.PI;
        break;
      }
    }
    return angle;
  }
  const a0 = bounce(0), aL = bounce(-0.45), aR = bounce(0.45);
  report('无塞 45° 反弹接近 45°', Math.abs(a0 - 45) < 12, `角=${a0.toFixed(1)}°`);
  report('左右塞改变反弹角', Math.abs(aL - aR) > 6, `左塞=${aL.toFixed(1)}° 右塞=${aR.toFixed(1)}°`);
}

/* ---------- 4. 直球进角袋 ---------- */
{
  const balls = [];
  const cue = P.makeBall(0, -0.4, -0.2, 100);
  const obj = P.makeBall(1, 0.6, 0.05, 1);
  balls.push(cue, obj);
  // 目标球指向角袋 (A,B)
  const pk = { x: P.A, z: P.B };
  const dx = pk.x - obj.x, dz = pk.z - obj.z;
  const dl = Math.hypot(dx, dz);
  const ghostX = obj.x - dx / dl * 2 * P.R, ghostZ = obj.z - dz / dl * 2 * P.R;
  const ax = ghostX - cue.x, az = ghostZ - cue.z, al = Math.hypot(ax, az);
  P.strike(cue, ax / al, az / al, 2.1, 0, 0.3);
  const ev = P.newEvents();
  const w = mk(balls);
  P.settle(w, ev, 1 / 480, 20);
  report('直角袋进球', ev.potted.indexOf(1) >= 0, `落袋=[${ev.potted}]`);
}

/* ---------- 5. 长台带塞走位不失控 ---------- */
{
  const balls = P.rackBalls();
  const cue = balls[0];
  P.strike(cue, 0.8, 0.6, 3.2, 0.5, -0.4);
  const ev = P.newEvents();
  const w = mk(balls);
  const t = P.settle(w, ev, 1 / 480, 20);
  let nan = false;
  balls.forEach(b => { if (!isFinite(b.x) || !isFinite(b.z)) nan = true; });
  report('极端加塞参数不产生 NaN', !nan, `t=${t.toFixed(2)}s`);
}

console.log('\n--- 单次开球推演耗时 ---');
{
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) {
    const balls = P.rackBalls();
    P.strike(balls[0], 1, 0, 6.4, 0, 0.3);
    P.settle(P.makeWorld(balls), P.newEvents(), 1 / 200, 12);
  }
  console.log(`20 次完整开球推演：${Date.now() - t0} ms （${((Date.now() - t0) / 20).toFixed(1)} ms/次）`);
}
