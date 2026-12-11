/* Pure game + session logic for Checkers. No DOM — shared by app.js and the tests.
 * Board: 64 cells, index = row * 8 + col, row 0 is the TOP. Pieces sit only on dark squares ((row + col) odd).
 * Cells: '' empty, 'r' red man, 'R' red king, 'w' white man, 'W' white king. Sides are 'R' (red, starts at the
 * bottom, moves up) and 'W' (white, starts at the top, moves down).
 * House rules (Ben, 2026-12-10): standard American checkers. You must jump when you can, and keep jumping while
 * you can; men move and jump forward only; kings move one square in any diagonal direction; reaching the far row
 * makes a king and ends the move. No moves left = you lose. 40 moves each with no capture and no man moved = draw.
 * All randomness goes through randInt() (crypto.getRandomValues + rejection sampling). */
(function (root) {
  const N = 8;
  const LEVELS = ['beginner', 'easy', 'medium', 'hard', 'expert'];
  const QUIET_LIMIT = 80; // plies (40 moves each) with no capture and no man moved → draw
  // How each level plays. safe: chance a loose move avoids giving away pieces. depth: moves ahead it plans
  // (captures are always followed to the end). slip: chance any one move is a loose move instead of a planned one.
  // Every level always takes a move that wins on the spot.
  // Tuned 2026-12-10 (tools/tune_levels.js, 200 games): a careful casual player scores about
  // 100% / 91% / 58% / 33% / 0% from beginner to expert.
  const SKILL = {
    beginner: { safe: 0,   depth: 0, slip: 1 },
    easy:     { safe: 0.9, depth: 0, slip: 1 },
    medium:   { safe: 1,   depth: 3, slip: 0.75 },
    hard:     { safe: 1,   depth: 4, slip: 0.45 },
    expert:   { safe: 1,   depth: 7, slip: 0 },
  };
  const WIN = 1000000;

  const cryptoObj = (typeof globalThis !== 'undefined' && globalThis.crypto) || require('crypto').webcrypto;

  /** Uniform integer in [0, n). */
  function randInt(n) {
    if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
    const limit = Math.floor(0x100000000 / n) * n; // reject the biased tail
    const buf = new Uint32Array(1);
    let x;
    do { cryptoObj.getRandomValues(buf); x = buf[0]; } while (x >= limit);
    return x % n;
  }

  /** Random order of an array's items (Fisher–Yates). */
  function shuffle(arr, rand = randInt) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const other = (side) => (side === 'R' ? 'W' : 'R');
  const sideOf = (p) => (p ? p.toUpperCase() : '');
  const isKing = (p) => p === 'R' || p === 'W';
  const isDark = (i) => ((i >> 3) + (i & 7)) % 2 === 1;

  function newBoard() {
    const b = Array(64).fill('');
    for (let i = 0; i < 64; i++) {
      if (!isDark(i)) continue;
      const r = i >> 3;
      if (r <= 2) b[i] = 'w';
      else if (r >= 5) b[i] = 'r';
    }
    return b;
  }

  const DIRS = { r: [[-1, -1], [-1, 1]], w: [[1, -1], [1, 1]], R: [[-1, -1], [-1, 1], [1, -1], [1, 1]] };
  DIRS.W = DIRS.R;
  const crownRow = (side) => (side === 'R' ? 0 : N - 1);

  // Neighbour tables: STEP[i][d] = square one step in direction d (or -1); JUMP likewise two steps.
  const ALL = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const STEP = [], JUMP = [];
  for (let i = 0; i < 64; i++) {
    const r = i >> 3, c = i & 7;
    STEP[i] = ALL.map(([dr, dc]) => (r + dr >= 0 && r + dr < N && c + dc >= 0 && c + dc < N ? (r + dr) * N + c + dc : -1));
    JUMP[i] = ALL.map(([dr, dc]) => (r + 2 * dr >= 0 && r + 2 * dr < N && c + 2 * dc >= 0 && c + 2 * dc < N ? (r + 2 * dr) * N + c + 2 * dc : -1));
  }
  const DIR_IDX = { r: [0, 1], w: [2, 3], R: [0, 1, 2, 3], W: [0, 1, 2, 3] };

  function jumpsFrom(board, start, p, out) {
    const side = sideOf(p);
    const dirs = DIR_IDX[p];
    const path = [start], caps = [];
    board[start] = '';
    (function go(at) {
      let any = false;
      for (const d of dirs) {
        const over = STEP[at][d], to = JUMP[at][d];
        if (to < 0 || board[to] || !board[over] || sideOf(board[over]) === side || caps.includes(over)) continue;
        any = true;
        path.push(to); caps.push(over);
        if (!isKing(p) && (to >> 3) === crownRow(side)) out.push({ path: path.slice(), caps: caps.slice() }); // crowned: move ends
        else go(to);
        path.pop(); caps.pop();
      }
      if (!any && caps.length) out.push({ path: path.slice(), caps: caps.slice() });
    })(start);
    board[start] = p;
  }

  /** Every legal move for `side`. A move is { path: [from, ..., to], caps: [captured squares] }.
   *  If any jump exists only jumps are returned (jumping is required), each followed to the end. */
  function legalMoves(board, side) {
    const jumps = [];
    for (let i = 0; i < 64; i++) {
      const p = board[i];
      if (p && sideOf(p) === side) jumpsFrom(board, i, p, jumps);
    }
    if (jumps.length) return jumps;
    const steps = [];
    for (let i = 0; i < 64; i++) {
      const p = board[i];
      if (!p || sideOf(p) !== side) continue;
      for (const d of DIR_IDX[p]) {
        const to = STEP[i][d];
        if (to >= 0 && !board[to]) steps.push({ path: [i, to], caps: [] });
      }
    }
    return steps;
  }

  /** New board after a move (the input board is left alone). */
  function applyMove(board, move) {
    const b = board.slice();
    const from = move.path[0], to = move.path[move.path.length - 1];
    let p = b[from];
    b[from] = '';
    for (const c of move.caps) b[c] = '';
    if (!isKing(p) && (to >> 3) === crownRow(sideOf(p))) p = p.toUpperCase();
    b[to] = p;
    return b;
  }

  function count(board, side) {
    let n = 0;
    for (const p of board) if (p && sideOf(p) === side) n++;
    return n;
  }

  const sameMove = (a, b) => a && b && a.path.length === b.path.length && a.path.every((x, k) => x === b.path[k]);

  // ---------- session ----------

  function clean(name, fallback) {
    const s = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 16);
    return s || fallback;
  }

  /** opts: { mode: 'two'|'phone', name1, name2, level } */
  function newSession(opts) {
    const o = opts || {};
    const mode = o.mode === 'phone' ? 'phone' : 'two';
    const level = LEVELS.includes(o.level) ? o.level : 'medium';
    return {
      v: 1,
      mode,
      level,
      players: {
        R: { name: clean(o.name1, 'Player 1'), wins: 0, losses: 0, ai: false },
        W: mode === 'phone'
          ? { name: 'Phone', wins: 0, losses: 0, ai: true }
          : { name: clean(o.name2, 'Player 2'), wins: 0, losses: 0, ai: false },
      },
      draws: 0,
      rounds: 0,
      starter: 'R',   // who opens the current round; swaps every round
      board: newBoard(),
      turn: 'R',
      quiet: 0,       // plies since the last capture or man move
      last: null,     // the most recent move
      result: null,   // { mark: 'R'|'W', why: 'blocked'|'resign' } or { mark: 'draw', why: 'quiet'|'agreed' }
    };
  }

  function finish(s, res) {
    s.result = res;
    s.rounds += 1;
    if (res.mark === 'draw') s.draws += 1;
    else { s.players[res.mark].wins += 1; s.players[other(res.mark)].losses += 1; }
  }

  /** Play a move for the side to move. `move` needs only a path; it must match a legal move. Returns the move or null. */
  function play(s, move) {
    if (s.result || !move || !Array.isArray(move.path)) return null;
    const m = legalMoves(s.board, s.turn).find((x) => sameMove(x, move));
    if (!m) return null;
    const man = !isKing(s.board[m.path[0]]);
    s.board = applyMove(s.board, m);
    s.last = m;
    s.quiet = m.caps.length || man ? 0 : s.quiet + 1;
    s.turn = other(s.turn);
    if (!legalMoves(s.board, s.turn).length) finish(s, { mark: other(s.turn), why: count(s.board, s.turn) ? 'blocked' : 'taken' });
    else if (s.quiet >= QUIET_LIMIT) finish(s, { mark: 'draw', why: 'quiet' });
    return m;
  }

  /** End the round early: a player gives up, or both agree to a draw. */
  function resign(s, side) { if (!s.result && s.players[side]) finish(s, { mark: other(side), why: 'resign' }); }
  function agreeDraw(s) { if (!s.result) finish(s, { mark: 'draw', why: 'agreed' }); }

  /** Clear the board; the other player opens the next round. */
  function nextRound(s) {
    s.starter = other(s.starter);
    s.board = newBoard();
    s.turn = s.starter;
    s.quiet = 0;
    s.last = null;
    s.result = null;
  }

  /** Start the round over (not scored), same player opens. */
  function restartRound(s) {
    s.board = newBoard();
    s.turn = s.starter;
    s.quiet = 0;
    s.last = null;
    s.result = null;
  }

  const isAiTurn = (s) => !!(s && !s.result && s.players[s.turn].ai);

  function isValid(s) {
    try {
      const okP = (p) => p && typeof p.name === 'string' && Number.isInteger(p.wins) && Number.isInteger(p.losses);
      return !!(s && s.v === 1 && (s.mode === 'two' || s.mode === 'phone') && LEVELS.includes(s.level) &&
        s.players && okP(s.players.R) && okP(s.players.W) &&
        Array.isArray(s.board) && s.board.length === 64 &&
        s.board.every((x, i) => x === '' || (isDark(i) && ['r', 'R', 'w', 'W'].includes(x))) &&
        (s.turn === 'R' || s.turn === 'W') && (s.starter === 'R' || s.starter === 'W') &&
        Number.isInteger(s.quiet) && Number.isInteger(s.rounds) && Number.isInteger(s.draws));
    } catch (_) { return false; }
  }

  // ---------- computer player ----------

  // Score for `me`. Material first; then advancing men, guarding the back row, the centre,
  // and once ahead, chasing down what's left (so the phone can finish a won ending).
  function evaluate(board, me) {
    let s = 0, mine = 0, theirs = 0;
    const myKings = [], theirPieces = [];
    for (let i = 0; i < 64; i++) {
      const p = board[i];
      if (!p) continue;
      const side = sideOf(p), r = i >> 3, c = i & 7;
      let v;
      if (isKing(p)) v = 150 + (c >= 2 && c <= 5 && r >= 2 && r <= 5 ? 6 : 0);
      else {
        const adv = side === 'R' ? 7 - r : r; // rows advanced, 0..6
        v = 100 + adv * 3 + (adv === 0 ? 6 : 0) + (c >= 2 && c <= 5 ? 3 : 0);
      }
      if (side === me) { s += v; mine += isKing(p) ? 1.5 : 1; if (isKing(p)) myKings.push(i); }
      else { s -= v; theirs += isKing(p) ? 1.5 : 1; theirPieces.push(i); }
    }
    if (mine > theirs && theirs > 0) {
      s += Math.round(60 * (mine - theirs) / (mine + theirs)); // trading down while ahead is good
      for (const k of myKings) {
        let near = 99;
        for (const t of theirPieces) near = Math.min(near, Math.max(Math.abs((k >> 3) - (t >> 3)), Math.abs((k & 7) - (t & 7))));
        s -= near * 2;
      }
    }
    return s;
  }

  // Negamax with alpha-beta; captures are always followed through (no stopping mid-exchange).
  function negamax(board, me, depth, alpha, beta, ply) {
    const moves = legalMoves(board, me);
    if (!moves.length) return -(WIN - ply);
    const forced = moves[0].caps.length > 0;
    if (depth <= 0 && (!forced || ply > 30)) return evaluate(board, me);
    if (depth > 1) moves.sort((a, b) => b.caps.length - a.caps.length);
    for (const m of moves) {
      const v = -negamax(applyMove(board, m), other(me), depth - 1, -beta, -alpha, ply + 1);
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return alpha;
  }

  // Material-only look at what a move costs once the captures play out.
  function exchange(board, me) {
    let s = 0;
    for (const p of board) if (p) s += (sideOf(p) === me ? 1 : -1) * (isKing(p) ? 150 : 100);
    return s;
  }
  function quiesce(board, me, ply) {
    const moves = legalMoves(board, me);
    if (!moves.length) return -(WIN - ply);
    if (!moves[0].caps.length || ply > 20) return exchange(board, me);
    let best = -Infinity;
    for (const m of moves) best = Math.max(best, -quiesce(applyMove(board, m), other(me), ply + 1));
    return best;
  }

  /** Pick a move for `me` at the given level. Ties between equally good moves are broken at random. */
  function aiMove(board, me, level, rand = randInt) {
    const moves = legalMoves(board, me);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];
    const k = SKILL[level] || SKILL.medium;
    const op = other(me);
    const win = moves.find((m) => !legalMoves(applyMove(board, m), op).length);
    if (win) return win;

    const slips = k.slip >= 1 || rand(1000) < k.slip * 1000;
    if (slips || !k.depth) {
      // A loose move: random, but a "safe" one doesn't give pieces away for nothing.
      let pool = moves;
      if (k.safe > 0 && (k.safe >= 1 || rand(1000) < k.safe * 1000)) {
        const vals = moves.map((m) => -quiesce(applyMove(board, m), op, 1));
        const top = Math.max(...vals);
        pool = moves.filter((_, j) => vals[j] === top);
      }
      return pool[rand(pool.length)];
    }

    let best = null, bestV = -Infinity, alpha = -Infinity;
    for (const m of shuffle(moves, rand)) {
      const v = -negamax(applyMove(board, m), op, k.depth - 1, -Infinity, -alpha, 1);
      if (v > bestV) { bestV = v; best = m; }
      if (v > alpha) alpha = v;
    }
    return best;
  }

  const api = {
    N, LEVELS, SKILL, QUIET_LIMIT, randInt, shuffle, other, sideOf, isKing, isDark, newBoard, legalMoves, applyMove,
    count, sameMove, newSession, play, resign, agreeDraw, nextRound, restartRound, isAiTurn, isValid, aiMove, evaluate,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CHK = api;
})(this);
