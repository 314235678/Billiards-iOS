/* 8 球规则单测（node tools/test-rules.js） */
const fs = require('fs');
const path = require('path');
const load = f => eval(fs.readFileSync(path.join(__dirname, '../src/', f), 'utf8'));
load('physics.js'); load('predict.js'); load('game.js');
const G = globalThis.BL.Game;
const P = globalThis.BL.Physics;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function mk(over) {
  const g = new G({ onEvent: () => {} });
  g.mode = 'match';
  g.turn = 0;
  g.breakDone = true;
  g.players[0].group = null;
  g.players[1].group = null;
  g.ballInHand = false;
  Object.assign(g, over || {});
  return g;
}

function shot(g, ev, meta) {
  g.shotEvents = Object.assign({ firstHit: null, potted: [], scratch: false, cushions: 0, cueRail: false, railAfterHit: false, ballHits: 0 }, ev);
  g.shotMeta = Object.assign({ group: g.players[g.turn].group, open: !g.players[g.turn].group, myRemaining: 0, isBreak: false, turn: g.turn }, meta || {});
  return g.resolveShot();
}

/* 1. 开放台面：打进 3 号 → 定组为全色，继续打 */
{
  const g = mk();
  const r = shot(g, { firstHit: 3, potted: [3], cushions: 1 });
  ok('开放台面按首颗进球分组', g.players[0].group === 'solid' && g.players[1].group === 'stripe', JSON.stringify(g.players.map(p => p.group)));
  ok('进球后继续自己的回合', r.continueTurn === true && g.turn === 0);
  ok('没有犯规', r.foul === false);
}

/* 2. 白球落袋 → 犯规 + 换人 + 自由球 */
{
  const g = mk();
  g.players[0].group = 'solid'; g.players[1].group = 'stripe';
  const r = shot(g, { firstHit: 1, potted: [1, 0], scratch: true, cushions: 1 }, { myRemaining: 7 });
  ok('白球落袋算犯规', r.foul === true && r.reason === '白球落袋');
  ok('白球落袋后换人', g.turn === 1);
  ok('犯规后对手获得自由球', g.ballInHand === true && g.phase === 'placing');
  ok('白球被重新摆回', g.cue.active === true && g.cue.pocketed === false);
}

/* 3. 空杆 */
{
  const g = mk();
  g.players[0].group = 'solid'; g.players[1].group = 'stripe';
  const r = shot(g, { firstHit: null, potted: [], cushions: 0 }, { myRemaining: 7 });
  ok('空杆算犯规', r.foul === true && r.reason.indexOf('空杆') >= 0);
}

/* 4. 先碰对方的球 */
{
  const g = mk();
  g.players[0].group = 'solid'; g.players[1].group = 'stripe';
  const r = shot(g, { firstHit: 10, potted: [], cushions: 1 }, { myRemaining: 7 });
  ok('先碰对方球算犯规', r.foul === true && r.reason.indexOf('对方') >= 0);
}

/* 5. 提前打进 8 号 = 输 */
{
  const g = mk();
  g.players[0].group = 'solid'; g.players[1].group = 'stripe';
  const r = shot(g, { firstHit: 1, potted: [1, 8], cushions: 1 }, { myRemaining: 5 });
  ok('提前进 8 号判负', r.lose === true && r.win === false);
  ok('结束后 phase=over', g.phase === 'over' && g.winner === 1);
}

/* 6. 清台后进 8 号 = 赢 */
{
  const g = mk();
  g.players[0].group = 'solid'; g.players[1].group = 'stripe';
  // 把全色球都拿掉，只剩 8
  g.balls.forEach(b => { if (b.number >= 1 && b.number <= 7) { b.active = false; b.pocketed = true; } });
  const r = shot(g, { firstHit: 8, potted: [8], cushions: 1 }, { myRemaining: 0 });
  ok('清台后进 8 号判胜', r.win === true && g.winner === 0);
}

/* 7. 开放台面先碰 8 号 = 犯规 */
{
  const g = mk();
  const r = shot(g, { firstHit: 8, potted: [], cushions: 1 });
  ok('开放台面先碰 8 号犯规', r.foul === true);
}

/* 8. 进了自己的球但同时犯规 → 不继续、换人 */
{
  const g = mk();
  g.players[0].group = 'solid'; g.players[1].group = 'stripe';
  const r = shot(g, { firstHit: 10, potted: [1], cushions: 1 }, { myRemaining: 6 });
  ok('犯规时进球也不继续', r.foul === true && g.turn === 1);
}

/* 9. 开球进球继续 */
{
  const g = mk();
  const r = shot(g, { firstHit: 1, potted: [5], cushions: 2 }, { isBreak: true, open: true });
  ok('开球进球可以继续', r.continueTurn === true && g.turn === 0);
}

/* 10. 练习模式：白球落袋自动摆回，不换人 */
{
  const g = new G({ onEvent: () => {} });
  g.reset('practice');
  g.shotEvents = { firstHit: 1, potted: [0, 4], scratch: true, cushions: 1, cueRail: false, railAfterHit: false, ballHits: 3 };
  g.shotMeta = { group: null, open: true, myRemaining: 0, isBreak: false, turn: 0 };
  const r = g.resolveShot();
  ok('练习模式白球落袋自动摆回', g.cue.active === true && g.phase === 'aim');
  ok('练习模式不换人', g.turn === 0);
  ok('练习模式统计进球数', g.stats.pot === 1, 'pot=' + g.stats.pot);
}

/* 11. 摆球合法性 */
{
  const g = mk();
  g.phase = 'placing'; g.ballInHand = true;
  ok('袋口不能摆球', g.placeCueBall(P.A, P.B) === false);
  ok('球堆里不能摆球', g.placeCueBall(g.balls[5].x, g.balls[5].z) === false);
  ok('台外不能摆球', g.placeCueBall(5, 5) === false);
  ok('空位可以摆球', g.placeCueBall(-0.4, 0.2) === true && g.phase === 'aim');
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
if (fail) process.exitCode = 1;
