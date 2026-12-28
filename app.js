// Beatline – Musik-Zeitstrahl-Spiel. Spiellogik + Oberfläche.
'use strict';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Online-Gäste nehmen die Songdaten der sichtbaren Karten vom Host (S.game.songs), nicht aus ihrer eigenen Songliste:
// Hat ein Gerät eine andere Version von songs.js/playlist.js geladen, zeigt die Karten-id (= Index) sonst einen falschen Song.
const songOf = id => (NET.role === 'guest' && S.game && S.game.songs && S.game.songs[id]) || SONGS[id];
const card = id => { const s = songOf(id); return { id, y: s[0], a: s[1], t: s[2], m: s[3] }; };
const year = id => songOf(id)[0];
// Schwierigkeit „Month/Year“: Songs haben als 5. Feld den Veröffentlichungsmonat (0 = unbekannt)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthOf = id => songOf(id)[4] || 0;
const byMonth = () => !!(S.game && S.game.months);
// Sortierwert: im Monatsmodus Jahr + Monat, sonst nur das Jahr
const when = id => (byMonth() ? year(id) * 12 + Math.max(monthOf(id), 1) - 1 : year(id));
const dateLabel = id => (byMonth() && monthOf(id) ? `${MONTHS[monthOf(id) - 1]} ${year(id)}` : String(year(id)));

const COLORS = ['#c9452b', '#2f8f86', '#d9a441', '#7a9140', '#8a6cc4', '#c25f8a', '#4a86b8', '#b06f3c'];
const TIMER_MS = 10_000;
// Team-Modus: höchstens 4 Teams mit festen Farben. Im Warteraum sitzt jeder einzeln (p.team = 0..3),
// beim Start werden die Spieler eines Teams zu einem Platz mit gemeinsamem Zeitstrahl zusammengefasst.
const TEAMS = [
  { name: 'Red', color: '#e5484d' },
  { name: 'Blue', color: '#3b82f6' },
  { name: 'Purple', color: '#8b5cf6' },
  { name: 'Green', color: '#2fa35b' },
];
const teamCount = st => Math.min(TEAMS.length, Math.max(2, +st.teamCount || 2));
const validTeam = (st, t) => Number.isInteger(t) && t >= 0 && t < teamCount(st);
function smallestTeam(st, skip) {
  const cnt = Array(teamCount(st)).fill(0);
  st.players.forEach(p => { if (p !== skip && validTeam(st, p.team)) cnt[p.team]++; });
  return cnt.indexOf(Math.min(...cnt));
}
// Jeder Spieler ohne gültiges Team kommt ins kleinste Team
function fixTeams(st) {
  if (!st.teams) return;
  st.players.forEach(p => { if (!validTeam(st, p.team)) p.team = smallestTeam(st, p); });
}
function shuffleTeams(st) {
  const n = teamCount(st);
  shuffle(st.players.map((_, i) => i)).forEach((pi, k) => { st.players[pi].team = k % n; });
}
// Deck „Hiphop & RnB“ (hiphop.js): eigene Songs mit Charts-Feld "H" plus die über ihre Apple-id
// gelisteten Songs aus Adrian's playlist (HIPHOP_FROM_PLAYLIST). Gleiche Apple-id nur einmal.
const HIPHOP = (() => {
  const want = new Set(window.HIPHOP_FROM_PLAYLIST || []), seen = new Set(), ids = new Set();
  SONGS.forEach((s, i) => {
    if (s[3] === 'H') ids.add(i);
    else if (s[3] === 'A' && want.has(s[5]) && !seen.has(s[5])) { seen.add(s[5]); ids.add(i); }
  });
  return ids;
})();
// Deck „German charts“ (german.js): nur deutschsprachige Songs. Eigene Songs mit Charts-Feld "G" plus
// die über ihre Apple-id gelisteten deutschsprachigen Hits aus songs.js und hiphop.js (GERMAN_FROM_CHARTS).
const GERMAN = (() => {
  const want = new Set(window.GERMAN_FROM_CHARTS || []), seen = new Set(), ids = new Set();
  SONGS.forEach((s, i) => {
    if (s[3] === 'G') ids.add(i);
    else if (want.has(s[5]) && !seen.has(s[5])) { seen.add(s[5]); ids.add(i); }
  });
  return ids;
})();
// Deck „Whitegirl“ (whitegirl.js): eigene Songs mit Charts-Feld "W" plus die über ihre Apple-id
// gelisteten Songs aus den anderen Dateien (WHITEGIRL_FROM_DECKS).
const WHITEGIRL = (() => {
  const want = new Set(window.WHITEGIRL_FROM_DECKS || []), seen = new Set(), ids = new Set();
  SONGS.forEach((s, i) => {
    if (s[3] === 'W') ids.add(i);
    else if (want.has(s[5]) && !seen.has(s[5])) { seen.add(s[5]); ids.add(i); }
  });
  return ids;
})();
// Deck „Deutschrap“ (deutschrap.js): eigene Songs mit Charts-Feld "R" plus die über ihre Apple-id
// gelisteten Deutschrap-Songs aus den anderen Dateien (DEUTSCHRAP_FROM_OTHERS).
const DEUTSCHRAP = (() => {
  const want = new Set(window.DEUTSCHRAP_FROM_OTHERS || []), seen = new Set(), ids = new Set();
  SONGS.forEach((s, i) => {
    if (s[3] === 'R') ids.add(i);
    else if (want.has(s[5]) && !seen.has(s[5])) { seen.add(s[5]); ids.add(i); }
  });
  return ids;
})();
// Deck „All songs mixed“: alle Songs aus allen Dateien, jeder nur einmal. Doppelt heißt: gleiche Apple-id oder
// gleicher Titel und Interpret (z. B. „OutKast“/„Outkast“). Von zweien bleibt der erste, außer nur der zweite hat einen Monat.
const MIX = (() => {
  const seen = new Map(), ids = new Set();
  const norm = (x, brackets) => MATCH.norm(x.replace(/@/g, 'at '), brackets);   // „@ MEH“ und „Meh“ sind zwei Songs
  SONGS.forEach((s, i) => {
    const keys = [norm(s[2], true) + '|' + norm(s[1].replace(/^ms\.? /i, ''))];
    if (s[5]) keys.push(s[5]);
    const old = keys.map(k => seen.get(k)).find(x => x !== undefined);
    const keep = old === undefined || (s[4] && !SONGS[old][4]) ? i : old;
    if (keep === i) { ids.delete(old); ids.add(i); }
    keys.forEach(k => seen.set(k, keep));
  });
  return ids;
})();
// Gehört Song i zum Deck? „A“ nur in Adrian's playlist, „H“ nur in Hiphop & RnB, „G“ nur in German charts, „W“ nur in Whitegirl, „R“ nur in Deutschrap
function inDeck(market, s, i) {
  if (market === 'HIPHOP') return HIPHOP.has(i);
  if (market === 'DE') return GERMAN.has(i);
  if (market === 'WHITEGIRL') return WHITEGIRL.has(i);
  if (market === 'RAP_DE') return DEUTSCHRAP.has(i);
  if (market === 'MIX') return MIX.has(i);
  if (s[3] === 'H' || s[3] === 'G' || s[3] === 'W' || s[3] === 'R') return false;
  if ((market === 'ADRIAN') !== (s[3] === 'A')) return false;
  if (market === 'US' && s[3] === 'DE') return false;
  return true;
}
const deckFamily = m => (['ALL', 'DE', 'US'].includes(m) ? 'CHARTS' : m);
const MIN_YEAR = Math.min(...SONGS.map(s => s[0]));
const MAX_YEAR = Math.max(...SONGS.map(s => s[0]));
const STORE = 'jg.state.v2';

// ---------- Zustand ----------
function freshState() {
  return {
    screen: 'home',
    settings: {
      teams: false, target: 10, market: 'ALL', from: Math.min(...SONGS.filter((s, i) => inDeck('ALL', s, i)).map(s => s[0])), to: MAX_YEAR,
      players: [],
    },
    game: null,
  };
}
// Karten-ids sind Indizes in SONGS. Der Spielstand merkt sich darum die Songliste, zu der er gehört: Anzahl + Prüfsumme.
// Verglichen wird nur der Anfang der Liste – hinten angehängte Songs ändern keine Indizes und stören nicht.
function songVer(n = SONGS.length) {
  let h = 0;
  for (let i = 0; i < n; i++) {
    const k = SONGS[i][1] + '|' + SONGS[i][2];
    for (let j = 0; j < k.length; j++) h = (h * 31 + k.charCodeAt(j)) | 0;
  }
  return `${n}:${h}`;
}
const SONG_VER = songVer();
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
// Passt die gespeicherte Partie zur heutigen Songliste? Stände ohne Version (vor #42): wenigstens müssen alle Karten existieren.
function gameUsable(g, ver) {
  if (!isObj(g) || !Array.isArray(g.players) || !g.players.length || !Array.isArray(g.deck) || !Array.isArray(g.discard) || !Array.isArray(g.log)) return false;
  const lists = g.players.map(P => isObj(P) && (g.mode === 'lyrics' ? P.cards : P.timeline));
  if (!lists.every(Array.isArray) || !g.players[g.turn]) return false;
  if (ver) {
    const n = parseInt(ver, 10);
    if (!(n <= SONGS.length) || songVer(n) !== ver) return false;
  }
  const res = g.result || {};
  const ids = [...g.deck, ...g.discard, ...lists.flat(), ...g.players.map(P => P.start), g.current, res.cardId, ...(res.snap || [])];
  return ids.every(id => id === null || id === undefined || !!SONGS[id]);
}
let droppedGame = false;   // gespeicherte Partie verworfen: init() sagt Bescheid
function loadLocal() {
  let s = null;
  try { s = JSON.parse(LS.get(STORE)); } catch { /* unlesbar: von vorn */ }
  if (!isObj(s) || !isObj(s.settings)) return freshState();
  s.settings = { ...freshState().settings, ...s.settings };
  if (!Array.isArray(s.settings.players)) s.settings.players = [];
  if (s.game && !gameUsable(s.game, s.songVer)) { s.game = null; droppedGame = true; }
  if (!s.game && (s.screen === 'game' || s.screen === 'over')) s.screen = NET.role === 'host' ? 'room' : 'home';
  delete s.songVer;
  return s;
}
let S = loadLocal();
LS.del('jg.state.v1');

// Nur für die Oberfläche, wird nicht gespeichert
const U = {
  pending: null,        // Spieler-Index, der gerade seinen Token legen will
  toast: null,
  track: {},            // cardId -> 'loading' | {url} | null
  refreshed: new Set(), // Karten, deren tote Hörprobe schon einmal frisch nachgeschlagen wurde
  dead: new Set(),      // Karten ohne Apple-Vorschau (diese Sitzung) – werden aussortiert
  playing: false,
  autoKey: null,        // welcher Song zuletzt automatisch gestartet wurde
  netCode: '',
  joinCode: null,       // über Einladungslink gekommen: nur Profil + „Join room“
  modal: null,          // { kind: 'seat', i } | { kind: 'room' }
  draft: null,          // Profil, das gerade im Fenster bearbeitet wird
  picker: null,         // Profilbild-Auswahl offen: { for: 'me' | 'draft' }
  avQuery: '',
  netReady: false,      // Gast: erster Stand vom Host angekommen
  notice: null,         // Host: Fehlermeldung für einen Gast
  seenNotice: undefined,
  lastSig: null,
  guess: { t: '', a: '' },
  drag: null,
  renderPending: false,
  settle: false,        // kleine Einrast-Animation nach dem Ablegen
  tdrag: null,          // Token wird gerade gezogen
  seen: {},             // Host: offene Verbindungen je Gast (#36)
  picked: false,        // eigene Karte angetippt: jetzt eine Lücke wählen
  focusNext: null,      // Selektor, der nach dem nächsten Zeichnen den Fokus bekommt (nur Tastatur)
  lastAct: null,        // zuletzt benutzter Knopf (Safari fokussiert Knöpfe beim Klicken nicht)
  dialogs: [],          // offene Fenster: { name, back: Selektor, der den Fokus danach zurückbekommt }
  covers: {},           // cardId -> Cover-Adresse | null
  revealing: null,      // Ergebnis, das gerade aufgedeckt wird
  revealed: null,
  revealRun: null,
  booted: false,
  turnSig: null, lastTurn: null, lastN: 0, turnAnim: null,
  songQ: '',            // Suchleiste „Is my song in Beatline?“
  songSent: new Set(),  // schon geschickte Songwünsche (diese Sitzung)
  songBusy: false,
};

// ---------- Seiten-Zoom ----------
// Statt Cmd +/– passt sich die Seite selbst ans Fenster an: Jede Ansicht braucht etwa ZOOM_H px Höhe
// (gemessen bei Zoom 1, Spiel: beim Legen bis Unterkante Eingabefelder). Zu niedrige Fenster (Laptop, iPad quer)
// werden verkleinert, große Monitore vergrößert. Handys (hochkant und quer) behalten ihr eigenes Layout
// aus style.css ohne Zoom. Wird bei jedem render() und bei Größenänderung neu berechnet.
const ZOOM_H = { game: 970, lyrics: 760, room: 900, home: 860 }; // room + home inkl. Suchleiste „Is my song in Beatline?“; lyrics = Lyrics-Spielansicht (füllt das Fenster selbst)
const ZOOM_W = 1280, ZOOM_MIN = 0.6, ZOOM_MAX = 1.4;
// Handy hochkant und quer: eigenes Layout ohne Zoom. Dieselbe Bedingung steht in style.css an jedem Handy-Block.
const PHONE = matchMedia('(max-width: 760px), (max-width: 1000px) and (max-height: 500px)');
// Hat jemand im Browser gezoomt (Cmd +)? outerWidth bleibt dabei gleich, innerWidth schrumpft. Nur echte Zoomstufen zählen,
// sonst hielte man auch eine Seitenleiste oder die Entwicklertools für Zoom. Safari meldet den Zoom nicht in devicePixelRatio.
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.85, 0.9, 1.1, 1.15, 1.25, 1.5, 1.75, 2, 2.5, 3];
function browserZoom() {
  const r = outerWidth / innerWidth;
  const step = ZOOM_STEPS.reduce((a, b) => (Math.abs(r - b) < Math.abs(r - a) ? b : a), 1);
  if (step === 1 || Math.abs(r / step - 1) > 0.03) return 1;
  const base = devicePixelRatio / step * 4;   // ohne Zoom ist devicePixelRatio ein Vielfaches von 0,25
  return window.GestureEvent || Math.abs(base - Math.round(base)) < 0.08 ? step : 1;
}
let ZOOM = 1, zoomSig = '';
function zoomHeight() { // gleiche Reihenfolge wie in render()
  if (NET.blocked || (NET.role === 'guest' && !U.netReady)) return ZOOM_H.home;
  if (NET.role === 'local' && U.joinCode) return ZOOM_H.home;
  if (S.screen === 'game' && S.game) return S.game.mode === 'lyrics' ? ZOOM_H.lyrics : ZOOM_H.game;
  if (S.screen === 'home' && NET.role === 'local') return ZOOM_H.home;
  return ZOOM_H.room;
}
function fitZoom() {
  const w = innerWidth, h = innerHeight; // Bildschirm-px, hängen nicht vom CSS-Zoom ab
  // Einpassen ins Fenster, wie es ohne Browser-Zoom wäre: Sonst rechnete die Seite jede Vergrößerung wieder heraus
  const bz = browserZoom(), fw = w * bz, fh = h * bz;
  let z = PHONE.matches ? 1 : Math.min(fh / zoomHeight(), Math.max(zoomHeight() === ZOOM_H.home && fw >= 1100 ? 0 : 1, fw / ZOOM_W));   // Startbildschirm quer: Text und Platte brauchen immer 1280 px nebeneinander
  z = Math.floor(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) * 100 + 1e-6) / 100;   // abrunden, sonst ragt die Seite ein paar px aus dem Fenster
  const sig = `${z}|${w}|${h}`;
  if (sig === zoomSig) return;
  zoomSig = sig;
  ZOOM = z;
  const root = document.documentElement.style;
  root.zoom = z === 1 ? '' : String(z);
  // vh/vw würden mitgezoomt; style.css rechnet darum mit diesen Werten
  root.setProperty('--vh', (h / z / 100) + 'px');
  root.setProperty('--vw', (w / z / 100) + 'px');
  document.documentElement.classList.toggle('narrow', w / z < 1100);   // Startbildschirm: Platte unter statt neben dem Text
}
// getBoundingClientRect und clientX liefern Bildschirm-px. Die Spiel-Logik rechnet in CSS-px der Seite,
// darum durch den Zoom teilen (bei ZOOM = 1 ändert sich nichts).
function box(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left / ZOOM, top: r.top / ZOOM, right: r.right / ZOOM, bottom: r.bottom / ZOOM, width: r.width / ZOOM, height: r.height / ZOOM };
}
const ptX = e => e.clientX / ZOOM, ptY = e => e.clientY / ZOOM;

function save() { if (NET.maySave) LS.set(STORE, JSON.stringify({ ...S, songVer: SONG_VER })); }

function toast(msg, kind = 'info') {
  U.toast = { msg, kind, at: Date.now() };
  say(msg);
  render();
  const at = U.toast.at;
  setTimeout(() => { if (U.toast && U.toast.at === at) { U.toast = null; render(); } }, 4200);
}

const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

function poolFor(st) {
  const ids = [];
  SONGS.forEach((s, i) => {
    if (s[0] < st.from || s[0] > st.to) return;
    if (!inDeck(st.market, s, i)) return;
    if (st.difficulty === 'month' && !s[4]) return;
    ids.push(i);
  });
  return ids;
}

// ---------- Spiellogik ----------
function draw(g) {
  // Songs ohne Vorschau (U.dead) kommen beim Neumischen nicht zurück
  if (!g.deck.length && g.discard.length) { g.deck = shuffle(g.discard.filter(id => !U.dead.has(id))); g.discard = []; }
  return g.deck.length ? g.deck.pop() : null;
}

function slotValid(timeline, slot, y) {
  const prev = timeline[slot - 1], next = timeline[slot];
  return (prev === undefined || when(prev) <= y) && (next === undefined || y <= when(next));
}

function insertSorted(timeline, id) {
  const y = when(id);
  let i = 0;
  while (i < timeline.length && when(timeline[i]) <= y) i++;
  timeline.splice(i, 0, id);
}

function log(msg) {
  const g = S.game;
  if (!g) return;
  g.log.unshift(msg);
  g.log = g.log.slice(0, 50);
}

// g.gone = Zahl der entfernten Spieler (#36): Danach haben die Plätze andere Nummern, alte Aktionen gelten nicht mehr
const phaseKey = g => (g.mode === 'lyrics' ? LYR.keyOf(g) : `${g.round}|${g.turn}|${g.startDone}|${g.phase}${g.gone ? '.' + g.gone : ''}`);
const deckCount = g => typeof g.deck === 'number' ? g.deck : g.deck.length;
const HIDDEN = ['start', 'place', 'tokens'];

// Darf dieses Gerät (bzw. der Absender `from`) für Spieler p handeln?
// „Next“ nach dem Aufdecken (#21): nur der Spieler, der als Nächstes dran ist, oder der Host. Lokal alle.
function mayAdvance(nextIdx, from = NET.cid) {
  return (NET.role !== 'guest' && from === NET.cid) || controls(nextIdx, from);
}
// Wer ist nach dem Aufdecken dran? (Timeline: Startkarten reihum, danach wieder der Startspieler)
function nextUp(g) {
  if (g.phase === 'start-result') return g.startDone + 1 < g.players.length ? (g.turn + 1) % g.players.length : g.startPlayer;
  return (g.turn + 1) % g.players.length;
}
function waitNext(name) {
  return `<p class="muted small wait-next">Waiting for <b>${esc(name)}</b> to go on …</p>`;
}

function controls(p, from = NET.cid) {
  const list = S.game ? S.game.players : S.settings.players;
  const P = list[p];
  if (!P) return false;
  if (NET.role === 'local') return true;
  if (Array.isArray(P.cids)) {   // Team: jedes Mitglied, Spieler ohne eigenes Gerät spielen am Host
    if (NET.role === 'host' && from === NET.cid) return P.cids.some(c => !c || c === NET.cid);
    return !!from && P.cids.includes(from);
  }
  if (NET.role === 'host' && from === NET.cid) return !P.cid || P.cid === NET.cid;
  return !!P.cid && P.cid === from;
}

function startGame() {
  if (LYR.isLyrics()) { LYR.start(); return; }   // zweiter Spielmodus, siehe lyrics.js
  const st = S.settings;
  let units;
  if (st.teams) {
    fixTeams(st);
    units = TEAMS.slice(0, teamCount(st)).map((t, ti) => ({ t, ps: st.players.filter(p => p.team === ti) }))
      .filter(x => x.ps.length)
      .map(x => ({
        name: 'Team ' + x.t.name, avatar: null, color: x.t.color,
        members: x.ps.map(p => (p.name || '').trim() || 'Player').join(', '),
        crew: x.ps.map(p => ({ name: (p.name || '').trim() || 'Player', avatar: cleanAvatar(p.avatar) })),
        cids: x.ps.map(p => p.cid || null), cid: null,
      }));
    if (units.length < 2) { toast('You need at least 2 teams with players – tap a seat to change its team.', 'error'); return; }
  } else {
    units = st.players.map((p, i) => ({
      name: (p.name || '').trim() || 'Player ' + (i + 1), avatar: cleanAvatar(p.avatar),
      color: COLORS[i % COLORS.length], members: '', cid: p.cid || null,
    }));
    if (units.length < 2) { toast(NET.role === 'host' ? 'Wait until at least one friend has joined.' : 'You need at least 2 players.', 'error'); return; }
  }
  const n = units.length;
  const pool = shuffle(poolFor(st));
  if (pool.length < n * (st.target + 4)) { toast('Not enough songs for these settings – widen the years or charts.', 'error'); return; }

  const g = {
    teams: st.teams, target: st.target, months: st.difficulty === 'month', deck: pool, discard: [],
    players: [], turn: 0, startPlayer: 0, startDone: 0, round: 1,
    phase: 'start', current: null, slot: null, guess: null, check: null,
    challenges: [], passed: [], timerEnd: 0, result: null, log: [], winner: null,
  };
  units.forEach(u => g.players.push({ ...u, tokens: 1, timeline: [], start: null }));
  g.players.forEach(P => { P.start = draw(g); });
  g.startPlayer = Math.floor(Math.random() * n);
  g.turn = g.startPlayer;
  // Erst auslosen (#22): Phase „draw“, nach DRAW_MS geht es mit der ersten Startkarte los (hostseitig im Timer)
  g.phase = 'draw'; g.drawId = Math.random().toString(36).slice(2, 8); g.drawEnd = Date.now() + DRAW_MS;

  S.game = g;
  S.screen = 'game';
  resetTurnUi();
  render();
}

function endDraw() {
  const g = S.game;
  g.phase = 'start';
  g.current = g.players[g.turn].start;
  log(`Drawn: ${g.players[g.turn].name} starts.`);
  prepareTrack(g.current);
}

// ---------- Auslosen, wer anfängt (#22) ----------
// Ein Lichtpunkt läuft im Uhrzeigersinn um die Plätze, wird langsamer und bleibt beim Startspieler stehen.
// Nur Optik: Jedes Gerät spielt die Animation selbst ab, das Ergebnis (g.startPlayer) kommt vom Host.
const DRAW_MS = 4300;
const drawRef = g => Math.max(0, g.players.findIndex((_, i) => controls(i)));   // beim Auslosen sitzt man selbst vorne
const seatK = (g, i) => (i - (g.phase === 'draw' ? drawRef(g) : g.turn) + g.players.length) % g.players.length;
function seatSpot(g, i) {
  return g.phase === 'draw' && U.spin && U.spin.at === i ? (U.spin.win ? 'spot spot-win' : 'spot') : '';
}
function drawSpin() {
  const g = S.game;
  if (!g || S.screen !== 'game' || g.phase !== 'draw') { U.spin = null; return; }
  const key = g.drawId;
  if (U.spin && U.spin.key === key) return;
  const n = g.players.length, first = drawRef(g);
  const total = Math.max(2, Math.ceil(14 / n)) * n + (g.startPlayer - first + n) % n;
  U.spin = { key, at: first, win: false };
  let j = 0;
  const show = () => {
    document.querySelectorAll('.seat.spot').forEach(el => el.classList.remove('spot', 'spot-win'));
    const el = document.querySelector(`.seat[data-seat="${U.spin.at}"]`);
    if (el) el.classList.add('spot');
    if (U.spin.win && el) el.classList.add('spot-win');
  };
  const step = () => {
    const G = S.game;
    if (!U.spin || U.spin.key !== key || !G || G.phase !== 'draw') return;
    if (j >= total) {
      U.spin.win = true; show();
      if (!document.hidden) SFX.login();
      toast(`${G.players[G.startPlayer].name} starts!`);
      return;
    }
    j++;
    U.spin.at = (first + j) % n;
    show();
    if (!document.hidden) SFX.tick(false);
    setTimeout(step, 45 + 380 * Math.pow(j / total, 2.6));   // erst schnell, dann immer langsamer
  };
  show();
  setTimeout(step, 250);
}

// ---------- Spieler ist weg: überspringen oder entfernen (#36) ----------
// Der Host weiß von jedem Gast, welche Verbindungen offen sind (U.seen: Geräte-id -> Kennungen), Gäste bekommen die Liste von ihm.
const SEEN_MS = 8000;   // so lange haben Gäste nach dem (Wieder-)Verbinden des Hosts Zeit, sich zu melden
function awayCids() {
  if (NET.role === 'guest') return U.away || [];
  if (NET.role !== 'host' || !U.hostSince || Date.now() - U.hostSince < SEEN_MS) return [];
  const all = [...S.settings.players, ...(S.game ? S.game.players : [])].flatMap(P => [P.cid, ...(P.cids || [])]);
  return [...new Set(all)].filter(c => c && c !== NET.cid && !(U.seen[c] && U.seen[c].size));
}
// Ein Team ist erst weg, wenn alle seine Geräte weg sind. Plätze ohne eigenes Gerät spielen am Host.
function isAway(P) {
  const ids = Array.isArray(P.cids) ? P.cids : [P.cid], away = awayCids();
  return ids.every(c => c && away.includes(c));
}
const isHost = from => NET.role === 'host' && from === NET.cid;
const canRemove = (P, from = NET.cid) => isHost(from) && !(Array.isArray(P.cids) ? P.cids : [P.cid]).includes(NET.cid);
const removeBtn = (P, i) => (canRemove(P) ? `<button class="seat-x" data-act="remove-player" data-i="${i}" title="Remove ${esc(P.name)}" aria-label="Remove ${esc(P.name)} from the game">✕</button>` : '');
const awayTag = P => (isAway(P) ? '<span class="off-tag">offline</span>' : '');
// Hinweis unten im Feld, wenn der Spieler am Zug weg ist
function awayNote(P) {
  return `<p><b>${esc(P.name)} is offline.</b> ${NET.role === 'host' ? 'Wait for them or skip this turn – they keep everything they have.' : 'The host can skip this turn.'}</p>
    ${NET.role === 'host' ? `<button class="ghost" data-act="${S.game.mode === 'lyrics' ? 'ly-pass' : 'skip-turn'}">Skip turn</button>` : ''}`;
}

function skipTurn(g) {
  const P = g.players[g.turn];
  if (!isAway(P)) return;
  if (g.phase === 'start') { loginStart({ t: '', a: '' }); return; }   // Startkarte aufdecken, ohne Token
  if (g.phase !== 'place') return;
  stopMusic();
  g.discard.push(g.current);
  log(`${P.name} is offline – turn skipped.`);
  nextTurn();
}

// Nummern nach dem Entfernen von Platz r; null = war der Entfernte
const shiftIdx = r => i => (i === null || i === undefined ? i : i === r ? null : i > r ? i - 1 : i);

function removePlayer(r, from) {
  const g = S.game, P = g.players[r];
  if (!P || !canRemove(P, from)) return null;
  if (g.phase === 'draw') return 'One moment – the start player is being drawn.';
  // Aus dem Raum nehmen und draußen halten
  const cids = (P.cids || [P.cid]).filter(Boolean), st = S.settings;
  S.kicked = [...(S.kicked || []), ...cids];
  if (P.crew) st.players = st.players.filter(p => !(TEAMS[p.team] && 'Team ' + TEAMS[p.team].name === P.name));
  else if (P.cid) st.players = st.players.filter(p => p.cid !== P.cid);
  else { const k = st.players.findIndex(p => !p.cid && ((p.name || '').trim() || 'Player ' + (r + 1)) === P.name); if (k >= 0) st.players.splice(k, 1); }
  g.log.unshift(`${P.name} was removed from the game.`);
  g.gone = (g.gone || 0) + 1;
  if (g.mode === 'lyrics') { LYR.remove(g, r); return null; }

  const onTurn = r === g.turn, wasStart = r === g.startPlayer, dealt = g.phase === 'result' || g.phase === 'start-result';
  const starting = g.phase === 'start' || g.phase === 'start-result';
  const startPlayed = P.timeline.includes(P.start);
  // Karten auf den Ablagestapel
  g.discard.push(...P.timeline);
  if (starting && !startPlayed && P.start !== null) g.discard.push(P.start);
  else if (onTurn && !dealt) g.discard.push(g.current);
  if (onTurn) g.challenges.forEach(c => { if (!dealt) g.players[c.p].tokens++; });   // Zug zählt nicht: gelegte Token zurück
  const to = shiftIdx(r), n = g.players.length - 1;
  g.players.splice(r, 1);
  g.startPlayer = wasStart ? r % n : to(g.startPlayer);
  U.pending = null;
  if (n === 1) { stopMusic(); g.turn = 0; g.winner = 0; S.screen = 'over'; return null; }

  if (onTurn) {
    stopMusic();
    const next = r % n;
    if (starting && g.startDone < n) {
      resetTurnUi();
      g.turn = next; g.phase = 'start'; g.current = g.players[next].start;
      g.guess = null; g.check = null; g.result = null;
      prepareTrack(g.current);
    } else if (starting) goTurn(g.startPlayer, false);
    else goTurn(next, next === g.startPlayer && !wasStart);
    return null;
  }
  g.turn = to(g.turn);
  if (starting && startPlayed) g.startDone--;
  g.passed = (g.passed || []).filter(p => p !== r).map(to);
  g.challenges = g.challenges.filter(c => c.p !== r).map(c => ({ ...c, p: to(c.p) }));
  if (g.result && g.phase === 'result') {
    g.result = { ...g.result, gotCard: to(g.result.gotCard), thief: to(g.result.thief), challenges: g.result.challenges.filter(c => c.p !== r).map(c => ({ ...c, p: to(c.p) })) };
    settleRound(g);
  }
  if (g.phase === 'tokens' && allDecided(g)) reveal();
  return null;
}

function resetTurnUi() {
  U.pending = null; U.guess = { t: '', a: '' }; U.settle = false; U.picked = false;
}

// Finale (#35): Hat jemand genug Karten, wird die Runde zu Ende gespielt. Danach gewinnt, wer allein die meisten hat.
// Bei Gleichstand (null) folgt noch eine ganze Runde.
function roundWinner(g) {
  const top = Math.max(...g.players.map(P => P.timeline.length));
  if (top < g.target) return null;
  const best = g.players.map((_, i) => i).filter(i => g.players[i].timeline.length === top);
  return best.length === 1 ? best[0] : null;
}
const inFinale = g => g.players.some(P => P.timeline.length >= g.target);
// Nach dem Aufdecken: Ist die Runde damit vorbei und steht jemand als Sieger fest?
function settleRound(g) { g.winner = nextUp(g) === g.startPlayer ? roundWinner(g) : null; }

// Startrunde: Startkarte hören, raten, aufdecken
function loginStart(guess) {
  const g = S.game, P = g.players[g.turn];
  const c = card(g.current);
  g.guess = { t: String(guess.t || '').trim().slice(0, 120), a: String(guess.a || '').trim().slice(0, 120) };
  g.check = MATCH.check(g.guess, c.a, c.t);
  P.timeline.push(g.current);
  const lines = [];
  if (g.check.ok) { P.tokens++; lines.push(`Got it: +1 token for ${P.name}!`); }
  else lines.push('No token this time.');
  g.result = { lines, cardId: g.current, start: true };
  log(`Start card ${P.name}: ${c.a} – ${c.t} (${dateLabel(c.id)})${g.check.ok ? ', +1 Token' : ''}`);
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
    log('Start round done – let\'s go!');
  }
  prepareTrack(g.current);
}

// Normaler Zug: Position + Titel + Interpret einloggen
function loginPlace(guess) {
  const g = S.game;
  if (g.slot === null) return 'Place the card in your timeline first.';
  const c = card(g.current);
  g.guess = { t: String(guess.t || '').trim().slice(0, 120), a: String(guess.a || '').trim().slice(0, 120) };
  g.check = MATCH.check(g.guess, c.a, c.t);
  g.challenges = []; g.passed = [];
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
  const y = when(g.current);
  const c = card(g.current);
  const snap = A.timeline.slice();
  const lines = [];
  let gotCard = null;
  const before = inFinale(g);

  if (g.check.ok) { A.tokens++; lines.push(`${A.name} got title and artist right: +1 token.`); }

  const activeOk = slotValid(A.timeline, g.slot, y);
  let thief = null;
  if (activeOk) {
    A.timeline.splice(g.slot, 0, g.current);
    gotCard = g.turn;
    lines.push(`${A.name} was right and keeps the card.`);
  } else {
    lines.push(`${A.name} was wrong.`);
    thief = g.challenges.find(ch => slotValid(A.timeline, ch.slot, y)) || null;
    if (thief) {
      insertSorted(g.players[thief.p].timeline, g.current);
      gotCard = thief.p;
      lines.push(`${g.players[thief.p].name} had the right token and steals the card!`);
    } else {
      g.discard.push(g.current);
      lines.push('The card is discarded.');
    }
  }
  if (g.challenges.length) lines.push(`${g.challenges.length === 1 ? 'The placed token is' : 'All placed tokens are'} gone.`);
  let correctSlot = 0;
  while (correctSlot < snap.length && when(snap[correctSlot]) < y) correctSlot++;

  g.result = {
    lines, gotCard, cardId: g.current, snap, slot: g.slot, activeOk,
    challenges: g.challenges.slice(), thief: thief ? thief.p : null, correctSlot,
  };
  log(`${c.a} – ${c.t} (${dateLabel(c.id)}): ${gotCard === null ? 'discarded' : 'goes to ' + g.players[gotCard].name}${g.check.ok ? ' · +1 token for ' + A.name : ''}`);
  g.phase = 'result';
  stopMusic();
  settleRound(g);   // Siegerehrung erst nach dem Aufdecken
  if (g.winner === null && inFinale(g)) {
    if (nextUp(g) === g.startPlayer) lines.push('It\'s a tie at the top – one more round!');
    else if (!before) lines.push(`${g.players[gotCard].name} has ${g.target} cards! The others can still catch up until the round is over.`);
  }
}

function nextTurn() {
  const g = S.game, i = nextUp(g);
  goTurn(i, i === g.startPlayer);
}
// Spieler i ist dran. roundOver: Damit ist eine Runde vorbei, im Finale kann das Spiel hier enden.
function goTurn(i, roundOver) {
  const g = S.game;
  g.winner = roundOver ? roundWinner(g) : null;
  g.turn = i;
  if (g.winner !== null) { S.screen = 'over'; return; }
  if (roundOver) g.round++;
  g.current = draw(g);
  g.phase = 'place'; g.slot = null; g.challenges = []; g.passed = []; g.guess = null; g.check = null; g.result = null;
  resetTurnUi();
  if (g.current === null) { g.winner = roundWinner(g); toast('The deck is empty – game over.', 'error'); S.screen = 'over'; return; }
  prepareTrack(g.current);
}

// ---------- Musik (Apple-Ausschnitte im Browser) ----------
// 6. Feld = Apple-Track-id (bevorzugt die Explicit-Version), sonst Suche nach Interpret + Titel
const resolveSong = id => { const s = songOf(id); return MUSIC.resolve(s[1], s[2], s[5]); };
async function prepareTrack(id) {
  if (id === null || id === undefined) return;
  if (U.track[id] !== undefined && U.track[id] !== 'loading') { maybeAutoplay(id); prefetchAhead(); return; }
  if (U.track[id] === 'loading') return;
  U.track[id] = 'loading';
  render();
  try {
    U.track[id] = await resolveSong(id);
  } catch (e) {
    // Apple antwortet nicht (Sperre wegen zu vieler Anfragen, Netz weg): nicht aufgeben, sondern warten und neu versuchen
    delete U.track[id];
    retryTrack(id, 'Apple is busy – trying again in a moment…');
    return;
  }
  const g = S.game;
  if (g && g.current === id && U.track[id] === null && (g.phase === 'place' || g.phase === 'start') && g.slot === null) {
    // Mehrere Songs hintereinander „nicht gefunden“ heißt fast immer: Apple bremst gerade. Dann warten statt weiter zu überspringen.
    if ((U.missRun = (U.missRun || 0) + 1) >= 3) {
      delete U.track[id];
      MUSIC.forget(songOf(id)[1], songOf(id)[2]);
      retryTrack(id, 'Apple is slow right now – waiting a moment…');
      return;
    }
    // Kein Ausschnitt gefunden: still durch einen neuen Song ersetzen
    U.dead.add(id);
    g.current = draw(g);
    if (g.phase === 'start') g.players[g.turn].start = g.current;
    render();
    prepareTrack(g.current);
    return;
  }
  if (U.track[id]) { MUSIC.preload(U.track[id].url); U.missRun = 0; U.retries = 0; }
  maybeAutoplay(id);
  render();
  prefetchAhead();
}

// Wartet immer länger (3 s, 6 s, 12 s, dann alle 20 s) und lädt den Song erneut, solange er noch dran ist
function retryTrack(id, msg) {
  const n = U.retries = (U.retries || 0) + 1;
  if (n === 1 || n % 3 === 0) toast(msg);
  render();
  clearTimeout(U.retryT);
  U.retryT = setTimeout(() => {
    const g = S.game;
    if (g && S.screen === 'game' && g.current === id && U.track[id] === undefined) prepareTrack(id);
  }, Math.min(20000, 3000 * 2 ** (n - 1)));
}

// Kommende Karten (offene Startkarten + oberste Stapelkarte) vorab bei Apple nachschlagen:
// gefunden → nächster Zug startet ohne Wartezeit; keine Vorschau → leise aussortieren, bevor sie dran ist.
async function prefetchAhead() {
  const g = S.game;
  if (!g || NET.role === 'guest' || !Array.isArray(g.deck) || U.prefetching) return;
  U.prefetching = true;
  try {
    for (let n = 0; n < 12; n++) {
      if (S.game !== g || S.screen !== 'game') return;
      const starts = g.players.filter(P => P.start != null && P.start !== g.current && !P.timeline.includes(P.start));
      const next = [...starts.map(P => P.start), g.deck[g.deck.length - 1]].find(id => id != null && U.track[id] === undefined);
      if (next === undefined) return;
      const t = await resolveSong(next);
      if (S.game !== g) return;
      if (t) { if (U.track[next] === undefined) U.track[next] = t; continue; }
      U.dead.add(next);
      const P = g.players.find(P => P.start === next);
      if (P) P.start = draw(g);
      else { const i = g.deck.lastIndexOf(next); if (i >= 0) g.deck.splice(i, 1); }
      save();
    }
  } catch { /* Apple gerade nicht erreichbar – dann eben beim Ziehen */ }
  finally { U.prefetching = false; }
}

// Gespeicherte Adresse ist tot: wegwerfen und den Song einmal frisch nachschlagen (#41).
// Beim Gast macht das der Host, die neue Adresse kommt dann mit dem nächsten Stand.
MUSIC.onDead(url => {
  MUSIC.drop(url);
  const g = S.game;
  if (!g || g.mode === 'lyrics' || S.screen !== 'game' || NET.role === 'guest') return;
  const id = g.current, t = U.track[id];
  if (!t || t.url !== url || (g.phase !== 'start' && g.phase !== 'place')) return;
  if (U.refreshed.has(id)) { toast('This preview won\'t load. Tap the record player to try again.', 'error'); return; }
  U.refreshed.add(id);
  delete U.track[id];
  U.autoKey = null;
  prepareTrack(id);
});
// Für Song-Fenster und Tontest: spielen, bei toter Adresse einmal frisch nachschlagen. false = keine Vorschau
async function playFresh(id, play) {
  const t = await resolveSong(id);
  if (!t) return false;
  try { await play(t.url); }
  catch (e) {
    if (e.name !== 'NotSupportedError') throw e;
    MUSIC.drop(t.url);
    const n = await resolveSong(id);
    if (!n) return false;
    await play(n.url);
  }
  return true;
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
    try { await MUSIC.play(gt.url, fromStart); } catch (e) { if (!quiet) toast('Playback failed: ' + e.message, 'error'); }
    return;
  }
  let t = U.track[g.current];
  if (t === undefined || t === 'loading') {
    try { t = U.track[g.current] = await resolveSong(g.current); }
    catch (e) { toast('Music search failed: ' + e.message, 'error'); return; }
  }
  if (!t) { prepareTrack(g.current); return; }
  try {
    await MUSIC.play(t.url, fromStart);
  } catch (e) {
    // Browser blockiert automatisches Abspielen ohne Klick – dann einfach den Knopf drücken.
    // Tote Adresse (NotSupportedError): darum kümmert sich MUSIC.onDead
    if (!quiet && e.name !== 'NotSupportedError') toast('Playback failed: ' + e.message, 'error');
  }
}

const VOL_KEY = 'jg.volume';
let volume = (() => { const v = parseFloat(LS.get(VOL_KEY)); return isFinite(v) ? v : 0.8; })();
MUSIC.setVolume(volume);
SFX.onDuck((f, ms) => { MUSIC.duck(f, ms); LYR.duck(f, ms); });

// Zeichen als SVG statt Emojis: sehen auf jedem Gerät gleich aus und übernehmen die Textfarbe
const icon = (d, size = 18) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  settings: icon('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  sun: icon('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>'),
  moon: icon('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'),
  pencil: icon('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/>'),
  search: icon('<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4.5 4.5"/>', 20),
};
const SPEAKER = '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/>';
const volIcon = pct => icon(SPEAKER + (pct === 0 ? '<path d="m16 9.5 5 5M21 9.5l-5 5"/>' : pct < 50 ? '<path d="M15.5 9.5a3.6 3.6 0 0 1 0 5"/>' : '<path d="M15.5 9.5a3.6 3.6 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>'));

function volumeSlider(id = 'vol') {
  const pct = Math.round(volume * 100);
  return `<label class="vol" data-kind="song" title="Song volume">
    <button type="button" class="vol-icon" data-act="mute" aria-label="Mute song">${volIcon(pct)}</button>
    <input id="${id}" type="range" min="0" max="100" step="1" value="${pct}" data-bind="volume" style="--v:${pct}%" aria-label="Song volume">
    <span class="vol-num">${pct}</span>
  </label>`;
}

function setVolume(v, live) {
  volume = Math.max(0, Math.min(1, v));
  if (volume > 0) U.lastVolume = volume;
  MUSIC.setVolume(volume);
  LYR.setVolume(volume);
  LS.set(VOL_KEY, String(volume));
  if (live) {
    // ohne kompletten Neuaufbau, damit der Regler beim Ziehen nicht springt
    document.querySelectorAll('.vol[data-kind="song"]').forEach(el => {
      const pct = Math.round(volume * 100);
      const inp = el.querySelector('input'); if (inp && document.activeElement !== inp) inp.value = pct;
      if (inp) inp.style.setProperty('--v', pct + '%');
      el.querySelector('.vol-num').textContent = pct;
      el.querySelector('.vol-icon').innerHTML = volIcon(pct);
    });
  }
}

function stopMusic() {
  MUSIC.stop();
  LYR.stopClip();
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
      tt.title = U.playing ? 'Playing on loop' : 'Play';
      if (U.playing) tt.disabled = false;
      else if (!HIDDEN.includes(S.game.phase)) tt.disabled = true;
      const pb = $('#tt-pause');
      if (pb) pb.outerHTML = pauseBtn(U.playing || HIDDEN.includes(S.game.phase));
    } else render();
  }
  const bar = $('#play-bar'), tm = $('#play-time');
  if (bar) bar.style.width = Math.min(100, st.time / st.duration * 100) + '%';
  if (tm) tm.textContent = Math.floor(st.time) + ' / ' + Math.round(st.duration) + ' s';
});

// ---------- Aktionen ----------
const ACTIONS = {
  // Startbildschirm & Warteraum
  'go-local'() {
    if (LYR.isLyrics()) return;   // Lyrics gibt es nur online
    U.seatN = 0;
    S.game = null;
    S.settings.players = [{ name: PROFILE.name.trim() || 'Player 1', avatar: PROFILE.avatar }];
    fixTeams(S.settings);
    S.screen = 'room';
  },
  async 'go-online'() {
    const name = PROFILE.name.trim();
    if (!name) { askName('go-online'); return; }
    U.modal = null;
    if (await NET.hostElsewhere()) { toast('You already host a room in another tab. Close it first.', 'error'); return; }
    if (NET.role !== 'local') return;   // doppelt getippt
    S.game = null; S.screen = 'room'; S.kicked = []; S.keys = {};
    S.settings.players = [{ name, avatar: PROFILE.avatar, cid: NET.cid }];
    fixTeams(S.settings);
    U.lastSig = null; U.notice = null;
    NET.host(NET.newCode(), name, PROFILE.avatar);
    render();
  },
  'take-over'() { NET.takeOver(); },
  'join-room'() { joinRoom(U.netCode); },
  'join-link'() { joinRoom(U.joinCode); },
  'profile'() { U.modal = { kind: 'me' }; opened(); },
  'back-home'() {
    U.joinCode = null; U.modal = null;
    history.replaceState(null, '', location.pathname);
    if (NET.role === 'local') { S.game = null; S.screen = 'home'; }
  },
  'pick-avatar'(el) { U.picker = { for: el.dataset.for }; U.avQuery = ''; opened(); },
  'picker-close'() { U.picker = null; },
  'avatar-set'(el) {
    const id = cleanAvatar(el.dataset.id);
    if (U.picker && U.picker.for === 'me') { PROFILE.avatar = id; saveProfile(); syncMySeat(); }
    else if (U.draft) U.draft.avatar = id;
    U.picker = null;
  },
  'seat'(el) {
    const st = S.settings, raw = el.dataset.i;
    if (raw === 'new') {
      if (NET.role === 'guest' || st.players.length >= ROOM_SEATS || LYR.isLyrics()) return;
      U.draft = { name: '', avatar: null, team: st.teams ? smallestTeam(st) : null };
      U.modal = { kind: 'seat', i: 'new' }; opened();
      return;
    }
    const i = +raw, P = st.players[i];
    if (!P) return;
    if (NET.role === 'guest' && P.cid !== NET.cid) return;
    U.draft = { name: P.name || '', avatar: P.avatar || null, team: validTeam(st, P.team) ? P.team : null };
    U.modal = { kind: 'seat', i }; opened();
  },
  'draft-save'() {
    const st = S.settings, m = U.modal, d = U.draft;
    if (!m || !d) return;
    const name = d.name.trim().slice(0, 20);
    if (!name) { toast('Enter a name.', 'error'); return; }
    const avatar = cleanAvatar(d.avatar), team = st.teams && validTeam(st, d.team) ? d.team : undefined;
    if (m.i === 'new') {
      if (st.players.length < ROOM_SEATS) st.players.push({ name, avatar, team });
      fixTeams(st);
    } else {
      const P = st.players[m.i];
      if (!P) return;
      const mine = NET.role === 'local' ? m.i === 0 : P.cid === NET.cid;
      if (mine) { PROFILE.name = name; PROFILE.avatar = avatar; saveProfile(); }
      if (NET.role === 'guest') { NET.rename(name, avatar); NET.hello(team === undefined ? {} : { team }); }
      else { Object.assign(P, { name, avatar }); if (team !== undefined) P.team = team; }
    }
    U.modal = null; U.draft = null;
  },
  'draft-remove'() {
    const st = S.settings, m = U.modal;
    if (!m || m.i === 'new' || NET.role === 'guest') return;
    const P = st.players[m.i];
    if (P && P.cid !== NET.cid && !(NET.role === 'local' && m.i === 0)) {
      st.players.splice(m.i, 1);
      if (NET.role === 'host' && P.cid) S.kicked = [...(S.kicked || []), P.cid];   // bleibt für diesen Raum draußen (#39)
    }
    U.modal = null; U.draft = null;
  },
  // Aufgedeckte Karte groß zeigen und anspielen
  'song'(el) {
    const id = +el.dataset.id;
    if (!songOf(id)) return;
    const g = S.game;
    U.modal = { kind: 'song', id, hidden: !!g && S.screen === 'game' && HIDDEN.includes(g.phase), info: undefined };
    opened();
    loadSongInfo(U.modal);
    render();   // sofort zeigen, nicht erst wenn Apple geantwortet hat
    return peekSong(id);
  },
  'song-play'() { if (U.modal && U.modal.kind === 'song') return peekSong(U.modal.id); },
  'song-pause'() { MUSIC.peekStop(); },
  'modal-close'() { U.modal = null; U.draft = null; },
  'room-settings'() { if (NET.role !== 'guest') { U.modal = { kind: 'room' }; opened(); } },
  'set-teams'(el) {
    const st = S.settings, teams = el.dataset.v === '1';
    if (st.teams === teams) return;
    st.teams = teams;
    // früher war ein Platz ein Team – alte Standardnamen zurück auf „Player N“
    st.players.forEach((p, i) => { if (/^(Team|Spieler) \d+$/.test(p.name)) p.name = 'Player ' + (i + 1); });
    fixTeams(st);
  },
  'set-team-count'(el) { const st = S.settings; st.teamCount = teamCount({ teamCount: +el.dataset.v }); fixTeams(st); },
  'shuffle-teams'() { const st = S.settings; if (st.teams) { shuffleTeams(st); toast('Teams shuffled.'); } },
  'draft-team'(el) { if (U.draft) U.draft.team = +el.dataset.v; },
  'seat-team'(el) {   // Host verschiebt einen Gast in ein anderes Team
    const st = S.settings, m = U.modal, P = m && st.players[m.i];
    if (P && validTeam(st, +el.dataset.v)) P.team = +el.dataset.v;
  },
  'set-market'(el) {
    const st = S.settings, was = st.market;
    st.market = MARKETS[el.dataset.v] ? el.dataset.v : 'ALL';
    // Zwischen Charts, Playlist und Hiphop & RnB gewechselt: Jahre auf den Bereich der neuen Auswahl setzen
    if (deckFamily(was) !== deckFamily(st.market)) {
      const ys = SONGS.filter((s, i) => inDeck(st.market, s, i)).map(s => s[0]);
      if (ys.length) { st.from = Math.min(...ys); st.to = Math.max(...ys); }
    }
  },
  'set-diff'(el) { S.settings.difficulty = el.dataset.v === 'month' ? 'month' : 'year'; },
  'start'() { U.modal = null; startGame(); },
  'toggle-rules'() { U.modal = { kind: 'rules' }; opened(); },
  'suggest-song'() { suggestSong(); },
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
      if (!await playFresh(id, url => MUSIC.play(url, true))) { toast('Test song not found.', 'error'); return; }
      toast('Hear something? Then you\'re all set. (Stops in 5 seconds)');
      setTimeout(() => { if (!S.game || S.screen !== 'game') MUSIC.stop(); }, 5000);
    } catch (e) { toast('Test failed: ' + e.message, 'error'); }
  },

  // Startrunde
  'login-start'() { game('login-start', { t: U.guess.t, a: U.guess.a }); },
  'next-start'() { game('next-start'); },

  // Zug
  // Eigene Karte ohne Ziehen legen: antippen (oder Enter), dann eine Lücke antippen
  'card-pick'(el, kbd) {
    const g = S.game;
    if (!g || g.phase !== 'place' || !controls(g.turn)) return;
    U.picked = !U.picked;
    if (kbd && U.picked) U.focusNext = '.front button.tgap';
  },
  'slot'(el, kbd) {
    const g = S.game, i = +el.dataset.i;
    if (g.phase === 'place') { U.picked = false; if (kbd) U.focusNext = '#guess-t'; game('slot', { i }); return; }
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
      toast(`That gap already belongs to ${g.players[p].name} – take another one or pull back.`, 'error');
      return;
    }
    if (controls(p)) game('withdraw', { p });
  },
  'token-pass'(el) {
    const g = S.game, p = +el.dataset.p;
    if (g.phase !== 'tokens' || !controls(p)) return;
    if (U.pending === p) U.pending = null;
    game('pass', { p, on: el.dataset.on === '1' });
  },
  'next'() { game('next'); },
  'skip-turn'() { game('skip-turn'); },
  'remove-player'(el) {
    const g = S.game, i = +el.dataset.i, P = g && g.players[i];
    if (!P || !confirm(`Remove ${P.name} from the game? They lose their cards and cannot come back to this room.`)) return;
    // Während der Frage kann es weitergegangen sein: denselben Spieler suchen
    const k = S.game === g ? g.players.indexOf(P) : -1;
    if (k >= 0) game('remove', { i: k });
  },

  'quit'() {
    if (!confirm(NET.role === 'host' ? 'End the game for everyone?' : 'Really end the game?')) return;
    stopMusic(); S.game = null; S.screen = 'room';
  },
  'again'() { stopMusic(); startGame(); },
  'to-setup'() { stopMusic(); S.game = null; S.screen = 'room'; },

  // Online
  'leave-room'() {
    if (NET.role === 'host' && !confirm('Close the room for everyone?')) return;
    leaveRoom();
  },
  'copy-link'() {
    const link = NET.inviteLink();
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject())
      .then(() => toast('Invite link copied – send it around!'), () => toast(link));
  },
};

Object.assign(ACTIONS, LYR.actions);
const HOST_ONLY = new Set(['skip-turn', 'remove-player', 'ly-market', 'start', 'again', 'to-setup', 'quit', 'set-teams', 'set-team-count', 'shuffle-teams', 'seat-team', 'set-market', 'set-diff', 'room-settings', 'draft-remove']);

// Ohne Namen geht es nicht weiter: auf dem Startbildschirm das Profilfenster öffnen, sein Knopf macht dann mit `next` weiter
function askName(next) {
  if ($('#me-name')) toast('Enter your name first.', 'error');
  else { U.modal = { kind: 'me', next }; opened(); }
  setTimeout(() => $('#me-name') && $('#me-name').focus(), 0);
}

function joinRoom(raw) {
  const name = PROFILE.name.trim();
  const code = (raw || '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]+$/.test(code) || code.length !== NET.codeLen) { toast(`Room codes have ${NET.codeLen} characters.`, 'error'); return; }
  if (!name) { askName('join-room'); return; }
  U.modal = null;
  stopMusic();
  U.joinCode = null;
  history.replaceState(null, '', location.pathname);
  U.netReady = false; U.seenNotice = undefined; U.autoKey = null; U.noRoom = false;
  try { NET.join(code, name, PROFILE.avatar); } catch (e) { toast(e.message, 'error'); }
}

// Eigenes Profil geändert: im Warteraum gleich mitziehen
function syncMySeat() {
  if (S.screen !== 'room' || S.game) return;
  if (NET.role === 'guest') { NET.rename(PROFILE.name.trim() || NET.name, PROFILE.avatar); NET.hello(); return; }
  const me = NET.role === 'local' ? S.settings.players[0] : S.settings.players.find(p => p.cid === NET.cid);
  if (me) { if (PROFILE.name.trim()) me.name = PROFILE.name.trim(); me.avatar = PROFILE.avatar; }
}

function leaveRoom() {
  const wasGuest = NET.role === 'guest';
  NET.leave();
  stopMusic();
  if (wasGuest) S = loadLocal();
  S.game = null; S.screen = 'home';
  S.settings.players = [];
  U.modal = null; U.draft = null; U.seatN = 0;
  U.netReady = false; U.noRoom = false; U.hostAway = false;
  clearTimeout(U.noRoomT); clearTimeout(U.hostGoneT);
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
  if (act === 'remove') return isHost(from) ? removePlayer(d.i, from) : null;
  if (act === 'skip-turn') { if (isHost(from)) skipTurn(g); return null; }
  if (g.mode === 'lyrics') return LYR.run(act, d, from);
  const turnOk = controls(g.turn, from);
  switch (act) {
    case 'login-start': if (g.phase === 'start' && turnOk) loginStart(d); return null;
    case 'next-start': if (g.phase === 'start-result' && mayAdvance(nextUp(g), from)) nextAfterStart(); return null;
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
    case 'pass':
      if (g.phase === 'tokens' && Number.isInteger(d.p) && d.p !== g.turn && controls(d.p, from)) passToken(d.p, !!d.on);
      return null;
    case 'next':
      if (g.phase !== 'result' || !mayAdvance(nextUp(g), from)) return null;
      if (g.winner !== null && g.winner !== undefined) S.screen = 'over';
      else nextTurn();
      return null;
  }
  return null;
}

// „No token“: Wer passt, will diese Runde keinen Token legen (kann es sich aber noch anders überlegen).
// Haben alle entschieden, die einen Token legen könnten – Token gelegt oder gepasst –, wird sofort aufgedeckt (#7).
const passed = (g, p) => (g.passed || []).includes(p);
const mustDecide = g => g.players.map((_, i) => i).filter(i => i !== g.turn && (g.players[i].tokens > 0 || g.challenges.some(c => c.p === i)));
const decided = (g, p) => passed(g, p) || g.challenges.some(c => c.p === p);
const allDecided = g => mustDecide(g).every(i => decided(g, i));
function passToken(p, on) {
  const g = S.game;
  if (g.players[p].tokens < 1 || g.challenges.some(c => c.p === p)) return;
  g.passed = (g.passed || []).filter(x => x !== p);
  if (on) g.passed.push(p);
  if (allDecided(g)) reveal();
}

function placeToken(p, slot) {
  const g = S.game;
  if (Date.now() > g.timerEnd + 400) return 'Too late – time is up.';
  if (!Number.isInteger(slot) || slot < 0 || slot > g.players[g.turn].timeline.length) return null;
  if (g.challenges.some(c => c.p === p)) return null;
  if (slot === g.slot) return 'The card is already there.';
  const owner = g.challenges.find(c => c.slot === slot);
  if (owner) return `That gap already belongs to ${g.players[owner.p].name} – take another one or pull back.`;
  const P = g.players[p];
  if (P.tokens < 1) return null;
  P.tokens--;
  g.challenges.push({ p, slot });
  g.passed = (g.passed || []).filter(x => x !== p);
  if (allDecided(g)) reveal();
  return null;
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  if (NET.role === 'guest' && HOST_ONLY.has(el.dataset.act)) return;
  U.lastAct = focusSel(el);
  await fn(el, e.detail === 0);   // detail 0 = per Tastatur ausgelöst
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
    box.querySelector('.vol-icon').innerHTML = volIcon(pct);
  }
  else if (b === 'me-name') { PROFILE.name = el.value; saveProfile(); clearTimeout(U.nameT); U.nameT = setTimeout(() => { syncMySeat(); render(); }, 600); }
  else if (b === 'draft-name') { if (U.draft) U.draft.name = el.value; }
  else if (b === 'draft-members') { if (U.draft) U.draft.members = el.value; }
  else if (b === 'av-search') { U.avQuery = el.value; render(); }
  else if (b === 'songq') { U.songQ = el.value; render(); }
  else if (b === 'netcode') { U.netCode = el.value.toUpperCase(); }
  else if (b) LYR.input(b, el);
});
document.addEventListener('change', e => {
  const el = e.target, b = el.dataset.bind;
  if (b === 'target') S.settings.target = +el.value;
  else if (b === 'from') S.settings.from = Math.min(+el.value, S.settings.to);
  else if (b === 'to') S.settings.to = Math.max(+el.value, S.settings.from);
  else if (b === 'sfxvol') { if (el.dataset.k === 'login') SFX.login(); else SFX.tick(false); return; }
  else if (!LYR.change(b, el)) return;
  render();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Tab') { trapTab(e); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches) {
    if (e.target.matches('.tcard[data-act]')) { e.preventDefault(); e.target.click(); return; }
    if (e.target.matches('[data-drag="token"]')) {   // Maus und Finger laufen über pointerdown
      e.preventDefault();
      ACTIONS['token-select'](e.target);
      if (U.pending !== null) U.focusNext = '.front button.tgap[data-act="slot"]';
      render(); return;
    }
  }
  if (e.key === 'Escape' && !U.settingsOpen && !U.modal && !U.picker && (U.picked || U.pending !== null)) { U.picked = false; U.pending = null; render(); return; }
  if (e.key === 'Escape' && (U.settingsOpen || U.modal || U.picker)) {
    if (U.picker) U.picker = null; else if (U.modal) { U.modal = null; U.draft = null; } else U.settingsOpen = false;
    render(); return;
  }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.bind === 'draft-name') { ACTIONS['draft-save'](); render(); return; }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.bind === 'me-name' && U.joinCode) { joinRoom(U.joinCode); render(); return; }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.bind === 'me-name' && U.modal && U.modal.kind === 'me') { const go = ACTIONS[U.modal.next || 'modal-close']; go(); render(); return; }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.bind === 'netcode') { joinRoom(U.netCode); render(); return; }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.bind === 'ly-answer') {
    const btn = document.querySelector('[data-act="ly-submit"]');
    if (btn && !btn.disabled) btn.click();
    return;
  }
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
  armDrag(e);
});

// Erst ab ein paar px Bewegung wird gezogen. Ohne Bewegung ist es ein Antippen, das macht der Klick („card-pick“).
function armDrag(down) {
  const stop = () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', stop);
    document.removeEventListener('pointercancel', stop);
  };
  const move = e => {
    if (Math.hypot(ptX(e) - ptX(down), ptY(e) - ptY(down)) < 5) return;
    stop();
    const g = S.game, src = document.querySelector('.front [data-drag="card"]');   // neu suchen: dazwischen kann neu gezeichnet worden sein
    if (!src || !g || g.phase !== 'place' || !controls(g.turn)) return;
    startDrag(src, down);
    dragMove(e);
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', stop);
  document.addEventListener('pointercancel', stop);
}

function realCards(tl) { return [...tl.querySelectorAll(':scope > [data-idx]')]; }

// Lage ohne laufende Animationen (getBoundingClientRect würde Zwischenstände mitmessen)
function layoutCenterX(el, tl, tr) { return tr.left + el.offsetLeft + el.offsetWidth / 2; }

// Großzügiges Ablagefeld: der ganze vordere Bereich plus etwas darüber
function inZone(x, y) {
  const f = $('.front');
  if (!f) return false;
  const r = box(f);
  return y > r.top - 170 && y < r.bottom + 40 && x > r.left - 80 && x < r.right + 80;
}

function startDrag(src, e) {
  const tl = document.querySelector('.timeline[data-drop]');
  if (!tl) return;
  // Angetippte Karte wird doch gezogen: Lücken-Knöpfe wieder weg
  U.picked = false;
  tl.classList.remove('tok-open');
  tl.querySelectorAll('.tgap').forEach(el => el.remove());
  const r = box(src);
  const w = src.offsetWidth, h = src.offsetHeight;
  const home = { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - h / 2, width: w, height: h };
  const ghost = src.cloneNode(true);
  ghost.classList.remove('hand-card', 'settle', 'in-tl');
  ghost.classList.add('ghost-card');
  ['data-drag', 'data-act', 'role', 'tabindex'].forEach(a => ghost.removeAttribute(a));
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
    ph.removeAttribute('data-drag'); ph.removeAttribute('data-act');
    ph.innerHTML = '';
    idx = S.game.slot;
  } else {
    src.classList.add('drag-hidden');
    ph = document.createElement('div');
    ph.className = 'tcard placeholder';
  }
  U.drag = { ghost, ph, tl, fromTimeline, offX: ptX(e) - home.left, offY: ptY(e) - home.top, idx, inside: fromTimeline, lastX: ptX(e), tilt: 0, home };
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
  const tr = box(d.tl);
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
  const vx = ptX(e) - d.lastX;
  d.lastX = ptX(e);
  d.tilt = Math.max(-12, Math.min(12, d.tilt * 0.7 + vx * 0.8));
  d.ghost.style.left = (ptX(e) - d.offX) + 'px';
  d.ghost.style.top = (ptY(e) - d.offY) + 'px';
  d.ghost.style.setProperty('--tilt', d.tilt.toFixed(1) + 'deg');
  d.inside = inZone(ptX(e), ptY(e));
  // langer Zeitstrahl: am Rand mitscrollen
  const zone = d.tl.closest('.tl-wrap');
  if (zone && d.inside && zone.scrollWidth > zone.clientWidth) {
    const zr = box(zone);
    if (ptX(e) < zr.left + 50) zone.scrollLeft -= 14;
    else if (ptX(e) > zr.right - 50) zone.scrollLeft += 14;
  }
  let idx = d.inside ? dropIndex(ptX(e), d) : null;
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
  const target = box(d.ph);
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
  U.tdrag = { p, chip, x0: ptX(e), y0: ptY(e), moved: false, ghost: null, gap: null, home: null };
  document.addEventListener('pointermove', tokMove);
  document.addEventListener('pointerup', tokUp);
  document.addEventListener('pointercancel', tokCancel);
}

// Langer Zeitstrahl: Solange der Token am Rand gehalten wird, läuft der Zeitstrahl weiter (auch ohne Bewegung)
function tokScroll() {
  const d = U.tdrag, zone = $('.front .tl-wrap');
  if (!d || !d.moved || !zone || zone.scrollWidth <= zone.clientWidth) return;
  const zr = box(zone);
  if (d.x > zr.right + 6 || !inZone(d.x, d.y)) return;   // rechts daneben liegt die Token-Ablage
  const was = zone.scrollLeft;
  if (d.x < zr.left + 50) zone.scrollLeft -= 7;
  else if (d.x > zr.right - 50) zone.scrollLeft += 7;
  if (zone.scrollLeft !== was) tokAim();
}

function tokMove(e) {
  const d = U.tdrag;
  if (!d) return;
  d.x = ptX(e); d.y = ptY(e);
  if (!d.moved) {
    if (Math.hypot(ptX(e) - d.x0, ptY(e) - d.y0) < 5) return;
    d.moved = true;
    d.home = box(d.chip);
    const gh = document.createElement('span');
    gh.className = 'chip tok-ghost free';
    gh.textContent = d.chip.textContent;
    gh.style.background = getComputedStyle(d.chip).backgroundColor;
    document.body.appendChild(gh);
    d.ghost = gh;
    d.chip.style.visibility = 'hidden';
    document.body.classList.add('is-dragging');
    U.pending = null;
    // Es öffnet sich immer nur die Lücke unter dem Token (wie beim Kartenlegen). Alle auf einmal machten den
    // Zeitstrahl ab etwa 7 Karten so breit, dass er verrutschte und Lücken außer Reichweite lagen.
    const tl = $('.front .timeline');
    if (tl) tl.classList.remove('tok-open');
    d.scrollT = setInterval(tokScroll, 16);
    buzz(8);
  }
  d.ghost.style.left = (ptX(e) - 27) + 'px';
  d.ghost.style.top = (ptY(e) - 27) + 'px';
  tokAim();
}

// Welche freie Lücke liegt unter dem Token?
function tokAim() {
  const d = U.tdrag;
  let hot = null;
  const tl = $('.front .timeline');
  const tray = $('.tok-tray');
  const overTray = tray && (r => d.x >= r.left - 6 && d.x <= r.right + 6 && d.y >= r.top - 6 && d.y <= r.bottom + 6)(box(tray));
  if (tl && !overTray && inZone(d.x, d.y)) {
    // nächste freie Lücke nach Lage ohne Animationen – kein Flackern
    const tr = box(tl);
    let bd = Infinity;
    tl.querySelectorAll('.tgap[data-gap]:not(.has)').forEach(gp => {
      const dd = Math.abs(d.x - layoutCenterX(gp, tl, tr));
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
    const r = box(d.gap);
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
    clearInterval(d.scrollT);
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
  if (g.mode === 'lyrics') { out.game = LYR.publicGame(g); return out; }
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
  // Songdaten aller Karten, die Gäste sehen dürfen (siehe songOf). Die verdeckte Karte bleibt draußen.
  const ids = new Set();
  g.players.forEach(P => P.timeline.forEach(id => ids.add(id)));
  if (!hidden && g.current >= 0) ids.add(g.current);
  if (g.result) {
    if (g.result.cardId >= 0 && (!hidden || g.result.cardId !== g.current)) ids.add(g.result.cardId);
    (g.result.snap || []).forEach(id => ids.add(id));
  }
  out.game.songs = {};
  ids.forEach(id => { if (SONGS[id]) out.game.songs[id] = SONGS[id]; });
  return out;
}

function publishIfHost() {
  if (NET.role !== 'host' || NET.status !== 'online') return;
  const st = publicState();
  const kicked = S.kicked || [], away = awayCids();
  const sig = JSON.stringify([st.screen, st.settings, st.game && { ...st.game, timerLeft: 0 }, U.notice, kicked, away]);
  if (sig === U.lastSig) return;
  U.lastSig = sig;
  NET.publishState({ S: st, notice: U.notice, kicked, away });
}

function notify(cid, msg) { U.notice = { cid, msg, n: (U.notice ? U.notice.n : 0) + 1 }; }

NET.on('connected', () => {
  if (NET.role === 'host') {
    U.lastSig = null; U.seen = {}; U.hostSince = Date.now();
    clearTimeout(U.seenT); U.seenT = setTimeout(render, SEEN_MS + 100);   // wer sich bis dahin nicht gemeldet hat, ist offline
    render();
  }
  else if (NET.role === 'guest') {
    NET.hello();
    // Verbunden, aber kein Stand vom Host: Den Raum gibt es nicht (oder nicht mehr)
    clearTimeout(U.noRoomT);
    if (!U.netReady) U.noRoomT = setTimeout(() => { if (NET.role === 'guest' && !U.netReady) { U.noRoom = true; render(); } }, NO_ROOM_MS);
  }
});
NET.on('status', () => render());
NET.on('fail', msg => toast(msg, 'error'));

// Host weg oder wieder da (#39). Kurz warten: Lädt der Host nur neu, soll nichts aufblitzen.
NET.on('hostGone', () => {
  clearTimeout(U.hostGoneT);
  if (NET.hostGone) U.hostGoneT = setTimeout(() => { U.hostAway = NET.hostGone; render(); }, 4000);
  else { U.hostAway = false; render(); }
});

// Ein anderer Tab ist Host (#40): hier nichts mehr rechnen, speichern oder abspielen
NET.on('blocked', () => {
  stopMusic();
  S = freshState();
  U.modal = null; U.draft = null;
  render();
});
NET.on('ready', takeover => {
  if (!takeover) { if (S.game) resumeGame(); return; }
  S = loadLocal();
  if (NET.role === 'local') { S.game = null; S.screen = 'home'; }   // der andere Tab hat den Raum geschlossen
  U.lastSig = null; U.notice = null; U.autoKey = null; U.seatN = 0;
  resetTurnUi();
  render();
  resumeGame();
});

// Jede Geräte-id gehört dem Schlüssel, der sich zuerst mit ihr gemeldet hat (S.keys, wird gespeichert, aber nie verschickt)
NET.on('trust', (cid, key, isHello) => {
  if (typeof cid !== 'string' || !/^[a-z0-9]{12}$/.test(cid)) return false;
  const keys = S.keys = S.keys || {};
  if (!keys[cid] && isHello && Object.keys(keys).length < 200) keys[cid] = key;
  return keys[cid] === key;
});

NET.on('hello', raw => {
  const m = GUARD.guest(raw);
  if (NET.role !== 'host' || !m) return;
  if ((S.kicked || []).includes(m.cid)) return;
  (U.seen[m.cid] = U.seen[m.cid] || new Set()).add(m.sid);
  const name = m.name.trim().slice(0, 20) || 'Guest';
  const avatar = m.avatar;
  const list = S.settings.players;
  const known = list.find(p => p.cid === m.cid);
  if (known) {
    known.name = name; known.avatar = avatar;
    if (validTeam(S.settings, m.team)) known.team = m.team;
  } else if (S.screen === 'room') {
    if (list.length >= ROOM_SEATS) notify(m.cid, 'The room is full (max. 8).');
    else { list.push({ name, avatar, cid: m.cid }); fixTeams(S.settings); toast(`${name} joined!`); }
  }
  U.lastSig = null;
  render();
});

// Gast weg: Verbindung abgebrochen oder Raum verlassen (#36)
NET.on('bye', raw => {
  const m = GUARD.guest(raw);
  if (NET.role !== 'host' || !m) return;
  const open = U.seen[m.cid];
  if (!open || !open.delete(m.sid)) return;   // Abmeldung einer alten Verbindung
  if (m.left && !open.size && S.screen === 'room') S.settings.players = S.settings.players.filter(p => p.cid !== m.cid);   // Platz im Warteraum frei machen
  render();
});

NET.on('action', raw => {
  const m = GUARD.action(raw);
  if (NET.role !== 'host' || !m || (S.kicked || []).includes(m.cid)) return;
  const err = runGame(m.act, m.data, m.cid);
  if (err) notify(m.cid, err);
  render();
});

NET.on('state', raw => {
  const msg = GUARD.state(raw);
  if (NET.role !== 'guest' || !msg) return;
  if (msg.closed) { toast('The host closed the room.', 'error'); leaveRoom(); render(); return; }
  if (msg.kicked.includes(NET.cid)) { toast('The host removed you from this room.', 'error'); leaveRoom(); render(); return; }
  const prev = S.game && U.netReady ? S.game : null;
  const prevKey = prev ? phaseKey(prev) : '';
  const first = !U.netReady;
  S = msg.S;
  U.away = msg.away;
  U.netReady = true; U.noRoom = false;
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
  if (g && !g.mode && S.screen === 'game' && g.phase === 'draw' && NET.role !== 'guest' && Date.now() > g.drawEnd) { endDraw(); render(); return; }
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
let theme = LS.get(THEME_KEY) || 'dark';   // das Design ist dunkel gedacht, hell nur auf Wunsch
document.documentElement.dataset.theme = theme;
ACTIONS.theme = () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  LS.set(THEME_KEY, theme);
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
    try {
      const r = await resolveSong(id);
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
// Erstes sichtbares Zeichen: Ein Emoji besteht aus mehreren Code-Einheiten und darf nicht zerschnitten werden
const firstChar = (() => {
  const seg = window.Intl && Intl.Segmenter ? new Intl.Segmenter() : null;
  return w => (seg ? (seg.segment(w)[Symbol.iterator]().next().value || {}).segment : [...w][0]) || '';
})();
const initials = n => n.trim().split(/\s+/).slice(0, 2).map(firstChar).join('').toUpperCase();

function vinylSvg(size, spin) {
  return `<svg class="vinyl ${spin ? 'spin' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="48.5" fill="#0c0b0a" stroke="#dcb46a"/>
    <g fill="none" stroke="#2b2623" stroke-width="1.2"><circle cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="36"/><circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="24"/></g>
    <circle cx="50" cy="50" r="18" fill="#dcb46a"/>
    <path d="M32.6 54.5h34.8a18 18 0 0 1-1.5 4H34.1a18 18 0 0 1-1.5-4z" fill="#6b2320"/><path d="M34.8 60h30.4a18 18 0 0 1-2 2.6H36.8a18 18 0 0 1-2-2.6z" fill="#a8402a"/>
    <circle cx="50" cy="50" r="2.6" fill="#0c0b0a"/>
    <path d="M22 30A34 34 0 0 1 43 16.7" stroke="#f3ede1" stroke-opacity=".45" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// Logo: Schallplatte, durch die eine Linie läuft
// Logo „das b“: Der Streifen vom Startbildschirm legt sich um eine Platte. Gold = currentColor (hell/dunkel); dieselbe Form steckt im Favicon in index.html
const LOGO = `<svg class="logo" viewBox="7 1 56 63" fill="none" stroke-width="4.4" aria-hidden="true"><path stroke="currentColor" d="M9.5 1V36A25.5 25.5 0 1 0 35 10.5"/><path stroke="#cc7c40" d="M15.2 1V36A19.8 19.8 0 1 0 35 16.2"/><path stroke="#a8402a" d="M20.9 1V36A14.1 14.1 0 1 0 35 21.9"/><circle cx="35" cy="36" r="5.6" stroke="currentColor" stroke-width="6.2"/></svg>`;

// Rückseite – bei allen Karten gleich
const BACK_ART = `<svg class="back-art" viewBox="0 0 116 186" preserveAspectRatio="none" aria-hidden="true">
  <rect width="116" height="186" fill="#141110"/><rect x="6" y="6" width="104" height="174" fill="none" stroke="#dcb46a" stroke-width=".9"/>
  <g fill="none" stroke-width="2.6"><circle cx="58" cy="86" r="36" stroke="#dcb46a"/><circle cx="58" cy="86" r="31.5" stroke="#cc7c40"/><circle cx="58" cy="86" r="27" stroke="#a8402a"/><circle cx="58" cy="86" r="22.5" stroke="#7c2a25"/></g>
  <circle cx="58" cy="86" r="7" fill="#dcb46a"/><text x="58" y="161" text-anchor="middle" font-family="Bodoni Moda, Didot, serif" font-weight="600" font-size="15" fill="#e8c989">Beatline</text>
</svg>`;
function backCard(cls = '', attrs = '') {
  return `<div class="tcard back ${cls}" ${attrs}>${BACK_ART}</div>`;
}

// Vorderseite: Cover, Jahr, Titel, Interpret
function faceCard(id, cls = '', attrs = '', extra = '') {
  const c = card(id), u = coverOf(id);
  // Antippen zeigt die Karte groß. Im laufenden Lyrics-Spiel nicht: über dem YouTube-Player darf kein Fenster liegen.
  const open = S.screen === 'game' && S.game && S.game.mode === 'lyrics' ? '' : `data-act="song" data-id="${id}" role="button" tabindex="0"`;
  return `<div class="tcard face ${cls}" ${attrs} ${open}>
    <div class="cover">${u ? `<img src="${esc(u)}" alt="" draggable="false">` : vinylSvg(60)}</div>
    <span class="cy ${byMonth() ? 'mo' : ''}">${esc(dateLabel(id))}</span><span class="ct">${esc(c.t)}</span><span class="ca">${esc(c.a)}</span>${extra}
  </div>`;
}

const STATUS_TXT = { online: 'connected', connecting: 'connecting …', offline: 'no connection', off: 'disconnected' };
function roomChip() {
  if (NET.role === 'local' || NET.blocked) return '';
  return `<span class="room-chip ${NET.status}"><span class="net-dot"></span><span class="rc-x">Room</span>${esc(NET.room)}<span class="rc-x">${NET.role === 'host' ? '· Host' : ''}</span></span>`;
}

function sfxSlider(kind, label) {
  const pct = Math.round(SFX.level(kind) * 100);
  return `<div class="set-row"><span class="set-lbl">${label}</span>
    <label class="vol" data-kind="${kind}">
      <span class="vol-icon" aria-hidden="true">${volIcon(pct)}</span>
      <input id="sfxvol-${kind}" type="range" min="0" max="100" step="1" value="${pct}" data-bind="sfxvol" data-k="${kind}" style="--v:${pct}%" aria-label="${label} volume">
      <span class="vol-num">${pct}</span>
    </label>
    <button type="button" class="icon" data-act="sfx-test" data-k="${kind}" title="Play" aria-label="Play ${label} sound">▶</button></div>`;
}

function settingsPop() {
  if (!U.settingsOpen) return '';
  return `<div class="pop-back" data-act="settings"></div>
  <div class="settings-pop" role="dialog" aria-label="Settings">
    <div class="set-head"><h3>Settings</h3><button class="icon ghost" data-act="settings" aria-label="Close">✕</button></div>
    <div class="set-row"><span class="set-lbl">Song</span>${volumeSlider('vol-set')}<button type="button" class="icon" data-act="sound-test" title="Test sound" aria-label="Test sound">▶</button></div>
    ${sfxSlider('login', 'Log in')}
    ${sfxSlider('tick', 'Timer')}
  </div>`;
}

const onHome = () => NET.role === 'local' && !U.joinCode && S.screen === 'home';
function header() {
  let btn = '';
  if (NET.blocked) btn = '';
  else if (NET.role !== 'local' && S.screen !== 'game') btn = `<button class="ghost small" data-act="leave-room">Leave room</button>`;
  else if (S.screen === 'game') btn = `<button class="ghost small" data-act="${NET.role === 'guest' ? 'leave-room' : 'quit'}">${NET.role === 'guest' ? 'Leave room' : 'End game'}</button>`;
  else if (S.screen === 'room' || U.joinCode) btn = `<button class="ghost small" data-act="back-home">Back</button>`;
  const dark = theme === 'dark', home = onHome();
  const me = home ? `<button class="link top-rules" data-act="toggle-rules">How to play</button>
      <button class="me-chip" data-act="profile" title="Edit profile">${avatarHtml(PROFILE)}<span>${esc(PROFILE.name.trim() || 'Your name')}</span></button>` : '';
  return `<header class="top ${home ? 'top-home' : ''}">
    <div class="brand">${LOGO}<span class="brand-name">Beatline</span></div>
    <div class="top-right">${me}${roomChip()}${btn}<button class="icon ghost theme-btn ${U.settingsOpen ? 'on' : ''}" data-act="settings" title="Settings" aria-label="Settings">${ICONS.settings}</button><button class="icon ghost theme-btn" data-act="theme" title="${dark ? 'Light mode' : 'Dark mode'}" aria-label="${dark ? 'Light mode' : 'Dark mode'}">${dark ? ICONS.sun : ICONS.moon}</button></div>
    ${NET.role === 'guest' && U.netReady && U.hostAway ? '<p class="net-bar" role="status"><b>The host is offline.</b> The game goes on as soon as they are back.</p>' : ''}
  </header>${settingsPop()}`;
}

// ---------- Profil & Profilbilder ----------
// Bilder kommen aus avatars.js (window.AVATARS). Gespeichert wird nur die id.
const PROFILE_KEY = 'jg.profile';
let PROFILE = (() => {
  let p = null;
  try { p = JSON.parse(LS.get(PROFILE_KEY)); } catch { /* unlesbar: leeres Profil */ }
  return isObj(p) ? { ...p, name: String(p.name || '') } : { name: LS.get('jg.name') || '', avatar: null };
})();
function saveProfile() { LS.set(PROFILE_KEY, JSON.stringify(PROFILE)); }
const POOL = () => (Array.isArray(window.AVATARS) ? window.AVATARS : []);
const avatarSrc = id => { const a = id ? POOL().find(x => x.id === id) : null; return a ? a.src : null; };
const cleanAvatar = id => (typeof id === 'string' && avatarSrc(id) ? id : null);

// Token zeigt das Profilbild, sonst die Initialen
function chipFace(P) {
  if (P && P.crew) return esc(P.name.replace(/^Team /, '').slice(0, 1));
  const src = avatarSrc(P && P.avatar);
  return src ? `<img src="${esc(src)}" alt="" draggable="false">` : esc(initials(P.name));
}

// Team-Platz: Bilder aller Mitglieder nebeneinander
function faceHtml(P, cls = '') {
  if (!P || !P.crew) return avatarHtml(P, cls);
  return `<span class="crew ${cls}" style="--pc:${esc(P.color)}">${P.crew.slice(0, 4).map(c => avatarHtml({ ...c, color: P.color }, 'crew-av')).join('')}</span>`;
}

function avatarHtml(p, cls = '', color) {
  const src = avatarSrc(p && p.avatar);
  const c = color || (p && p.color) || 'var(--accent)';
  return `<span class="avatar ${src ? 'has-img' : ''} ${cls}" style="--pc:${esc(c)}">${src ? `<img src="${esc(src)}" alt="" draggable="false">` : esc(initials((p && p.name) || '?') || '?')}</span>`;
}

// Großes Profilbild + Name (Startbildschirm, Beitritts-Seite, Platz bearbeiten)
function profileFields(d, nameId, nameBind, pickFor, extra = '') {
  return `<button type="button" class="pc-avatar" data-act="pick-avatar" data-for="${pickFor}" title="Change picture" aria-label="Change profile picture">
      ${avatarHtml(d, 'xl')}<span class="pc-edit" aria-hidden="true">${ICONS.pencil}</span>
    </button>
    <label class="lbl pc-name">Name<input id="${nameId}" data-bind="${nameBind}" value="${esc(d.name || '')}" maxlength="20" placeholder="Your name" autocomplete="off" spellcheck="false"></label>
    ${extra}`;
}

// Fenster nur beim Öffnen einblenden, nicht bei jedem Neuzeichnen
const anim = () => (Date.now() - (U.openedAt || 0) < 250 ? 'anim' : '');
function opened() { U.openedAt = Date.now(); }

function avatarPicker() {
  if (!U.picker) return '';
  const cur = U.picker.for === 'me' ? PROFILE.avatar : U.draft && U.draft.avatar;
  const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = fold((U.avQuery || '').trim());
  const all = POOL();
  const list = q ? all.filter(a => fold(a.name + ' ' + (a.tags || '')).includes(q)) : all;
  const who = U.picker.for === 'me' ? PROFILE : (U.draft || {});
  return `<div class="modal-back lift ${anim()}" data-act="picker-close"></div>
  <div class="modal av-modal lift ${anim()}" role="dialog" aria-label="Profile picture">
    <div class="set-head"><h3>Profile picture</h3><button class="icon ghost" data-act="picker-close" aria-label="Close">✕</button></div>
    <input id="av-search" class="av-search" data-bind="av-search" value="${esc(U.avQuery || '')}" placeholder="Search …" autocomplete="off" spellcheck="false">
    <div class="av-grid">
      <button type="button" class="av-opt ${!cur ? 'sel' : ''}" data-act="avatar-set" data-id="">${avatarHtml({ name: who.name || '?', avatar: null }, 'opt')}<span>No picture</span></button>
      ${list.map(a => `<button type="button" class="av-opt ${cur === a.id ? 'sel' : ''}" data-act="avatar-set" data-id="${esc(a.id)}" title="${esc(a.name)}"><span class="avatar has-img opt"><img src="${esc(a.src)}" alt="" loading="lazy" draggable="false"></span><span>${esc(a.name)}</span></button>`).join('')}
    </div>
    ${!all.length ? '<p class="muted small">No pictures in the pool yet.</p>' : !list.length ? '<p class="muted small">Nothing found.</p>' : ''}
  </div>`;
}

// ---------- Startbildschirm ----------
function homeView() {
  const ly = LYR.isLyrics();
  const tabs = `<div class="game-tabs" role="tablist" aria-label="Game mode">
      <button role="tab" class="${ly ? '' : 'sel'}" data-act="set-mode" data-v="timeline" aria-selected="${!ly}">Timeline</button>
      <button role="tab" class="${ly ? 'sel' : ''}" data-act="set-mode" data-v="lyrics" aria-selected="${ly}">Lyrics<span class="new-tag">new</span></button>
    </div>`;
  const main = ly ? LYR.homeMain() : `<h1><span>Listen.</span> <span>Guess the year.</span> <span>Build your timeline.</span></h1>
      <p class="home-lead">A song plays. Drag the card to where it belongs on your timeline, then type title and artist. First to ${S.settings.target} cards wins.</p>`;
  return `<main class="home ${ly ? 'home-ly' : ''}">
      ${tabs}
      ${main}
      <div class="home-act">
        <button class="primary cta" data-act="go-online">Create room</button>
        <div class="join-row">
          <input id="net-code" class="code-in" data-bind="netcode" value="${esc(U.netCode)}" maxlength="${NET.codeLen}" placeholder="Room code" autocomplete="off" spellcheck="false" aria-label="Room code">
          <button data-act="join-room">Join</button>
        </div>
      </div>
      ${songCheck()}
      <button class="link home-rules" data-act="toggle-rules">How to play</button>
  </main>${homeStage()}`;
}

// Bühne des Startbildschirms: große Platte, um die der Streifen läuft. Reine Deko.
function homeStage() {
  const grad = (id, a, b) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1280" y2="0"><stop offset="0" stop-color="${a}"/><stop offset=".34" stop-color="${b}"/><stop offset=".68" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const line = (r, c, w) => `<path d="M-1400 ${450 + r}H915A${r} ${r} 0 0 0 ${915 + r} 450V-1400" fill="none" stroke="${c}" stroke-width="${w}"/>`;
  return `<div class="home-stage" aria-hidden="true"><div class="hs-in">
    <svg class="hs-lines" width="1280" height="860" viewBox="0 0 1280 860"><defs>${grad('hs1', '#5c1c1a', '#7c2a25')}${grad('hs2', '#94351f', '#b84b2c')}${grad('hs3', '#b8682f', '#dc9050')}${grad('hs4', '#b08340', '#f2d79c')}</defs>
      ${line(307, 'url(#hs1)', 34)}${line(336, 'url(#hs2)', 20)}${line(358, 'url(#hs3)', 20)}${line(380, 'url(#hs4)', 20)}${line(393.5, 'var(--stage-edge)', 3)}</svg>
    <div class="hs-disc"><div class="hs-label" style="${phaseDelay(9000)}"><svg viewBox="0 0 200 200" width="100%" height="100%">
      <defs><linearGradient id="hsl" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f3d99f"/><stop offset="1" stop-color="#b3813a"/></linearGradient></defs>
      <rect width="200" height="200" fill="url(#hsl)"/><circle cx="100" cy="100" r="93" fill="none" stroke="#5a3d14"/>
      <path d="M0 121H200V130H0Z" fill="#6b2320"/><path d="M0 132H200V138H0Z" fill="#a8402a"/><path d="M0 140H200V146H0Z" fill="#cc7c40"/>
      <text x="100" y="72" text-anchor="middle" font-family="Bodoni Moda, Didot, serif" font-weight="600" font-size="34" fill="#2a1b06">Beatline</text>
      <text x="100" y="170" text-anchor="middle" font-family="Figtree, sans-serif" font-weight="600" font-size="13" fill="#2a1b06">${MIN_YEAR} – ${MAX_YEAR}</text>
      <circle cx="100" cy="100" r="7" fill="#0b0a09"/></svg></div><i></i></div>
  </div></div>`;
}

// Fenster des Startbildschirms: eigenes Profil und Spielregeln
function homeModals() {
  const m = U.modal;
  if (!m || (m.kind !== 'me' && m.kind !== 'rules')) return '';
  const back = `<div class="modal-back ${anim()}" data-act="modal-close"></div>`;
  const close = '<button class="icon ghost" data-act="modal-close" aria-label="Close">✕</button>';
  if (m.kind === 'rules') return `${back}<div class="modal rules-modal ${anim()}" role="dialog" aria-label="How to play">
      <div class="set-head"><h3>How to play</h3>${close}</div>${LYR.isLyrics() ? LYR.rulesHtml() : rulesHtml()}</div>`;
  const label = { 'go-online': 'Create room', 'join-room': 'Join room' }[m.next] || 'Done';
  return `${back}<div class="modal pmodal ${anim()}" role="dialog" aria-label="Your profile">
      <div class="set-head"><h3>${m.next ? 'Who are you?' : 'Your profile'}</h3>${close}</div>
      ${profileFields(PROFILE, 'me-name', 'me-name', 'me')}
      <div class="modal-btns"><button class="primary" data-act="${m.next || 'modal-close'}">${label}</button></div></div>`;
}

// ---------- Song-Suche: „Is my song in Beatline?“ (Start und Warteraum) ----------
// Sucht in allen Decks. Gleicher Song in mehreren Decks (z. B. Charts und Adrian's playlist) = eine Zeile.
let SONG_INDEX = null;
// MATCH.norm lässt nur a–z und Ziffern übrig. Andere Schriften (arabisch, kyrillisch, japanisch …) behalten hier ihre Zeichen.
const songNorm = (s, brackets) => MATCH.norm(s, brackets)
  || (/[^\u0000-\u024f\u2000-\u206f]/.test(s) ? s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '') : '');
function songIndex() {
  if (SONG_INDEX) return SONG_INDEX;
  const byKey = new Map();
  SONGS.forEach((s, i) => {
    const t = songNorm(s[2]), a = songNorm(s[1]), key = songNorm(s[2], true) + '|' + a;
    let e = byKey.get(key);
    if (!e) { e = { title: s[2], artist: s[1], year: s[0], hay: t + '|' + a, t, a, decks: new Set() }; byKey.set(key, e); }
    Object.keys(MARKETS).forEach(m => { if (m !== 'MIX' && inDeck(m, s, i)) e.decks.add(m); });   // im Mix ist jeder Song
  });
  SONG_INDEX = [...byKey.values()];
  return SONG_INDEX;
}
const songWords = q => q.split(/\s+/).map(w => songNorm(w)).filter(Boolean);
// Jedes getippte Wort muss in Titel oder Interpret vorkommen. Genaue Treffer zuerst, dann Titel, die mit der Eingabe beginnen.
function findSongs(q) {
  const words = songWords(q);
  if (!words.length || words.join('').length < 2) return null;
  const joined = words.join('');
  return songIndex().filter(e => words.every(w => e.hay.includes(w)))
    .map(e => ({ e, r: e.t === joined || e.a === joined ? 0 : e.t.startsWith(joined) ? 1 : e.hay.includes(joined) ? 2 : 3 }))
    .sort((a, b) => a.r - b.r || a.e.year - b.e.year)
    .map(x => x.e);
}
const wishKey = q => songWords(q).join(' ');

function songCheck() {
  const q = U.songQ || '';
  const hits = findSongs(q);
  let out = '';
  if (hits && hits.length) {
    const rows = hits.slice(0, 5).map(e => `<li class="sc-hit">
        <span class="sc-song"><b>${esc(e.title)}</b><span>${esc(e.artist)} · ${e.year}</span></span>
        <span class="sc-decks">${Object.keys(MARKETS).filter(m => e.decks.has(m)).map(m => `<span class="tag">${esc(MARKETS[m])}</span>`).join('')}</span>
      </li>`).join('');
    const more = hits.length > 5 ? `<p class="muted small">+ ${hits.length - 5} more – type more to narrow it down.</p>` : '';
    out = `<ul class="sc-list">${rows}</ul>${more}${wishBox(q, 'Not the one you mean?')}`;
  } else if (hits) {
    out = `<p class="sc-none"><b>Not in Beatline yet.</b></p>${wishBox(q, '')}`;
  }
  return `<section class="song-check">
    <label class="song-field">${ICONS.search}<input id="song-q" class="song-q" type="search" data-bind="songq" value="${esc(q)}" maxlength="120" placeholder="Is my song in Beatline?" aria-label="Is my song in Beatline? Song title or artist" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
    ${out ? `<div class="sc-out">${out}</div>` : ''}
  </section>`;
}
function wishBox(q, lead) {
  if (U.songSent.has(wishKey(q))) return `<p class="sc-wish sent">✓ Thanks! Your wish is on our list.</p>`;
  return `<p class="sc-wish">${lead ? esc(lead) + ' ' : ''}<button class="small" data-act="suggest-song" ${U.songBusy ? 'disabled' : ''}>${U.songBusy ? 'Sending …' : `Suggest “${esc(q.trim())}”`}</button></p>`;
}
// Wunsch über den MQTT-Broker an uns Devs; eine GitHub Action schreibt ihn in SONGWUENSCHE.md
function suggestSong() {
  const q = (U.songQ || '').replace(/\s+/g, ' ').trim().slice(0, 120), key = wishKey(q);
  if (U.songBusy || key.length < 2 || U.songSent.has(key)) return;
  if (U.songSent.size >= 10) { toast('That is enough wishes for now – thanks!'); return; }
  U.songBusy = true;
  render();
  NET.wish(q)
    .then(() => { U.songSent.add(key); })
    .catch(e => toast(e.message, 'error'))
    .finally(() => { U.songBusy = false; render(); });
}

// Wer über einen Einladungslink kommt, sieht nur sein Profil und „Join room“
function joinView() {
  return `<main class="join-page">
    <section class="panel pcard">
      <span class="join-code-lbl">Room</span>
      <div class="join-code">${esc(U.joinCode)}</div>
      ${profileFields(PROFILE, 'me-name', 'me-name', 'me')}
      <button class="primary big" data-act="join-link">Join room</button>
    </section>
  </main>`;
}

// Dieser Browser ist in einem anderen Tab schon Host (#40)
function blockedView() {
  return `<main class="join-page"><section class="panel pcard">
    <h2>Game is open in another tab</h2>
    <p>Close the other tab to go on here, or switch right away.</p>
    <button class="primary big" data-act="take-over">Play here instead</button>
  </section></main>`;
}

const NO_ROOM_MS = 10_000;
function connectingView() {
  if (U.noRoom && NET.status === 'online') {
    return `<main class="join-page"><section class="panel pcard">
      <span class="join-code-lbl">Room</span>
      <div class="join-code">${esc(NET.room)}</div>
      <h2>Room not found</h2>
      <p class="muted">Check the code, or ask your host for a new invite link.</p>
      <button class="primary big" data-act="leave-room">Back</button>
    </section></main>`;
  }
  return `<main class="join-page"><section class="panel pcard">
    <span class="join-code-lbl">Room</span>
    <div class="join-code">${esc(NET.room)}</div>
    <p>${NET.status === 'offline' ? 'No connection – still trying …' : 'Connecting …'}</p>
    <p class="muted small">Taking long? Check the code and whether the host is still there.</p>
    <button class="ghost small" data-act="leave-room">Cancel</button>
  </section></main>`;
}

// ---------- Warteraum: Plätze rund um den ausgeschalteten Plattenspieler ----------
const ROOM_SEATS = 8;
function roomSeatPos(k) {
  const a = (90 + k * 360 / ROOM_SEATS) * Math.PI / 180;
  return `left:${(50 + 40 * Math.cos(a)).toFixed(2)}%;top:${(50 + 37 * Math.sin(a)).toFixed(2)}%`;
}

function idleTurntable() {
  return `<div class="turntable idle" aria-hidden="true">${deckHtml()}<span class="tt-led"></span></div>`;
}

// Plattenspieler in Klavierlack mit goldenem Teller. Alle Maße hängen an --u in style.css.
// cov: Cover, das nach dem Aufdecken als Plattenlabel aufliegt
const LABEL_ART = `<svg viewBox="0 0 70 70" width="100%" height="100%" aria-hidden="true"><circle cx="35" cy="35" r="32" fill="none" stroke="#5a3d14" stroke-width=".8"/><path d="M0 43H70V47H0Z" fill="#6b2320"/><path d="M0 48H70V51H0Z" fill="#a8402a"/><path d="M0 52H70V55H0Z" fill="#cc7c40"/><text x="35" y="25" text-anchor="middle" font-family="Bodoni Moda, Didot, serif" font-weight="700" font-size="13" fill="#2a1b06">Beatline</text></svg>`;
const ARM = `<svg class="arm" viewBox="0 0 70 180" fill="none" aria-hidden="true"><defs><linearGradient id="tube" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#9a7233"/><stop offset=".45" stop-color="#fbe6b8"/><stop offset="1" stop-color="#8d6b34"/></linearGradient></defs>
  <circle cx="46" cy="24" r="20" fill="#0b0a09" stroke="#8a6a38"/><circle cx="46" cy="24" r="14" fill="#2b2624" stroke="#dcb46a" stroke-width=".8"/>
  <g class="arm-move"><rect x="38" y="-9" width="16" height="19" rx="3" fill="url(#tube)"/><path d="M38 -3h16M38 1h16M38 5h16" stroke="#5a3d14"/><path d="M46 10V112Q46 128 38 140L31 152" stroke="#c99c50" stroke-width="4.5" stroke-linecap="round"/><path d="M45 12V112Q45 127 37 139" stroke="#fdeecb" stroke-width="1.2" stroke-linecap="round"/><g transform="rotate(30 27 160)"><rect x="20" y="147" width="14" height="27" rx="2.5" fill="#151210" stroke="#dcb46a" stroke-width="1.2"/><path d="M23 168h8" stroke="#dcb46a" stroke-width="1.6"/></g></g>
  <circle cx="46" cy="24" r="7" fill="#e8c988" stroke="#5a3d14"/></svg>`;
function deckHtml(cov = null, spin = '') {
  return `<span class="tt-pins"></span>
    <span class="platter"><span class="record"><span class="label" style="${spin}${cov ? `;background:url('${esc(cov)}') center/cover` : ''}">${cov ? '' : LABEL_ART}</span></span><span class="sheen"></span></span>${ARM}`;
}

const MARKETS = { ALL: 'Charts – 50 years', DE: 'German charts', US: 'US charts', ADRIAN: "Adrian's playlist", HIPHOP: 'Hiphop & RnB', WHITEGIRL: 'Whitegirl', RAP_DE: 'Deutschrap', MIX: 'All songs mixed' };
const MARKET_INFO = {
  ALL: 'The biggest chart hits from Germany and the USA, from 1976 until today.',
  DE: 'German-language hits since 1976 – from Schlager and Neue Deutsche Welle to Deutschpop and Deutschrap.',
  US: 'Hits from the US charts since 1976 – pop, rock, R&B and hip-hop.',
  ADRIAN: "Adrian's own Spotify playlist – mostly rap, from Playboi Carti and Ken Carson to Travis Scott.",
  HIPHOP: 'Hip-hop and R&B from 1979 until today – chart classics plus the biggest rap names from Adrian\'s playlists.',
  WHITEGIRL: 'Pop to scream along to – from ABBA and Britney to Taylor Swift, Olivia Rodrigo and Sabrina Carpenter.',
  RAP_DE: 'German rap from the early 90s until today – from Advanced Chemistry and Fettes Brot to Haftbefehl, Apache 207 and Ski Aggu.',
  MIX: 'Every song from every deck, shuffled together – no song twice.',
};
function settingsSummary(st) {
  if (LYR.isLyrics()) return LYR.summary();
  const m = MARKETS[st.market] || MARKETS.ALL;
  return `${st.target} cards to win · ${st.from}–${st.to} · ${m}${st.difficulty === 'month' ? ' · Month/Year' : ''}${st.teams ? ' · Teams' : ''}`;
}

function roomView() {
  const st = S.settings, guest = NET.role === 'guest', online = NET.role !== 'local';
  const ly = LYR.isLyrics();
  const canAdd = !guest && st.players.length < ROOM_SEATS && !ly;   // Lyrics: jeder spielt am eigenen Gerät
  const prevN = U.seatN || 0;
  U.seatN = st.players.length;
  let seats = '';
  // im Team-Modus sitzen die Mitglieder eines Teams nebeneinander
  const order = st.players.map((_, i) => i);
  if (st.teams) order.sort((a, b) => ((st.players[a].team ?? 9) - (st.players[b].team ?? 9)) || a - b);
  for (let k = 0; k < ROOM_SEATS; k++) {
    const idx = order[k], p = st.players[idx];
    if (p) {
      const team = st.teams && validTeam(st, p.team) ? TEAMS[p.team] : null;
      const color = team ? team.color : COLORS[idx % COLORS.length];
      const me = online && p.cid === NET.cid;
      const tag = isAway(p) ? 'offline' : me ? 'you' : online && idx === 0 ? 'host' : online && !p.cid ? 'here' : '';
      const editable = !guest || me;
      seats += `<button type="button" class="rseat taken ${me ? 'me' : ''} ${team ? 'teamed' : ''} ${idx >= prevN ? 'sit' : ''}" style="${roomSeatPos(k)};--pc:${color};--d:${(idx - prevN) * 70}ms" data-act="seat" data-i="${idx}" ${editable ? '' : 'tabindex="-1"'} title="${esc(p.name)}${team ? ' · Team ' + team.name : ''}">
        ${avatarHtml({ ...p, color }, 'seat-av')}
        <span class="rs-name">${esc(p.name || 'Player ' + (idx + 1))}</span>${team ? `<span class="rs-team">${team.name}${tag ? ' · ' + tag : ''}</span>` : tag ? `<span class="rs-tag">${tag}</span>` : ''}
      </button>`;
    } else {
      seats += canAdd
        ? `<button type="button" class="rseat open" style="${roomSeatPos(k)}" data-act="seat" data-i="new" title="Add a player" aria-label="Add a player"><span class="rs-plus">+</span><span class="rs-name">free</span></button>`
        : `<div class="rseat open dim" style="${roomSeatPos(k)}"><span class="rs-plus"></span></div>`;
    }
  }
  const codeBox = online
    ? `<div class="room-box"><span>Room code</span><b>${esc(NET.room)}</b><button class="ghost small" data-act="copy-link">Copy invite link</button></div>`
    : `<div class="room-box"><span>Mode</span><b>Local</b><em>one device</em></div>`;
  const actions = guest
    ? `<p class="room-wait">Waiting for the host to start the game …</p>`
    : `<div class="room-actions"><button class="ghost big" data-act="room-settings">Room settings</button><button class="primary big" data-act="start" ${st.players.length < 2 ? 'disabled' : ''}>Start game</button></div>`;
  return `<main class="room">
    <div class="room-top">
      ${codeBox}
      <div class="room-title"><h1>${ly ? 'Lyrics' : 'Timeline'}</h1><p>${online ? (guest ? 'Online room' : ly ? 'Share the code – everyone joins on their own device' : 'Online room · share the code') : 'Tap a free seat to add a player'}</p></div>
      <div class="room-box right"><span>Players</span><b>${st.players.length}/${ROOM_SEATS}</b><em>${ly ? LYR.settings().lives + ' lives' : st.teams ? teamCount(st) + ' teams' : 'Solo'}</em></div>
    </div>
    <section class="room-table">
      <div class="felt"></div>
      <div class="room-center">${ly ? LYR.idleTv() : idleTurntable()}</div>
      ${seats}
    </section>
    ${actions}
    <p class="muted small room-sum">${settingsSummary(st)}</p>
    ${ly && !guest && location.hostname === '127.0.0.1' ? '<p class="ly-host-hint">YouTube blocks music videos on 127.0.0.1 – open this page on localhost or the live site.</p>' : ''}
    <div class="room-songs">${songCheck()}</div>
  </main>`;
}

// ---------- Große Karte: aufgedeckten Song ansehen und anhören ----------
// Spielt nur auf diesem Gerät. Der Song der laufenden Runde pausiert so lange und läuft danach weiter.
async function peekSong(id) {
  const m = U.modal;
  try {
    const ok = await playFresh(id, url => {
      if (U.modal !== m) return;   // inzwischen wieder geschlossen
      const st = MUSIC.state();
      if (st.playing) U.peekHeld = st.src;
      return MUSIC.peekPlay(url);
    });
    if (!ok && U.modal === m) toast('No preview for this song.', 'error');
  } catch { /* Apple antwortet nicht oder der Browser blockt: dann den Play-Knopf im Fenster drücken */ }
}
MUSIC.onPeek(on => { if (U.peeking !== on) { U.peeking = on; softRender(); } });

async function loadSongInfo(m) {
  const appleId = songOf(m.id)[5];
  try { m.info = appleId ? await MUSIC.details(appleId) : null; } catch { m.info = null; }
  if (U.modal === m) render();
}

// Vor jedem Zeichnen: Fenster zu, sobald aufgedeckt wird; Fenster zu heißt auch Song aus und Rundensong weiter
function syncPeek() {
  const g = S.game, m = U.modal, inGame = g && S.screen === 'game';
  if (m && m.kind === 'song') {
    if (!(m.hidden && !(inGame && HIDDEN.includes(g.phase)))) return;
    U.modal = null;
  }
  if (U.peeking) MUSIC.peekStop();
  if (!U.peekHeld) return;
  const held = U.peekHeld;
  U.peekHeld = null;
  const t = inGame && g.mode !== 'lyrics' && HIDDEN.includes(g.phase) ? curTrack(g) : null;
  if (t && t.url === held) MUSIC.play(held, false).catch(() => {});
}

// Genaues Datum nur, wenn Apples Angabe zum Jahr und Monat im Spiel passt. Sonst wäre es oft das Datum einer
// Neuauflage, und der 1. Januar ist bei Apple meist nur ein Platzhalter.
function releaseLabel(id, info) {
  const y = year(id), mo = monthOf(id);
  const [ay, am, ad] = ((info && info.date) || '').split('-').map(Number);
  if (ay === y && (mo ? am === mo : true) && !(am === 1 && ad === 1)) return `${ad} ${MONTHS[am - 1]} ${y}`;
  return mo ? `${MONTHS[mo - 1]} ${y}` : String(y);
}

function songModal() {
  const m = U.modal;
  if (!m || m.kind !== 'song') return '';
  const c = card(m.id), u = coverOf(m.id), i = m.info;
  const len = i && i.ms ? `${Math.floor(i.ms / 60000)}:${String(Math.floor(i.ms / 1000) % 60).padStart(2, '0')}` : '';
  // Gastkünstler stehen bei Apple oft nur im Titel: „… (feat. X)“
  const ft = i && /[([](?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/i.exec(i.name);
  const row = (k, v) => (v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '');
  return `<div class="modal-back ${anim()}" data-act="modal-close"></div>
  <div class="modal smodal ${anim()}" role="dialog" aria-label="${esc(c.t)}">
    <button class="icon ghost sm-close" data-act="modal-close" aria-label="Close">✕</button>
    <div class="sm-cover">${u ? `<img src="${esc(u)}" alt="">` : vinylSvg(140)}</div>
    <div class="sm-txt">
      <span class="sm-year">${esc(c.y)}</span>
      <h3>${esc(c.t)}</h3>
      <p class="sm-artist">${esc(c.a)}</p>
      <dl>
        ${row('Released', m.info === undefined ? '…' : releaseLabel(m.id, i))}
        ${ft && !c.a.toLowerCase().includes(ft[1].toLowerCase()) ? row('Featuring', ft[1]) : ''}
        ${row('Album', i && i.album)}${row('Genre', i && i.genre)}${row('Length', len)}
      </dl>
      <button class="primary" data-act="${U.peeking ? 'song-pause' : 'song-play'}">${U.peeking ? '❚❚ Pause' : '▶ Play'}</button>
    </div>
  </div>`;
}

// ---------- Fenster: Platz bearbeiten, Raumeinstellungen ----------
function seatModal() {
  const m = U.modal, d = U.draft;
  if (!m || m.kind !== 'seat' || !d) return '';
  const st = S.settings, isNew = m.i === 'new';
  const P = isNew ? null : st.players[m.i];
  const guestSeat = P && NET.role === 'host' && P.cid && P.cid !== NET.cid;
  if (guestSeat) {
    return `<div class="modal-back ${anim()}" data-act="modal-close"></div>
    <div class="modal pmodal ${anim()}" role="dialog" aria-label="${esc(P.name)}">
      <div class="set-head"><h3>${esc(P.name)}</h3><button class="icon ghost" data-act="modal-close" aria-label="Close">✕</button></div>
      <div class="pm-center">${avatarHtml({ ...P, color: st.teams && validTeam(st, P.team) ? TEAMS[P.team].color : COLORS[m.i % COLORS.length] }, 'xl')}</div>
      ${st.teams ? teamPicker(st, P.team, 'seat-team') : ''}
      <div class="modal-btns"><button class="ghost" data-act="draft-remove">Remove from room</button><button class="primary" data-act="modal-close">Done</button></div>
    </div>`;
  }
  const mine = P && (NET.role === 'local' ? m.i === 0 : P.cid === NET.cid);
  const canRemove = !isNew && !mine && NET.role !== 'guest' && (NET.role === 'host' ? true : st.players.length > 1);
  const members = st.teams ? teamPicker(st, d.team, 'draft-team') : '';
  const dColor = st.teams && validTeam(st, d.team) ? TEAMS[d.team].color : COLORS[(isNew ? st.players.length : m.i) % COLORS.length];
  return `<div class="modal-back ${anim()}" data-act="modal-close"></div>
  <div class="modal pmodal ${anim()}" role="dialog" aria-label="${isNew ? 'New player' : 'Edit player'}">
    <div class="set-head"><h3>${isNew ? 'New player' : mine ? 'Your profile' : 'Edit player'}</h3><button class="icon ghost" data-act="modal-close" aria-label="Close">✕</button></div>
    ${profileFields({ ...d, color: dColor }, 'draft-name', 'draft-name', 'draft', members)}
    <div class="modal-btns">${canRemove ? '<button class="ghost" data-act="draft-remove">Remove</button>' : ''}<button class="primary" data-act="draft-save">${isNew ? 'Take a seat' : 'Save'}</button></div>
  </div>`;
}

function teamPicker(st, cur, act) {
  return `<label class="lbl">Team</label>
    <div class="seg team-seg">${TEAMS.slice(0, teamCount(st)).map((t, i) => `<button class="${cur === i ? 'sel' : ''}" data-act="${act}" data-v="${i}" style="--tc:${t.color}">${t.name}</button>`).join('')}</div>`;
}

function roomSettingsModal() {
  if (!U.modal || U.modal.kind !== 'room') return '';
  if (LYR.isLyrics()) return LYR.settingsModal();
  const st = S.settings;
  const years = [];
  for (let y = MIN_YEAR; y <= MAX_YEAR; y++) years.push(y);
  const yearOpts = sel => years.map(y => `<option value="${y}" ${y === sel ? 'selected' : ''}>${y}</option>`).join('');
  return `<div class="modal-back ${anim()}" data-act="modal-close"></div>
  <div class="modal rmodal ${anim()}" role="dialog" aria-label="Room settings">
    <div class="set-head"><h3>Room settings</h3><button class="icon ghost" data-act="modal-close" aria-label="Close">✕</button></div>
    <label class="lbl">Mode</label>
    <div class="seg">
      <button class="${!st.teams ? 'sel' : ''}" data-act="set-teams" data-v="0">Solo</button>
      <button class="${st.teams ? 'sel' : ''}" data-act="set-teams" data-v="1">Teams</button>
    </div>
    ${st.teams ? `<label class="lbl">Number of teams</label>
    <div class="team-row">
      <div class="seg">${[2, 3, 4].map(n => `<button class="${teamCount(st) === n ? 'sel' : ''}" data-act="set-team-count" data-v="${n}">${n}</button>`).join('')}</div>
      <button class="ghost" data-act="shuffle-teams">Shuffle teams</button>
    </div>
    <p class="deck-info">Each team shares one timeline and its tokens. Everyone picks a team by tapping their own seat.</p>` : ''}
    <label class="lbl">Difficulty</label>
    <div class="seg">
      <button class="${st.difficulty !== 'month' ? 'sel' : ''}" data-act="set-diff" data-v="year">Year</button>
      <button class="${st.difficulty === 'month' ? 'sel' : ''}" data-act="set-diff" data-v="month">Month/Year</button>
    </div>
    <label class="lbl">Deck</label>
    <div class="seg">
      <button class="${st.market === 'ALL' ? 'sel' : ''}" data-act="set-market" data-v="ALL">${MARKETS.ALL}</button>
      <button class="${st.market === 'DE' ? 'sel' : ''}" data-act="set-market" data-v="DE">${MARKETS.DE}</button>
      <button class="${st.market === 'US' ? 'sel' : ''}" data-act="set-market" data-v="US">${MARKETS.US}</button>
    </div>
    ${SONGS.some(s => s[3] === 'A') ? `<div class="seg seg-more">
      <button class="${st.market === 'ADRIAN' ? 'sel' : ''}" data-act="set-market" data-v="ADRIAN">${MARKETS.ADRIAN}</button>
      ${HIPHOP.size ? `<button class="${st.market === 'HIPHOP' ? 'sel' : ''}" data-act="set-market" data-v="HIPHOP">${MARKETS.HIPHOP}</button>` : ''}
      ${WHITEGIRL.size ? `<button class="${st.market === 'WHITEGIRL' ? 'sel' : ''}" data-act="set-market" data-v="WHITEGIRL">${MARKETS.WHITEGIRL}</button>` : ''}
    </div>` : ''}
    <div class="seg seg-more">
      <button class="${st.market === 'RAP_DE' ? 'sel' : ''}" data-act="set-market" data-v="RAP_DE">${MARKETS.RAP_DE}</button>
      <button class="${st.market === 'MIX' ? 'sel' : ''}" data-act="set-market" data-v="MIX">${MARKETS.MIX}</button>
    </div>
    <div class="opts">
      <label class="lbl">Cards to win
        <select data-bind="target">${[5, 6, 7, 8, 9, 10, 12, 15].map(n => `<option ${n === st.target ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </label>
      <label class="lbl">From <select data-bind="from">${yearOpts(st.from)}</select></label>
      <label class="lbl">To <select data-bind="to">${yearOpts(st.to)}</select></label>
    </div>
    <p class="deck-info">${esc(MARKET_INFO[st.market] || MARKET_INFO.ALL)} <b>${poolFor(st).length} songs</b> in this deck with these settings.</p>
    <div class="modal-btns"><button class="primary" data-act="modal-close">Done</button></div>
  </div>`;
}

function rulesHtml() {
  return `<div class="rules-body">
    <p><b>Goal:</b> Be the first to get the set number of cards (default 10) into your timeline – your start card counts. You don't need the exact year, only whether a song is older or newer than the others.</p>
    <p><b>Final round:</b> Once someone has enough cards, the round is played to the end so everyone gets the same number of turns. Then the most cards win. Tied at the top? Another full round, until one player is ahead.</p>
    <p><b>Start:</b> The order is drawn at random, then it goes clockwise. Everyone starts with 1 token and a face-down start card. Each start card is played in turn – type title and artist correctly for +1 token. Then it's revealed and starts your timeline.</p>
    <p><b>Your turn:</b> Listen, drag the card into your timeline (or tap it, then tap a gap), type title and artist and log everything in. Title and artist right (with several artists one is enough) = +1 token – whether the position is right or not. Only the player whose turn it is can earn tokens this way.</p>
    <p><b>Placing tokens:</b> After you log in, the others have ${TIMER_MS / 1000} seconds to drop a token into your timeline – where they think the song really belongs. First come, first served on each gap; the others take another gap or pull their token back. Don't want to place one? Tap <b>No token</b> – once everyone with a token has done that, the card is revealed right away.</p>
    <p><b>Reveal:</b> If you're right, you keep the card. If you're wrong and a token is right, its owner gets the card. Otherwise it's discarded. Placed tokens are always gone afterwards – right or wrong. Tokens can only be used for this.</p>
    <p><b>Same year</b> as a card in the timeline? Then it may go right before or after it.</p>
    <p><b>Month/Year</b> (room settings): cards show month and year, and the order has to be right down to the month. Only the same month and year may go either side. Great for rounds within one decade.</p>
    <p><b>Teams:</b> Up to 4 teams (red, blue, purple, green). Everyone sits at the table with their own picture and picks a team by tapping their seat. In the game each team plays like one player – shared timeline, shared tokens – and every member can play on their own device.</p>
  </div>`;
}

function trackStatus(g) {
  if (g.phase === 'draw') return `<span class="tstat">who starts?</span>`;
  if (!HIDDEN.includes(g.phase)) return `<span class="tstat">revealed</span>`;
  const t = curTrack(g);
  if (t === 'loading' || t === undefined) return `<span class="tstat">finding song …</span>`;
  if (t === null) return `<span class="tstat off">not found</span>`;
  return `<span class="tstat ok">ready</span>`;
}

function guessInputs(btnAct, btnLabel, disabled) {
  return `<div class="guess">
    <label><span>Title</span><input id="guess-t" data-bind="guess-t" value="${esc(U.guess.t)}" placeholder="Title" autocomplete="off" spellcheck="false"></label>
    <label><span>Artist</span><input id="guess-a" data-bind="guess-a" value="${esc(U.guess.a)}" placeholder="Artist" autocomplete="off" spellcheck="false"></label>
    <button class="primary login" data-act="${btnAct}" ${disabled ? 'disabled' : ''}>${btnLabel}</button>
  </div>`;
}

function guessReview(g) {
  const c = card(g.result.cardId);
  const mark = ok => `<span class="mark ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</span>`;
  const shown = v => v ? `“${esc(v)}”` : '<i>empty</i>';
  return `<div class="review">
    <div>${mark(g.check.title)} Title: ${shown(g.guess.t)} ${g.check.title ? '' : `<span class="muted">→ ${esc(c.t)}</span>`}</div>
    <div>${mark(g.check.artist)} Artist: ${shown(g.guess.a)} ${g.check.artist ? '' : `<span class="muted">→ ${esc(c.a)}</span>`}</div>
  </div>`;
}

// --- Plätze rund um den Tisch: wer dran ist, sitzt unten vorne ---
// Waagerecht in % der Tischbreite, senkrecht mit festem Abstand zur Mitte.
// Plätze oben hängen nach oben weg, Plätze unten nach unten – so ragt keiner in den Plattenspieler.
const SEAT_DY = 150;
function seatPos(k, n, dy = SEAT_DY) {
  return seatAt(90 + k * 360 / n, dy);
}
function seatAt(deg, dy = SEAT_DY) {
  const a = deg * Math.PI / 180;
  // schräg oben/unten sitzende Plätze ganz nach außen schieben, damit sie nicht an den Kartenstapel stoßen
  const s = Math.max(-1, Math.min(1, Math.sin(a) * 1.5));
  return {
    x: 50 + 41 * Math.cos(a), s,
    left: (50 + 41 * Math.cos(a)).toFixed(2) + '%',
    top: `calc(50% + ${(s * dy).toFixed(1)}px)`,
    translate: `-50% ${(-50 + 50 * s).toFixed(1)}%`,
  };
}

function seatHtml(g, i, k) {
  const P = g.players[i], active = i === g.turn && g.phase !== 'draw', pos = seatPos(k, g.players.length);
  const placed = g.phase === 'tokens' && g.challenges.some(c => c.p === i);
  const ini = esc(initials(P.name));
  // Token nur noch als kurze Angabe – gezogen wird aus der großen Ablage am Zeitstrahl
  const tok = placed ? 'token down' : `<span class="mini-chip"></span>${P.tokens}`;
  const fan = active ? '' : `<div class="fan">${P.timeline.slice(-12).map(id => {
    const u = coverOf(id);
    return `<span class="mc" ${u ? `style="background-image:url('${esc(u)}')"` : ''}><span>${esc(dateLabel(id))}</span></span>`;
  }).join('')}</div>`;
  const you = NET.role !== 'local' && controls(i) ? '<span class="you">you</span>' : '';
  return `<div class="seat ${active ? 'active' : ''} ${seatSpot(g, i)} ${isAway(P) ? 'is-away' : ''}" data-seat="${i}" style="left:${pos.left};top:${pos.top};translate:${pos.translate};--k:${k};--pc:${esc(P.color)}" ${P.members ? `title="${esc(P.members)}"` : ''}>
    <div class="plate">${faceHtml(P, active ? 'pulse' : '')}<div class="pl-txt"><div class="pl-name">${esc(P.name)}${you}${awayTag(P)}</div><div class="pl-meta">${P.timeline.length}/${g.target} cards · <span class="pl-tok" title="Tokens">${tok}</span></div></div>${removeBtn(P, i)}</div>
    ${fan}
  </div>`;
}

// Pause/Weiter – nur auf diesem Gerät, bei den Mitspielern läuft der Song weiter
function pauseBtn(enabled) {
  const on = U.playing, label = on ? 'Pause (only on this device)' : 'Play';
  return `<button id="tt-pause" class="icon" data-act="${on ? 'pause' : 'play'}" ${enabled ? '' : 'disabled'} title="${label}" aria-label="${label}">${on ? '❚❚' : '▶'}</button>`;
}

function turntable(g) {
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
    <button class="turntable ${on ? 'on' : ''}" ${on ? '' : 'data-act="play"'} ${ready || on ? '' : 'disabled'} title="${on ? 'Playing on loop' : 'Play'}" aria-label="${on ? 'Song is playing' : 'Play song'}">
      ${deckHtml(cov, phaseDelay(1800))}
      <span class="tt-led"></span><span class="tt-btn" aria-hidden="true"></span>
    </button>
    <div class="tt-ctrl">
      <button class="icon" data-act="replay" ${ready ? '' : 'disabled'} title="From the start" aria-label="Play from the start">↺</button>
      ${pauseBtn(ready || on)}
      <div class="play-track"><div id="play-bar" style="width:${pct}%"></div></div>
      <span id="play-time" class="tt-time">${mine ? Math.floor(st.time) + ' / ' + Math.round(st.duration || 30) + ' s' : '0 / 30 s'}</span>
    </div>
    <div class="tt-sub">${trackStatus(g)}</div>
  </div>`;
}

function centerHtml(g) {
  const start = g.phase === 'start' || g.phase === 'start-result';
  const left = Math.max(0, g.timerEnd - Date.now());
  const side = g.phase === 'tokens'
    ? `<div class="timer-ring ${left < 2500 ? 'hurry' : ''}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="tr-bg" cx="22" cy="22" r="19"/><circle id="timer-arc" class="tr-fg" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="100" style="stroke-dashoffset:${(100 - left / TIMER_MS * 100).toFixed(1)}"/></svg><span id="timer-num">${Math.ceil(left / 1000)}</span></div><div class="side-lbl">Place tokens!</div>`
    : `<div class="round-box"><span>${start ? 'Start' : 'Round'}<b>${start ? `${g.startDone + 1}/${g.players.length}` : g.round}</b></span></div>`;
  return `<div class="center">
    <div class="pile"><div class="pile-stack">${backCard()}${backCard()}${backCard()}</div><div class="pile-n">${deckCount(g)} in the deck</div></div>
    ${turntable(g)}
    <div class="side">${side}</div>
  </div>`;
}

function tableHtml(g) {
  const n = g.players.length;
  return `<section class="table">
    <div class="felt"></div>
    <div class="seats">${g.players.map((P, i) => seatHtml(g, i, seatK(g, i))).join('')}</div>
    ${centerHtml(g)}
  </section>`;
}

// Aufdecken: einmal pro Ergebnis animieren (nicht nach dem Neuladen der Seite)
const revealKey = g => `${g.round}|${g.phase}|${g.result.cardId}`;   // ohne Platznummern: Entfernen spielt nichts neu ab
function revealState(g) {
  const rk = revealKey(g);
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
        html += `<div class="tgap has ${rv.wait ? '' : win ? 'win' : 'lose'}" style="--pc:${esc(C.color)}" title="${esc(C.name)}"><span class="chip">${chipFace(C)}</span>${win && !rv.wait ? '<span class="mark-s">✓</span>' : ''}</div>`;
      } else if (!r.activeOk && r.thief === null && i === r.correctSlot && rv.done) {
        html += `<div class="tgap hint" title="This would have been right">here</div>`;
      }
      if (i < r.snap.length) html += `<div class="slot">${faceCard(r.snap[i])}</div>`;
    }
    return `<div class="timeline">${html}</div>`;
  }

  const tl = P.timeline;
  const place = phase === 'place';
  const mine = controls(g.turn);
  const tokOpen = phase === 'tokens' && U.pending !== null;
  const picking = place && mine && U.picked;
  const gapName = i => (i === 0 ? `before ${dateLabel(tl[0])}` : i === tl.length ? `after ${dateLabel(tl[i - 1])}` : `between ${dateLabel(tl[i - 1])} and ${dateLabel(tl[i])}`);
  let html = '';
  for (let i = 0; i <= tl.length; i++) {
    if (g.slot === i) {
      html += place && mine
        ? backCard(`in-tl draggable ${picking ? 'picked' : ''} ${U.settle ? 'settle' : ''}`, `data-drag="card" data-act="card-pick" role="button" tabindex="0" aria-pressed="${picking}" title="Drag to move, or tap and pick a gap" aria-label="Your face-down card, placed ${gapName(i)}. Move it"`)
        : backCard(place ? `in-tl ${U.settle ? 'settle' : ''}` : 'locked');
    } else if (picking) {
      html += `<button class="tgap" data-act="slot" data-i="${i}" aria-label="Place card ${gapName(i)}"><span class="drop"></span></button>`;
    } else if (phase === 'tokens') {
      const ch = g.challenges.find(c => c.slot === i);
      if (ch) {
        const C = g.players[ch.p], ini = chipFace(C);
        html += controls(ch.p)
          ? `<button class="tgap has" data-gap="${i}" data-act="token-withdraw" data-p="${ch.p}" style="--pc:${esc(C.color)}" title="${esc(C.name)}: pull token back"><span class="chip">${ini}</span></button>`
          : `<div class="tgap has" data-gap="${i}" style="--pc:${esc(C.color)}" title="${esc(C.name)}"><span class="chip">${ini}</span></div>`;
      } else {
        html += tokOpen
          ? `<button class="tgap" data-gap="${i}" data-act="slot" data-i="${i}" aria-label="Place token ${gapName(i)}"><span class="drop"></span></button>`
          : `<div class="tgap" data-gap="${i}"><span class="drop"></span></div>`;
      }
    }
    if (i < tl.length) html += `<div class="slot" data-idx="${i}">${faceCard(tl[i])}</div>`;
  }
  return `<div class="timeline ${tokOpen || picking ? 'tok-open' : ''}" ${place && mine ? 'data-drop' : ''}>${html}</div>`;
}

function frontControls(g) {
  const A = g.players[g.turn], mine = controls(g.turn);
  const secs = TIMER_MS / 1000;
  switch (g.phase) {
    case 'draw':
      return `<div class="foot-main"><p><b>Who starts?</b> Drawing a player …</p></div>`;
    case 'start':
      return mine
        ? `<div class="foot-main"><p><b>Your start card.</b> Title + artist right = +1 token.</p>${guessInputs('login-start', 'Log in &amp; reveal', false)}</div>`
        : isAway(A) ? `<div class="foot-main">${awayNote(A)}</div>`
        : `<div class="foot-main"><p><b>${esc(A.name)}</b> is guessing their start card …</p></div>`;
    case 'place': {
      if (!mine && isAway(A)) return `<div class="foot-main">${awayNote(A)}</div>`;
      if (!mine) return `<div class="foot-main"><p><b>${esc(A.name)}</b> is placing the card – get your token ready (${secs} s).</p></div>`;
      return `<div class="foot-main"><p>${U.picked
        ? '<b>Now tap the gap</b> where the card belongs.'
        : g.slot === null
        ? '<b>Drag the card into your timeline</b> – or tap it, then tap a gap.'
        : '<b>Good spot?</b> You can still move it.'}</p>
        ${guessInputs('login', 'Log in', g.slot === null)}</div>`;
    }
    case 'tokens': {
      const others = g.players.map((P, i) => i).filter(i => i !== g.turn);
      const free = others.filter(i => controls(i) && g.players[i].tokens > 0 && !g.challenges.some(c => c.p === i));
      const canAny = free.some(i => !passed(g, i));
      const lying = others.some(i => controls(i) && g.challenges.some(c => c.p === i));
      let txt;
      if (U.pending !== null) txt = `<p class="hint">${esc(g.players[U.pending].name)}: tap a free gap.</p>`;
      else if (canAny) txt = `<p><b>Place a token!</b> Is ${esc(A.name)} wrong? Drag your token into the right gap.</p>`;
      else if (lying) txt = `<p><b>Your token is down.</b> Tap it to pull it back.</p>`;
      else if (free.length) txt = `<p><b>No token this time.</b> Changed your mind? You can still place one.</p>`;
      else txt = `<p>${mine ? '<b>Logged in!</b> ' : ''}Waiting for tokens …</p>`;
      const need = mustDecide(g);
      const btns = free.map(i => {
        const on = passed(g, i), who = free.length > 1 ? esc(g.players[i].name) + ': ' : '';
        return `<button class="ghost ${on ? 'pass-on' : ''}" data-act="token-pass" data-p="${i}" data-on="${on ? 0 : 1}" aria-pressed="${on}">${who}${on ? '✓ No token' : 'No token'}</button>`;
      }).join('');
      return `<div class="foot-main">${txt}</div><div class="pass-box">${btns}<span class="muted small">${need.filter(i => decided(g, i)).length}/${need.length} decided</span></div>`;
    }
    case 'start-result':
    case 'result': {
      const rv = revealState(g), r = g.result;
      const btn = !mayAdvance(nextUp(g)) ? waitNext(g.players[nextUp(g)].name)
        : g.phase === 'start-result'
        ? `<button class="primary" data-act="next-start">${g.startDone + 1 < g.players.length ? 'Next start card' : 'Let\'s go'}</button>`
        : `<button class="primary" data-act="next">${g.winner !== null && g.winner !== undefined ? 'See the winner' : 'Next'}</button>`;
      return `<div class="result-info res-row ${rv.wait ? 'wait' : ''}" style="flex:1"><div>${guessReview(g)}<div class="res-lines">${r.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div></div>${btn}</div>`;
    }
  }
  return '';
}

// Links neben dem Zeitstrahl liegt die verdeckte Karte. Der Platz bleibt den ganzen Zug über frei,
// damit der Zeitstrahl beim Ablegen und Aufdecken nicht verrutscht.
function handHtml(g) {
  if (!['place', 'tokens', 'result'].includes(g.phase)) return '';
  const inHand = g.phase === 'place' && g.slot === null;
  const mine = controls(g.turn);
  const c = !inHand ? '' : mine
    ? backCard(`hand-card draggable ${U.picked ? 'picked' : ''}`, `data-drag="card" data-act="card-pick" role="button" tabindex="0" aria-pressed="${U.picked}" title="Drag me into your timeline, or tap me and pick a gap" aria-label="Your face-down card. Choose a gap in your timeline" style="${phaseDelay(2600)}"`)
    : backCard('hand-card');
  return `<div class="hand">${c}</div>`;
}

// Die Token der Gegenspieler liegen groß neben dem Zeitstrahl – von hier zieht man sie in eine Lücke
function tokenTray(g) {
  if (!['place', 'tokens', 'result'].includes(g.phase)) return { html: '', cols: 0 };
  const others = g.players.map((P, i) => i).filter(i => i !== g.turn);
  const cols = Math.ceil(others.length / 3);
  const piles = others.map(i => {
    const P = g.players[i], n = P.tokens, ini = chipFace(P);
    const placed = g.phase === 'tokens' && g.challenges.some(c => c.p === i);
    const can = g.phase === 'tokens' && controls(i) && !placed && n > 0;
    let stack = '';
    const show = Math.min(n, 4);
    for (let j = 0; j < show; j++) {
      const top = j === show - 1;
      stack += `<span class="chip big ${top && can ? 'drag-me' : ''} ${top && U.pending === i ? 'sel' : ''}" style="--j:${j};${top && can ? phaseDelay(1500) : ''}" ${top && can ? `data-drag="token" data-p="${i}" role="button" tabindex="0" aria-pressed="${U.pending === i}" title="Drag into a gap, or tap and pick a gap" aria-label="Token of ${esc(P.name)}. Choose a gap"` : ''}>${ini}</span>`;
    }
    if (!n) stack = `<span class="chip big empty">${ini}</span>`;
    const you = NET.role !== 'local' && controls(i) ? ' you-pile' : '';
    return `<div class="tok-pile ${can ? 'can' : ''}${you}" style="--pc:${esc(P.color)}" title="${esc(P.name)}: ${n} Token">
      <div class="tok-stack" style="--h:${Math.max(1, show)}">${stack}</div>
      <div class="tok-lbl"><span>${esc(P.name)}</span><b>${placed ? 'down' : g.phase === 'tokens' && passed(g, i) ? 'no token' : n + '×'}</b></div>
    </div>`;
  });
  return { html: `<aside class="tok-tray" style="--cols:${cols}">${piles.join('')}</aside>`, cols };
}

function frontHtml(g) {
  const A = g.players[g.turn];
  const count = (g.phase === 'result' ? g.result.snap.length : A.timeline.length) + 2;
  const tray = tokenTray(g);
  return `<section class="front" tabindex="-1" aria-label="Timeline" style="--pc:${esc(A.color)};--n:${Math.max(7, count + 1)};--tray:${tray.cols ? tray.cols * 92 + 12 : 0}px">
    <div class="front-head">
      ${g.phase === 'draw' ? '<div class="fh-who">Who starts?</div>' : `<div class="fh-who">${faceHtml(A)}${NET.role !== 'local' && !A.crew && A.cid === NET.cid ? 'Your timeline' : `${esc(A.name)}'s timeline`}</div>
      <span class="muted small">${inFinale(g) ? '<b class="finale">Final round</b> · ' : ''}${A.timeline.length}/${g.target} cards · ${A.tokens} token${A.tokens === 1 ? '' : 's'}</span>`}
    </div>
    <div class="tl-row">
      ${handHtml(g)}
      <div class="tl-col"><div class="tl-wrap">${frontTimeline(g)}</div>
      <div class="axis"><span>older</span><span>newer</span></div></div>
      ${tray.html}
    </div>
    <div class="front-foot">${frontControls(g)}</div>
  </section>`;
}

// Tisch dreht sich, bis die nächste Person unten vorne sitzt (auch für den Lyrics-Modus)
function turnSpin(g, sig) {
  const n = g.players.length;
  const turn = g.phase === 'draw' ? drawRef(g) : g.turn;   // beim Auslosen sitzt man selbst vorne, danach dreht der Tisch zum Startspieler
  sig += g.phase === 'draw' ? '|draw' : '';
  if (U.turnSig !== sig) {
    if (U.turnSig !== null && U.booted && U.lastN === n) {
      // Tisch dreht sich, bis die nächste Person unten vorne sitzt
      let s = ((U.lastTurn - turn) % n + n) % n;
      if (s > n / 2) s -= n;
      U.turnAnim = { s, n, t0: performance.now() };
    }
    U.turnSig = sig; U.lastTurn = turn; U.lastN = n;
  }
}

function gameView() {
  const g = S.game;
  if (g.mode === 'lyrics') return LYR.view(g);
  turnSpin(g, `${g.turn}|${g.startDone}|${g.round}`);
  return `<main class="game">
    ${tableHtml(g)}
    ${frontHtml(g)}
    <details class="log"><summary>Game log</summary>${g.log.map(l => `<p>${esc(l)}</p>`).join('')}</details>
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
      if (!PHONE.matches && ta.s) {
        document.querySelectorAll('.seat[data-seat]').forEach(el => {
          const i = +el.dataset.seat;
          const aNew = 90 + ((i - g.turn + ta.n) % ta.n) * 360 / ta.n;
          const aOld = aNew - ta.s * 360 / ta.n;
          const frames = [];
          for (let f = 0; f <= 14; f++) {
            const p = seatAt(aOld + (aNew - aOld) * f / 14);
            frames.push({ left: p.left, top: p.top, translate: p.translate });
          }
          el.animate(frames, opts);
        });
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
  const vw = innerWidth / ZOOM, vh = innerHeight / ZOOM;
  const W = Math.round(Math.min(240, vw * 0.52)), H = Math.round(W * 1.6);
  const X = (vw - W) / 2, Y = Math.max(64, (vh - H) / 2);
  const at = el => { const t = box(el); return `translate(${t.left - X}px, ${t.top - Y}px) scale(${t.width / W})`; };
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
  if (!g || !g.result || g.result.start || revealKey(g) !== rk) return;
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
  const a = box(el), b = box(dest);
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
  if (!g) { S.screen = 'home'; return homeView(); }
  if (g.mode === 'lyrics') return LYR.overView(g);
  const has = g.winner !== null && g.winner !== undefined;
  const title = has ? `${g.players[g.winner].name} wins!` : 'Game over';
  const sub = has && g.players[g.winner].timeline.length < g.target ? 'Everyone else has left the game.' : has ? `${g.players[g.winner].timeline.length} cards in the right order – respect.` : 'The deck is empty.';
  const ranking = g.players.map((P, i) => ({ P, i })).sort((a, b) => b.P.timeline.length - a.P.timeline.length || b.P.tokens - a.P.tokens);
  return `<main class="over">
    <div class="over-head">${vinylSvg(110, true)}<div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div>
    <section class="ranking ${g.teams ? 'teams' : ''}">
      ${ranking.map(({ P, i }, r) => `<article class="rank ${has && i === g.winner ? 'win' : ''}" style="--pc:${esc(P.color)}">
        <div class="rank-side">
          <span class="rank-n">${r + 1}.</span>
          ${faceHtml(P, 'rank-av')}
          <div class="rank-txt"><b>${esc(P.name)}</b>${P.members ? `<span class="muted small">${esc(P.members)}</span>` : ''}<span class="muted small">${P.timeline.length} cards · ${P.tokens} token${P.tokens === 1 ? '' : 's'}</span></div>
        </div>
        <div class="mini-cards">${P.timeline.map(id => faceCard(id)).join('')}</div>
      </article>`).join('')}
    </section>
    <div class="over-actions">${NET.role === 'guest'
      ? `<p class="muted">The host can start a new round.</p>`
      : `<button class="primary big" data-act="again">Play again</button><button class="ghost" data-act="to-setup">Back to the room</button>`}</div>
  </main>`;
}

function modals() {
  return homeModals() + songModal() + seatModal() + roomSettingsModal() + avatarPicker() + (U.toast ? `<div class="toast ${U.toast.kind}">${esc(U.toast.msg)}</div>` : '');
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

// ---------- Tastatur und Screenreader (#43) ----------
// Vorlesen: #live liegt außerhalb von #app, weil Screenreader nur Änderungen in einem Bereich melden, der stehen bleibt
function say(msg) {
  const p = document.createElement('p');
  p.textContent = msg;
  $('#live').append(p);
  setTimeout(() => p.remove(), 6000);
}
// Was am Tisch passiert, einmal pro Spielphase ansagen (Lyrics-Modus: nur Meldungen)
function sayGame() {
  const g = S.game;
  if (!g || g.mode === 'lyrics' || S.screen !== 'game') { U.said = null; return; }
  const open = g.phase === 'result' || g.phase === 'start-result';
  if (open && U.revealed !== phaseKey(g) + '|' + g.result.cardId) return;   // erst nach dem Aufdecken
  const key = phaseKey(g);
  if (U.said === key) return;
  U.said = key;
  const name = g.players[g.turn].name, mine = controls(g.turn);
  if (open) { const c = card(g.result.cardId); say(`${c.t} by ${c.a}, ${dateLabel(c.id)}. ${g.result.lines.join(' ')}`); }
  else if (g.phase === 'start') say(mine ? `${name}: your start card. Type title and artist.` : `${name} is guessing their start card.`);
  else if (g.phase === 'place') say(mine ? `${name}: your turn. Choose your face-down card, then a gap in the timeline.` : `${name} is placing the card.`);
  else if (g.phase === 'tokens') say(`${name} logged in. ${TIMER_MS / 1000} seconds to place tokens.`);
}

// Selektor, mit dem sich ein Element nach dem Neuzeichnen wiederfinden lässt
function focusSel(el) {
  if (el.id) return '#' + CSS.escape(el.id);
  const keys = ['act', 'bind', 'drag', 'i', 'id', 'p', 'v', 'k', 'for'].filter(k => el.dataset[k] !== undefined);
  return keys.length ? keys.map(k => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('') : null;
}

// Nach jedem Neuzeichnen: Fokus wiederherstellen. Fenster holen ihn sich beim Öffnen, sperren alles dahinter
// und geben ihn beim Schließen dahin zurück, wo er vorher war.
function restoreFocus(had, sel) {
  const app = $('#app'), list = [...app.querySelectorAll('[role="dialog"]')], top = list[list.length - 1] || null;
  const focus = q => {
    const el = q && (top || app).querySelector(q);
    if (!el || el.disabled) return false;
    el.focus({ preventScroll: true });
    return document.activeElement === el;
  };
  if (top) {
    top.tabIndex = -1;
    top.setAttribute('aria-modal', 'true');
    // Hintergrund (direkt vor dem Fenster) und Toast bleiben bedienbar
    [...app.children].forEach(el => { el.inert = el !== top && el !== top.previousElementSibling && !el.classList.contains('toast'); });
  }
  const names = list.map(d => d.getAttribute('aria-label')), was = U.dialogs;
  let back = null;
  if (names.length < was.length) back = was[names.length].back;
  U.dialogs = names.map((name, i) => was[i] || { name, back: had || U.lastAct });
  const fresh = names.length > was.length || (top && was[names.length - 1].name !== names[names.length - 1]);
  U.dialogs.forEach((d, i) => { d.name = names[i]; });

  const next = U.focusNext;
  U.focusNext = null;
  if (focus(next)) return;
  if (!fresh && focus(had)) {
    if (sel) { try { document.activeElement.setSelectionRange(sel[0], sel[1]); } catch { /* egal */ } }
    return;
  }
  if (!fresh && focus(back)) return;
  if (top) { if (fresh || had) top.focus({ preventScroll: true }); return; }
  // Der Knopf von eben ist weg (z. B. eingeloggt): am Zeitstrahl weitermachen, nicht wieder ganz oben auf der Seite
  if (had && $('.front')) $('.front').focus({ preventScroll: true });
}

// Tab bleibt im offenen Fenster
function trapTab(e) {
  const list = document.querySelectorAll('#app [role="dialog"]'), top = list[list.length - 1];
  if (!top) return;
  const els = [...top.querySelectorAll('button, input, select, a[href], [tabindex="0"]')].filter(el => !el.disabled && el.offsetParent);
  if (!els.length) { e.preventDefault(); return; }
  const at = els.indexOf(document.activeElement), last = els.length - 1;
  const to = e.shiftKey ? (at <= 0 ? last : -1) : (at === last || !top.contains(document.activeElement) ? 0 : -1);
  if (to >= 0) { e.preventDefault(); els[to].focus(); }
}

function render() {
  save();
  publishIfHost();
  sfxOnPhase();
  syncPeek();
  if (U.drag || U.tdrag) { U.renderPending = true; return; }
  fitZoom();
  let view;
  if (NET.blocked) view = blockedView();
  else if (NET.role === 'guest' && !U.netReady) view = connectingView();
  else if (NET.role === 'local' && U.joinCode) view = joinView();
  else if (S.screen === 'game' && S.game) view = gameView();
  else if (S.screen === 'over' && S.game) view = overView();
  else if (S.screen === 'room' || NET.role !== 'local') view = roomView();
  else { S.screen = 'home'; view = homeView(); }
  // Fokus und Cursor im gerade benutzten Eingabefeld behalten
  const f = document.activeElement;
  const had = f && $('#app').contains(f) ? focusSel(f) : null;
  const sel = had && f.tagName === 'INPUT' ? [f.selectionStart, f.selectionEnd] : null;
  const scroll = $('.tl-wrap') ? $('.tl-wrap').scrollLeft : 0;
  $('#app').innerHTML = header() + view + modals();
  restoreFocus(had, sel);
  if (scroll && $('.tl-wrap')) $('.tl-wrap').scrollLeft = scroll;
  U.settle = false;
  afterRender();
  LYR.after();
  drawSpin();
  sayGame();
  U.booted = true;
}

// ---------- Start ----------
// Laufende Partie nach dem Laden fortsetzen
function resumeGame() {
  if (NET.role === 'guest' || !S.game || S.screen !== 'game') return;
  if (S.game.mode === 'lyrics') LYR.resume(); else prepareTrack(S.game.current);
}
(function init() {
  addEventListener('resize', () => { if (!U.drag && !U.tdrag) fitZoom(); });
  const q = new URLSearchParams(location.search);
  const code = q.get('room') || q.get('raum');
  if (code && NET.role === 'local') U.joinCode = code.toUpperCase().slice(0, NET.codeLen);
  if (S.screen === 'setup') S.screen = 'home';
  if (NET.role !== 'local') {
    try { NET.resume(); } catch (e) { toast(e.message, 'error'); }
  }
  try { render(); } catch (e) {
    // Letztes Netz: Lässt sich der gespeicherte Stand nicht zeichnen, lieber ohne Partie weiter als eine leere Seite
    if (!S.game) throw e;
    console.error(e);
    S.game = null; S.screen = NET.role === 'host' ? 'room' : 'home'; droppedGame = true;
    render();
  }
  if (droppedGame) toast('Your saved game no longer fits this version of Beatline, so it was closed.', 'error');
  if (NET.role === 'local') resumeGame();   // als Host erst, wenn feststeht, dass kein anderer Tab spielt („ready“)
  if (U.joinCode && !PROFILE.name.trim()) { const el = $('#me-name'); if (el) el.focus(); }

})();
