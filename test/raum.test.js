// Daten aus dem Raum: Gäste übernehmen nur bekannte Felder im richtigen Format, und die Seite lässt nur eigene Scripts zu
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { load, read } = require('./laden.js');

const plain = v => JSON.parse(JSON.stringify(v));
const MARK = '"><b data-test>\'';

// Spielt die wichtigsten Phasen beider Modi durch und sammelt, was der Host verschickt
function states(run) {
  run(`states = []; snap = name => states.push([name, JSON.parse(JSON.stringify({ S: publicState(), notice: null, kicked: [], away: [] }))]);
    S.settings.players = ['Ann', 'Ben', 'Cat'].map((n, i) => ({ name: n, avatar: null, cid: 'abcdefghijk' + i }));
    S.screen = 'room'; snap('Warteraum'); startGame(); snap('Auslosen'); endDraw(); snap('Startkarte');
    loginStart({ t: 'x', a: 'y' }); snap('Startkarte aufgedeckt');
    while (S.game.phase !== 'place') { nextAfterStart(); if (S.game.phase === 'start') loginStart({ t: 'x', a: 'y' }); }
    snap('Legen'); S.game.slot = 0; loginPlace({ t: 'x', a: 'y' }); snap('Token');
    S.game.challenges = [{ p: (S.game.turn + 1) % 3, slot: 1 }]; reveal(); snap('Aufgedeckt');
    S.screen = 'over'; S.game.winner = 0; snap('Ende');
    S.game = null; S.screen = 'room'; S.settings.teams = true; S.settings.teamCount = 2; startGame(); snap('Teams');
    S.game = null; S.screen = 'room'; S.settings.teams = false; S.settings.mode = 'lyrics'; LYR.settings(); LYR.start(); snap('Lyrics auslosen');
    g = S.game; g.current = g.deck.pop(); g.clip = { yt: 'abcdefghijk', start: 1, stop: 2, cont: 3 }; g.lyr = { prev: 'a b', n: 2, sol: 'c d', rest: 'e' }; g.songNo = 1;
    for (const p of ['listen', 'answer', 'buzz', 'steal']) { g.phase = p; g.buzzer = p === 'steal' ? 1 : null; snap('Lyrics ' + p); }
    g.phase = 'reveal'; g.result = { got: 0, cardId: g.current }; g.players[0].cards = [g.current]; snap('Lyrics aufgedeckt');`);
  return plain(run('states'));
}

test('echte Stände kommen beim Gast unverändert an', () => {
  const { ctx, run } = load();
  for (const [name, st] of states(run)) {
    ctx.msg = st;
    const got = plain(run('GUARD.state(msg)'));
    assert.ok(got, `${name}: abgelehnt`);
    const a = st.S.game, b = got.S.game;
    for (const k of Object.keys(st.S.settings)) assert.deepEqual(got.S.settings[k], st.S.settings[k], `${name}: ${k}`);
    if (!a) continue;
    for (const k of Object.keys(a)) if (!['drawEnd', 'listenEnd'].includes(k)) assert.deepEqual(b[k] ?? null, a[k] ?? null, `${name}: ${k}`);
  }
});

test('falsche Werte in einem Feld werden verworfen oder bleiben Text', () => {
  const { ctx, run } = load();
  // Nur diese Felder sind freier Text, sie werden beim Zeichnen mit esc() eingebaut
  const text = /(^|\.)(name|members|log\.\d+|lines\.\d+|drawId|t|a|text|prev|sol|rest|songs\.\d+\.[123])$/;
  for (const [name, st] of states(run)) {
    const walk = (o, p) => Object.keys(o).forEach(k => {
      const old = o[k], at = [...p, k];
      o[k] = MARK; ctx.msg = st;
      const got = run('GUARD.state(msg)');
      const find = (v, q) => (typeof v === 'string' ? v.includes('data-test') && !text.test(q.join('.')) && assert.fail(`${name}: ${q.join('.')}`)
        : v && typeof v === 'object' && Object.keys(v).forEach(x => find(v[x], [...q, x])));
      if (got) find(got, []);
      o[k] = old;
      if (old && typeof old === 'object' && p.length < 6) walk(old, at);
    });
    walk(st, []);
  }
});

test('Züge von Gästen: nur bekannte Angaben', () => {
  const { run } = load();
  assert.equal(run(`GUARD.action({ cid: '__proto__', act: 'login' })`), null);
  assert.equal(run(`GUARD.action(null)`), null);
  assert.deepEqual(plain(run(`GUARD.action({ cid: 'abcdefghijkl', act: 'login', data: { key: 'k', t: { x: 1 }, a: 'b', i: '1', x: 2 } })`)),
    { cid: 'abcdefghijkl', act: 'login', data: { key: 'k', t: '', a: 'b' } });
});

test('Geräte-id gehört dem ersten Schlüssel', () => {
  const src = read('app.js');
  assert.match(src, /NET\.on\('trust'/);
  assert.ok(!/keys/.test(src.slice(src.indexOf('function publicState'), src.indexOf('function notify'))), 'S.keys darf nicht verschickt werden');
});

test('Content-Security-Policy passt zum Theme-Script, keine Inline-Handler', () => {
  const html = read('index.html');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.equal(inline.length, 1);
  assert.ok(html.includes(`'sha256-${crypto.createHash('sha256').update(inline[0]).digest('base64')}'`), 'sha256-Wert in index.html neu berechnen');
  for (const f of ['app.js', 'lyrics.js', 'index.html']) assert.ok(!/\son(click|error|load|input|change)=/.test(read(f)), f);
});
