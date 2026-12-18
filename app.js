// Jahrgang – Musik-Zeitstrahl-Spiel. Spiellogik + Oberfläche.
'use strict';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const card = id => { const s = SONGS[id]; return { id, y: s[0], a: s[1], t: s[2], m: s[3] }; };
const year = id => SONGS[id][0];

const COLORS = ['#e4572e', '#17a398', '#e8b10c', '#5c9e31', '#7d5cf0', '#e0559b', '#2e7fd6', '#c8742a'];
const LEVELS = {
  original: { label: 'Original', tokens: 2, earn: true, hint: 'Position muss stimmen' },
  profi: { label: 'Profi', tokens: 5, earn: false, hint: 'Position + Interpret + Titel' },
  experte: { label: 'Experte', tokens: 3, earn: false, hint: 'Position + Interpret + Titel + exaktes Jahr' },
};
const MAX_TOKENS = 5;
const MIN_YEAR = Math.min(...SONGS.map(s => s[0]));
const MAX_YEAR = Math.max(...SONGS.map(s => s[0]));
const STORE = 'jg.state.v1';

// ---------- Zustand ----------
function freshState() {
  return {
    screen: 'setup',
    settings: {
      mode: 'classic', target: 10, market: 'ALL', from: MIN_YEAR, to: MAX_YEAR,
      players: [{ name: 'Spieler 1', level: 'original' }, { name: 'Spieler 2', level: 'original' }],
    },
    game: null,
  };
}
let S = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || freshState(); } catch { return freshState(); } })();
if (!S.settings) S = freshState();

// Nur für die Oberfläche, wird nicht gespeichert
const U = {
  pending: null,        // Spieler-Index, der gerade eine Lücke für seinen Einspruch wählt
  peek: false,          // Song-Info für den DJ anzeigen
  spModal: false,
  rulesOpen: false,
  toast: null,
  sp: { name: '', devices: [], loading: false, error: '' },
  track: {},            // cardId -> 'loading' | {uri,id} | null
  playing: false,
  fallback: false,      // Abspielen per API ging nicht -> Link-Modus anbieten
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

function startGame() {
  const st = S.settings;
  const coop = st.mode === 'coop';
  const names = st.players.map((p, i) => (p.name || '').trim() || 'Spieler ' + (i + 1));
  const pool = shuffle(poolFor(st));
  const needed = (coop ? 1 : names.length) + st.target * 3;
  if (pool.length < needed) { toast('Zu wenige Songs für diese Auswahl – Zeitraum oder Charts erweitern.', 'error'); return; }
  if (!coop && names.length < 2) { toast('Mindestens 2 Spieler.', 'error'); return; }

  const g = {
    mode: st.mode, target: st.target, deck: pool, discard: [],
    players: [], turn: 0, current: null, phase: 'listen', slot: null,
    challenges: [], claims: {}, result: null, log: [], winner: null, lost: false, round: 1,
  };
  if (coop) {
    g.players.push({ name: names.join(', '), level: 'original', color: COLORS[1], tokens: 5, timeline: [draw(g)] });
  } else {
    names.forEach((name, i) => g.players.push({
      name, level: st.players[i].level, color: COLORS[i % COLORS.length],
      tokens: LEVELS[st.players[i].level].tokens, timeline: [draw(g)],
    }));
    // Wer die früheste Startkarte hat, fängt an
    let first = 0;
    g.players.forEach((p, i) => { if (year(p.timeline[0]) < year(g.players[first].timeline[0])) first = i; });
    g.turn = first;
  }
  g.current = draw(g);
  S.game = g;
  S.screen = 'game';
  U.pending = null; U.peek = false; U.playing = false; U.fallback = false;
  log(coop ? 'Koop-Spiel gestartet. Ihr habt 5 Token.' : `Spiel gestartet – ${g.players[g.turn].name} hat die älteste Startkarte und beginnt.`);
  render();
  prepareTrack(g.current);
}

function log(msg) {
  const g = S.game;
  if (!g) return;
  g.log.unshift(msg);
  g.log = g.log.slice(0, 40);
}

function checkWinner(preferIdx) {
  const g = S.game;
  if (g.mode === 'coop') {
    if (g.players[0].timeline.length >= g.target) { g.winner = 0; S.screen = 'over'; }
    return;
  }
  const order = preferIdx !== undefined ? [preferIdx, ...g.players.keys()] : [...g.players.keys()];
  for (const i of order) {
    if (g.players[i].timeline.length >= g.target) { g.winner = i; S.screen = 'over'; return; }
  }
}

function nextTurn() {
  const g = S.game;
  g.turn = g.mode === 'coop' ? 0 : (g.turn + 1) % g.players.length;
  if (g.mode !== 'coop' && g.turn === 0) g.round++;
  g.current = draw(g);
  g.phase = 'listen'; g.slot = null; g.challenges = []; g.claims = {}; g.result = null;
  U.pending = null; U.peek = false; U.fallback = false;
  if (g.current === null) { toast('Der Stapel ist leer – Spiel vorbei.', 'error'); S.screen = 'over'; render(); return; }
  stopMusic();
  render();
  prepareTrack(g.current);
}

function reqOk(g, pIdx) {
  const lvl = g.players[pIdx].level;
  if (lvl === 'original') return true;
  const c = g.claims[pIdx] || {};
  return !!c.ta && (lvl !== 'experte' || !!c.yr);
}

function evaluate() {
  const g = S.game;
  const A = g.players[g.turn];
  const y = year(g.current);
  const c = card(g.current);
  const lines = [];
  let gotCard = null;

  if (g.mode === 'coop') {
    if (slotValid(A.timeline, g.slot, y)) {
      A.timeline.splice(g.slot, 0, g.current);
      lines.push('Richtig einsortiert! Die Karte bleibt in eurer Zeitleiste.');
      gotCard = 0;
    } else {
      A.tokens--;
      g.discard.push(g.current);
      lines.push(`Daneben – ${c.y} gehört woanders hin. Ein Token weg (noch ${A.tokens}).`);
      if (A.tokens <= 0) { g.lost = true; lines.push('Keine Token mehr – das Spiel ist verloren.'); }
    }
    g.result = { lines, gotCard, cardId: g.current };
    log(`${c.a} – ${c.t} (${c.y}): ${gotCard === 0 ? 'richtig' : 'falsch'}`);
    g.phase = 'result';
    if (g.lost) S.screen = 'over'; else checkWinner();
    return;
  }

  const claim = g.claims[g.turn] || {};
  if (A.level === 'original' && claim.ta) {
    if (A.tokens < MAX_TOKENS) { A.tokens++; lines.push(`${A.name} hat Interpret und Titel erkannt: +1 Token.`); }
    else lines.push(`${A.name} hat Interpret und Titel erkannt (hat schon ${MAX_TOKENS} Token).`);
  }

  const activeOk = slotValid(A.timeline, g.slot, y) && reqOk(g, g.turn);
  if (activeOk) {
    A.timeline.splice(g.slot, 0, g.current);
    gotCard = g.turn;
    lines.push(`${A.name} lag richtig und behält die Karte.`);
    if (g.challenges.length) lines.push('Die Einspruch-Token sind weg.');
  } else {
    if (slotValid(A.timeline, g.slot, y) && !reqOk(g, g.turn)) {
      lines.push(`${A.name} lag zeitlich richtig, hat als ${LEVELS[A.level].label} aber nicht alles genannt.`);
    } else {
      lines.push(`${A.name} lag daneben.`);
    }
    const thief = g.challenges.find(ch => slotValid(A.timeline, ch.slot, y) && reqOk(g, ch.p));
    if (thief) {
      const P = g.players[thief.p];
      insertSorted(P.timeline, g.current);
      gotCard = thief.p;
      lines.push(`Einspruch erfolgreich: ${P.name} schnappt sich die Karte!`);
    } else {
      g.discard.push(g.current);
      lines.push(g.challenges.length ? 'Kein Einspruch lag richtig – die Karte fliegt raus.' : 'Die Karte fliegt raus.');
    }
  }
  g.result = { lines, gotCard, cardId: g.current };
  log(`${c.a} – ${c.t} (${c.y}): ${gotCard === null ? 'niemand' : g.players[gotCard].name}`);
  g.phase = 'result';
  checkWinner(gotCard === null ? undefined : gotCard);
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
  render();
  const g = S.game;
  if (g && g.current === id && U.track[id] === null && g.phase === 'listen') {
    // Song nicht auf Spotify gefunden: kostenlos durch einen neuen ersetzen
    g.discard.push(id);
    g.current = draw(g);
    toast('Ein Song war auf Spotify nicht auffindbar und wurde kostenlos ersetzt.');
    render();
    prepareTrack(g.current);
  }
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
  'add-player'() { if (S.settings.players.length < 8) S.settings.players.push({ name: 'Spieler ' + (S.settings.players.length + 1), level: 'original' }); },
  'remove-player'(el) { const i = +el.dataset.i; if (S.settings.players.length > 1) S.settings.players.splice(i, 1); },
  'set-mode'(el) { S.settings.mode = el.dataset.v; },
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

  // Spiel
  'play'() { playCurrent(); },
  'pause'() { stopMusic(); },
  'open-link'() {
    const t = U.track[S.game.current];
    if (t && t.id) window.open('spotify:track:' + t.id, '_blank');
  },
  'peek'() { U.peek = !U.peek; },
  'skip'() {
    const g = S.game, A = g.players[g.turn];
    if (g.phase !== 'listen' || A.tokens < 1) return;
    A.tokens--;
    g.discard.push(g.current);
    log(`${A.name} überspringt einen Song (−1 Token).`);
    g.current = draw(g); g.slot = null; U.peek = false;
    prepareTrack(g.current);
    if (U.playing) setTimeout(playCurrent, 50);
  },
  'slot'(el) {
    const g = S.game, i = +el.dataset.i;
    if (g.phase === 'listen') { g.slot = g.slot === i ? null : i; return; }
    if (g.phase === 'challenge' && U.pending !== null) {
      if (i === g.slot || g.challenges.some(c => c.slot === i)) { toast('Diese Lücke ist schon belegt.', 'error'); return; }
      const P = g.players[U.pending];
      P.tokens--;
      g.challenges.push({ p: U.pending, slot: i });
      log(`${P.name} legt Einspruch ein (−1 Token).`);
      U.pending = null;
    }
  },
  'place'() {
    const g = S.game;
    if (g.slot === null) { toast('Erst eine Lücke in der Zeitleiste anklicken.', 'error'); return; }
    const anyChallenger = g.mode !== 'coop' && g.players.some((p, i) => i !== g.turn && p.tokens > 0);
    g.phase = anyChallenger ? 'challenge' : 'reveal';
    if (g.phase === 'reveal') initClaims();
  },
  'unplace'() { const g = S.game; if (g.phase === 'listen') g.slot = null; },
  'challenge'(el) {
    const g = S.game, p = +el.dataset.p;
    if (g.challenges.some(c => c.p === p)) return;
    U.pending = U.pending === p ? null : p;
  },
  'undo-challenge'(el) {
    const g = S.game, p = +el.dataset.p;
    const idx = g.challenges.findIndex(c => c.p === p);
    if (idx >= 0) { g.challenges.splice(idx, 1); g.players[p].tokens++; }
  },
  'reveal'() {
    const g = S.game;
    U.pending = null;
    g.phase = 'reveal';
    initClaims();
    stopMusic();
  },
  'claim'(el) {
    const g = S.game, p = +el.dataset.p, k = el.dataset.k;
    g.claims[p] = g.claims[p] || {};
    g.claims[p][k] = !g.claims[p][k];
  },
  'evaluate'() { evaluate(); },
  'next'() { nextTurn(); },
  'buy'(el) {
    const g = S.game, p = +el.dataset.p, P = g.players[p];
    if (P.tokens < 3 || g.mode === 'coop') return;
    const id = draw(g);
    if (id === null) { toast('Der Stapel ist leer.', 'error'); return; }
    P.tokens -= 3;
    insertSorted(P.timeline, id);
    const c = card(id);
    log(`${P.name} kauft eine Karte für 3 Token: ${c.a} – ${c.t} (${c.y}).`);
    toast(`${P.name} kauft: ${c.t} – ${c.a} (${c.y})`);
    checkWinner(p);
    if (S.screen === 'over') g.result = { lines: [`${P.name} hat die letzte Karte gekauft: ${c.a} – ${c.t} (${c.y}).`], gotCard: p, cardId: id };
  },
  'quit'() {
    if (!confirm('Spiel wirklich beenden?')) return;
    stopMusic(); S.game = null; S.screen = 'setup';
  },
  'again'() { stopMusic(); startGame(); },
  'to-setup'() { stopMusic(); S.game = null; S.screen = 'setup'; },
};

function initClaims() {
  const g = S.game;
  const who = [g.turn, ...g.challenges.map(c => c.p)];
  who.forEach(p => { g.claims[p] = g.claims[p] || { ta: false, yr: false }; });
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
  const el = e.target;
  if (el.dataset.bind === 'pname') { S.settings.players[+el.dataset.i].name = el.value; save(); }
});
document.addEventListener('change', e => {
  const el = e.target, b = el.dataset.bind;
  if (b === 'plevel') S.settings.players[+el.dataset.i].level = el.value;
  else if (b === 'target') S.settings.target = +el.value;
  else if (b === 'from') S.settings.from = Math.min(+el.value, S.settings.to);
  else if (b === 'to') S.settings.to = Math.max(+el.value, S.settings.from);
  else return;
  render();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && (U.spModal || U.peek)) { U.spModal = false; U.peek = false; render(); }
});

// ---------- Ansichten ----------
function tokenDots(n) {
  let s = '';
  for (let i = 0; i < MAX_TOKENS; i++) s += `<span class="dot ${i < n ? 'on' : ''}"></span>`;
  return `<span class="dots" title="${n} Token">${s}</span>`;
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
  const coop = st.mode === 'coop';
  const pool = poolFor(st).length;
  const years = [];
  for (let y = MIN_YEAR; y <= MAX_YEAR; y++) years.push(y);
  const yearOpts = sel => years.map(y => `<option value="${y}" ${y === sel ? 'selected' : ''}>${y}</option>`).join('');
  const players = st.players.map((p, i) => `<div class="prow">
      <span class="pdot" style="background:${COLORS[i % COLORS.length]}"></span>
      <input data-bind="pname" data-i="${i}" value="${esc(p.name)}" maxlength="20" aria-label="Name Spieler ${i + 1}">
      ${coop ? '' : `<select data-bind="plevel" data-i="${i}" aria-label="Stufe">
        ${Object.entries(LEVELS).map(([k, l]) => `<option value="${k}" ${p.level === k ? 'selected' : ''}>${l.label}</option>`).join('')}
      </select>`}
      <button class="icon" data-act="remove-player" data-i="${i}" ${st.players.length <= (coop ? 1 : 2) ? 'disabled' : ''} title="Entfernen">✕</button>
    </div>`).join('');

  return `<main class="setup">
    <section class="hero">
      <h1>Hör rein. Schätz das Jahr.<br>Bau deine Zeitleiste.</h1>
      <p>Ein Song läuft – du weißt nicht genau, von wann er ist. Leg ihn vor, hinter oder zwischen deine Karten. Wer zuerst ${st.target} Karten richtig liegen hat, gewinnt.</p>
    </section>

    <div class="setup-grid">
      <section class="panel">${spPanel()}</section>

      <section class="panel">
        <h3>Spiel einstellen</h3>
        <div class="seg">
          <button class="${!coop ? 'sel' : ''}" data-act="set-mode" data-v="classic">Gegeneinander</button>
          <button class="${coop ? 'sel' : ''}" data-act="set-mode" data-v="coop">Zusammen (Koop)</button>
        </div>
        <label class="lbl">${coop ? 'Mitspieler (als Team)' : `Spieler (${st.players.length}/8)`}</label>
        <div class="plist">${players}</div>
        <button class="ghost small" data-act="add-player" ${st.players.length >= 8 ? 'disabled' : ''}>+ Spieler hinzufügen</button>
        ${coop ? '' : `<p class="muted small">Stufen: <b>Original</b> – nur die Position zählt · <b>Profi</b> – plus Interpret &amp; Titel (5 Token, keine neuen) · <b>Experte</b> – plus exaktes Jahr (3 Token, keine neuen). Man kann die Stufen mischen.</p>`}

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
    <p><b>Ziel:</b> Als Erste:r die eingestellte Zahl an Karten (Standard 10) in der eigenen Zeitleiste haben – in richtiger zeitlicher Reihenfolge. Das genaue Jahr muss man nicht kennen, nur ob der Song älter oder neuer ist als die anderen.</p>
    <p><b>Start:</b> Jede:r bekommt eine offene Startkarte und 2 Token. Wer die älteste Startkarte hat, fängt an. Eine Person ist DJ und drückt auf „Abspielen“ – das Handy/die Box mit Spotify am besten umgedreht hinlegen, damit niemand den Titel sieht.</p>
    <p><b>Dein Zug:</b> Song hören, dann die Lücke in deiner Zeitleiste anklicken, wo er hingehört. Gleiches Jahr wie eine liegende Karte? Dann darf er direkt davor oder dahinter. Danach aufdecken – liegt die Karte richtig, bleibt sie liegen, sonst fliegt sie raus.</p>
    <p><b>Token:</b> Nennst du Interpret <i>und</i> Titel richtig, gibt's 1 Token (max. 5) – egal ob die Position stimmt.
      <br>· <b>Überspringen</b> (1 Token): neuer Song.
      <br>· <b>Einspruch!</b> (1 Token): Glaubst du, jemand anderes liegt falsch, leg deinen Token in <i>seine</i> Zeitleiste an die richtige Stelle. Hast du recht und er nicht, bekommst du die Karte. Der Token ist so oder so weg. Mehrere dürfen einspruchen, aber nie auf dieselbe Lücke.
      <br>· <b>Karte kaufen</b> (3 Token, jederzeit): eine Karte ziehen und direkt richtig einsortieren.</p>
    <p><b>Profi/Experte:</b> Karte zählt (auch beim Klauen) nur, wenn zusätzlich Interpret + Titel (Profi) bzw. Interpret + Titel + exaktes Jahr (Experte) genannt wurden. Profis starten mit 5, Experten mit 3 Token und verdienen keine neuen.</p>
    <p><b>Koop:</b> Alle bauen gemeinsam eine Zeitleiste. Ihr habt 5 Token, jeder Fehler kostet einen. Schafft ihr die Zielzahl, bevor die Token weg sind?</p>
  </div>`;
}

function trackStatus(g) {
  if (!SP.isLoggedIn()) return `<span class="tstat off">Spotify nicht verbunden</span>`;
  const t = U.track[g.current];
  if (t === 'loading' || t === undefined) return `<span class="tstat">Song wird gesucht …</span>`;
  if (t === null) return `<span class="tstat off">Nicht gefunden</span>`;
  return `<span class="tstat ok">Song bereit</span>`;
}

function timelineHtml(g, pIdx, interactive) {
  const P = g.players[pIdx];
  const tl = P.timeline;
  const isActive = pIdx === g.turn;
  const phase = g.phase;
  const showMystery = isActive && g.slot !== null && (phase === 'challenge' || phase === 'reveal' || (phase === 'listen'));
  let html = '';
  for (let i = 0; i <= tl.length; i++) {
    const ch = isActive ? g.challenges.find(c => c.slot === i) : null;
    const mine = isActive && g.slot === i;
    const canClick = interactive && (
      (phase === 'listen') ||
      (phase === 'challenge' && U.pending !== null && !mine && !ch)
    );
    if (mine && showMystery) {
      const revealed = phase === 'reveal' || phase === 'result';
      html += `<button class="slot mine ${phase === 'listen' ? 'pick' : ''}" ${phase === 'listen' ? `data-act="slot" data-i="${i}"` : 'disabled'} style="--pc:${P.color}">
        <div class="tcard mystery ${revealed ? '' : 'q'}">${revealed ? cardInner(card(g.current)) : '<span class="qm">?</span><span class="tiny">hier abgelegt</span>'}</div>
      </button>`;
    } else if (ch) {
      const C = g.players[ch.p];
      html += `<button class="slot chal" disabled style="--pc:${C.color}"><span class="chip-token" style="background:${C.color}">${esc(initials(C.name))}</span></button>`;
    } else {
      html += `<button class="slot gap ${canClick ? 'can' : ''}" ${canClick ? `data-act="slot" data-i="${i}"` : 'disabled'} aria-label="Lücke ${i + 1}"><span>+</span></button>`;
    }
    if (i < tl.length) html += `<div class="tcard" style="--pc:${P.color}">${cardInner(card(tl[i]))}</div>`;
  }
  return `<div class="timeline">${html}</div>`;
}

function cardInner(c) {
  return `<span class="cy">${c.y}</span><span class="ct">${esc(c.t)}</span><span class="ca">${esc(c.a)}</span>`;
}

const initials = n => n.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();

function scoreboard(g) {
  if (g.mode === 'coop') {
    const P = g.players[0];
    return `<div class="scores"><div class="score active" style="--pc:${P.color}">
      <div class="sname">Team</div>
      <div class="sbar"><span style="width:${Math.min(100, P.timeline.length / g.target * 100)}%"></span></div>
      <div class="smeta">${P.timeline.length}/${g.target} Karten · ${tokenDots(P.tokens)}</div>
    </div></div>`;
  }
  return `<div class="scores">${g.players.map((P, i) => `<div class="score ${i === g.turn ? 'active' : ''}" style="--pc:${P.color}">
      <div class="sname"><span class="pdot" style="background:${P.color}"></span>${esc(P.name)} ${P.level !== 'original' ? `<span class="badge">${LEVELS[P.level].label}</span>` : ''}</div>
      <div class="sbar"><span style="width:${Math.min(100, P.timeline.length / g.target * 100)}%"></span></div>
      <div class="smeta">${P.timeline.length}/${g.target} · ${tokenDots(P.tokens)}
        ${P.tokens >= 3 ? `<button class="buy" data-act="buy" data-p="${i}" title="3 Token gegen eine Karte tauschen">Karte kaufen</button>` : ''}</div>
    </div>`).join('')}</div>`;
}

function djDeck(g) {
  const A = g.players[g.turn];
  const listening = g.phase === 'listen' || g.phase === 'challenge';
  const t = U.track[g.current];
  const canLink = t && t.id;
  return `<div class="deck">
    <div class="deck-vinyl">${vinylSvg(96, U.playing)}</div>
    <div class="deck-body">
      <div class="who">${g.mode === 'coop' ? 'Ihr seid dran' : `<span class="pdot" style="background:${A.color}"></span>${esc(A.name)} ist dran`}</div>
      <div class="deck-btns">
        ${U.playing
          ? `<button class="primary" data-act="pause">❚❚ Pause</button>`
          : `<button class="primary" data-act="play" ${listening ? '' : 'disabled'}>▶ Song abspielen</button>`}
        ${U.fallback && canLink ? `<button data-act="open-link" title="Öffnet den Song in der Spotify-App – dort steht der Titel, also nur der DJ schaut hin">In Spotify öffnen</button>` : ''}
        ${g.phase === 'listen' ? `<button class="ghost" data-act="skip" ${A.tokens < 1 ? 'disabled' : ''} title="Kostet 1 Token">Überspringen (1 Token)</button>` : ''}
        <button class="ghost" data-act="peek" title="Zeigt Interpret und Titel – nur für den DJ">Song-Info für DJ</button>
      </div>
      <div class="deck-meta">${trackStatus(g)} · Runde ${g.round} · ${g.deck.length} Karten im Stapel</div>
    </div>
  </div>`;
}

function phasePanel(g) {
  const A = g.players[g.turn];
  if (g.phase === 'listen') {
    return `<div class="phase">
      <p><b>${g.mode === 'coop' ? 'Gemeinsam' : esc(A.name)}:</b> Song anhören und die Lücke anklicken, in die er gehört.${g.mode === 'coop' ? '' : ' Interpret und Titel laut sagen bringt einen Token.'}</p>
      <button class="primary" data-act="place" ${g.slot === null ? 'disabled' : ''}>Hier ablegen</button>
    </div>`;
  }
  if (g.phase === 'challenge') {
    const others = g.players.map((P, i) => ({ P, i })).filter(x => x.i !== g.turn);
    const btns = others.map(({ P, i }) => {
      const done = g.challenges.find(c => c.p === i);
      if (done) return `<button class="chal-btn done" data-act="undo-challenge" data-p="${i}" style="--pc:${P.color}">${esc(P.name)} ✓ <span class="tiny">zurücknehmen</span></button>`;
      return `<button class="chal-btn ${U.pending === i ? 'sel' : ''}" data-act="challenge" data-p="${i}" style="--pc:${P.color}" ${P.tokens < 1 ? 'disabled' : ''}>${esc(P.name)}: Einspruch!</button>`;
    }).join('');
    return `<div class="phase">
      <p><b>Einspruch-Runde:</b> Glaubt jemand, dass ${esc(A.name)} falsch liegt? Für 1 Token den Einspruch drücken und dann die Lücke wählen, wo der Song wirklich hingehört.</p>
      ${U.pending !== null ? `<p class="hint">${esc(g.players[U.pending].name)}: Klick jetzt auf eine freie Lücke in ${esc(A.name)}s Zeitleiste.</p>` : ''}
      <div class="chal-row">${btns}</div>
      <button class="primary" data-act="reveal">Aufdecken</button>
    </div>`;
  }
  if (g.phase === 'reveal') {
    const c = card(g.current);
    const who = g.mode === 'coop' ? [] : [g.turn, ...g.challenges.map(x => x.p)];
    const claimRows = who.map(p => {
      const P = g.players[p], cl = g.claims[p] || {};
      const isActive = p === g.turn;
      if (!isActive && P.level === 'original') return '';
      if (isActive && P.level === 'original') {
        return `<label class="claim"><input type="checkbox" data-act="claim" data-p="${p}" data-k="ta" ${cl.ta ? 'checked' : ''}><span>${esc(P.name)} hat Interpret <i>und</i> Titel richtig genannt (+1 Token)</span></label>`;
      }
      return `<div class="claim-group"><b>${esc(P.name)} (${LEVELS[P.level].label})</b>
        <label class="claim"><input type="checkbox" data-act="claim" data-p="${p}" data-k="ta" ${cl.ta ? 'checked' : ''}><span>Interpret und Titel genannt</span></label>
        ${P.level === 'experte' ? `<label class="claim"><input type="checkbox" data-act="claim" data-p="${p}" data-k="yr" ${cl.yr ? 'checked' : ''}><span>exaktes Jahr genannt</span></label>` : ''}
      </div>`;
    }).join('');
    return `<div class="phase reveal">
      <div class="big-card">${cardInner(c)}</div>
      ${claimRows ? `<div class="claims">${claimRows}</div>` : ''}
      <button class="primary" data-act="evaluate">Auswerten</button>
    </div>`;
  }
  if (g.phase === 'result') {
    const r = g.result;
    const good = r.gotCard !== null && r.gotCard !== undefined;
    return `<div class="phase result ${good ? 'good' : 'bad'}">
      <div class="big-card small">${cardInner(card(r.cardId))}</div>
      <div>${r.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>
      <button class="primary" data-act="next">Weiter</button>
    </div>`;
  }
  return '';
}

function gameView() {
  const g = S.game;
  const A = g.players[g.turn];
  const others = g.mode === 'coop' ? '' : g.players.map((P, i) => i === g.turn ? '' : `<div class="mini" style="--pc:${P.color}">
      <div class="mini-name"><span class="pdot" style="background:${P.color}"></span>${esc(P.name)}</div>
      <div class="mini-years">${P.timeline.map(id => `<span>${year(id)}</span>`).join('')}</div>
    </div>`).join('');
  return `<main class="game">
    ${scoreboard(g)}
    ${djDeck(g)}
    <section class="board" style="--pc:${A.color}">
      <div class="board-title">${g.mode === 'coop' ? 'Eure Zeitleiste' : `Zeitleiste von ${esc(A.name)}`}<span class="muted small"> · ältere Songs links, neuere rechts</span></div>
      ${timelineHtml(g, g.turn, g.phase === 'listen' || g.phase === 'challenge')}
    </section>
    ${phasePanel(g)}
    ${others ? `<section class="others"><div class="board-title small">Die anderen</div>${others}</section>` : ''}
    <details class="log"><summary>Spielverlauf</summary>${g.log.map(l => `<p>${esc(l)}</p>`).join('')}</details>
  </main>`;
}

function overView() {
  const g = S.game;
  if (!g) { S.screen = 'setup'; return setupView(); }
  let title, sub;
  if (g.mode === 'coop') {
    title = g.lost ? 'Knapp daneben!' : 'Gewonnen!';
    sub = g.lost ? `Ihr hattet ${g.players[0].timeline.length} von ${g.target} Karten.` : `Ihr habt ${g.target} Karten zusammen richtig gelegt.`;
  } else if (g.winner !== null && g.winner !== undefined) {
    title = `${g.players[g.winner].name} gewinnt!`;
    sub = `${g.target} Karten in der richtigen Reihenfolge – Respekt.`;
  } else {
    title = 'Spiel vorbei'; sub = 'Der Stapel ist leer.';
  }
  const ranking = g.players.map((P, i) => ({ P, i })).sort((a, b) => b.P.timeline.length - a.P.timeline.length || b.P.tokens - a.P.tokens);
  const lastResult = g.result ? `<div class="phase result good">${g.result.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>` : '';
  return `<main class="over">
    <div class="over-head">${vinylSvg(120, true)}<div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div>
    ${lastResult}
    <section class="panel">
      ${ranking.map(({ P, i }, r) => `<div class="rank" style="--pc:${P.color}">
        <div class="rank-head"><span class="rank-n">${r + 1}.</span><span class="pdot" style="background:${P.color}"></span><b>${esc(g.mode === 'coop' ? 'Team' : P.name)}</b><span class="muted small">${P.timeline.length} Karten · ${P.tokens} Token</span></div>
        <div class="mini-cards">${P.timeline.map(id => { const c = card(id); return `<div class="tcard sm" style="--pc:${P.color}">${cardInner(c)}</div>`; }).join('')}</div>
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
  let view;
  if (S.screen === 'game' && S.game) view = gameView();
  else if (S.screen === 'over' && S.game) view = overView();
  else { S.screen = 'setup'; view = setupView(); }
  // Fokus im Namensfeld nicht verlieren
  const focused = document.activeElement;
  const fKey = focused && focused.dataset && focused.dataset.bind === 'pname' ? focused.dataset.i : null;
  $('#app').innerHTML = header() + view + modals();
  if (fKey !== null) { const el = document.querySelector(`[data-bind="pname"][data-i="${fKey}"]`); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
}

// ---------- Start ----------
(async function init() {
  render();
  try {
    const err = await SP.handleRedirect();
    if (err) toast(err, 'error');
    else if (SP.isLoggedIn() && !new URLSearchParams(location.search).has('code')) { /* schon eingeloggt */ }
  } catch (e) { toast('Spotify-Login fehlgeschlagen: ' + e.message, 'error'); }
  if (SP.isLoggedIn()) {
    loadSpotifyInfo();
    if (S.game && S.screen === 'game') prepareTrack(S.game.current);
  }
  render();
})();
