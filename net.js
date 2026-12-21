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
  const H = { state: () => {}, action: () => {}, hello: () => {}, status: () => {}, connected: () => {} };

  const base = () => PREFIX + room;
  const persist = () => localStorage.setItem(NET_KEY, JSON.stringify(role === 'local' ? null : { role, room, name, avatar }));
  const setStatus = s => { if (s !== status) { status = s; H.status(s); } };

  function connect() {
    if (typeof mqtt === 'undefined') { setStatus('offline'); throw new Error('Online library not loaded – are you connected to the internet?'); }
    disconnect();
    setStatus('connecting');
    const c = mqtt.connect(BROKER, { clientId: 'jg_' + cid + '_' + rand(4, CODE_CHARS), clean: true, reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 30 });
    client = c;
    c.on('connect', () => {
      if (client !== c) return;
      setStatus('online');
      const subs = role === 'host' ? [base() + '/act', base() + '/hello'] : [base() + '/state'];
      c.subscribe(subs, { qos: 1 }, () => H.connected());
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
    });
  }

  function disconnect() {
    if (client) { const c = client; client = null; try { c.end(true); } catch { /* egal */ } }
    setStatus('off');
  }

  function pub(kind, obj, retain) {
    if (!client) return;
    client.publish(base() + '/' + kind, JSON.stringify(obj), { qos: 1, retain: !!retain });
  }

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
    on(ev, fn) { H[ev] = fn; },
    newCode: () => rand(5, CODE_CHARS),
    host(code, myName, av) { role = 'host'; room = code; name = myName; avatar = av || null; persist(); connect(); },
    join(code, myName, av) { role = 'guest'; room = code.toUpperCase(); name = myName; avatar = av || null; persist(); connect(); },
    rename(myName, av) { name = myName; avatar = av || null; persist(); },
    resume() { if (role !== 'local' && room) connect(); },
    leave() { if (role === 'host') pub('state', { closed: true }, true); setTimeout(disconnect, 300); role = 'local'; room = null; persist(); },
    publishState(obj) { pub('state', obj, true); },
    sendAction(obj) { pub('act', { ...obj, cid }); },
    hello(extra) { pub('hello', { ...(extra || {}), cid, name, avatar }); },
    inviteLink() { return location.origin + location.pathname + '?room=' + room; },
  };
})();
