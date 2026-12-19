// Jahrgang – Musik-Zeitstrahl-Spiel. Spiellogik + Oberfläche.
'use strict';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const card = id => { const s = SONGS[id]; return { id, y: s[0], a: s[1], t: s[2], m: s[3] }; };
const year = id => SONGS[id][0];

const COLORS = ['#e4572e', '#17a398', '#e8b10c', '#5c9e31', '#7d5cf0', '#e0559b', '#2e7fd6', '#c8742a'];
const TIMER_MS = 10_000;
const MIN_YEAR = Math.min(...SONGS.map(s => s[0]));
const MAX_YEAR = Math.max(...SONGS.map(s => s[0]));
const STORE = 'jg.state.v2';

// ---------- Zustand ----------
function freshState() {
  return {
    screen: 'setup',
    settings: {
      teams: false, target: 10, market: 'ALL', from: MIN_YEAR, to: MAX_YEAR,
      players: [{ name: 'Spieler 1', members: '' }, { name: 'Spieler 2', members: '' }],
    },
    game: null,
  };
}
let S = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || freshState(); } catch { return freshState(); } })();
if (!S.settings) S = freshState();
localStorage.removeItem('jg.state.v1');

// Nur für die Oberfläche, wird nicht gespeichert
const U = {
  pending: null,        // Spieler-Index, der gerade seinen Token legen will
  peek: false,
  spModal: false,
  rulesOpen: false,
  toast: null,
  sp: { name: '', devices: [], loading: false, error: '' },
  track: {},            // cardId -> 'loading' | {uri,id} | null
  playing: false,
  fallback: false,
  guess: { t: '', a: '' },
  drag: null,
  renderPending: false,
  settle: false,        // kleine Einrast-Animation nach dem Ablegen
};

function save() { localStorage.setItem(STORE, JSON.stringify(S)); }

function toast(msg, kind = 'info') {
  U.toast = { msg, kind, at: Date.now() };
  render();
  const at = U.toast.at;
  setTimeout(() => { if (U.toast && U.toast.at === at) { U.toast = null; render(); } }, 4200);
}

const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

function poolFor(st) {
  const ids = [];
  SONGS.forEach((s, i) => {
    if (s[0] < st.from || s[0] > st.to) return;
    if (st.market === 'DE' && s[3] === 'US') return;
    if (st.market === 'US' && s[3] === 'DE') return;
    ids.push(i);
  });
  return ids;
}

// ---------- Spiellogik ----------
function draw(g) {
  if (!g.deck.length && g.discard.length) { g.deck = shuffle(g.discard); g.discard = []; }
  return g.deck.length ? g.deck.pop() : null;
}

function slotValid(timeline, slot, y) {
  const prev = timeline[slot - 1], next = timeline[slot];
  return (prev === undefined || year(prev) <= y) && (next === undefined || y <= year(next));
}

function insertSorted(timeline, id) {
  const y = year(id);
  let i = 0;
  while (i < timeline.length && year(timeline[i]) <= y) i++;
  timeline.splice(i, 0, id);
}

function log(msg) {
  const g = S.game;
  if (!g) return;
  g.log.unshift(msg);
  g.log = g.log.slice(0, 50);
}

function startGame() {
  const st = S.settings;
  const n = st.players.length;
  if (n < 2) { toast('Mindestens 2 ' + (st.teams ? 'Teams' : 'Spieler') + '.', 'error'); return; }
  const pool = shuffle(poolFor(st));
  if (pool.length < n * (st.target + 4)) { toast('Zu wenige Songs für diese Auswahl – Zeitraum oder Charts erweitern.', 'error'); return; }

  const g = {
    teams: st.teams, target: st.target, deck: pool, discard: [],
    players: [], turn: 0, startPlayer: 0, startDone: 0, round: 1,
    phase: 'start', current: null, slot: null, guess: null, check: null,
    challenges: [], timerEnd: 0, result: null, log: [], winner: null,
  };
  st.players.forEach((p, i) => g.players.push({
    name: (p.name || '').trim() || (st.teams ? 'Team ' : 'Spieler ') + (i + 1),
    members: st.teams ? (p.members || '').trim() : '',
    color: COLORS[i % COLORS.length], tokens: 1, timeline: [], start: null,
  }));
  g.players.forEach(P => { P.start = draw(g); });
  g.startPlayer = Math.floor(Math.random() * n);
  g.turn = g.startPlayer;
  g.current = g.players[g.turn].start;

  S.game = g;
  S.screen = 'game';
  resetTurnUi();
  log(`Ausgelost: ${g.players[g.turn].name} fängt an.`);
  render();
  toast(`Ausgelost: ${g.players[g.turn].name} fängt an!`);
  prepareTrack(g.current);
}

function resetTurnUi() {
  U.pending = null; U.peek = false; U.fallback = false; U.guess = { t: '', a: '' }; U.settle = false;
}

function checkWinner(preferIdx) {
  const g = S.game;
  const order = preferIdx !== undefined && preferIdx !== null ? [preferIdx, ...g.players.keys()] : [...g.players.keys()];
  for (const i of order) {
    if (g.players[i].timeline.length >= g.target) { g.winner = i; return true; }
  }
  return false;
}

// Startrunde: Startkarte hören, raten, aufdecken
function loginStart() {
  const g = S.game, P = g.players[g.turn];
  const c = card(g.current);
  g.guess = { t: U.guess.t.trim(), a: U.guess.a.trim() };
  g.check = MATCH.check(g.guess, c.a, c.t);
  P.timeline.push(g.current);
  const lines = [];
  if (g.check.ok) { P.tokens++; lines.push(`Richtig erkannt: +1 Token für ${P.name}!`); }
  else lines.push('Kein Token diesmal.');
  g.result = { lines, cardId: g.current, start: true };
  log(`Startkarte ${P.name}: ${c.a} – ${c.t} (${c.y})${g.check.ok ? ', +1 Token' : ''}`);
  g.phase = 'start-result';
  stopMusic();
}

function nextAfterStart() {
  const g = S.game;
  g.startDone++;
  resetTurnUi();
  g.guess = null; g.check = null; g.result = null;
  if (g.startDone < g.players.length) {
    g.turn = (g.turn + 1) % g.players.length;
    g.current = g.players[g.turn].start;
    g.phase = 'start';
  } else {
    g.turn = g.startPlayer;
    g.current = draw(g);
    g.phase = 'place';
    g.slot = null;
    log('Startrunde vorbei – los geht\'s!');
  }
  prepareTrack(g.current);
}

// Normaler Zug: Position + Titel + Interpret einloggen
function loginPlace() {
  const g = S.game;
  if (g.slot === null) { toast('Zieh die Karte erst in deine Zeitleiste.', 'error'); return; }
  const c = card(g.current);
  g.guess = { t: U.guess.t.trim(), a: U.guess.a.trim() };
  g.check = MATCH.check(g.guess, c.a, c.t);
  g.challenges = [];
  const anyone = g.players.some((P, i) => i !== g.turn && P.tokens > 0);
  if (anyone) {
    g.phase = 'tokens';
    g.timerEnd = Date.now() + TIMER_MS;
  } else {
    reveal();
  }
}

function reveal() {
  const g = S.game;
  if (g.phase !== 'tokens' && g.phase !== 'place') return;
  U.pending = null;
  const A = g.players[g.turn];
  const y = year(g.current);
  const c = card(g.current);
  const snap = A.timeline.slice();
  const lines = [];
  let gotCard = null;

  if (g.check.ok) { A.tokens++; lines.push(`${A.name} hat Titel und Interpret richtig: +1 Token.`); }

  const activeOk = slotValid(A.timeline, g.slot, y);
  let thief = null;
  if (activeOk) {
    A.timeline.splice(g.slot, 0, g.current);
    gotCard = g.turn;
    lines.push(`${A.name} lag richtig und behält die Karte.`);
  } else {
    lines.push(`${A.name} lag daneben.`);
    thief = g.challenges.find(ch => slotValid(A.timeline, ch.slot, y)) || null;
    if (thief) {
      insertSorted(g.players[thief.p].timeline, g.current);
      gotCard = thief.p;
      lines.push(`${g.players[thief.p].name} lag mit dem Token richtig und schnappt sich die Karte!`);
    } else {
      g.discard.push(g.current);
      lines.push('Die Karte fliegt raus.');
    }
  }
  if (g.challenges.length) lines.push(`${g.challenges.length === 1 ? 'Der gelegte Token ist' : 'Alle gelegten Token sind'} weg.`);
  let correctSlot = 0;
  while (correctSlot < snap.length && year(snap[correctSlot]) < y) correctSlot++;

  g.result = {
    lines, gotCard, cardId: g.current, snap, slot: g.slot, activeOk,
    challenges: g.challenges.slice(), thief: thief ? thief.p : null, correctSlot,
  };
  log(`${c.a} – ${c.t} (${c.y}): ${gotCard === null ? 'raus' : 'geht an ' + g.players[gotCard].name}${g.check.ok ? ' · +1 Token für ' + A.name : ''}`);
  g.phase = 'result';
  stopMusic();
  if (checkWinner(gotCard)) { S.screen = 'over'; }
}

function nextTurn() {
  const g = S.game;
  g.turn = (g.turn + 1) % g.players.length;
  if (g.turn === g.startPlayer) g.round++;
  g.current = draw(g);
  g.phase = 'place'; g.slot = null; g.challenges = []; g.guess = null; g.check = null; g.result = null;
  resetTurnUi();
  if (g.current === null) { toast('Der Stapel ist leer – Spiel vorbei.', 'error'); S.screen = 'over'; return; }
  prepareTrack(g.current);
}

// ---------- Spotify-Steuerung ----------
async function prepareTrack(id) {
  if (id === null || id === undefined || !SP.isLoggedIn()) return;
  if (U.track[id] !== undefined) return;
  U.track[id] = 'loading';
  render();
  try {
    const c = card(id);
    U.track[id] = await SP.resolve(c.a, c.t);
  } catch (e) {
    delete U.track[id];
    toast('Spotify-Suche fehlgeschlagen: ' + e.message, 'error');
    return;
  }
  const g = S.game;
  if (g && g.current === id && U.track[id] === null && (g.phase === 'place' || g.phase === 'start') && g.slot === null) {
    // Song nicht auf Spotify gefunden: kostenlos durch einen neuen ersetzen
    g.discard.push(id);
    g.current = draw(g);
    if (g.phase === 'start') g.players[g.turn].start = g.current;
    toast('Ein Song war auf Spotify nicht auffindbar und wurde ersetzt.');
    render();
    prepareTrack(g.current);
    return;
  }
  render();
}

async function playCurrent() {
  const g = S.game;
  if (!g || g.current === null) return;
  if (!SP.isLoggedIn()) { toast('Nicht mit Spotify verbunden. Verbinde dich oben rechts – oder nutze „Song-Info für DJ“.', 'error'); return; }
  let t = U.track[g.current];
  if (t === undefined || t === 'loading') {
    try { t = U.track[g.current] = await SP.resolve(card(g.current).a, card(g.current).t); }
    catch (e) { toast('Spotify-Suche fehlgeschlagen: ' + e.message, 'error'); return; }
  }
  if (!t) { prepareTrack(g.current); return; }
  try {
    await SP.play(t.uri);
    U.playing = true; U.fallback = false;
    render();
  } catch (e) {
    if (e.reason === 'PREMIUM_REQUIRED' || e.status === 403) {
      U.fallback = true;
      toast('Fernsteuern braucht Spotify Premium. Nutze „In Spotify öffnen“ (nur der DJ schaut aufs Handy).', 'error');
    } else if (e.reason === 'NO_ACTIVE_DEVICE' || e.status === 404) {
      toast('Kein aktives Spotify-Gerät. Öffne Spotify auf Handy/PC, spiel kurz irgendwas an und wähle das Gerät oben rechts.', 'error');
      U.spModal = true; loadSpotifyInfo();
    } else {
      toast('Abspielen fehlgeschlagen: ' + e.message, 'error');
    }
    render();
  }
}

async function stopMusic() {
  if (!U.playing) return;
  U.playing = false;
  try { await SP.pause(); } catch { /* egal */ }
  render();
}

async function loadSpotifyInfo() {
  if (!SP.isLoggedIn()) return;
  U.sp.loading = true; U.sp.error = ''; render();
  try {
    const [me, devs] = await Promise.all([SP.me().catch(() => null), SP.devices()]);
    U.sp.name = (me && (me.display_name || me.id)) || 'verbunden';
    U.sp.devices = devs;
    if (!SP.getDevice() || !devs.some(d => d.id === SP.getDevice())) {
      const active = devs.find(d => d.is_active) || devs[0];
      SP.setDevice(active ? active.id : '');
    }
  } catch (e) {
    U.sp.error = e.message;
  }
  U.sp.loading = false;
  render();
}

// ---------- Aktionen ----------
const ACTIONS = {
  // Setup
  'add-player'() {
    const st = S.settings;
    if (st.players.length < 8) st.players.push({ name: (st.teams ? 'Team ' : 'Spieler ') + (st.players.length + 1), members: '' });
  },
  'remove-player'(el) { const i = +el.dataset.i; if (S.settings.players.length > 2) S.settings.players.splice(i, 1); },
  'set-teams'(el) {
    const st = S.settings, teams = el.dataset.v === '1';
    if (st.teams === teams) return;
    st.teams = teams;
    st.players.forEach((p, i) => {
      if (/^(Spieler|Team) \d+$/.test(p.name)) p.name = (teams ? 'Team ' : 'Spieler ') + (i + 1);
    });
  },
  'set-market'(el) { S.settings.market = el.dataset.v; },
  'start'() { startGame(); },
  'toggle-rules'() { U.rulesOpen = !U.rulesOpen; },

  // Spotify
  'sp-save-id'() {
    const v = ($('#sp-client') || {}).value || '';
    if (!/^[0-9a-f]{32}$/i.test(v.trim())) { toast('Die Client-ID hat 32 Zeichen (Zahlen und Buchstaben a–f).', 'error'); return; }
    SP.setClientId(v); toast('Client-ID gespeichert. Jetzt mit Spotify verbinden.');
  },
  'sp-change-id'() { SP.setClientId(''); SP.logout(); },
  async 'sp-login'() { try { await SP.login(); } catch (e) { toast(e.message, 'error'); } },
  'sp-logout'() { SP.logout(); U.sp = { name: '', devices: [], loading: false, error: '' }; U.track = {}; },
  'sp-open'() { U.spModal = true; loadSpotifyInfo(); },
  'sp-close'() { U.spModal = false; },
  'sp-refresh'() { loadSpotifyInfo(); },
  'sp-device'(el) { SP.setDevice(el.dataset.id); toast('Gerät gewählt: ' + el.dataset.name); },
  async 'sp-test'() {
    const id = SONGS.findIndex(s => s[2] === 'Never Gonna Give You Up');
    try {
      const t = await SP.resolve(SONGS[id][1], SONGS[id][2]);
      if (!t) { toast('Testsong nicht gefunden.', 'error'); return; }
      await SP.play(t.uri);
      toast('Läuft? Dann passt alles. (Pausiert in 5 Sekunden)');
      setTimeout(() => SP.pause().catch(() => {}), 5000);
    } catch (e) {
      toast(e.reason === 'PREMIUM_REQUIRED' ? 'Fernsteuern braucht Spotify Premium.' : 'Test fehlgeschlagen: ' + e.message, 'error');
    }
  },

  // Musik
  'play'() { playCurrent(); },
  'pause'() { stopMusic(); },
  'open-link'() {
    const t = U.track[S.game.current];
    if (t && t.id) window.open('spotify:track:' + t.id, '_blank');
  },
  'peek'() { U.peek = !U.peek; },

  // Startrunde
  'login-start'() { loginStart(); },
  'next-start'() { nextAfterStart(); },

  // Zug
  'slot'(el) {
    const g = S.game, i = +el.dataset.i;
    if (g.phase === 'place') { g.slot = i; U.settle = true; return; }
    if (g.phase === 'tokens' && U.pending !== null) placeToken(U.pending, i);
  },
  'login'() { loginPlace(); },
  'token-select'(el) {
    const g = S.game, p = +el.dataset.p;
    if (g.phase !== 'tokens' || g.players[p].tokens < 1 || g.challenges.some(c => c.p === p)) return;
    U.pending = U.pending === p ? null : p;
  },
  'token-withdraw'(el) {
    const g = S.game, p = +el.dataset.p;
    if (g.phase !== 'tokens') return;
    if (U.pending !== null && U.pending !== p) {
      toast(`Die Lücke gehört schon ${g.players[p].name} – nimm eine andere oder zieh zurück.`, 'error');
      return;
    }
    const idx = g.challenges.findIndex(c => c.p === p);
    if (idx >= 0) { g.challenges.splice(idx, 1); g.players[p].tokens++; }
  },
  'reveal-now'() { reveal(); },
  'next'() { nextTurn(); },

  'quit'() {
    if (!confirm('Spiel wirklich beenden?')) return;
    stopMusic(); S.game = null; S.screen = 'setup';
  },
  'again'() { stopMusic(); startGame(); },
  'to-setup'() { stopMusic(); S.game = null; S.screen = 'setup'; },
};

function placeToken(p, slot) {
  const g = S.game;
  if (Date.now() > g.timerEnd) return;
  if (slot === g.slot) { toast('Da liegt schon die Karte.', 'error'); return; }
  const owner = g.challenges.find(c => c.slot === slot);
  if (owner) { toast(`Die Lücke gehört schon ${g.players[owner.p].name} – nimm eine andere oder zieh zurück.`, 'error'); return; }
  const P = g.players[p];
  if (P.tokens < 1) return;
  P.tokens--;
  g.challenges.push({ p, slot });
  U.pending = null;
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  await fn(el);
  render();
});

document.addEventListener('input', e => {
  const el = e.target, b = el.dataset.bind;
  if (b === 'pname') { S.settings.players[+el.dataset.i].name = el.value; save(); }
  else if (b === 'pmembers') { S.settings.players[+el.dataset.i].members = el.value; save(); }
  else if (b === 'guess-t') U.guess.t = el.value;
  else if (b === 'guess-a') U.guess.a = el.value;
});
document.addEventListener('change', e => {
  const el = e.target, b = el.dataset.bind;
  if (b === 'target') S.settings.target = +el.value;
  else if (b === 'from') S.settings.from = Math.min(+el.value, S.settings.to);
  else if (b === 'to') S.settings.to = Math.max(+el.value, S.settings.from);
  else return;
  render();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && (U.spModal || U.peek)) { U.spModal = false; U.peek = false; render(); }
  if (e.key === 'Enter' && e.target.dataset && /^guess-/.test(e.target.dataset.bind || '')) {
    const btn = document.querySelector('[data-act="login"], [data-act="login-start"]');
    if (btn && !btn.disabled) btn.click();
  }
});

// ---------- Drag & Drop der Karte ----------
document.addEventListener('pointerdown', e => {
  const src = e.target.closest('[data-drag="card"]');
  const g = S.game;
  if (!src || !g || g.phase !== 'place' || e.button > 0) return;
  e.preventDefault();
  startDrag(src, e);
});

function realCards(tl) { return [...tl.querySelectorAll('.tcard[data-idx]')]; }

function startDrag(src, e) {
  const tl = document.querySelector('.timeline[data-drop]');
  if (!tl) return;
  const r = src.getBoundingClientRect();
  const ghost = src.cloneNode(true);
  ghost.classList.add('ghost-card');
  ghost.removeAttribute('data-drag');
  Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.appendChild(ghost);
  const fromTimeline = src.classList.contains('in-tl');
  src.classList.add(fromTimeline ? 'drag-gone' : 'drag-hidden');
  tl.classList.add('dragging');
  document.body.classList.add('is-dragging');
  const ph = document.createElement('div');
  ph.className = 'tcard placeholder';
  U.drag = { ghost, ph, tl, src, offX: e.clientX - r.left, offY: e.clientY - r.top, idx: null, lastX: e.clientX, tilt: 0, home: r };
  requestAnimationFrame(() => ghost.classList.add('lifted'));
  dragMove(e);
  document.addEventListener('pointermove', dragMove);
  document.addEventListener('pointerup', dragEnd);
  document.addEventListener('pointercancel', dragCancel);
}

function dropIndex(x, y, tl) {
  const tr = tl.getBoundingClientRect();
  if (y < tr.top - 150 || y > tr.bottom + 90 || x < tr.left - 80 || x > tr.right + 80) return null;
  const cards = realCards(tl);
  if (!cards.length) return 0;
  let best = null, bd = Infinity;
  cards.forEach((c, i) => {
    const r = c.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const d = Math.hypot(x - cx, (y - cy) * 2.2);
    if (d < bd) { bd = d; best = { i, cx }; }
  });
  return x < best.cx ? best.i : best.i + 1;
}

function movePlaceholder(idx) {
  const { tl, ph } = U.drag;
  const els = realCards(tl);
  const before = els.map(el => el.getBoundingClientRect());
  if (idx === null) ph.remove();
  else {
    const ref = els[idx] || null;
    if (ref) tl.insertBefore(ph, ref);
    else tl.appendChild(ph);
    ph.classList.remove('grow'); void ph.offsetWidth; ph.classList.add('grow');
  }
  // FLIP: die anderen Karten gleiten an ihren neuen Platz
  els.forEach((el, k) => {
    const a = before[k], b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (!dx && !dy) return;
    el.style.transition = 'none';
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    requestAnimationFrame(() => {
      el.style.transition = 'transform .28s cubic-bezier(.2,.9,.25,1.15)';
      el.style.transform = '';
    });
  });
}

function dragMove(e) {
  const d = U.drag;
  if (!d) return;
  const vx = e.clientX - d.lastX;
  d.lastX = e.clientX;
  d.tilt = Math.max(-14, Math.min(14, d.tilt * 0.7 + vx * 0.9));
  d.ghost.style.left = (e.clientX - d.offX) + 'px';
  d.ghost.style.top = (e.clientY - d.offY) + 'px';
  d.ghost.style.setProperty('--tilt', d.tilt.toFixed(1) + 'deg');
  const idx = dropIndex(e.clientX, e.clientY, d.tl);
  if (idx !== d.idx) { d.idx = idx; movePlaceholder(idx); }
}

function cleanupDrag() {
  document.removeEventListener('pointermove', dragMove);
  document.removeEventListener('pointerup', dragEnd);
  document.removeEventListener('pointercancel', dragCancel);
  document.body.classList.remove('is-dragging');
  const d = U.drag;
  U.drag = null;
  if (d) { d.ghost.remove(); d.ph.remove(); }
  if (U.renderPending) U.renderPending = false;
  render();
}

function flyGhostTo(rect, done) {
  const g = U.drag.ghost;
  g.classList.remove('lifted');
  g.classList.add('landing');
  Object.assign(g.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
  g.style.setProperty('--tilt', '0deg');
  setTimeout(done, 260);
}

function dragEnd() {
  const d = U.drag;
  if (!d) return;
  const g = S.game;
  if (d.idx === null) { dragCancel(); return; }
  const target = d.ph.getBoundingClientRect();
  flyGhostTo(target, () => {
    g.slot = d.idx;
    U.settle = true;
    cleanupDrag();
  });
}

function dragCancel() {
  const d = U.drag;
  if (!d) return;
  flyGhostTo(d.home, () => cleanupDrag());
}

// ---------- Timer ----------
setInterval(() => {
  const g = S.game;
  if (!g || S.screen !== 'game' || g.phase !== 'tokens') return;
  const left = g.timerEnd - Date.now();
  if (left <= 0) { reveal(); render(); return; }
  const num = $('#timer-num'), bar = $('#timer-bar');
  if (num) num.textContent = Math.ceil(left / 1000);
  if (bar) bar.style.width = (left / TIMER_MS * 100) + '%';
}, 100);

// ---------- Ansichten ----------
const initials = n => n.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();

function tokenBadge(n) {
  return `<span class="tokens" title="${n} Token"><span class="coin"></span>${n}</span>`;
}

function vinylSvg(size, spin) {
  return `<svg class="vinyl ${spin ? 'spin' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="48" fill="#141414"/>
    <circle cx="50" cy="50" r="38" fill="none" stroke="#2c2c2c" stroke-width="1.5"/>
    <circle cx="50" cy="50" r="30" fill="none" stroke="#2c2c2c" stroke-width="1.5"/>
    <circle cx="50" cy="50" r="18" fill="var(--accent)"/>
    <circle cx="50" cy="50" r="3" fill="#141414"/>
    <path d="M24 30 A32 32 0 0 1 44 19" stroke="#555" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

function header() {
  const logged = SP.isLoggedIn();
  const chip = logged
    ? `<button class="sp-chip on" data-act="sp-open"><span class="sp-led"></span>Spotify${U.sp.name ? ': ' + esc(U.sp.name) : ''}</button>`
    : `<button class="sp-chip" data-act="sp-open"><span class="sp-led"></span>Spotify verbinden</button>`;
  const quit = S.screen === 'game' ? `<button class="ghost small" data-act="quit">Spiel beenden</button>` : '';
  return `<header class="top">
    <div class="brand"><span class="brand-mark">${vinylSvg(28)}</span><span class="brand-name">Jahrgang</span><span class="brand-sub">das Musik-Zeitstrahl-Spiel</span></div>
    <div class="top-right">${quit}${chip}</div>
  </header>`;
}

function spPanel() {
  const cid = SP.getClientId();
  const uri = SP.redirectUri();
  if (!cid) {
    return `<div class="sp-panel">
      <h3>Spotify verbinden</h3>
      <p class="muted">Die Songs laufen über deine Spotify-App (Handy, PC oder Box) – die Website steuert sie nur fern. Dafür braucht es einmalig eine eigene, kostenlose Spotify-App-ID:</p>
      <ol class="steps">
        <li>Auf <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> mit deinem Spotify-Konto einloggen und <b>Create app</b> klicken.</li>
        <li>Name und Beschreibung frei wählen. Bei <b>Redirect URI</b> genau das hier eintragen:<br><code class="copy">${esc(uri)}</code></li>
        <li>Bei „Which API/SDKs are you planning to use?“ <b>Web API</b> anhaken, speichern.</li>
        <li>In den App-Einstellungen die <b>Client ID</b> kopieren und hier einfügen:</li>
      </ol>
      <div class="row"><input id="sp-client" placeholder="Client ID (32 Zeichen)" autocomplete="off" spellcheck="false"><button data-act="sp-save-id">Speichern</button></div>
      <p class="muted small">Hinweis: Fernsteuern geht nur mit Spotify Premium. Ohne Premium kannst du trotzdem spielen – dann öffnet der DJ die Songs per Link oder schaut die Song-Info an.</p>
    </div>`;
  }
  if (!SP.isLoggedIn()) {
    return `<div class="sp-panel">
      <h3>Spotify verbinden</h3>
      <p class="muted">Client-ID ist gespeichert. Jetzt einmal mit deinem Spotify-Konto anmelden.</p>
      <div class="row"><button class="primary sp-btn" data-act="sp-login">Mit Spotify anmelden</button><button class="ghost small" data-act="sp-change-id">Client-ID ändern</button></div>
      <p class="muted small">Die Seite muss über <code>${esc(uri)}</code> geöffnet sein (nicht „localhost“), sonst lehnt Spotify den Login ab.</p>
    </div>`;
  }
  const dev = SP.getDevice();
  const devs = U.sp.devices.length
    ? U.sp.devices.map(d => `<button class="device ${d.id === dev ? 'sel' : ''}" data-act="sp-device" data-id="${esc(d.id)}" data-name="${esc(d.name)}">
        <b>${esc(d.name)}</b><span>${esc(d.type)}${d.is_active ? ' · aktiv' : ''}</span></button>`).join('')
    : `<p class="muted small">${U.sp.loading ? 'Lade Geräte …' : 'Kein Gerät gefunden. Öffne Spotify auf deinem Handy oder PC, spiel kurz irgendwas an und klick auf „Aktualisieren“.'}</p>`;
  return `<div class="sp-panel">
    <h3>Spotify ist verbunden${U.sp.name ? ' – ' + esc(U.sp.name) : ''}</h3>
    ${U.sp.error ? `<p class="err small">${esc(U.sp.error)}</p>` : ''}
    <p class="muted small">Auf welchem Gerät sollen die Songs laufen?</p>
    <div class="devices">${devs}</div>
    <div class="row"><button class="ghost small" data-act="sp-refresh">Aktualisieren</button><button class="ghost small" data-act="sp-test">Test abspielen</button><button class="ghost small" data-act="sp-logout">Abmelden</button></div>
  </div>`;
}

function setupView() {
  const st = S.settings;
  const teams = st.teams;
  const pool = poolFor(st).length;
  const years = [];
  for (let y = MIN_YEAR; y <= MAX_YEAR; y++) years.push(y);
  const yearOpts = sel => years.map(y => `<option value="${y}" ${y === sel ? 'selected' : ''}>${y}</option>`).join('');
  const word = teams ? 'Team' : 'Spieler';
  const players = st.players.map((p, i) => `<div class="prow">
      <span class="pdot" style="background:${COLORS[i % COLORS.length]}"></span>
      <div class="pfields">
        <input id="pname-${i}" data-bind="pname" data-i="${i}" value="${esc(p.name)}" maxlength="20" aria-label="Name ${word} ${i + 1}">
        ${teams ? `<input id="pmem-${i}" class="members" data-bind="pmembers" data-i="${i}" value="${esc(p.members || '')}" maxlength="60" placeholder="Wer ist im Team? (optional)">` : ''}
      </div>
      <button class="icon" data-act="remove-player" data-i="${i}" ${st.players.length <= 2 ? 'disabled' : ''} title="Entfernen">✕</button>
    </div>`).join('');

  return `<main class="setup">
    <section class="hero">
      <h1>Hör rein. Schätz das Jahr.<br>Bau deine Zeitleiste.</h1>
      <p>Ein Song läuft – zieh die Karte an die Stelle in deiner Zeitleiste, wo du ihn vermutest, und tipp Titel und Interpret. Wer zuerst ${st.target} Karten richtig liegen hat, gewinnt.</p>
    </section>

    <div class="setup-grid">
      <section class="panel">${spPanel()}</section>

      <section class="panel">
        <h3>Spiel einstellen</h3>
        <div class="seg">
          <button class="${!teams ? 'sel' : ''}" data-act="set-teams" data-v="0">Jeder für sich</button>
          <button class="${teams ? 'sel' : ''}" data-act="set-teams" data-v="1">Teams</button>
        </div>
        <label class="lbl">${teams ? 'Teams' : 'Spieler'} (${st.players.length}/8)</label>
        <div class="plist">${players}</div>
        <button class="ghost small" data-act="add-player" ${st.players.length >= 8 ? 'disabled' : ''}>+ ${word} hinzufügen</button>
        ${teams ? '<p class="muted small">Jedes Team spielt wie ein Spieler: gemeinsame Zeitleiste, gemeinsame Token.</p>' : ''}

        <div class="opts">
          <label class="lbl">Karten zum Sieg
            <select data-bind="target">${[5, 6, 7, 8, 9, 10, 12, 15].map(n => `<option ${n === st.target ? 'selected' : ''}>${n}</option>`).join('')}</select>
          </label>
          <label class="lbl">Von <select data-bind="from">${yearOpts(st.from)}</select></label>
          <label class="lbl">Bis <select data-bind="to">${yearOpts(st.to)}</select></label>
        </div>
        <label class="lbl">Charts</label>
        <div class="seg">
          <button class="${st.market === 'ALL' ? 'sel' : ''}" data-act="set-market" data-v="ALL">Deutschland + USA</button>
          <button class="${st.market === 'DE' ? 'sel' : ''}" data-act="set-market" data-v="DE">Deutschland</button>
          <button class="${st.market === 'US' ? 'sel' : ''}" data-act="set-market" data-v="US">USA</button>
        </div>
        <p class="muted small">${pool} Songs im Stapel.</p>
        <button class="primary big" data-act="start">Spiel starten</button>
      </section>
    </div>

    <section class="panel rules">
      <button class="rules-toggle" data-act="toggle-rules">${U.rulesOpen ? '▾' : '▸'} So wird gespielt</button>
      ${U.rulesOpen ? rulesHtml() : ''}
    </section>
  </main>`;
}

function rulesHtml() {
  return `<div class="rules-body">
    <p><b>Ziel:</b> Als Erste:r die eingestellte Zahl an Karten (Standard 10) in der eigenen Zeitleiste haben – die Startkarte zählt mit. Das genaue Jahr muss man nicht kennen, nur ob ein Song älter oder neuer ist als die anderen.</p>
    <p><b>Start:</b> Die Reihenfolge wird ausgelost, dann geht es im Uhrzeigersinn. Alle starten mit 1 Token und einer verdeckten Startkarte. Reihum wird jede Startkarte abgespielt – wer Titel und Interpret richtig eintippt, bekommt +1 Token. Dann wird sie aufgedeckt und ist der Anfang der Zeitleiste.</p>
    <p><b>Dein Zug:</b> Song hören, Karte in die Zeitleiste ziehen, Titel und Interpret eintippen und alles zusammen einloggen. Titel und Interpret richtig (bei mehreren Artists reicht einer) = +1 Token – egal ob die Position stimmt. Nur wer am Zug ist, kann so Token verdienen.</p>
    <p><b>Token legen:</b> Nach dem Einloggen haben die anderen 10 Sekunden, um einen Token in deine Zeitleiste zu legen – dorthin, wo der Song ihrer Meinung nach wirklich hingehört. Wer zuerst auf einer Lücke liegt, hat sie; die anderen müssen eine andere Lücke nehmen oder ihren Token zurückziehen.</p>
    <p><b>Aufdecken:</b> Liegst du richtig, behältst du die Karte. Liegst du falsch und ein Token liegt richtig, bekommt dessen Besitzer die Karte. Sonst fliegt sie raus. Gelegte Token sind danach immer weg – egal ob richtig oder falsch. Token kann man nur dafür einsetzen.</p>
    <p><b>Gleiches Jahr</b> wie eine liegende Karte? Dann darf die Karte direkt davor oder dahinter.</p>
    <p><b>Teams:</b> Jedes Team spielt wie ein Spieler – gemeinsame Zeitleiste, gemeinsame Token.</p>
  </div>`;
}

function trackStatus(g) {
  if (!SP.isLoggedIn()) return `<span class="tstat off">Spotify nicht verbunden</span>`;
  const t = U.track[g.current];
  if (t === 'loading' || t === undefined) return `<span class="tstat">Song wird gesucht …</span>`;
  if (t === null) return `<span class="tstat off">Nicht gefunden</span>`;
  return `<span class="tstat ok">Song bereit</span>`;
}

function cardInner(c) {
  return `<span class="cy">${c.y}</span><span class="ct">${esc(c.t)}</span><span class="ca">${esc(c.a)}</span>`;
}
const mysteryInner = (txt = '') => `<span class="qm">?</span>${txt ? `<span class="tiny">${txt}</span>` : ''}`;

function scoreboard(g) {
  return `<div class="scores">${g.players.map((P, i) => `<div class="score ${i === g.turn ? 'active' : ''}" style="--pc:${P.color}">
      <div class="sname"><span class="pdot" style="background:${P.color}"></span>${esc(P.name)}</div>
      ${P.members ? `<div class="smembers">${esc(P.members)}</div>` : ''}
      <div class="sbar"><span style="width:${Math.min(100, P.timeline.length / g.target * 100)}%"></span></div>
      <div class="smeta">${P.timeline.length}/${g.target} Karten ${tokenBadge(P.tokens)}</div>
    </div>`).join('')}</div>`;
}

function djDeck(g) {
  const A = g.players[g.turn];
  const canPlay = g.phase === 'start' || g.phase === 'place' || g.phase === 'tokens';
  const t = U.track[g.current];
  const canLink = t && t.id;
  const title = g.phase === 'start' || g.phase === 'start-result'
    ? `Startrunde ${g.startDone + 1}/${g.players.length}: Startkarte von ${esc(A.name)}`
    : `${esc(A.name)} ist dran`;
  return `<div class="deck">
    <div class="deck-vinyl">${vinylSvg(96, U.playing)}</div>
    <div class="deck-body">
      <div class="who"><span class="pdot" style="background:${A.color}"></span>${title}</div>
      <div class="deck-btns">
        ${U.playing
          ? `<button class="primary" data-act="pause">❚❚ Pause</button>`
          : `<button class="primary" data-act="play" ${canPlay ? '' : 'disabled'}>▶ Song abspielen</button>`}
        ${U.fallback && canLink ? `<button data-act="open-link" title="Öffnet den Song in der Spotify-App – dort steht der Titel, also nur der DJ schaut hin">In Spotify öffnen</button>` : ''}
        <button class="ghost" data-act="peek" title="Zeigt Interpret und Titel – nur für den DJ">Song-Info für DJ</button>
      </div>
      <div class="deck-meta">${trackStatus(g)} · ${g.phase === 'start' || g.phase === 'start-result' ? 'Startrunde' : 'Runde ' + g.round} · ${g.deck.length} Karten im Stapel</div>
    </div>
  </div>`;
}

function guessInputs(btnAct, btnLabel, disabled) {
  return `<div class="guess">
    <label><span>Titel</span><input id="guess-t" data-bind="guess-t" value="${esc(U.guess.t)}" placeholder="Songtitel" autocomplete="off" spellcheck="false"></label>
    <label><span>Interpret</span><input id="guess-a" data-bind="guess-a" value="${esc(U.guess.a)}" placeholder="Artist (bei Features reicht einer)" autocomplete="off" spellcheck="false"></label>
    <button class="primary login" data-act="${btnAct}" ${disabled ? 'disabled' : ''}>${btnLabel}</button>
  </div>`;
}

function guessReview(g) {
  const c = card(g.result.cardId);
  const mark = ok => `<span class="mark ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</span>`;
  const shown = v => v ? `„${esc(v)}“` : '<i>leer</i>';
  return `<div class="review">
    <div>${mark(g.check.title)} Titel: ${shown(g.guess.t)} ${g.check.title ? '' : `<span class="muted">→ ${esc(c.t)}</span>`}</div>
    <div>${mark(g.check.artist)} Interpret: ${shown(g.guess.a)} ${g.check.artist ? '' : `<span class="muted">→ ${esc(c.a)}</span>`}</div>
  </div>`;
}

// Zeitleiste der Person am Zug
function boardTimeline(g) {
  const P = g.players[g.turn];
  const phase = g.phase;

  if (phase === 'start' || phase === 'start-result') {
    const revealed = phase === 'start-result';
    return `<div class="timeline">
      <div class="tcard ${revealed ? 'flip-in' : 'mystery q'}" style="--pc:${P.color}">${revealed ? cardInner(card(g.current)) : mysteryInner('Startkarte')}</div>
    </div>`;
  }

  if (phase === 'result') {
    const r = g.result;
    let html = '';
    for (let i = 0; i <= r.snap.length; i++) {
      const ch = r.challenges.find(c => c.slot === i);
      if (i === r.slot) {
        html += `<div class="tcard flip-in placed ${r.activeOk ? 'ok' : 'bad'}" style="--pc:${P.color}">${cardInner(card(r.cardId))}<span class="verdict">${r.activeOk ? '✓' : '✗'}</span></div>`;
      } else if (ch) {
        const C = g.players[ch.p];
        const win = r.thief === ch.p;
        html += `<div class="slot chal ${win ? 'win' : 'lose'}" style="--pc:${C.color}"><span class="chip-token" style="background:${C.color}">${esc(initials(C.name))}</span>${win ? '<span class="tiny">✓</span>' : ''}</div>`;
      } else if (!r.activeOk && r.thief === null && i === r.correctSlot) {
        html += `<div class="slot hint-here" title="Hier wäre es richtig gewesen"><span>hier</span></div>`;
      } else {
        html += `<div class="slot gap"></div>`;
      }
      if (i < r.snap.length) html += `<div class="tcard" style="--pc:${P.color}">${cardInner(card(r.snap[i]))}</div>`;
    }
    return `<div class="timeline">${html}</div>`;
  }

  const tl = P.timeline;
  const place = phase === 'place';
  let html = '';
  for (let i = 0; i <= tl.length; i++) {
    const ch = phase === 'tokens' ? g.challenges.find(c => c.slot === i) : null;
    if (g.slot === i) {
      html += place
        ? `<div class="tcard mystery q in-tl draggable ${U.settle ? 'settle' : ''}" data-drag="card" style="--pc:${P.color}">${mysteryInner('ziehen zum Verschieben')}</div>`
        : `<div class="tcard mystery q locked" style="--pc:${P.color}">${mysteryInner('eingeloggt')}</div>`;
    } else if (ch) {
      const C = g.players[ch.p];
      html += `<button class="slot chal" data-act="token-withdraw" data-p="${ch.p}" style="--pc:${C.color}" title="${esc(C.name)}: Token zurückziehen"><span class="chip-token drop-in" style="background:${C.color}">${esc(initials(C.name))}</span></button>`;
    } else {
      const can = place || (phase === 'tokens' && U.pending !== null);
      html += `<button class="slot gap ${can ? 'can' : ''}" ${can ? `data-act="slot" data-i="${i}"` : 'disabled'} aria-label="Lücke ${i + 1}"><span>+</span></button>`;
    }
    if (i < tl.length) html += `<div class="tcard" data-idx="${i}" style="--pc:${P.color}">${cardInner(card(tl[i]))}</div>`;
  }
  return `<div class="timeline" ${place ? 'data-drop' : ''}>${html}</div>`;
}

function handArea(g) {
  if (g.phase !== 'place' || g.slot !== null) return '';
  return `<div class="hand">
    <div class="tcard mystery q draggable hand-card" data-drag="card" style="--pc:${g.players[g.turn].color}">${mysteryInner('zieh mich')}</div>
    <p class="muted">Zieh die Karte in deine Zeitleiste – oder tipp auf eine Lücke <b>+</b>.</p>
  </div>`;
}

function phasePanel(g) {
  const A = g.players[g.turn];
  if (g.phase === 'start') {
    return `<div class="phase">
      <p><b>${esc(A.name)}:</b> Deine Startkarte läuft. Erkennst du sie? Titel und Interpret richtig = +1 Token. Leer lassen geht auch.</p>
      ${guessInputs('login-start', 'Einloggen &amp; aufdecken', false)}
    </div>`;
  }
  if (g.phase === 'start-result') {
    return `<div class="phase result ${g.check.ok ? 'good' : 'bad'}">
      <div class="big-card small flip-in">${cardInner(card(g.result.cardId))}</div>
      <div>${guessReview(g)}${g.result.lines.map(l => `<p><b>${esc(l)}</b></p>`).join('')}</div>
      <button class="primary" data-act="next-start">${g.startDone + 1 < g.players.length ? 'Nächste Startkarte' : 'Los geht\'s'}</button>
    </div>`;
  }
  if (g.phase === 'place') {
    return `<div class="phase">
      <p><b>${esc(A.name)}:</b> Karte einordnen, Titel und Interpret eintippen, dann alles zusammen einloggen. Danach haben die anderen 10 Sekunden für ihre Token.</p>
      ${guessInputs('login', 'Einloggen', g.slot === null)}
    </div>`;
  }
  if (g.phase === 'tokens') {
    const left = Math.max(0, g.timerEnd - Date.now());
    const others = g.players.map((P, i) => ({ P, i })).filter(x => x.i !== g.turn);
    const btns = others.map(({ P, i }) => {
      const placed = g.challenges.find(c => c.p === i);
      if (placed) return `<button class="tok-btn done" data-act="token-withdraw" data-p="${i}" style="--pc:${P.color}">${esc(P.name)} liegt ✓ <span class="tiny">zurückziehen</span></button>`;
      return `<button class="tok-btn ${U.pending === i ? 'sel' : ''}" data-act="token-select" data-p="${i}" style="--pc:${P.color}" ${P.tokens < 1 ? 'disabled' : ''}>${esc(P.name)} ${tokenBadge(P.tokens)}</button>`;
    }).join('');
    return `<div class="phase tokens-phase">
      <div class="timer"><span id="timer-num">${Math.ceil(left / 1000)}</span><div class="timer-track"><div id="timer-bar" style="width:${left / TIMER_MS * 100}%"></div></div></div>
      <p><b>Token legen!</b> Glaubt jemand, dass ${esc(A.name)} falsch liegt? Namen antippen, dann die Lücke, wo der Song wirklich hingehört. Wer zuerst liegt, hat die Lücke.</p>
      ${U.pending !== null ? `<p class="hint">${esc(g.players[U.pending].name)}: Tipp jetzt auf eine freie Lücke.</p>` : ''}
      <div class="tok-row">${btns}</div>
      <button class="ghost" data-act="reveal-now">Alle fertig – aufdecken</button>
    </div>`;
  }
  if (g.phase === 'result') {
    const r = g.result;
    const good = r.gotCard !== null;
    return `<div class="phase result ${good ? 'good' : 'bad'}">
      <div class="big-card small flip-in">${cardInner(card(r.cardId))}</div>
      <div>${guessReview(g)}${r.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>
      <button class="primary" data-act="next">Weiter</button>
    </div>`;
  }
  return '';
}

function gameView() {
  const g = S.game;
  const A = g.players[g.turn];
  const others = g.players.map((P, i) => i === g.turn ? '' : `<div class="mini" style="--pc:${P.color}">
      <div class="mini-name"><span class="pdot" style="background:${P.color}"></span>${esc(P.name)} ${tokenBadge(P.tokens)}</div>
      <div class="mini-years">${P.timeline.length ? P.timeline.map(id => `<span>${year(id)}</span>`).join('') : '<span class="muted">Startkarte noch verdeckt</span>'}</div>
    </div>`).join('');
  return `<main class="game">
    ${scoreboard(g)}
    ${djDeck(g)}
    <section class="board" style="--pc:${A.color}">
      <div class="board-title">Zeitleiste von ${esc(A.name)}<span class="muted small"> · ältere Songs links, neuere rechts</span></div>
      ${handArea(g)}
      ${boardTimeline(g)}
    </section>
    ${phasePanel(g)}
    <section class="others"><div class="board-title small">Die anderen</div>${others}</section>
    <details class="log"><summary>Spielverlauf</summary>${g.log.map(l => `<p>${esc(l)}</p>`).join('')}</details>
  </main>`;
}

function overView() {
  const g = S.game;
  if (!g) { S.screen = 'setup'; return setupView(); }
  const has = g.winner !== null && g.winner !== undefined;
  const title = has ? `${g.players[g.winner].name} gewinnt!` : 'Spiel vorbei';
  const sub = has ? `${g.target} Karten in der richtigen Reihenfolge – Respekt.` : 'Der Stapel ist leer.';
  const ranking = g.players.map((P, i) => ({ P, i })).sort((a, b) => b.P.timeline.length - a.P.timeline.length || b.P.tokens - a.P.tokens);
  const lastResult = g.result ? `<div class="phase result good">${g.result.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>` : '';
  return `<main class="over">
    <div class="over-head">${vinylSvg(120, true)}<div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div>
    ${lastResult}
    <section class="panel">
      ${ranking.map(({ P }, r) => `<div class="rank" style="--pc:${P.color}">
        <div class="rank-head"><span class="rank-n">${r + 1}.</span><span class="pdot" style="background:${P.color}"></span><b>${esc(P.name)}</b>${P.members ? `<span class="muted small">(${esc(P.members)})</span>` : ''}<span class="muted small">${P.timeline.length} Karten · ${P.tokens} Token</span></div>
        <div class="mini-cards">${P.timeline.map(id => `<div class="tcard sm" style="--pc:${P.color}">${cardInner(card(id))}</div>`).join('')}</div>
      </div>`).join('')}
    </section>
    <div class="row center"><button class="primary big" data-act="again">Nochmal mit denselben Leuten</button><button class="ghost" data-act="to-setup">Zum Start</button></div>
  </main>`;
}

function modals() {
  let html = '';
  if (U.spModal) {
    html += `<div class="modal-bg" data-act="sp-close"></div><div class="modal">${spPanel()}<div class="row right"><button data-act="sp-close">Schließen</button></div></div>`;
  }
  if (U.peek && S.game && S.game.current !== null) {
    const c = card(S.game.current);
    html += `<div class="modal-bg" data-act="peek"></div><div class="modal peek">
      <p class="muted small">Nur für den DJ – nicht den anderen zeigen!</p>
      <div class="peek-t">${esc(c.t)}</div><div class="peek-a">${esc(c.a)}</div>
      <p class="muted small">Ohne Spotify-Fernsteuerung: Song auf irgendeinem Dienst suchen und abspielen.</p>
      <div class="row right"><button data-act="peek">Verstecken</button></div></div>`;
  }
  if (U.toast) html += `<div class="toast ${U.toast.kind}">${esc(U.toast.msg)}</div>`;
  return html;
}

function render() {
  save();
  if (U.drag) { U.renderPending = true; return; }
  let view;
  if (S.screen === 'game' && S.game) view = gameView();
  else if (S.screen === 'over' && S.game) view = overView();
  else { S.screen = 'setup'; view = setupView(); }
  // Fokus und Cursor im gerade benutzten Eingabefeld behalten
  const f = document.activeElement;
  const fid = f && f.id && f.tagName === 'INPUT' ? f.id : null;
  const sel = fid ? [f.selectionStart, f.selectionEnd] : null;
  $('#app').innerHTML = header() + view + modals();
  if (fid) {
    const el = document.getElementById(fid);
    if (el) { el.focus(); try { el.setSelectionRange(sel[0], sel[1]); } catch { /* egal */ } }
  }
  U.settle = false;
}

// ---------- Start ----------
(async function init() {
  render();
  try {
    const err = await SP.handleRedirect();
    if (err) toast(err, 'error');
  } catch (e) { toast('Spotify-Login fehlgeschlagen: ' + e.message, 'error'); }
  if (SP.isLoggedIn()) {
    loadSpotifyInfo();
    if (S.game && S.screen === 'game') prepareTrack(S.game.current);
  }
  render();
})();
