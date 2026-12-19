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
  rulesOpen: false,
  toast: null,
  track: {},            // cardId -> 'loading' | {url} | null
  playing: false,
  autoKey: null,        // welcher Song zuletzt automatisch gestartet wurde
  netName: localStorage.getItem('jg.name') || '',
  netCode: '',
  netReady: false,      // Gast: erster Stand vom Host angekommen
  notice: null,         // Host: Fehlermeldung für einen Gast
  seenNotice: undefined,
  lastSig: null,
  guess: { t: '', a: '' },
  drag: null,
  renderPending: false,
  settle: false,        // kleine Einrast-Animation nach dem Ablegen
  tdrag: null,          // Token wird gerade gezogen
  covers: {},           // cardId -> Cover-Adresse | null
  revealing: null,      // Ergebnis, das gerade aufgedeckt wird
  revealed: null,
  revealRun: null,
  booted: false,
  turnSig: null, lastTurn: null, lastN: 0, turnAnim: null,
  ringRot: 0, ringFrom: 0,
};

function save() { if (NET.role !== 'guest') localStorage.setItem(STORE, JSON.stringify(S)); }
function loadLocal() { try { return JSON.parse(localStorage.getItem(STORE)) || freshState(); } catch { return freshState(); } }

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

const phaseKey = g => `${g.round}|${g.turn}|${g.startDone}|${g.phase}`;
const deckCount = g => typeof g.deck === 'number' ? g.deck : g.deck.length;
const HIDDEN = ['start', 'place', 'tokens'];

// Darf dieses Gerät (bzw. der Absender `from`) für Spieler p handeln?
function controls(p, from = NET.cid) {
  const list = S.game ? S.game.players : S.settings.players;
  const P = list[p];
  if (!P) return false;
  if (NET.role === 'local') return true;
  if (NET.role === 'host' && from === NET.cid) return !P.cid || P.cid === NET.cid;
  return !!P.cid && P.cid === from;
}

function startGame() {
  const st = S.settings;
  const n = st.players.length;
  if (n < 2) { toast(NET.role === 'host' ? 'Warte, bis mindestens ein Freund beigetreten ist.' : 'Mindestens 2 ' + (st.teams ? 'Teams' : 'Spieler') + '.', 'error'); return; }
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
    color: COLORS[i % COLORS.length], tokens: 1, timeline: [], start: null, cid: p.cid || null,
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
  U.pending = null; U.guess = { t: '', a: '' }; U.settle = false;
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
function loginStart(guess) {
  const g = S.game, P = g.players[g.turn];
  const c = card(g.current);
  g.guess = { t: String(guess.t || '').trim().slice(0, 120), a: String(guess.a || '').trim().slice(0, 120) };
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
function loginPlace(guess) {
  const g = S.game;
  if (g.slot === null) return 'Zieh die Karte erst in deine Zeitleiste.';
  const c = card(g.current);
  g.guess = { t: String(guess.t || '').trim().slice(0, 120), a: String(guess.a || '').trim().slice(0, 120) };
  g.check = MATCH.check(g.guess, c.a, c.t);
  g.challenges = [];
  const anyone = g.players.some((P, i) => i !== g.turn && P.tokens > 0);
  if (anyone) {
    g.phase = 'tokens';
    g.timerEnd = Date.now() + TIMER_MS;
  } else {
    reveal();
  }
  return null;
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
  checkWinner(gotCard); // Siegerehrung erst nach dem Aufdecken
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

// ---------- Musik (Apple-Ausschnitte im Browser) ----------
async function prepareTrack(id) {
  if (id === null || id === undefined) return;
  if (U.track[id] !== undefined && U.track[id] !== 'loading') { maybeAutoplay(id); return; }
  if (U.track[id] === 'loading') return;
  U.track[id] = 'loading';
  render();
  try {
    const c = card(id);
    U.track[id] = await MUSIC.resolve(c.a, c.t);
  } catch (e) {
    delete U.track[id];
    toast('Musiksuche fehlgeschlagen: ' + e.message + ' – Internet da?', 'error');
    render();
    return;
  }
  const g = S.game;
  if (g && g.current === id && U.track[id] === null && (g.phase === 'place' || g.phase === 'start') && g.slot === null) {
    // Kein Ausschnitt gefunden: kostenlos durch einen neuen Song ersetzen
    g.discard.push(id);
    g.current = draw(g);
    if (g.phase === 'start') g.players[g.turn].start = g.current;
    toast('Zu einem Song gab es keinen Ausschnitt – er wurde ersetzt.');
    render();
    prepareTrack(g.current);
    return;
  }
  if (U.track[id]) MUSIC.preload(U.track[id].url);
  maybeAutoplay(id);
  render();
}

function maybeAutoplay(id) {
  const g = S.game;
  if (!g || g.current !== id || !U.track[id] || U.track[id] === 'loading') return;
  if (g.phase !== 'start' && g.phase !== 'place') return;
  const k = phaseKey(g) + '|' + id;
  if (U.autoKey === k) return;
  U.autoKey = k;
  playCurrent(true, true);
}

// Song der aktuellen Karte: beim Gast kommt nur die Adresse vom Host, nicht der Titel
function curTrack(g) {
  if (NET.role !== 'guest') return U.track[g.current];
  if (g.trackState === 'ok') return { url: g.trackUrl };
  if (g.trackState === 'none') return null;
  return g.trackState === 'loading' ? 'loading' : undefined;
}

async function playCurrent(fromStart, quiet) {
  const g = S.game;
  if (!g || g.current === null) return;
  if (NET.role === 'guest') {
    const gt = curTrack(g);
    if (!gt || gt === 'loading') return;
    try { await MUSIC.play(gt.url, fromStart); } catch (e) { if (!quiet) toast('Abspielen fehlgeschlagen: ' + e.message, 'error'); }
    return;
  }
  let t = U.track[g.current];
  if (t === undefined || t === 'loading') {
    try { t = U.track[g.current] = await MUSIC.resolve(card(g.current).a, card(g.current).t); }
    catch (e) { toast('Musiksuche fehlgeschlagen: ' + e.message, 'error'); return; }
  }
  if (!t) { prepareTrack(g.current); return; }
  try {
    await MUSIC.play(t.url, fromStart);
  } catch (e) {
    // Browser blockiert automatisches Abspielen ohne Klick – dann einfach den Knopf drücken
    if (!quiet) toast('Abspielen fehlgeschlagen: ' + e.message, 'error');
  }
}

const VOL_KEY = 'jg.volume';
let volume = (() => { const v = parseFloat(localStorage.getItem(VOL_KEY)); return isFinite(v) ? v : 0.8; })();
MUSIC.setVolume(volume);
SFX.onDuck((f, ms) => MUSIC.duck(f, ms));

const volIcon = pct => pct === 0 ? '🔇' : pct < 40 ? '🔈' : pct < 75 ? '🔉' : '🔊';

function volumeSlider(id = 'vol') {
  const pct = Math.round(volume * 100);
  const icon = volIcon(pct);
  return `<label class="vol" data-kind="song" title="Lautstärke Song">
    <button type="button" class="vol-icon" data-act="mute" aria-label="Song stumm schalten">${icon}</button>
    <input id="${id}" type="range" min="0" max="100" step="1" value="${pct}" data-bind="volume" style="--v:${pct}%" aria-label="Lautstärke Song">
    <span class="vol-num">${pct}</span>
  </label>`;
}

function setVolume(v, live) {
  volume = Math.max(0, Math.min(1, v));
  if (volume > 0) U.lastVolume = volume;
  MUSIC.setVolume(volume);
  localStorage.setItem(VOL_KEY, String(volume));
  if (live) {
    // ohne kompletten Neuaufbau, damit der Regler beim Ziehen nicht springt
    document.querySelectorAll('.vol[data-kind="song"]').forEach(el => {
      const pct = Math.round(volume * 100);
      const inp = el.querySelector('input'); if (inp && document.activeElement !== inp) inp.value = pct;
      if (inp) inp.style.setProperty('--v', pct + '%');
      el.querySelector('.vol-num').textContent = pct;
      el.querySelector('.vol-icon').textContent = volIcon(pct);
    });
  }
}

function stopMusic() {
  MUSIC.stop();
}

MUSIC.onChange(() => {
  const st = MUSIC.state();
  if (st.playing !== U.playing) {
    U.playing = st.playing;
    // Plattenspieler direkt umschalten, damit Tonarm und Platte sanft animieren
    const tt = $('.turntable');
    if (tt && S.game) {
      tt.classList.toggle('on', U.playing);
      if (U.playing) delete tt.dataset.act; else tt.dataset.act = 'play';
      tt.title = U.playing ? 'Läuft in Schleife' : 'Abspielen';
      tt.querySelector('.tt-btn').textContent = U.playing ? '♪' : '▶';
      if (U.playing) tt.disabled = false;
      else if (!HIDDEN.includes(S.game.phase)) tt.disabled = true;
    } else render();
  }
  const bar = $('#play-bar'), tm = $('#play-time');
  if (bar) bar.style.width = Math.min(100, st.time / st.duration * 100) + '%';
  if (tm) tm.textContent = Math.floor(st.time) + ' / ' + Math.round(st.duration) + ' s';
});

// ---------- Aktionen ----------
const ACTIONS = {
  // Setup
  'add-player'() {
    const st = S.settings;
    if (st.players.length < 8) st.players.push({ name: (st.teams ? 'Team ' : 'Spieler ') + (st.players.length + 1), members: '' });
  },
  'remove-player'(el) {
    const st = S.settings, i = +el.dataset.i, p = st.players[i];
    if (!p) return;
    if (NET.role === 'host' ? st.players.length > 1 && p.cid !== NET.cid : st.players.length > 2) st.players.splice(i, 1);
  },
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
  'settings'() { U.settingsOpen = !U.settingsOpen; },
  'sfx-test'(el) {
    if (el.dataset.k === 'login') SFX.login();
    else [0, 1, 2].forEach(i => setTimeout(() => SFX.tick(i === 2), i * 700));
    return false;
  },

  // Musik
  'play'() {
    const st = MUSIC.state();
    const t = S.game && curTrack(S.game);
    const resume = t && st.src === t.url && st.time > 0 && st.time < st.duration - 0.3;
    playCurrent(!resume);
  },
  'replay'() { playCurrent(true); },
  'mute'() { setVolume(volume > 0 ? 0 : (U.lastVolume || 0.8)); },
  'pause'() { MUSIC.pause(); },
  async 'sound-test'() {
    const id = SONGS.findIndex(s => s[2] === 'Never Gonna Give You Up');
    try {
      const t = await MUSIC.resolve(SONGS[id][1], SONGS[id][2]);
      if (!t) { toast('Testsong nicht gefunden.', 'error'); return; }
      await MUSIC.play(t.url, true);
      toast('Hörst du was? Dann passt alles. (Stoppt in 5 Sekunden)');
      setTimeout(() => { if (!S.game) MUSIC.stop(); }, 5000);
    } catch (e) { toast('Test fehlgeschlagen: ' + e.message, 'error'); }
  },

  // Startrunde
  'login-start'() { game('login-start', { t: U.guess.t, a: U.guess.a }); },
  'next-start'() { game('next-start'); },

  // Zug
  'slot'(el) {
    const g = S.game, i = +el.dataset.i;
    if (g.phase === 'place') { game('slot', { i }); return; }
    if (g.phase === 'tokens' && U.pending !== null) { const p = U.pending; U.pending = null; game('token', { p, i }); }
  },
  'login'() { game('login', { t: U.guess.t, a: U.guess.a }); },
  'token-select'(el) {
    const g = S.game, p = +el.dataset.p;
    if (g.phase !== 'tokens' || !controls(p) || g.players[p].tokens < 1 || g.challenges.some(c => c.p === p)) return;
    U.pending = U.pending === p ? null : p;
  },
  'token-withdraw'(el) {
    const g = S.game, p = +el.dataset.p;
    if (g.phase !== 'tokens') return;
    if (U.pending !== null && U.pending !== p) {
      toast(`Die Lücke gehört schon ${g.players[p].name} – nimm eine andere oder zieh zurück.`, 'error');
      return;
    }
    if (controls(p)) game('withdraw', { p });
  },
  'reveal-now'() { game('reveal'); },
  'next'() { game('next'); },

  'quit'() {
    if (!confirm(NET.role === 'host' ? 'Spiel für alle beenden?' : 'Spiel wirklich beenden?')) return;
    stopMusic(); S.game = null; S.screen = 'setup';
  },
  'again'() { stopMusic(); startGame(); },
  'to-setup'() { stopMusic(); S.game = null; S.screen = 'setup'; },

  // Online
  'room-create'() {
    const name = (U.netName || '').trim();
    if (!name) { toast('Gib erst deinen Namen ein.', 'error'); $('#net-name') && $('#net-name').focus(); return; }
    S.game = null; S.screen = 'setup';
    S.settings.players = [{ name, members: '', cid: NET.cid }];
    U.lastSig = null; U.notice = null;
    try { NET.host(NET.newCode(), name); } catch (e) { toast(e.message, 'error'); }
  },
  'room-join'() {
    const name = (U.netName || '').trim();
    const code = (U.netCode || '').trim().toUpperCase();
    if (!name) { toast('Gib erst deinen Namen ein.', 'error'); return; }
    if (!/^[A-Z0-9]{5}$/.test(code)) { toast('Der Raum-Code hat 5 Zeichen.', 'error'); return; }
    stopMusic();
    U.netReady = false; U.seenNotice = undefined; U.autoKey = null;
    try { NET.join(code, name); } catch (e) { toast(e.message, 'error'); }
  },
  'leave-room'() {
    if (NET.role === 'host' && S.game && S.screen === 'game' && !confirm('Raum schließen? Das Spiel endet für alle.')) return;
    leaveRoom();
  },
  'copy-link'() {
    const link = NET.inviteLink();
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject())
      .then(() => toast('Link kopiert – schick ihn rum!'), () => toast(link));
  },
};

const HOST_ONLY = new Set(['start', 'again', 'to-setup', 'quit', 'add-player', 'remove-player', 'set-teams', 'set-market', 'room-create']);

function leaveRoom() {
  const wasGuest = NET.role === 'guest';
  NET.leave();
  stopMusic();
  if (wasGuest) {
    S = loadLocal();
    if (S.screen === 'game') { S.game = null; S.screen = 'setup'; }
  } else {
    const keep = S.settings.players.filter(p => !p.cid || p.cid === NET.cid).map(p => ({ name: p.name, members: p.members || '' }));
    while (keep.length < 2) keep.push({ name: (S.settings.teams ? 'Team ' : 'Spieler ') + (keep.length + 1), members: '' });
    S.settings.players = keep;
    S.game = null; S.screen = 'setup';
  }
  U.netReady = false;
  history.replaceState(null, '', location.pathname);
}

// Ein Spielzug: lokal/Host direkt ausführen, Gast schickt ihn an den Host
function game(act, data = {}) {
  const g = S.game;
  if (!g) return;
  data.key = phaseKey(g);
  if (NET.role === 'guest') {
    NET.sendAction({ act, data });
    if (act === 'slot') { g.slot = data.i; U.settle = true; }
    return;
  }
  const err = runGame(act, data, NET.cid);
  if (err) toast(err, 'error');
}

function runGame(act, d, from) {
  const g = S.game;
  if (!g || S.screen !== 'game' || d.key !== phaseKey(g)) return null; // veraltet: jemand war schneller
  const turnOk = controls(g.turn, from);
  switch (act) {
    case 'login-start': if (g.phase === 'start' && turnOk) loginStart(d); return null;
    case 'next-start': if (g.phase === 'start-result') nextAfterStart(); return null;
    case 'slot':
      if (g.phase === 'place' && turnOk && Number.isInteger(d.i) && d.i >= 0 && d.i <= g.players[g.turn].timeline.length) { g.slot = d.i; U.settle = true; }
      return null;
    case 'login': return g.phase === 'place' && turnOk ? loginPlace(d) : null;
    case 'token':
      if (g.phase === 'tokens' && Number.isInteger(d.p) && d.p !== g.turn && controls(d.p, from)) return placeToken(d.p, d.i);
      return null;
    case 'withdraw': {
      if (g.phase !== 'tokens' || !controls(d.p, from)) return null;
      const idx = g.challenges.findIndex(c => c.p === d.p);
      if (idx >= 0) { g.challenges.splice(idx, 1); g.players[d.p].tokens++; }
      return null;
    }
    case 'reveal': if (g.phase === 'tokens') reveal(); return null;
    case 'next':
      if (g.phase !== 'result') return null;
      if (g.winner !== null && g.winner !== undefined) S.screen = 'over';
      else nextTurn();
      return null;
  }
  return null;
}

function placeToken(p, slot) {
  const g = S.game;
  if (Date.now() > g.timerEnd + 400) return 'Zu spät – die Zeit ist abgelaufen.';
  if (!Number.isInteger(slot) || slot < 0 || slot > g.players[g.turn].timeline.length) return null;
  if (g.challenges.some(c => c.p === p)) return null;
  if (slot === g.slot) return 'Da liegt schon die Karte.';
  const owner = g.challenges.find(c => c.slot === slot);
  if (owner) return `Die Lücke gehört schon ${g.players[owner.p].name} – nimm eine andere oder zieh zurück.`;
  const P = g.players[p];
  if (P.tokens < 1) return null;
  P.tokens--;
  g.challenges.push({ p, slot });
  return null;
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  if (NET.role === 'guest' && HOST_ONLY.has(el.dataset.act)) return;
  await fn(el);
  render();
});

document.addEventListener('input', e => {
  const el = e.target, b = el.dataset.bind;
  if (b === 'pname') { S.settings.players[+el.dataset.i].name = el.value; save(); }
  else if (b === 'pmembers') { S.settings.players[+el.dataset.i].members = el.value; save(); }
  else if (b === 'guess-t') U.guess.t = el.value;
  else if (b === 'guess-a') U.guess.a = el.value;
  else if (b === 'volume') setVolume(+el.value / 100, true);
  else if (b === 'sfxvol') {
    const k = el.dataset.k, pct = +el.value;
    SFX.setLevel(k, pct / 100);
    const box = el.closest('.vol');
    el.style.setProperty('--v', pct + '%');
    box.querySelector('.vol-num').textContent = pct;
    box.querySelector('.vol-icon').textContent = volIcon(pct);
  }
  else if (b === 'netname') { U.netName = el.value; localStorage.setItem('jg.name', el.value); }
  else if (b === 'netcode') { U.netCode = el.value.toUpperCase(); }
});
document.addEventListener('change', e => {
  const el = e.target, b = el.dataset.bind;
  if (b === 'target') S.settings.target = +el.value;
  else if (b === 'from') S.settings.from = Math.min(+el.value, S.settings.to);
  else if (b === 'to') S.settings.to = Math.max(+el.value, S.settings.from);
  else if (b === 'sfxvol') { if (el.dataset.k === 'login') SFX.login(); else SFX.tick(false); return; }
  else return;
  render();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && U.settingsOpen) { U.settingsOpen = false; render(); return; }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.bind === 'netcode') { ACTIONS['room-join'](); render(); return; }
  if (e.key === 'Enter' && e.target.dataset && /^guess-/.test(e.target.dataset.bind || '')) {
    const btn = document.querySelector('[data-act="login"], [data-act="login-start"]');
    if (btn && !btn.disabled) btn.click();
  }
});

// ---------- Drag & Drop: Karte und Token ----------
// kurzes Vibrieren als Rückmeldung (nur Android; erst nach dem ersten Tippen erlaubt)
const buzz = ms => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch { /* egal */ } };

document.addEventListener('pointerdown', e => {
  const g = S.game;
  if (!g || e.button > 0) return;
  const chip = e.target.closest('[data-drag="token"]');
  if (chip) {
    const p = +chip.dataset.p;
    if (g.phase !== 'tokens' || !controls(p)) return;
    e.preventDefault();
    startTokenDrag(chip, e, p);
    return;
  }
  const src = e.target.closest('[data-drag="card"]');
  if (!src || g.phase !== 'place' || !controls(g.turn)) return;
  e.preventDefault();
  startDrag(src, e);
});

function realCards(tl) { return [...tl.querySelectorAll(':scope > [data-idx]')]; }

// Lage ohne laufende Animationen (getBoundingClientRect würde Zwischenstände mitmessen)
function layoutCenterX(el, tl, tr) { return tr.left + el.offsetLeft + el.offsetWidth / 2; }

// Großzügiges Ablagefeld: der ganze vordere Bereich plus etwas darüber
function inZone(x, y) {
  const f = $('.front');
  if (!f) return false;
  const r = f.getBoundingClientRect();
  return y > r.top - 170 && y < r.bottom + 40 && x > r.left - 80 && x < r.right + 80;
}

function startDrag(src, e) {
  const tl = document.querySelector('.timeline[data-drop]');
  if (!tl) return;
  const r = src.getBoundingClientRect();
  const w = src.offsetWidth, h = src.offsetHeight;
  const home = { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - h / 2, width: w, height: h };
  const ghost = src.cloneNode(true);
  ghost.classList.remove('hand-card', 'settle', 'in-tl');
  ghost.classList.add('ghost-card');
  ghost.removeAttribute('data-drag');
  ghost.removeAttribute('style');
  Object.assign(ghost.style, { left: home.left + 'px', top: home.top + 'px', width: w + 'px', height: h + 'px' });
  ghost.style.setProperty('--cw', w + 'px');
  document.body.appendChild(ghost);
  document.body.classList.add('is-dragging');
  const fromTimeline = src.classList.contains('in-tl');
  let ph, idx = null;
  if (fromTimeline) {
    // Die Karte im Zeitstrahl wird selbst zum Platzhalter – nichts rutscht beim Anfassen
    ph = src;
    ph.className = 'tcard placeholder';
    ph.removeAttribute('data-drag');
    ph.innerHTML = '';
    idx = S.game.slot;
  } else {
    src.classList.add('drag-hidden');
    ph = document.createElement('div');
    ph.className = 'tcard placeholder';
  }
  U.drag = { ghost, ph, tl, fromTimeline, offX: e.clientX - home.left, offY: e.clientY - home.top, idx, inside: fromTimeline, lastX: e.clientX, tilt: 0, home };
  buzz(8);
  requestAnimationFrame(() => ghost.classList.add('lifted'));
  dragMove(e);
  document.addEventListener('pointermove', dragMove);
  document.addEventListener('pointerup', dragEnd);
  document.addEventListener('pointercancel', dragCancel);
}

// Wohin würde die Karte fallen? Nur waagerecht entscheiden – die Karten liegen in einer Reihe.
function dropIndex(x, d) {
  const cards = realCards(d.tl);
  if (!cards.length) return 0;
  const tr = d.tl.getBoundingClientRect();
  let i = 0;
  while (i < cards.length && layoutCenterX(cards[i], d.tl, tr) < x) i++;
  return i;
}

function setSpacers(on) {
  document.querySelectorAll('.front .tl-spacer').forEach(s => { s.style.display = on ? '' : 'none'; });
}

function movePlaceholder(idx) {
  const { tl, ph } = U.drag;
  const els = realCards(tl);
  const before = els.map(el => el.offsetLeft);
  if (idx === null) { ph.remove(); setSpacers(true); }
  else {
    const ref = els[idx] || tl.querySelector('.tl-spacer.end') || null;
    const fresh = !ph.parentNode;
    tl.insertBefore(ph, ref);
    setSpacers(false);
    if (fresh) { ph.classList.remove('grow'); void ph.offsetWidth; ph.classList.add('grow'); }
    buzz(4);
  }
  // FLIP: die Nachbarkarten weichen nach links und rechts aus
  els.forEach((el, k) => {
    const dx = before[k] - el.offsetLeft;
    if (!dx) return;
    el.getAnimations().forEach(a => a.cancel());
    el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.9,.3,1.05)' });
  });
}

function dragMove(e) {
  const d = U.drag;
  if (!d) return;
  const vx = e.clientX - d.lastX;
  d.lastX = e.clientX;
  d.tilt = Math.max(-12, Math.min(12, d.tilt * 0.7 + vx * 0.8));
  d.ghost.style.left = (e.clientX - d.offX) + 'px';
  d.ghost.style.top = (e.clientY - d.offY) + 'px';
  d.ghost.style.setProperty('--tilt', d.tilt.toFixed(1) + 'deg');
  d.inside = inZone(e.clientX, e.clientY);
  // langer Zeitstrahl: am Rand mitscrollen
  const zone = d.tl.closest('.tl-wrap');
  if (zone && d.inside && zone.scrollWidth > zone.clientWidth) {
    const zr = zone.getBoundingClientRect();
    if (e.clientX < zr.left + 50) zone.scrollLeft -= 14;
    else if (e.clientX > zr.right - 50) zone.scrollLeft += 14;
  }
  let idx = d.inside ? dropIndex(e.clientX, d) : null;
  if (idx === null && d.fromTimeline) idx = d.idx; // Platzhalter bleibt liegen, bis man zurückkommt
  if (idx !== d.idx) { d.idx = idx; movePlaceholder(idx); }
  d.ghost.classList.toggle('away', !d.inside);
}

function cleanupDrag() {
  document.removeEventListener('pointermove', dragMove);
  document.removeEventListener('pointerup', dragEnd);
  document.removeEventListener('pointercancel', dragCancel);
  document.body.classList.remove('is-dragging');
  const d = U.drag;
  U.drag = null;
  if (d) { d.ghost.remove(); if (!d.fromTimeline) d.ph.remove(); }
  U.renderPending = false;
  // kurz kein Anheben beim Drüberfahren, damit nach dem Ablegen nichts zuckt
  document.body.classList.add('calm');
  clearTimeout(U.calmT);
  U.calmT = setTimeout(() => document.body.classList.remove('calm'), 700);
  render();
}

function flyGhostTo(rect, done) {
  const g = U.drag.ghost;
  g.classList.remove('lifted', 'away');
  g.classList.add('landing');
  Object.assign(g.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
  g.style.setProperty('--tilt', '0deg');
  setTimeout(done, 150);
}

function dragEnd() {
  const d = U.drag;
  if (!d) return;
  const g = S.game;
  if (!d.inside || d.idx === null) { dragCancel(); return; }
  const target = d.ph.getBoundingClientRect();
  buzz(14);
  flyGhostTo(target, () => {
    if (S.game === g && (!d.fromTimeline || d.idx !== g.slot)) game('slot', { i: d.idx });
    U.settle = true;
    cleanupDrag();
  });
}

function dragCancel() {
  const d = U.drag;
  if (!d) return;
  flyGhostTo(d.home, () => cleanupDrag());
}

// Token: antippen = auswählen (dann Lücke antippen), ziehen = direkt in eine Lücke legen
function startTokenDrag(chip, e, p) {
  U.tdrag = { p, chip, x0: e.clientX, y0: e.clientY, moved: false, ghost: null, gap: null, home: null };
  document.addEventListener('pointermove', tokMove);
  document.addEventListener('pointerup', tokUp);
  document.addEventListener('pointercancel', tokCancel);
}

function tokMove(e) {
  const d = U.tdrag;
  if (!d) return;
  if (!d.moved) {
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
    d.moved = true;
    d.home = d.chip.getBoundingClientRect();
    const gh = document.createElement('span');
    gh.className = 'chip tok-ghost free';
    gh.textContent = d.chip.textContent;
    gh.style.background = getComputedStyle(d.chip).backgroundColor;
    document.body.appendChild(gh);
    d.ghost = gh;
    d.chip.style.visibility = 'hidden';
    document.body.classList.add('is-dragging');
    U.pending = null;
    const tl = $('.front .timeline');
    if (tl) tl.classList.add('tok-open');
    buzz(8);
  }
  d.ghost.style.left = (e.clientX - 27) + 'px';
  d.ghost.style.top = (e.clientY - 27) + 'px';
  let hot = null;
  const tl = $('.front .timeline');
  const tray = $('.tok-tray');
  const overTray = tray && (r => e.clientX >= r.left - 6 && e.clientX <= r.right + 6 && e.clientY >= r.top - 6 && e.clientY <= r.bottom + 6)(tray.getBoundingClientRect());
  if (tl && !overTray && inZone(e.clientX, e.clientY)) {
    // nächste freie Lücke nach Lage ohne Animationen – kein Flackern
    const tr = tl.getBoundingClientRect();
    let bd = Infinity;
    tl.querySelectorAll('.tgap[data-gap]:not(.has)').forEach(gp => {
      const dd = Math.abs(e.clientX - layoutCenterX(gp, tl, tr));
      if (dd < bd) { bd = dd; hot = gp; }
    });
  }
  if (hot !== d.gap) {
    if (d.gap) d.gap.classList.remove('hot');
    d.gap = hot;
    if (hot) { hot.classList.add('hot'); buzz(4); }
  }
}

function tokFly(x, y, done) {
  const d = U.tdrag;
  d.ghost.classList.remove('free');
  d.ghost.style.left = (x - 27) + 'px';
  d.ghost.style.top = (y - 27) + 'px';
  setTimeout(done, 160);
}

function tokUp() {
  const d = U.tdrag;
  if (!d) return;
  if (!d.moved) {
    tokCleanup();
    ACTIONS['token-select']({ dataset: { p: String(d.p) } });
    render();
    return;
  }
  if (d.gap) {
    const r = d.gap.getBoundingClientRect();
    const i = +d.gap.dataset.gap, p = d.p;
    buzz(14);
    tokFly(r.left + r.width / 2, r.top + r.height / 2, () => { tokCleanup(); game('token', { p, i }); render(); });
  } else tokCancel();
}

function tokCancel() {
  const d = U.tdrag;
  if (!d) return;
  if (!d.moved || !d.home) { tokCleanup(); render(); return; }
  tokFly(d.home.left + d.home.width / 2, d.home.top + d.home.height / 2, () => { tokCleanup(); render(); });
}

function tokCleanup() {
  document.removeEventListener('pointermove', tokMove);
  document.removeEventListener('pointerup', tokUp);
  document.removeEventListener('pointercancel', tokCancel);
  const d = U.tdrag;
  U.tdrag = null;
  U.renderPending = false;
  document.body.classList.remove('is-dragging');
  if (d) {
    if (d.ghost) d.ghost.remove();
    d.chip.style.visibility = '';
    if (d.gap) d.gap.classList.remove('hot');
  }
}

// ---------- Online ----------
function publicState() {
  const g = S.game;
  const out = { screen: S.screen, settings: S.settings, game: null };
  if (!g) return out;
  const hidden = HIDDEN.includes(g.phase);
  const t = U.track[g.current];
  out.game = {
    ...g,
    deck: g.deck.length, discard: [],
    current: hidden ? -1 : g.current,                 // verdeckte Karte nicht verraten
    guess: hidden ? null : g.guess, check: hidden ? null : g.check,
    players: g.players.map(P => ({ ...P, start: null })),
    timerEnd: 0,
    timerLeft: g.phase === 'tokens' ? Math.max(0, g.timerEnd - Date.now()) : 0,
    trackState: hidden ? (t === undefined || t === 'loading' ? 'loading' : t ? 'ok' : 'none') : null,
    trackUrl: hidden && t && t !== 'loading' ? t.url : null,
    curCover: !hidden && t && t !== 'loading' ? t.cover || null : null,
  };
  return out;
}

function publishIfHost() {
  if (NET.role !== 'host' || NET.status !== 'online') return;
  const st = publicState();
  const sig = JSON.stringify([st.screen, st.settings, st.game && { ...st.game, timerLeft: 0 }, U.notice]);
  if (sig === U.lastSig) return;
  U.lastSig = sig;
  NET.publishState({ S: st, notice: U.notice });
}

function notify(cid, msg) { U.notice = { cid, msg, n: (U.notice ? U.notice.n : 0) + 1 }; }

NET.on('connected', () => {
  if (NET.role === 'host') { U.lastSig = null; render(); }
  else if (NET.role === 'guest') NET.hello();
});
NET.on('status', () => render());

NET.on('hello', m => {
  if (NET.role !== 'host' || !m || typeof m.cid !== 'string') return;
  const name = String(m.name || '').trim().slice(0, 20) || 'Gast';
  const list = S.settings.players;
  const known = list.find(p => p.cid === m.cid);
  if (known) known.name = name;
  else if (S.screen !== 'game') {
    if (list.length >= 8) notify(m.cid, 'Der Raum ist voll (max. 8).');
    else { list.push({ name, members: '', cid: m.cid }); toast(`${name} ist dabei!`); }
  }
  U.lastSig = null;
  render();
});

NET.on('action', m => {
  if (NET.role !== 'host' || !m || typeof m.cid !== 'string' || !m.act) return;
  const err = runGame(m.act, m.data || {}, m.cid);
  if (err) notify(m.cid, err);
  render();
});

NET.on('state', msg => {
  if (NET.role !== 'guest' || !msg) return;
  if (msg.closed) { toast('Der Host hat den Raum geschlossen.', 'error'); leaveRoom(); render(); return; }
  if (!msg.S) return;
  const prev = S.game && U.netReady ? S.game : null;
  const prevKey = prev ? phaseKey(prev) : '';
  const first = !U.netReady;
  S = msg.S;
  U.netReady = true;
  const g = S.game;
  if (g) {
    g.timerEnd = Date.now() + (g.timerLeft || 0);
    if (g.curCover && g.current >= 0) U.covers[g.current] = g.curCover;
    const k = phaseKey(g);
    const turnOf = x => x.split('|').slice(0, 3).join('|');
    if (!prev || turnOf(k) !== turnOf(prevKey)) resetTurnUi();
    if (k !== prevKey) U.pending = null;
    if (prev && HIDDEN.includes(prev.phase) && !HIDDEN.includes(g.phase)) stopMusic();
    if (g.trackState === 'ok' && (g.phase === 'start' || g.phase === 'place')) {
      const ak = k + '|' + g.trackUrl;
      if (U.autoKey !== ak) { U.autoKey = ak; MUSIC.play(g.trackUrl, true).catch(() => {}); }
    }
  } else if (prev) stopMusic();
  const n = msg.notice;
  if (n && n.cid === NET.cid && n.n !== U.seenNotice) {
    const old = first;
    U.seenNotice = n.n;
    if (!old) { toast(n.msg, 'error'); return; }
  }
  render();
});

// ---------- Timer ----------
setInterval(() => {
  const g = S.game;
  if (!g || S.screen !== 'game' || g.phase !== 'tokens') { U.tickSec = null; return; }
  const left = Math.max(0, g.timerEnd - Date.now());
  // jede volle Sekunde ein Schlag, die letzten drei dringlicher
  const sec = Math.ceil(left / 1000);
  if (sec !== U.tickSec) {
    if (U.tickSec !== null && U.tickSec !== undefined && sec > 0 && !document.hidden) SFX.tick(sec <= 3);
    U.tickSec = sec;
  }
  if (left <= 0 && NET.role !== 'guest') { reveal(); render(); return; }
  const num = $('#timer-num'), arc = $('#timer-arc'), ring = $('.timer-ring');
  if (num) num.textContent = Math.ceil(left / 1000);
  if (arc) arc.style.strokeDashoffset = String(100 - left / TIMER_MS * 100);
  if (ring) ring.classList.toggle('hurry', left < 2500);
}, 100);

// ---------- Hell / Dunkel ----------
const THEME_KEY = 'jg.theme';
let theme = localStorage.getItem(THEME_KEY) || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
document.documentElement.dataset.theme = theme;
ACTIONS.theme = () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, theme);
  document.documentElement.dataset.theme = theme;
};

// ---------- Cover (Apple liefert sie mit dem Ausschnitt) ----------
const coverQ = [];
let coverBusy = false;
let softTimer = null;
function softRender() { if (!softTimer) softTimer = setTimeout(() => { softTimer = null; render(); }, 150); }

// Nur für aufgedeckte Karten aufrufen – das Cover würde den Song verraten
function coverOf(id) {
  const t = U.track[id];
  if (t && t !== 'loading') return t.cover || null;
  if (t === null) return null;
  if (id in U.covers) return U.covers[id];
  if (!coverQ.includes(id)) { coverQ.push(id); pumpCovers(); }
  return undefined;
}

async function pumpCovers() {
  if (coverBusy) return;
  coverBusy = true;
  while (coverQ.length) {
    const id = coverQ.shift();
    if (id in U.covers) continue;
    const c = card(id);
    try {
      const r = await MUSIC.resolve(c.a, c.t);
      U.covers[id] = r ? r.cover || null : null;
    } catch {
      U.covers[id] = null;
      await new Promise(res => setTimeout(res, 2000));
    }
    softRender();
  }
  coverBusy = false;
}

// Endlos-Animationen nach einem Neuaufbau nicht von vorn starten lassen
const phaseDelay = (ms, off = 0) => `animation-delay:-${(((performance.now() + off) % ms) / 1000).toFixed(2)}s`;

// ---------- Ansichten ----------
const initials = n => n.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();

function vinylSvg(size, spin) {
  return `<svg class="vinyl ${spin ? 'spin' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="48" fill="#141414"/>
    <circle cx="50" cy="50" r="38" fill="none" stroke="#2c2c2c" stroke-width="1.5"/>
    <circle cx="50" cy="50" r="30" fill="none" stroke="#2c2c2c" stroke-width="1.5"/>
    <circle cx="50" cy="50" r="18" fill="#ff6b35"/>
    <circle cx="50" cy="50" r="3" fill="#141414"/>
    <path d="M24 30 A32 32 0 0 1 44 19" stroke="#555" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// Rückseite – bei allen Karten gleich
const BACK_LOGO = `<svg class="back-logo" viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r="46" fill="#0b0a09" stroke="#f4efe6" stroke-opacity=".35" stroke-width="2"/>
  <circle cx="50" cy="50" r="35" fill="none" stroke="#f4efe6" stroke-opacity=".13" stroke-width="1.5"/>
  <circle cx="50" cy="50" r="26" fill="none" stroke="#f4efe6" stroke-opacity=".13" stroke-width="1.5"/>
  <circle cx="50" cy="50" r="15" fill="#ff6b35"/><circle cx="50" cy="50" r="2.5" fill="#0b0a09"/>
</svg>`;
function backCard(cls = '', attrs = '') {
  return `<div class="tcard back ${cls}" ${attrs}>${BACK_LOGO}<span class="back-word">Jahrgang</span></div>`;
}

// Vorderseite: Cover, Jahr, Titel, Interpret
function faceCard(id, cls = '', attrs = '', extra = '') {
  const c = card(id), u = coverOf(id);
  return `<div class="tcard face ${cls}" ${attrs}>
    <div class="cover">${u ? `<img src="${esc(u)}" alt="" draggable="false">` : vinylSvg(60)}</div>
    <span class="cy">${c.y}</span><span class="ct">${esc(c.t)}</span><span class="ca">${esc(c.a)}</span>${extra}
  </div>`;
}

const STATUS_TXT = { online: 'verbunden', connecting: 'verbinde …', offline: 'keine Verbindung', off: 'getrennt' };
function roomChip() {
  if (NET.role === 'local') return '';
  return `<span class="room-chip ${NET.status}"><span class="net-dot"></span>Raum ${esc(NET.room)}${NET.role === 'host' ? ' · Host' : ''}</span>`;
}

function sfxSlider(kind, label) {
  const pct = Math.round(SFX.level(kind) * 100);
  return `<div class="set-row"><span class="set-lbl">${label}</span>
    <label class="vol" data-kind="${kind}">
      <span class="vol-icon" aria-hidden="true">${volIcon(pct)}</span>
      <input id="sfxvol-${kind}" type="range" min="0" max="100" step="1" value="${pct}" data-bind="sfxvol" data-k="${kind}" style="--v:${pct}%" aria-label="Lautstärke ${label}">
      <span class="vol-num">${pct}</span>
    </label>
    <button type="button" class="icon" data-act="sfx-test" data-k="${kind}" title="Anhören" aria-label="${label} anhören">▶</button></div>`;
}

function settingsPop() {
  if (!U.settingsOpen) return '';
  return `<div class="pop-back" data-act="settings"></div>
  <div class="settings-pop" role="dialog" aria-label="Einstellungen">
    <div class="set-head"><h3>Einstellungen</h3><button class="icon ghost" data-act="settings" aria-label="Schließen">✕</button></div>
    <div class="set-row"><span class="set-lbl">Song</span>${volumeSlider('vol-set')}<span class="set-pad"></span></div>
    ${sfxSlider('login', 'Einloggen')}
    ${sfxSlider('tick', 'Timer')}
    <p class="muted small">Gilt nur auf diesem Gerät.</p>
  </div>`;
}

function header() {
  let btn = '';
  if (NET.role === 'guest') btn = `<button class="ghost small" data-act="leave-room">Raum verlassen</button>`;
  else if (S.screen === 'game') btn = `<button class="ghost small" data-act="quit">Spiel beenden</button>`;
  const dark = theme === 'dark';
  return `<header class="top">
    <div class="brand"><span class="brand-mark">${vinylSvg(28)}</span><span class="brand-name">Jahrgang</span><span class="brand-sub">das Musik-Zeitstrahl-Spiel</span></div>
    <div class="top-right">${roomChip()}${btn}<button class="icon ghost theme-btn ${U.settingsOpen ? 'on' : ''}" data-act="settings" title="Einstellungen" aria-label="Einstellungen">⚙</button><button class="icon ghost theme-btn" data-act="theme" title="${dark ? 'Heller Modus' : 'Dunkler Modus'}" aria-label="${dark ? 'Heller Modus' : 'Dunkler Modus'}">${dark ? '☀' : '☾'}</button></div>
  </header>${settingsPop()}`;
}

function onlinePanel() {
  if (NET.role === 'host') {
    const link = NET.inviteLink();
    return `<section class="panel online on">
      <h3>Raum <span class="room-code">${esc(NET.room)}</span> <span class="room-chip ${NET.status}"><span class="net-dot"></span>${STATUS_TXT[NET.status] || ''}</span></h3>
      <p>Schick deinen Freunden diesen Link – sie geben nur ihren Namen ein und sind drin:</p>
      <div class="row"><code class="copy link">${esc(link)}</code><button class="primary small" data-act="copy-link">Link kopieren</button></div>
      <p class="muted small">Jeder spielt auf seinem eigenen Gerät und hört die Songs dort. Wer beitritt, taucht unten in der Liste auf. Du kannst zusätzlich Spieler hinzufügen, die an deinem Gerät mitspielen.</p>
      <button class="ghost small" data-act="leave-room">Raum schließen</button>
    </section>`;
  }
  return `<section class="panel online">
    <h3>Online mit Freunden spielen</h3>
    <p class="muted small">Jeder auf seinem eigenen Gerät, egal wo. Einer erstellt einen Raum und schickt den Link rum – kein Konto nötig.</p>
    <div class="online-grid">
      <label class="lbl">Dein Name <input id="net-name" data-bind="netname" value="${esc(U.netName)}" maxlength="20" placeholder="z. B. Adrian" autocomplete="off"></label>
      <div class="online-btns">
        <button class="primary" data-act="room-create">Raum erstellen</button>
        <span class="muted small">oder</span>
        <input id="net-code" class="code-in" data-bind="netcode" value="${esc(U.netCode)}" maxlength="5" placeholder="CODE" autocomplete="off" spellcheck="false">
        <button data-act="room-join">Beitreten</button>
      </div>
    </div>
  </section>`;
}

function settingsSummary(st) {
  const m = { ALL: 'Deutschland + USA', DE: 'Deutschland', US: 'USA' }[st.market];
  return `${st.target} Karten zum Sieg · ${st.from}–${st.to} · ${m}${st.teams ? ' · Teams' : ''}`;
}

function lobbyView() {
  const st = S.settings;
  const list = st.players.map((p, i) => `<div class="prow"><span class="pdot" style="background:${COLORS[i % COLORS.length]}"></span><b>${esc(p.name)}</b>${p.cid === NET.cid ? ' <span class="tag">du</span>' : p.cid ? ' <span class="tag">online</span>' : ' <span class="tag">beim Host</span>'}</div>`).join('');
  return `<main class="setup">
    <section class="panel online on">
      <h3>Raum <span class="room-code">${esc(NET.room)}</span> <span class="room-chip ${NET.status}"><span class="net-dot"></span>${STATUS_TXT[NET.status] || ''}</span></h3>
      <p>Du bist drin als <b>${esc(NET.name)}</b>. Warte, bis der Host das Spiel startet.</p>
      <label class="lbl">Dabei (${st.players.length}/8)</label>
      <div class="plist">${list}</div>
      <p class="muted small">${settingsSummary(st)}</p>
      <button class="ghost small" data-act="leave-room">Raum verlassen</button>
    </section>
    <section class="panel">${soundPanel()}</section>
    <section class="panel rules">
      <button class="rules-toggle" data-act="toggle-rules">${U.rulesOpen ? '▾' : '▸'} So wird gespielt</button>
      ${U.rulesOpen ? rulesHtml() : ''}
    </section>
  </main>`;
}

function connectingView() {
  return `<main class="setup"><section class="panel online on">
    <h3>Raum <span class="room-code">${esc(NET.room)}</span></h3>
    <p>${NET.status === 'offline' ? 'Keine Verbindung – ich versuche es weiter …' : 'Verbinde …'} Wenn das länger dauert: Stimmt der Code, und ist der Host noch da?</p>
    <button class="ghost small" data-act="leave-room">Abbrechen</button>
  </section></main>`;
}

function soundPanel() {
  return `<div class="sp-panel">
    <h3>Musik</h3>
    <p class="muted">Die Songs laufen direkt hier im Browser – je 30 Sekunden, meist der bekannteste Teil. Kein Konto, kein Abo, nichts einzurichten.</p>
    <p class="muted small">Für die Runde einfach Laptop oder Handy an eine Box hängen. Titel und Interpret werden nirgends angezeigt, bis aufgedeckt wird.</p>
    <div class="row"><button data-act="sound-test">🔊 Ton testen</button>${volumeSlider()}</div>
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
  const online = NET.role === 'host';
  const canRemove = p => online ? st.players.length > 1 && p.cid !== NET.cid : st.players.length > 2;
  const players = st.players.map((p, i) => `<div class="prow">
      <span class="pdot" style="background:${COLORS[i % COLORS.length]}"></span>${online ? `<span class="tag">${p.cid === NET.cid ? 'du' : p.cid ? 'online' : 'hier'}</span>` : ''}
      <div class="pfields">
        <input id="pname-${i}" data-bind="pname" data-i="${i}" value="${esc(p.name)}" maxlength="20" aria-label="Name ${word} ${i + 1}">
        ${teams ? `<input id="pmem-${i}" class="members" data-bind="pmembers" data-i="${i}" value="${esc(p.members || '')}" maxlength="60" placeholder="Wer ist im Team? (optional)">` : ''}
      </div>
      <button class="icon" data-act="remove-player" data-i="${i}" ${canRemove(p) ? '' : 'disabled'} title="Entfernen">✕</button>
    </div>`).join('');

  return `<main class="setup">
    <section class="hero">
      <h1>Hör rein. Schätz das Jahr.<br>Bau deine Zeitleiste.</h1>
      <p>Ein Song läuft – zieh die Karte an die Stelle in deiner Zeitleiste, wo du ihn vermutest, und tipp Titel und Interpret. Wer zuerst ${st.target} Karten richtig liegen hat, gewinnt.</p>
    </section>

    ${onlinePanel()}

    <div class="setup-grid">
      <section class="panel">${soundPanel()}</section>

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
    <p><b>Token legen:</b> Nach dem Einloggen haben die anderen ${TIMER_MS / 1000} Sekunden, um einen Token in deine Zeitleiste zu legen – dorthin, wo der Song ihrer Meinung nach wirklich hingehört. Wer zuerst auf einer Lücke liegt, hat sie; die anderen müssen eine andere Lücke nehmen oder ihren Token zurückziehen.</p>
    <p><b>Aufdecken:</b> Liegst du richtig, behältst du die Karte. Liegst du falsch und ein Token liegt richtig, bekommt dessen Besitzer die Karte. Sonst fliegt sie raus. Gelegte Token sind danach immer weg – egal ob richtig oder falsch. Token kann man nur dafür einsetzen.</p>
    <p><b>Gleiches Jahr</b> wie eine liegende Karte? Dann darf die Karte direkt davor oder dahinter.</p>
    <p><b>Teams:</b> Jedes Team spielt wie ein Spieler – gemeinsame Zeitleiste, gemeinsame Token.</p>
  </div>`;
}

function trackStatus(g) {
  if (!HIDDEN.includes(g.phase)) return `<span class="tstat">aufgedeckt</span>`;
  const t = curTrack(g);
  if (t === 'loading' || t === undefined) return `<span class="tstat">Song wird gesucht …</span>`;
  if (t === null) return `<span class="tstat off">nicht gefunden</span>`;
  return `<span class="tstat ok">bereit</span>`;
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

// --- Plätze rund um den Tisch: wer dran ist, sitzt unten vorne ---
function seatPos(k, n) {
  const a = (90 + k * 360 / n) * Math.PI / 180;
  return { x: 50 + 41 * Math.cos(a), y: 50 + 38 * Math.sin(a) };
}

function seatHtml(g, i, k) {
  const P = g.players[i], active = i === g.turn, pos = seatPos(k, g.players.length);
  const placed = g.phase === 'tokens' && g.challenges.some(c => c.p === i);
  const ini = esc(initials(P.name));
  let chips = '';
  for (let j = 0; j < Math.min(P.tokens, 10); j++) chips += `<span class="chip">${ini}</span>`;
  if (P.tokens > 10) chips += `<span class="more">+${P.tokens - 10}</span>`;
  if (!P.tokens) chips = `<span class="no-tok">${placed ? 'Token liegt' : 'keine Token'}</span>`;
  const fan = active ? '' : `<div class="fan">${P.timeline.slice(-12).map(id => {
    const u = coverOf(id);
    return `<span class="mc" ${u ? `style="background-image:url('${esc(u)}')"` : ''}><span>${year(id)}</span></span>`;
  }).join('')}</div>`;
  const you = NET.role !== 'local' && controls(i) ? '<span class="you">du</span>' : '';
  return `<div class="seat ${active ? 'active' : ''}" data-seat="${i}" style="--x:${pos.x.toFixed(2)}%;--y:${pos.y.toFixed(2)}%;--k:${k};--pc:${P.color}" ${P.members ? `title="${esc(P.members)}"` : ''}>
    <div class="plate"><span class="avatar" ${active ? `style="${phaseDelay(1800)}"` : ''}>${ini}</span><div class="pl-txt"><div class="pl-name">${esc(P.name)}${you}</div><div class="pl-meta">${P.timeline.length}/${g.target} Karten${active ? ' · am Zug' : ''}</div></div></div>
    <div class="chips">${chips}</div>
    ${fan}
  </div>`;
}

function turntable(g) {
  const A = g.players[g.turn];
  const hidden = HIDDEN.includes(g.phase);
  const t = curTrack(g);
  const ready = hidden && t && t !== 'loading';
  const st = MUSIC.state();
  const mine = t && t.url && st.src === t.url;
  const pct = mine && st.duration ? Math.min(100, st.time / st.duration * 100) : 0;
  const on = U.playing;
  // nach dem Aufdecken liegt das Cover als Plattenlabel auf
  const cov = !hidden && g.current !== null && g.current >= 0 ? coverOf(g.current) : null;
  return `<div class="tt-col">
    <button class="turntable ${on ? 'on' : ''}" ${on ? '' : 'data-act="play"'} ${ready || on ? '' : 'disabled'} style="--pc:${A.color}" title="${on ? 'Läuft in Schleife' : 'Abspielen'}" aria-label="${on ? 'Song läuft' : 'Song abspielen'}">
      <span class="platter"><span class="record" style="${phaseDelay(1800)}"><span class="label" ${cov ? `style="background:url('${esc(cov)}') center/cover"` : ''}></span></span></span>
      <span class="arm"><span class="arm-rod"></span><span class="arm-head"></span><span class="arm-base"></span></span>
      <span class="tt-led"></span><span class="tt-btn">${on ? '♪' : '▶'}</span>
    </button>
    <div class="tt-ctrl">
      <button class="icon" data-act="replay" ${ready ? '' : 'disabled'} title="Von vorn" aria-label="Von vorn">↺</button>
      <div class="play-track"><div id="play-bar" style="width:${pct}%"></div></div>
      <span id="play-time" class="tt-time">${mine ? Math.floor(st.time) + ' / ' + Math.round(st.duration || 30) + ' s' : '0 / 30 s'}</span>
    </div>
    <div class="tt-sub">${trackStatus(g)}${volumeSlider()}</div>
  </div>`;
}

function centerHtml(g) {
  const start = g.phase === 'start' || g.phase === 'start-result';
  const left = Math.max(0, g.timerEnd - Date.now());
  const side = g.phase === 'tokens'
    ? `<div class="timer-ring ${left < 2500 ? 'hurry' : ''}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="tr-bg" cx="22" cy="22" r="19"/><circle id="timer-arc" class="tr-fg" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="100" style="stroke-dashoffset:${(100 - left / TIMER_MS * 100).toFixed(1)}"/></svg><span id="timer-num">${Math.ceil(left / 1000)}</span></div><div class="side-lbl">Token legen!</div>`
    : `<div class="round-box"><span>${start ? 'Start' : 'Runde'}<b>${start ? `${g.startDone + 1}/${g.players.length}` : g.round}</b></span></div>`;
  return `<div class="center">
    <div class="pile"><div class="pile-stack">${backCard()}${backCard()}${backCard()}</div><div class="pile-n">${deckCount(g)} im Stapel</div></div>
    ${turntable(g)}
    <div class="side">${side}</div>
  </div>`;
}

function tableHtml(g) {
  const n = g.players.length;
  return `<section class="table">
    <div class="felt"><div class="ring-wrap"><div class="ring" style="--rot:${U.ringRot}deg"></div></div></div>
    <div class="seats">${g.players.map((P, i) => seatHtml(g, i, (i - g.turn + n) % n)).join('')}</div>
    ${centerHtml(g)}
  </section>`;
}

// Aufdecken: einmal pro Ergebnis animieren (nicht nach dem Neuladen der Seite)
function revealState(g) {
  const rk = phaseKey(g) + '|' + g.result.cardId;
  if (U.revealed !== rk && U.revealing !== rk) {
    if (U.booted && !document.hidden) U.revealing = rk;
    else U.revealed = rk;
  }
  return { rk, wait: U.revealing === rk, done: U.revealed === rk };
}

// --- Zeitstrahl der Person am Zug, groß vorne ---
function frontTimeline(g) {
  const P = g.players[g.turn];
  const phase = g.phase;

  if (phase === 'start') return `<div class="timeline">${backCard()}</div>`;

  if (phase === 'start-result') {
    const rv = revealState(g);
    return `<div class="timeline">${faceCard(g.result.cardId, `placed ${rv.wait ? 'await-reveal' : ''}`, 'data-reveal')}</div>`;
  }

  if (phase === 'result') {
    const r = g.result, rv = revealState(g);
    let html = '';
    for (let i = 0; i <= r.snap.length; i++) {
      const ch = r.challenges.find(c => c.slot === i);
      if (i === r.slot) {
        const cls = `placed ${r.activeOk ? 'ok' : 'bad'} ${rv.wait ? 'await-reveal' : ''} ${rv.done && !r.activeOk ? 'gone' : ''}`;
        html += faceCard(r.cardId, cls, 'data-reveal', `<span class="verdict">${r.activeOk ? '✓' : '✗'}</span>`);
      } else if (ch) {
        const C = g.players[ch.p], win = r.thief === ch.p;
        html += `<div class="tgap has ${rv.wait ? '' : win ? 'win' : 'lose'}" style="--pc:${C.color}" title="${esc(C.name)}"><span class="chip">${esc(initials(C.name))}</span>${win && !rv.wait ? '<span class="mark-s">✓</span>' : ''}</div>`;
      } else if (!r.activeOk && r.thief === null && i === r.correctSlot && rv.done) {
        html += `<div class="tgap hint" title="Hier wäre es richtig gewesen">hier</div>`;
      }
      if (i < r.snap.length) html += `<div class="slot">${faceCard(r.snap[i])}</div>`;
    }
    return `<div class="timeline">${html}</div>`;
  }

  const tl = P.timeline;
  const place = phase === 'place';
  const mine = controls(g.turn);
  const tokOpen = phase === 'tokens' && U.pending !== null;
  let html = '';
  for (let i = 0; i <= tl.length; i++) {
    if (g.slot === i) {
      html += place && mine
        ? backCard(`in-tl draggable ${U.settle ? 'settle' : ''}`, 'data-drag="card" title="Ziehen zum Verschieben"')
        : backCard(place ? `in-tl ${U.settle ? 'settle' : ''}` : 'locked');
    } else if (phase === 'tokens') {
      const ch = g.challenges.find(c => c.slot === i);
      if (ch) {
        const C = g.players[ch.p], ini = esc(initials(C.name));
        html += controls(ch.p)
          ? `<button class="tgap has" data-gap="${i}" data-act="token-withdraw" data-p="${ch.p}" style="--pc:${C.color}" title="${esc(C.name)}: Token zurückziehen"><span class="chip">${ini}</span></button>`
          : `<div class="tgap has" data-gap="${i}" style="--pc:${C.color}" title="${esc(C.name)}"><span class="chip">${ini}</span></div>`;
      } else {
        html += tokOpen
          ? `<button class="tgap" data-gap="${i}" data-act="slot" data-i="${i}" aria-label="Token hierhin legen"><span class="drop"></span></button>`
          : `<div class="tgap" data-gap="${i}"><span class="drop"></span></div>`;
      }
    }
    if (i < tl.length) html += `<div class="slot" data-idx="${i}">${faceCard(tl[i])}</div>`;
  }
  return `<div class="timeline ${tokOpen ? 'tok-open' : ''}" ${place && mine ? 'data-drop' : ''}>${html}</div>`;
}

function frontControls(g) {
  const A = g.players[g.turn], mine = controls(g.turn);
  const secs = TIMER_MS / 1000;
  switch (g.phase) {
    case 'start':
      return mine
        ? `<div class="foot-main"><p><b>Deine Startkarte läuft.</b> Erkennst du sie? Titel und Interpret richtig = +1 Token. Leer lassen geht auch.</p>${guessInputs('login-start', 'Einloggen &amp; aufdecken', false)}</div>`
        : `<div class="foot-main"><p><b>${esc(A.name)}</b> hört die eigene Startkarte und tippt Titel und Interpret …</p></div>`;
    case 'place': {
      if (!mine) return `<div class="foot-main"><p><b>${esc(A.name)}</b> ordnet die Karte ein und tippt Titel und Interpret. Gleich hast du ${secs} Sekunden für deinen Token – hör genau hin!</p></div>`;
      const hand = g.slot === null ? `<div class="hand">${backCard('hand-card draggable', `data-drag="card" title="Zieh mich in den Zeitstrahl" style="${phaseDelay(2600)}"`)}</div>` : '';
      return `${hand}<div class="foot-main"><p>${g.slot === null
        ? '<b>Zieh die Karte in deinen Zeitstrahl</b> – dahin, wo der Song zeitlich hingehört.'
        : '<b>Passt die Stelle?</b> Du kannst die Karte noch verschieben.'} Dann Titel und Interpret eintippen und einloggen.</p>
        ${guessInputs('login', 'Einloggen', g.slot === null)}</div>`;
    }
    case 'tokens': {
      const others = g.players.map((P, i) => i).filter(i => i !== g.turn);
      const canAny = others.some(i => controls(i) && g.players[i].tokens > 0 && !g.challenges.some(c => c.p === i));
      const lying = others.some(i => controls(i) && g.challenges.some(c => c.p === i));
      let txt;
      if (U.pending !== null) txt = `<p class="hint">${esc(g.players[U.pending].name)}: Tipp jetzt auf eine freie Lücke.</p>`;
      else if (canAny) txt = `<p><b>Token legen!</b> Liegt ${esc(A.name)} falsch? Zieh einen Token von rechts in die Lücke, wo der Song wirklich hingehört – oder Token antippen und dann die Lücke. Wer zuerst liegt, hat die Lücke.</p>`;
      else if (lying) txt = `<p><b>Dein Token liegt.</b> Antippen, um ihn zurückzuziehen.</p>`;
      else txt = `<p>${mine ? '<b>Eingeloggt!</b> ' : ''}Die anderen können jetzt Token gegen ${esc(A.name)} legen …</p>`;
      return `<div class="foot-main">${txt}</div><button class="ghost" data-act="reveal-now">Alle fertig – aufdecken</button>`;
    }
    case 'start-result':
    case 'result': {
      const rv = revealState(g), r = g.result;
      const btn = g.phase === 'start-result'
        ? `<button class="primary" data-act="next-start">${g.startDone + 1 < g.players.length ? 'Nächste Startkarte' : 'Los geht\'s'}</button>`
        : `<button class="primary" data-act="next">${g.winner !== null && g.winner !== undefined ? 'Zur Siegerehrung' : 'Weiter'}</button>`;
      return `<div class="result-info res-row ${rv.wait ? 'wait' : ''}" style="flex:1"><div>${guessReview(g)}<div class="res-lines">${r.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div></div>${btn}</div>`;
    }
  }
  return '';
}

// Die Token der Gegenspieler liegen groß neben dem Zeitstrahl – von hier zieht man sie in eine Lücke
function tokenTray(g) {
  if (!['place', 'tokens', 'result'].includes(g.phase)) return { html: '', cols: 0 };
  const others = g.players.map((P, i) => i).filter(i => i !== g.turn);
  const cols = Math.ceil(others.length / 3);
  const piles = others.map(i => {
    const P = g.players[i], n = P.tokens, ini = esc(initials(P.name));
    const placed = g.phase === 'tokens' && g.challenges.some(c => c.p === i);
    const can = g.phase === 'tokens' && controls(i) && !placed && n > 0;
    let stack = '';
    const show = Math.min(n, 4);
    for (let j = 0; j < show; j++) {
      const top = j === show - 1;
      stack += `<span class="chip big ${top && can ? 'drag-me' : ''} ${top && U.pending === i ? 'sel' : ''}" style="--j:${j};${top && can ? phaseDelay(1500) : ''}" ${top && can ? `data-drag="token" data-p="${i}" title="In eine Lücke ziehen"` : ''}>${ini}</span>`;
    }
    if (!n) stack = `<span class="chip big empty">${ini}</span>`;
    const you = NET.role !== 'local' && controls(i) ? ' you-pile' : '';
    return `<div class="tok-pile ${can ? 'can' : ''}${you}" style="--pc:${P.color}" title="${esc(P.name)}: ${n} Token">
      <div class="tok-stack" style="--h:${Math.max(1, show)}">${stack}</div>
      <div class="tok-lbl"><span>${esc(P.name)}</span><b>${placed ? 'liegt' : n + '×'}</b></div>
    </div>`;
  });
  return { html: `<aside class="tok-tray" style="--cols:${cols}">${piles.join('')}</aside>`, cols };
}

function frontHtml(g) {
  const A = g.players[g.turn];
  const count = (g.phase === 'result' ? g.result.snap.length : A.timeline.length) + 2;
  const tray = tokenTray(g);
  return `<section class="front" style="--pc:${A.color};--n:${Math.max(6, count)};--tray:${tray.cols ? tray.cols * 92 + 12 : 0}px">
    <div class="front-head">
      <div class="fh-who"><span class="avatar">${esc(initials(A.name))}</span>Zeitstrahl von ${esc(A.name)}</div>
      <span class="muted small">${A.timeline.length}/${g.target} Karten · ${A.tokens} Token</span>
    </div>
    <div class="tl-row">
      <div class="tl-col"><div class="tl-wrap">${frontTimeline(g)}</div>
      <div class="axis"><span>älter</span><span>neuer</span></div></div>
      ${tray.html}
    </div>
    <div class="front-foot">${frontControls(g)}</div>
  </section>`;
}

function gameView() {
  const g = S.game;
  const n = g.players.length;
  const sig = `${g.turn}|${g.startDone}|${g.round}`;
  if (U.turnSig !== sig) {
    if (U.turnSig !== null && U.booted && U.lastN === n) {
      // Tisch dreht sich, bis die nächste Person unten vorne sitzt
      let s = ((U.lastTurn - g.turn) % n + n) % n;
      if (s > n / 2) s -= n;
      U.ringFrom = U.ringRot;
      U.ringRot += s * 360 / n;
      U.turnAnim = { s, n, t0: performance.now() };
    }
    U.turnSig = sig; U.lastTurn = g.turn; U.lastN = n;
  }
  return `<main class="game">
    ${tableHtml(g)}
    ${frontHtml(g)}
    <details class="log"><summary>Spielverlauf</summary>${g.log.map(l => `<p>${esc(l)}</p>`).join('')}</details>
  </main>`;
}

// Läuft nach jedem Neuaufbau: Drehung, Einblenden und Aufdecken weiterführen
function afterRender() {
  const g = S.game;
  if (!g || S.screen !== 'game') return;
  const ta = U.turnAnim;
  if (ta) {
    const el0 = performance.now() - ta.t0;
    if (el0 > 950) U.turnAnim = null;
    else {
      const opts = { duration: 900, delay: -el0, easing: 'cubic-bezier(.45,.05,.25,1)' };
      if (!matchMedia('(max-width: 760px)').matches && ta.s) {
        document.querySelectorAll('.seat[data-seat]').forEach(el => {
          const i = +el.dataset.seat;
          const aNew = 90 + ((i - g.turn + ta.n) % ta.n) * 360 / ta.n;
          const aOld = aNew - ta.s * 360 / ta.n;
          const frames = [];
          for (let f = 0; f <= 14; f++) {
            const a = (aOld + (aNew - aOld) * f / 14) * Math.PI / 180;
            frames.push({ left: (50 + 41 * Math.cos(a)).toFixed(2) + '%', top: (50 + 38 * Math.sin(a)).toFixed(2) + '%' });
          }
          el.animate(frames, opts);
        });
        const ring = $('.ring');
        if (ring) ring.animate([{ rotate: U.ringFrom + 'deg' }, { rotate: U.ringRot + 'deg' }], opts);
      }
      const front = $('.front');
      if (front) front.animate([{ transform: 'translateY(30px) scale(.98)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600, delay: -el0 + 250, easing: 'cubic-bezier(.2,.9,.3,1.1)', fill: 'backwards' });
    }
  }
  if (U.revealing && U.revealRun !== U.revealing) { U.revealRun = U.revealing; playReveal(U.revealing); }
}

function playReveal(rk) {
  const target = document.querySelector('[data-reveal]');
  const g = S.game;
  if (!target || !g || !g.result) { finishReveal(rk); return; }
  stopMusic();
  const W = Math.round(Math.min(240, innerWidth * 0.52)), H = Math.round(W * 1.58);
  const X = (innerWidth - W) / 2, Y = Math.max(64, (innerHeight - H) / 2);
  const at = el => { const t = el.getBoundingClientRect(); return `translate(${t.left - X}px, ${t.top - Y}px) scale(${t.width / W})`; };
  const dim = document.createElement('div');
  dim.className = 'fx-dim';
  const fx = document.createElement('div');
  fx.className = 'fx-card';
  fx.style.cssText = `left:${X}px;top:${Y}px;width:${W}px;height:${H}px;--cw:${W}px`;
  fx.innerHTML = `<div class="fx-inner"><div class="fx-face">${backCard()}</div><div class="fx-face fx-front">${faceCard(g.result.cardId)}</div></div>`;
  document.body.append(dim, fx);
  fx.animate([{ transform: at(target) }, { transform: 'translate(0px, 0px) scale(1)' }], { duration: 520, easing: 'cubic-bezier(.2,.9,.3,1.15)', fill: 'forwards' });
  setTimeout(() => { fx.classList.add('flipped'); buzz(20); }, 380);
  setTimeout(() => {
    const t2 = document.querySelector('[data-reveal]');
    dim.classList.add('out');
    const done = () => { fx.remove(); dim.remove(); finishReveal(rk); };
    if (!t2) { fx.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).onfinish = done; return; }
    fx.animate([{ transform: 'translate(0px, 0px) scale(1)' }, { transform: at(t2) }], { duration: 560, easing: 'cubic-bezier(.55,0,.3,1)', fill: 'forwards' }).onfinish = done;
  }, 2700);
}

function finishReveal(rk) {
  U.revealRun = null;
  if (U.revealing === rk) U.revealing = null;
  U.revealed = rk;
  render();
  const g = S.game;
  if (!g || !g.result || g.result.start || phaseKey(g) + '|' + g.result.cardId !== rk) return;
  const el = document.querySelector('[data-reveal]');
  if (!el) return;
  const r = g.result;
  if (r.thief !== null && r.thief !== undefined) {
    const dest = document.querySelector(`[data-seat="${r.thief}"] .fan`) || document.querySelector(`[data-seat="${r.thief}"]`);
    if (dest) flyClone(el, dest);
  }
  if (!r.activeOk) el.classList.add('toss');
}

// Karte wandert zum Dieb hinüber
function flyClone(el, dest) {
  const a = el.getBoundingClientRect(), b = dest.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  const c = el.cloneNode(true);
  c.removeAttribute('data-reveal');
  c.classList.remove('gone', 'toss', 'placed', 'bad');
  c.classList.add('fx-fly');
  Object.assign(c.style, { left: a.left + 'px', top: a.top + 'px', width: w + 'px', height: h + 'px' });
  c.style.setProperty('--cw', w + 'px');
  document.body.appendChild(c);
  const s = Math.max(0.22, Math.min(0.5, (b.height || 40) / h));
  const dx = b.left + b.width / 2 - a.left - (w * s) / 2, dy = b.top + b.height / 2 - a.top - (h * s) / 2;
  c.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(${(1 + s) / 2}) rotate(-6deg)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(-10deg)`, opacity: 0.15 },
  ], { duration: 850, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'forwards' }).onfinish = () => c.remove();
}

function overView() {
  const g = S.game;
  if (!g) { S.screen = 'setup'; return setupView(); }
  const has = g.winner !== null && g.winner !== undefined;
  const title = has ? `${g.players[g.winner].name} gewinnt!` : 'Spiel vorbei';
  const sub = has ? `${g.target} Karten in der richtigen Reihenfolge – Respekt.` : 'Der Stapel ist leer.';
  const ranking = g.players.map((P, i) => ({ P, i })).sort((a, b) => b.P.timeline.length - a.P.timeline.length || b.P.tokens - a.P.tokens);
  return `<main class="over">
    <div class="over-head">${vinylSvg(110, true)}<div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div>
    <section class="ranking">
      ${ranking.map(({ P, i }, r) => `<article class="rank ${has && i === g.winner ? 'win' : ''}" style="--pc:${P.color}">
        <div class="rank-side">
          <span class="rank-n">${r + 1}.</span>
          <span class="avatar rank-av">${esc(initials(P.name))}</span>
          <div class="rank-txt"><b>${esc(P.name)}</b>${P.members ? `<span class="muted small">${esc(P.members)}</span>` : ''}<span class="muted small">${P.timeline.length} Karten · ${P.tokens} Token</span></div>
        </div>
        <div class="mini-cards">${P.timeline.map(id => faceCard(id)).join('')}</div>
      </article>`).join('')}
    </section>
    <div class="over-actions">${NET.role === 'guest'
      ? `<p class="muted">Der Host kann eine neue Runde starten.</p>`
      : `<button class="primary big" data-act="again">Nochmal mit denselben Leuten</button><button class="ghost" data-act="to-setup">Zum Start</button>`}</div>
  </main>`;
}

function modals() {
  return U.toast ? `<div class="toast ${U.toast.kind}">${esc(U.toast.msg)}</div>` : '';
}

function sfxOnPhase() {
  const g = S.game;
  if (!g || S.screen !== 'game') { U.sfxPhase = null; return; }
  const key = phaseKey(g);
  if (U.sfxKey === key) return;
  const was = U.sfxPhase;
  if (U.booted && !document.hidden && ((was === 'place' && g.phase !== 'place') || (was === 'start' && g.phase === 'start-result'))) SFX.login();
  U.sfxPhase = g.phase; U.sfxKey = key;
}

function render() {
  save();
  publishIfHost();
  sfxOnPhase();
  if (U.drag || U.tdrag) { U.renderPending = true; return; }
  let view;
  if (NET.role === 'guest' && !U.netReady) view = connectingView();
  else if (S.screen === 'game' && S.game) view = gameView();
  else if (S.screen === 'over' && S.game) view = overView();
  else if (NET.role === 'guest') view = lobbyView();
  else { S.screen = 'setup'; view = setupView(); }
  // Fokus und Cursor im gerade benutzten Eingabefeld behalten
  const f = document.activeElement;
  const fid = f && f.id && f.tagName === 'INPUT' ? f.id : null;
  const sel = fid ? [f.selectionStart, f.selectionEnd] : null;
  const scroll = $('.tl-wrap') ? $('.tl-wrap').scrollLeft : 0;
  $('#app').innerHTML = header() + view + modals();
  if (fid) {
    const el = document.getElementById(fid);
    if (el) { el.focus(); try { el.setSelectionRange(sel[0], sel[1]); } catch { /* egal */ } }
  }
  if (scroll && $('.tl-wrap')) $('.tl-wrap').scrollLeft = scroll;
  U.settle = false;
  afterRender();
  U.booted = true;
}

// ---------- Start ----------
(function init() {
  const code = new URLSearchParams(location.search).get('raum');
  if (code) U.netCode = code.toUpperCase().slice(0, 5);
  if (NET.role !== 'local') {
    try { NET.resume(); } catch (e) { toast(e.message, 'error'); }
  }
  render();
  if (NET.role !== 'guest' && S.game && S.screen === 'game') prepareTrack(S.game.current);
  if (code && NET.role === 'local') { const el = $('#net-name'); if (el) el.focus(); }

})();
