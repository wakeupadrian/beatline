// Beatline Lyrics – zweiter Spielmodus: Der Song läuft (YouTube), stoppt vor einer Zeile, man ergänzt die fehlenden Wörter.
// Nur online. Der Host rechnet alles, lädt die Lyrics von lrclib.net und behält die Lösung bis zum Aufdecken für sich.
// Die Stellen (Start, Stopp, Zeile, Anzahl Wörter, Prüfsumme) stehen in lyricsync.js – die Lyrics selbst nie im Repo.
// Benutzt zur Laufzeit Funktionen und Zustand aus app.js (S, U, NET, render, toast, controls, …); wird davor geladen.
'use strict';

window.LYR = (() => {
  const ANSWER_MS = 20000, BUZZ_MS = 5000, STEAL_MS = 15000;
  const LISTEN_GRACE = 30000;            // so lange darf Werbung/Laden dauern, bevor die Antwortzeit trotzdem startet
  const LRC_TIMEOUT = 8000;              // Zeitgrenze für eine Anfrage an lrclib.net
  const YT_TIMEOUT = 15000;              // so lange darf der YouTube-Player zum Laden brauchen
  const DECKS = { US: 'US charts', HIPHOP: 'Hiphop & RnB' };
  const DECK_INFO = {
    US: 'Hits from the US charts since 1976 – pop, rock, R&B and hip-hop.',
    HIPHOP: 'Hip-hop and R&B from 1979 until today – chart classics plus the biggest rap names from Adrian\'s playlists.',
  };
  const SYNC = window.LYRICSYNC || {};
  // YouTube-ids mit fest ins Bild geschriebenem Liedtext (auch übersetzt). Den kann der Player nicht ausblenden,
  // darum kommen diese Songs nicht in den Stapel, bis lyricsync.js ein anderes Video für sie hat.
  const TEXT_IN_VIDEO = new Set(['E7sP6t1QyrI', 'JIddQ2m4oXw', 'OK_b2-w0u60', 'XtxYMmRYY7M', '5TE8g7jE6mA', 'S4Pco6jPMEM']);
  const TIMED = { answer: ANSWER_MS, buzz: BUZZ_MS, steal: STEAL_MS };

  // Oberflächen-Zustand dieses Geräts (nicht gespeichert, nicht verschickt)
  const L = {
    text: '', textKey: null, played: null, revealPlayed: null, blocked: false, onAir: false,
    prep: {},              // Host: Karten-id -> Promise der vorbereiteten Lyrics
    loading: null, tickSec: null, sfxKey: null,
  };

  // ---------- Einstellungen ----------
  function settings() {
    const st = S.settings;
    if (!st.ly || !DECKS[st.ly.market]) st.ly = { market: 'US', target: 10, lives: 3 };
    const ly = st.ly;
    if (!(ly.target >= 3)) ly.target = 10;
    if (!(ly.lives >= 1)) ly.lives = 3;
    // Ohne eigene Auswahl immer der volle Jahresbereich des Decks (wächst mit, wenn neue Songs dazukommen)
    if (!ly.customYears || !ly.from || !ly.to) Object.assign(ly, yearsOf(ly.market));
    return ly;
  }
  const isLyrics = () => S.settings && S.settings.mode === 'lyrics';
  const inLyDeck = (market, s, i) => (market === 'HIPHOP' ? HIPHOP.has(i) : inDeck('US', s, i));
  function deckIds(market) {
    const seen = new Set(), ids = [];
    SONGS.forEach((s, i) => {
      if (!SYNC[s[5]] || TEXT_IN_VIDEO.has(SYNC[s[5]][0]) || seen.has(s[5]) || !inLyDeck(market, s, i)) return;
      seen.add(s[5]); ids.push(i);
    });
    return ids;
  }
  function yearsOf(market) {
    const ys = deckIds(market).map(i => SONGS[i][0]);
    return ys.length ? { from: Math.min(...ys), to: Math.max(...ys) } : { from: MIN_YEAR, to: MAX_YEAR };
  }
  const pool = ly => deckIds(ly.market).filter(i => SONGS[i][0] >= ly.from && SONGS[i][0] <= ly.to);

  // ---------- Lyrics: genau wie build_sync.py ----------
  function parseLrc(txt) {
    const out = [];
    String(txt || '').split('\n').forEach(raw => {
      let l = raw.trim(); const ts = []; let m;
      while ((m = /^\[(\d+):(\d+(?:\.\d+)?)\]/.exec(l))) { ts.push(+m[1] * 60 + parseFloat(m[2])); l = l.slice(m[0].length); }
      l = l.trim();
      if (l) ts.forEach(t => out.push([t, l]));
    });
    return out.sort((a, b) => a[0] - b[0]);
  }
  const words = text => text.replace(/\([^)]*\)|\[[^\]]*\]/g, '').split(/\s+/).filter(w => /[A-Za-z0-9À-ÿ]/.test(w));
  const key = w => w.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
  async function sha6(s) {
    const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 6);
  }

  // Host: Lyrics laden und eine der (bis zu 3) Stellen auswählen
  function prepare(id) {
    if (!L.prep[id]) L.prep[id] = (async () => {
      const d = SYNC[SONGS[id][5]];
      if (!d) return null;
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), LRC_TIMEOUT);
      let data;
      try {
        const r = await fetch(`https://lrclib.net/api/get/${d[1]}`, { signal: ctl.signal });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('lrclib ' + r.status);
        data = await r.json();
      } finally { clearTimeout(timer); }
      const lines = parseLrc(data.syncedLyrics);
      for (const v of shuffle(d[2].slice())) {
        const [start, stop, j, k, h] = v;
        if (!lines[j] || !lines[j - 1]) continue;
        const W = words(lines[j][1]), hidden = W.slice(0, k);
        if (hidden.length !== k || (await sha6(hidden.map(key).join(' '))) !== h) continue;
        const nextT = lines[j + 1] ? lines[j + 1][0] : stop + 6;
        return {
          clip: { yt: d[0], start, stop, cont: Math.min(nextT + 0.4, stop + 9) },
          lyr: { prev: words(lines[j - 1][1]).join(' '), n: k, sol: hidden.join(' '), rest: W.slice(k).join(' ') },
        };
      }
      return null;
    })().catch(e => { delete L.prep[id]; throw e; });
    return L.prep[id];
  }

  // ---------- Antwort prüfen: großzügig, aber nicht beliebig ----------
  const EQ = { gonna: 'going to', wanna: 'want to', gotta: 'got to', tryna: 'trying to', cause: 'because', cuz: 'because', coz: 'because', cos: 'because',
    em: 'them', til: 'until', till: 'until', ok: 'okay', ya: 'you', yah: 'you', u: 'you', ur: 'your', r: 'are', n: 'and', im: 'i am', youre: 'you are',
    dont: 'do not', cant: 'can not', cannot: 'can not', wont: 'will not', aint: 'is not', isnt: 'is not', its: 'it is', thats: 'that is', ive: 'i have',
    ill: 'i will', id: 'i would', were: 'we are', theyre: 'they are', lets: 'let us', whats: 'what is', gimme: 'give me', lemme: 'let me', kinda: 'kind of',
    outta: 'out of', alright: 'all right', '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten' };
  function canon(text) {
    const t = String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[’'`]/g, '');
    return t.split(/[^a-z0-9]+/).filter(Boolean).flatMap(w => (EQ[w] || w).split(' ')).map(w => w.replace(/ing$/, 'in').replace(/(.)\1+/g, '$1'));
  }
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // Kurze Wörter exakt („shape“ ≠ „shake“), ab 6 Buchstaben 1 Tippfehler, ab 10 zwei
  const tol = n => (n <= 5 ? 0 : n <= 9 ? 1 : 2);
  function correct(input, solution) {
    const a = canon(input), b = canon(solution);
    if (!a.length) return false;
    if (a.length === b.length) return a.every((w, i) => lev(w, b[i]) <= tol(b[i].length));
    return a.join('') === b.join('');   // nur anders getrennt („any more“ = „anymore“)
  }

  // ---------- Spiellogik (nur Host) ----------
  const alive = g => g.players.map((_, i) => i).filter(i => !g.players[i].out);
  const eligible = g => alive(g).filter(i => !g.wrong.includes(i));
  const lyLog = (g, msg) => { g.log.unshift(msg); g.log = g.log.slice(0, 60); };
  const step = g => { g.step = (g.step || 0) + 1; };

  function start() {
    const st = S.settings, ly = settings();
    const units = st.players.map((p, i) => ({
      name: (p.name || '').trim() || 'Player ' + (i + 1), avatar: cleanAvatar(p.avatar),
      color: COLORS[i % COLORS.length], members: '', cid: p.cid || null,
    }));
    if (units.length < 2) { toast('Wait until at least one friend has joined.', 'error'); return; }
    const deck = shuffle(pool(ly));
    if (deck.length < 12) { toast('Not enough songs for these settings – widen the years.', 'error'); return; }
    const g = {
      mode: 'lyrics', target: ly.target, lives: ly.lives, market: ly.market, deck, discard: [],
      players: units.map(u => ({ ...u, lives: ly.lives, cards: [], out: false })),
      turn: 0, startPlayer: 0, songNo: 0, step: 0, phase: 'load', current: null,
      clip: null, lyr: null, tries: [], wrong: [], buzzer: null, timerEnd: 0, listenEnd: 0,
      replays: 0, playSeq: 0, result: null, log: [], winner: null,
    };
    g.startPlayer = g.turn = Math.floor(Math.random() * units.length);
    // Erst auslosen (#22, Animation in app.js: drawSpin), dann holt hostTick die erste Karte
    g.phase = 'draw'; g.drawId = Math.random().toString(36).slice(2, 8); g.drawEnd = Date.now() + DRAW_MS;
    S.game = g; S.screen = 'game';
    L.prep = {};
    render();
  }

  // Nächste Karte ziehen, Lyrics holen, dann Ausschnitt starten. Karten ohne passende Lyrics fliegen still raus.
  async function loadCard() {
    const g = S.game;
    if (!g || g.mode !== 'lyrics' || NET.role === 'guest') return;
    const token = {};
    L.loading = token;
    g.phase = 'load'; g.current = null; g.clip = null; g.lyr = null; g.tries = []; g.wrong = []; g.buzzer = null;
    g.replays = 0; g.result = null; g.loadFail = false; g.stuck = null; step(g);
    render();
    for (let n = 0, fails = 0; n < 15 && fails < 3; n++) {
      if (S.game !== g || L.loading !== token) return;
      if (!g.deck.length) { g.deck = shuffle(g.discard); g.discard = []; }
      if (!g.deck.length) { toast('The deck is empty – game over.', 'error'); S.screen = 'over'; render(); return; }
      const id = g.deck.pop();
      let p;
      try { p = await prepare(id); }
      catch {   // lrclib nicht erreichbar: Karte nach unten in den Stapel, kurz warten, mit der nächsten weiter
        if (S.game !== g || L.loading !== token) return;
        g.deck.unshift(id);
        if (++fails < 3) {
          toast('Lyrics server is slow – trying again …');
          await new Promise(r => setTimeout(r, 4000));
        }
        continue;
      }
      if (S.game !== g || L.loading !== token) return;
      if (!p) continue;
      L.loading = null;
      g.current = id; g.clip = p.clip; g.lyr = p.lyr; g.songNo++;
      g.phase = 'listen'; step(g);
      g.listenEnd = Date.now() + (p.clip.stop - p.clip.start) * 1000 + LISTEN_GRACE;
      g.playSeq++;
      render();
      prefetch();
      return;
    }
    // Aufgeben, aber nicht hängen bleiben: „Try again“ (ly-retry) lädt weiter
    L.loading = null;
    g.loadFail = true;
    render();
  }
  // Oberste Karte schon mal vorbereiten, damit der nächste Zug ohne Wartezeit startet
  function prefetch() {
    const g = S.game;
    const id = g && g.deck[g.deck.length - 1];
    if (id !== undefined) prepare(id).catch(() => {});
  }

  function toAnswer(g) {
    g.phase = 'answer'; step(g);
    g.timerEnd = Date.now() + ANSWER_MS;
  }

  function submit(g, p, text) {
    text = String(text || '').trim().slice(0, 160);
    const ok = correct(text, g.lyr.sol);
    g.tries.push({ p, text, ok });
    const P = g.players[p];
    if (ok) { lyLog(g, `${P.name} completed the line.`); finish(g, p); return; }
    P.lives = Math.max(0, P.lives - 1);
    g.wrong.push(p);
    lyLog(g, `${P.name}: ${text ? `“${text}”` : 'no answer'} – wrong, ${P.lives} ${P.lives === 1 ? 'life' : 'lives'} left.`);
    if (!P.lives) { P.out = true; lyLog(g, `${P.name} is out!`); }
    if (alive(g).length <= 1) { finish(g, null); return; }
    if (eligible(g).length) { g.phase = 'buzz'; g.buzzer = null; step(g); g.timerEnd = Date.now() + BUZZ_MS; }
    else finish(g, null);
  }

  function finish(g, got) {
    const s = SONGS[g.current];
    if (got !== null) g.players[got].cards.push(g.current);
    else g.discard.push(g.current);
    g.result = { got, cardId: g.current };
    if (got === null) lyLog(g, `Nobody got “${s[2]}” (${s[1]}) – the card is gone.`);
    else lyLog(g, `${g.players[got].name} gets “${s[2]}” (${s[1]}, ${s[0]}).`);
    g.phase = 'reveal'; step(g); g.timerEnd = 0;
    const al = alive(g);
    const w = g.players.findIndex(P => P.cards.length >= g.target);
    if (w >= 0) g.winner = w;
    else if (al.length === 1) g.winner = al[0];
    else if (!al.length) g.winner = g.players.map((P, i) => i).sort((a, b) => g.players[b].cards.length - g.players[a].cards.length)[0];
  }

  // Nächster lebender Spieler nach dem, der dran war
  function upNext(g) {
    const n = g.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (g.turn + k) % n;
      if (!g.players[i].out) return i;
    }
    return g.turn;
  }
  function nextTurn(g) {
    g.turn = upNext(g);
    loadCard();
  }

  // Host nimmt Spieler r aus dem Spiel (#36, aufgerufen aus removePlayer in app.js)
  function remove(g, r) {
    const P = g.players[r], onTurn = r === g.turn, was = g.phase, to = shiftIdx(r), n = g.players.length - 1;
    g.discard.push(...P.cards);
    if (onTurn && was !== 'reveal' && g.current !== null) g.discard.push(g.current);
    g.players.splice(r, 1);
    g.startPlayer = r === g.startPlayer ? r % n : to(g.startPlayer);
    g.tries = g.tries.filter(t => t.p !== r).map(t => ({ ...t, p: to(t.p) }));
    g.wrong = g.wrong.filter(p => p !== r).map(to);
    const buzzerGone = g.buzzer === r;
    g.buzzer = to(g.buzzer);
    if (g.result) g.result = { ...g.result, got: to(g.result.got) };
    g.winner = to(g.winner);
    g.turn = onTurn ? (r - 1 + n) % n : to(g.turn);
    const al = alive(g);
    if (al.length <= 1) { stopClip(); L.loading = null; if (al.length) g.turn = g.winner = al[0]; S.screen = 'over'; return; }
    if (onTurn && g.winner !== null) { stopClip(); S.screen = 'over'; return; }   // war schon entschieden
    if (onTurn) { nextTurn(g); return; }
    if (buzzerGone && was === 'steal') { g.phase = 'buzz'; step(g); g.timerEnd = Date.now() + BUZZ_MS; }
    if (g.phase === 'buzz' && !eligible(g).length) finish(g, null);
  }

  // Spielzug ausführen (Host). d.key wurde in runGame schon geprüft.
  function run(act, d, from) {
    const g = S.game;
    const now = Date.now();
    switch (act) {
      case 'ly-heard':
        if (g.phase === 'listen' && controls(g.turn, from)) { g.stuck = null; toAnswer(g); }
        return null;
      case 'ly-stuck':   // YouTube lädt beim Spieler am Zug nicht: anhalten, statt die Antwortzeit ohne Ton zu starten
        if (g.phase === 'listen' && controls(g.turn, from)) g.stuck = 'youtube';
        return null;
      case 'ly-retry':
        if (!mayAdvance(g.turn, from)) return null;
        if (g.phase === 'load' && g.loadFail) loadCard();
        else if (g.phase === 'listen' && g.stuck) {
          g.stuck = null; g.playSeq++;
          g.listenEnd = now + (g.clip.stop - g.clip.start) * 1000 + LISTEN_GRACE;
        }
        return null;
      case 'ly-pass': {   // Zug überspringen, kein Leben weg: Spieler offline (nur Host, #36) oder Ausschnitt kam nie an (#38)
        const P = g.players[g.turn];
        const away = (g.phase === 'listen' || g.phase === 'answer') && isAway(P) && isHost(from);
        if (!away && !(g.phase === 'listen' && g.stuck && mayAdvance(g.turn, from))) return null;
        lyLog(g, away ? `${P.name} is offline – turn skipped.` : `The song would not play for ${P.name} – turn skipped, no life lost.`);
        g.discard.push(g.current);
        stopClip();
        nextTurn(g);
        return null;
      }
      case 'ly-replay': {
        if (g.phase !== 'answer' || !controls(g.turn, from) || g.replays >= 1) return null;
        g.replays++; g.playSeq++;
        g.timerEnd += (g.clip.stop - g.clip.start) * 1000 + 1500;   // Hörzeit zählt nicht als Tippzeit
        return null;
      }
      case 'ly-submit':
        if (g.phase === 'answer' && controls(g.turn, from)) submit(g, g.turn, d.text);
        else if (g.phase === 'steal' && controls(g.buzzer, from)) submit(g, g.buzzer, d.text);
        return null;
      case 'ly-buzz': {
        if (g.phase !== 'buzz' || now > g.timerEnd + 400) return null;
        const p = eligible(g).find(i => controls(i, from));
        if (p === undefined) return null;
        g.buzzer = p; g.phase = 'steal'; step(g);
        g.timerEnd = now + STEAL_MS;
        lyLog(g, `${g.players[p].name} buzzed!`);
        return null;
      }
      case 'ly-skip':   // Video lässt sich beim Spieler am Zug nicht abspielen: anderen Song nehmen, kein Leben weg
        if ((g.phase === 'listen' || g.phase === 'answer') && controls(g.turn, from)) {
          lyLog(g, 'That video would not play – drawing another song.');
          g.discard.push(g.current);
          loadCard();
        }
        return null;
      case 'ly-next':
        if (g.phase !== 'reveal' || !mayAdvance(upNext(g), from)) return null;   // #21
        if (g.winner !== null && g.winner !== undefined) { stopClip(); S.screen = 'over'; }
        else nextTurn(g);
        return null;
    }
    return null;
  }

  // Zeit abgelaufen (nur Host)
  function hostTick(g) {
    const now = Date.now();
    if (g.phase === 'draw') {
      if (now > g.drawEnd) { lyLog(g, `Drawn: ${g.players[g.turn].name} starts.`); loadCard(); }
      return;
    }
    // Ausschnitt nie zu Ende gehört gemeldet: anhalten und fragen, niemand soll dafür ein Leben verlieren
    if (g.phase === 'listen' && !g.stuck && now > g.listenEnd) { g.stuck = 'silent'; render(); }
    else if (g.phase === 'answer' && now > g.timerEnd) { submit(g, g.turn, ''); render(); }
    else if (g.phase === 'steal' && now > g.timerEnd) { submit(g, g.buzzer, ''); render(); }
    else if (g.phase === 'buzz' && now > g.timerEnd) { finish(g, null); render(); }
  }

  // Was Gäste sehen: Lösung erst beim Aufdecken, Karte erst dann
  function publicGame(g) {
    const rv = g.phase === 'reveal';
    const out = {
      ...g, deck: g.deck.length, discard: [],
      current: rv ? g.current : -1,
      lyr: g.lyr ? (rv ? g.lyr : { prev: g.lyr.prev, n: g.lyr.n }) : null,
      timerEnd: 0, timerLeft: TIMED[g.phase] ? Math.max(0, g.timerEnd - Date.now()) : 0,
      listenEnd: 0,
    };
    const ids = new Set();
    g.players.forEach(P => P.cards.forEach(id => ids.add(id)));
    if (rv && g.current !== null) ids.add(g.current);
    out.songs = {};
    ids.forEach(id => { if (SONGS[id]) out.songs[id] = SONGS[id]; });
    return out;
  }
  const keyOf = g => `${g.songNo}|${g.turn}|${g.step}|${g.phase}`;

  // ---------- YouTube-Player (einer pro Gerät, bleibt über alle Neuaufbauten bestehen) ----------
  // failed: Player kam nicht (Werbeblocker, Netz). Der nächste Abspielversuch baut ihn dann neu auf.
  const YTP = { player: null, ready: false, loading: false, failed: false, loadedId: null, timer: null };
  let clipReq = null, watch = null, duckT = null;
  function ensurePlayer() {
    if (YTP.loading) return;
    YTP.loading = true; YTP.failed = false;
    clearTimeout(YTP.timer);
    YTP.timer = setTimeout(playerFailed, YT_TIMEOUT);
    const dock = document.createElement('div');
    dock.id = 'yt-dock'; dock.className = 'off';
    dock.innerHTML = '<div id="yt-player"></div>';
    document.body.appendChild(dock);
    const make = () => {
      if (!dock.isConnected) return;   // inzwischen neu aufgebaut
      YTP.player = new YT.Player('yt-player', {
        width: '100%', height: '100%',
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, fs: 0 },
        events: {
          onReady: () => {
            if (!dock.isConnected) return;
            clearTimeout(YTP.timer);
            const late = YTP.failed;
            YTP.ready = true; YTP.failed = false;
            setVolume(volume); if (clipReq) startClip(); placeDock();
            if (late) softRender();
          },
          onApiChange: noCaptions,           // Untertitel-Modul wurde geladen
          onStateChange: e => onPlayerState(e.data),
          onError: e => onPlayerError(e.data),
        },
      });
    };
    if (window.YT && window.YT.Player) make();
    else {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); make(); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { if (dock.isConnected) playerFailed(); };
      document.head.appendChild(s);
    }
  }
  function playerFailed() {
    if (YTP.ready || YTP.failed) return;
    clearTimeout(YTP.timer);
    YTP.failed = true;
    const g = S.game;
    if (g && g.mode === 'lyrics' && S.screen === 'game' && g.phase === 'listen' && controls(g.turn)) game('ly-stuck');
    render();
  }
  function rebuildPlayer() {
    const dock = document.getElementById('yt-dock');
    if (dock) dock.remove();
    if (window.YT && !window.YT.Player) window.YT = undefined;   // halb geladen: das Skript bricht sonst sofort wieder ab
    window.onYouTubeIframeAPIReady = undefined;
    Object.assign(YTP, { player: null, ready: false, loading: false, loadedId: null });
    ensurePlayer();
  }
  // Untertitel würden die Lösung zeigen. YouTube schaltet sie je nach Konto oder Video von selbst ein
  // und lädt sie pro Video neu, darum bei jedem Video wieder ausschalten.
  function noCaptions() {
    const p = YTP.player;
    if (!p || !p.unloadModule) return;
    try { p.setOption('captions', 'track', {}); } catch { /* Modul nicht geladen */ }
    try { p.unloadModule('captions'); } catch { /* egal */ }
  }
  // Nach dem Stopp ließ sich das Video durch Antippen (oder die Medientasten) weiterspielen, und man hörte die Lösung.
  // Erlaubt ist das erst nach dem Aufdecken.
  function onPlayerState(state) {
    if (clipReq) return;   // Ausschnitt läuft, darum kümmert sich startClip()
    const g = S.game, free = g && g.mode === 'lyrics' && S.screen === 'game' && g.phase === 'reveal';
    if (state === 1 && !free) { YTP.player.pauseVideo(); return; }
    setOnAir(state === 1);
  }
  function onPlayerError(code) {
    const g = S.game;
    clearInterval(watch); clipReq = null;
    if (!g || g.mode !== 'lyrics') return;
    if ((g.phase === 'listen' || g.phase === 'answer') && controls(g.turn)) { game('ly-skip', { code }); render(); }
    else toast(`This video won't play on your device (YouTube error ${code}).`, 'error');
  }
  function setBlocked(v) {
    if (L.blocked === v) return;
    L.blocked = v;
    softRender();
  }
  // „On air“-Lämpchen am Fernseher: leuchtet nur, solange hier wirklich Ton läuft
  function setOnAir(v) {
    if (L.onAir === v) return;
    L.onAir = v;
    const tv = document.querySelector('.tv');
    if (tv) tv.classList.toggle('on', v);
  }
  function playClip(c, from, to, onEnd) {
    clipReq = { c, from, to, onEnd, at: Date.now() };
    if (YTP.failed) { rebuildPlayer(); return; }
    if (!YTP.ready) { ensurePlayer(); return; }
    startClip();
  }
  function startClip() {
    const r = clipReq, p = YTP.player;
    if (!r || !p) return;
    clearInterval(watch);
    try { p.unMute(); p.setVolume(Math.round(volume * 100)); } catch { /* egal */ }
    if (YTP.loadedId !== r.c.yt) { YTP.loadedId = r.c.yt; p.loadVideoById({ videoId: r.c.yt, startSeconds: r.from }); }
    else { p.seekTo(r.from, true); p.playVideo(); }
    let inside = false, lastSeek = Date.now();
    // Werbung: die Songzeit läuft dann nicht weiter – gestoppt wird nur nach Songzeit.
    // Ein Sprung vor dem Laden verpufft, darum nachspringen, sobald das Video läuft.
    watch = setInterval(() => {
      if (clipReq !== r) { clearInterval(watch); return; }
      const st = p.getPlayerState ? p.getPlayerState() : -1, t = p.getCurrentTime ? p.getCurrentTime() || 0 : 0;
      setOnAir(st === 1);
      if (st !== 1) {
        if (!inside && Date.now() - r.at > 3500 && (st === -1 || st === 5 || st === 2)) setBlocked(true);
        return;
      }
      setBlocked(false);
      if (!inside) noCaptions();
      if (t < r.from - 1.5 || t > r.to + 1.5) { if (Date.now() - lastSeek > 800) { p.seekTo(r.from, true); lastSeek = Date.now(); } return; }
      if (t < r.to) { inside = true; return; }
      if (inside) {
        p.pauseVideo(); clearInterval(watch); clipReq = null; setOnAir(false);
        if (r.onEnd) { p.seekTo(r.from, true); r.onEnd(); }   // zurückspulen: selbst ein kurzes Antippen verrät dann nichts
      }
    }, 30);
  }
  function stopClip() {
    clipReq = null; clearInterval(watch); setOnAir(false);
    try { if (YTP.ready) YTP.player.pauseVideo(); } catch { /* egal */ }
  }
  function setVolume(v) { try { if (YTP.ready) YTP.player.setVolume(Math.round(v * 100)); } catch { /* egal */ } }
  function duck(f, ms) {
    if (!YTP.ready) return;
    setVolume(volume * f);
    clearTimeout(duckT);
    duckT = setTimeout(() => setVolume(volume), ms);
  }
  // Der Player liegt außerhalb von #app (sonst würde jedes Neuzeichnen ihn neu laden) und wird über den Platzhalter gelegt
  function placeDock() {
    // Höhe der Kopfzeile fürs Layout „alles auf eine Bildschirmhöhe“ (style.css: --top-h)
    const top = document.querySelector('.top');
    if (top) document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px');
    const dock = document.getElementById('yt-dock');
    if (!dock) return;
    const slot = document.getElementById('ly-screen');
    // Beim Mischen zeigt der Fernseher Rauschen – dann liegt der Player beiseite
    if (!slot || YTP.failed || slot.classList.contains('static')) { dock.classList.add('off'); return; }
    const r = box(slot);   // Seiten-Zoom: CSS-px der Seite statt Bildschirm-px
    dock.classList.remove('off');
    dock.style.left = r.left + scrollX / ZOOM + 'px'; dock.style.top = r.top + scrollY / ZOOM + 'px';
    dock.style.width = r.width + 'px'; dock.style.height = r.height + 'px';
  }
  addEventListener('resize', placeDock);

  // Nach jedem Neuzeichnen: Player anlegen/platzieren und Ausschnitt passend zur Phase abspielen
  function after() {
    const g = S.game;
    const inGame = g && g.mode === 'lyrics' && S.screen === 'game';
    if (inGame || (isLyrics() && S.screen === 'room')) ensurePlayer();   // schon im Warteraum laden
    placeDock();
    if (!inGame) { if (clipReq) stopClip(); return; }
    if (!g.clip) { if (YTP.ready && YTP.player.getPlayerState() === 1) stopClip(); return; }   // nächster Song wird gemischt
    const seq = `${g.songNo}|${g.playSeq}`;
    if ((g.phase === 'listen' || g.phase === 'answer') && L.played !== seq) {
      L.played = seq;
      playClip(g.clip, g.clip.start, g.clip.stop, () => {
        const G = S.game;
        if (G && G.phase === 'listen' && G.songNo === g.songNo && controls(G.turn)) { game('ly-heard'); render(); }
      });
    } else if (g.phase === 'reveal' && L.revealPlayed !== g.songNo) {
      L.revealPlayed = g.songNo;
      playClip(g.clip, g.clip.stop, g.clip.cont, null);   // Zeile mit Lösung weiterspielen
    }
  }

  // Timer: Anzeige, Ticken, Ablauf (Host)
  setInterval(() => {
    const g = S.game;
    if (!g || g.mode !== 'lyrics' || S.screen !== 'game') { L.tickSec = null; return; }
    if (NET.role !== 'guest') hostTick(g);
    placeDock();
    const total = TIMED[g.phase];
    if (!total) { L.tickSec = null; return; }
    const left = Math.max(0, g.timerEnd - Date.now());
    const sec = Math.ceil(left / 1000);
    if (sec !== L.tickSec) {
      if (L.tickSec !== null && sec > 0 && sec <= 5 && !document.hidden) SFX.tick(sec <= 3);
      L.tickSec = sec;
    }
    const num = document.getElementById('timer-num'), arc = document.getElementById('timer-arc'), ring = document.querySelector('.timer-ring');
    if (num) num.textContent = sec;
    if (arc) arc.style.strokeDashoffset = String(100 - Math.min(1, left / total) * 100);
    if (ring) ring.classList.toggle('hurry', left < 3000);
  }, 100);

  // Sound bei Phasenwechsel: Buzzer, Treffer
  function sfx(g) {
    const k = keyOf(g);
    if (L.sfxKey === k) return;
    const first = L.sfxKey === null;
    L.sfxKey = k;
    if (first || !U.booted || document.hidden) return;
    if (g.phase === 'steal' || (g.phase === 'reveal' && g.result && g.result.got !== null)) SFX.login();
  }

  // ---------- Ansichten ----------
  const hearts = (P, total) => Array.from({ length: total }, (_, i) => `<span class="heart ${i < P.lives ? '' : 'lost'}">♥</span>`).join('');

  function seat(g, i, k) {
    const P = g.players[i], active = i === g.turn && g.phase !== 'draw';
    const pos = seatPos(k, g.players.length, 150);   // weiter außen als bei Timeline: der Fernseher ist höher als der Plattenspieler
    const buzzer = g.buzzer === i && g.phase === 'steal';
    const wrong = g.wrong.includes(i) && g.phase !== 'reveal';
    const you = controls(i) ? '<span class="you">you</span>' : '';
    // Gesammelte Karten wie bei Timeline: kleiner Fächer mit Apple-Cover und Jahr
    const fan = `<div class="fan">${P.cards.slice(-12).map(id => {
      const u = coverOf(id);
      return `<span class="mc" ${u ? `style="background-image:url('${esc(u)}')"` : ''}><span>${esc(dateLabel(id))}</span></span>`;
    }).join('')}</div>`;
    return `<div class="seat ${active ? 'active' : ''} ${seatSpot(g, i)} ${P.out ? 'ly-out' : ''} ${buzzer ? 'ly-buzzing' : ''} ${wrong ? 'ly-wrong' : ''} ${isAway(P) ? 'is-away' : ''}" data-seat="${i}" style="left:${pos.left};top:${pos.top};translate:${pos.translate};--k:${k};--pc:${esc(P.color)}">
      <div class="plate">${faceHtml(P, active ? 'pulse' : '')}<div class="pl-txt"><div class="pl-name">${esc(P.name)}${you}${awayTag(P)}</div>
        <div class="pl-meta">${P.out ? '<b class="ly-outtag">out</b>' : `<span class="hearts">${hearts(P, g.lives)}</span>`} · ${P.cards.length}/${g.target}</div></div>${removeBtn(P, i)}</div>
      ${fan}
    </div>`;
  }

  function sideHtml(g) {
    const total = TIMED[g.phase];
    if (total) {
      const left = Math.max(0, g.timerEnd - Date.now());
      const lbl = { answer: 'Complete it!', buzz: 'Buzz!', steal: 'Steal it!' }[g.phase];
      return `<div class="timer-ring ${left < 3000 ? 'hurry' : ''}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="tr-bg" cx="22" cy="22" r="19"/><circle id="timer-arc" class="tr-fg" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="100" style="stroke-dashoffset:${(100 - Math.min(1, left / total) * 100).toFixed(1)}"/></svg><span id="timer-num">${Math.ceil(left / 1000)}</span></div><div class="side-lbl">${lbl}</div>`;
    }
    return `<div class="round-box"><span>Song<b>${Math.max(1, g.songNo)}</b></span></div>`;
  }

  function table(g) {
    const n = g.players.length;
    return `<section class="table ly-table">
      <div class="felt"></div>
      <div class="seats">${g.players.map((P, i) => seat(g, i, seatK(g, i))).join('')}</div>
      <div class="center">
        <div class="pile"><div class="pile-stack">${backCard()}${backCard()}${backCard()}</div><div class="pile-n">${deckCount(g)} in the deck</div></div>
        <div class="ly-screen-col">${tv(g)}</div>
        <div class="side">${sideHtml(g)}</div>
      </div>
    </section>`;
  }
  // Retro-Fernseher: das YouTube-Video liegt unverdeckt im Bildschirm, Antenne, Knöpfe und Lämpchen sind Deko
  function tv(g) {
    const noise = g.phase === 'load' || g.phase === 'draw' || YTP.failed;
    const blocked = L.blocked && ['listen', 'answer', 'reveal'].includes(g.phase);
    const cls = [L.onAir ? 'on' : '', g.phase === 'buzz' ? 'buzz' : '', blocked ? 'blocked' : ''].join(' ');
    return tvBox(cls, `<div id="ly-screen" class="ly-screen ${noise ? 'static' : ''}">${noise ? `<span class="ly-screen-msg">${g.phase === 'draw' ? 'Who starts?' : g.phase === 'load' && !g.loadFail ? 'Next song …' : 'No signal'}</span>` : ''}</div>`);
  }
  // Warteraum: Fernseher mit Rauschen. Ohne die id „ly-screen“, damit der Player hier nie eingeblendet wird
  const idleTv = () => tvBox('idle', '<div class="ly-screen static"><span class="ly-screen-msg">Lyrics</span></div>');
  function tvBox(cls, screen) {
    return `<div class="tv ${cls}">
      <div class="tv-ant" aria-hidden="true"><i></i><i></i><b></b></div>
      <div class="tv-body">
        <div class="tv-bezel">${screen}</div>
        <div class="tv-panel" aria-hidden="true">
          <span class="tv-lamp"></span><span class="tv-air">on air</span>
          <span class="tv-knob"></span><span class="tv-knob k2"></span>
          <span class="tv-grill"><i></i><i></i><i></i><i></i></span>
        </div>
      </div>
      <div class="tv-legs" aria-hidden="true"><i></i><i></i></div>
    </div>`;
  }


  // Die Zeile: davor der letzte gesungene Text, dann die Lücken bzw. beim Tippen die eigenen Wörter
  function stage(g) {
    // Solange der Song läuft, bleibt die Zeile verdeckt – sie erscheint erst, wenn er stoppt
    if (!g.lyr || g.phase === 'load' || g.phase === 'listen' || g.phase === 'draw') {
      return `<div class="ly-stage ly-hold"><div class="ly-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
        <div class="ly-hold-txt">${g.loadFail || g.stuck ? 'Paused' : g.phase === 'listen' ? 'Listen … the lyrics appear when the song stops' : g.phase === 'draw' ? 'Drawing who starts …' : 'Next song …'}</div></div>`;
    }
    const prev = g.lyr.prev.split(' ');
    const shown = (prev.length > 10 ? '… ' : '') + prev.slice(-10).join(' ');
    let line;
    if (g.phase === 'reveal') {
      const got = g.result && g.result.got !== null;
      line = `<span class="ly-sol ${got ? 'ok' : 'bad'}">${esc(g.lyr.sol)}</span>${g.lyr.rest ? ` <span class="ly-rest">${esc(g.lyr.rest)}</span>` : ''}`;
    } else {
      line = gaps(g);
    }
    // Nur beim ersten Zeichnen nach dem Stopp einblenden, sonst flackert jedes Neuzeichnen
    const k = `${g.songNo}|${g.lyr.prev}`, enter = L.stageKey !== k;
    L.stageKey = k;
    return `<div class="ly-stage ${enter ? 'enter' : ''}"><div class="ly-prev">${esc(shown)}</div><div class="ly-line" id="ly-line">${line}</div></div>`;
  }
  function gaps(g) {
    const typer = myTyper(g);
    const typed = typer !== null ? L.text.trim().split(/\s+/).filter(Boolean) : [];
    let html = '';
    for (let i = 0; i < g.lyr.n; i++) html += `<span class="ly-gap ${typed[i] ? 'filled' : ''}">${typed[i] ? esc(typed[i]) : ''}</span>`;
    if (typed.length > g.lyr.n) html += `<span class="ly-extra">${esc(typed.slice(g.lyr.n).join(' '))}</span>`;
    return html;
  }
  // Wer tippt gerade auf diesem Gerät? (Spieler am Zug in „answer“, Buzzer in „steal“)
  function myTyper(g) {
    if (g.phase === 'answer' && controls(g.turn)) return g.turn;
    if (g.phase === 'steal' && controls(g.buzzer)) return g.buzzer;
    return null;
  }

  function tries(g) {
    if (!g.tries.length) return '';
    return `<div class="ly-tries">${g.tries.map(t => {
      const P = g.players[t.p];
      return `<div class="ly-try ${t.ok ? 'ok' : 'bad'}" style="--pc:${esc(P.color)}"><span class="mark ${t.ok ? 'ok' : 'bad'}">${t.ok ? '✓' : '✗'}</span><b>${esc(P.name)}</b> ${t.text ? `“${esc(t.text)}”` : '<i>no answer</i>'}</div>`;
    }).join('')}</div>`;
  }

  // Angehalten: Grund für alle, Knöpfe für den Spieler am Zug und den Host
  function stuckHtml(g, why, pass) {
    const btns = mayAdvance(g.turn)
      ? `<button class="primary" data-act="ly-retry">Try again</button>${pass ? '<button class="ghost" data-act="ly-pass">Skip this turn</button>' : ''}`
      : waitNext(g.players[g.turn].name);
    return `<p class="ly-msg">${why}</p><div class="ly-result">${btns}</div>`;
  }

  function controlsHtml(g) {
    const A = g.players[g.turn];
    const typer = myTyper(g);
    const tk = `${g.songNo}|${g.step}|${g.phase}`;   // ohne Platznummer: Entfernen (#36) löscht keine halbe Antwort
    if (L.textKey !== tk) { L.textKey = tk; L.text = ''; }
    const input = (label) => `<div class="ly-answer">
        <input id="ly-answer" data-bind="ly-answer" value="${esc(L.text)}" placeholder="Type the missing ${g.lyr.n} words …" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send">
        <button class="primary" data-act="ly-submit">${label}</button>
      </div>`;
    if ((g.phase === 'listen' || g.phase === 'answer') && !controls(g.turn) && isAway(A)) return `<div class="ly-away">${awayNote(A)}</div>`;
    switch (g.phase) {
      case 'draw': return `<p class="ly-msg"><b>Who starts?</b> Drawing a player …</p>`;
      case 'load':
        if (g.loadFail) return stuckHtml(g, 'The lyrics server (lrclib.net) is not answering. Check the connection or switch off your ad blocker for this page.');
        return `<p class="ly-msg">Shuffling the next song for <b>${esc(A.name)}</b> …</p>`;
      case 'listen':
        if (g.stuck === 'youtube') return stuckHtml(g, `YouTube won't load for <b>${esc(A.name)}</b>. Often an ad blocker is the reason: switch it off for this page. No life lost.`, true);
        if (g.stuck) return stuckHtml(g, `The song didn't play for <b>${esc(A.name)}</b>. No life lost.`, true);
        return controls(g.turn)
          ? `<p class="ly-msg"><b>Your turn – listen closely.</b> The song stops right before a line.</p>`
          : `<p class="ly-msg"><b>${esc(A.name)}</b> is up. Listen along – if they miss it, you can buzz.</p>`;
      case 'answer':
        if (typer !== null) return `${input('Log in')}<div class="ly-row"><span class="muted small">Missing words: ${g.lyr.n} · up to the end of the line</span>${g.replays < 1 ? '<button class="ghost small" data-act="ly-replay">↺ Listen again (1×)</button>' : '<span class="muted small">Replay used</span>'}</div>`;
        return `<p class="ly-msg"><b>${esc(A.name)}</b> is completing the line … get ready to buzz.</p>`;
      case 'buzz': {
        const can = eligible(g).some(i => controls(i));
        return `${tries(g)}<p class="ly-msg">${can ? '<b>Know it? Hit the buzzer!</b>' : 'Waiting for someone to buzz …'}</p>`;
      }
      case 'steal': {
        const B = g.players[g.buzzer];
        return `${tries(g)}${typer !== null ? input('Steal it') : `<p class="ly-msg"><b>${esc(B.name)}</b> buzzed and is typing …</p>`}`;
      }
      case 'reveal': {
        const r = g.result;
        const txt = r.got === null ? 'Nobody got it – the card is gone.' : `${esc(g.players[r.got].name)} gets the card!`;
        const end = g.winner !== null && g.winner !== undefined;
        return `${tries(g)}<div class="ly-result">
          <p class="ly-verdict ${r.got === null ? 'bad' : 'ok'}">${txt}</p>
          ${mayAdvance(upNext(g)) ? `<button class="primary" data-act="ly-next">${end ? 'See the winner' : 'Next song'}</button>` : waitNext(g.players[upNext(g)].name)}
        </div>`;
      }
    }
    return '';
  }

  function buzzer(g) {
    const mine = alive(g).filter(i => controls(i));
    const can = g.phase === 'buzz' && eligible(g).some(i => controls(i));
    const pressed = g.phase === 'steal' && controls(g.buzzer);
    let note = '';
    if (can) note = 'Buzz now!';
    else if (pressed) note = 'You buzzed first';
    else if (!mine.length) note = g.players.some((P, i) => controls(i) && P.out) ? 'You\'re out' : '';
    else if (g.wrong.some(i => controls(i)) && ['buzz', 'steal'].includes(g.phase)) note = 'You had your try';
    else if (g.phase === 'steal') note = `${esc(g.players[g.buzzer].name)} was faster`;
    else if (['listen', 'answer'].includes(g.phase)) note = controls(g.turn) ? 'Your turn' : 'Opens if they miss';
    return `<div class="ly-buzz-col">
      <button class="ly-buzzer ${can ? 'live' : ''} ${pressed ? 'pressed' : ''}" ${can ? 'data-act="ly-buzz"' : 'disabled'} aria-label="Buzzer"><span>${pressed ? 'BUZZED' : 'BUZZ'}</span></button>
      <span class="ly-buzz-note">${note}</span>
    </div>`;
  }

  function front(g) {
    const A = g.players[g.turn];
    const who = g.phase === 'steal' ? g.players[g.buzzer] : A;
    const head = g.phase === 'steal' ? `${esc(who.name)} steals` : `${esc(A.name)}'s turn`;
    const draw = g.phase === 'draw';   // beim Auslosen noch nicht verraten, wer anfängt
    return `<section class="front ly-front" style="--pc:${draw ? 'var(--accent)' : esc(who.color)}">
      <div class="front-head">
        <div class="fh-who">${draw ? 'Who starts?' : faceHtml(who) + head}</div>
        <div class="ly-head-r">
          <span class="muted small">${who.cards.length}/${g.target} cards · ${who.lives} ${who.lives === 1 ? 'life' : 'lives'}</span>
          <button class="ghost small ly-log-btn ${L.logOpen ? 'on' : ''}" data-act="ly-log">Log</button>
          ${L.logOpen ? `<div class="ly-log">${g.log.map(l => `<p>${esc(l)}</p>`).join('') || '<p class="muted">Nothing yet.</p>'}</div>` : ''}
        </div>
      </div>
      ${YTP.failed && !g.stuck && g.phase !== 'load' && g.phase !== 'draw' ? '<p class="ly-warn-bar">YouTube won\'t load on this device. Switch off your ad blocker for this page.</p>' : ''}
      ${L.blocked && ['listen', 'answer', 'reveal'].includes(g.phase) ? '<p class="ly-warn-bar">▶ No sound? Tap the TV screen once.</p>' : ''}
      <div class="ly-main">
        <div class="ly-card-col">${g.phase === 'reveal' ? faceCard(g.result.cardId, 'ly-reveal-card') : ''}</div>
        <div class="ly-mid">${stage(g)}<div class="ly-foot">${controlsHtml(g)}</div></div>
        ${buzzer(g)}
      </div>
    </section>`;
  }

  function view(g) {
    turnSpin(g, `${g.turn}|${g.songNo}`);
    sfx(g);
    return `<main class="game ly">
      ${table(g)}
      ${front(g)}
    </main>`;
  }

  function overView(g) {
    const has = g.winner !== null && g.winner !== undefined;
    const W = has ? g.players[g.winner] : null;
    const title = has ? `${W.name} wins!` : 'Game over';
    const sub = !has ? 'The deck is empty.' : W.cards.length >= g.target ? `${W.cards.length} lines completed – respect.` : 'Last one standing.';
    const ranking = g.players.map((P, i) => ({ P, i })).sort((a, b) => (a.i === g.winner ? -1 : b.i === g.winner ? 1 : 0) || b.P.cards.length - a.P.cards.length || b.P.lives - a.P.lives);
    return `<main class="over">
      <div class="over-head">${vinylSvg(110, true)}<div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div>
      <section class="ranking">
        ${ranking.map(({ P, i }, r) => `<article class="rank ${has && i === g.winner ? 'win' : ''}" style="--pc:${esc(P.color)}">
          <div class="rank-side">
            <span class="rank-n">${r + 1}.</span>
            ${faceHtml(P, 'rank-av')}
            <div class="rank-txt"><b>${esc(P.name)}</b><span class="muted small">${P.cards.length} cards · ${P.out ? 'out' : `<span class="hearts">${hearts(P, g.lives)}</span>`}</span></div>
          </div>
          <div class="mini-cards">${P.cards.map(id => faceCard(id)).join('') || '<span class="muted small">no cards</span>'}</div>
        </article>`).join('')}
      </section>
      <div class="over-actions">${NET.role === 'guest'
        ? `<p class="muted">The host can start a new round.</p>`
        : `<button class="primary big" data-act="again">Play again</button><button class="ghost" data-act="to-setup">Back to the room</button>`}</div>
    </main>`;
  }

  // ---------- Startbildschirm, Warteraum, Einstellungen ----------
  const LOCALHOST_HINT = () => location.hostname === '127.0.0.1'
    ? `<p class="ly-host-hint">YouTube blocks music videos on <b>127.0.0.1</b>. Open <a href="${esc(location.href.replace('127.0.0.1', 'localhost'))}">localhost</a> or the live site to play Lyrics.</p>`
    : '';

  function homeMain() {
    return `<h1><span>The song stops.</span> <span>You finish the line.</span></h1>
      <p class="home-lead">Hear the hook, then type the missing words. Miss it and everyone else can buzz in and steal your card. First to ${settings().target} cards wins, or the last one standing.</p>
      ${LOCALHOST_HINT()}`;
  }

  function rulesHtml() {
    const ly = settings();
    return `<div class="rules-body">
      <p><b>Goal:</b> Collect ${ly.target} cards – or be the last one with lives left. Everyone starts with ${ly.lives} lives.</p>
      <p><b>Your turn:</b> A song plays and stops right before a line. You see the last words that were sung and one gap per missing word (3–6 words, up to the end of the line). You have ${ANSWER_MS / 1000} seconds and may listen once more.</p>
      <p><b>Right:</b> you get the card. <b>Wrong or too slow:</b> you lose a life, and everyone else has ${BUZZ_MS / 1000} seconds to buzz. The first to buzz gets ${STEAL_MS / 1000} seconds to answer – right steals the card, wrong costs a life and the others can buzz again. Nobody knows it? The card is gone.</p>
      <p><b>Checking:</b> capitals, punctuation and apostrophes don't matter, small typos in longer words are fine, “gonna” = “going to”. Every missing word has to be there.</p>
      <p><b>Out:</b> at 0 lives you're out and watch the rest. Online only – everyone plays on their own phone or laptop.</p>
    </div>`;
  }

  function summary() {
    const ly = settings();
    return `Lyrics · ${ly.target} cards to win · ${ly.lives} lives · ${ly.from}–${ly.to} · ${DECKS[ly.market]}`;
  }

  function settingsModal() {
    const ly = settings();
    const yr = yearsOf(ly.market), years = [];
    for (let y = yr.from; y <= yr.to; y++) years.push(y);
    const yearOpts = sel => years.map(y => `<option value="${y}" ${y === sel ? 'selected' : ''}>${y}</option>`).join('');
    return `<div class="modal-back ${anim()}" data-act="modal-close"></div>
    <div class="modal rmodal ${anim()}" role="dialog" aria-label="Room settings">
      <div class="set-head"><h3>Lyrics · room settings</h3><button class="icon ghost" data-act="modal-close" aria-label="Close">✕</button></div>
      <label class="lbl">Deck</label>
      <div class="seg">${Object.keys(DECKS).map(m => `<button class="${ly.market === m ? 'sel' : ''}" data-act="ly-market" data-v="${m}">${DECKS[m]}</button>`).join('')}</div>
      <div class="opts">
        <label class="lbl">Cards to win <select data-bind="ly-target">${[3, 5, 7, 10, 12, 15].map(n => `<option ${n === ly.target ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="lbl">Lives <select data-bind="ly-lives">${[1, 2, 3, 4, 5].map(n => `<option ${n === ly.lives ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="lbl">From <select data-bind="ly-from">${yearOpts(ly.from)}</select></label>
        <label class="lbl">To <select data-bind="ly-to">${yearOpts(ly.to)}</select></label>
      </div>
      <p class="deck-info">${esc(DECK_INFO[ly.market])} <b>${pool(ly).length} songs</b> with lyrics in this deck with these settings.</p>
      <div class="modal-btns"><button class="primary" data-act="modal-close">Done</button></div>
    </div>`;
  }

  // Aktionen (werden in app.js in ACTIONS eingehängt)
  const actions = {
    'set-mode'(el) { S.settings.mode = el.dataset.v === 'lyrics' ? 'lyrics' : 'timeline'; },
    'ly-market'(el) {
      const ly = settings();
      if (!DECKS[el.dataset.v] || ly.market === el.dataset.v) return;
      ly.market = el.dataset.v; ly.customYears = false; Object.assign(ly, yearsOf(ly.market));
    },
    'ly-submit'() { const g = S.game; if (g && myTyper(g) !== null) game('ly-submit', { text: L.text }); },
    'ly-buzz'() { game('ly-buzz'); },
    'ly-replay'() { game('ly-replay'); },
    'ly-next'() { game('ly-next'); },
    'ly-retry'() { game('ly-retry'); },
    'ly-pass'() { game('ly-pass'); },
    'ly-log'() { L.logOpen = !L.logOpen; },
  };
  function input(bind, el) {
    if (bind !== 'ly-answer') return false;
    L.text = el.value;
    const g = S.game, line = document.getElementById('ly-line');
    if (g && g.lyr && line && g.phase !== 'reveal') line.innerHTML = gaps(g);   // Wörter erscheinen live in den Lücken
    return true;
  }
  function change(bind, el) {
    const ly = settings();
    if (bind === 'ly-target') ly.target = +el.value;
    else if (bind === 'ly-lives') ly.lives = +el.value;
    else if (bind === 'ly-from') { ly.from = Math.min(+el.value, ly.to); ly.customYears = true; }
    else if (bind === 'ly-to') { ly.to = Math.max(+el.value, ly.from); ly.customYears = true; }
    else return false;
    return true;
  }
  // Host lädt die Seite neu, während eine Karte vorbereitet wurde
  function resume() {
    const g = S.game;
    if (g && g.mode === 'lyrics' && S.screen === 'game' && NET.role !== 'guest' && g.phase === 'load') loadCard();
  }

  return {
    DECKS, isLyrics, settings, idleTv, start, run, remove, publicGame, keyOf, view, overView, after, stopClip, setVolume, duck,
    homeMain, rulesHtml, summary, settingsModal, actions, input, change, resume, correct, count: () => Object.keys(SYNC).length,
  };
})();
