/* =========================================================================
 * 瞄准预测：计算白球走向、目标球走向、幽灵球、分离角、库边反弹
 * 这是「可选辅助线」的核心，纯几何计算，每帧代价极小。
 * ========================================================================= */
(function (root) {
  'use strict';
  var P = root.BL.Physics;
  var R = P.R;

  function rayPocket(ox, oz, dx, dz) {
    var best = null, bestT = Infinity;
    for (var i = 0; i < P.POCKETS.length; i++) {
      var p = P.POCKETS[i];
      var rx = p.x - ox, rz = p.z - oz;
      var proj = rx * dx + rz * dz;
      if (proj <= 0) continue;
      var perp = Math.abs(rx * dz - rz * dx);
      if (perp > p.r * 0.92) continue;
      if (proj < bestT) { bestT = proj; best = p; }
    }
    return best ? { pocket: best, t: bestT } : null;
  }

  /**
   * @param level 0=关闭 1=基础 2=完整
   */
  function path(balls, cue, dirX, dirZ, level) {
    if (level <= 0 || !cue) return null;
    var len = Math.hypot(dirX, dirZ);
    if (len < 1e-6) return null;
    var dx = dirX / len, dz = dirZ / len;

    var startX = cue.x, startZ = cue.z;
    var cbPath = [[startX, startZ]];
    var hitBall = null, ghost = null, obPath = null, tangentPath = null, potPocket = null;

    var maxBounce = level >= 2 ? 2 : 1;
    for (var b = 0; b < maxBounce; b++) {
      var hb = P.rayBalls(balls, startX, startZ, dx, dz, true);
      var hc = P.rayCushion(startX, startZ, dx, dz);
      var hp = rayPocket(startX, startZ, dx, dz);
      var tBall = hb ? hb.t : Infinity;
      var tCush = hc ? hc.t : Infinity;
      var tPock = hp ? hp.t : Infinity;

      // 直接滚进袋口：线就画到袋口为止
      if (hp && tPock < tBall && tPock < tCush && tPock > 0.05) {
        cbPath.push([startX + dx * tPock, startZ + dz * tPock]);
        potPocket = hp.pocket;
        break;
      }

      if (hb && tBall <= tCush) {
        /* ---- 撞到球 ---- */
        var gx = startX + dx * tBall, gz = startZ + dz * tBall;
        cbPath.push([gx, gz]);
        hitBall = hb.ball;
        ghost = { x: gx, z: gz };

        var nx = hb.ball.x - gx, nz = hb.ball.z - gz;
        var nl = Math.hypot(nx, nz) || 1;
        nx /= nl; nz /= nl;
        // 目标球方向（沿球心连线）
        var ox = hb.ball.x, oz = hb.ball.z;
        var obEnd = null;
        var op = rayPocket(ox, oz, nx, nz);
        var oc = P.rayCushion(ox, oz, nx, nz);
        var tEnd = Infinity, endX = 0, endZ = 0;
        if (op && op.t < tEnd) { tEnd = op.t; endX = op.pocket.x; endZ = op.pocket.z; potPocket = op.pocket; }
        if (oc && oc.t < tEnd) { tEnd = oc.t; endX = oc.x; endZ = oc.z; potPocket = null; }
        // 目标球路径上如果先撞到别的球，截断在那里
        var ob2 = P.rayBalls(balls, ox, oz, nx, nz, false);
        if (ob2 && ob2.ball !== hb.ball && ob2.t < tEnd) {
          tEnd = ob2.t; endX = ox + nx * ob2.t; endZ = oz + nz * ob2.t; potPocket = null;
        }
        if (tEnd === Infinity) { tEnd = 1.2; endX = ox + nx * tEnd; endZ = oz + nz * tEnd; }
        obPath = [[ox, oz], [endX, endZ]];

        if (level >= 2) {
          // 分离角：母球沿切线方向
          var dD = dx * nx + dz * nz;
          var tx = dx - nx * dD, tz = dz - nz * dD;
          var tl = Math.hypot(tx, tz);
          if (tl > 1e-4) {
            tx /= tl; tz /= tl;
            var span = Math.min(0.42, 0.1 + tl * 0.4);
            tangentPath = [[gx, gz], [gx + tx * span, gz + tz * span]];
          }
        }
        break;
      } else if (hc) {
        /* ---- 撞到库边 ---- */
        cbPath.push([hc.x, hc.z]);
        var d = dx * hc.nx + dz * hc.nz;
        dx = dx - 2 * d * hc.nx;
        dz = dz - 2 * d * hc.nz;
        var dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        // 从库边反弹点稍前一点继续
        startX = hc.x + dx * 0.002;
        startZ = hc.z + dz * 0.002;
        if (b === maxBounce - 1) {
          // 最后一段：画到下一库边或球
          var nb = P.rayBalls(balls, startX, startZ, dx, dz, true);
          var nc = P.rayCushion(startX, startZ, dx, dz);
          var tt = Math.min(nb ? nb.t : Infinity, nc ? nc.t : Infinity);
          if (!isFinite(tt)) tt = 1.0;
          cbPath.push([startX + dx * tt, startZ + dz * tt]);
        }
        continue;
      } else {
        break;
      }
    }

    return {
      cbPath: cbPath, obPath: obPath, tangentPath: tangentPath,
      ghost: ghost, hitBall: hitBall, potPocket: potPocket,
      dirX: dx, dirZ: dz
    };
  }

  // 目标球这条路进袋吗（给 AI 和「会进」提示用）
  function willPot(ball, dirX, dirZ) {
    var op = rayPocket(ball.x, ball.z, dirX, dirZ);
    if (!op) return null;
    var hc = P.rayCushion(ball.x, ball.z, dirX, dirZ);
    if (hc && hc.t < op.t) return null;
    var hb = P.rayBalls(ball._ballsRef || [], ball.x, ball.z, dirX, dirZ, false);
    if (hb && hb.ball !== ball && hb.t < op.t) return null;
    return op.pocket;
  }

  root.BL.Predict = { path: path, willPot: willPot, rayPocket: rayPocket };
})(typeof globalThis !== 'undefined' ? globalThis : this);
