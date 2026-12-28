// Prüft, ob Titel und Interpret richtig geraten wurden – großzügig bei Schreibweise und kleinen Tippfehlern.
'use strict';

window.MATCH = (() => {
  // Bandnamen mit „&“ oder Komma, die NICHT in einzelne Artists zerlegt werden dürfen
  const BANDS = ['Earth, Wind & Fire', 'Lilly Wood & The Prick', 'Huey Lewis & The News', 'Jive Bunny & The Mastermixers', 'AC/DC', 'HUNTR/X'];

  const ARTIST_ALIASES = {
    'Daryl Hall & John Oates': ['Hall & Oates'],
    'Puff Daddy & Faith Evans': ['Diddy', 'P. Diddy'],
    'The Notorious B.I.G.': ['Biggie', 'Biggie Smalls'],
    'Run-D.M.C.': ['Run DMC'],
    'MC Hammer': ['Hammer'],
    'HUNTR/X': ['Huntrix'],
    'Bizarrap & Quevedo': ['Bzrp'],
    'Santana': ['Carlos Santana', 'Rob Thomas'],
    'Christina Aguilera, Lil\' Kim, Mýa & P!nk': ['Pink'],
    'Schnappi': ['Joy Gruttmann'],
    'Jay-Z & Alicia Keys': ['Jay Z'],
  };

  const TITLE_ALIASES = {
    'Another Brick in the Wall, Pt. 2': ['Another Brick in the Wall'],
    'Quevedo: Bzrp Music Sessions, Vol. 52': ['Quevedo', 'Bzrp Music Sessions 52', 'Music Sessions 52'],
    'Bruttosozialprodukt': ['Wir steigern das Bruttosozialprodukt'],
    '(Everything I Do) I Do It for You': ['Everything I Do'],
    'Mambo No. 5 (A Little Bit of...)': ['Mambo Number 5', 'Mambo Nr 5'],
    'Major Tom (völlig losgelöst)': ['Völlig losgelöst'],
    'The Ketchup Song (Aserejé)': ['Aserejé', 'Ketchup Song'],
    'Born Slippy .NUXX': ['Born Slippy'],
    'Flashdance... What a Feeling': ['What a Feeling', 'Flashdance'],
    'Don\'t You (Forget About Me)': ['Forget About Me'],
    'Single Ladies (Put a Ring on It)': ['Put a Ring on It'],
    'MONTERO (Call Me By Your Name)': ['Call Me By Your Name'],
    'A Bar Song (Tipsy)': ['Tipsy'],
    'Nuthin\' but a "G" Thang': ['Nothing but a G Thang'],
    'Sadeness (Part I)': ['Sadeness'],
  };

  function norm(s, dropBrackets) {
    let x = String(s).toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (dropBrackets) x = x.replace(/\(.*?\)|\[.*?\]/g, ' ');
    x = x.replace(/&/g, ' and ').replace(/\bund\b/g, 'and');
    x = x.replace(/\bfeaturing\b.*$|\bfeat\.?\b.*$|\bft\.?\b.*$/, ' ').trim();
    x = x.replace(/^the\s+/, '');
    return x.replace(/[^a-z0-9]/g, '');
  }

  // Zahl der Tippfehler zwischen zwei Wörtern (Levenshtein), auch für lyrics.js
  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  // Erlaubte Tippfehler je nach Länge der richtigen Antwort
  const tolerance = len => (len <= 3 ? 0 : len <= 9 ? 1 : 2);
  const close = (input, target) => !!input && !!target && lev(input, target) <= tolerance(target.length);

  const uniq = arr => [...new Set(arr.filter(Boolean))];

  function splitArtists(s, protect) {
    let x = String(s);
    const saved = [];
    if (protect) BANDS.forEach((b, i) => { if (x.includes(b)) { x = x.replace(b, `§${i}§`); saved.push(i); } });
    return x.split(/\s*(?:,|&|\+|\/| featuring | feat\.? | ft\.? | x | und | and | with )\s*/i)
      .map(p => p.replace(/§(\d+)§/g, (_, i) => BANDS[+i]).trim())
      .filter(Boolean);
  }

  function titleTargets(title) {
    return uniq([norm(title, true), norm(title, false), ...(TITLE_ALIASES[title] || []).map(t => norm(t, false))]);
  }
  function artistTargets(artist) {
    const parts = splitArtists(artist, true);
    const out = [norm(artist, false)];
    parts.forEach(p => { out.push(norm(p, false)); out.push(norm(p.replace(/^dj\s+/i, ''), false)); });
    (ARTIST_ALIASES[artist] || []).forEach(a => out.push(norm(a, false)));
    return uniq(out);
  }

  function titleOk(input, title) {
    const ins = uniq([norm(input, true), norm(input, false)]);
    const targets = titleTargets(title);
    return ins.some(i => targets.some(t => close(i, t)));
  }

  function artistOk(input, artist) {
    if (!String(input).trim()) return false;
    const targets = artistTargets(artist);
    if (targets.some(t => close(norm(input, false), t))) return true;
    // Mehrere Artists eingegeben: jeder muss stimmen (einer reicht, beide gehen auch)
    const parts = splitArtists(input, false).map(p => norm(p, false)).filter(Boolean);
    return parts.length > 0 && parts.every(p => targets.some(t => close(p, t)));
  }

  // ---------- Großzügige Prüfung fürs Raten (Vorbild: Krillion) ----------
  // titleOk/artistOk oben bleiben streng – damit sucht music.js die richtigen Ausschnitte.
  // Beim Raten zählt dagegen: ähnlich geschrieben, ein paar Tippfehler, Teilantworten.

  // Wörter wie norm(), aber mit Leerzeichen. swap: „$“ als s und „!“ als i lesen (P!nk, Ke$ha), sonst fallen sie weg (Wham!)
  function words(s, dropBrackets, swap) {
    let x = String(s);
    if (swap) x = x.replace(/\$/g, 's').replace(/!/g, 'i');
    x = x.toLowerCase().replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (dropBrackets) x = x.replace(/\(.*?\)|\[.*?\]/g, ' ');
    x = x.replace(/&/g, ' and ').replace(/\bund\b/g, 'and');
    x = x.replace(/\bfeaturing\b.*$|\bfeat\.?\b.*$|\bft\.?\b.*$/, ' ');
    x = x.replace(/'/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the\s+/, '');
    return x ? x.split(' ') : [];
  }
  // Klang statt Schreibweise: ph=f, ck/c=k, z=s, y=i, ue=u, doppelte Buchstaben zählen einfach
  const sound = x => x.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k')
    .replace(/qu/g, 'kw').replace(/z/g, 's').replace(/y/g, 'i').replace(/ie/g, 'i')
    .replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/h(?![aeiou])/g, '').replace(/(.)\1+/g, '$1');
  // Mehr Tippfehler erlaubt als bei der strengen Prüfung
  const looseTol = len => (len <= 4 ? 0 : len <= 6 ? 1 : len <= 10 ? 2 : len <= 16 ? 3 : 4);
  function near(input, target) {
    if (!input || !target) return false;
    if (input.length < 2 || target.length < 2) return input === target;   // ein Zeichen: nur exakt („X“)
    if (lev(input, target) <= looseTol(target.length)) return true;
    const a = sound(input), b = sound(target);
    return lev(a, b) <= looseTol(b.length);
  }
  const join = ws => ws.join('');
  // Eingabe und Lösung laufen durch dieselbe Vereinfachung, jeweils in beiden Lesarten (#37)
  const readings = (s, dropBrackets) => (/[$!]/.test(s) ? [true, false] : [false]).map(swap => words(s, dropBrackets, swap));
  const spellings = s => uniq([...readings(s, true), ...readings(s, false)].map(join));
  // Genau so geschrieben zählt immer, auch wenn nur Sonderzeichen drin sind („//“)
  const same = (a, b) => { const f = x => String(x).trim().toLowerCase().normalize('NFC'); return !!f(a) && f(a) === f(b); };

  // Passt die Eingabe auf ein zusammenhängendes Stück, das genug vom Ganzen abdeckt?
  // Der Anfang darf kürzer sein („Atemlos“), ein Stück aus der Mitte muss mehr abdecken
  function nearPart(input, ws, share, startShare = share) {
    const total = join(ws).length;
    for (let i = 0; i < ws.length; i++) {
      for (let j = i + 1; j <= ws.length; j++) {
        const part = join(ws.slice(i, j));
        const need = i === 0 ? Math.max(6, total * startShare) : Math.max(4, total * share);
        if (part.length >= need && near(input, part)) return true;
      }
    }
    return false;
  }

  function titleLoose(input, title) {
    if (same(input, title)) return true;
    const ins = spellings(input);
    if (!ins.length) return false;
    const targets = uniq([...titleTargets(title), ...spellings(title)]);
    if (ins.some(i => targets.some(t => near(i, t)))) return true;
    // Teil des Titels, z. B. „Über sieben Brücken“ oder „Can't Get You Out“
    const variants = [...readings(title, true), ...readings(title, false), ...(TITLE_ALIASES[title] || []).map(t => words(t, false))];
    return ins.some(i => i.length >= 4 && variants.some(ws => nearPart(i, ws, 0.55, 0.33)));
  }

  function artistPartOk(input, artist) {
    const ins = uniq(readings(input, false).map(join));
    if (!ins.length) return false;
    const names = [...splitArtists(artist, true), ...(ARTIST_ALIASES[artist] || [])];
    const targets = uniq([...artistTargets(artist), ...[artist, ...names].flatMap(n => readings(n, false).map(join))]);
    if (ins.some(i => targets.some(t => near(i, t)))) return true;
    // Bei Personen reicht Vor- oder Nachname („Kylie“, „Bourani“), bei Bands ein großer Teil
    return names.flatMap(n => readings(n, false)).some(ws => {
      if (ws.length < 2) return false;
      const last = ws[ws.length - 1];
      return ins.some(i => ws.some(w => (w.length >= 5 || (w === last && w.length >= 4)) && near(i, w))
        || (i.length >= 4 && nearPart(i, ws, 0.5)));
    });
  }

  function artistLoose(input, artist) {
    if (!String(input).trim()) return false;
    if (same(input, artist) || artistPartOk(input, artist)) return true;
    // Mehrere Artists eingegeben: jeder muss stimmen (einer reicht, beide gehen auch)
    const parts = splitArtists(input, false).filter(p => join(words(p, false)));
    return parts.length > 0 && parts.every(p => artistPartOk(p, artist));
  }

  function check(guess, artist, title) {
    const t = titleLoose(guess.t || '', title);
    const a = artistLoose(guess.a || '', artist);
    return { title: t, artist: a, ok: t && a };
  }

  return { check, titleOk, artistOk, titleLoose, artistLoose, norm, lev };
})();
