// Lädt die Spiel-Scripts in der Reihenfolge aus index.html in eine Attrappe des Browsers, ohne Oberfläche und Netz.
// So prüfen die Tests genau den Code, der live geht – auch wenn app.js später in mehrere Dateien zerlegt wird.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const scripts = () => [...read('index.html').matchAll(/ src="([^"]+\.js[^"]*)"/g)].map(m => m[1])
  .filter(s => !/^https?:/.test(s)).map(s => s.split('?')[0]);

// Steht für jedes DOM-Element: Man kann alles lesen, setzen und aufrufen, es passiert nichts
function dummy() {
  const store = {};
  const p = new Proxy(function () {}, {
    get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator].bind([]) : k in store ? store[k] : p),
    set: (_, k, v) => { store[k] = v; return true; },
    apply: () => p,
  });
  return p;
}

function load() {
  const mem = new Map();
  const ctx = {
    console, URLSearchParams, URL, TextEncoder, TextDecoder, btoa, atob, crypto: globalThis.crypto, performance,
    localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
    location: { search: '', pathname: '/', origin: 'http://test', href: 'http://test/', hash: '' },
    history: { replaceState() {} },
    navigator: { onLine: true }, innerWidth: 1280, innerHeight: 900, outerWidth: 1280, outerHeight: 900, devicePixelRatio: 1,
    scrollX: 0, scrollY: 0, scrollTo() {}, screen: { width: 1280, height: 900, orientation: { type: 'landscape-primary', addEventListener() {} } },
    fetch: () => Promise.reject(new Error('Kein Netz im Test')),
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => dummy(), Audio: function () { return dummy(); }, Image: function () { return dummy(); },
  };
  ctx.mqtt = dummy();   // sonst vom CDN
  const el = dummy();
  ctx.document = {
    documentElement: el, body: el, head: el, activeElement: null, hidden: true,
    querySelector: () => el, querySelectorAll: () => [], getElementById: () => el, createElement: () => dummy(),
    addEventListener() {}, removeEventListener() {},
  };
  ctx.window = ctx.self = ctx;
  vm.createContext(ctx);
  scripts().forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  const run = code => vm.runInContext(code, ctx);
  // Zeichnen und Musik haben mit den Regeln nichts zu tun
  run('render = () => {}; prepareTrack = () => {}; stopMusic = () => {}; toast = () => {};');
  return { ctx, run };
}

module.exports = { load, read, scripts, ROOT };
