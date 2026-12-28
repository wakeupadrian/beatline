// Prüft alles, was über den Raum hereinkommt, bevor das Spiel es benutzt. Übernommen werden nur bekannte Felder
// im erwarteten Format; passt etwas Wichtiges nicht, gilt die ganze Nachricht als ungültig (null).
// Neue Felder in S.game oder S.settings, die Gäste brauchen, müssen hier eingetragen werden.
'use strict';

window.GUARD = (() => {
  class Bad extends Error {}
  const need = ok => { if (!ok) throw new Bad('Ungültiger Spielstand'); };

  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  const isInt = (v, lo = 0, hi = 1e6) => Number.isInteger(v) && v >= lo && v <= hi;
  const int = (v, lo, hi, def = 0) => (isInt(v, lo, hi) ? v : def);
  const mustInt = (v, lo, hi) => { need(isInt(v, lo, hi)); return v; };
  const num = (v, lo, hi, def = 0) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
  const list = (v, max, fn) => { need(Array.isArray(v) && v.length <= max); return v.map(fn); };
  const strs = (v, max) => (Array.isArray(v) ? v.slice(0, max).map(x => str(x, 500)) : []);
  const oneOf = (v, all, def = null) => (all.includes(v) ? v : def);
  const cid = v => (typeof v === 'string' && /^[a-z0-9]{12}$/.test(v) ? v : null);
  const color = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#c9452b');
  // Adressen von Apple: keine Anführungszeichen, Klammern oder Leerzeichen, weil Cover auch in CSS url() stehen
  const appleUrl = v => (typeof v === 'string' && v.length < 600 && /^https:\/\/(?:[\w-]+\.)+(?:apple|mzstatic)\.com\/[\w\-./%~?&=+,:@!]*$/i.test(v) ? v : null);

  const person = p => { need(isObj(p)); return { name: str(p.name, 40), avatar: cleanAvatar(p.avatar) }; };

  function settings(st) {
    need(isObj(st));
    const out = {
      teams: !!st.teams, target: int(st.target, 1, 100, 10), market: oneOf(st.market, Object.keys(MARKETS), 'ALL'),
      from: int(st.from, 1900, 2100, MIN_YEAR), to: int(st.to, 1900, 2100, MAX_YEAR),
      teamCount: int(st.teamCount, 2, TEAMS.length, 2),
      players: list(st.players, ROOM_SEATS, p => ({ ...person(p), team: isInt(p.team, 0, TEAMS.length - 1) ? p.team : undefined, cid: cid(p.cid) })),
    };
    if (st.difficulty === 'month') out.difficulty = 'month';
    if (st.mode === 'lyrics') out.mode = 'lyrics';
    if (isObj(st.ly)) {
      out.ly = { market: oneOf(st.ly.market, Object.keys(LYR.DECKS), 'US'), target: int(st.ly.target, 3, 100, 10), lives: int(st.ly.lives, 1, 20, 3),
        from: int(st.ly.from, 1900, 2100, MIN_YEAR), to: int(st.ly.to, 1900, 2100, MAX_YEAR) };
      if (st.ly.customYears) out.ly.customYears = true;
    }
    return out;
  }

  const song = s => {
    need(Array.isArray(s) && isInt(s[0], 1000, 3000) && typeof s[1] === 'string' && typeof s[2] === 'string');
    return [s[0], str(s[1], 300), str(s[2], 300), str(s[3], 4), int(s[4], 0, 12), isInt(s[5], 1, 1e12) ? s[5] : undefined];
  };

  function game(g) {
    need(isObj(g));
    const lyrics = g.mode === 'lyrics';
    const songs = {};
    need(isObj(g.songs));
    const ids = Object.keys(g.songs);
    need(ids.length <= 5000);
    ids.forEach(id => { need(/^\d{1,6}$/.test(id)); songs[id] = song(g.songs[id]); });
    const cardId = v => { need(isInt(v) && (Object.hasOwn(songs, v) || !!SONGS[v])); return v; };
    const cards = v => list(v, 5000, cardId);

    need(Array.isArray(g.players) && g.players.length >= 1 && g.players.length <= ROOM_SEATS);
    const last = g.players.length - 1;
    const seat = v => mustInt(v, 0, last);
    const seatOrNull = v => (v === null || v === undefined ? null : seat(v));
    const token = c => { need(isObj(c)); return { p: seat(c.p), slot: mustInt(c.slot, 0, 5000) }; };

    const out = {
      songs, turn: seat(g.turn), startPlayer: seat(g.startPlayer), winner: seatOrNull(g.winner),
      target: mustInt(g.target, 1, 100), deck: mustInt(g.deck), discard: [], log: strs(g.log, 60),
      drawId: str(g.drawId, 20), timerEnd: 0, timerLeft: num(g.timerLeft, 0, 300000), gone: int(g.gone, 0, 1000),
    };
    const base = P => ({
      ...person(P), color: color(P.color), members: str(P.members, 500), cid: cid(P.cid),
    });

    if (lyrics) {
      out.mode = 'lyrics';
      out.phase = oneOf(g.phase, ['draw', 'load', 'listen', 'answer', 'buzz', 'steal', 'reveal']);
      need(out.phase);
      out.lives = mustInt(g.lives, 1, 20);
      out.players = g.players.map(P => ({ ...base(P), lives: mustInt(P.lives, 0, 20), cards: cards(P.cards), out: !!P.out }));
      ['songNo', 'step', 'replays', 'playSeq'].forEach(k => { out[k] = mustInt(g[k]); });
      out.market = oneOf(g.market, Object.keys(LYR.DECKS), 'US');
      out.loadFail = !!g.loadFail; out.stuck = oneOf(g.stuck, ['youtube', 'silent']);
      out.listenEnd = 0;
      out.tries = list(g.tries, 50, t => { need(isObj(t)); return { p: seat(t.p), text: str(t.text), ok: !!t.ok }; });
      out.wrong = list(g.wrong, ROOM_SEATS, seat);
      out.buzzer = seatOrNull(g.buzzer);
      const playing = !['draw', 'load'].includes(out.phase), rv = out.phase === 'reveal';
      out.clip = null; out.lyr = null; out.result = null; out.current = -1;
      if (playing) {
        const c = g.clip, l = g.lyr;
        need(isObj(c) && /^[\w-]{11}$/.test(str(c.yt)) && [c.start, c.stop, c.cont].every(x => Number.isFinite(x) && x >= 0 && x < 36000));
        need(isObj(l));
        out.clip = { yt: c.yt, start: c.start, stop: c.stop, cont: c.cont };
        out.lyr = { prev: str(l.prev, 500), n: mustInt(l.n, 1, 30) };
        if (rv) { out.lyr.sol = str(l.sol, 500); out.lyr.rest = str(l.rest, 500); }
      }
      if (out.phase === 'steal') need(out.buzzer !== null);
      if (rv) {
        need(isObj(g.result));
        out.current = cardId(g.current);
        out.result = { got: seatOrNull(g.result.got), cardId: cardId(g.result.cardId) };
      }
      return out;
    }

    out.phase = oneOf(g.phase, ['draw', 'start', 'start-result', 'place', 'tokens', 'result']);
    need(out.phase);
    const hidden = HIDDEN.includes(out.phase);
    out.teams = !!g.teams; out.months = !!g.months;
    out.startDone = mustInt(g.startDone, 0, ROOM_SEATS); out.round = mustInt(g.round);
    out.players = g.players.map(P => {
      const x = { ...base(P), tokens: mustInt(P.tokens, 0, 10000), timeline: cards(P.timeline), start: null };
      if (Array.isArray(P.crew)) { x.crew = list(P.crew, ROOM_SEATS, person); x.cids = list(P.cids, ROOM_SEATS, cid); }
      return x;
    });
    out.slot = g.slot === null || g.slot === undefined ? null : mustInt(g.slot, 0, 5000);
    out.challenges = list(g.challenges, ROOM_SEATS, token);
    out.passed = list(g.passed || [], ROOM_SEATS, seat);
    out.current = g.current === null ? null : hidden || g.current === -1 ? -1 : cardId(g.current);
    out.trackState = hidden ? oneOf(g.trackState, ['loading', 'ok', 'none'], 'none') : null;
    out.trackUrl = hidden ? appleUrl(g.trackUrl) : null;
    if (out.trackState === 'ok' && !out.trackUrl) out.trackState = 'none';
    out.curCover = hidden ? null : appleUrl(g.curCover);
    out.guess = isObj(g.guess) ? { t: str(g.guess.t), a: str(g.guess.a) } : null;
    out.check = isObj(g.check) ? { title: !!g.check.title, artist: !!g.check.artist, ok: !!g.check.ok } : null;
    out.result = null;
    if (out.phase === 'result' || out.phase === 'start-result') {
      const r = g.result;
      need(isObj(r) && out.guess && out.check);
      out.result = { lines: strs(r.lines, 20), cardId: cardId(r.cardId) };
      if (out.phase === 'start-result') out.result.start = true;
      else {
        Object.assign(out.result, {
          gotCard: seatOrNull(r.gotCard), thief: seatOrNull(r.thief), snap: cards(r.snap), activeOk: !!r.activeOk,
          slot: mustInt(r.slot, 0, 5000), correctSlot: mustInt(r.correctSlot, 0, 5000), challenges: list(r.challenges, ROOM_SEATS, token),
        });
      }
    }
    return out;
  }

  const safe = fn => v => { try { return fn(v); } catch (e) { if (!(e instanceof Bad)) console.error(e); return null; } };
  const cids = v => (Array.isArray(v) ? v.slice(0, 200).map(cid).filter(Boolean) : []);

  return {
    // Gast: Stand vom Host
    state: safe(msg => {
      need(isObj(msg));
      if (msg.closed === true) return { closed: true };
      const n = msg.notice, st = msg.S;
      need(isObj(st));
      const out = {
        kicked: cids(msg.kicked), away: cids(msg.away),
        notice: isObj(n) && cid(n.cid) ? { cid: n.cid, msg: str(n.msg), n: int(n.n) } : null,
        S: { screen: oneOf(st.screen, ['room', 'game', 'over'], 'room'), settings: settings(st.settings), game: st.game ? game(st.game) : null },
      };
      need(out.S.game || out.S.screen === 'room');
      return out;
    }),
    // Host: Zug eines Gasts
    action: safe(m => {
      need(isObj(m) && cid(m.cid) && typeof m.act === 'string');
      const d = isObj(m.data) ? m.data : {}, data = { key: str(d.key, 80) };
      ['t', 'a', 'text'].forEach(k => { if (k in d) data[k] = str(d[k]); });
      ['i', 'p'].forEach(k => { if (isInt(d[k], 0, 5000)) data[k] = d[k]; });
      if ('on' in d) data.on = !!d.on;
      return { cid: m.cid, act: str(m.act, 20), data };
    }),
    // Host: Gast meldet sich an oder ab
    guest: safe(m => {
      need(isObj(m) && cid(m.cid));
      return { cid: m.cid, sid: str(m.sid, 12), name: str(m.name, 40), avatar: cleanAvatar(m.avatar), team: isInt(m.team, 0, 9) ? m.team : undefined, left: !!m.left };
    }),
  };
})();
