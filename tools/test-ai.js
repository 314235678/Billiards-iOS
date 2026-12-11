/* AI 对战自测：headless 跑完整 8 球对局（node tools/test-ai.js [局数] [难度]） */
const fs = require('fs');
const path = require('path');
const load = f => eval(fs.readFileSync(path.join(__dirname, '../src/', f), 'utf8'));
load('physics.js'); load('predict.js'); load('game.js'); load('ai.js');

const G = globalThis.BL.Game;
const AI = globalThis.BL.AI;

const N = parseInt(process.argv[2] || '6', 10);
const LEVEL = process.argv[3] || 'normal';

let wins = [0, 0], totalShots = 0, totalSimMs = 0, aiDecisions = 0, fouls = 0, pots = [0, 0];

for (let g = 0; g < N; g++) {
  const game = new G({ aiLevel: LEVEL, onEvent: () => {} });
  game.players.forEach(p => p.isAI = false);
  game.reset("match");
  game.players.forEach(p => p.isAI = false);
  game.aiLevel = LEVEL;
  let guard = 0;
  let gamePots = [0, 0];
  while (game.phase !== 'over' && guard++ < 400) {
    if (game.phase === 'placing') {
      const pl = AI.plan(game);
      if (!pl || !pl.place) { console.log('AI 摆球失败'); break; }
      if (!game.placeCueBall(pl.place.x, pl.place.z)) {
        if (!game.placeCueBall(-1.0, 0)) { console.log('摆球失败'); break; }
      }
      continue;
    }
    if (game.phase !== 'aim') break;
    const t0 = Date.now();
    const plan = AI.plan(game);
    totalSimMs += Date.now() - t0;
    aiDecisions++;
    if (!plan) { console.log('AI 无方案，跳过'); break; }
    if (plan.needPlace) continue;
    game.aimAngle = plan.angle;
    const shooter = game.turn;
    const ok = game.shoot(plan.power, plan.ox, plan.oy);
    if (!ok) { console.log('shoot 被拒绝，phase=' + game.phase); break; }
    totalShots++;
    // 推进到静止
    let it = 0;
    while (game.phase === 'rolling' && it++ < 2000) game.update(1 / 60);
    if (game.lastResult) {
      if (game.lastResult.foul) fouls++;
      gamePots[shooter] += game.lastResult.potted.filter(n => n !== 0).length;
    }
  }
  if (game.phase !== 'over') {
    console.log(`第 ${g + 1} 局未在限定杆数内结束（guard=${guard}）`);
    continue;
  }
  wins[game.winner]++;
  pots[0] += gamePots[0]; pots[1] += gamePots[1];
  console.log(`第 ${g + 1} 局：胜者=玩家${game.winner + 1}  总杆数=${game.stats.shots}  进球 0号位=${gamePots[0]} 1号位=${gamePots[1]}  分组=${game.players.map(p => p.group)}`);
}

console.log('\n=== 汇总 ===');
console.log(`对局数 ${N}，胜场 ${wins}，平均杆数 ${(totalShots / N).toFixed(1)}，犯规 ${fouls}`);
console.log(`AI 决策 ${aiDecisions} 次，平均 ${(totalSimMs / aiDecisions).toFixed(1)} ms/次`);
