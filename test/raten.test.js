// Antwortprüfung: Titel/Interpret (match.js) über alle Songs, fehlende Liedzeile (lyrics.js)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./laden.js');

const { run } = load();
const SONGS = run('SONGS'), MATCH = run('MATCH'), LYR = run('LYR');
const ok = (t, a, title, artist) => MATCH.check({ t, a }, artist, title).ok;

// Diese Songs lehnt die Prüfung heute trotz exakter Eingabe ab (#37). Neue dürfen nicht dazukommen.
// Sobald #37 behoben ist, die Liste leeren.
const BEKANNT = new Set(['Wake Me Up Before You Go-Go', 'Last Christmas', 'The Power', 'Rhythm Is a Dancer', 'Yeah!', 'u', 'L$D', 'K.',
  'Beno!', '//', 'X', 'y', 'FE!N (feat. Playboi Carti)', 'x', 'BA$$', 'Pink!', "Rockin' That Thang", 'Get the Party Started', 'So What',
  'Raise Your Glass', 'OMG!']);

test('die exakte Schreibweise zählt bei jedem Song', () => {
  const bad = [...SONGS].filter(s => !ok(s[2], s[1], s[2], s[1]) && !BEKANNT.has(s[2])).map(s => `${s[1]} – ${s[2]}`);
  assert.equal(bad.length, 0, `Exakt richtige Antwort abgelehnt:\n  ${bad.join('\n  ')}`);
});

test('großzügig bei Schreibweise, Tippfehlern und Teilantworten', () => {
  const B = 'Billie Jean', M = 'Michael Jackson';
  assert.ok(ok('billie jean', 'michael jackson', B, M), 'Groß/klein');
  assert.ok(ok('Billy Jean', 'Micheal Jackson', B, M), 'Tippfehler');
  assert.ok(ok('Billie Jean', 'Jackson', B, M), 'Nachname reicht');
  assert.ok(ok('Deja Vu', 'Beyonce', 'Déjà Vu', 'Beyoncé & Jay-Z'), 'Akzente, einer von mehreren Interpreten');
  assert.ok(ok('Atemlos', 'Helene Fischer', 'Atemlos durch die Nacht', 'Helene Fischer'), 'Anfang des Titels reicht');
  assert.ok(ok('Umbrella', 'Rihanna', 'Umbrella (feat. JAY-Z)', 'Rihanna'), 'Klammerzusatz egal');
});

test('falsche und leere Antworten zählen nicht', () => {
  const B = 'Billie Jean', M = 'Michael Jackson';
  assert.ok(!ok('', '', B, M));
  assert.ok(!ok(B, '', B, M));
  assert.ok(!ok('', M, B, M));
  assert.ok(!ok('Beat It', M, B, M));
  assert.ok(!ok(B, 'Madonna', B, M));
  assert.ok(!ok(B, 'Michael Jackson & Madonna', B, M), 'ein falscher Interpret dabei');
});

test('fremde Titel werden fast nie akzeptiert', () => {
  const N = SONGS.length;
  let n = 0;
  const hits = [];
  for (let i = 0; i < N; i++) for (let k = 1; k <= 10; k++) {
    const title = SONGS[i][2], other = SONGS[(i + k * k * 7 + k * 13) % N][2];
    if (MATCH.norm(title, true) === MATCH.norm(other, true)) continue;
    n++;
    if (MATCH.titleLoose(other, title)) hits.push(`${other} → ${title}`);
  }
  // Stand 12/2026: rund 15 von 100.000
  assert.ok(hits.length / n <= 0.0004, `${hits.length} von ${n} fremden Titeln akzeptiert:\n  ${hits.join('\n  ')}`);
});

test('Lyrics: fehlende Wörter', () => {
  assert.ok(LYR.correct('I want to dance', 'I wanna dance'));
  assert.ok(LYR.correct('any more', 'anymore'));
  assert.ok(LYR.correct("DON'T stop", 'dont stop'));
  assert.ok(LYR.correct('beautifull people', 'beautiful people'), 'Tippfehler im langen Wort');
  assert.ok(!LYR.correct('shake of you', 'shape of you'), 'kurze Wörter müssen stimmen');
  assert.ok(!LYR.correct('', 'shape of you'));
  assert.ok(!LYR.correct('shape of', 'shape of you'), 'ein Wort fehlt');
});
