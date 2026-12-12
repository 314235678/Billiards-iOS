/* =========================================================================
 * 游戏流程 / 8 球规则 / 状态机
 * ========================================================================= */
(function (root) {
  'use strict';
  var P = root.BL.Physics;

  var POWER_MIN = 0.62, POWER_MAX = 7.45;
  var HEAD_X = -P.A / 2;          // 开球点

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function powerToSpeed(p) { return POWER_MIN + (POWER_MAX - POWER_MIN) * Math.pow(clamp(p, 0, 1), 1.28); }

  function groupOf(num) {
    if (num === 0) return 'cue';
    if (num === 8) return 'eight';
    return num < 8 ? 'solid' : 'stripe';
  }
  var GROUP_CN = { solid: '全色球 1-7', stripe: '花色球 9-15', eight: '8 号球', cue: '白球' };

  function Game(opts) {
    opts = opts || {};
    this.onEvent = opts.onEvent || function () {};
    this.audio = opts.audio || null;
    this.assist = opts.assist == null ? 2 : opts.assist;
    this.aiLevel = opts.aiLevel || 'normal';
    this.reset('match');
  }

  Game.prototype.reset = function (mode, opts) {
    opts = opts || {};
    this.mode = mode || 'match';
    this.balls = opts.balls || P.rackBalls();
    this.world = P.makeWorld(this.balls);
    this.history = [];
    this.cue = this.balls[0];
    this.phase = 'aim';
    this.turn = 0;
    this.breakDone = false;
    this.ballInHand = false;
    this.over = false;
    this.winner = -1;
    this.acc = 0;
    this.shotEvents = null;
    this.shotMeta = null;
    this.lastResult = null;
    this.stats = { pot: 0, streak: 0, shots: 0, best: this.stats ? this.stats.best || 0 : 0 };
    this.aimAngle = 0;
    this.spinOx = 0;
    this.spinOy = 0;
    this.players = [
      { name: '你', group: null, isAI: false },
      { name: '电脑', group: null, isAI: true }
    ];
    if (this.mode === 'practice') { this.turn = 0; }
    this.onEvent({ type: 'reset' });
    this.onEvent({ type: 'state' });
  };

  Game.prototype.aimDir = function () {
    return { x: Math.cos(this.aimAngle), z: Math.sin(this.aimAngle) };
  };

  Game.prototype.activeBalls = function () {
    var out = [];
    for (var i = 0; i < this.balls.length; i++) if (this.balls[i].active) out.push(this.balls[i]);
    return out;
  };

  Game.prototype.remainingOf = function (group) {
    var out = [];
    for (var i = 0; i < this.balls.length; i++) {
      var b = this.balls[i];
      if (b.active && groupOf(b.number) === group) out.push(b.number);
    }
    return out;
  };

  Game.prototype.legalTargets = function (turnIdx) {
    turnIdx = turnIdx == null ? this.turn : turnIdx;
    if (this.mode === 'practice') {
      var all = [];
      for (var i = 0; i < this.balls.length; i++) {
        var b = this.balls[i];
        if (b.active && b.number !== 0) all.push(b.number);
      }
      return all;
    }
    var me = this.players[turnIdx];
    if (!me.group) {
      var any = [];
      for (var j = 0; j < this.balls.length; j++) {
        var q = this.balls[j];
        if (q.active && q.number !== 0 && q.number !== 8) any.push(q.number);
      }
      return any;
    }
    var rem = this.remainingOf(me.group);
    if (rem.length === 0) return [8];
    return rem;
  };

  Game.prototype.isHumanTurn = function () {
    if (this.mode === 'practice') return true;
    return !this.players[this.turn].isAI;
  };

  // 只判断「这一杆合不合规则」；是不是人类在操作由输入层判断
  Game.prototype.canShoot = function () {
    return this.phase === 'aim' && !this.over;
  };

  /* ---------------- 击球 ---------------- */
  Game.prototype.shoot = function (power01, ox, oy) {
    if (!this.canShoot()) return false;
    if (power01 < 0.02) return false;
    this.pushHistory();
    var me = this.players[this.turn];
    this.shotMeta = {
      group: me.group,
      open: !me.group,
      myRemaining: me.group ? this.remainingOf(me.group).length : 0,
      isBreak: !this.breakDone,
      turn: this.turn
    };
    var dir = this.aimDir();
    this.shotEvents = P.newEvents();
    this.shotHitCount = 0;
    P.strike(this.cue, dir.x, dir.z, powerToSpeed(power01), ox || 0, oy || 0);
    this.phase = 'rolling';
    this.acc = 0;
    this.stats.shots++;
    this.lastPower = power01;
    this.onEvent({ type: 'shoot', power: power01, ox: ox || 0, oy: oy || 0, angle: this.aimAngle });
    this.onEvent({ type: 'state' });
    return true;
  };

  /* ---------------- 每帧推进 ---------------- */
  Game.prototype.update = function (dt) {
    if (this.phase !== 'rolling') return;
    var h = 1 / 480;
    this.acc += Math.min(dt, 0.22);
    var iter = 0, self = this;
    var onHit = null;
    if (this.audio) {
      onHit = function (type, speed, x, z) {
        if (self.shotHitCount > 22) return;
        self.shotHitCount++;
        self.audio.hit(type, speed, x, z);
      };
    }
    while (this.acc >= h && iter < 130) {
      P.step(this.world, h, this.shotEvents, onHit);
      this.acc -= h;
      iter++;
    }
    if (iter >= 130) this.acc = 0;
    if (P.allStopped(this.world)) {
      this.acc = 0;
      this.resolveShot();
    }
  };

  /* ---------------- 规则判定 ---------------- */
  Game.prototype.resolveShot = function () {
    var ev = this.shotEvents || P.newEvents();
    var meta = this.shotMeta || { group: null, open: true, myRemaining: 0, isBreak: false, turn: this.turn };
    var potted = ev.potted.slice();
    var cuePotted = potted.indexOf(0) >= 0;
    var potted8 = potted.indexOf(8) >= 0;
    var res = {
      potted: potted, foul: false, reason: '', win: false, lose: false,
      continueTurn: false, switchTurn: false, groupAssigned: null, open: meta.open
    };

    if (this.mode === 'practice') {
      var cnt = 0;
      for (var k = 0; k < potted.length; k++) if (potted[k] !== 0) cnt++;
      this.stats.pot += cnt;
      this.stats.streak = cnt > 0 ? this.stats.streak + cnt : 0;
      if (this.stats.streak > this.stats.best) this.stats.best = this.stats.streak;
      if (cuePotted) {
        this.respotCue(true);
        this.spinOx = 0; this.spinOy = 0;
        res.foul = true; res.reason = '白球落袋，已摆回开球区';
      } else if (cnt > 0) {
        res.reason = cnt === 1 ? '进 1 颗' : '进 ' + cnt + ' 颗';
      } else {
        res.reason = '没进球';
      }
      this.phase = 'aim';
      this.lastResult = res;
      this.onEvent({ type: 'shotEnd', result: res });
      this.onEvent({ type: 'state' });
      return res;
    }

    /* ---- 1. 犯规判定 ---- */
    if (cuePotted) { res.foul = true; res.reason = '白球落袋'; }
    else if (ev.firstHit === null) { res.foul = true; res.reason = '空杆，没碰到任何球'; }
    else if (!meta.open) {
      var fh = ev.firstHit;
      if (meta.myRemaining > 0) {
        if (groupOf(fh) !== meta.group) {
          res.foul = true;
          res.reason = fh === 8 ? '先碰到 8 号球' : '先碰到对方的球（' + fh + ' 号）';
        }
      } else if (fh !== 8) {
        res.foul = true;
        res.reason = '该打 8 号球了，先碰到了 ' + fh + ' 号';
      }
    } else {
      if (ev.firstHit === 8) { res.foul = true; res.reason = '开放台面不能先碰 8 号球'; }
    }

    /* ---- 2. 8 号球 ---- */
    if (potted8) {
      var legal8 = !res.foul && !meta.open && meta.myRemaining === 0;
      if (legal8) { res.win = true; }
      else { res.lose = true; }
    }

    /* ---- 3. 分组 ---- */
    if (meta.open && !res.foul) {
      for (var i = 0; i < potted.length; i++) {
        var n = potted[i];
        if (n === 0 || n === 8) continue;
        var g = groupOf(n);
        this.players[meta.turn].group = g;
        this.players[1 - meta.turn].group = (g === 'solid' ? 'stripe' : 'solid');
        res.groupAssigned = g;
        break;
      }
    }

    /* ---- 4. 是否继续 ---- */
    if (!res.foul && !potted8) {
      var mine = 0;
      var grp = this.players[meta.turn].group;
      for (var j = 0; j < potted.length; j++) {
        var q = potted[j];
        if (q === 0 || q === 8) continue;
        if (!grp || groupOf(q) === grp) mine++;
      }
      if (mine > 0) res.continueTurn = true;
    }

    /* ---- 5. 结束 / 换人 / 摆球 ---- */
    if (res.win || res.lose) {
      this.over = true;
      this.winner = res.win ? meta.turn : 1 - meta.turn;
      this.phase = 'over';
    } else {
      if (res.foul) {
        this.ballInHand = true;
        res.switchTurn = true;
      } else if (!res.continueTurn) {
        res.switchTurn = true;
      }
      if (res.switchTurn) this.turn = 1 - this.turn;

      if (this.ballInHand) {
        this.respotCue(true);
        this.phase = 'placing';
      } else {
        this.phase = 'aim';
      }
      this.spinOx = 0; this.spinOy = 0;
    }

    if (!res.foul && !res.continueTurn && !res.win && !res.lose && potted.length === 0) {
      res.reason = '没进球，换人';
    }
    if (res.foul) this.audio && this.audio.foul && this.audio.foul();

    this.breakDone = true;
    this.lastResult = res;
    this.onEvent({ type: 'shotEnd', result: res });
    this.onEvent({ type: 'state' });
    return res;
  };

  /* ---------------- 摆球 ---------------- */
  Game.prototype.cueSpotFree = function (x, z) {
    if (Math.abs(x) > P.A - P.R - 0.004 || Math.abs(z) > P.B - P.R - 0.004) return false;
    for (var i = 0; i < P.POCKETS.length; i++) {
      var p = P.POCKETS[i];
      if (Math.hypot(x - p.x, z - p.z) < p.r + P.R * 0.7) return false;
    }
    for (var j = 1; j < this.balls.length; j++) {
      var b = this.balls[j];
      if (!b.active) continue;
      if (Math.hypot(x - b.x, z - b.z) < 2 * P.R + 0.0016) return false;
    }
    return true;
  };

  Game.prototype.respotCue = function (atHead) {
    var c = this.cue;
    c.active = true; c.pocketed = false; c.sink = 0; c.sinkPocket = null;
    P.resetKinematics(c);
    var cands = [];
    if (atHead) {
      cands.push([HEAD_X, 0], [HEAD_X, 0.12], [HEAD_X, -0.12], [HEAD_X, 0.24], [HEAD_X, -0.24]);
    }
    cands.push([0, 0], [-0.2, 0], [0.2, 0]);
    for (var i = 0; i < cands.length; i++) {
      if (this.cueSpotFree(cands[i][0], cands[i][1])) {
        c.x = cands[i][0]; c.z = cands[i][1];
        return true;
      }
    }
    // 兜底：网格搜索
    for (var x = -P.A + 0.15; x < P.A - 0.1; x += 0.12) {
      for (var z = -P.B + 0.12; z < P.B - 0.1; z += 0.12) {
        if (this.cueSpotFree(x, z)) { c.x = x; c.z = z; return true; }
      }
    }
    c.x = HEAD_X; c.z = 0;
    return false;
  };

  Game.prototype.placeCueBall = function (x, z) {
    if (this.phase !== 'placing') return false;
    if (!this.cueSpotFree(x, z)) return false;
    this.cue.x = x;
    this.cue.z = z;
    this.cue.active = true;
    this.cue.pocketed = false;
    this.cue.sink = 0;
    P.resetKinematics(this.cue);
    this.ballInHand = false;
    this.phase = 'aim';
    this.onEvent({ type: 'state' });
    return true;
  };

  /* ---------------- 悔球：存档 / 回档 ---------------- */
  Game.prototype.snapshot = function () {
    var bs = [];
    for (var i = 0; i < this.balls.length; i++) {
      var b = this.balls[i];
      bs.push({ x: b.x, z: b.z, active: b.active, pocketed: b.pocketed, sink: b.sink, sp: b.sinkPocket });
    }
    return {
      balls: bs,
      turn: this.turn, phase: this.phase, ballInHand: this.ballInHand,
      over: this.over, winner: this.winner, breakDone: this.breakDone,
      groups: [this.players[0].group, this.players[1].group],
      stats: { pot: this.stats.pot, streak: this.stats.streak, shots: this.stats.shots, best: this.stats.best },
      aimAngle: this.aimAngle
    };
  };

  Game.prototype.pushHistory = function () {
    if (!this.history) this.history = [];
    this.history.push(this.snapshot());
    while (this.history.length > 16) this.history.shift();
  };

  Game.prototype.restore = function (s) {
    for (var i = 0; i < this.balls.length && i < s.balls.length; i++) {
      var b = this.balls[i], q = s.balls[i];
      b.x = q.x; b.z = q.z;
      b.active = q.active; b.pocketed = q.pocketed;
      b.sink = q.sink; b.sinkPocket = q.sp;
      P.resetKinematics(b);
    }
    this.world = P.makeWorld(this.balls);
    this.turn = s.turn;
    this.ballInHand = s.ballInHand;
    this.over = s.over;
    this.winner = s.winner;
    this.breakDone = s.breakDone;
    this.players[0].group = s.groups[0];
    this.players[1].group = s.groups[1];
    this.stats.pot = s.stats.pot;
    this.stats.streak = s.stats.streak;
    this.stats.shots = s.stats.shots;
    this.stats.best = s.stats.best;
    this.aimAngle = s.aimAngle;
    this.phase = s.over ? 'over' : (s.ballInHand ? 'placing' : 'aim');
    this.acc = 0;
    this.shotEvents = null;
    this.onEvent({ type: 'state' });
  };

  Game.prototype.undo = function () {
    if (!this.history || !this.history.length) return false;
    this.restore(this.history.pop());
    return true;
  };

  Game.prototype.canUndo = function () {
    return !!(this.history && this.history.length);
  };

  /* ---------------- 球型练习：预设摆球 ---------------- */
  function onSeg(ax, az, bx, bz, t) {
    return [ax + (bx - ax) * t, az + (bz - az) * t];
  }

  // 指定摆放：spec[num] = [x, z]，没写的球收起来（视为已进袋）
  function buildSet(spec) {
    var out = [];
    for (var n = 0; n <= 15; n++) {
      var p = spec[n];
      var b = P.makeBall(n, p ? p[0] : 0, p ? p[1] : 0);
      if (!p) { b.active = false; b.pocketed = true; b.sink = 1; }
      out.push(b);
    }
    return out;
  }

  var CPX = P.A - P.R * 0.7, CPZ = P.B - P.R * 0.7;   // 右上角袋口附近

  var DRILLS = [
    {
      name: '开球架',
      tip: '标准三角，试一杆开球',
      build: function () { return P.rackBalls(); }
    },
    {
      name: '直线球',
      tip: '白球、目标球、袋口一条线，练直球',
      build: function () {
        var c = [-0.62, -0.28];
        var o = onSeg(c[0], c[1], CPX, CPZ, 0.72);
        var s = {}; s[0] = c; s[1] = o;
        return buildSet(s);
      }
    },
    {
      name: '薄球',
      tip: '目标球贴库，切薄一点打进角袋',
      build: function () {
        var s = {};
        s[0] = [-0.30, -0.34];
        s[3] = [CPX - 0.30, 0.455];
        return buildSet(s);
      }
    },
    {
      name: '贴库球',
      tip: '目标球贴着长库，练低杆控制',
      build: function () {
        var s = {};
        s[0] = [0.10, 0.02];
        s[5] = [0.62, 0.455];
        s[2] = [-0.70, -0.40];
        return buildSet(s);
      }
    },
    {
      name: '清台 5 球',
      tip: '5 颗球随便打，练走位连贯',
      build: function () {
        var s = {};
        s[0] = [-0.72, 0];
        s[1] = [-0.36, -0.22];
        s[2] = [0.05, 0.18];
        s[3] = [0.44, -0.12];
        s[4] = [0.72, 0.30];
        s[5] = [0.86, -0.36];
        return buildSet(s);
      }
    }
  ];

  Game.prototype.startDrill = function (idx) {
    var i = ((idx == null ? 0 : idx) % DRILLS.length + DRILLS.length) % DRILLS.length;
    this.reset('practice', { balls: DRILLS[i].build() });
    this.drill = i;
    return DRILLS[i];
  };

  Game.prototype.aimAtBall = function (b) {
    if (!b || !b.active) return false;
    this.aimAt(b.x, b.z);
    return true;
  };

  Game.prototype.aimAt = function (x, z) {
    var dx = x - this.cue.x, dz = z - this.cue.z;
    if (Math.hypot(dx, dz) < 1e-4) return;
    this.aimAngle = Math.atan2(dz, dx);
  };

  Game.prototype.prediction = function () {
    return root.BL.Predict.path(this.balls, this.cue, Math.cos(this.aimAngle), Math.sin(this.aimAngle), this.assist);
  };

  root.BL.Game = Game;
  root.BL.DRILLS = DRILLS;
  root.BL.powerToSpeed = powerToSpeed;
  root.BL.groupOf = groupOf;
  root.BL.GROUP_CN = GROUP_CN;
})(typeof globalThis !== 'undefined' ? globalThis : this);
