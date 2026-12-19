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

  function check(guess, artist, title) {
    const t = titleOk(guess.t || '', title);
    const a = artistOk(guess.a || '', artist);
    return { title: t, artist: a, ok: t && a };
  }

  return { check, titleOk, artistOk, norm };
})();
