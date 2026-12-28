// Musik ohne Konto: 30-Sekunden-Ausschnitte über die öffentliche Apple-Musiksuche (iTunes Search API).
// Abgespielt wird direkt im Browser. Gefundene Ausschnitte werden im Browser gemerkt.
'use strict';

window.MUSIC = (() => {
  const CACHE_KEY = 'jg.itcache.v3';  // v3: mit Cover, Originalalben bevorzugt
  try { localStorage.removeItem('jg.itcache.v1'); localStorage.removeItem('jg.itcache.v2'); } catch { /* egal */ }
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { cache = {}; }
  // „Nicht gefunden“ wird nicht mehr dauerhaft gemerkt: bei einer kurzen Apple-Sperre sähe das sonst für immer so aus
  for (const k in cache) if (!cache[k]) delete cache[k];
  // Apple kann Adressen ändern, darum werden Einträge nach 30 Tagen neu geholt. Ältere ohne Datum zählen ab heute.
  const MAX_AGE = 30 * 864e5;
  for (const k in cache) if (!cache[k].at) cache[k].at = Date.now();
  const fresh = k => k in cache && Date.now() - cache[k].at < MAX_AGE;
  const miss = new Set();   // nur für diese Sitzung
  const saveCache = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* voll – egal */ } };

  // Anfrage an Apple mit Zeitgrenze. Der Fehler landet bei retryTrack() in app.js, das es später erneut versucht.
  const TIMEOUT_MS = 8000;
  async function getJson(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(url, { signal: ctl.signal }).catch(() => { throw new Error('Apple is not responding'); });
      if (!r.ok) throw new Error('Apple is not responding (' + r.status + ')');
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  const BAD = /karaoke|tribute|made famous|in the style of|cover version|originally performed|instrumental version|backing track|8-bit|lullaby|piano version/i;
  const COMP = /\bhits\b|best of|greatest|compilation|bravo|now that|essential|party|playlist|summer|charts|\bvol\.|anthems|top 40|100 songs|collection/i;
  const isComp = x => /various artists|verschiedene interpret/i.test(x.collectionArtistName || '') || COMP.test(x.collectionName || '');
  const firstArtist = a => a.split(/\s*(?:,|&|\+| feat\.? | ft\.? | x | with | und )\s*/i)[0];
  const cleanTitle = t => t.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s+/g, ' ').trim();

  async function search(term, country) {
    const url = 'https://itunes.apple.com/search?' + new URLSearchParams({ term, entity: 'song', limit: '25', country, media: 'music' });
    return (await getJson(url)).results || [];
  }

  function best(results, artist, title) {
    let top = null, topScore = 0;
    for (const x of results) {
      if (!x.previewUrl || !x.trackName) continue;
      if (BAD.test(x.trackName) || BAD.test(x.artistName || '') || BAD.test(x.collectionName || '')) continue;
      const tOk = MATCH.titleOk(x.trackName, title) || MATCH.titleOk(cleanTitle(x.trackName), cleanTitle(title));
      const an = x.artistName || '';
      const aOk = MATCH.artistOk(an, artist) || MATCH.artistOk(an.replace(/\s+(?:featuring|feat\.?|ft\.?|with)\s+.*$/i, ''), artist);
      if (!tOk) continue;
      let score = aOk ? 10 : 2;
      if (/remix|live|edit\)|acoustic|remaster/i.test(x.trackName)) score -= 1;
      // Sampler ("21 Pop Hits", "Bravo Hits" …) nur nehmen, wenn es nichts anderes gibt – sonst passt das Cover nicht
      if (isComp(x)) score -= 0.5;
      if (score > topScore) { topScore = score; top = x; }
    }
    return topScore >= 8 ? top : null;
  }

  // Cover in guter Auflösung (Apple liefert 100x100, die Adresse lässt sich hochstellen)
  const bigCover = u => u ? u.replace(/\/\d+x\d+bb\./, '/400x400bb.') : null;

  // Direkt über die Apple-Track-id (6. Feld in SONGS): so kommt die unzensierte Explicit-Version,
  // die die Suche nicht mehr liefert. Ein Track fehlt manchmal in einem Store, dann im anderen schauen.
  async function lookup(id) {
    for (const country of ['US', 'DE']) {
      const x = ((await getJson('https://itunes.apple.com/lookup?' + new URLSearchParams({ id, country }))).results || []).find(t => t.previewUrl);
      if (x) return x;
    }
    return null;
  }

  // Liefert { url, cover } oder null (nicht gefunden)
  async function resolve(artist, title, appleId) {
    try { return await find(artist, title, appleId); }
    catch (e) {   // Apple antwortet nicht: lieber der abgelaufene Eintrag als gar keiner
      const old = cache['id:' + appleId] || cache[artist + '|' + title];
      if (old) return old;
      throw e;
    }
  }
  async function find(artist, title, appleId) {
    if (appleId) {
      const k = 'id:' + appleId;
      if (fresh(k)) return cache[k];
      const x = await lookup(appleId);
      if (x) {
        cache[k] = { url: x.previewUrl, cover: bigCover(x.artworkUrl100 || x.artworkUrl60), at: Date.now() };
        saveCache();
        return cache[k];
      }
    }
    const key = artist + '|' + title;
    if (fresh(key)) return cache[key];
    if (miss.has(key)) return null;
    const terms = [firstArtist(artist) + ' ' + cleanTitle(title), cleanTitle(title)];
    let hit = null, where = 'DE';
    outer:
    for (const country of ['DE', 'US']) {
      for (const term of terms) {
        hit = best(await search(term, country), artist, title);
        if (hit) { where = country; break outer; }
      }
    }
    // Nur auf einem Sampler gefunden? Im anderen Store nach dem Original schauen (wegen des Covers)
    if (hit && isComp(hit)) {
      try {
        const alt = best(await search(terms[0], where === 'DE' ? 'US' : 'DE'), artist, title);
        if (alt && !isComp(alt)) hit = alt;
      } catch { /* dann eben der Sampler */ }
    }
    if (!hit) { miss.add(key); return null; }
    cache[key] = { url: hit.previewUrl, cover: bigCover(hit.artworkUrl100 || hit.artworkUrl60), at: Date.now() };
    saveCache();
    return cache[key];
  }

  // ---- Abspielen ----
  const audio = new Audio();
  audio.preload = 'auto';
  audio.loop = true; // Ausschnitt läuft in Schleife, bis aufgedeckt wird
  // Zweiter Spieler nur für die große Karte: Der Song der laufenden Runde behält seine Stelle
  const peek = new Audio();
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => fn());
  ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'error'].forEach(ev => audio.addEventListener(ev, emit));

  // Ausschnitt lässt sich nicht laden (Adresse veraltet): app.js schlägt den Song frisch nach
  const onDead = fn => audio.addEventListener('error', () => { if (audio.error) fn(audio.src); });

  async function play(url, fromStart) {
    peek.pause();
    if (audio.src !== url || audio.error) { audio.src = url; }   // nach einem Fehler neu laden, sonst bleibt es stumm
    else if (fromStart) audio.currentTime = 0;
    await audio.play();
  }
  function preload(url) { if ((audio.paused || audio.error) && audio.src !== url) { audio.src = url; audio.load(); } }
  const pause = () => audio.pause();
  const stop = () => { audio.pause(); try { audio.currentTime = 0; } catch { /* egal */ } };
  const state = () => ({
    playing: !audio.paused && !audio.ended && !audio.error,
    time: audio.currentTime || 0,
    duration: isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30,
    src: audio.src,
  });
  // Lautstärke mit kurzem Absenken, solange ein Klang spielt
  let vol = 1, duckF = 1, duckT = null, fadeT = null;
  const apply = () => { audio.volume = peek.volume = Math.max(0, Math.min(1, vol * duckF)); };
  const setVolume = v => { vol = Math.max(0, Math.min(1, v)); apply(); };
  function duck(factor, ms) {
    clearTimeout(duckT); clearInterval(fadeT);
    duckF = Math.min(duckF, factor); apply();
    duckT = setTimeout(() => {
      // sanft zurück, damit es nicht ruckt
      fadeT = setInterval(() => { duckF = Math.min(1, duckF + 0.12); apply(); if (duckF >= 1) clearInterval(fadeT); }, 30);
    }, ms);
  }

  async function peekPlay(url) {
    audio.pause();
    if (peek.src !== url || peek.error) peek.src = url;
    await peek.play();
  }
  const peekStop = () => peek.pause();
  const onPeek = fn => ['play', 'pause', 'ended'].forEach(ev => peek.addEventListener(ev, () => fn(!peek.paused && !peek.ended)));

  // Zusatzinfos für die große Karte (Album, Genre, Länge, Datum), nur für diese Sitzung gemerkt
  const infos = {};
  function details(appleId) {
    if (!infos[appleId]) {
      infos[appleId] = lookup(appleId).then(x => x && {
        name: x.trackName || '', album: x.collectionName || '', genre: x.primaryGenreName || '',
        ms: x.trackTimeMillis || 0, date: (x.releaseDate || '').slice(0, 10),
      }).catch(e => { delete infos[appleId]; throw e; });
    }
    return infos[appleId];
  }

  // Song noch einmal frisch nachschlagen (nach einer Apple-Sperre)
  const forget = (artist, title) => miss.delete(artist + '|' + title);
  // Tote Adresse aus dem Speicher werfen
  function drop(url) {
    for (const k in cache) if (cache[k].url === url) delete cache[k];
    saveCache();
  }

  return { resolve, details, peekPlay, peekStop, onPeek, forget, drop, onDead, play, preload, pause, stop, state, setVolume, duck, onChange: fn => listeners.add(fn) };
})();
