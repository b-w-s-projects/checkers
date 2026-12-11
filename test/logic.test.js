const test = require('node:test');
const assert = require('node:assert');
const F = require('../logic.js');

const sq = (r, c) => r * 8 + c;
const empty = () => Array(64).fill('');
const paths = (moves) => moves.map((m) => m.path.join('-')).sort();
const fixed = (...vals) => { let k = 0; return (n) => vals[k++ % vals.length] % n; };
const mv = (...p) => ({ path: p });

test('starting board: 12 each on dark squares, red at the bottom', () => {
  const b = F.newBoard();
  assert.strictEqual(F.count(b, 'R'), 12);
  assert.strictEqual(F.count(b, 'W'), 12);
  b.forEach((p, i) => { if (p) assert.ok(F.isDark(i)); });
  assert.strictEqual(b[sq(7, 0)], 'r');
  assert.strictEqual(b[sq(0, 1)], 'w');
  assert.strictEqual(b[sq(3, 0)] + b[sq(4, 1)], '');
});

test('opening: red has 7 moves, all forward', () => {
  const m = F.legalMoves(F.newBoard(), 'R');
  assert.strictEqual(m.length, 7);
  for (const x of m) assert.strictEqual((x.path[1] >> 3), 4);
  assert.strictEqual(F.legalMoves(F.newBoard(), 'W').length, 7);
});

test('men move forward only; kings move both ways', () => {
  const b = empty();
  b[sq(4, 3)] = 'r';
  assert.deepStrictEqual(paths(F.legalMoves(b, 'R')), [`${sq(4, 3)}-${sq(3, 2)}`, `${sq(4, 3)}-${sq(3, 4)}`].sort());
  b[sq(4, 3)] = 'R';
  assert.strictEqual(F.legalMoves(b, 'R').length, 4);
  b[sq(4, 3)] = 'w';
  assert.ok(F.legalMoves(b, 'W').every((x) => (x.path[1] >> 3) === 5));
});

test('jumping is required when available', () => {
  const b = empty();
  b[sq(5, 2)] = 'r'; b[sq(4, 3)] = 'w'; b[sq(6, 7)] = 'r';
  const m = F.legalMoves(b, 'R');
  assert.deepStrictEqual(paths(m), [`${sq(5, 2)}-${sq(3, 4)}`]);
  assert.deepStrictEqual(m[0].caps, [sq(4, 3)]);
  const s = F.newSession({}); s.board = b;
  assert.strictEqual(F.play(s, mv(sq(6, 7), sq(5, 6))), null, 'a plain move is refused while a jump exists');
});

test('men cannot jump backward', () => {
  const b = empty();
  b[sq(3, 2)] = 'r'; b[sq(4, 3)] = 'w';
  assert.ok(F.legalMoves(b, 'R').every((x) => !x.caps.length));
  b[sq(3, 2)] = 'R';
  assert.ok(F.legalMoves(b, 'R').some((x) => x.caps.length));
});

test('multi-jumps must be finished, and each branch is offered', () => {
  const b = empty();
  b[sq(7, 0)] = 'r'; b[sq(6, 1)] = 'w'; b[sq(4, 3)] = 'w'; b[sq(4, 1)] = 'w';
  const m = F.legalMoves(b, 'R');
  // 7,0 x 6,1 → 5,2 then either x 4,3 → 3,4 or x 4,1 → 3,0. No stopping at 5,2.
  assert.deepStrictEqual(paths(m), [`${sq(7, 0)}-${sq(5, 2)}-${sq(3, 0)}`, `${sq(7, 0)}-${sq(5, 2)}-${sq(3, 4)}`].sort());
  const s = F.newSession({}); s.board = b;
  assert.strictEqual(F.play(s, mv(sq(7, 0), sq(5, 2))), null, 'stopping halfway is refused');
  const done = F.play(s, mv(sq(7, 0), sq(5, 2), sq(3, 4)));
  assert.deepStrictEqual(done.caps, [sq(6, 1), sq(4, 3)]);
  assert.strictEqual(s.board[sq(6, 1)] + s.board[sq(4, 3)], '');
  assert.strictEqual(s.board[sq(4, 1)], 'w');
});

test('a piece cannot be jumped twice in one move', () => {
  const b = empty();
  b[sq(4, 3)] = 'R'; b[sq(3, 4)] = 'w';
  // King jumps 3,4 to 2,5; could not jump back over the same piece.
  const m = F.legalMoves(b, 'R');
  assert.deepStrictEqual(paths(m), [`${sq(4, 3)}-${sq(2, 5)}`]);
});

test('reaching the far row crowns a king and ends the move', () => {
  const b = empty();
  b[sq(1, 2)] = 'r';
  const s = F.newSession({}); s.board = b; b[sq(7, 7)] = 'w';
  F.play(s, mv(sq(1, 2), sq(0, 1)));
  assert.strictEqual(s.board[sq(0, 1)], 'R');
  // Crowned during a jump: stops even if the new king could jump on.
  const c = empty();
  c[sq(2, 3)] = 'r'; c[sq(1, 4)] = 'w'; c[sq(1, 6)] = 'w';
  const m = F.legalMoves(c, 'R');
  assert.deepStrictEqual(paths(m), [`${sq(2, 3)}-${sq(0, 5)}`]);
  assert.strictEqual(F.applyMove(c, m[0])[sq(0, 5)], 'R');
  // White crowns on the bottom row.
  const d = empty(); d[sq(6, 1)] = 'w';
  assert.strictEqual(F.applyMove(d, F.legalMoves(d, 'W')[0])[F.legalMoves(d, 'W')[0].path[1]], 'W');
});

test('taking every piece wins and scores the round', () => {
  const s = F.newSession({ name1: 'Ann', name2: 'Bob' });
  s.board = empty(); s.board[sq(5, 2)] = 'r'; s.board[sq(4, 3)] = 'w';
  F.play(s, mv(sq(5, 2), sq(3, 4)));
  assert.deepStrictEqual(s.result, { mark: 'R', why: 'taken' });
  assert.strictEqual(s.players.R.wins, 1);
  assert.strictEqual(s.players.W.losses, 1);
  assert.strictEqual(s.rounds, 1);
  assert.strictEqual(F.play(s, mv(sq(3, 4), sq(2, 3))), null, 'no moves after the round ends');
});

test('a player with no moves left loses', () => {
  const s = F.newSession({});
  s.board = empty();
  s.board[sq(0, 1)] = 'w'; s.board[sq(1, 0)] = 'r'; s.board[sq(1, 2)] = 'r'; s.board[sq(2, 3)] = 'r'; s.board[sq(6, 7)] = 'r';
  // White's only man is boxed in after red's quiet move.
  F.play(s, mv(sq(6, 7), sq(5, 6)));
  assert.deepStrictEqual(s.result, { mark: 'R', why: 'blocked' });
});

test('40 moves each with no capture and no man moved is a draw', () => {
  const s = F.newSession({});
  s.board = empty(); s.board[sq(7, 0)] = 'R'; s.board[sq(0, 7)] = 'W';
  const hop = { R: [sq(7, 0), sq(6, 1)], W: [sq(0, 7), sq(1, 6)] };
  for (let k = 0; k < F.QUIET_LIMIT && !s.result; k++) {
    const h = hop[s.turn];
    F.play(s, mv(h[0], h[1])); h.reverse();
  }
  assert.deepStrictEqual(s.result, { mark: 'draw', why: 'quiet' });
  assert.strictEqual(s.draws, 1);
});

test('moving a man or capturing resets the draw count', () => {
  const s = F.newSession({});
  F.play(s, F.legalMoves(s.board, 'R')[0]);
  assert.strictEqual(s.quiet, 0);
  s.board = empty(); s.board[sq(7, 0)] = 'R'; s.board[sq(0, 7)] = 'W'; s.turn = 'R';
  F.play(s, mv(sq(7, 0), sq(6, 1)));
  assert.strictEqual(s.quiet, 1);
});

test('resign and agreed draw end the round', () => {
  const s = F.newSession({});
  F.resign(s, 'R');
  assert.deepStrictEqual(s.result, { mark: 'W', why: 'resign' });
  assert.strictEqual(s.players.W.wins, 1);
  F.nextRound(s);
  F.agreeDraw(s);
  assert.strictEqual(s.draws, 1);
  assert.strictEqual(s.rounds, 2);
});

test('first move takes turns every round; restart keeps the opener and scores nothing', () => {
  const s = F.newSession({});
  assert.strictEqual(s.turn, 'R');
  F.resign(s, 'W');
  F.nextRound(s);
  assert.strictEqual(s.turn, 'W');
  assert.deepStrictEqual(s.board, F.newBoard());
  F.play(s, F.legalMoves(s.board, 'W')[0]);
  F.restartRound(s);
  assert.strictEqual(s.turn, 'W');
  assert.strictEqual(s.rounds, 1);
  F.agreeDraw(s); F.nextRound(s);
  assert.strictEqual(s.turn, 'R');
});

test('vs phone mode: player 2 is the phone, level kept', () => {
  const s = F.newSession({ mode: 'phone', name1: 'Ann', name2: 'ignored', level: 'expert' });
  assert.strictEqual(s.players.W.name, 'Phone');
  assert.ok(s.players.W.ai && !s.players.R.ai);
  assert.strictEqual(s.level, 'expert');
  assert.ok(!F.isAiTurn(s));
  F.play(s, F.legalMoves(s.board, 'R')[0]);
  assert.ok(F.isAiTurn(s));
  assert.strictEqual(F.newSession({ mode: 'phone', level: 'silly' }).level, 'medium');
});

test('names are trimmed, capped and defaulted', () => {
  const s = F.newSession({ name1: '   ', name2: '  A really very long name here ' });
  assert.strictEqual(s.players.R.name, 'Player 1');
  assert.strictEqual(s.players.W.name.length, 16);
});

test('isValid accepts real sessions and rejects junk', () => {
  assert.ok(F.isValid(F.newSession({})));
  assert.ok(F.isValid(F.newSession({ mode: 'phone' })));
  const bad = F.newSession({}); bad.board[0] = 'r'; // light square
  const bad2 = F.newSession({}); bad2.board[1] = 'x';
  for (const v of [null, {}, 'x', 5, { v: 2 }, bad, bad2]) assert.ok(!F.isValid(v));
});

// ---------- computer player ----------

test('every level wins on the spot when it can (box in the last piece)', () => {
  const b = empty();
  b[sq(7, 0)] = 'r';           // red's last man, cornered
  b[sq(5, 0)] = 'w';           // white man two above
  b[sq(5, 2)] = 'w';           // and one beside it, so a piece on 6,1 can't be jumped
  b[sq(1, 6)] = 'W';           // a white king elsewhere, with plenty of other moves
  for (const L of F.LEVELS) for (let k = 0; k < 10; k++) {
    const m = F.aiMove(b, 'W', L);
    assert.strictEqual(F.legalMoves(F.applyMove(b, m), 'R').length, 0, `${L} played ${m.path}`);
  }
});

test('safe levels never give a piece away for nothing on a loose move', () => {
  // White man at 2,3 can go to 3,2 (gets jumped by red at 4,1... ) or 3,4 (safe).
  const b = empty();
  b[sq(2, 3)] = 'w'; b[sq(4, 1)] = 'r'; b[sq(7, 6)] = 'r'; b[sq(0, 7)] = 'w';
  // 2,3 → 3,2 lets red jump 4,1 x 3,2 → 2,3. 0,7 → 1,6 and 2,3 → 3,4 are safe.
  for (let k = 0; k < 40; k++) {
    const m = F.aiMove(b, 'W', 'expert');
    assert.notDeepStrictEqual(m.path, [sq(2, 3), sq(3, 2)]);
    const e = F.aiMove(b, 'W', 'medium', fixed(0)); // forced slip → loose but safe move
    assert.notDeepStrictEqual(e.path, [sq(2, 3), sq(3, 2)]);
  }
  // Beginner happily blunders sometimes.
  const seen = new Set();
  for (let k = 0; k < 80; k++) seen.add(F.aiMove(b, 'W', 'beginner').path.join());
  assert.ok(seen.has([sq(2, 3), sq(3, 2)].join()));
});

test('computer only plays legal moves and respects forced jumps', () => {
  const s = F.newSession({});
  for (let k = 0; k < 60 && !s.result; k++) {
    const L = F.LEVELS[k % 5];
    const m = F.aiMove(s.board, s.turn, L);
    const legal = F.legalMoves(s.board, s.turn);
    assert.ok(legal.some((x) => F.sameMove(x, m)));
    F.play(s, m);
  }
  const none = empty(); none[sq(7, 0)] = 'r'; none[sq(6, 1)] = 'w'; none[sq(5, 2)] = 'w';
  assert.strictEqual(F.aiMove(none, 'R', 'expert'), null);
});

function match(levelR, levelW, start) {
  const s = F.newSession({}); s.turn = s.starter = start;
  while (!s.result) F.play(s, F.aiMove(s.board, s.turn, s.turn === 'R' ? levelR : levelW));
  return s.result.mark;
}

test('levels get stronger step by step', () => {
  const games = (lo, hi, n) => { let w = 0; for (let g = 0; g < n; g++) { const r = match(lo, hi, g % 2 ? 'W' : 'R'); if (r === 'W') w++; else if (r === 'draw') w += 0.5; } return w / n; };
  for (let g = 0; g < 4; g++) assert.notStrictEqual(match('beginner', 'expert', g % 2 ? 'W' : 'R'), 'R', 'expert never loses to beginner');
  assert.ok(games('beginner', 'easy', 60) > 0.6, 'easy beats beginner');
  assert.ok(games('easy', 'medium', 60) > 0.6, 'medium beats easy');
  assert.ok(games('medium', 'hard', 40) > 0.55, 'hard beats medium');
});

test('fairness: randInt is uniform (chi-square) and shuffles vary', () => {
  const n = 7, N = 70000, counts = Array(n).fill(0);
  for (let i = 0; i < N; i++) counts[F.randInt(n)]++;
  const e = N / n;
  const chi = counts.reduce((a, c) => a + (c - e) ** 2 / e, 0);
  assert.ok(chi < 22.46, `chi-square ${chi.toFixed(2)} (p=0.001 cutoff, 6 dof)`);
  const seen = new Set();
  for (let i = 0; i < 500; i++) seen.add(F.shuffle([0, 1, 2, 3, 4, 5, 6]).join());
  assert.ok(seen.size > 400);
});

test('computer varies its opening when moves are equally good', () => {
  for (const L of ['easy', 'expert']) {
    const seen = new Set();
    for (let i = 0; i < 40; i++) seen.add(F.aiMove(F.newBoard(), 'R', L).path.join());
    assert.ok(seen.size >= 2, `${L} opened ${seen.size} ways`);
  }
});
