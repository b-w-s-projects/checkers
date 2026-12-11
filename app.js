(function () {
  'use strict';
  const F = window.CHK;
  const KEY = 'checkers-session-v1';
  const SETUP_KEY = 'checkers-setup-v1';
  const AI_DELAY = 550; // ms — lets your piece land before the phone answers
  const HOP = 260;      // ms per hop when a piece moves
  const $ = (id) => document.getElementById(id);
  const COLOR = { R: 'Red', W: 'White' };

  let s = load(KEY, F.isValid);
  let setup = load(SETUP_KEY, (v) => v && typeof v === 'object') || {};
  let busy = false;   // a move is animating or the phone is thinking
  let sel = null;     // square of the selected piece
  let partial = [];   // squares visited so far in a jump the player is making (starts with sel)

  function load(key, ok) {
    try { const v = JSON.parse(localStorage.getItem(key)); return ok(v) ? v : null; } catch (_) { return null; }
  }
  function store(key, v) {
    try { v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); } catch (_) {}
  }
  const save = () => store(KEY, s);
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- board ----------
  const sqEls = [];
  for (let i = 0; i < 64; i++) {
    const dark = F.isDark(i);
    const el = document.createElement(dark ? 'button' : 'div');
    el.className = 'sq ' + (dark ? 'd' : 'l');
    if (dark) {
      el.type = 'button';
      el.addEventListener('click', () => onSquare(i));
    }
    $('squares').appendChild(el);
    sqEls.push(el);
  }
  let pieceEls = {}; // square → element

  function makePiece(p) {
    const el = document.createElement('span');
    el.innerHTML = '<svg viewBox="0 0 24 24"><use href="#crown" /></svg>';
    setKind(el, p);
    return el;
  }
  function setKind(el, p) {
    el.className = 'pc ' + (F.sideOf(p) === 'R' ? 'r' : 'w') + (F.isKing(p) ? ' king' : '');
    el.dataset.p = p;
  }
  function place(el, i) { el.style.setProperty('--r', i >> 3); el.style.setProperty('--c', i & 7); }

  /** Make the piece elements match the board exactly. */
  function syncPieces() {
    const box = $('pieces');
    const next = {};
    for (let i = 0; i < 64; i++) {
      const p = s.board[i];
      let el = pieceEls[i];
      if (!p) { if (el) el.remove(); continue; }
      if (!el) { el = makePiece(p); place(el, i); box.appendChild(el); }
      else if (el.dataset.p !== p) setKind(el, p);
      el.classList.remove('lift', 'taken');
      next[i] = el;
    }
    pieceEls = next;
  }
  function clearPieces() { $('pieces').textContent = ''; pieceEls = {}; }

  /** Slide a piece along path[from..], fading captured pieces as it goes; then call done. */
  function animateHops(path, caps, from, done) {
    let k = from;
    const step = () => {
      if (k >= path.length - 1) { done(); return; }
      const a = path[k], b = path[k + 1];
      const el = pieceEls[a];
      if (el) { delete pieceEls[a]; pieceEls[b] = el; el.classList.add('lift'); place(el, b); }
      const cap = caps[k];
      if (cap !== undefined && pieceEls[cap]) {
        const c = pieceEls[cap]; delete pieceEls[cap];
        setTimeout(() => { c.classList.add('taken'); setTimeout(() => c.remove(), 260); }, reduced() ? 0 : HOP * 0.5);
      }
      k++;
      setTimeout(step, reduced() ? 0 : HOP);
    };
    step();
  }

  // ---------- turns ----------
  const myMoves = () => (s && !s.result && !F.isAiTurn(s) ? F.legalMoves(s.board, s.turn) : []);
  const extend = (m) => partial.length && m.path.length > partial.length && partial.every((x, k) => m.path[k] === x);

  function onSquare(i) {
    if (busy || !s || s.result || F.isAiTurn(s)) return;
    const moves = myMoves();
    const p = s.board[i];
    const midJump = partial.length > 1;

    // Tap one of your own pieces: select it (or drop the selection).
    if (!midJump && p && F.sideOf(p) === s.turn) {
      if (sel === i) { deselect(); render(); return; }
      if (!moves.some((m) => m.path[0] === i)) { nudge(i); return; }
      deselect();
      sel = i; partial = [i];
      if (pieceEls[i]) pieceEls[i].classList.add('lift');
      buzz(5);
      render();
      return;
    }
    if (sel === null) return;

    // Tap a highlighted square: take that step.
    const options = moves.filter(extend).filter((m) => m.path[partial.length] === i);
    if (!options.length) { if (!midJump) { deselect(); render(); } return; }
    const k = partial.length - 1;
    partial.push(i);
    const done = options.find((m) => m.path.length === partial.length);
    busy = true;
    if (done) {
      F.play(s, done);
      save();
      buzz(s.result ? 20 : 8);
      animateHops(done.path, done.caps, k, () => { busy = false; sel = null; partial = []; syncPieces(); render(); maybeAi(); });
    } else {
      // More jumps to come: move the piece one hop and wait for the next tap.
      buzz(8);
      animateHops(partial, options[0].caps, k, () => { busy = false; render(); });
    }
    render();
  }

  function deselect() {
    if (sel !== null && pieceEls[sel]) pieceEls[sel].classList.remove('lift');
    sel = null; partial = [];
  }

  function nudge(i) {
    const el = pieceEls[i];
    if (!el) return;
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    buzz(15);
    const m = myMoves();
    $('reason').textContent = m[0] && m[0].caps.length ? 'You have to jump. Pick a glowing piece.' : "That piece can't move right now.";
  }

  function maybeAi() {
    if (!F.isAiTurn(s)) return;
    busy = true;
    render();
    setTimeout(() => {
      if (!F.isAiTurn(s)) { busy = false; render(); return; } // session reset meanwhile
      const m = F.play(s, F.aiMove(s.board, s.turn, s.level));
      save();
      if (!m) { busy = false; render(); return; }
      render();
      animateHops(m.path, m.caps, 0, () => { busy = false; if (s.result) buzz(20); syncPieces(); render(); });
    }, AI_DELAY);
  }

  // ---------- render ----------
  function show(screen) {
    $('setup').hidden = screen !== 'setup';
    $('game').hidden = screen !== 'game';
  }

  const chip = (side) => `<span class="pc ${side === 'R' ? 'r' : 'w'}"></span>`;

  function render() {
    if (!s) { show('setup'); renderSetup(); return; }
    show('game');

    for (const side of ['R', 'W']) {
      const p = s.players[side];
      $('pname' + side).textContent = p.name;
      $('wins' + side).textContent = p.wins;
      $('losses' + side).textContent = p.losses;
      $('left' + side).textContent = F.count(s.board, side);
    }
    const tag = $('levelTag');
    tag.hidden = s.mode !== 'phone';
    tag.textContent = s.level;
    $('rounds').textContent = s.rounds;
    $('draws').textContent = s.draws;
    $('roundsLabel').textContent = s.rounds === 1 ? 'round' : 'rounds';
    $('drawsLabel').textContent = s.draws === 1 ? 'draw' : 'draws';

    // Squares: last move, selection, targets, pieces that must jump.
    const r = s.result;
    const moves = busy ? [] : myMoves();
    const forced = moves.length && moves[0].caps.length > 0;
    const targets = new Set(sel !== null ? moves.filter(extend).map((m) => m.path[partial.length]) : []);
    const must = new Set(forced && sel === null ? moves.map((m) => m.path[0]) : []);
    const last = new Set(s.last && sel === null ? s.last.path : []);
    const lock = !!r || busy || F.isAiTurn(s);
    sqEls.forEach((el, i) => {
      if (!F.isDark(i)) return;
      el.classList.toggle('last', last.has(i));
      el.classList.toggle('sel', sel !== null && partial[partial.length - 1] === i);
      el.classList.toggle('target', targets.has(i));
      el.classList.toggle('can', must.has(i));
      el.disabled = lock;
      const p = s.board[i];
      const what = p ? `${COLOR[F.sideOf(p)]} ${F.isKing(p) ? 'king' : 'piece'}` : 'empty';
      el.setAttribute('aria-label', `Row ${8 - (i >> 3)}, column ${(i & 7) + 1}, ${what}${targets.has(i) ? ', move here' : ''}`);
    });

    $('cardR').classList.toggle('active', !r && s.turn === 'R');
    $('cardW').classList.toggle('active', !r && s.turn === 'W');
    $('cardR').classList.toggle('winner', !!(r && r.mark === 'R'));
    $('cardW').classList.toggle('winner', !!(r && r.mark === 'W'));

    const status = $('status');
    const reason = $('reason');
    status.className = 'status';
    reason.textContent = '';
    if (!r) {
      const p = s.players[s.turn];
      if (p.ai) status.innerHTML = `${chip(s.turn)}<span class="thinking">Phone is thinking</span>`;
      else if (partial.length > 1) { status.innerHTML = `${chip(s.turn)}Keep jumping!`; status.classList.add('must'); }
      else if (forced) { status.innerHTML = `${chip(s.turn)}${esc(p.name)} must jump`; status.classList.add('must'); }
      else status.innerHTML = `${chip(s.turn)}${esc(p.name)}'s turn`;
      if (!p.ai && s.quiet >= F.QUIET_LIMIT - 20) {
        const left = Math.ceil((F.QUIET_LIMIT - s.quiet) / 2);
        reason.textContent = `Draw in ${left} ${left === 1 ? 'move' : 'moves'} each unless someone jumps or moves a regular piece`;
      } else if (!p.ai && s.mode === 'two' && s.rounds === 0 && !s.last) {
        reason.textContent = `${COLOR[s.turn]} goes first. Tap a piece, then where it goes.`;
      } else if (!p.ai && s.mode === 'phone' && s.rounds === 0 && !s.last) {
        reason.textContent = 'You are red. Tap a piece, then where it goes.';
      }
    } else if (r.mark === 'draw') {
      status.textContent = "It's a draw";
      reason.textContent = r.why === 'quiet' ? '40 moves each with no jumps' : 'Agreed draw';
      status.classList.add('done');
    } else {
      const p = s.players[r.mark];
      const loser = s.players[F.other(r.mark)];
      status.innerHTML = p.ai ? `${chip(r.mark)}The phone wins!` : `${chip(r.mark)}${esc(p.name)} wins!`;
      const who = loser.ai ? 'The phone' : esc(loser.name);
      reason.innerHTML = r.why === 'taken' ? 'Every piece jumped'
        : r.why === 'blocked' ? `${who} had no moves left`
        : loser.ai ? 'The phone gave up' : `${who} gave up`;
      status.classList.add('done');
    }
    $('nextBtn').hidden = !r;
    $('endBtn').hidden = !!r;
  }

  function esc(t) {
    return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function buzz(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} }

  // ---------- setup ----------
  const LEVEL_HINTS = {
    beginner: 'For kids and warm-ups. Gives pieces away.',
    easy: "Rarely gives pieces away, but doesn't plan.",
    medium: 'Plans a little, slips a lot.',
    hard: 'Plans ahead, slips now and then.',
    expert: 'Plans far ahead and never slips.',
  };
  function renderSetup() {
    const mode = setup.mode === 'phone' ? 'phone' : 'two';
    const level = F.LEVELS.includes(setup.level) ? setup.level : 'medium';
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', b.dataset.mode === mode));
    document.querySelectorAll('[data-level]').forEach((b) => b.setAttribute('aria-checked', b.dataset.level === level));
    $('levelHint').textContent = LEVEL_HINTS[level];
    $('field2').hidden = mode === 'phone';
    $('levelBox').hidden = mode !== 'phone';
    $('name1').placeholder = mode === 'phone' ? 'Your name' : 'Player 1 (red)';
    $('name2').placeholder = 'Player 2 (white)';
    $('name1').enterKeyHint = mode === 'phone' ? 'go' : 'next';
    if (document.activeElement !== $('name1')) $('name1').value = setup.name1 || '';
    if (document.activeElement !== $('name2')) $('name2').value = setup.name2 || '';
  }
  function readSetup() {
    setup.name1 = $('name1').value;
    setup.name2 = $('name2').value;
    store(SETUP_KEY, setup);
  }

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    readSetup(); setup.mode = b.dataset.mode; store(SETUP_KEY, setup); renderSetup();
  }));
  document.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => {
    readSetup(); setup.level = b.dataset.level; store(SETUP_KEY, setup); renderSetup();
  }));
  $('name1').addEventListener('input', readSetup);
  $('name2').addEventListener('input', readSetup);
  $('name1').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && setup.mode !== 'phone') { e.preventDefault(); $('name2').focus(); }
  });
  $('setupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    document.activeElement && document.activeElement.blur();
    readSetup();
    s = F.newSession({ mode: setup.mode, name1: setup.name1, name2: setup.name2, level: setup.level });
    save();
    freshBoard();
  });

  function freshBoard() {
    busy = false; sel = null; partial = [];
    clearPieces();
    if (s) syncPieces();
    render();
    maybeAi();
  }

  // ---------- controls ----------
  $('nextBtn').addEventListener('click', () => { F.nextRound(s); save(); freshBoard(); });

  const endSheet = $('endSheet');
  $('endBtn').addEventListener('click', () => {
    if (!s || s.result || busy) return;
    const phone = s.mode === 'phone';
    $('endText').textContent = phone ? 'Give up to end the game, or start it over.' : 'Agree on a draw, let one player give up, or start over.';
    $('drawYes').hidden = phone;
    $('resignR').textContent = phone ? 'I give up' : `${s.players.R.name} gives up`;
    $('resignW').textContent = `${s.players.W.name} gives up`;
    $('resignW').hidden = phone;
    endSheet.hidden = false;
    $('endNo').focus();
  });
  const closeEnd = () => { endSheet.hidden = true; };
  $('endNo').addEventListener('click', closeEnd);
  endSheet.addEventListener('click', (e) => { if (e.target === endSheet) closeEnd(); });
  const endWith = (fn) => () => { closeEnd(); if (!s || s.result) return; fn(); save(); busy = false; deselect(); syncPieces(); render(); };
  $('drawYes').addEventListener('click', endWith(() => F.agreeDraw(s)));
  $('resignR').addEventListener('click', endWith(() => F.resign(s, 'R')));
  $('resignW').addEventListener('click', endWith(() => F.resign(s, 'W')));
  $('restartYes').addEventListener('click', () => { closeEnd(); if (!s) return; F.restartRound(s); save(); freshBoard(); });

  const confirm = $('confirm');
  $('resetBtn').addEventListener('click', () => { confirm.hidden = false; $('confirmNo').focus(); });
  $('confirmNo').addEventListener('click', () => { confirm.hidden = true; });
  confirm.addEventListener('click', (e) => { if (e.target === confirm) confirm.hidden = true; });
  $('confirmYes').addEventListener('click', () => {
    confirm.hidden = true;
    s = null;
    busy = false; sel = null; partial = [];
    clearPieces();
    save();
    render(); // names stay filled in from the saved setup
  });

  freshBoard(); // also lets the phone move if the app was reopened on its turn
})();
