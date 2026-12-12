/* =========================================================================
 * 界面层：顶栏工具 / 状态 / 功能卡 / 蓄力杆 / 杆法盘 / 微调条
 * 这里只管「控件 ↔ 数据」，具体规则在 ui -> app 的回调里
 * ========================================================================= */
(function (root) {
  'use strict';
  var P = root.BL.Physics;

  function $(id) { return document.getElementById(id); }
  function colorOf(num) {
    var c = P.COLORS[num];
    return '#' + (c === undefined ? 0x888888 : c).toString(16).padStart(6, '0');
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  var UI = {
    game: null, view: null, audio: null, app: null,
    toastTimer: 0,
    assistNames: ['关闭', '基础', '完整'],
    levelNames: { easy: '简单', normal: '普通', hard: '困难' },
    power: 0,
    hudOff: false,
    posLine: true,

    init: function (game, view, audio, app) {
      this.game = game; this.view = view; this.audio = audio; this.app = app;
      var self = this;

      /* ---------- 顶栏 ---------- */
      $('btnMove').addEventListener('click', function () { self.app.toggleMove(); });
      $('btnAimLine').addEventListener('click', function () { self.app.cycleAssist(); });
      $('btnReset').addEventListener('click', function () { self.app.restart(); });
      $('btnDrill').addEventListener('click', function () { self.app.nextDrill(); });
      $('btnCam').addEventListener('click', function () { self.app.toggleCam(); });
      $('btnMenu').addEventListener('click', function () { self.showMenu(); });
      $('btnResume').addEventListener('click', function () { self.hideMenu(); });
      $('btnHome').addEventListener('click', function () { self.hideMenu(); self.showStart(); });
      $('btnRestart').addEventListener('click', function () { self.hideMenu(); self.app.restart(); });

      /* ---------- 开始界面 ---------- */
      $('btnMatch').addEventListener('click', function () { self.app.startGame('match'); });
      $('btnPractice').addEventListener('click', function () { self.app.startGame('practice'); });

      /* ---------- 分段选择 ---------- */
      this.bindSeg('segLevel', function (v) { self.app.setLevel(v); });
      this.bindSeg('segLevel2', function (v) { self.app.setLevel(v); });
      this.bindSeg('segAssist', function (v) { self.app.setAssist(+v); });
      this.bindSeg('segAssist2', function (v) { self.app.setAssist(+v); });
      this.bindSeg('segSound', function (v) { self.app.setSound(v === '1'); });
      this.bindSeg('segMode', function (v) { self.hideMenu(); self.app.restart(v); });

      /* ---------- 左下功能卡 ---------- */
      $('cardPos').addEventListener('click', function () { self.togglePosLine(); });
      $('cardUndo').addEventListener('click', function () { self.app.undo(); });
      $('cardHide').addEventListener('click', function () { self.toggleHud(); });

      /* ---------- 右下杆法盘 ---------- */
      var ring = $('spinRing'), dot = $('spinDot'), cross = $('spinCross');
      var spinActive = false;
      function spinMove(ev) {
        var r = ring.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dx = ev.clientX - cx, dy = ev.clientY - cy;
        var maxR = r.width / 2 * 0.62;
        var d = Math.hypot(dx, dy);
        if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
        dot.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
        cross.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + (-dy.toFixed(1) - 14) + 'px)';
        // 屏幕上=高杆，下=低杆，左右=加塞
        self.app.setSpin(dx / maxR, -dy / maxR);
      }
      ring.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        spinActive = true;
        try { ring.setPointerCapture(ev.pointerId); } catch (e) {}
        spinMove(ev);
      });
      ring.addEventListener('pointermove', function (ev) { if (spinActive) spinMove(ev); });
      ring.addEventListener('pointerup', function () { spinActive = false; });
      ring.addEventListener('pointercancel', function () { spinActive = false; });

      /* ---------- 右侧拉杆蓄力 ---------- */
      var hit = $('powerTrack');
      var charging = false, chargeY = 0, chargeMax = 120, chargeAcc = 0, chargeId = -1;
      function chargeTo(ev) {
        var dy = ev.clientY - chargeY;
        // 同一帧里跳 150px 以上的，都是浏览器补发的假事件（实测无头浏览器会来一发），
        // 直接丢掉，否则好不容易拉起来的力度会被它一下清空
        if (Math.abs(dy) > 150) { chargeY = ev.clientY; return; }
        chargeY = ev.clientY;
        chargeAcc = clamp(chargeAcc + dy, 0, chargeMax);
        self.app.setPowerFromDrag(chargeAcc / chargeMax);
      }
      hit.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        if (!self.app.canCharge()) return;
        charging = true;
        chargeId = ev.pointerId;
        chargeY = ev.clientY;
        chargeAcc = 0;
        chargeMax = Math.max(90, Math.min(240, $('power').querySelector('.pill').offsetHeight * 0.86));
        try { hit.setPointerCapture(ev.pointerId); } catch (e) {}
        $('power').classList.add('hot');
        self.app.setPowerFromDrag(0);
      });
      hit.addEventListener('pointermove', function (ev) {
        if (!charging || ev.pointerId !== chargeId) return;
        chargeTo(ev);
      });
      hit.addEventListener('pointerup', function (ev) {
        if (!charging || ev.pointerId !== chargeId) return;
        charging = false;
        chargeId = -1;
        $('power').classList.remove('hot');
        self.app.commitShot();
      });
      hit.addEventListener('pointercancel', function () {
        if (!charging) return;
        charging = false;
        chargeId = -1;
        $('power').classList.remove('hot');
        self.app.cancelCharge();
      });

      /* ---------- 底部微调条 ---------- */
      var fineTrack = $('fineTrack'), fineMk = $('fineMk');
      var fineDrag = false, fineX = 0, fineMax = 60, fineAcc = 0;
      function buildFineTicks() {
        var box = $('fineTicks');
        box.innerHTML = '';
        for (var i = 0; i < 21; i++) {
          var t = document.createElement('i');
          if (i % 5 === 0) t.className = 'big';
          box.appendChild(t);
        }
      }
      buildFineTicks();
      fineTrack.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        if (!self.app.canAim()) return;
        fineDrag = true; fineX = ev.clientX; fineAcc = 0;
        fineMax = fineTrack.getBoundingClientRect().width * 0.42;
        try { fineTrack.setPointerCapture(ev.pointerId); } catch (e) {}
      });
      fineTrack.addEventListener('pointermove', function (ev) {
        if (!fineDrag) return;
        var dx = ev.clientX - fineX;
        fineX = ev.clientX;
        fineAcc = clamp(fineAcc + dx, -fineMax, fineMax);
        fineMk.style.transform = 'translateX(' + fineAcc.toFixed(1) + 'px)';
        self.app.fineAim(dx * 0.00035);
      });
      function endFine() {
        if (!fineDrag) return;
        fineDrag = false; fineAcc = 0;
        fineMk.style.transition = 'transform .18s ease-out';
        fineMk.style.transform = 'translateX(0px)';
        setTimeout(function () { fineMk.style.transition = ''; }, 200);
      }
      fineTrack.addEventListener('pointerup', endFine);
      fineTrack.addEventListener('pointercancel', endFine);

      this.refresh();
    },

    bindSeg: function (id, cb) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('click', function (ev) {
        var b = ev.target.closest('button');
        if (!b || !b.dataset.v) return;
        var v = b.dataset.v;
        Array.prototype.forEach.call(el.querySelectorAll('button'), function (x) {
          x.classList.toggle('on', x === b);
        });
        cb(v);
      });
    },

    setSegs: function (id, val) {
      var el = $(id);
      if (!el) return;
      Array.prototype.forEach.call(el.querySelectorAll('button'), function (x) {
        x.classList.toggle('on', x.dataset.v === String(val));
      });
    },

    /* ---------------- 刷新 HUD ---------------- */
    refresh: function () {
      var g = this.game;
      var practice = g.mode === 'practice';

      $('pl1').style.display = practice ? 'none' : '';

      for (var i = 0; i < 2; i++) {
        var p = g.players[i];
        var pl = $('pl' + i);
        if (!pl) continue;
        pl.classList.toggle('active', !practice && !g.over && g.turn === i);
        var grp = $('grp' + i);
        if (practice) {
          grp.textContent = '练习';
        } else if (g.over) {
          grp.textContent = i === g.winner ? '胜' : '负';
        } else if (!p.group) {
          grp.textContent = '待定';
        } else {
          grp.textContent = p.group === 'solid' ? '全色' : '花色';
        }
        var box = $('balls' + i);
        box.innerHTML = '';
        if (!practice && p.group) {
          var rem = g.remainingOf(p.group);
          for (var k = 0; k < rem.length; k++) {
            var d = document.createElement('i');
            var n = rem[k];
            if (n >= 9) {
              d.style.background = 'linear-gradient(#f7f5ee 0 22%,' + colorOf(n) + ' 22% 78%,#f7f5ee 78% 100%)';
            } else {
              d.style.background = colorOf(n);
            }
            box.appendChild(d);
          }
          if (rem.length === 0) {
            var e8 = document.createElement('i');
            e8.style.background = '#141414';
            e8.style.border = '1px solid rgba(255,255,255,.5)';
            box.appendChild(e8);
          }
        } else if (!practice && !p.group) {
          box.innerHTML = '<i style="background:#f0c419"></i><i style="background:#5b2c8d"></i><i style="background:#1d7a45"></i>';
        }
      }

      // 回合提示
      var tb = $('turnbar');
      if (practice) {
        var dn = root.BL.DRILLS && g.drill != null ? root.BL.DRILLS[g.drill].name : '自由练习';
        tb.innerHTML = dn + ' · 已进 <b>' + g.stats.pot + '</b> 颗';
      } else if (g.over) {
        tb.innerHTML = g.winner === 0 ? '<b>你赢了</b>' : '<b>电脑赢了</b>';
      } else if (g.phase === 'placing' && g.turn === 1) {
        tb.innerHTML = '电脑摆球中…';
      } else if (g.turn === 0) {
        tb.innerHTML = g.ballInHand ? '<b>你的回合</b> · 自由球' : '<b>你的回合</b>';
      } else {
        tb.innerHTML = '<span class="thinking">电脑的回合 · 思考中</span>';
      }

      // 顶栏状态
      $('btnAimLine').classList.toggle('on', g.assist > 0);
      $('btnAimLine').querySelector('.dot').classList.toggle('g', g.assist >= 2);
      $('btnDrill').classList.toggle('on', practice);

      // 功能卡
      $('cardPos').classList.toggle('on', this.posLine);
      $('cardPos').classList.toggle('off', !this.posLine);
      $('cardUndo').classList.toggle('off', !g.canUndo());

      $('powerTxt').textContent = Math.round(this.power * 100) + '';
      $('powerFill').style.height = (this.power * 100) + '%';
      $('powerStick').style.transform = 'translateX(-50%) translateY(' + (this.power * 26).toFixed(1) + 'px)';

      this.setSegs('segLevel', g.aiLevel);
      this.setSegs('segLevel2', g.aiLevel);
      this.setSegs('segAssist', g.assist);
      this.setSegs('segAssist2', g.assist);
      this.setSegs('segMode', g.mode);
      this.setSegs('segSound', this.audio && this.audio.enabled ? 1 : 0);
    },

    setPower: function (p) {
      this.power = p;
      $('powerTxt').textContent = Math.round(p * 100) + '';
      $('powerFill').style.height = (p * 100) + '%';
      $('powerStick').style.transform = 'translateX(-50%) translateY(' + (p * 26).toFixed(1) + 'px)';
    },

    resetSpin: function () {
      $('spinDot').style.transform = 'translate(0px,0px)';
      $('spinCross').style.transform = 'translate(0px,-14px)';
    },

    togglePosLine: function () {
      this.posLine = !this.posLine;
      this.refresh();
    },

    toggleHud: function () {
      this.hudOff = !this.hudOff;
      document.body.classList.toggle('hud-off', this.hudOff);
      this.toast(this.hudOff ? '已隐藏界面（点显隐恢复）' : '界面已恢复', '', 1000);
    },

    setMoveOn: function (on) {
      $('btnMove').classList.toggle('on', !!on);
    },

    setCamOn: function (is3d) {
      var b = $('btnCam');
      b.classList.toggle('on', !!is3d);
      b.querySelector('em').textContent = is3d ? '3D' : '俯视';
    },

    toast: function (text, tone, ms) {
      var el = $('toast');
      el.textContent = text;
      el.className = 'show' + (tone ? ' ' + tone : '');
      this.toastTimer = (ms || 1900) / 1000;
    },

    update: function (dt) {
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) $('toast').className = '';
      }
    },

    showStart: function () { $('start').classList.add('show'); this.refresh(); },
    hideStart: function () { $('start').classList.remove('show'); },
    showMenu: function () { this.refresh(); $('menu').classList.add('show'); },
    hideMenu: function () { $('menu').classList.remove('show'); },
    isOverlayOpen: function () {
      return $('start').classList.contains('show') || $('menu').classList.contains('show');
    },

    placing: function (on) {
      $('placingTip').classList.toggle('show', !!on);
    },

    hint: function (text) {
      $('hint').textContent = text;
    }
  };

  root.BL.UI = UI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
