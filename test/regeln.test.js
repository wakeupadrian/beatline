// Spielregeln: Legen, Token, Diebstahl, Reihenfolge, Sieg, Teams – und was Gäste sehen dürfen
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./laden.js');

// Eigene Karten mit bekannten Jahren, hinten an SONGS gehängt
function setup(settings = {}, players = 3) {
  const { ctx, run } = load();
  const SONGS = run('SONGS'), S = run('S'), runGame = run('runGame'), phaseKey = run('phaseKey');
  const add = (y, m = 1) => SONGS.push([y, 'Queen', `Testsong ${y}`, 'B', m, undefined]) - 1;
  Object.assign(S.settings, { mode: 'timeline', market: 'ALL', target: 10, teams: false, from: 1950, to: 2100 }, settings);
  if (!settings.players) S.settings.players = Array.from({ length: players }, (_, i) => ({ name: 'P' + i, avatar: null }));
  const act = (a, d = {}, from) => runGame(a, { ...d, key: phaseKey(S.game) }, from);
  return { ctx, run, S, add, act };
}
const WRONG = { t: 'falsch', a: 'falsch' };

// Bringt das Spiel direkt in die Lege-Phase: Spieler 0 ist dran, hat `mine` liegen und bekommt die Karte `y`
function atPlace(mine, y, settings) {
  const T = setup(settings);
  T.run('startGame()');
  const g = T.S.game;
  g.startPlayer = g.turn = 0;
  g.players.forEach((P, i) => { P.timeline = i ? [T.add(1960)] : mine.map(x => (Array.isArray(x) ? T.add(...x) : T.add(x))); });
  g.current = Array.isArray(y) ? T.add(...y) : T.add(y);
  g.phase = 'place'; g.slot = null; g.startDone = g.players.length;
  const years = p => g.players[p].timeline.map(T.run('year'));
  return { ...T, g, years };
}

test('Start: jeder hat 1 Token und eine verdeckte Startkarte, dann reihum', () => {
  const { run, S, act } = setup();
  run('startGame()');
  const g = S.game;
  assert.equal(S.screen, 'game');
  assert.equal(g.phase, 'draw');
  assert.ok(g.players.every(P => P.tokens === 1 && P.timeline.length === 0 && P.start !== null));
  run('endDraw()');
  const seen = [];
  for (let i = 0; i < 3; i++) {
    assert.equal(g.phase, 'start');
    seen.push(g.turn);
    act('login-start', WRONG);
    assert.equal(g.phase, 'start-result');
    act('next-start');
  }
  assert.equal(new Set(seen).size, 3, 'jeder war einmal dran');
  assert.equal(g.phase, 'place');
  assert.equal(g.turn, g.startPlayer);
  assert.ok(g.players.every(P => P.timeline.length === 1));
});

test('Startkarte: Titel und Interpret richtig gibt 1 Token', () => {
  const { run, S, act } = setup();
  run('startGame(); endDraw()');
  const g = S.game, c = run('card')(g.current), p = g.turn;
  act('login-start', { t: c.t, a: c.a });
  assert.equal(g.players[p].tokens, 2);
});

test('richtig gelegt: Karte bleibt an ihrer Stelle', () => {
  const { g, act, years } = atPlace([1980, 2000], 1990);
  g.players.forEach(P => { P.tokens = 0; });   // niemand kann Token legen, also wird sofort aufgedeckt
  act('slot', { i: 1 }); act('login', WRONG);
  assert.equal(g.phase, 'result');
  assert.deepEqual(years(0), [1980, 1990, 2000]);
  assert.equal(g.players[0].tokens, 0);
});

test('falsch gelegt: Karte kommt auf den Ablagestapel', () => {
  const { g, act, years } = atPlace([1980, 2000], 1990);
  g.players.forEach(P => { P.tokens = 0; });
  act('slot', { i: 0 }); act('login', WRONG);
  assert.deepEqual(years(0), [1980, 2000]);
  assert.equal(g.discard.at(-1), g.current);
  assert.equal(g.result.gotCard, null);
});

test('Titel und Interpret richtig gibt 1 Token, auch wenn die Position falsch ist', () => {
  const { g, act } = atPlace([1980, 2000], 1990);
  g.players[1].tokens = g.players[2].tokens = 0;
  act('slot', { i: 0 }); act('login', { t: 'Testsong 1990', a: 'Queen' });
  assert.equal(g.players[0].tokens, 2);
});

test('gleiches Jahr darf davor oder dahinter', () => {
  for (const i of [0, 1]) {
    const { g, act } = atPlace([1990], 1990);
    g.players.forEach(P => { P.tokens = 0; });
    act('slot', { i }); act('login', WRONG);
    assert.equal(g.result.activeOk, true, `Lücke ${i}`);
  }
});

test('Month/Year: der Monat zählt, nur gleicher Monat darf auf beide Seiten', () => {
  const place = (month, i) => {
    const { g, act } = atPlace([[1990, 5]], [1990, month], { difficulty: 'month' });
    g.players.forEach(P => { P.tokens = 0; });
    act('slot', { i }); act('login', WRONG);
    return g.result.activeOk;
  };
  assert.deepEqual([place(3, 0), place(3, 1)], [true, false]);
  assert.deepEqual([place(8, 0), place(8, 1)], [false, true]);
  assert.deepEqual([place(5, 0), place(5, 1)], [true, true]);
});

test('Month/Year: Songs ohne Monat sind nicht im Stapel', () => {
  const { run, S } = setup({ difficulty: 'month', market: 'DE', target: 3 });
  run('startGame()');
  assert.ok(S.game.deck.length > 0 && S.game.deck.every(id => run('SONGS')[id][4] > 0));
});

test('ohne gelegte Karte kein Einloggen', () => {
  const { g, act } = atPlace([1980], 1990);
  assert.ok(act('login', WRONG));
  assert.equal(g.phase, 'place');
});

test('Token richtig, Karte falsch: der Token-Besitzer bekommt die Karte', () => {
  const { g, act, years } = atPlace([1980, 2000], 1990);
  act('slot', { i: 0 }); act('login', WRONG);
  assert.equal(g.phase, 'tokens');
  act('token', { p: 1, i: 1 });
  act('pass', { p: 2, on: true });
  assert.equal(g.phase, 'result', 'alle haben entschieden, also wird sofort aufgedeckt');
  assert.deepEqual(years(1), [1960, 1990]);
  assert.deepEqual(years(0), [1980, 2000]);
  assert.equal(g.players[1].tokens, 0);
  assert.equal(g.players[2].tokens, 1);
});

test('gelegte Token sind weg, auch wenn die Karte richtig lag', () => {
  const { g, act, years } = atPlace([1980, 2000], 1990);
  act('slot', { i: 1 }); act('login', WRONG);
  act('token', { p: 1, i: 0 }); act('token', { p: 2, i: 2 });
  assert.deepEqual(years(0), [1980, 1990, 2000]);
  assert.deepEqual([...g.players].map(P => P.tokens), [1, 0, 0]);
});

test('Token-Regeln: eine Lücke pro Token, nicht auf die Karte, zurücknehmen geht', () => {
  const { g, act } = atPlace([1980, 2000], 1990);
  act('slot', { i: 0 }); act('login', WRONG);
  assert.ok(act('token', { p: 1, i: 0 }), 'dort liegt schon die Karte');
  act('token', { p: 1, i: 1 });
  assert.ok(act('token', { p: 2, i: 1 }), 'Lücke schon belegt');
  assert.equal(g.players[2].tokens, 1);
  act('withdraw', { p: 1 });
  assert.equal(g.players[1].tokens, 1);
  assert.equal(g.challenges.length, 0);
  act('token', { p: 0, i: 2 });
  assert.equal(g.challenges.length, 0, 'wer dran ist, legt keinen Token');
});

test('Token nach Ablauf der Zeit zählt nicht', () => {
  const { g, act } = atPlace([1980, 2000], 1990);
  act('slot', { i: 0 }); act('login', WRONG);
  g.timerEnd = Date.now() - 1000;
  assert.ok(act('token', { p: 1, i: 1 }));
  assert.equal(g.players[1].tokens, 1);
});

test('veralteter Zug wird ignoriert', () => {
  const { run, g } = atPlace([1980], 1990);
  run('runGame')('slot', { i: 0, key: 'alt' });
  assert.equal(g.slot, null);
});

test('Sieg: wer genug und die meisten Karten hat, danach Endstand', () => {
  const { S, g, act } = atPlace([1980, 2000], 1990, { target: 3 });
  g.players.forEach(P => { P.tokens = 0; });
  act('slot', { i: 1 }); act('login', WRONG);
  assert.equal(g.players[0].timeline.length, 3);
  // Ob die Runde noch zu Ende gespielt wird, ist hier egal: Die anderen holen Spieler 0 mit ihrer einen Karte nicht mehr ein
  act('next');
  for (let n = 0; S.screen === 'game' && n < 2; n++) { act('slot', { i: 0 }); act('login', WRONG); act('next'); }
  assert.equal(S.screen, 'over');
  assert.equal(g.winner, 0);
});

// Spielt den Zug von Spieler `g.turn` mit einer Karte, die richtig (hinter 1960) oder falsch gelegt wird
function playTurn({ g, act, add }, right) {
  g.current = add(2001);
  act('slot', { i: right ? g.players[g.turn].timeline.length : 0 });
  act('login', WRONG);
  act('next');
}

test('Finale: die Runde wird zu Ende gespielt, die meisten Karten gewinnen (#35)', () => {
  const T = atPlace([1980, 2000], 1990, { target: 3 }), { S, g } = T;
  g.players.forEach(P => { P.tokens = 0; });
  g.players[1].timeline = [1960, 1970, 1980].map(y => T.add(y));   // Spieler 1 ist schon einen weiter
  playTurn(T, true);
  assert.equal(S.screen, 'game', 'Spieler 0 hat genug Karten, die anderen sind noch dran');
  assert.equal(g.turn, 1);
  playTurn(T, true);
  assert.equal(S.screen, 'game');
  playTurn(T, false);
  assert.equal(S.screen, 'over');
  assert.equal(g.winner, 1);
});

test('Finale: bei Gleichstand folgt eine ganze weitere Runde (#35)', () => {
  const T = atPlace([1980, 2000], 1990, { target: 3 }), { S, g } = T;
  g.players.forEach(P => { P.tokens = 0; });
  g.players[1].timeline = [1960, 1970].map(y => T.add(y));
  for (const right of [true, true, false]) playTurn(T, right);
  assert.equal(S.screen, 'game', '3 zu 3');
  assert.equal(g.turn, 0);
  for (const right of [false, true, false]) { assert.equal(S.screen, 'game'); playTurn(T, right); }
  assert.equal(S.screen, 'over');
  assert.equal(g.winner, 1);
});

test('Teams: ein gemeinsamer Zeitstrahl pro Team, mindestens zwei Teams', () => {
  const players = [0, 1, 0, 1].map((team, i) => ({ name: 'P' + i, avatar: null, team, cid: 'c' + i }));
  const A = setup({ teams: true, teamCount: 2, players });
  A.run('startGame()');
  assert.equal(A.S.game.players.length, 2);
  assert.deepEqual([...A.S.game.players[0].cids], ['c0', 'c2']);
  const B = setup({ teams: true, teamCount: 2, players: players.map(p => ({ ...p, team: 0 })) });
  B.run('startGame()');
  assert.equal(B.S.game, null);
});

test('Gäste sehen die verdeckte Karte und den Stapel nicht', () => {
  const { run, g, act } = atPlace([1980, 2000], 1990);
  const hidden = run('publicState()').game;
  assert.equal(hidden.current, -1);
  assert.equal(typeof hidden.deck, 'number');
  assert.ok(!(g.current in hidden.songs));
  assert.ok(!JSON.stringify(hidden).includes('Testsong 1990'));
  g.players.forEach(P => { P.tokens = 0; });
  act('slot', { i: 1 }); act('login', WRONG);
  assert.equal(run('publicState()').game.current, g.current);
});

test('200 Zufallspartien: keine Karte verschwindet, Zeitstrahlen bleiben sortiert', () => {
  const T = setup({ target: 5 }, 4);
  let seed = 1;   // fester Zufall: jeder Lauf spielt dieselben Partien
  const next = () => (seed = (seed * 48271) % 2147483647);
  const rnd = n => next() % n;
  T.run('Math').random = () => next() / 2147483647;
  for (let round = 0; round < 200; round++) {
    T.S.screen = 'room';
    T.run('startGame(); endDraw()');
    const g = T.S.game, when = T.run('when');
    const cards = () => [...g.deck, ...g.discard, ...g.players.flatMap(P => P.timeline),
      ...g.players.map(P => P.start).filter(id => !g.players.some(P => P.timeline.includes(id))),
      ...(['place', 'tokens'].includes(g.phase) ? [g.current] : [])].sort((a, b) => a - b);
    const all = cards();
    for (let n = 0; T.S.screen === 'game'; n++) {
      assert.ok(n < 5000, 'Partie endet nie');
      const c = T.run('card')(g.current), guess = rnd(3) ? WRONG : { t: c.t, a: c.a };
      if (g.phase === 'start') T.act('login-start', guess);
      else if (g.phase === 'start-result') T.act('next-start');
      else if (g.phase === 'place') { T.act('slot', { i: rnd(g.players[g.turn].timeline.length + 1) }); T.act('login', guess); }
      else if (g.phase === 'tokens') {
        const p = rnd(4);
        if (rnd(2)) T.act('token', { p, i: rnd(g.players[g.turn].timeline.length + 1) });
        else T.act('pass', { p, on: true });
        if (g.phase === 'tokens' && !rnd(6)) T.run('reveal()');   // Zeit abgelaufen
      } else if (g.phase === 'result') T.act('next');
      assert.deepEqual(cards(), all, `Karten in Phase ${g.phase}`);
      for (const P of g.players) {
        assert.ok(P.tokens >= 0, 'Token unter 0');
        for (let i = 1; i < P.timeline.length; i++) assert.ok(when(P.timeline[i - 1]) <= when(P.timeline[i]), 'Zeitstrahl unsortiert');
      }
    }
    assert.ok(g.players[g.winner].timeline.length >= 5);
  }
});

// ---------- Lyrics-Modus ----------
function lyrics(players = 3) {
  const T = setup({ mode: 'lyrics', ly: { market: 'US', target: 3, lives: 2 } }, players);
  T.run('startGame()');
  const g = T.S.game;
  const card = phase => Object.assign(g, {
    phase, current: g.deck.pop(), clip: { yt: 'x', start: 1, stop: 2, cont: 3 }, lyr: { prev: 'davor', n: 2, sol: 'hello world', rest: '' },
    tries: [], wrong: [], buzzer: null, timerEnd: Date.now() + 9999,
  });
  g.turn = 0;
  card('answer');
  return { ...T, g, card };
}

test('Lyrics: richtig ergänzt gibt die Karte', () => {
  const { g, act } = lyrics();
  act('ly-submit', { text: 'Hello World' });
  assert.equal(g.phase, 'reveal');
  assert.equal(g.players[0].cards.length, 1);
  assert.equal(g.players[0].lives, 2);
});

test('Lyrics: falsch kostet ein Leben, dann dürfen die anderen buzzern', () => {
  const { g, act, run } = lyrics();
  // Jeder Spieler sitzt an einem eigenen Gerät, dieses hier gehört Spieler 0
  run('NET').host('ABCDE', 'P0');
  g.players.forEach((P, i) => { P.cid = i ? 'c' + i : run('NET.cid'); });
  act('ly-submit', { text: 'falsch' }, run('NET.cid'));
  assert.equal(g.players[0].lives, 1);
  assert.equal(g.phase, 'buzz');
  act('ly-buzz', {}, run('NET.cid'));
  assert.equal(g.phase, 'buzz', 'wer falsch lag, darf nicht buzzern');
  act('ly-buzz', {}, 'c2');
  assert.equal(g.buzzer, 2);
  act('ly-submit', { text: 'hello world' }, 'c1');
  assert.equal(g.phase, 'steal', 'nur wer gebuzzert hat, darf antworten');
  act('ly-submit', { text: 'hello world' }, 'c2');
  assert.equal(g.players[2].cards.length, 1);
});

test('Lyrics: ohne Leben raus, der Letzte gewinnt', () => {
  const { g, act } = lyrics(2);
  g.players[0].lives = 1;
  act('ly-submit', { text: 'falsch' });
  assert.equal(g.players[0].out, true);
  assert.equal(g.winner, 1);
});

test('Lyrics: Gäste sehen Lösung und Song erst beim Aufdecken', () => {
  const { g, act, run } = lyrics();
  const pub = run('publicState()').game;
  assert.equal(pub.current, -1);
  assert.equal(pub.lyr.sol, undefined);
  act('ly-submit', { text: 'hello world' });
  assert.equal(run('publicState()').game.lyr.sol, 'hello world');
  assert.equal(run('publicState()').game.current, g.current);
});
