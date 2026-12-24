/* ============================================================
   TAP AWAY ARROWS — script.js
   Complete puzzle game logic:
   - Home / Level Select / Gameplay / Pause / Win / Fail screens
   - Seeded solvable puzzle generator (500 levels, 4 difficulties)
   - Touch controls, animations, WebAudio sounds, localStorage
   ============================================================ */
'use strict';

/* ---------------- Constants ---------------- */
const TOTAL_LEVELS = 500;
const PAD = 8;                 // board inner padding (px) — keep in sync with .board
const BASE_GAP = 6;            // grid gap (px)
const SAVE_KEY = 'tapAwayArrows_v1';

const DIRS = [
  { dr: 0, dc: 1,  angle: 0   },  // 0 right
  { dr: 1, dc: 0,  angle: 90  },  // 1 down
  { dr: 0, dc: -1, angle: 180 },  // 2 left
  { dr: -1, dc: 0, angle: -90 }   // 3 up
];

/* ---------------- Worlds (500 levels in 5 themed worlds) ---------------- */
const WORLDS = [
  { id: 1, name: 'Beginner World', from: 1,   to: 100, theme: 'beginner' },
  { id: 2, name: 'Forest World',   from: 101, to: 200, theme: 'forest'   },
  { id: 3, name: 'Ice World',      from: 201, to: 300, theme: 'ice'      },
  { id: 4, name: 'Desert World',   from: 301, to: 400, theme: 'desert'   },
  { id: 5, name: 'Expert World',   from: 401, to: 500, theme: 'expert'   }
];

const WORLD_ART = {
  beginner: '<svg viewBox="0 0 48 48" width="38" height="38"><circle cx="34" cy="14" r="8" fill="#ffd94d"/><path d="M2 40 14 24l8 10 6-7 18 13Z" fill="rgba(255,255,255,.85)"/></svg>',
  forest: '<svg viewBox="0 0 48 48" width="38" height="38"><path d="M14 10 23 26H5Z" fill="#1d5e35"/><path d="M14 19 23 35H5Z" fill="#2aa84a"/><rect x="12.5" y="35" width="3" height="5" fill="#7c4a21"/><path d="M35 15 42 27H28Z" fill="#1d5e35"/><path d="M35 22 42 34H28Z" fill="#2aa84a"/><rect x="33.5" y="34" width="3" height="4" fill="#7c4a21"/></svg>',
  ice: '<svg viewBox="0 0 48 48" width="38" height="38" fill="none" stroke="#eaf6ff" stroke-width="3" stroke-linecap="round"><path d="M24 6v36M8 15l32 18M40 15 8 33"/></svg>',
  desert: '<svg viewBox="0 0 48 48" width="38" height="38"><circle cx="38" cy="12" r="6" fill="#ffd94d"/><path d="M6 40h36" stroke="#c98d00" stroke-width="3" stroke-linecap="round"/><path d="M20 40V22a4 4 0 0 1 8 0v18Z" fill="#2aa84a"/><path d="M20 30h-5a4 4 0 0 1-4-4v-4m17 8h5a4 4 0 0 0 4-4v-3" stroke="#2aa84a" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
  expert: '<svg viewBox="0 0 48 48" width="38" height="38"><path d="M14 8h20v10a10 10 0 0 1-20 0Z" fill="#ffd94d"/><path d="M14 11H8v3a6 6 0 0 0 6 6m26-9h-6v3" fill="none" stroke="#c79a00" stroke-width="3"/><path d="M22 27h4v6h-4Z" fill="#c79a00"/><path d="M16 33a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2H16Z" fill="#c79a00"/></svg>'
};

function worldOf(level) { return WORLDS[Math.min(4, Math.floor((level - 1) / 100))]; }
function worldUnlocked(w) { return save.maxCompleted >= w.from - 1; }
function worldPercent(w) { return Math.max(0, Math.min(100, save.maxCompleted - w.from + 1)); }
function worldStars(w) {
  let s = 0;
  for (let lv = w.from; lv <= w.to; lv++) s += save.stars[lv] | 0;
  return s;
}
function levelStars(lv) { return save.stars[lv] | 0; }
function totalStars() {
  let s = 0;
  for (const k in save.stars) s += save.stars[k] | 0;
  return s;
}

/* ---------------- Save / Load (v2: stars, coins, daily rewards) ---------------- */
function loadSave() {
  const fresh = {
    maxCompleted: 0, sound: true, hints: 3,
    stars: {}, coins: 0,
    daily: { lastClaim: '', streak: 0, history: [] }
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      fresh.maxCompleted = Math.max(0, Math.min(TOTAL_LEVELS, s.maxCompleted | 0));
      fresh.sound = s.sound !== false;
      fresh.hints = Math.max(0, Math.min(9, s.hints | 0 || 3));
      if (s.stars && typeof s.stars === 'object') {
        for (const k in s.stars) {
          const lv = parseInt(k, 10), v = s.stars[k] | 0;
          if (lv >= 1 && lv <= TOTAL_LEVELS && v >= 1 && v <= 3) fresh.stars[lv] = v;
        }
      }
      fresh.coins = Math.max(0, s.coins | 0);
      if (s.daily && typeof s.daily === 'object') {
        fresh.daily.lastClaim = typeof s.daily.lastClaim === 'string' ? s.daily.lastClaim : '';
        fresh.daily.streak = Math.max(0, s.daily.streak | 0);
        if (Array.isArray(s.daily.history)) {
          fresh.daily.history = s.daily.history.filter(x => typeof x === 'string').slice(-60);
        }
      }
    }
  } catch (e) { /* corrupted save — start fresh */ }
  return fresh;
}
let save = loadSave();

function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage full/blocked */ }
}

/* ---------------- Sound engine (WebAudio, no files) ---------------- */
const Sound = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { this.ctx = new AC(); } catch (e) { this.ctx = null; } }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(f0, f1, dur, type, vol, delay) {
    if (!save.sound) return;
    this.ensure();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.16, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  },
  play(name) {
    switch (name) {
      case 'whoosh':  this.tone(280, 720, 0.20, 'triangle', 0.20); break;
      case 'blocked': this.tone(150, 95, 0.24, 'square', 0.11); break;
      case 'click':   this.tone(740, 740, 0.06, 'sine', 0.14); break;
      case 'heart':   this.tone(220, 140, 0.30, 'sawtooth', 0.10); break;
      case 'fail':    this.tone(420, 170, 0.45, 'sawtooth', 0.13);
                      this.tone(300, 120, 0.45, 'square', 0.08, 0.08); break;
      case 'win':     [523, 659, 784, 1047].forEach((f, i) =>
                        this.tone(f, f, 0.16, 'triangle', 0.16, i * 0.12)); break;
    }
  }
};

/* ---------------- Seeded RNG ---------------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- Difficulty bands ---------------- */
function levelConfig(level) {
  let t;
  if (level <= 20) {
    t = (level - 1) / 19;
    return { key: 'easy',   label: 'Easy',   cols: 5, rows: 6, minA: 7,  maxA: 12, maxLen: 2 };
  }
  if (level <= 100) {
    t = (level - 21) / 79;
    return { key: 'normal', label: 'Normal', cols: 6, rows: 7, minA: 13, maxA: 22, maxLen: 3 };
  }
  if (level <= 300) {
    t = (level - 101) / 199;
    return { key: 'hard',   label: 'Hard',   cols: 7, rows: 8, minA: 22, maxA: 34, maxLen: 3 };
  }
  t = (level - 301) / 199;
  return { key: 'expert', label: 'Expert', cols: 8, rows: 9, minA: 34, maxA: 48, maxLen: 3 };
}

/* ---------------- Puzzle generator ----------------
   Built in reverse-removal order: each arrow's exit path is kept
   clear of arrows placed BEFORE it, so removing arrows in reverse
   order of placement always solves the board -> always solvable. */
function bandProgress(level) {
  if (level <= 20)   return (level - 1) / 19;
  if (level <= 100)  return (level - 21) / 79;
  if (level <= 300)  return (level - 101) / 199;
  return (level - 301) / 199;
}

function generateLayout(level) {
  const cfg = levelConfig(level);
  const rng = mulberry32(((level * 2654435761) >>> 0) ^ 0x9E3779B9);
  const target = Math.round(cfg.minA + bandProgress(level) * (cfg.maxA - cfg.minA));
  let best = null;

  for (let attempt = 0; attempt < 10; attempt++) {
    const occupied = new Set();
    const arrows = [];
    let tries = 0;
    const maxTries = target * 90;

    while (arrows.length < target && tries < maxTries) {
      tries++;
      const len = pickLen(rng, cfg.maxLen);
      const dir = Math.floor(rng() * 4);
      const D = DIRS[dir];
      const cols = cfg.cols, rows = cfg.rows;

      // head position bounds so tail cells stay on the board
      let c0 = 0, c1 = cols - 1, r0 = 0, r1 = rows - 1;
      if (D.dc > 0) c0 = len - 1;
      if (D.dc < 0) c1 = cols - len;
      if (D.dr > 0) r0 = len - 1;
      if (D.dr < 0) r1 = rows - len;
      if (c0 > c1 || r0 > r1) continue;

      const c = c0 + Math.floor(rng() * (c1 - c0 + 1));
      const r = r0 + Math.floor(rng() * (r1 - r0 + 1));

      // all cells of this arrow must be free
      let ok = true;
      const cells = [];
      for (let k = 0; k < len && ok; k++) {
        const rr = r - D.dr * k, cc = c - D.dc * k;
        if (occupied.has(rr + ',' + cc)) ok = false;
        else cells.push(rr + ',' + cc);
      }
      if (!ok) continue;

      // exit path (in front of the head) must be clear of ALREADY placed arrows
      let cc = c + D.dc, rr = r + D.dr;
      while (cc >= 0 && cc < cols && rr >= 0 && rr < rows) {
        if (occupied.has(rr + ',' + cc)) { ok = false; break; }
        cc += D.dc; rr += D.dr;
      }
      if (!ok) continue;

      cells.forEach(k => occupied.add(k));
      arrows.push({ r, c, dir, len, cells });
    }

    if (!best || arrows.length > best.arrows.length) {
      best = { cols: cfg.cols, rows: cfg.rows, arrows, target };
    }
    if (best.arrows.length >= target) break;
  }

  best.arrows.forEach((a, i) => (a.id = i));
  return best;
}

function pickLen(rng, maxLen) {
  const r = rng();
  if (maxLen === 2) return r < 0.62 ? 1 : 2;
  if (r < 0.55) return 1;
  if (r < 0.87) return 2;
  return 3;
}

/* ---------------- DOM refs ---------------- */
const $ = id => document.getElementById(id);
const screens = {
  home: $('screen-home'),
  worlds: $('screen-worlds'),
  levels: $('screen-levels'),
  game: $('screen-game')
};
const boardEl = $('board');
const boardWrap = $('board-wrap');

/* ---------------- App state ---------------- */
const state = {
  screen: 'home',
  selLevel: 1,
  curWorld: null,
  game: null // active game object
};

function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
  state.screen = name;
  if (name === 'home') renderHomeStats();
  if (name === 'worlds') buildWorldsMap();
}

function showOverlay(id) { $(id).classList.add('show'); }
function hideOverlay(id) { $(id).classList.remove('show'); }
function hideAllOverlays() {
  document.querySelectorAll('.overlay').forEach(o => o.classList.remove('show'));
}

/* ---------------- Level select ---------------- */
function levelStatus(level, maxCompleted) {
  if (level <= maxCompleted) return 'done';
  if (level === maxCompleted + 1) return 'open';
  return 'lock';
}

const LOCK_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5 10 18 19.5 6.5"/></svg>';
const HEART_SVG = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="#ff5e6c" stroke="#c6303f" stroke-width="1.2"/></svg>';

function tileStars(n) {
  let s = '<div class="tile-stars">';
  for (let i = 1; i <= 3; i++) s += '<span class="ts' + (i <= n ? ' on' : '') + '"></span>';
  return s + '</div>';
}

function buildLevelsGrid(world) {
  const grid = $('levels-grid');
  grid.innerHTML = '';
  const frag = document.createDocumentFragment();

  for (let lv = world.from; lv <= world.to; lv++) {
    const cfg = levelConfig(lv);
    const st = levelStatus(lv, save.maxCompleted);
    const tile = document.createElement('button');
    tile.className = 'lvl-tile lvl-' + st;
    tile.dataset.level = lv;

    if (st === 'done') {
      tile.innerHTML = '<span>' + lv + '</span>' + tileStars(levelStars(lv));
      tile.setAttribute('aria-label', 'Level ' + lv + ' completed, ' + levelStars(lv) + ' stars');
    } else if (st === 'open') {
      tile.innerHTML = '<span>' + lv + '</span><span class="diff-tag">' + cfg.label + '</span>';
      tile.setAttribute('aria-label', 'Level ' + lv + ' unlocked');
    } else {
      tile.innerHTML = LOCK_SVG + '<span class="diff-tag">' + lv + '</span>';
      tile.setAttribute('aria-label', 'Level ' + lv + ' locked');
      tile.disabled = true;
    }
    frag.appendChild(tile);
  }
  grid.appendChild(frag);
}

function onLevelTileClick(e) {
  const tile = e.target.closest('.lvl-tile');
  if (!tile || tile.disabled) return;
  Sound.play('click');
  selectLevel(parseInt(tile.dataset.level, 10));
}

function selectLevel(lv) {
  state.selLevel = lv;
  document.querySelectorAll('.lvl-tile').forEach(t => {
    t.classList.toggle('lvl-sel', parseInt(t.dataset.level, 10) === lv);
  });
  const startBtn = $('btn-start-level');
  startBtn.disabled = levelStatus(lv, save.maxCompleted) === 'lock';
  startBtn.querySelector('span').textContent = 'START LEVEL ' + lv;
}

function openLevelSelect(world) {
  state.curWorld = world || worldOf(Math.min(save.maxCompleted + 1, TOTAL_LEVELS));
  const w = state.curWorld;
  const scr = screens.levels;
  WORLDS.forEach(x => scr.classList.remove('theme-' + x.theme));
  scr.classList.add('theme-' + w.theme);
  $('levels-title').textContent = w.name.toUpperCase();

  buildLevelsGrid(w);
  const next = Math.min(Math.max(save.maxCompleted + 1, w.from), w.to);
  showScreen('levels');
  selectLevel(next);
  const tile = document.querySelector('.lvl-tile[data-level="' + next + '"]');
  if (tile) setTimeout(() => tile.scrollIntoView({ block: 'center' }), 60);
}

function openWorlds() {
  showScreen('worlds');
}

/* ---------------- World map ---------------- */
function buildWorldsMap() {
  const list = $('worlds-list');
  list.innerHTML = '';
  $('bar-stars').textContent = totalStars();

  WORLDS.forEach((w, idx) => {
    const unlocked = worldUnlocked(w);
    const pct = worldPercent(w);
    const btn = document.createElement('button');
    btn.className = 'world-card theme-' + w.theme + (unlocked ? '' : ' locked');
    btn.style.animationDelay = (idx * 0.07) + 's';
    btn.setAttribute('aria-label', w.name + (unlocked ? '' : ' locked'));
    btn.innerHTML =
      '<span class="world-art">' + WORLD_ART[w.theme] + '</span>' +
      '<span class="world-info">' +
        '<span class="world-name">' + w.name + '</span>' +
        '<span class="world-range">Levels ' + w.from + '\u2013' + w.to + '</span>' +
        '<span class="world-bar"><span class="world-bar-fill" style="width:' + pct + '%"></span></span>' +
        '<span class="world-meta"><span>' + pct + '% completed</span>' +
        '<span class="wm-stars">' +
          '<svg viewBox="0 0 24 24" width="12" height="12"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8Z" fill="#ffd94d" stroke="#c79a00"/></svg>' +
          worldStars(w) + ' / ' + ((w.to - w.from + 1) * 3) +
        '</span></span>' +
      '</span>' +
      (unlocked ? '' : '<span class="world-lock">' + LOCK_SVG + '</span>');
    btn.addEventListener('click', () => {
      if (!unlocked) {
        Sound.play('blocked');
        btn.classList.add('shake-x');
        setTimeout(() => btn.classList.remove('shake-x'), 450);
        return;
      }
      Sound.play('click');
      openLevelSelect(w);
    });
    list.appendChild(btn);
  });
}

/* ---------------- Game session ---------------- */
function startGame(level) {
  hideAllOverlays();
  showScreen('game');

  const layout = generateLayout(level);
  const g = {
    level,
    cols: layout.cols,
    rows: layout.rows,
    cfg: levelConfig(level),
    arrows: layout.arrows.map(a => ({ ...a, cells: a.cells.slice() })),
    cellMap: new Map(),
    hearts: 3,
    moves: 0,
    over: false,
    paused: false,
    cell: 40,
    els: new Map() // arrow id -> element
  };
  g.remaining = g.arrows.length;
  g.targetMoves = g.arrows.length; // minimum possible moves = number of arrows
  g.initial = layout.arrows.map(a => ({ ...a }));

  g.arrows.forEach(a => a.cells.forEach(k => g.cellMap.set(k, a.id)));
  state.game = g;

  // HUD
  $('hud-level-num').textContent = level;
  const diffEl = $('hud-diff');
  diffEl.textContent = g.cfg.label.toUpperCase();
  diffEl.className = 'hud-diff ' + g.cfg.key;
  renderHearts(g);
  $('hud-arrows').textContent = g.remaining;
  $('hint-count').textContent = save.hints;
  $('btn-hint').disabled = save.hints <= 0;

  buildBoard();
}

function renderHearts(g) {
  const wrap = $('hearts');
  wrap.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const span = document.createElement('span');
    span.className = 'heart' + (i >= g.hearts ? ' lost' : '');
    span.innerHTML = HEART_SVG;
    wrap.appendChild(span);
  }
}

function computeCell(g) {
  const w = boardWrap.clientWidth - 16;
  const h = boardWrap.clientHeight - 16;
  const gap = BASE_GAP;
  const cw = Math.floor((w - 2 * PAD - (g.cols - 1) * gap) / g.cols);
  const ch = Math.floor((h - 2 * PAD - (g.rows - 1) * gap) / g.rows);
  return Math.max(22, Math.min(56, Math.min(cw, ch)));
}

function buildBoard() {
  const g = state.game;
  g.cell = computeCell(g);
  const gap = BASE_GAP;

  boardEl.innerHTML = '';
  boardEl.style.gridTemplateColumns = 'repeat(' + g.cols + ', ' + g.cell + 'px)';
  boardEl.style.gridTemplateRows = 'repeat(' + g.rows + ', ' + g.cell + 'px)';
  boardEl.style.gap = gap + 'px';

  for (let i = 0; i < g.cols * g.rows; i++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    boardEl.appendChild(cell);
  }

  g.arrows.forEach(a => boardEl.appendChild(makeArrowEl(a, g.cell, gap, PAD, false)));
}

/* Builds an arrow element. Shared with the mini result preview. */
function makeArrowEl(a, cell, gap, pad, mini) {
  const D = DIRS[a.dir];
  const horizontal = D.dc !== 0;
  const lenPx = a.len * cell + (a.len - 1) * gap;
  const w = horizontal ? lenPx : cell;
  const h = horizontal ? cell : lenPx;

  const el = document.createElement('div');
  el.className = 'arrow';
  el.dataset.aid = a.id;
  el.style.width = w + 'px';
  el.style.height = h + 'px';
  // bounding box starts at the TAIL cell: for right/down arrows the tail
  // sits behind the head, so offset the box back by (len-1) cells
  const back = (a.len - 1) * (cell + gap);
  const boxLeft = pad + a.c * (cell + gap) - (D.dc > 0 ? back : 0);
  const boxTop = pad + a.r * (cell + gap) - (D.dr > 0 ? back : 0);
  el.style.left = boxLeft + 'px';
  el.style.top = boxTop + 'px';

  const inner = document.createElement('div');
  inner.className = 'arrow-inner';
  inner.style.width = lenPx + 'px';
  inner.style.height = cell + 'px';
  inner.style.transform = 'translate(-50%,-50%) rotate(' + D.angle + 'deg)';

  const body = document.createElement('div');
  body.className = 'arrow-body';
  const crossH = Math.max(6, cell * 0.44);
  body.style.height = crossH + 'px';
  body.style.borderRadius = (crossH / 2) + 'px 0 0 ' + (crossH / 2) + 'px';

  const head = document.createElement('div');
  head.className = 'arrow-head';
  head.style.width = Math.max(6, cell * 0.56) + 'px';
  head.style.height = Math.max(10, cell * 0.94) + 'px';

  inner.appendChild(body);
  inner.appendChild(head);
  el.appendChild(inner);

  if (!mini) {
    el.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      onArrowTap(a, el);
    });
  }
  return el;
}

/* ---------------- Gameplay logic ---------------- */
function isBlocked(a, g) {
  const D = DIRS[a.dir];
  let c = a.c + D.dc, r = a.r + D.dr;
  while (c >= 0 && c < g.cols && r >= 0 && r < g.rows) {
    if (g.cellMap.has(r + ',' + c)) return true;
    c += D.dc; r += D.dr;
  }
  return false;
}

function onArrowTap(a, el) {
  const g = state.game;
  if (!g || g.over || g.paused) return;

  if (isBlocked(a, g)) {
    Sound.play('blocked');
    el.classList.add('blocked');
    setTimeout(() => el.classList.remove('blocked'), 430);
    loseHeart(g);
  } else {
    Sound.play('whoosh');
    g.moves++;
    el.classList.add('selected');
    flyOut(a, el, g);
    g.remaining--;
    $('hud-arrows').textContent = g.remaining;
    if (g.remaining === 0) setTimeout(() => winLevel(g), 480);
  }
}

function flyOut(a, el, g) {
  const D = DIRS[a.dir];
  a.cells.forEach(k => g.cellMap.delete(k));
  g.els.set(a.id, el);

  // distance from head cell to just past the board edge
  let steps;
  if (D.dc > 0) steps = g.cols - a.c;
  else if (D.dc < 0) steps = a.c + 1;
  else if (D.dr > 0) steps = g.rows - a.r;
  else steps = a.r + 1;
  const dist = (steps + 0.6) * (g.cell + BASE_GAP) + g.cell;

  requestAnimationFrame(() => {
    el.style.transform = 'translate(' + (D.dc * dist) + 'px,' + (D.dr * dist) + 'px)';
    el.style.opacity = '0';
  });
  setTimeout(() => el.remove(), 420);
}

function loseHeart(g) {
  if (g.over) return;
  g.hearts--;
  Sound.play('heart');
  renderHearts(g);
  const hearts = document.querySelectorAll('#hearts .heart');
  if (hearts[g.hearts]) hearts[g.hearts].classList.add('pop');
  if (g.hearts <= 0) {
    g.over = true;
    setTimeout(() => {
      Sound.play('fail');
      showOverlay('overlay-failed');
    }, 650);
  }
}

function useHint() {
  const g = state.game;
  if (!g || g.over || g.paused || save.hints <= 0) return;
  const movable = g.arrows.filter(a => !isBlocked(a, g));
  if (movable.length === 0) return;

  save.hints--;
  persist();
  $('hint-count').textContent = save.hints;
  $('btn-hint').disabled = save.hints <= 0;
  Sound.play('click');

  const pick = movable[Math.floor(Math.random() * movable.length)];
  const el = boardEl.querySelector('.arrow[data-aid="' + pick.id + '"]');
  if (el) {
    el.classList.add('hinted');
    setTimeout(() => el.classList.remove('hinted'), 1800);
  }
}

/* ---------------- Win / complete ---------------- */
/* 3 stars: target moves (one per arrow) and no hearts lost.
   2 stars: 1 heart lost with few extra moves, or no hearts lost with
            a moderate number of extra moves.
   1 star:  anything above that. */
function computeStars(g) {
  const extra = g.moves - g.targetMoves;   // moves can never be below target
  const heartsLost = 3 - g.hearts;
  if (heartsLost === 0 && extra <= 0) return 3;
  const smallExtra = Math.max(2, Math.ceil(g.targetMoves * 0.25));
  if ((heartsLost <= 1 && extra <= smallExtra) ||
      (heartsLost === 0 && extra <= Math.ceil(g.targetMoves * 0.5))) return 2;
  return 1;
}

function renderWinStars(earned) {
  const items = [$('win-star-1'), $('win-star-2'), $('win-star-3')];
  items.forEach((el, i) => {
    el.classList.remove('earned', 'dim');
    void el.getBoundingClientRect(); // force reflow so the animation restarts
    if (i < earned) {
      el.style.animationDelay = (0.2 + i * 0.3) + 's';
      el.classList.add('earned');
      setTimeout(() => Sound.tone(760 + i * 200, 920 + i * 200, 0.22, 'triangle', 0.2),
        280 + i * 300);
    } else {
      el.classList.add('dim');
    }
  });
}

function winLevel(g) {
  g.over = true;
  Sound.play('win');

  const stars = computeStars(g);
  const prevBest = levelStars(g.level);
  const newBest = stars > prevBest;
  if (newBest) save.stars[g.level] = stars;
  if (g.level > save.maxCompleted) save.maxCompleted = g.level;
  if (save.hints < 5) save.hints++;
  persist();

  renderWinStars(stars);
  $('complete-sub').textContent = 'Level ' + g.level + ' cleared in ' + g.moves +
    ' moves (' + g.targetMoves + ' target) with ' + g.hearts + ' heart' +
    (g.hearts === 1 ? '' : 's') + ' left!' + (newBest ? ' New best!' : '');
  buildMiniPreview(g);
  $('btn-next-level').textContent = g.level >= TOTAL_LEVELS ? 'ALL LEVELS DONE!' : 'NEXT LEVEL';
  showOverlay('overlay-complete');
  launchConfetti();
}

function buildMiniPreview(g) {
  const box = $('mini-preview');
  box.innerHTML = '';
  const gap = 3;
  const maxW = Math.min(300, box.parentElement.clientWidth - 26);
  const mc = Math.max(7, Math.min(20, Math.floor((maxW - 2 * 4 - (g.cols - 1) * gap) / g.cols)));
  box.style.gridTemplateColumns = 'repeat(' + g.cols + ', ' + mc + 'px)';
  box.style.gridTemplateRows = 'repeat(' + g.rows + ', ' + mc + 'px)';
  box.style.gap = gap + 'px';

  for (let i = 0; i < g.cols * g.rows; i++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    box.appendChild(cell);
  }
  g.initial.forEach(a => box.appendChild(makeArrowEl(a, mc, gap, 4, true)));
}

function launchConfetti() {
  const box = $('confetti-container');
  box.innerHTML = '';
  const colors = ['#ffd94d', '#ff5e6c', '#35d07f', '#38b6ff', '#c792ff', '#ff9d3b', '#ffffff'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('div');
    p.className = 'confetti-piece';
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[Math.floor(Math.random() * colors.length)];
    p.style.animationDuration = (2.2 + Math.random() * 2.2) + 's';
    p.style.animationDelay = (Math.random() * 0.9) + 's';
    const s = 7 + Math.random() * 8;
    p.style.width = s + 'px';
    p.style.height = s * 1.5 + 'px';
    box.appendChild(p);
  }
  setTimeout(() => { box.innerHTML = ''; }, 5200);
}

/* ---------------- Home stats ---------------- */
function renderHomeStats() {
  $('stat-coins').textContent = save.coins;
  $('stat-stars').textContent = totalStars();
  $('bar-stars').textContent = totalStars();
  $('daily-coins').textContent = save.coins;
  const pct = Math.round(save.maxCompleted / TOTAL_LEVELS * 100);
  $('home-progress').textContent = 'Levels completed: ' + save.maxCompleted + ' / ' +
    TOTAL_LEVELS + ' (' + pct + '%) · ' + totalStars() + ' stars';
  $('daily-dot').classList.toggle('show', !dailyState().claimedToday);
}

/* ---------------- Daily rewards (7-day streak) ---------------- */
const DAILY_REWARDS = [50, 75, 100, 150, 200, 300, 500];

function dateStr(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}
function todayStr() { return dateStr(new Date()); }
function yesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dateStr(d);
}
/* One claim per calendar day. Consecutive days advance the streak and cycle
   through the 7 rewards; missing a full calendar day resets the streak. */
function dailyState() {
  const today = todayStr();
  if (save.daily.lastClaim === today) return { claimedToday: true, day: 0, reward: 0 };
  const pendingStreak = save.daily.lastClaim === yesterdayStr() ? save.daily.streak : 0;
  const day = (pendingStreak % 7) + 1;
  return { claimedToday: false, day, reward: DAILY_REWARDS[day - 1], nextStreak: pendingStreak + 1 };
}

function openDaily() {
  renderDaily();
  showOverlay('overlay-daily');
}

function renderDaily() {
  const st = dailyState();
  const cal = $('daily-calendar');
  cal.innerHTML = '';

  let todayCard, claimedUpTo;
  if (st.claimedToday) {
    todayCard = ((save.daily.streak - 1) % 7) + 1;
    claimedUpTo = todayCard;
  } else {
    todayCard = st.day;
    claimedUpTo = st.day - 1;
  }

  for (let i = 1; i <= 7; i++) {
    const card = document.createElement('div');
    card.className = 'day-card';
    if (i <= claimedUpTo) card.classList.add('claimed');
    if (i === todayCard && !st.claimedToday) card.classList.add('today');
    if (i === todayCard && st.claimedToday) card.classList.add('claimed');
    card.innerHTML =
      '<span class="d-label">DAY ' + i + '</span>' +
      '<span class="d-amount"><span class="coin-ic"></span>' + DAILY_REWARDS[i - 1] + '</span>' +
      '<span class="d-check">CLAIMED</span>';
    cal.appendChild(card);
  }

  const btn = $('btn-claim-daily');
  btn.textContent = st.claimedToday ? 'COME BACK TOMORROW' : 'CLAIM ' + st.reward + ' COINS';
  btn.disabled = st.claimedToday;
  renderHomeStats();
}

function claimDaily() {
  const st = dailyState();
  if (st.claimedToday) return;
  save.coins += st.reward;
  save.daily.lastClaim = todayStr();
  save.daily.streak = st.nextStreak;
  save.daily.history.push(todayStr());
  if (save.daily.history.length > 60) {
    save.daily.history = save.daily.history.slice(-60);
  }
  persist();
  Sound.play('win');
  renderDaily();
  coinBurst();
}

function coinBurst() {
  const panel = document.querySelector('#overlay-daily .panel');
  if (!panel) return;
  for (let i = 0; i < 14; i++) {
    const c = document.createElement('span');
    c.className = 'coin-fly';
    const ang = (Math.PI * 2 * i) / 14 + Math.random() * 0.4;
    const dist = 70 + Math.random() * 80;
    c.style.setProperty('--cx', Math.cos(ang) * dist + 'px');
    c.style.setProperty('--cy', (Math.sin(ang) * dist - 40) + 'px');
    c.style.animationDelay = (i * 0.03) + 's';
    panel.appendChild(c);
    setTimeout(() => c.remove(), 1400);
  }
}

/* ---------------- Pause / fail / menus ---------------- */
function pauseGame() {
  const g = state.game;
  if (!g || g.over) return;
  g.paused = true;
  syncSoundUI();
  showOverlay('overlay-pause');
}

function resumeGame() {
  const g = state.game;
  if (g) g.paused = false;
  hideOverlay('overlay-pause');
}

function restartLevel() {
  const g = state.game;
  if (!g) return;
  hideAllOverlays();
  startGame(g.level);
}

function goMainMenu() {
  state.game = null;
  hideAllOverlays();
  showScreen('home');
}

/* ---------------- Sound UI ---------------- */
function syncSoundUI() {
  document.querySelectorAll('.row-btn[data-sound]').forEach(btn => {
    const sw = btn.querySelector('.switch');
    if (sw) sw.classList.toggle('on', save.sound);
  });
  $('icon-sound-settings').innerHTML = soundIcon();
  $('icon-sound-pause').innerHTML = soundIcon();
}

function soundIcon() {
  return save.sound
    ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3Zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4Zm-2.5-8.8v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z"/></svg>'
    : '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3Zm18.4 3 2.1-2.1-1.4-1.4-2.1 2.1-2.1-2.1-1.4 1.4 2.1 2.1-2.1 2.1 1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4-2.1-2.1Z"/></svg>';
}

function toggleSound() {
  save.sound = !save.sound;
  persist();
  syncSoundUI();
  if (save.sound) Sound.play('click');
}

/* ---------------- Event wiring ---------------- */
function wire() {
  // Home
  $('btn-play').addEventListener('click', () => { Sound.play('click'); openWorlds(); });
  $('btn-levels').addEventListener('click', () => { Sound.play('click'); openWorlds(); });
  $('btn-daily').addEventListener('click', () => { Sound.play('click'); openDaily(); });
  $('btn-settings').addEventListener('click', () => { Sound.play('click'); syncSoundUI(); showOverlay('modal-settings'); });

  // Settings modal
  $('btn-close-settings').addEventListener('click', () => { hideOverlay('modal-settings'); Sound.play('click'); });
  $('btn-sound-toggle-settings').addEventListener('click', toggleSound);
  $('btn-reset-progress').addEventListener('click', () => {
    if (confirm('Reset ALL progress? Levels, stars, coins and daily rewards will be lost.')) {
      save = {
        maxCompleted: 0, sound: save.sound, hints: 3,
        stars: {}, coins: 0,
        daily: { lastClaim: '', streak: 0, history: [] }
      };
      persist();
      renderHomeStats();
      hideOverlay('modal-settings');
      Sound.play('click');
    }
  });

  // World map
  $('btn-worlds-back').addEventListener('click', () => { Sound.play('click'); showScreen('home'); });

  // Level select
  $('levels-grid').addEventListener('click', onLevelTileClick);
  $('btn-back-home').addEventListener('click', () => { Sound.play('click'); openWorlds(); });
  $('btn-start-level').addEventListener('click', () => { Sound.play('click'); startGame(state.selLevel); });

  // In-game actions
  $('btn-pause').addEventListener('click', () => { Sound.play('click'); pauseGame(); });
  $('btn-hint').addEventListener('click', useHint);
  $('btn-restart').addEventListener('click', () => { Sound.play('click'); restartLevel(); });

  // Pause overlay
  $('btn-resume').addEventListener('click', () => { Sound.play('click'); resumeGame(); });
  $('btn-sound-toggle-pause').addEventListener('click', toggleSound);
  $('btn-pause-restart').addEventListener('click', () => { Sound.play('click'); restartLevel(); });
  $('btn-pause-menu').addEventListener('click', () => { Sound.play('click'); goMainMenu(); });

  // Fail overlay
  $('btn-retry').addEventListener('click', () => { Sound.play('click'); restartLevel(); });
  $('btn-failed-menu').addEventListener('click', () => { Sound.play('click'); goMainMenu(); });

  // Complete overlay
  $('btn-next-level').addEventListener('click', () => {
    Sound.play('click');
    const g = state.game;
    if (g && g.level < TOTAL_LEVELS) startGame(g.level + 1);
    else goMainMenu();
  });
  $('btn-complete-menu').addEventListener('click', () => { Sound.play('click'); goMainMenu(); });

  // Daily rewards
  $('btn-claim-daily').addEventListener('click', claimDaily);
  $('btn-daily-close').addEventListener('click', () => { hideOverlay('overlay-daily'); Sound.play('click'); });

  // Unlock audio on first interaction (mobile browsers)
  document.addEventListener('pointerdown', () => Sound.ensure(), { once: false });

  // Prevent long-press context menu / double-tap zoom
  document.addEventListener('contextmenu', e => e.preventDefault());

  // Re-layout board on resize / rotation
  window.addEventListener('resize', () => {
    const g = state.game;
    if (!g || state.screen !== 'game') return;
    const newCell = computeCell(g);
    if (Math.abs(newCell - g.cell) < 2) return;
    g.cell = newCell;
    // rebuild static grid, keep flying arrows as-is
    const flying = new Set([...g.els.keys()]);
    g.arrows = g.arrows.filter(a => !flying.has(a.id));
    buildBoard();
  });
}

/* ---------------- Init ---------------- */
wire();
syncSoundUI();
showScreen('home');

// Daily rewards popup on open — only when today's reward is unclaimed
if (!dailyState().claimedToday) setTimeout(openDaily, 700);
