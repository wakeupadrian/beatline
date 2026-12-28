// Browser-Test: Host und Gast spielen eine Partie auf der echten Seite, ohne Internet.
// Der MQTT-Broker ist nachgebaut, Apple, YouTube und Co. sind gesperrt bzw. liefern Attrappen.
// Aufruf: node test/browser.js (braucht playwright-core oder playwright und Chrome)
'use strict';
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./laden.js');

const pw = (() => { try { return require('playwright-core'); } catch { return require('playwright'); } })();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  // Die Prüfsumme der CDN-Datei muss weg, sonst lehnt der Browser den nachgebauten Broker ab
  res.end(f.endsWith('.html') ? fs.readFileSync(f, 'utf8').replace(/ integrity="[^"]*"/g, '') : fs.readFileSync(f));
});

// Ersatz für mqtt.js: reicht Nachrichten über den Test von Gerät zu Gerät und merkt sich „retained“
const FAKE_MQTT = `window.mqtt = { connect() {
  const on = {}, subs = new Set();
  const fire = (ev, ...a) => (on[ev] || []).forEach(f => f(...a));
  const c = {
    connected: true,
    on(ev, f) { (on[ev] = on[ev] || []).push(f); return c; },
    subscribe(t, o, cb) { cb = cb || o; [].concat(t).forEach(x => subs.add(x)); brokerSub([].concat(t)); if (typeof cb === 'function') setTimeout(cb, 0); return c; },
    unsubscribe(t) { [].concat(t).forEach(x => subs.delete(x)); return c; },
    publish(t, m, o, cb) { cb = cb || o; brokerPub(t, String(m), !!(o && o.retain)); if (typeof cb === 'function') setTimeout(cb, 0); return c; },
    end() { subs.clear(); return c; },
  };
  (window.brokerClients = window.brokerClients || []).push((t, m) => { if (subs.has(t)) fire('message', t, { toString: () => m }); });
  setTimeout(() => fire('connect', {}), 0);
  return c;
} };`;

const errors = [];   // Fehler aus den Konsolen beider Geräte

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await pw.chromium.launch(process.env.CI ? { channel: 'chrome' } : {});
  const pages = [], retained = new Map();
  const deliver = (page, t, m) => page.evaluate(([t, m]) => (window.brokerClients || []).forEach(f => f(t, m)), [t, m]).catch(() => {});

  async function device(who, start) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    pages.push(page);
    page.on('pageerror', e => errors.push(`${who}: ${e.stack || e}`));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${who}: ${m.text()}`); });
    await page.exposeFunction('brokerPub', (t, m, keep) => {
      if (keep) retained.set(t, m);
      pages.forEach(p => deliver(p, t, m));
    });
    await page.exposeFunction('brokerSub', ts => { ts.forEach(t => { if (retained.has(t)) deliver(page, t, retained.get(t)); }); });
    await page.route(u => u.origin !== new URL(url).origin, r => {
      const u = r.request().url();
      if (/\/mqtt[^/]*\.js/.test(u)) return r.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT });
      if (u.startsWith('https://itunes.apple.com/')) {
        return r.fulfill({ json: { results: [{ previewUrl: 'https://audio-ssl.itunes.apple.com/song.m4a', trackName: 'x', artistName: 'x' }] }, headers: { 'access-control-allow-origin': '*' } });
      }
      return r.abort();
    });
    await page.addInitScript(name => localStorage.setItem('jg.profile', JSON.stringify({ name, avatar: null })), who);
    await page.goto(start);
    return page;
  }
  const act = a => `[data-act="${a}"]:not([disabled])`;

  // Startbildschirm und Raum
  const host = await device('Hanna', url);
  await host.click(act('go-online'));
  await host.waitForFunction(() => NET.status === 'online');
  const guest = await device('Gustav', `${url}?room=${await host.evaluate(() => NET.room)}`);
  await guest.click(act('join-link'));
  await host.waitForFunction(() => S.settings.players.length === 2);
  await guest.waitForFunction(() => S.settings.players.length === 2);
  console.log('ok – Raum erstellt, Gast ist beigetreten');
  const wire = JSON.stringify([...retained]), code = await host.evaluate(() => NET.room);
  assert.ok(retained.size && ![code, 'Hanna', 'Gustav', 'players'].some(x => wire.includes(x)), 'Raumdaten liegen lesbar auf dem Broker');
  console.log('ok – Raum ist verschlüsselt');

  // Kurze Partie auf 3 Karten. Jeder Zug läuft über die Knöpfe des Geräts, das gerade dran ist
  await host.evaluate(() => { S.settings.target = 3; });
  await host.click(act('start'));
  const state = p => p.evaluate(() => ({ screen: S.screen, key: S.game && phaseKey(S.game), phase: S.game && S.game.phase, mine: !!S.game && controls(S.game.turn) }));
  const seen = new Set();
  const t0 = Date.now();
  for (;;) {
    assert.ok(Date.now() - t0 < 60000, `Partie hängt: ${JSON.stringify(await state(host))}`);
    const h = await state(host);
    if (h.screen === 'over') break;
    if (h.phase === 'draw') { await host.waitForFunction(() => S.game.phase !== 'draw'); continue; }
    await guest.waitForFunction(k => S.game && phaseKey(S.game) === k, h.key, { timeout: 5000 });
    seen.add(h.phase + (h.mine ? ' Host' : ' Gast'));
    const p = h.mine ? host : guest;
    if (h.phase === 'start') await p.click(act('login-start'));
    else if (h.phase === 'place') {
      // Gezogen wird im Browser-Test nicht: Karte per Aufruf legen, dann über den Knopf einloggen.
      // Der Host legt richtig, der Gast falsch, damit es am Ende keinen Gleichstand gibt
      const i = await host.evaluate(right => {
        const g = S.game, t = g.players[g.turn].timeline, slots = [...Array(t.length + 1).keys()];
        return Math.max(0, slots.findIndex(i => slotValid(t, i, when(g.current)) === right));
      }, h.mine);
      await p.evaluate(i => { game('slot', { i }); render(); }, i);
      await host.waitForFunction(() => S.game.slot !== null);
      await p.click(act('login'));
    } else if (h.phase === 'tokens') await (h.mine ? guest : host).click(act('token-pass'));
    else {
      await host.waitForFunction(() => !U.revealing);
      await host.click(act(h.phase === 'result' ? 'next' : 'next-start'));
    }
    await host.waitForFunction(k => S.screen === 'over' || phaseKey(S.game) !== k, h.key, { timeout: 10000 });
  }
  await guest.waitForFunction(() => S.screen === 'over');
  for (const x of ['start Host', 'start Gast', 'place Host', 'place Gast']) assert.ok(seen.has(x), `„${x}“ kam nicht vor`);
  assert.ok(await host.evaluate(() => S.game.players[S.game.winner].timeline.length >= 3), 'Sieger hat zu wenig Karten');
  console.log('ok – Partie zu zweit bis zum Sieg gespielt');

  assert.deepEqual(errors, [], 'Fehler in der Konsole');
  console.log('ok – keine Fehler in der Konsole');
  await browser.close();
}

const limit = setTimeout(() => { console.error('Browser-Test dauert zu lange'); process.exit(1); }, 90000);
main().then(() => { clearTimeout(limit); server.close(); }, e => {
  if (errors.length) console.error(`Fehler in der Konsole:\n${[...new Set(errors)].join('\n')}\n`);
  console.error(e);
  process.exit(1);
});
