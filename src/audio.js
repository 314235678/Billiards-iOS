/* =========================================================================
 * 音效：全部用 WebAudio 现场合成（无音频文件，离线可跑）
 * ========================================================================= */
(function (root) {
  'use strict';

  function Audio() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.enabled = true;
    this.recent = 0;
    this.lastT = 0;
  }

  Audio.prototype.ensure = function () {
    if (this.ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.6;
      this.master.connect(this.ctx.destination);
      // 白噪声缓冲（击球/落袋的「嚓」）
      var n = Math.floor(this.ctx.sampleRate * 0.35);
      var buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    } catch (e) { return false; }
    return true;
  };

  Audio.prototype.resume = function () {
    if (!this.ensure()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  };

  Audio.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (this.master) this.master.gain.value = on ? 0.6 : 0;
  };

  Audio.prototype._noiseHit = function (freq, q, dur, vol, type) {
    var c = this.ctx, t = c.currentTime;
    var src = c.createBufferSource(); src.buffer = this.noise;
    var bp = c.createBiquadFilter();
    bp.type = type || 'bandpass';
    bp.frequency.value = freq; bp.Q.value = q || 1;
    var g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  };

  Audio.prototype._tone = function (f0, f1, dur, vol, type) {
    var c = this.ctx, t = c.currentTime;
    var o = c.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  };

  Audio.prototype.hit = function (type, speed, x, z) {
    if (!this.enabled || !this.ensure()) return;
    var now = this.ctx.currentTime;
    if (now - this.lastT < 0.012) return;     // 聚簇碰撞时限制声音数量
    this.lastT = now;
    var v = Math.max(0.05, Math.min(1, speed / 3.2));
    if (type === 'ball') {
      this._noiseHit(2400 + Math.random() * 900, 1.4, 0.035, 0.35 * v);
      this._tone(1300 + Math.random() * 500, 820, 0.055, 0.28 * v, 'triangle');
    } else if (type === 'cushion') {
      this._noiseHit(420, 0.8, 0.055, 0.22 * v, 'lowpass');
      this._tone(150, 95, 0.09, 0.26 * v, 'sine');
    } else if (type === 'pocket') {
      this._noiseHit(900, 0.6, 0.28, 0.3, 'lowpass');
      this._tone(320, 90, 0.32, 0.26, 'sine');
    }
  };

  Audio.prototype.shoot = function (power) {
    if (!this.enabled || !this.ensure()) return;
    var v = 0.2 + power * 0.5;
    this._noiseHit(1500, 0.9, 0.05, 0.28 * v);
    this._tone(420, 260, 0.06, 0.22 * v, 'triangle');
  };

  Audio.prototype.foul = function () {
    if (!this.enabled || !this.ensure()) return;
    this._tone(240, 150, 0.22, 0.2, 'sine');
  };

  Audio.prototype.win = function (ok) {
    if (!this.enabled || !this.ensure()) return;
    var c = this.ctx, t = c.currentTime;
    var notes = ok ? [523, 659, 784, 1046] : [400, 330, 262];
    for (var i = 0; i < notes.length; i++) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.value = notes[i];
      g.gain.setValueAtTime(0.0001, t + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.11 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.11 + 0.3);
      o.connect(g); g.connect(this.master);
      o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.34);
    }
  };

  root.BL = root.BL || {};
  root.BL.Audio = Audio;
})(typeof globalThis !== 'undefined' ? globalThis : this);
