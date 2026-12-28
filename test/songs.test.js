// Songdaten, Decks, Lyrics-Stellen und Profilbilder: Stimmt das Format, zeigt nichts ins Leere?
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load, read, ROOT } = require('./laden.js');

const { ctx, run } = load();
const SONGS = run('SONGS');
const none = (bad, msg) => assert.equal(bad.length, 0, `${msg}:\n  ${bad.slice(0, 20).join('\n  ')}`);
const label = (s, i) => `#${i} ${JSON.stringify(s)}`;

test('jeder Song hat das richtige Format', () => {
  const now = new Date().getFullYear();
  const text = x => typeof x === 'string' && x !== '' && x === x.trim();
  const ok = s => Array.isArray(s) && s.length >= 5 && s.length <= 6
    && Number.isInteger(s[0]) && s[0] >= 1950 && s[0] <= now + 1
    && text(s[1]) && text(s[2])
    && ['DE', 'US', 'B', 'A', 'H', 'G', 'W', 'R'].includes(s[3])
    && Number.isInteger(s[4]) && s[4] >= 0 && s[4] <= 12
    && (s[5] === undefined || (Number.isInteger(s[5]) && s[5] > 0));   // ohne Apple-id sucht das Spiel nach dem Namen
  none([...SONGS].map((s, i) => (ok(s) ? null : label(s, i))).filter(Boolean), 'Kaputte Songeinträge');
});

test('keine Apple-id steht in derselben Datei doppelt', () => {
  const seen = new Set(), bad = [];
  SONGS.forEach((s, i) => {
    if (!s[5]) return;
    const file = ['DE', 'US', 'B'].includes(s[3]) ? 'songs' : s[3], k = file + s[5];
    if (seen.has(k)) bad.push(label(s, i));
    seen.add(k);
  });
  none(bad, 'Doppelte Songs');
});

test('die Deck-Listen verweisen nur auf vorhandene Songs', () => {
  const ids = new Set(SONGS.map(s => s[5]));
  for (const list of ['HIPHOP_FROM_PLAYLIST', 'GERMAN_FROM_CHARTS', 'WHITEGIRL_FROM_DECKS', 'DEUTSCHRAP_FROM_OTHERS']) {
    assert.ok(ctx[list] && ctx[list].length, `${list} fehlt oder ist leer`);
    none([...ctx[list]].filter(id => !ids.has(id)), `${list} nennt unbekannte Apple-ids`);
  }
});

test('jedes Deck reicht für 8 Spieler und enthält keinen Song doppelt', () => {
  for (const m of Object.keys(run('MARKETS'))) {
    const cards = [...SONGS].filter((s, i) => run('inDeck')(m, s, i));
    assert.ok(cards.length >= 8 * 14, `Deck ${m} hat nur ${cards.length} Karten`);
    const ids = cards.map(s => s[5]).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, `Deck ${m} enthält eine Apple-id doppelt`);
  }
});

test('„All songs mixed“ lässt keinen Song aus', () => {
  const norm = s => run('MATCH').norm(s[2], true);
  const mix = new Set([...SONGS].filter((s, i) => run('inDeck')('MIX', s, i)).map(norm));
  none([...SONGS].filter(s => !mix.has(norm(s))).map(s => `${s[1]} – ${s[2]}`), 'Fehlt im Mix');
});

test('Lyrics-Stellen haben das richtige Format', () => {
  const ok = ([yt, lrc, spots]) => /^[\w-]{11}$/.test(yt) && Number.isInteger(lrc) && spots.length > 0
    && [...spots].every(([start, stop, line, words, sum]) => start >= 0 && stop > start
      && Number.isInteger(line) && line > 0 && words >= 1 && words <= 6 && /^[0-9a-f]{6}$/.test(sum));
  const sync = run('LYRICSYNC');
  assert.ok(Object.keys(sync).length > 1000);
  none(Object.keys(sync).filter(id => !ok(sync[id])), 'Kaputte Einträge in lyricsync.js');
});

test('Profilbilder: ids eindeutig, Dateien vorhanden', () => {
  const pool = [...run('AVATARS')];
  assert.equal(new Set(pool.map(a => a.id)).size, pool.length, 'Bild-id doppelt');
  none(pool.filter(a => !a.name || !fs.existsSync(path.join(ROOT, a.src.split('?')[0]))).map(a => a.id), 'Name oder Bilddatei fehlt');
});

test('index.html: alle Dateien vorhanden und mit demselben ?v=', () => {
  const refs = [...read('index.html').matchAll(/(?:src|href)="([^":]+\.(?:js|css))(\?v=\d+)?"/g)];
  assert.ok(refs.length > 10);
  none(refs.filter(m => !fs.existsSync(path.join(ROOT, m[1]))).map(m => m[1]), 'Datei fehlt');
  assert.equal(new Set(refs.map(m => m[2])).size, 1, 'Unterschiedliche ?v= in index.html');
  assert.ok(refs[0][2], '?v= fehlt');
});
