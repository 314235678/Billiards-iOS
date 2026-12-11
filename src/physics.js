/* =========================================================================
 * 3D 台球 · 物理引擎（自研）
 * -------------------------------------------------------------------------
 * 参考的公开模型（思想来源，代码为本项目独立实现）：
 *   - Han (2005) 台球动力学 + Kiefl 修正：滑动/滚动摩擦、母球走位
 *   - Dr. Dave Alciatore：碰撞冲量、切球 throw、加塞传递
 *   - Mathavan (2010)：库边（cushion）相互作用
 * 参数为 9 尺台（2.54m x 1.27m），球径 57.15mm，球重 170g，与国际标准一致。
 * ========================================================================= */
(function (root) {
  'use strict';

  /* ---------------- 常量 ---------------- */
  var R = 0.028575;      // 球半径 m
  var MASS = 0.17;       // 球质量 kg
  var G = 9.81;

  // 7 尺吧台（bar table）台面 2.032m x 1.016m。选它是因为在手机屏幕上
  // 球看起来更大、更接近主流手机台球游戏的可视比例，同时仍是真实尺寸。
  var A = 1.016;         // 台面半长（x 方向）
  var B = 0.508;         // 台面半宽（z 方向）

  var MU_SLIDE = 0.2;    // 滑动摩擦系数
  var MU_ROLL = 0.0115;  // 滚动阻力系数
  var MU_SPIN = 1.0;     // 竖轴自转衰减（1/s，指数衰减）
  var E_BALL = 0.945;    // 球-球恢复系数
  var E_CUSH = 0.76;     // 球-库恢复系数
  var MU_CUSH = 0.19;    // 库边摩擦（决定加塞的反弹角变化）
  // 球-球摩擦（throw 效应）。真实球约为 0.05~0.08，但那样切球会出现 5~8° 的
  // 偏移，玩家会觉得「瞄准了却打不进」。这里取小值：保留一点点真实感，
  // 同时让几何预测线（辅助线）与实际球路一致。
  var MU_BALL = 0.018;
  var MAX_SPEED = 8.6;   // 速度上限 m/s

  var SIDE_GAP = 0.072;  // 中袋袋口半宽
  var CORNER_GAP = 0.080;// 角袋袋口内缩
  var POCKET_R_CORNER = 0.064;
  var POCKET_R_SIDE = 0.068;

  /* ---------------- 球台几何 ---------------- */
  // 库边用「线段 + 内向法线」表示；袋口处断开，球才能落袋。
  var CUSHIONS = [
    // 长边 z = +B
    { axis: 'z', side: 1, from: -A + CORNER_GAP, to: -SIDE_GAP, nx: 0, nz: -1, len: 'long' },
    { axis: 'z', side: 1, from: SIDE_GAP, to: A - CORNER_GAP, nx: 0, nz: -1, len: 'long' },
    // 长边 z = -B
    { axis: 'z', side: -1, from: -A + CORNER_GAP, to: -SIDE_GAP, nx: 0, nz: 1, len: 'long' },
    { axis: 'z', side: -1, from: SIDE_GAP, to: A - CORNER_GAP, nx: 0, nz: 1, len: 'long' },
    // 短边 x = -A
    { axis: 'x', side: -1, from: -B + CORNER_GAP, to: B - CORNER_GAP, nx: 1, nz: 0, len: 'short' },
    // 短边 x = +A
    { axis: 'x', side: 1, from: -B + CORNER_GAP, to: B - CORNER_GAP, nx: -1, nz: 0, len: 'short' }
  ];

  var POCKETS = [
    { x: A, z: B, r: POCKET_R_CORNER, kind: 'corner' },
    { x: A, z: -B, r: POCKET_R_CORNER, kind: 'corner' },
    { x: -A, z: B, r: POCKET_R_CORNER, kind: 'corner' },
    { x: -A, z: -B, r: POCKET_R_CORNER, kind: 'corner' },
    { x: 0, z: B, r: POCKET_R_SIDE, kind: 'side' },
    { x: 0, z: -B, r: POCKET_R_SIDE, kind: 'side' }
  ];

  /* ---------------- 球 ---------------- */
  var COLORS = {
    0: 0xf4f2e9,
    1: 0xf0c419, 2: 0x1b4f9c, 3: 0xc0392b, 4: 0x5b2c8d,
    5: 0xe07b1f, 6: 0x1d7a45, 7: 0x8b2b24, 8: 0x141414,
    9: 0xf0c419, 10: 0x1b4f9c, 11: 0xc0392b, 12: 0x5b2c8d,
    13: 0xe07b1f, 14: 0x1d7a45, 15: 0x8b2b24
  };

  function makeBall(number, x, z, id) {
    return {
      id: id == null ? number : id,
      number: number,
      x: x, z: z,
      vx: 0, vz: 0,
      wx: 0, wy: 0, wz: 0,
      active: true,
      pocketed: false,
      sink: 0,          // 落袋动画进度 0..1
      sinkPocket: null
    };
  }

  function resetKinematics(b) {
    b.vx = b.vz = 0;
    b.wx = b.wy = b.wz = 0;
  }

  /* ---------------- 标准开球摆球 ---------------- */
  // 8 球标准三角：顶点在脚点，8 号在第三排正中，两个底角一全色一花色。
  var RACK_ORDER = [
    1, 10,                       // 排 1、2
    5, 8, 14,                    // 排 3（8 在正中）
    2, 12, 4, 6,                 // 排 4
    7, 9, 3, 11, 15              // 排 5
  ];

  function rackBalls(opts) {
    opts = opts || {};
    var balls = [];
    var cueX = opts.cueX == null ? -A / 2 : opts.cueX;
    var cueZ = opts.cueZ == null ? 0 : opts.cueZ;
    balls.push(makeBall(0, cueX, cueZ, 100));

    var footX = A / 2 + 0.02;
    var gapRow = 2 * R + 0.0006;          // 排间距（含极小间隙）
    var rowDx = gapRow * Math.cos(Math.PI / 6);
    var idx = 0;
    for (var row = 0; row < 5; row++) {
      for (var k = 0; k <= row; k++) {
        var num = RACK_ORDER[idx++] || 8;
        var bx = footX + row * rowDx + (Math.random() - 0.5) * 0.0004;
        var bz = (k - row / 2) * gapRow;
        balls.push(makeBall(num, bx, bz));
      }
    }
    return balls;
  }

  /* ---------------- 击球 ---------------- */
  /**
   * @param cue   母球对象
   * @param dir   击球方向（单位向量，水平）
   * @param speed 初速度 m/s
   * @param ox    水平偏移（-1..1，正=右塞），按球半径归一
   * @param oy    垂直偏移（-1..1，正=高杆/跟进，0=中杆，负=低杆/缩杆）
   */
  function strike(cue, dirX, dirZ, speed, ox, oy) {
    var len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len; dirZ /= len;
    speed = Math.max(0, Math.min(MAX_SPEED, speed));
    ox = Math.max(-0.62, Math.min(0.62, ox || 0));
    oy = Math.max(-0.62, Math.min(0.62, oy || 0));

    cue.vx = dirX * speed;
    cue.vz = dirZ * speed;

    // 冲量偏心产生的角速度（等质量刚球推导，见 README 物理说明）
    //   ω_top = 2.5 * v * oy / R  (轴向 = (dz, 0, -dx))
    //   ω_y   = 2.5 * v * ox / R
    var k = 2.5 * speed / R;
    var wx = k * oy * dirZ;
    var wz = -k * oy * dirX;
    var wy = k * ox;
    // 真实球的可加上限（约 25 转/秒），避免「打了鸡血」的假旋转
    var WMAX = 165;
    var m = Math.max(Math.abs(wx), Math.abs(wy), Math.abs(wz));
    if (m > WMAX) { var s = WMAX / m; wx *= s; wy *= s; wz *= s; }
    cue.wx = wx; cue.wz = wz; cue.wy = wy;
  }

  /* ---------------- 单球积分 ---------------- */
  function setRolling(b) {
    var s = Math.hypot(b.vx, b.vz);
    if (s < 1e-6) { b.wx = 0; b.wz = 0; return; }
    b.wx = b.vz / R;
    b.wz = -b.vx / R;
  }

  function integrate(b, dt) {
    var vx = b.vx, vz = b.vz;
    // 接触点相对速度 u = v + ω × (-R ŷ)
    var ux = vx + R * b.wz;
    var uz = vz - R * b.wx;
    var us = Math.hypot(ux, uz);
    var vs = Math.hypot(vx, vz);

    if (us > 2e-4) {
      /* ---- 滑动阶段 ---- */
      var ix = -ux / us, iz = -uz / us;
      var acc = MU_SLIDE * G;
      b.vx += ix * acc * dt;
      b.vz += iz * acc * dt;
      b.wx += (-2.5 * acc * iz / R) * dt;
      b.wz += (2.5 * acc * ix / R) * dt;
      // 若滑动方向翻转则说明已进入纯滚动
      var nux = b.vx + R * b.wz, nuz = b.vz - R * b.wx;
      if (nux * ux + nuz * uz < 0) {
        setRolling(b);
        // 纯滚动后立刻按滚动阻力修正一次，避免速度回弹
        var s2 = Math.hypot(b.vx, b.vz);
        if (s2 > 1e-6) {
          var dv0 = Math.min(MU_ROLL * G * dt, s2);
          b.vx -= (b.vx / s2) * dv0;
          b.vz -= (b.vz / s2) * dv0;
          setRolling(b);
        }
      }
    } else if (vs > 1e-5) {
      /* ---- 纯滚动 ---- */
      var dv = MU_ROLL * G * dt;
      if (dv > vs) dv = vs;
      b.vx -= (vx / vs) * dv;
      b.vz -= (vz / vs) * dv;
      setRolling(b);
    } else {
      b.vx = 0; b.vz = 0;
      b.wx = 0; b.wz = 0;
    }

    // 竖轴自转（塞）衰减；球几乎停住时让它迅速停转，否则会出现「原地空转」很久
    b.wy *= Math.exp(-MU_SPIN * dt);
    if (Math.abs(b.vx) + Math.abs(b.vz) < 0.006) b.wy *= Math.exp(-9 * dt);

    b.x += b.vx * dt;
    b.z += b.vz * dt;

    /* 休眠：线速度与表面自转速度都低到 1.2cm/s 时判定为停住。
       否则球堆里会互相「顶」出 3~4mm/s 的抖动，永远静不下来；
       但低杆回缩时白球会经过 v≈0 的瞬间，那时自转很大，不能判停。 */
    var spinSurf = Math.max(Math.abs(b.wx), Math.abs(b.wz), Math.abs(b.wy)) * R;
    if (Math.abs(b.vx) + Math.abs(b.vz) < 0.012 && spinSurf < 0.012) {
      b.vx = 0; b.vz = 0; b.wx = 0; b.wz = 0;
    }
  }

  /* ---------------- 球-球碰撞 ---------------- */
  function collideBalls(b1, b2, ev, onHit) {
    var dx = b2.x - b1.x, dz = b2.z - b1.z;
    var d2 = dx * dx + dz * dz;
    var rr = 2 * R;
    if (d2 >= rr * rr || d2 < 1e-12) return false;
    var d = Math.sqrt(d2);
    var nx = dx / d, nz = dz / d;
    var overlap = rr - d;
    b1.x -= nx * overlap * 0.5; b1.z -= nz * overlap * 0.5;
    b2.x += nx * overlap * 0.5; b2.z += nz * overlap * 0.5;

    var rvx = b2.vx - b1.vx, rvz = b2.vz - b1.vz;
    var vn = rvx * nx + rvz * nz;

    // 「第一次碰到哪颗球」按接触记录，哪怕是极轻的贴球也算碰到
    if (ev && b1.number === 0 && ev.firstHit === null) ev.firstHit = b2.number;
    if (ev && b2.number === 0 && ev.firstHit === null) ev.firstHit = b1.number;

    if (vn > 0) return true;             // 分离中，不处理
    // 极低速接触：只做位置分离，不加冲量（避免球堆里的无休止抖动）
    if (-vn < 0.014) return true;

    if (ev) ev.ballHits++;

    // 法向冲量
    var j = -(1 + E_BALL) * vn * 0.5;
    b1.vx -= j * nx; b1.vz -= j * nz;
    b2.vx += j * nx; b2.vz += j * nz;
    if (onHit) onHit('ball', Math.abs(vn), (b1.x + b2.x) / 2, (b1.z + b2.z) / 2);

    // 切向摩擦冲量（throw）：带上两球自转
    var tx = -nz, tz = nx;
    var vt = rvx * tx + rvz * tz;
    var ut = vt - R * (b2.wy - b1.wy);
    // 摩擦冲量上限 = μ * 法向冲量（法向冲量在速度单位下为 (1+e)|vn|/2）
    var maxJt = MU_BALL * (1 + E_BALL) * Math.abs(vn) * 0.5;
    var jt = -ut * 0.5;
    if (jt > maxJt) jt = maxJt; else if (jt < -maxJt) jt = -maxJt;
    b1.vx -= jt * tx; b1.vz -= jt * tz;
    b2.vx += jt * tx; b2.vz += jt * tz;
    b1.wy -= 2.5 * jt / R;
    b2.wy -= 2.5 * jt / R;

    return true;
  }

  /* ---------------- 库边 ---------------- */
  function hitCushion(b, c, ev, onHit) {
    var n = c.side;              // 外向符号
    var plane = (c.axis === 'z' ? B : A);
    var pos = (c.axis === 'z' ? b.z : b.x);
    var vel = (c.axis === 'z' ? b.vz : b.vx);

    // 只在库段范围内（袋口缺口不挡球）
    var along = (c.axis === 'z' ? b.x : b.z);
    if (along < c.from - R * 0.5 || along > c.to + R * 0.5) return;

    // 是否越过库面
    var pen;
    if (c.axis === 'z') {
      pen = (b.z + R) - B;
      if (c.side < 0) pen = -B - (b.z - R);
    } else {
      pen = (b.x + R) - A;
      if (c.side < 0) pen = -A - (b.x - R);
    }
    if (pen <= 0) return;
    if (vel * n <= 0) return;     // 正在离开库面

    var nx = c.nx, nz = c.nz;

    // 位置修正
    if (c.axis === 'z') b.z += nz * pen; else b.x += nx * pen;

    var vn = b.vx * nx + b.vz * nz;
    if (vn >= 0) return;

    if (ev) { ev.cushions++; if (b.number === 0) ev.cueRail = true; else ev.railAfterHit = true; }
    if (onHit) onHit('cushion', Math.abs(vn), b.x, b.z);

    var tx = -nz, tz = nx;
    var vt = b.vx * tx + b.vz * tz;
    var ut = vt - R * b.wy;
    var jn = -(1 + E_CUSH) * vn;
    b.vx += jn * nx; b.vz += jn * nz;

    var maxJt = MU_CUSH * (1 + E_CUSH) * Math.abs(vn);
    var jt = -ut * 0.62;                  // 0.62：库边绒布只「抓住」一部分切向速度
    if (jt > maxJt) jt = maxJt; else if (jt < -maxJt) jt = -maxJt;
    b.vx += jt * tx; b.vz += jt * tz;
    b.wy += -2.5 * jt / R;
    if (b.wy > 120) b.wy = 120; else if (b.wy < -120) b.wy = -120;

    // 垂直方向自转（高低杆）在库边被大幅削弱
    b.wx *= 0.55; b.wz *= 0.55;
  }

  /* ---------------- 落袋 ---------------- */
  function tryPocket(b, ev, onHit) {
    for (var i = 0; i < POCKETS.length; i++) {
      var p = POCKETS[i];
      var dx = b.x - p.x, dz = b.z - p.z;
      if (dx * dx + dz * dz < p.r * p.r) {
        b.active = false;
        b.pocketed = true;
        b.sink = 0;
        b.sinkPocket = p;
        b.vx = b.vz = 0;
        b.wx = b.wy = b.wz = 0;
        if (onHit) onHit('pocket', 1, p.x, p.z);
        if (ev) {
          ev.potted.push(b.number);
          if (b.number === 0) ev.scratch = true;
        }
        return true;
      }
    }
    // 兜底：飞出球台 → 计为落袋（找最近的袋）
    if (Math.abs(b.x) > A + 0.02 || Math.abs(b.z) > B + 0.02) {
      var best = null, bd = 1e9;
      for (var k = 0; k < POCKETS.length; k++) {
        var q = POCKETS[k];
        var dd = (b.x - q.x) * (b.x - q.x) + (b.z - q.z) * (b.z - q.z);
        if (dd < bd) { bd = dd; best = q; }
      }
      b.active = false; b.pocketed = true; b.sink = 0; b.sinkPocket = best;
      b.vx = b.vz = 0; b.wx = b.wy = b.wz = 0;
      if (ev) { ev.potted.push(b.number); if (b.number === 0) ev.scratch = true; }
      if (onHit) onHit('pocket', 1, best.x, best.z);
      return true;
    }
    return false;
  }

  /* ---------------- 世界 ---------------- */
  function makeWorld(balls) {
    return { balls: balls, time: 0 };
  }

  function newEvents() {
    return { firstHit: null, potted: [], scratch: false, cushions: 0, cueRail: false, railAfterHit: false, ballHits: 0 };
  }

  function step(w, dt, ev, onHit) {
    var balls = w.balls, i, j, n = balls.length;
    for (i = 0; i < n; i++) {
      var b = balls[i];
      if (b.active) integrate(b, dt);
    }
    for (i = 0; i < n; i++) {
      var bi = balls[i];
      if (!bi.active) continue;
      for (j = i + 1; j < n; j++) {
        var bj = balls[j];
        if (bj.active) collideBalls(bi, bj, ev, onHit);
      }
    }
    for (i = 0; i < n; i++) {
      var bb = balls[i];
      if (!bb.active) continue;
      for (var k = 0; k < CUSHIONS.length; k++) hitCushion(bb, CUSHIONS[k], ev, onHit);
      tryPocket(bb, ev, onHit);
    }
    w.time += dt;
  }

  function allStopped(w) {
    for (var i = 0; i < w.balls.length; i++) {
      var b = w.balls[i];
      if (!b.active) continue;
      if (b.vx * b.vx + b.vz * b.vz > 2e-6) return false;
      if (Math.abs(b.wy) > 1.5) return false;
    }
    return true;
  }

  /* 推进到全部静止；返回耗时 */
  function settle(w, ev, dt, maxTime) {
    dt = dt || 1 / 480;
    maxTime = maxTime || 14;
    var t = 0;
    while (t < maxTime) {
      step(w, dt, ev);
      t += dt;
      if (allStopped(w)) break;
    }
    // 收尾：把残余极小微速清零
    for (var i = 0; i < w.balls.length; i++) {
      var b = w.balls[i];
      if (b.active && b.vx * b.vx + b.vz * b.vz < 4e-6) { b.vx = 0; b.vz = 0; }
    }
    return t;
  }

  /* ---------------- 供 AI 使用的无渲染推演 ---------------- */
  function cloneBalls(balls) {
    var out = [];
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      out.push({
        id: b.id, number: b.number, x: b.x, z: b.z,
        vx: 0, vz: 0, wx: 0, wy: 0, wz: 0,
        active: b.active, pocketed: b.pocketed, sink: 0, sinkPocket: null
      });
    }
    return out;
  }

  function simulateShot(balls, shot, opts) {
    opts = opts || {};
    var w = makeWorld(cloneBalls(balls));
    var cue = null;
    for (var i = 0; i < w.balls.length; i++) if (w.balls[i].number === 0) cue = w.balls[i];
    if (!cue || !cue.active) return null;
    strike(cue, shot.dirX, shot.dirZ, shot.speed, shot.ox || 0, shot.oy || 0);
    var ev = newEvents();
    settle(w, ev, opts.dt || 1 / 200, opts.maxTime || 12);
    return { balls: w.balls, events: ev };
  }

  /* ---------------- 瞄准几何（辅助线 & AI 共用） ---------------- */
  // 射线与「半径为 2R 的球」求交，返回最近命中
  function rayBalls(balls, ox, oz, dx, dz, ignoreCue) {
    var best = null, bestT = Infinity;
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (!b.active) continue;
      if (ignoreCue && b.number === 0) continue;
      var rx = b.x - ox, rz = b.z - oz;
      var proj = rx * dx + rz * dz;
      if (proj <= 0) continue;
      var perp2 = rx * rx + rz * rz - proj * proj;
      var rr = 2 * R;
      if (perp2 > rr * rr) continue;
      var back = Math.sqrt(rr * rr - perp2);
      var t = proj - back;
      if (t < 0) t = 0;
      if (t < bestT) { bestT = t; best = b; }
    }
    return best ? { ball: best, t: bestT } : null;
  }

  // 射线与库边求交（返回最近的库边命中点与法线）
  function rayCushion(ox, oz, dx, dz) {
    var best = null, bestT = Infinity;
    for (var i = 0; i < CUSHIONS.length; i++) {
      var c = CUSHIONS[i];
      var t, hitX, hitZ;
      if (c.axis === 'x') {
        if (dx === 0) continue;
        var wx = c.side > 0 ? A - R : -A + R;
        t = (wx - ox) / dx;
        hitZ = oz + dz * t;
        if (t <= 0 || hitZ < c.from || hitZ > c.to) continue;
        hitX = wx;
      } else {
        if (dz === 0) continue;
        var wz = c.side > 0 ? B - R : -B + R;
        t = (wz - oz) / dz;
        hitX = ox + dx * t;
        if (t <= 0 || hitX < c.from || hitX > c.to) continue;
        hitZ = wz;
      }
      if (t < bestT) { bestT = t; best = { x: hitX, z: hitZ, nx: c.nx, nz: c.nz, t: t }; }
    }
    return best;
  }

  root.BL = root.BL || {};
  root.BL.Physics = {
    R: R, MASS: MASS, A: A, B: B,
    COLORS: COLORS,
    CUSHIONS: CUSHIONS,
    POCKETS: POCKETS,
    makeBall: makeBall,
    rackBalls: rackBalls,
    strike: strike,
    makeWorld: makeWorld,
    newEvents: newEvents,
    step: step,
    settle: settle,
    allStopped: allStopped,
    simulateShot: simulateShot,
    cloneBalls: cloneBalls,
    rayBalls: rayBalls,
    rayCushion: rayCushion,
    resetKinematics: resetKinematics
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
