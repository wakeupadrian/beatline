// Musik ohne Konto: 30-Sekunden-Ausschnitte über die öffentliche Apple-Musiksuche (iTunes Search API).
// Abgespielt wird direkt im Browser. Gefundene Ausschnitte werden im Browser gemerkt.
'use strict';

window.MUSIC = (() => {
  const CACHE_KEY = 'jg.itcache.v1';
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { cache = {}; }
  const saveCache = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* voll – egal */ } };

  const BAD = /karaoke|tribute|made famous|in the style of|cover version|originally performed|instrumental version|backing track|8-bit|lullaby|piano version/i;
  const firstArtist = a => a.split(/\s*(?:,|&|\+| feat\.? | ft\.? | x | with | und )\s*/i)[0];
  const cleanTitle = t => t.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s+/g, ' ').trim();

  async function search(term, country) {
    const url = 'https://itunes.apple.com/search?' + new URLSearchParams({ term, entity: 'song', limit: '25', country, media: 'music' });
    const r = await fetch(url);
    if (!r.ok) throw new Error('Apple-Suche antwortet nicht (' + r.status + ')');
    return (await r.json()).results || [];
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
      if (score > topScore) { topScore = score; top = x; }
    }
    return topScore >= 9 ? top : null;
  }

  // Liefert { url } oder null (nicht gefunden)
  async function resolve(artist, title) {
    const key = artist + '|' + title;
    if (key in cache) return cache[key];
    const terms = [firstArtist(artist) + ' ' + cleanTitle(title), cleanTitle(title)];
    let hit = null;
    outer:
    for (const country of ['DE', 'US']) {
      for (const term of terms) {
        hit = best(await search(term, country), artist, title);
        if (hit) break outer;
      }
    }
    cache[key] = hit ? { url: hit.previewUrl } : null;
    saveCache();
    return cache[key];
  }

  // ---- Abspielen ----
  const audio = new Audio();
  audio.preload = 'auto';
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => fn());
  ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'error'].forEach(ev => audio.addEventListener(ev, emit));

  async function play(url, fromStart) {
    if (audio.src !== url) { audio.src = url; }
    else if (fromStart) audio.currentTime = 0;
    await audio.play();
  }
  function preload(url) { if (audio.paused && audio.src !== url) { audio.src = url; audio.load(); } }
  const pause = () => audio.pause();
  const stop = () => { audio.pause(); try { audio.currentTime = 0; } catch { /* egal */ } };
  const state = () => ({
    playing: !audio.paused && !audio.ended,
    time: audio.currentTime || 0,
    duration: isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30,
    src: audio.src,
  });
  const setVolume = v => { audio.volume = Math.max(0, Math.min(1, v)); };

  return { resolve, play, preload, pause, stop, state, setVolume, onChange: fn => listeners.add(fn) };
})();
