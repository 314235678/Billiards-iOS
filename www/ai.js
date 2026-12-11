/* =========================================================================
 * AI 对手：几何候选 + 物理推演评估（和真实球局同一个物理引擎，所以它「看得懂」球）
 * ========================================================================= */
(function (root) {
  'use strict';
  var P = root.BL.Physics;
  var Pr = root.BL.Predict;
  var R = P.R;

  var LEVELS = {
    easy:   { errDeg: 2.2, powerErr: 0.14, sims: 14, randomPick: 0.28, spin: false, place: false },
    normal: { errDeg: 0.62, powerErr: 0.045, sims: 26, randomPick: 0.10, spin: false, place: true },
    hard:   { errDeg: 0.20, powerErr: 0.018, sims: 40, randomPick: 0, spin: true, place: true }
  };

  function dist(x1, z1, x2, z2) { return Math.hypot(x2 - x1, z2 - z1); }
  function randn() {
    var u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function speedToPower(sp) {
    var MIN = 0.62, MAX = 7.45;
    var x = (Math.max(MIN, Math.min(MAX, sp)) - MIN) / (MAX - MIN);
    return Math.pow(x, 1 / 1.28);
  }

  // 线段视野：从 (ox,oz) 沿 (dx,dz) 到 tMax 之间有没有别的球挡着
  function blockedBy(balls, ox, oz, dx, dz, tMax, ignoreNum, margin) {
    var mm = 2 * R - 0.002 + (margin || 0);
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (!b.active || b.number === 0) continue;
      if (ignoreNum && b.number === ignoreNum) continue;
      var rx = b.x - ox, rz = b.z - oz;
      var proj = rx * dx + rz * dz;
      if (proj <= 0 || proj > tMax + 2 * R) continue;
      var perp = Math.abs(rx * dz - rz * dx);
      if (perp < mm && proj < tMax) return true;
    }
    return false;
  }

  /* ---------------- 摆球（自由球时挑一个好位置） ---------------- */
  function pickPlacement(game, who) {
    who = who == null ? game.turn : who;
    var cfg = LEVELS[game.aiLevel] || LEVELS.normal;
    if (!cfg.place) {
      var head = { x: -P.A / 2, z: 0 };
      if (game.cueSpotFree(head.x, head.z)) return head;
      for (var x0 = -P.A + 0.2; x0 < P.A - 0.2; x0 += 0.16)
        for (var z0 = -P.B + 0.14; z0 < P.B - 0.14; z0 += 0.14)
          if (game.cueSpotFree(x0, z0)) return { x: x0, z: z0 };
      return head;
    }
    var best = null, bestScore = -1e9;
    var targets = game.legalTargets(who);
    for (var x = -P.A + 0.22; x <= P.A - 0.22; x += 0.22) {
      for (var z = -P.B + 0.16; z <= P.B - 0.16; z += 0.16) {
        if (!game.cueSpotFree(x, z)) continue;
        var sc = 0;
        for (var t = 0; t < targets.length; t++) {
          var ob = null;
          for (var k = 0; k < game.balls.length; k++) if (game.balls[k].number === targets[t] && game.balls[k].active) ob = game.balls[k];
          if (!ob) continue;
          for (var p = 0; p < P.POCKETS.length; p++) {
            var pk = P.POCKETS[p];
            var pdx = pk.x - ob.x, pdz = pk.z - ob.z;
            var pdl = Math.hypot(pdx, pdz);
            if (pdl < 0.05) continue;
            pdx /= pdl; pdz /= pdl;
            if (!Pr.rayPocket(ob.x, ob.z, pdx, pdz)) continue;
            if (blockedBy(game.balls, ob.x, ob.z, pdx, pdz, pdl, ob.number)) continue;
            var gx = ob.x - pdx * 2 * R, gz = ob.z - pdz * 2 * R;
            var adx = gx - x, adz = gz - z;
            var adl = Math.hypot(adx, adz);
            if (adl < 0.03) continue;
            adx /= adl; adz /= adl;
            if (blockedBy(game.balls, x, z, adx, adz, adl, 0)) continue;
            var cosCut = adx * pdx + adz * pdz;
            if (cosCut < 0.35) continue;
            sc += 10 + cosCut * 14 - adl * 2 - pdl * 1.2;
          }
        }
        if (sc > bestScore) { bestScore = sc; best = { x: x, z: z }; }
      }
    }
    if (!best) return { x: -P.A / 2, z: 0 };
    return best;
  }

  /* ---------------- 生成候选 ---------------- */
  function buildCandidates(game, cfg, who) {
    who = who == null ? game.turn : who;
    var balls = game.balls;
    var cue = game.cue;
    var targets = game.legalTargets(who);
    var cands = [];
    var myGrp = game.players[who].group;

    for (var t = 0; t < targets.length; t++) {
      var num = targets[t];
      var ob = null;
      for (var i = 0; i < balls.length; i++) if (balls[i].number === num && balls[i].active) ob = balls[i];
      if (!ob) continue;

      for (var p = 0; p < P.POCKETS.length; p++) {
        var pk = P.POCKETS[p];
        var pdx = pk.x - ob.x, pdz = pk.z - ob.z;
        var pdl = Math.hypot(pdx, pdz);
        if (pdl < 0.06) continue;
        pdx /= pdl; pdz /= pdl;
        if (!Pr.rayPocket(ob.x, ob.z, pdx, pdz)) continue;
        if (blockedBy(balls, ob.x, ob.z, pdx, pdz, pdl, ob.number)) continue;

        var gx = ob.x - pdx * 2 * R, gz = ob.z - pdz * 2 * R;
        var adx = gx - cue.x, adz = gz - cue.z;
        var adl = Math.hypot(adx, adz);
        if (adl < 0.02) continue;
        adx /= adl; adz /= adl;
        if (blockedBy(balls, cue.x, cue.z, adx, adz, adl, 0)) continue;
        var cosCut = adx * pdx + adz * pdz;
        if (cosCut < 0.30) continue;   // 切角 > 72°，太难

        // 力度：目标球需要滚到袋口，母球要滚到幽灵球
        var vOb = Math.sqrt(2 * 0.012 * 9.81 * pdl) * 1.7 + 0.32;
        var vHit = vOb / Math.max(0.34, cosCut);
        var vStart = Math.sqrt(vHit * vHit + 2 * 0.035 * 9.81 * adl) + 0.05;
        var pw = speedToPower(vStart);
        var quality = cosCut * 30 - adl * 3 - pdl * 2;

        cands.push({ num: num, ob: ob, pocket: pk, adx: adx, adz: adz, cosCut: cosCut, power: pw, quality: quality, kind: 'pot' });
      }
    }
    cands.sort(function (a, b) { return b.quality - a.quality; });

    // 没有好机会时，至少打一杆合法的安全球：找一个「第一个碰到的就是合法球」的方向
    if (cands.length === 0 || cands[0].quality < -20) {
      var safes = [];
      // 先看正对球心的方向
      for (var q = 0; q < balls.length; q++) {
        var tb = balls[q];
        if (!tb.active || tb.number === 0) continue;
        var isLegal = false;
        for (var tt = 0; tt < targets.length; tt++) if (targets[tt] === tb.number) isLegal = true;
        if (!isLegal) continue;

        var ddx = tb.x - cue.x, ddz = tb.z - cue.z;
        var ddl = Math.hypot(ddx, ddz);
        if (ddl < 1e-4) continue;
        var baseAng = Math.atan2(ddz, ddx);
        var found = null;
        var offsets = [0];
        for (var oi = 1; oi <= 9; oi++) {
          offsets.push(oi * 0.055); offsets.push(-oi * 0.055);
        }
        for (var o = 0; o < offsets.length && !found; o++) {
          var a = baseAng + offsets[o];
          var ux = Math.cos(a), uz = Math.sin(a);
          var hb = P.rayBalls(balls, cue.x, cue.z, ux, uz, true);
          // 还要留出 8mm 余量，避免轻微偏差就打到别的球
          if (hb && hb.ball.number === tb.number && !blockedBy(balls, cue.x, cue.z, ux, uz, hb.t, 0, 0.008)) {
            found = { x: ux, z: uz, t: hb.t };
          }
        }
        if (found) {
          safes.push({
            num: tb.number, ob: tb, pocket: null,
            adx: found.x, adz: found.z,
            cosCut: 1,
            power: Math.min(0.72, 0.26 + found.t * 0.12),
            quality: -40 - found.t * 10, kind: 'safe', safeDist: found.t
          });
        }
      }
      safes.sort(function (a, b) { return b.quality - a.quality; });
      for (var s = 0; s < safes.length; s++) cands.push(safes[s]);
    }
    return cands;
  }

  /* ---------------- 评估一杆 ---------------- */
  // simulateShot 接口里用的是 speed，这里统一换算
  function simShot(game, cand, power, ox, oy) {
    var sp = root.BL.powerToSpeed(power);
    return P.simulateShot(game.balls, {
      dirX: cand.adx, dirZ: cand.adz, speed: sp, ox: ox || 0, oy: oy == null ? 0.38 : oy
    }, { dt: 1 / 240, maxTime: 11 });
  }

  function scoreResult(game, cand, sim, who) {
    who = who == null ? game.turn : who;
    if (!sim) return -1e6;
    var ev = sim.events;
    var score = 0;
    var myGrp = game.players[who].group;
    var open = !myGrp;
    var myRem = myGrp ? game.remainingOf(myGrp).length : 0;
    var potted = ev.potted;

    if (ev.scratch) score -= 620;
    if (ev.firstHit === null) score -= 320;
    else if (!open) {
      if (myRem > 0 && root.BL.groupOf(ev.firstHit) !== myGrp) score -= 190;
      if (myRem === 0 && ev.firstHit !== 8) score -= 190;
    } else if (ev.firstHit === 8) score -= 150;

    var cueBall = null;
    for (var i = 0; i < sim.balls.length; i++) if (sim.balls[i].number === 0) cueBall = sim.balls[i];

    for (var k = 0; k < potted.length; k++) {
      var n = potted[k];
      if (n === 0) continue;
      if (n === 8) {
        score += (myRem === 0 && !open && !ev.scratch) ? 900 : -1200;
        continue;
      }
      if (cand.kind === 'pot' && n === cand.num) score += 130;
      else if (open || root.BL.groupOf(n) === myGrp) score += 42;
      else score -= 38;             // 帮对手进球
    }

    // 白球留在远离目标球的地方 = 安全
    if (cueBall && cueBall.active) {
      var nearest = 9;
      for (var j = 0; j < sim.balls.length; j++) {
        var b = sim.balls[j];
        if (!b.active || b.number === 0 || b.number === 8) continue;
        nearest = Math.min(nearest, dist(cueBall.x, cueBall.z, b.x, b.z));
      }
      score += Math.min(26, nearest * 22);
      // 白球别贴库、更别停在袋口附近
      if (Math.abs(cueBall.x) > P.A - 0.09 || Math.abs(cueBall.z) > P.B - 0.09) score -= 8;
      for (var pp = 0; pp < P.POCKETS.length; pp++) {
        var pk2 = P.POCKETS[pp];
        var dp = dist(cueBall.x, cueBall.z, pk2.x, pk2.z);
        if (dp < 0.16) score -= (0.16 - dp) * 600;
      }
    }
    return score;
  }

  /* ---------------- 主入口 ---------------- */
  function plan(game, who) {
    who = who == null ? game.turn : who;
    var cfg = LEVELS[game.aiLevel] || LEVELS.normal;

    if (game.ballInHand) {
      return { place: pickPlacement(game, who), angle: 0, power: 0, ox: 0, oy: 0, needPlace: true };
    }

    var cands = buildCandidates(game, cfg, who);
    if (!cands.length) {
      // 极端情况（完全被做斯诺克）：朝任意球方向打一杆，至少不会卡死
      var any = null, ad = 1e9;
      for (var i0 = 0; i0 < game.balls.length; i0++) {
        var b0 = game.balls[i0];
        if (!b0.active || b0.number === 0) continue;
        var d0 = dist(game.cue.x, game.cue.z, b0.x, b0.z);
        if (d0 < ad) { ad = d0; any = b0; }
      }
      if (!any) return null;
      var ang0 = Math.atan2(any.z - game.cue.z, any.x - game.cue.x);
      return { angle: ang0, dirX: Math.cos(ang0), dirZ: Math.sin(ang0), power: 0.45, ox: 0, oy: 0.38, score: -999, kind: 'blind' };
    }

    var t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    var budget = 420;
    var best = null;
    var evaluated = 0;

    for (var i = 0; i < cands.length && evaluated < cfg.sims; i++) {
      var c = cands[i];
      if (c.kind !== 'pot') {
        var simS = simShot(game, c, c.power, 0, 0.38);
        var scS = scoreResult(game, c, simS, who);
        evaluated++;
        if (!best || scS > best.score) best = { cand: c, score: scS, power: c.power, ox: 0, oy: 0.38 };
        continue;
      }
      var tries = [];
      tries.push({ pw: c.power, ox: 0, oy: 0.38 });
      if (i < 8 && c.cosCut < 0.86) tries.push({ pw: c.power * 1.25, ox: 0, oy: 0.38 });
      if (i < 6 && c.cosCut < 0.86) tries.push({ pw: c.power * 0.82, ox: 0, oy: 0.38 });
      if (cfg.spin && i < 5) tries.push({ pw: c.power, ox: 0.18, oy: 0.42 });

      for (var t = 0; t < tries.length; t++) {
        var tr = tries[t];
        var sim = simShot(game, c, tr.pw, tr.ox, tr.oy);
        var sc = scoreResult(game, c, sim);
        evaluated++;
        if (!best || sc > best.score) best = { cand: c, score: sc, power: tr.pw, ox: tr.ox, oy: tr.oy };
        if (sc > 140) { t = tries.length; i = 999; }   // 已经能进，收工
        var now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        if (now - t0 > budget) { t = tries.length; i = 999; }
      }
    }

    if (!best) return null;

    // 简单难度：偶尔随手打一杆
    if (Math.random() < cfg.randomPick && cands.length > 1) {
      var alt = cands[Math.floor(Math.random() * Math.min(3, cands.length))];
      best = { cand: alt, score: best.score, power: alt.power || 0.5, ox: 0, oy: 0.38 };
    }

    var errRad = cfg.errDeg * Math.PI / 180;
    var angErr = randn() * errRad;
    var baseAng = Math.atan2(best.cand.adz, best.cand.adx);
    var ang = baseAng + angErr;
    var power = best.power * (1 + randn() * cfg.powerErr);
    power = Math.max(0.12, Math.min(0.95, power));

    return {
      angle: ang,
      dirX: Math.cos(ang), dirZ: Math.sin(ang),
      power: power,
      ox: best.ox, oy: best.oy,
      score: best.score,
      kind: best.cand.kind,
      num: best.cand.num
    };
  }

  root.BL.AI = { plan: plan, LEVELS: LEVELS, pickPlacement: pickPlacement };
})(typeof globalThis !== 'undefined' ? globalThis : this);
