// Zugriff auf localStorage, der nie abstürzt: Ist der Speicher gesperrt (privates Fenster, Cookies aus) oder voll,
// bleiben die Werte bis zum Neuladen im Arbeitsspeicher. Darum überall LS.get/set/del statt localStorage benutzen.
'use strict';

window.LS = (() => {
  const mem = new Map();   // Werte, die der Browser nicht speichern wollte (null = gelöscht)
  return {
    get(k) {
      if (mem.has(k)) return mem.get(k);
      try { return localStorage.getItem(k); } catch { return null; }
    },
    set(k, v) {
      try { localStorage.setItem(k, v); mem.delete(k); } catch { mem.set(k, String(v)); }
    },
    del(k) {
      try { localStorage.removeItem(k); mem.delete(k); } catch { mem.set(k, null); }
    },
  };
})();
