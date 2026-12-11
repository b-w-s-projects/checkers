/* Measures each computer level against two stand-in players. Run: node tools/tune_levels.js ['{"medium":{...}}']
 * casual  = doesn't give pieces away 70% of the time, otherwise random.
 * careful = never gives pieces away, looks 2 moves ahead, slips 40%.
 * Reports the stand-in's score (win = 1, draw = ½). Targets for careful: ~98 / 88 / 58 / 28 / 1 %. N=200 for final numbers. */
const F = require('../logic.js');
F.SKILL.casual  = { safe: 0.7, depth: 0, slip: 1 };
F.SKILL.careful = { safe: 1, depth: 2, slip: 0.4 };
if (process.argv[2]) Object.assign(F.SKILL, JSON.parse(process.argv[2]));
const pl = (L) => (b, me) => F.aiMove(b, me, L);
function game(pR, pW, start) {
  const s = F.newSession({}); s.turn = s.starter = start;
  while (!s.result) F.play(s, (s.turn === 'R' ? pR : pW)(s.board, s.turn));
  return s.result.mark;
}
function pct(a, b, n) {
  let w = 0, d = 0;
  for (let g = 0; g < n; g++) { const r = game(a, b, g % 2 ? 'W' : 'R'); if (r === 'R') w++; else if (r === 'draw') d++; }
  return `${String(Math.round(100 * (w + d / 2) / n)).padStart(3)}% (${Math.round(100 * d / n)}% draws)`;
}
const N = +process.env.N || 200;
const only = process.env.ONLY ? process.env.ONLY.split(',') : F.LEVELS;
for (const L of only) {
  const t = Date.now();
  console.log(L.padEnd(9), 'casual', pct(pl('casual'), pl(L), N), '| careful', pct(pl('careful'), pl(L), N), `(${Date.now() - t}ms)`);
}
