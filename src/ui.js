/* =========================================================================
 * 界面层：HUD / 菜单 / 杆法盘 / 力度条
 * ========================================================================= */
(function (root) {
  'use strict';
  var P = root.BL.Physics;

  function $(id) { return document.getElementById(id); }
  function colorOf(num) {
    var c = P.COLORS[num];
    return '#' + (c === undefined ? 0x888888 : c).toString(16).padStart(6, '0');
  }

  var UI = {
    game: null, view: null, audio: null, app: null,
    toastTimer: 0, hintTimer: 0,
    assistNames: ['关闭', '基础', '完整'],
    levelNames: { easy: '简单', normal: '普通', hard: '困难' },
    power: 0,

    init: function (game, view, audio, app) {
      this.game = game; this.view = view; this.audio = audio; this.app = app;
      var self = this;

      /* ---- 顶栏按钮 ---- */
      $('btnView').addEventListener('click', function () { self.app.cycleView(); });
      $('btnAssist').addEventListener('click', function () { self.app.cycleAssist(); });
      $('btnMenu').addEventListener('click', function () { self.showMenu(); });
      $('btnResume').addEventListener('click', function () { self.hideMenu(); });
      $('btnRestart').addEventListener('click', function () {
        self.hideMenu();
        self.app.restart();
      });

      /* ---- 开始界面 ---- */
      $('btnMatch').addEventListener('click', function () { self.app.startGame('match'); });
      $('btnPractice').addEventListener('click', function () { self.app.startGame('practice'); });

      /* ---- 分段选择 ---- */
      this.bindSeg('segLevel', function (v) { self.app.setLevel(v); });
      this.bindSeg('segLevel2', function (v) { self.app.setLevel(v); });
      this.bindSeg('segAssist', function (v) { self.app.setAssist(+v); });
      this.bindSeg('segAssist2', function (v) { self.app.setAssist(+v); });
      this.bindSeg('segSound', function (v) { self.app.setSound(v === '1'); });
      this.bindSeg('segMode', function (v) {
        self.hideMenu();
        self.app.restart(v);
      });

      /* ---- 杆法盘 ---- */
      var ring = $('spinRing'), dot = $('spinDot');
      var spinActive = false;
      function spinMove(ev) {
        var r = ring.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dx = ev.clientX - cx, dy = ev.clientY - cy;
        var maxR = r.width / 2 * 0.66;
        var d = Math.hypot(dx, dy);
        if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
        dot.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
        // 屏幕向下 = 低杆，向上 = 高杆；左右 = 加塞
        self.app.setSpin(dx / maxR, -dy / maxR);
      }
      ring.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        spinActive = true;
        ring.setPointerCapture(ev.pointerId);
        spinMove(ev);
      });
      ring.addEventListener('pointermove', function (ev) {
        if (spinActive) spinMove(ev);
      });
      ring.addEventListener('pointerup', function () { spinActive = false; });
      ring.addEventListener('pointercancel', function () { spinActive = false; });

      /* ---- 力度条（精确模式：直接拖条 + 松手击球） ---- */
      var track = $('powerTrack');
      var barActive = false;
      function barSet(ev) {
        var r = track.getBoundingClientRect();
        var p = 1 - (ev.clientY - r.top) / r.height;
        self.app.setPowerFromBar(Math.max(0, Math.min(1, p)));
      }
      track.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        barActive = true;
        track.setPointerCapture(ev.pointerId);
        barSet(ev);
      });
      track.addEventListener('pointermove', function (ev) { if (barActive) barSet(ev); });
      track.addEventListener('pointerup', function () {
        if (barActive) { barActive = false; self.app.commitBarShot(); }
      });
      track.addEventListener('pointercancel', function () { barActive = false; });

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

      $('chip1').style.display = practice ? 'none' : '';

      for (var i = 0; i < 2; i++) {
        var p = g.players[i];
        var chip = $('chip' + i);
        if (!chip) continue;
        chip.classList.toggle('active', !practice && !g.over && g.turn === i);
        var grp = $('grp' + i);
        if (practice) {
          grp.textContent = '不限杆数 · 自由进球';
        } else if (g.over) {
          grp.textContent = i === g.winner ? '胜' : '负';
        } else if (!p.group) {
          grp.textContent = '球组待定';
        } else {
          grp.textContent = p.group === 'solid' ? '全色 1-7' : '花色 9-15';
        }
        // 剩余球小圆点
        var box = $('balls' + i);
        box.innerHTML = '';
        if (!practice && p.group) {
          var rem = g.remainingOf(p.group);
          for (var k = 0; k < rem.length; k++) {
            var d = document.createElement('i');
            var n = rem[k];
            if (n >= 9) {
              d.style.background = 'linear-gradient(#f7f5ee 0 20%,' + colorOf(n) + ' 20% 80%,#f7f5ee 80% 100%)';
            } else {
              d.style.background = colorOf(n);
            }
            box.appendChild(d);
          }
          if (rem.length === 0) {
            var e8 = document.createElement('i');
            e8.style.background = '#141414';
            e8.style.border = '1px solid rgba(255,255,255,.4)';
            box.appendChild(e8);
          }
        } else if (!practice && !p.group) {
          box.innerHTML = '<i style="background:#f0c419"></i><i style="background:#5b2c8d"></i><i style="background:#1d7a45"></i>';
        } else if (practice) {
          box.innerHTML = '<i style="background:#2fd08a;border-radius:2px;width:22px"></i>';
        }
      }

      // 顶部回合提示
      var tb = $('turnbar');
      if (practice) {
        tb.innerHTML = '自由练习 · 已进 <b>' + g.stats.pot + '</b> 颗 · 最高连进 <b>' + g.stats.best + '</b>';
      } else if (g.over) {
        tb.innerHTML = g.winner === 0 ? '<b>你赢了</b>' : '<b>电脑赢了</b>';
      } else if (g.phase === 'placing' && g.turn === 1) {
        tb.innerHTML = '电脑摆球中…';
      } else if (g.turn === 0) {
        tb.innerHTML = g.ballInHand ? '<b>你的回合</b> · 自由球' : '<b>你的回合</b>';
      } else {
        tb.innerHTML = '<span class="thinking">电脑的回合 · 思考中</span>';
      }

      // 按钮文字
      $('btnAssist').textContent = '辅助 · ' + this.assistNames[g.assist];
      $('btnView').textContent = '视角 · ' + this.app.viewName();
      $('powerTxt').textContent = Math.round(this.power * 100) + '%';
      $('powerFill').style.height = (this.power * 100) + '%';

      this.setSegs('segLevel', g.aiLevel);
      this.setSegs('segLevel2', g.aiLevel);
      this.setSegs('segAssist', g.assist);
      this.setSegs('segAssist2', g.assist);
      this.setSegs('segMode', g.mode);
      this.setSegs('segSound', this.audio && this.audio.enabled ? 1 : 0);
    },

    setPower: function (p) {
      this.power = p;
      $('powerTxt').textContent = Math.round(p * 100) + '%';
      $('powerFill').style.height = (p * 100) + '%';
    },

    resetSpin: function () {
      $('spinDot').style.transform = 'translate(0px,0px)';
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

    showStart: function () { $('start').classList.add('show'); },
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
