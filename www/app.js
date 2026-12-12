/* =========================================================================
 * 应用控制：手势、相机、主循环、AI 排程
 *
 * 交互原则（v1.1.0 重做）：
 *   1. 点目标球 → 立刻瞄准它并把视角切到「它那个位置」，不会出杆
 *   2. 左右拖屏幕 = 只改瞄准角度，松手绝不出杆（老版本会误击球）
 *   3. 只有右侧球杆下拉蓄力 + 松手才出杆
 * ========================================================================= */
(function (root) {
  'use strict';
  var P = root.BL.Physics;
  var cv = document.getElementById('cv');
  var view = root.BL.View.create(cv);
  var audio = new root.BL.Audio();
  var UI = root.BL.UI;

  var game = new root.BL.Game({
    onEvent: onGameEvent,
    audio: audio,
    assist: 2,
    aiLevel: 'normal'
  });

  /* ---------------- 可调参数 ---------------- */
  var AIM_SENS = 0.0026;          // 每像素旋转弧度
  var TAP_SLOP = 9;               // 判定「拖动」的像素阈值
  var rAF;

  /* ---------------- 运行状态 ---------------- */
  var power = 0;
  var spinOx = 0, spinOy = 0;
  var ptrs = {};
  var gCam = null;                // 双指视角
  var aimDrag = null;             // 单指瞄准
  var moveDrag = null;            // 移球
  var placingPtr = null, placingAt = null;
  var aiTimer = null;
  var shotFx = 0;
  var shotCue = null;
  var started = false;
  var cam3d = true;               // true=3D 击球视角，false=俯视全景
  var moveMode = false;           // 移球模式
  var targetBall = null;          // 点选的目标球
  var drillIdx = 0;
  var camCue = { x: game.cue.x, z: game.cue.z };   // 相机跟随点（滚动时冻结）

  /* ---------------- 对外 API ---------------- */
  var api = {
    get cam3d() { return cam3d; },
    get moveMode() { return moveMode; },
    get target() { return targetBall; },

    canAim: function () {
      return game.phase === 'aim' && game.isHumanTurn() && !game.over && !UI.isOverlayOpen();
    },
    canCharge: function () {
      return api.canAim();
    },

    /* ---- 顶栏 ---- */
    toggleMove: function () {
      moveMode = !moveMode;
      UI.setMoveOn(moveMode);
      UI.toast(moveMode ? '移球：拖动任意球摆位置（练球用）' : '移球已关闭', moveMode ? 'gold' : '', 1600);
    },
    toggleCam: function () {
      cam3d = !cam3d;
      UI.setCamOn(cam3d);
      syncCam(true);
    },
    cycleAssist: function () {
      game.assist = game.assist > 0 ? 0 : 2;
      UI.refresh();
      UI.toast('瞄准线：' + (game.assist > 0 ? '开' : '关'), '', 1000);
    },
    setAssist: function (v) {
      game.assist = Math.max(0, Math.min(2, v | 0));
      UI.refresh();
    },
    setLevel: function (v) { game.aiLevel = v; UI.refresh(); },
    setSound: function (on) { audio.setEnabled(on); UI.refresh(); },

    /* ---- 开局 / 练习 ---- */
    startGame: function (mode) {
      started = true;
      audio.resume();
      UI.hideStart();
      UI.hideMenu();
      hideOver();
      game.reset(mode);
      drillIdx = 0;
      resetRound();
      cam3d = true;
      UI.setCamOn(true);
      camCue.x = game.cue.x; camCue.z = game.cue.z;
      syncCam(true);
      UI.hint(mode === 'practice'
        ? '点目标球自动瞄准 · 拉右侧球杆蓄力松手击球'
        : '点目标球自动瞄准 · 左右拖动改角度 · 拉杆蓄力松手击球');
      UI.refresh();
    },
    restart: function (mode) {
      api.startGame(mode || game.mode);
    },
    nextDrill: function () {
      var idx = game.mode === 'practice' && game.drill != null ? (game.drill + 1) % root.BL.DRILLS.length : 0;
      drillIdx = idx;
      started = true;
      audio.resume();
      UI.hideStart();
      hideOver();
      var d = game.startDrill(idx);
      resetRound();
      cam3d = true;
      UI.setCamOn(true);
      camCue.x = game.cue.x; camCue.z = game.cue.z;
      syncCam(true);
      UI.toast('球型练习 · ' + d.name + ' — ' + d.tip, 'gold', 2400);
      UI.refresh();
    },

    /* ---- 悔球 ---- */
    undo: function () {
      if (game.phase === 'rolling') { UI.toast('球还在滚，停稳再悔球', 'bad', 1200); return; }
      if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
      if (!game.undo()) { UI.toast('没有可以悔的杆了', 'bad', 1100); return; }
      setPower(0);
      spinOx = spinOy = 0;
      UI.resetSpin();
      clearTarget();
      camCue.x = game.cue.x; camCue.z = game.cue.z;
      syncCam(true);
      UI.toast('已悔回上一杆', 'gold', 1100);
      UI.refresh();
    },

    /* ---- 击球 / 杆法 ---- */
    setPowerFromDrag: function (p) {
      if (!api.canCharge()) { setPower(0); return; }
      setPower(p);
    },
    commitShot: function () {
      if (power > 0.06) api.shootNow(power);
      else setPower(0);
    },
    cancelCharge: function () { setPower(0); },
    shootNow: function (p) {
      if (!api.canCharge()) { setPower(0); return; }
      doShoot(p == null ? Math.max(0.35, power) : p);
    },
    setSpin: function (ox, oy) {
      spinOx = ox; spinOy = oy;
    },
    fineAim: function (dRad) {
      if (!api.canAim()) return;
      game.aimAngle += dRad;
      wrapAngle();
      clearTarget();
    },
    /* 点台面：把白球挪到指定位置（自由球 / 移球模式调试用） */
    placeAt: function (cx, cy) {
      var pt = view.pickCloth(cx, cy, getRect());
      if (!pt) return false;
      if (game.phase !== 'placing') return false;
      return game.placeCueBall(pt.x, pt.z);
    }
  };

  UI.init(game, view, audio, api);
  root.BL.app = api;
  root.BL.game = game;
  root.BL.view = view;
  root.BL.debug = { showOver: function (w) { showOver(w); }, hideOver: hideOver };

  /* ---------------- 小工具 ---------------- */
  function setPower(p) {
    power = Math.max(0, Math.min(1, p));
    UI.setPower(power);
  }
  function wrapAngle() {
    while (game.aimAngle > Math.PI) game.aimAngle -= Math.PI * 2;
    while (game.aimAngle < -Math.PI) game.aimAngle += Math.PI * 2;
  }
  function resetRound() {
    setPower(0);
    spinOx = spinOy = 0;
    UI.resetSpin();
    clearTarget();
    moveMode = false;
    UI.setMoveOn(false);
  }
  function clearTarget() {
    targetBall = null;
    view.setFocusBall(null);
  }
  function selectTarget(b) {
    targetBall = b;
    game.aimAt(b.x, b.z);
    view.setFocusBall(b.x, b.z);
    if (!cam3d) { cam3d = true; UI.setCamOn(true); }
    syncCam(true);
    /* 让相机「切到那颗球的位置」：距离按白球到目标球算 */
    UI.hint('已瞄准 ' + b.number + ' 号球 · 左右拖动微调');
  }

  /* ---------------- 相机 ---------------- */
  function syncCam(force) {
    var dir = game.aimDir();
    if (!cam3d) {
      if (force || view.cam.mode !== 'top') view.setMode('top', game.cue, dir.x, dir.z);
      return;
    }
    if (force || view.cam.mode !== 'aim') view.setMode('aim', game.cue, dir.x, dir.z);
  }

  /* ---------------- 击球 ---------------- */
  function doShoot(p) {
    if (!game.canShoot()) { setPower(0); return; }
    var ok = game.shoot(p, spinOx, spinOy);
    if (!ok) { setPower(0); return; }
    audio.shoot(p);
    shotFx = 0.18;
    shotCue = {
      x: game.cue.x, z: game.cue.z,
      dx: Math.cos(game.aimAngle), dz: Math.sin(game.aimAngle),
      pull: Math.min(0.075, p * 0.09)
    };
    setPower(0);
    spinOx = 0; spinOy = 0;
    UI.resetSpin();
    clearTarget();
  }

  /* ---------------- 游戏事件 ---------------- */
  function onGameEvent(e) {
    if (!UI.game) return;
    if (e.type === 'state') {
      UI.refresh();
      scheduleAI();
    } else if (e.type === 'shotEnd') {
      var r = e.result;
      if (game.mode === 'practice') {
        if (r.foul) UI.toast(r.reason, 'bad');
        else if (r.potted.length > 0) UI.toast(r.reason, 'good');
      } else if (r.win || r.lose) {
        audio.win(!!r.win);
        var win = r.win;
        setTimeout(function () { showOver(win); }, 420);
      } else if (r.foul) {
        UI.toast('犯规：' + r.reason + '（对手自由球）', 'bad', 2400);
      } else if (r.groupAssigned) {
        UI.toast('球组确定：' + (r.groupAssigned === 'solid' ? '你打全色 1-7' : '你打花色 9-15'), 'gold', 2400);
      } else if (r.continueTurn) {
        UI.toast('进球，继续！', 'good', 1200);
      } else if (r.reason) {
        UI.toast(r.reason, '', 1200);
      }
      camCue.x = game.cue.x; camCue.z = game.cue.z;
      scheduleAI();
    } else if (e.type === 'reset') {
      clearTarget();
    }
  }

  /* ---------------- AI 排程 ---------------- */
  function scheduleAI() {
    if (game.mode !== 'match' || game.over) return;
    if (!game.players[game.turn].isAI) return;
    if (game.phase !== 'aim' && game.phase !== 'placing') return;
    if (aiTimer) return;

    aiTimer = setTimeout(function () {
      aiTimer = null;
      if (game.mode !== 'match' || game.over) return;
      if (!game.players[game.turn].isAI) return;
      if (UI.isOverlayOpen()) return;

      if (game.phase === 'placing') {
        var pp = root.BL.AI.plan(game);
        var ok = false;
        if (pp && pp.place) ok = game.placeCueBall(pp.place.x, pp.place.z);
        if (!ok) ok = game.placeCueBall(-1.2, 0);
        if (!ok) {
          for (var x = -1.0; x < 1.2; x += 0.1) {
            if (game.placeCueBall(x, 0)) { ok = true; break; }
          }
        }
        if (ok) UI.toast('电脑获得自由球', '', 1200);
        return;
      }

      if (game.phase !== 'aim') return;
      var plan = root.BL.AI.plan(game);
      if (!plan || plan.needPlace) return;
      game.aimAngle = plan.angle;
      camCue.x = game.cue.x; camCue.z = game.cue.z;
      syncCam(true);
      UI.refresh();
      setTimeout(function () {
        if (game.phase !== 'aim' || !game.players[game.turn].isAI) return;
        if (UI.isOverlayOpen()) return;
        doShoot(Math.max(0.14, Math.min(0.98, plan.power)));
      }, 320);
    }, 620 + Math.random() * 420);
  }

  /* ---------------- 结束面板 ---------------- */
  var overEl = null;
  function buildOver() {
    overEl = document.createElement('div');
    overEl.id = 'over';
    overEl.className = 'overlay';
    overEl.innerHTML = '<div class="panel" style="text-align:center">' +
      '<div class="res" style="font-size:26px;font-weight:800;letter-spacing:1px"></div>' +
      '<div class="det" style="font-size:12.5px;color:#9aa7b4;margin-top:8px;line-height:1.7"></div>' +
      '<div class="big" style="margin-top:18px">' +
      '<button class="pri" id="btnAgain"><b>再来一局</b><em>重新摆球开始</em></button>' +
      '<button id="btnHome2"><b>返回主页</b><em>切换模式</em></button>' +
      '</div></div>';
    document.body.appendChild(overEl);
    overEl.querySelector('#btnAgain').addEventListener('click', function () {
      api.startGame(game.mode);
    });
    overEl.querySelector('#btnHome2').addEventListener('click', function () {
      hideOver();
      UI.showStart();
    });
  }
  function showOver(win) {
    if (!overEl) buildOver();
    overEl.querySelector('.res').textContent = win ? '你赢了 🎉' : '电脑赢了';
    overEl.querySelector('.res').style.color = win ? '#2fd08a' : '#ff5d5d';
    overEl.querySelector('.det').textContent = game.mode === 'practice'
      ? '' : '本局共 ' + game.stats.shots + ' 杆';
    overEl.classList.add('show');
  }
  function hideOver() { if (overEl) overEl.classList.remove('show'); }

  /* ---------------- 手势 ---------------- */
  var rect = null;
  function getRect() { rect = cv.getBoundingClientRect(); return rect; }

  function midOfTwo() {
    var ks = Object.keys(ptrs);
    var a = ptrs[ks[0]], b = ptrs[ks[1]];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function onDown(e) {
    if (UI.isOverlayOpen()) return;
    audio.resume();
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}

    var n = Object.keys(ptrs).length;
    if (n === 2) {
      aimDrag = null; moveDrag = null;
      var m = midOfTwo();
      gCam = { mx: m.x, my: m.y, d: m.d };
      return;
    }
    if (n > 2) return;

    /* 自由球：拖动白球摆位置 */
    if (game.phase === 'placing' && game.isHumanTurn()) {
      placingPtr = e.pointerId;
      placingAt = { x: e.clientX, y: e.clientY };
      previewPlace(e.clientX, e.clientY);
      return;
    }

    if (!started) return;

    /* 移球模式：拖动任意一颗球 */
    if (moveMode && game.phase === 'aim') {
      var mb = view.pickBall(e.clientX, e.clientY, getRect(), game.balls);
      if (mb) {
        game.pushHistory();
        moveDrag = { ball: mb, id: e.pointerId, x0: mb.x, z0: mb.z };
        if (mb.number === 0) clearTarget();
        return;
      }
    }

    if (!game.canShoot() || !game.isHumanTurn()) return;

    /* 点球 → 自动瞄准 + 切视角（关键：不出杆） */
    var b = view.pickBall(e.clientX, e.clientY, getRect(), game.balls);
    if (b && b.number !== 0 && b.active) {
      selectTarget(b);
      aimDrag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lx: e.clientX, moved: false, locked: true };
      return;
    }
    aimDrag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lx: e.clientX, moved: false, locked: false };
  }

  function onMove(e) {
    if (!ptrs[e.pointerId]) return;
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };

    if (gCam && Object.keys(ptrs).length >= 2) {
      var m = midOfTwo();
      view.orbit((m.x - gCam.mx), (m.y - gCam.my));
      if (gCam.d > 20 && m.d > 20) view.zoom(gCam.d / m.d);
      gCam = { mx: m.x, my: m.y, d: m.d };
      return;
    }

    /* 自由球拖动 */
    if (placingPtr === e.pointerId) {
      placingAt = { x: e.clientX, y: e.clientY };
      previewPlace(e.clientX, e.clientY);
      return;
    }

    /* 移球 */
    if (moveDrag && moveDrag.id === e.pointerId) {
      var pt = view.pickCloth(e.clientX, e.clientY, getRect());
      if (pt) moveBallTo(moveDrag.ball, pt.x, pt.z);
      return;
    }

    if (!aimDrag || aimDrag.id !== e.pointerId) return;

    var dx = e.clientX - aimDrag.lx;
    aimDrag.lx = e.clientX;
    if (!aimDrag.moved) {
      if (Math.abs(e.clientX - aimDrag.x0) + Math.abs(e.clientY - aimDrag.y0) < TAP_SLOP) return;
      aimDrag.moved = true;
      // 一旦开始拖动，之前点中的目标球高亮就作废（否则环还留在那颗球上，看着像没生效）
      clearTarget();
    }
    game.aimAngle += dx * AIM_SENS;
    wrapAngle();
  }

  function onUp(e) {
    delete ptrs[e.pointerId];
    if (gCam && Object.keys(ptrs).length < 2) gCam = null;

    /* 自由球落位 */
    if (placingPtr === e.pointerId) {
      placingPtr = null;
      if (placingAt) commitPlace(placingAt.x, placingAt.y);
      placingAt = null;
      return;
    }

    /* 移球结束 */
    if (moveDrag && moveDrag.id === e.pointerId) {
      var b = moveDrag.ball;
      if (!spotFree(b, b.x, b.z)) {
        b.x = moveDrag.x0; b.z = moveDrag.z0;
        UI.toast('这里放不下', 'bad', 900);
      } else {
        game.world = P.makeWorld(game.balls);
        P.resetKinematics(b);
        game.onEvent({ type: 'state' });
      }
      moveDrag = null;
      return;
    }

    /* 瞄准结束：松手什么都不做（绝不自动出杆） */
    if (aimDrag && aimDrag.id === e.pointerId) aimDrag = null;
  }

  function previewPlace(cx, cy) {
    var pt = view.pickCloth(cx, cy, getRect());
    if (pt) view.showGhostCue(pt.x, pt.z, game.cueSpotFree(pt.x, pt.z));
  }

  function commitPlace(cx, cy) {
    var pt = view.pickCloth(cx, cy, getRect());
    view.showGhostCue(null);
    if (!pt) return;
    if (game.placeCueBall(pt.x, pt.z)) {
      UI.placing(false);
      UI.toast('白球已摆好', 'good', 900);
      camCue.x = game.cue.x; camCue.z = game.cue.z;
      syncCam(true);
    } else {
      UI.toast('这里摆不下白球', 'bad', 900);
    }
  }

  function spotFree(moving, x, z) {
    if (Math.abs(x) > P.A - P.R * 1.02 || Math.abs(z) > P.B - P.R * 1.02) return false;
    for (var i = 0; i < game.balls.length; i++) {
      var b = game.balls[i];
      if (b === moving || !b.active) continue;
      if (Math.hypot(x - b.x, z - b.z) < 2 * P.R + 0.001) return false;
    }
    return true;
  }

  function moveBallTo(ball, x, z) {
    x = Math.max(-P.A + P.R, Math.min(P.A - P.R, x));
    z = Math.max(-P.B + P.R, Math.min(P.B - P.R, z));
    if (!spotFree(ball, x, z)) return false;
    ball.x = x; ball.z = z;
    if (ball.number === 0) { camCue.x = x; camCue.z = z; }
    return true;
  }

  cv.addEventListener('pointerdown', onDown, { passive: false });
  cv.addEventListener('pointermove', onMove, { passive: false });
  cv.addEventListener('pointerup', onUp, { passive: false });
  cv.addEventListener('pointercancel', onUp, { passive: false });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  cv.addEventListener('wheel', function (e) {
    e.preventDefault();
    view.zoom(e.deltaY > 0 ? 1.08 : 0.93);
  }, { passive: false });

  /* 键盘（桌面调试用） */
  window.addEventListener('keydown', function (e) {
    if (UI.isOverlayOpen()) return;
    if (e.key === 'ArrowLeft') { game.aimAngle -= 0.02; clearTarget(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { game.aimAngle += 0.02; clearTarget(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { setPower(Math.min(1, power + 0.06)); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { setPower(Math.max(0, power - 0.06)); e.preventDefault(); }
    else if (e.key === ' ') { api.shootNow(Math.max(0.35, power)); e.preventDefault(); }
    else if (e.key === 'v' || e.key === 'V') api.toggleCam();
    else if (e.key === 'a' || e.key === 'A') api.cycleAssist();
    else if (e.key === 'z' || e.key === 'Z') api.undo();
    else if (e.key === 'Escape') UI.showMenu();
  });

  /* ---------------- 尺寸 ---------------- */
  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    view.resize(w, h);
    getRect();
    syncCam(true);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', function () { setTimeout(onResize, 250); });

  /* ---------------- 主循环 ---------------- */
  var last = 0;
  var fpsAcc = 0, fpsN = 0, lowQ = false;
  function frame(ts) {
    rAF = requestAnimationFrame(frame);
    var dt = last ? (ts - last) / 1000 : 1 / 60;
    last = ts;
    if (!(dt > 0.0004)) dt = 1 / 60;
    if (dt > 0.2) dt = 0.2;

    game.update(dt);
    view.syncBalls(game.balls, dt);

    var aiming = (game.phase === 'aim' && !game.over);
    var dirX = Math.cos(game.aimAngle), dirZ = Math.sin(game.aimAngle);

    /* 相机跟随点：只在可以瞄准时更新，滚动期间冻结，避免镜头乱甩 */
    if (game.phase === 'aim' || game.phase === 'placing') {
      camCue.x = game.cue.x; camCue.z = game.cue.z;
    }

    /* 目标球高亮跟随（球会滚） */
    if (targetBall && targetBall.active) view.setFocusBall(targetBall.x, targetBall.z);
    else if (targetBall && !targetBall.active) clearTarget();

    /* 球杆 */
    if (shotFx > 0) {
      shotFx -= dt;
      if (shotCue) view.setCue(true, shotCue, shotCue.dx, shotCue.dz, -shotCue.pull * 0.5);
    } else if (aiming && game.isHumanTurn()) {
      view.setCue(true, game.cue, dirX, dirZ, power * 0.075 + 0.004);
    } else if (aiming) {
      view.setCue(true, game.cue, dirX, dirZ, 0.004);
    } else {
      view.setCue(false);
    }

    /* 辅助线 */
    if (aiming && game.assist > 0) {
      var pred = game.prediction();
      if (pred && !UI.posLine) pred.tangentPath = null;
      view.drawAim(pred);
    } else {
      view.drawAim(null);
    }

    /* 摆球提示 */
    if (game.phase === 'placing' && game.isHumanTurn()) UI.placing(true);
    else { UI.placing(false); view.showGhostCue(null); }

    /* 掉帧监测：连续 2 秒平均低于 34fps 就降画质（老旧机型兜底） */
    if (!lowQ) {
      fpsAcc += dt; fpsN++;
      if (fpsN >= 60) {
        var avg = fpsAcc / fpsN;
        if (avg > 1 / 34) { lowQ = true; view.setQuality(true); }
        fpsAcc = 0; fpsN = 0;
      }
    }

    view.updateCamera(dt, camCue, dirX, dirZ);
    view.render();
    UI.update(dt);
  }

  onResize();
  /* 首屏：整桌视角，让开始界面背后有台面 */
  view.setMode('table', game.cue, 1, 0);
  cam3d = false;
  UI.setCamOn(false);
  requestAnimationFrame(frame);
})(typeof globalThis !== 'undefined' ? globalThis : this);
