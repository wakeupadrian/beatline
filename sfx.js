// Kleine Klänge, direkt im Browser erzeugt (keine Dateien): Arcade beim Einloggen, Piepen während der Token-Timer läuft.
'use strict';

window.SFX = (() => {
  let ctx = null;
  // Eigene Lautstärke für jeden Klang (0–1), unabhängig vom Song
  const KEY = 'jg.sfxvol';
  const vols = { login: 0.8, tick: 0.8 };
  try { Object.assign(vols, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* Standard */ }
  const ac = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  // Browser erlauben Ton erst nach dem ersten Klick – dann einmal aufwecken
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { if (ctx && ctx.state === 'suspended') ctx.resume(); }, { capture: true }));

  // Alles läuft über einen Begrenzer: so kann es laut sein, ohne zu verzerren
  let bus = null;
  function out(c, gain, kind) {
    if (!bus) {
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.002; comp.release.value = 0.12;
      comp.connect(c.destination);
      bus = comp;
    }
    const g = c.createGain();
    g.gain.value = gain * vols[kind] * 1.15;
    g.connect(bus);
    return g;
  }
  // Song kurz leiser drehen, damit der Klang klar heraussticht
  let duck = null;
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

  // ---- Einloggen: Arcade ----
  function loginSound(c) { if (!vols.login) return; if (duck) duck(0.2, 650); const o = out(c, 0.6, 'login'); [523, 659, 784, 1046].forEach((f, i) => tone(c, o, { f, type: 'square', t: i * 0.07, d: 0.09 })); }
  // ---- Timer: Piepen jede Sekunde, die letzten 3 Sekunden höher ----
  function tickSound(c, last) {
    if (!vols.tick) return;
    if (duck) duck(last ? 0.3 : 0.45, last ? 300 : 200);
    const o = out(c, 1, 'tick');
    tone(c, o, { f: last ? 1320 : 880, type: 'triangle', d: last ? 0.16 : 0.09 });
    tone(c, o, { f: last ? 2640 : 1760, type: 'sine', d: last ? 0.12 : 0.06, v: 0.35 }); // Oberton: schneidet besser durch die Musik
  }

  function run(fn, ...args) {
    const c = ac();
    if (!c) return;
    try { fn(c, ...args); } catch { /* Ton ist nur Beiwerk */ }
  }

  return {
    level: kind => vols[kind],
    setLevel(kind, v) { vols[kind] = Math.max(0, Math.min(1, v)); localStorage.setItem(KEY, JSON.stringify(vols)); },
    onDuck(fn) { duck = fn; },
    login() { run(loginSound); },
    tick(last) { run(tickSound, !!last); },
  };
})();
