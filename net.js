// Online-Modus: Räume über einen öffentlichen MQTT-Server (HiveMQ), ohne Konto.
// Der Host (wer den Raum erstellt) rechnet das Spiel und schickt den Stand an alle.
// Gäste schicken nur ihre Züge an den Host.
// Alle Nachrichten sind mit einem Schlüssel aus dem Raumcode verschlüsselt und vom Absender unterschrieben:
// Ohne Code kann niemand mitlesen oder mitspielen, und niemand kann sich als ein anderes Gerät ausgeben.
'use strict';

window.NET = (() => {
  const BROKER = 'wss://broker.hivemq.com:8884/mqtt';
  const PREFIX = 'jahrgang-q7x2k/v2/';
  // Songwünsche: je Wunsch ein eigenes Topic mit retained Nachricht, damit er liegen bleibt,
  // bis die GitHub Action (.github/workflows/songwuensche.yml) ihn abholt und löscht.
  const WISH_PREFIX = 'jahrgang-q7x2k/wishes/v1/';
  const CID_KEY = 'jg.cid';
  const NET_KEY = 'jg.net';
  const LOCK = 'jg.host';                      // Web Lock: pro Browser ist nur ein Tab Host (#40)
  const KEY_KEY = 'jg.key';                    // Schlüsselpaar dieses Geräts, der private Teil verlässt es nie
  const CODE_LEN = 8;                          // nicht kürzen: Aus dem Code entsteht der Schlüssel des Raums
  const MAX_MSG = 2_000_000;
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  const rand = (n, chars) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(x => chars[x % chars.length]).join(''); };
  const cid = LS.get(CID_KEY) || (() => { const c = rand(12, 'abcdefghijklmnopqrstuvwxyz0123456789'); LS.set(CID_KEY, c); return c; })();

  let saved = null;
  try { saved = JSON.parse(LS.get(NET_KEY)); } catch { saved = null; }
  let role = saved && saved.role || 'local';   // 'local' | 'host' | 'guest'
  let room = saved && saved.room || null;
  let hostKey = saved && saved.hostKey || null;   // Gast: öffentlicher Schlüssel des Hosts, gilt ab der ersten Nachricht für diesen Raum
  // Räume von vor der Verschlüsselung hatten 5 Zeichen: Der Host bekommt einen neuen Code und spielt weiter, Gäste treten neu bei
  if (role !== 'local' && !new RegExp(`^[A-Z0-9]{${CODE_LEN}}$`).test(room)) {
    if (role === 'host') room = rand(CODE_LEN, CODE_CHARS); else { role = 'local'; room = null; }
    LS.set(NET_KEY, JSON.stringify(role === 'local' ? null : { ...saved, room }));
  }
  let name = saved && saved.name || '';
  let avatar = saved && saved.avatar || null;
  let client = null;
  let status = 'off';                          // 'off' | 'connecting' | 'online' | 'offline'
  let hostGone = false;                        // Gast: der Server meldet, dass der Host weg ist (#39)
  let held = false;                            // Host: dieser Tab hat das Sagen
  let blocked = false;                         // Host: ein anderer Tab hat das Sagen
  let gate = 0, release = null;                // laufende Anfrage und Freigabe des Web Locks
  let lockDone = null;                         // erfüllt, sobald der Browser den eigenen Lock wirklich freigegeben hat
  const H = { state: () => {}, action: () => {}, hello: () => {}, status: () => {}, connected: () => {}, hostGone: () => {}, ready: () => {}, blocked: () => {}, fail: () => {}, bye: () => {}, trust: () => false };
  let sid = '';                                // Kennung dieser Verbindung: So zählt nur die Abmeldung der richtigen (#36)

  const persist = () => LS.set(NET_KEY, JSON.stringify(role === 'local' ? null : { role, room, name, avatar, hostKey: role === 'guest' ? hostKey : undefined }));
  const setStatus = s => { if (s !== status) { status = s; H.status(s); } };

  const stored = () => { try { return JSON.parse(LS.get(NET_KEY)); } catch { return null; } };

  // ---------- Verschlüsselung ----------
  const enc = new TextEncoder(), dec = new TextDecoder();
  const EC = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  // Adresse und Schlüssel des Raums. Das Ableiten ist absichtlich langsam, damit sich Codes nicht durchprobieren lassen.
  let roomCache = null;
  async function roomKeys(code) {
    if (roomCache && roomCache.code === code) return roomCache;
    const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const seed = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(PREFIX), iterations: 600_000 }, raw, 256);
    const hk = await crypto.subtle.importKey('raw', seed, 'HKDF', false, ['deriveBits', 'deriveKey']);
    const part = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) });
    const topic = new Uint8Array(await crypto.subtle.deriveBits(part('topic'), hk, 128));
    const key = await crypto.subtle.deriveKey(part('key'), hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    roomCache = { code, base: PREFIX + [...topic].map(x => x.toString(16).padStart(2, '0')).join(''), key };
    return roomCache;
  }

  let me = null;                               // { sign, pub }
  function deviceKey() {
    if (!me) me = (async () => {
      const load = async () => {
        try {
          const k = JSON.parse(LS.get(KEY_KEY));
          return k && { sign: await crypto.subtle.importKey('jwk', k.jwk, EC, false, ['sign']), pub: String(k.pub) };
        } catch { return null; }
      };
      const old = await load();
      if (old) return old;
      const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
      const pub = b64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
      const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
      const other = await load();              // ein zweiter Tab war gerade schneller
      if (other) return other;
      LS.set(KEY_KEY, JSON.stringify({ jwk, pub }));
      return { sign: pair.privateKey, pub };
    })();
    return me;
  }

  let lastN = 0;
  const nextN = () => (lastN = Math.max(Date.now(), lastN + 1));
  // Die Unterschrift gilt nur für diesen Raum und diese Art von Nachricht
  const signed = (R, kind, m) => enc.encode(R.base + '|' + kind + '|' + m);
  async function seal(R, kind, obj) {
    const dev = await deviceKey();
    const m = JSON.stringify({ ...obj, n: nextN() });
    const s = b64(new Uint8Array(await crypto.subtle.sign(SIGN, dev.sign, signed(R, kind, m))));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(kind) }, R.key, enc.encode(JSON.stringify({ m, k: dev.pub, s }))));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv); out.set(ct, 12);
    return b64(out);
  }
  // Liefert { msg, key } oder null, wenn die Nachricht nicht aus diesem Raum stammt oder nicht echt ist
  async function open(R, kind, text) {
    try {
      const data = unb64(text);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: enc.encode(kind) }, R.key, data.subarray(12));
      const { m, k, s } = JSON.parse(dec.decode(pt));
      const pub = await crypto.subtle.importKey('raw', unb64(k), EC, false, ['verify']);
      if (!await crypto.subtle.verify(SIGN, pub, unb64(s), signed(R, kind, m))) return null;
      const msg = JSON.parse(m);
      return msg && typeof msg === 'object' && Number.isFinite(msg.n) ? { msg, key: k } : null;
    } catch { return null; }
  }

  // ---------- Nur ein Host-Tab (#40) ----------
  // Der Tab mit dem Web Lock ist Host. Weitere Tabs warten, ohne zu senden oder zu speichern, und übernehmen,
  // sobald der erste zu ist. steal = sofort übernehmen, der andere Tab wartet dann seinerseits.
  function claimHost(mode) {
    if (!navigator.locks) { own(false); return; }
    const my = ++gate;
    const opts = mode === 'steal' ? { steal: true } : mode === 'wait' ? {} : { ifAvailable: true };
    const req = navigator.locks.request(LOCK, opts, lock => {
      if (my !== gate) return undefined;       // inzwischen verlassen oder neu angefragt
      if (!lock) { block(); return undefined; }
      return new Promise(done => { release = done; lockDone = finished; own(!!mode); });
    });
    const finished = req.catch(() => {
      if (my !== gate) return;
      if (held) block();                       // ein anderer Tab hat übernommen
      else own(false);                         // Web Locks hier nicht erlaubt: wie früher ohne Sperre
    });
  }
  function block() {
    held = false; blocked = true; release = null;
    disconnect();
    H.blocked();
    claimHost('wait');
  }
  function own(takeover) {
    held = true; blocked = false;
    if (takeover) {                            // der andere Tab hat weitergespielt oder den Raum verlassen: seinen Stand nehmen
      const s = stored();
      if (s && s.role === 'host') { room = s.room; name = s.name; avatar = s.avatar || null; }
      else { dropHost(); role = 'local'; room = null; }
    }
    H.ready(takeover);
    if (role === 'host') { try { connect(); } catch (e) { H.fail(e.message); } }
  }
  function dropHost() {
    gate++; held = false; blocked = false;
    if (release) { release(); release = null; }
  }

  let conn = 0;                                // zählt Verbindungen, damit eine verlassene nicht doch noch aufgeht
  let R = null;                                // Schlüssel des verbundenen Raums
  let outQ = Promise.resolve();                // Verschlüsseln dauert: Nachrichten trotzdem in der richtigen Reihenfolge schicken
  let seenN = new Map();                       // Absender -> Nummer der letzten Nachricht: Aufgezeichnete Nachrichten gelten nicht noch einmal

  function connect() {
    if (typeof mqtt === 'undefined') { setStatus('offline'); throw new Error('Online library not loaded – are you connected to the internet?'); }
    if (!crypto.subtle) { setStatus('offline'); throw new Error('Online rooms need a secure page – open Beatline via https or localhost.'); }
    disconnect();
    setStatus('connecting');
    const my = ++conn;
    dial(my).catch(e => { if (my === conn) { console.error(e); setStatus('offline'); H.fail('Could not open the room – please reload the page.'); } });
  }

  async function dial(my) {
    const keys = await roomKeys(room), asHost = role === 'host', id = rand(6, CODE_CHARS);
    // „Last Will“: Bricht die Verbindung des Hosts ab, sagt der Server das den Gästen (#39)
    const will = asHost
      ? { topic: keys.base + '/host', payload: await seal(keys, 'host', { on: false, sid: id }), qos: 1, retain: true }
      : { topic: keys.base + '/bye', payload: await seal(keys, 'bye', { cid, sid: id }), qos: 1, retain: false };   // Gast weg (#36)
    if (my !== conn) return;
    R = keys; sid = id;
    const c = mqtt.connect(BROKER, { clientId: 'jg_' + rand(16, CODE_CHARS), clean: true, reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 30, will });
    client = c;
    let inQ = Promise.resolve(), waiting = 0, hostSid = null;
    c.on('connect', () => {
      if (client !== c) return;
      setStatus('online');
      const subs = (asHost ? ['act', 'hello', 'bye', 'host'] : ['state', 'host']).map(k => keys.base + '/' + k);
      c.subscribe(subs, { qos: 1 }, () => { if (client === c) H.connected(); });
      if (asHost) pub('host', { on: true, sid }, true);
    });
    c.on('reconnect', () => { if (client === c) setStatus('connecting'); });
    c.on('offline', () => { if (client === c) setStatus('offline'); });
    c.on('error', () => { if (client === c) setStatus('offline'); });
    c.on('message', (topic, buf) => {
      if (client !== c || buf.length > MAX_MSG || waiting > 200) return;
      const kind = topic.slice(topic.lastIndexOf('/') + 1), text = buf.toString();
      waiting++;
      inQ = inQ.then(async () => {
        const x = await open(keys, kind, text);
        waiting--;
        if (x && client === c) receive(kind, x.msg, x.key);
      }).catch(e => console.error(e));
    });

    function receive(kind, msg, key) {
      const fresh = () => { if (!(msg.n > (seenN.get(key) || 0))) return false; seenN.set(key, msg.n); return true; };
      if (asHost) {
        if (kind === 'host') {
          // Die Abmeldung einer alten Verbindung kann nach dem Wiederverbinden ankommen: dann richtigstellen
          if (msg.on === false) pub('host', { on: true, sid }, true);
          return;
        }
        // Als Host gibt sich niemand aus, und jede Geräte-id gehört dem Gerät, das sich zuerst mit ihr gemeldet hat
        if (msg.cid === cid || !H.trust(msg.cid, key, kind === 'hello')) return;
        if (kind === 'bye') H.bye(msg);        // meldet die Verbindung mit dieser sid ab, die Nummer stammt vom Verbinden
        else if (!fresh()) return;
        else if (kind === 'act') H.action(msg);
        else if (kind === 'hello') H.hello(msg);
        return;
      }
      if (hostKey && key !== hostKey) return;
      if (!hostKey) { hostKey = key; persist(); }
      if (kind === 'state') { if (fresh()) H.state(msg); }
      else if (kind === 'host') {
        if (msg.on === false && hostSid && msg.sid !== hostSid) return;   // Abmeldung einer alten Verbindung
        if (msg.on === true) { hostSid = msg.sid; hello(); }   // Host (wieder) da: melden, damit er weiß, wer noch dabei ist
        if (hostGone !== (msg.on === false)) { hostGone = !hostGone; H.hostGone(); }
      }
    }
  }

  // Verbunden: sauber abmelden, vorher geht noch alles Ausstehende raus. Trifft immer nur die alte Verbindung.
  function disconnect() {
    conn++;
    if (client) {
      const c = client;
      client = null;
      outQ.then(() => {
        try { c.end(!c.connected); setTimeout(() => { try { c.end(true); } catch { /* schon zu */ } }, 3000); } catch { /* egal */ }
      });
    }
    hostGone = false;
    setStatus('off');
  }

  function pub(kind, obj, retain) {
    if (!client) return;
    const c = client, keys = R;
    outQ = outQ.then(async () => { c.publish(keys.base + '/' + kind, await seal(keys, kind, obj), { qos: 1, retain: !!retain }); }).catch(e => console.error(e));
  }

  function hello(extra) { pub('hello', { ...(extra || {}), cid, sid, name, avatar }); }

  // Schickt einen Songwunsch. Nutzt die offene Raum-Verbindung oder baut kurz eine eigene auf.
  function wish(text) {
    return new Promise((ok, fail) => {
      if (typeof mqtt === 'undefined') { fail(new Error('No connection – are you online?')); return; }
      const topic = WISH_PREFIX + rand(16, 'abcdefghijklmnopqrstuvwxyz0123456789');
      const msg = JSON.stringify({ q: String(text).slice(0, 120), at: new Date().toISOString() });
      const send = (c, done) => c.publish(topic, msg, { qos: 1, retain: true }, err => { done(); if (err) fail(new Error('Could not send your wish – try again.')); else ok(); });
      if (client && status === 'online') { send(client, () => {}); return; }
      const c = mqtt.connect(BROKER, { clientId: 'jgw_' + rand(16, CODE_CHARS), clean: true, reconnectPeriod: 0, connectTimeout: 8000 });
      const end = () => { clearTimeout(timer); try { c.end(); } catch { /* egal */ } };
      const timer = setTimeout(() => { end(); fail(new Error('No connection – try again later.')); }, 10000);
      c.on('connect', () => send(c, end));
      c.on('error', () => { end(); fail(new Error('No connection – try again later.')); });
    });
  }

  return {
    cid,
    wish,
    get role() { return role; },
    get room() { return room; },
    get name() { return name; },
    get status() { return status; },
    get hostGone() { return hostGone; },
    get blocked() { return blocked; },
    // Darf dieser Tab den Spielstand speichern? Nicht als Gast und nicht, solange ein anderer Tab Host ist.
    get maySave() {
      if (role === 'guest') return false;
      if (role === 'host') return held;
      const s = stored();
      return !(s && s.role === 'host');
    },
    // Ist in diesem Browser schon ein anderer Tab Host?
    async hostElsewhere() {
      if (!navigator.locks || held) return false;
      await lockDone;                          // gerade erst selbst verlassen
      try { return (await navigator.locks.query()).held.some(l => l.name === LOCK); } catch { return false; }
    },
    takeOver() { if (blocked) claimHost('steal'); },
    on(ev, fn) { H[ev] = fn; },
    codeLen: CODE_LEN,
    newCode: () => rand(CODE_LEN, CODE_CHARS),
    host(code, myName, av) { role = 'host'; room = code; seenN = new Map(); name = myName; avatar = av || null; persist(); claimHost(); },
    join(code, myName, av) { role = 'guest'; room = code.toUpperCase(); hostKey = null; seenN = new Map(); name = myName; avatar = av || null; persist(); connect(); },
    rename(myName, av) { name = myName; avatar = av || null; persist(); },
    resume() { if (!room) return; if (role === 'host') claimHost(); else if (role === 'guest') connect(); },
    leave() {
      if (role === 'host') pub('state', { closed: true }, true);
      else if (role === 'guest') pub('bye', { cid, sid, left: true });
      disconnect();
      role = 'local'; room = null; persist();
      dropHost();
    },
    publishState(obj) { pub('state', obj, true); },
    sendAction(obj) { pub('act', { ...obj, cid }); },
    hello,
    inviteLink() { return location.origin + location.pathname + '?room=' + room; },
  };
})();
