/* =========================================================================
 * 应用控制：输入手势、相机、主循环、AI 排程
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
  var AIM_SENS = 0.0022;          // 每像素旋转弧度
  var VIEW_MODES = ['overview', 'aim', 'top'];
  var VIEW_NAMES = ['全景', '击球', '俯视'];
  var viewIdx = 0;

  /* ---------------- 运行状态 ---------------- */
  var power = 0;
  var spinOx = 0, spinOy = 0;
  var pullPxMax = 140;
  var gAim = null;
  var gCam = null;
  var ptrs = {};
  var aiTimer = null;
  var shotFx = 0;
  var shotCue = null;
  var started = false;

  /* ---------------- 对外 API ---------------- */
  var api = {
    viewName: function () { return VIEW_NAMES[viewIdx]; },
    cycleView: function () {
      viewIdx = (viewIdx + 1) % VIEW_MODES.length;
      view.setMode(VIEW_MODES[viewIdx], game.cue, Math.cos(game.aimAngle), Math.sin(game.aimAngle));
      UI.refresh();
    },
    cycleAssist: function () {
      game.assist = (game.assist + 1) % 3;
      UI.refresh();
      UI.toast('辅助线：' + ['关闭', '基础', '完整'][game.assist], 'gold', 1200);
    },
    setAssist: function (v) {
      game.assist = Math.max(0, Math.min(2, v | 0));
      UI.refresh();
    },
    setLevel: function (v) {
      game.aiLevel = v;
      UI.refresh();
    },
    setSound: function (on) {
      audio.setEnabled(on);
      UI.refresh();
    },
    startGame: function (mode) {
      started = true;
      audio.resume();
      UI.hideStart();
      UI.hideMenu();
      hideOver();
      game.reset(mode);
      viewIdx = 0;
      view.setMode('overview', game.cue, Math.cos(game.aimAngle), Math.sin(game.aimAngle));
      setPower(0);
      spinOx = spinOy = 0;
      UI.resetSpin();
      UI.hint(mode === 'practice'
        ? '自由练习：随便打，白球落袋会自动摆回'
        : '左右拖动瞄准 · 向下拉杆蓄力 · 松手击球');
      UI.refresh();
    },
    restart: function (mode) {
      api.startGame(mode || game.mode);
    },
    setSpin: function (ox, oy) {
      spinOx = ox; spinOy = oy;
    },
    setPowerFromBar: function (p) {
      if (game.phase !== 'aim' || !game.isHumanTurn()) return;
      setPower(p);
    },
    commitBarShot: function () {
      if (power > 0.05) doShoot(power);
      else setPower(0);
    }
  };

  UI.init(game, view, audio, api);
  root.BL.app = api;
  root.BL.game = game;   // 调试/自动测试用
  root.BL.view = view;
  root.BL.debug = { showOver: function (w) { showOver(w); }, hideOver: hideOver };

  /* ---------------- 工具 ---------------- */
  function setPower(p) {
    power = Math.max(0, Math.min(1, p));
    UI.setPower(power);
  }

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
  }

  /* ---------------- 游戏事件 ---------------- */
  function onGameEvent(e) {
    if (!UI.game) return;          // 构造函数里就会触发一次 reset 事件，此时 UI 还没接上
    if (e.type === 'state') {
      UI.refresh();
      scheduleAI();
    } else if (e.type === 'shoot') {
      // 记一杆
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
      scheduleAI();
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
      if (UI.isOverlayOpen()) return;      // 玩家在看菜单，先不动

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
        return;   // 摆放成功会再触发 state → 继续排程出杆
      }

      if (game.phase !== 'aim') return;
      var plan = root.BL.AI.plan(game);
      if (!plan || plan.needPlace) return;
      game.aimAngle = plan.angle;         // 让球杆先转过去，看得见「电脑在瞄准」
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
      '<button id="btnHome"><b>返回主页</b><em>切换模式</em></button>' +
      '</div></div>';
    document.body.appendChild(overEl);
    overEl.querySelector('#btnAgain').addEventListener('click', function () {
      api.startGame(game.mode);
    });
    overEl.querySelector('#btnHome').addEventListener('click', function () {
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
      gAim = null; setPower(0);
      var m = midOfTwo();
      gCam = { mx: m.x, my: m.y, d: m.d };
      return;
    }
    if (n > 2) return;

    if (game.phase === 'placing' && game.isHumanTurn()) {
      tryPlace(e.clientX, e.clientY);
      return;
    }
    if (!game.canShoot() || !game.isHumanTurn()) return;
    if (started) UI.hint('左右拖动瞄准 · 向下拉杆蓄力 · 松手击球');
    gAim = { x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, pull: false };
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

    if (game.phase === 'placing' && game.isHumanTurn()) {
      var pt = view.pickCloth(e.clientX, e.clientY, getRect());
      if (pt) view.showGhostCue(pt.x, pt.z, game.cueSpotFree(pt.x, pt.z));
      return;
    }

    if (!gAim) return;
    var dx = e.clientX - gAim.lx, dy = e.clientY - gAim.ly;
    gAim.lx = e.clientX; gAim.ly = e.clientY;

    if (!gAim.pull && (e.clientY - gAim.y0) > 12) {
      gAim.pull = true;
      gAim.base = gAim.y0;
    }
    if (gAim.pull) {
      var pull = (e.clientY - gAim.base - 12);
      setPower(pull / pullPxMax);
    } else {
      game.aimAngle += dx * AIM_SENS;
      if (game.aimAngle > Math.PI) game.aimAngle -= Math.PI * 2;
      if (game.aimAngle < -Math.PI) game.aimAngle += Math.PI * 2;
    }
  }

  function onUp(e) {
    delete ptrs[e.pointerId];
    if (gCam && Object.keys(ptrs).length < 2) gCam = null;
    if (!gAim) return;
    var wasPull = gAim.pull;
    gAim = null;
    if (wasPull && power > 0.06) doShoot(power);
    else setPower(0);
  }

  function tryPlace(cx, cy) {
    var pt = view.pickCloth(cx, cy, getRect());
    if (!pt) return;
    if (game.placeCueBall(pt.x, pt.z)) {
      view.showGhostCue(null);
      UI.placing(false);
      UI.toast('白球已摆好', 'good', 900);
    } else {
      UI.toast('这里摆不下白球', 'bad', 900);
    }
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
    if (e.key === 'ArrowLeft') { game.aimAngle -= 0.035; e.preventDefault(); }
    else if (e.key === 'ArrowRight') { game.aimAngle += 0.035; e.preventDefault(); }
    else if (e.key === 'ArrowUp') { setPower(Math.min(1, power + 0.06)); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { setPower(Math.max(0, power - 0.06)); e.preventDefault(); }
    else if (e.key === ' ') { if (power > 0.05) doShoot(power); else doShoot(0.45); e.preventDefault(); }
    else if (e.key === 'v' || e.key === 'V') api.cycleView();
    else if (e.key === 'a' || e.key === 'A') api.cycleAssist();
    else if (e.key === 'Escape') UI.showMenu();
  });

  /* ---------------- 尺寸 ---------------- */
  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    view.resize(w, h);
    pullPxMax = Math.max(110, Math.min(190, h * 0.34));
    getRect();
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', function () { setTimeout(onResize, 250); });

  /* ---------------- 主循环 ---------------- */
  var last = 0;
  var fpsAcc = 0, fpsN = 0, lowQ = false;
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = last ? (ts - last) / 1000 : 1 / 60;
    last = ts;
    // 某些环境 rAF 的时间戳会重复（dt=0），此时按 60fps 推进，避免游戏「卡住」
    if (!(dt > 0.0004)) dt = 1 / 60;
    if (dt > 0.2) dt = 0.2;

    game.update(dt);
    view.syncBalls(game.balls, dt);

    var dirX = Math.cos(game.aimAngle), dirZ = Math.sin(game.aimAngle);
    var aiming = (game.phase === 'aim' && !game.over);

    // 球杆
    if (shotFx > 0) {
      shotFx -= dt;
      if (shotCue) {
        view.setCue(true, shotCue, shotCue.dx, shotCue.dz, -shotCue.pull * 0.5);
      }
    } else if (aiming) {
      view.setCue(true, game.cue, dirX, dirZ, power * 0.075 + 0.004);
    } else {
      view.setCue(false);
    }

    // 辅助线
    if (aiming && game.assist > 0) {
      view.drawAim(game.prediction());
    } else {
      view.drawAim(null);
    }

    // 摆球提示
    if (game.phase === 'placing' && game.isHumanTurn()) {
      UI.placing(true);
    } else {
      UI.placing(false);
      view.showGhostCue(null);
    }

    // 掉帧监测：连续 2 秒平均低于 34fps 就降画质（老旧机型兜底）
    if (!lowQ) {
      fpsAcc += dt; fpsN++;
      if (fpsN >= 60) {
        var avg = fpsAcc / fpsN;
        if (avg > 1 / 34) { lowQ = true; view.setQuality(true); }
        fpsAcc = 0; fpsN = 0;
      }
    }

    view.updateCamera(dt, game.cue, dirX, dirZ);
    view.render();
    UI.update(dt);
  }

  onResize();
  requestAnimationFrame(frame);

  /* 首屏就让相机有个缓慢的推近，显得有生气 */
  view.setMode('overview', game.cue, 1, 0);
})(typeof globalThis !== 'undefined' ? globalThis : this);
