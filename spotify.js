// Spotify-Anbindung: Login (Authorization Code + PKCE), Songsuche, Abspielen auf deinem Spotify-Gerät.
// Es wird nichts im Browser abgespielt – die Website steuert nur deine Spotify-App fern.
'use strict';

window.SP = (() => {
  const K = k => 'jg.sp.' + k;
  const SCOPES = 'user-modify-playback-state user-read-playback-state';
  const CACHE_KEY = 'jg.trackcache.v1';

  const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const getClientId = () => (localStorage.getItem(K('clientId')) || '').trim();
  const setClientId = v => localStorage.setItem(K('clientId'), (v || '').trim());
  const getDevice = () => localStorage.getItem(K('device')) || '';
  const setDevice = v => localStorage.setItem(K('device'), v || '');

  function readTokens() {
    try { return JSON.parse(localStorage.getItem(K('tokens'))); } catch { return null; }
  }
  function saveTokens(t) {
    const old = readTokens() || {};
    localStorage.setItem(K('tokens'), JSON.stringify({
      access_token: t.access_token,
      refresh_token: t.refresh_token || old.refresh_token,
      expires_at: Date.now() + (t.expires_in || 3600) * 1000,
    }));
  }
  const isLoggedIn = () => !!(readTokens() && readTokens().refresh_token);

  function randomString(len) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    const bytes = crypto.getRandomValues(new Uint8Array(len));
    return Array.from(bytes, b => chars[b % chars.length]).join('');
  }
  async function challengeFor(verifier) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return btoa(String.fromCharCode(...new Uint8Array(hash)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function login() {
    const clientId = getClientId();
    if (!clientId) throw new Error('Keine Client-ID eingetragen.');
    const verifier = randomString(64);
    const state = randomString(16);
    localStorage.setItem(K('verifier'), verifier);
    localStorage.setItem(K('state'), state);
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      scope: SCOPES,
      code_challenge_method: 'S256',
      code_challenge: await challengeFor(verifier),
      redirect_uri: redirectUri(),
      state,
    });
    location.href = 'https://accounts.spotify.com/authorize?' + params;
  }

  // Wird beim Laden aufgerufen. Gibt eine Meldung zurück, wenn etwas schiefging.
  async function handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return null;
    history.replaceState(null, '', redirectUri());
    if (q.get('error')) return 'Spotify-Login abgebrochen (' + q.get('error') + ').';
    if (q.get('state') !== localStorage.getItem(K('state'))) return 'Spotify-Login: ungültiger Status, bitte nochmal versuchen.';
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: q.get('code'),
      redirect_uri: redirectUri(),
      client_id: getClientId(),
      code_verifier: localStorage.getItem(K('verifier')) || '',
    });
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
    });
    const data = await res.json().catch(() => ({}));
    localStorage.removeItem(K('verifier'));
    localStorage.removeItem(K('state'));
    if (!res.ok) return 'Spotify-Login fehlgeschlagen: ' + (data.error_description || data.error || res.status);
    saveTokens(data);
    return null;
  }

  async function refresh() {
    const t = readTokens();
    if (!t || !t.refresh_token) throw new Error('Nicht eingeloggt.');
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: getClientId() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { logout(); throw new Error('Spotify-Sitzung abgelaufen – bitte neu verbinden.'); }
    saveTokens(data);
  }

  async function accessToken() {
    const t = readTokens();
    if (!t) return null;
    if (Date.now() > t.expires_at - 60_000) await refresh();
    return readTokens().access_token;
  }

  class SpotifyError extends Error {
    constructor(status, message, reason) { super(message); this.status = status; this.reason = reason; }
  }

  async function api(method, path, body, retried) {
    const token = await accessToken();
    if (!token) throw new SpotifyError(401, 'Nicht mit Spotify verbunden.', 'NOT_LOGGED_IN');
    const res = await fetch('https://api.spotify.com/v1' + path, {
      method,
      headers: Object.assign({ Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !retried) { await refresh(); return api(method, path, body, true); }
    if (res.status === 429) {
      const wait = Math.min(5, Number(res.headers.get('Retry-After') || 1));
      if (!retried) { await new Promise(r => setTimeout(r, wait * 1000)); return api(method, path, body, true); }
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) {
      const e = (data && data.error) || {};
      throw new SpotifyError(res.status, e.message || ('Spotify-Fehler ' + res.status), e.reason || '');
    }
    return data;
  }

  function logout() {
    localStorage.removeItem(K('tokens'));
  }

  const me = () => api('GET', '/me');
  async function devices() {
    const d = await api('GET', '/me/player/devices');
    return (d && d.devices) || [];
  }

  async function play(uri) {
    const dev = getDevice();
    const qs = dev ? '?device_id=' + encodeURIComponent(dev) : '';
    try {
      await api('PUT', '/me/player/play' + qs, { uris: [uri], position_ms: 0 });
    } catch (e) {
      // Gespeichertes Gerät weg? Einmal ohne festes Gerät probieren.
      if (dev && e.status === 404) {
        setDevice('');
        await api('PUT', '/me/player/play', { uris: [uri], position_ms: 0 });
      } else throw e;
    }
  }
  async function pause() {
    const dev = getDevice();
    try { await api('PUT', '/me/player/pause' + (dev ? '?device_id=' + encodeURIComponent(dev) : '')); }
    catch (e) { if (e.status !== 403 && e.status !== 404) throw e; } // schon pausiert / kein Gerät
  }

  // ---------- Songsuche ----------
  function readCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; } }
  function writeCache(c) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* voll */ } }
  const cacheKey = (artist, title) => artist + '|' + title;

  function norm(s) {
    return String(s).toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/ - .*$/, ' ').replace(/feat\..*$/, ' ')
      .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const mainArtist = a => a.split(/ & |, | feat\. | x | and /i)[0];
  const BAD = /\b(live|karaoke|instrumental|cover|tribute|sped up|slowed|acoustic|remix|mix|version|re-?recorded|edit)\b/i;

  function score(item, artist, title) {
    const t = norm(title), n = norm(item.name);
    let s = 0;
    if (n === t) s += 6; else if (n.startsWith(t) || t.startsWith(n)) s += 4; else if (n.includes(t) || t.includes(n)) s += 2;
    const want = norm(artist);
    const artists = (item.artists || []).map(x => norm(x.name));
    if (artists.some(x => x && (want.includes(x) || x.includes(norm(mainArtist(artist)))))) s += 5;
    if (BAD.test(item.name) && !BAD.test(title)) s -= 4;
    const albumType = item.album && item.album.album_type;
    if (albumType === 'compilation') s -= 1;
    return s;
  }

  async function search(q) {
    const params = new URLSearchParams({ q, type: 'track', limit: '10', market: 'from_token' });
    const d = await api('GET', '/search?' + params);
    return (d && d.tracks && d.tracks.items) || [];
  }

  // Liefert {uri, id} oder null (nicht gefunden).
  async function resolve(artist, title) {
    const cache = readCache();
    const key = cacheKey(artist, title);
    if (key in cache) return cache[key];
    const cleanTitle = title.replace(/["“”]/g, '').replace(/\s*\(.*?\)\s*/g, ' ').trim() || title;
    const a = mainArtist(artist).replace(/["“”]/g, '');
    let items = await search(`track:${cleanTitle} artist:${a}`);
    if (!items.length) items = await search(`${cleanTitle} ${a}`);
    let best = null, bestScore = -99;
    for (const it of items) {
      const s = score(it, artist, title);
      if (s > bestScore) { best = it; bestScore = s; }
    }
    const result = best && bestScore >= 5 ? { uri: best.uri, id: best.id } : null;
    cache[key] = result;
    writeCache(cache);
    return result;
  }

  return {
    redirectUri, getClientId, setClientId, getDevice, setDevice, isLoggedIn,
    login, handleRedirect, logout, me, devices, play, pause, resolve, SpotifyError,
  };
})();
