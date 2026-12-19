// Kleine Klänge, direkt im Browser erzeugt (keine Dateien): beim Einloggen und während der Token-Timer läuft.
'use strict';

window.SFX = (() => {
  let ctx = null;
  let master = 1;
  const ac = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  // Browser erlauben Ton erst nach dem ersten Klick – dann einmal aufwecken
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { if (ctx && ctx.state === 'suspended') ctx.resume(); }, { capture: true }));

  function out(c, gain) {
    const g = c.createGain();
    g.gain.value = gain * master;
    g.connect(c.destination);
    return g;
  }
  // Ein Ton mit Hüllkurve
  function tone(c, dest, { f, f2, type = 'sine', t = 0, a = 0.004, d = 0.3, v = 1 }) {
    const o = c.createOscillator(), g = c.createGain(), s = c.currentTime + t;
    o.type = type;
    o.frequency.setValueAtTime(f, s);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + d);
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(v, s + a);
    g.gain.exponentialRampToValueAtTime(0.0001, s + a + d);
    o.connect(g); g.connect(dest);
    o.start(s); o.stop(s + a + d + 0.05);
  }
  // Rauschen, z. B. für Klick, Scratch oder Trommel
  function noise(c, dest, { t = 0, d = 0.05, v = 1, hp = 1000, lp = 12000, sweep }) {
    const len = Math.ceil(c.sampleRate * (d + 0.05));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp;
    const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lp;
    const g = c.createGain(), s = c.currentTime + t;
    if (sweep) { l.type = 'bandpass'; l.Q.value = 6; l.frequency.setValueAtTime(sweep[0], s); l.frequency.exponentialRampToValueAtTime(sweep[1], s + d); }
    g.gain.setValueAtTime(v, s);
    g.gain.exponentialRampToValueAtTime(0.0001, s + d);
    src.connect(h); h.connect(l); l.connect(g); g.connect(dest);
    src.start(s); src.stop(s + d + 0.05);
  }

  // ---- Einloggen ----
  const LOGIN = {
    ding: { name: 'Ding-Dong', play(c) { const o = out(c, 0.5); tone(c, o, { f: 1046, d: 0.5 }); tone(c, o, { f: 784, t: 0.18, d: 0.8 }); } },
    kasse: { name: 'Kasse', play(c) { const o = out(c, 0.45); noise(c, o, { d: 0.04, v: 0.6, hp: 2500 }); tone(c, o, { f: 2093, t: 0.05, d: 0.7, v: 0.7 }); tone(c, o, { f: 2637, t: 0.05, d: 0.6, v: 0.5 }); tone(c, o, { f: 3136, t: 0.05, d: 0.5, v: 0.35 }); } },
    scratch: { name: 'Platten-Scratch', play(c) { const o = out(c, 0.55); noise(c, o, { d: 0.13, v: 1, hp: 200, sweep: [500, 2600] }); noise(c, o, { t: 0.14, d: 0.16, v: 1, hp: 200, sweep: [2600, 400] }); } },
    arcade: { name: 'Arcade', play(c) { const o = out(c, 0.22); [523, 659, 784, 1046].forEach((f, i) => tone(c, o, { f, type: 'square', t: i * 0.07, d: 0.09 })); } },
    gong: { name: 'Gong', play(c) { const o = out(c, 0.5); tone(c, o, { f: 196, d: 1.6, v: 0.9 }); tone(c, o, { f: 293, d: 1.3, v: 0.4 }); tone(c, o, { f: 523, d: 0.8, v: 0.25 }); } },
    off: { name: 'Aus', play() {} },
  };

  // ---- Timer: jede Sekunde ein Schlag, die letzten 3 Sekunden dringlicher ----
  const TICK = {
    uhr: { name: 'Uhr-Ticken', play(c, last) { const o = out(c, last ? 0.6 : 0.4); noise(c, o, { d: 0.03, v: 1, hp: last ? 3000 : 1800 }); tone(c, o, { f: last ? 1800 : 1200, d: 0.03, v: 0.4 }); } },
    piep: { name: 'Piepen', play(c, last) { const o = out(c, 0.18); tone(c, o, { f: last ? 1320 : 880, type: 'triangle', d: last ? 0.16 : 0.08 }); } },
    herz: { name: 'Herzschlag', play(c, last) { const o = out(c, last ? 0.9 : 0.7); tone(c, o, { f: 90, f2: 45, d: 0.14 }); tone(c, o, { f: 80, f2: 40, t: 0.18, d: 0.12, v: 0.7 }); } },
    trommel: { name: 'Trommel', play(c, last) { const o = out(c, 0.5); noise(c, o, { d: 0.09, v: 0.9, hp: 400, lp: last ? 6000 : 3000 }); tone(c, o, { f: last ? 260 : 180, f2: 90, d: 0.1, v: 0.7 }); } },
    holz: { name: 'Holzblock', play(c, last) { const o = out(c, 0.45); tone(c, o, { f: last ? 1400 : 950, f2: last ? 1250 : 850, d: 0.06 }); } },
    off: { name: 'Aus', play() {} },
  };

  const KEY = 'jg.sfx';
  let pick = { login: 'ding', tick: 'uhr' };
  try { pick = Object.assign(pick, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* Standard */ }
  if (!LOGIN[pick.login]) pick.login = 'ding';
  if (!TICK[pick.tick]) pick.tick = 'uhr';

  function run(table, id, ...args) {
    const c = ac();
    if (!c || !table[id]) return;
    try { table[id].play(c, ...args); } catch { /* Ton ist nur Beiwerk */ }
  }

  return {
    LOGIN, TICK,
    get: kind => pick[kind],
    set(kind, id) { pick[kind] = id; localStorage.setItem(KEY, JSON.stringify(pick)); },
    setVolume(v) { master = Math.max(0, Math.min(1, v)); },
    login(id) { run(LOGIN, id || pick.login); },
    tick(last, id) { run(TICK, id || pick.tick, !!last); },
  };
})();
