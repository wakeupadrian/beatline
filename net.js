// Online-Modus: Räume über einen öffentlichen MQTT-Server (HiveMQ), ohne Konto.
// Der Host (wer den Raum erstellt) rechnet das Spiel und schickt den Stand an alle.
// Gäste schicken nur ihre Züge an den Host.
'use strict';

window.NET = (() => {
  const BROKER = 'wss://broker.hivemq.com:8884/mqtt';
  const PREFIX = 'jahrgang-q7x2k/v1/';
  // Songwünsche: je Wunsch ein eigenes Topic mit retained Nachricht, damit er liegen bleibt,
  // bis die GitHub Action (.github/workflows/songwuensche.yml) ihn abholt und löscht.
  const WISH_PREFIX = 'jahrgang-q7x2k/wishes/v1/';
  const CID_KEY = 'jg.cid';
  const NET_KEY = 'jg.net';
  const LOCK = 'jg.host';                      // Web Lock: pro Browser ist nur ein Tab Host (#40)
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  const rand = (n, chars) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(x => chars[x % chars.length]).join(''); };
  const cid = localStorage.getItem(CID_KEY) || (() => { const c = rand(12, 'abcdefghijklmnopqrstuvwxyz0123456789'); localStorage.setItem(CID_KEY, c); return c; })();

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(NET_KEY)); } catch { saved = null; }
  let role = saved && saved.role || 'local';   // 'local' | 'host' | 'guest'
  let room = saved && saved.room || null;
  let name = saved && saved.name || '';
  let avatar = saved && saved.avatar || null;
  let client = null;
  let status = 'off';                          // 'off' | 'connecting' | 'online' | 'offline'
  let hostGone = false;                        // Gast: der Server meldet, dass der Host weg ist (#39)
  let held = false;                            // Host: dieser Tab hat das Sagen
  let blocked = false;                         // Host: ein anderer Tab hat das Sagen
  let gate = 0, release = null;                // laufende Anfrage und Freigabe des Web Locks
  let lockDone = null;                         // erfüllt, sobald der Browser den eigenen Lock wirklich freigegeben hat
  const H = { state: () => {}, action: () => {}, hello: () => {}, status: () => {}, connected: () => {}, hostGone: () => {}, ready: () => {}, blocked: () => {}, fail: () => {}, bye: () => {} };
  let sid = '';                                // Kennung dieser Verbindung: So zählt nur die Abmeldung der richtigen (#36)

  const base = () => PREFIX + room;
  const persist = () => localStorage.setItem(NET_KEY, JSON.stringify(role === 'local' ? null : { role, room, name, avatar }));
  const setStatus = s => { if (s !== status) { status = s; H.status(s); } };

  const stored = () => { try { return JSON.parse(localStorage.getItem(NET_KEY)); } catch { return null; } };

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

  function connect() {
    if (typeof mqtt === 'undefined') { setStatus('offline'); throw new Error('Online library not loaded – are you connected to the internet?'); }
    disconnect();
    setStatus('connecting');
    const hostTopic = base() + '/host';
    sid = rand(6, CODE_CHARS);
    const opts = { clientId: 'jg_' + cid + '_' + sid, clean: true, reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 30 };
    // „Last Will“: Bricht die Verbindung des Hosts ab, sagt der Server das den Gästen (#39)
    if (role === 'host') opts.will = { topic: hostTopic, payload: '{"on":false}', qos: 1, retain: true };
    else opts.will = { topic: base() + '/bye', payload: JSON.stringify({ cid, sid }), qos: 1, retain: false };   // Gast weg (#36)
    const c = mqtt.connect(BROKER, opts);
    client = c;
    c.on('connect', () => {
      if (client !== c) return;
      setStatus('online');
      const subs = role === 'host' ? [base() + '/act', base() + '/hello', base() + '/bye', hostTopic] : [base() + '/state', hostTopic];
      c.subscribe(subs, { qos: 1 }, () => { if (client === c) H.connected(); });
      if (role === 'host') pub('host', { on: true }, true);
    });
    c.on('reconnect', () => { if (client === c) setStatus('connecting'); });
    c.on('offline', () => { if (client === c) setStatus('offline'); });
    c.on('error', () => { if (client === c) setStatus('offline'); });
    c.on('message', (topic, buf) => {
      if (client !== c) return;
      let msg;
      try { msg = JSON.parse(buf.toString()); } catch { return; }
      if (topic.endsWith('/state')) H.state(msg);
      else if (topic.endsWith('/act')) H.action(msg);
      else if (topic.endsWith('/hello')) H.hello(msg);
      else if (topic.endsWith('/bye')) H.bye(msg);
      else if (topic === hostTopic && msg) {
        // Die Abmeldung einer alten Verbindung kann nach dem Wiederverbinden ankommen: dann richtigstellen
        if (role === 'host') { if (msg.on === false) pub('host', { on: true }, true); }
        else {
          if (msg.on) hello();                   // Host (wieder) da: melden, damit er weiß, wer noch dabei ist
          if (hostGone !== (msg.on === false)) { hostGone = !hostGone; H.hostGone(); }
        }
      }
    });
  }

  // Verbunden: sauber abmelden, vorher geht noch alles Ausstehende raus. Trifft immer nur die alte Verbindung.
  function disconnect() {
    if (client) {
      const c = client;
      client = null;
      try { c.end(!c.connected); setTimeout(() => { try { c.end(true); } catch { /* schon zu */ } }, 3000); } catch { /* egal */ }
    }
    hostGone = false;
    setStatus('off');
  }

  function pub(kind, obj, retain) {
    if (!client) return;
    client.publish(base() + '/' + kind, JSON.stringify(obj), { qos: 1, retain: !!retain });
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
      const c = mqtt.connect(BROKER, { clientId: 'jgw_' + cid + '_' + rand(4, CODE_CHARS), clean: true, reconnectPeriod: 0, connectTimeout: 8000 });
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
    newCode: () => rand(5, CODE_CHARS),
    host(code, myName, av) { role = 'host'; room = code; name = myName; avatar = av || null; persist(); claimHost(); },
    join(code, myName, av) { role = 'guest'; room = code.toUpperCase(); name = myName; avatar = av || null; persist(); connect(); },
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
