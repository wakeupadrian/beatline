# Beatline – Projektdoku für Claude

Musik-Zeitstrahl-Spiel im Browser: Ein 30-Sekunden-Ausschnitt läuft, man legt die Karte an die richtige Stelle seines Zeitstrahls und tippt Titel und Interpret. Wer zuerst 10 Karten in richtiger Reihenfolge hat, gewinnt. Das Prinzip ist an Hitster angelehnt, Name, Regeln und Look sind eigene. Früher hieß das Spiel „Jahrgang“ (Repo `hitster`); seit 19.12.2026 heißt es **Beatline**. Der lokale Ordner heißt weiterhin `jahrgang/`.

- **Live:** https://wakeupadrian.github.io/beatline/ (GitHub Pages, Branch `main`, Ordner-Root). Die alte Adresse `/hitster/` funktioniert nicht mehr.
- **Repo:** https://github.com/wakeupadrian/beatline (öffentlich)
- **Spieleranleitung:** `ANLEITUNG.md` (englisch, für Spieler). Diese Datei hier ist für Entwickler.
- **Sprache:** Oberfläche komplett **englisch**. Code-Kommentare und Commit-Messages deutsch.

## Arbeitsregeln (vom Projektinhaber)

Die Regeln gelten für Claude. „Fragen“ und „Go“ heißen immer: die Person, die gerade mit Claude arbeitet (Adrian oder Leon). Sagt sie Ja, geht es los. Mit dem jeweils anderen muss sich niemand vorher absprechen.

1. **Regeländerungen erst erklären, dann bauen.** Neue oder geänderte Spielregeln zuerst kompakt beschreiben und auf ein ausdrückliches Go warten.
2. **„Merk dir …“** heißt: nur notieren, nicht umsetzen.
3. **Nie ungefragt committen oder pushen.** „Erst selbst testen“ heißt: lokal lassen. Push = sofort live für alle Mitspieler.
4. Git-Identität: `wakeupadrian` mit der noreply-Adresse `wakeupadrian@users.noreply.github.com`, nie eine private Mail. Commits enden mit der Claude-Co-Author-Zeile.
5. **Profilbilder nie reinzoomen.** Immer das größtmögliche Quadrat nehmen und auf die Person zentrieren, sodass sie komplett zu sehen ist. Breite Gruppenfotos bekommen lieber einen dunklen Rand oben und unten, als dass jemand abgeschnitten wird.
6. Nur frei lizenzierte Bilder (z. B. Wikimedia Commons) mit Nachweis in `avatars/CREDITS.md`, oder Bilder, die der Inhaber selbst liefert.

## Zusammenarbeit über GitHub-Issues

Am Spiel arbeiten zwei Leute, jeweils mit Claude: **Adrian** (`wakeupadrian`, Inhaber des Repos) und **Leon** (`LeonHoehn`). Damit beide sehen, was neu ist, was gerade läuft und wer sich worum kümmert, läuft **jede Neuerung über ein Issue** in `wakeupadrian/beatline`.

- **Neue Idee, neues Feature, Bug, Änderungswunsch:** Wenn der Nutzer Claude so etwas vorschlägt, legt Claude direkt ein Issue an, ohne extra nachzufragen. Vorher mit `gh issue list -R wakeupadrian/beatline --state all` prüfen, ob es schon eins gibt. Wenn ja, das bestehende nutzen.
- **Inhalt:** kurzer Titel, im Text was gewünscht ist, warum, und woran man sieht, dass es fertig ist. Mehrere Ideen in einer Nachricht = mehrere Issues.
- **Zuweisen:** Claude weist das Issue gleich der Person zu, die gerade mit Claude arbeitet (`gh issue edit <nr> --add-assignee @me`). Nennt der Nutzer jemand anderen, dann diese Person.
- **Vor dem Bauen:** Das Issue ansehen. Ist es der anderen Person zugewiesen, nicht anfangen, sondern nachfragen. Damit kommt sich keiner in die Quere.
- **Arbeiten:** Pro Issue ein eigener Branch vom aktuellen `main`, benannt `<stichwort>-<nr>` (z. B. `zoom-2`). Erst `git pull`, weil auch die Songwünsche-Action auf `main` committet.
- **Abschließen:** Pull Request mit `Fixes #<nr>` im Text. Beim Merge schließt GitHub das Issue automatisch. Merge = sofort live, also nur getestet und erst, wenn die Person, die gerade mit Claude arbeitet, Ja sagt.
- **Stand der Dinge:** Offene Issues zeigen, was ansteht und wer dran ist. Fragt der Nutzer „was steht an?“ oder „was ist neu?“, erst die Issues lesen.
- Regel 1 gilt weiter: Bei neuen Spielregeln wird das Issue sofort angelegt, gebaut wird aber erst nach dem ausdrücklichen Go.

## Technik auf einen Blick

- **Reines statisches HTML/CSS/JS**, kein Build, kein Framework, keine Abhängigkeiten außer `mqtt.js` vom CDN (unpkg, mit SRI-Hash).
- **Lokal starten:** `Beatline starten.command` doppelklicken, oder `python3 -m http.server 8765 --bind 127.0.0.1` im Ordner. Dann http://127.0.0.1:8765/.
- **Musik:** iTunes Search API (`itunes.apple.com/search`), 30-s-`previewUrl` direkt im `<audio>`. Kein Konto, kein Spotify (Spotify wurde bewusst entfernt: brauchte Premium und Login).
- **Online:** öffentlicher MQTT-Broker HiveMQ (`wss://broker.hivemq.com:8884/mqtt`), Host-autoritativ.
- **Speicher:** alles in `localStorage`, kein Server.
- **Seiten-Zoom** (`fitZoom()` in `app.js`): Die Seite skaliert sich per CSS-`zoom` auf `<html>` selbst aufs Fenster, damit niemand Cmd +/– braucht (geht auf dem iPad nicht). Jede Ansicht hat eine Zielhöhe (`ZOOM_H`); Fenster bis 760 px Breite (Handy hochkant) bleiben ohne Zoom. Folgen für neuen Code:
  - In `style.css` keine `vh`/`vw`, sondern `calc(var(--vh, 1vh) * N)` bzw. `--vw`.
  - In JS Maße über `box(el)` statt `getBoundingClientRect()` und `ptX(e)`/`ptY(e)` statt `clientX`/`clientY`, sonst sitzen gezogene Karten neben dem Finger.
- **Cache-Busting:** In `index.html` hängt an jedem Script/CSS `?v=<Zeitstempel>`. Nach jeder Änderung hochzählen, sonst sehen Spieler (und GitHub Pages) alte Dateien:
  ```bash
  v=$(date +%s) && sed -i '' -E "s/\?v=[0-9]+/?v=$v/g" index.html
  ```
  `avatars.js` hat in den Bild-`src` ebenfalls `?v=`.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Seite, lädt die Scripts in dieser Reihenfolge: songs → playlist → hiphop → german → match → sfx → music → mqtt (CDN) → avatars → net → app |
| `app.js` | Spiellogik, Zustand, alle Ansichten, Aktionen, Drag & Drop, Online-Anbindung (~1950 Zeilen, in Abschnitte `// ---------- … ----------` gegliedert) |
| `songs.js` | `window.SONGS`: 515 Chart-Songs |
| `playlist.js` | hängt 1.979 Songs aus Adrians Spotify-Playlist an `SONGS` an (Charts-Feld `"A"`, Deck „Adrian's playlist“) |
| `hiphop.js` | Deck „Hiphop & RnB“: `HIPHOP_FROM_PLAYLIST` (Apple-ids von 984 Songs aus `playlist.js`, nicht doppelt gespeichert) + 442 eigene Songs mit Charts-Feld `"H"`. Zusammen 1.425 Karten (eine Apple-id steht in `playlist.js` doppelt, zählt einmal) |
| `german.js` | Deck „German charts“, nur deutschsprachige Songs: `GERMAN_FROM_CHARTS` (Apple-ids von 73 Songs aus `songs.js` und 3 aus `hiphop.js`, nicht doppelt gespeichert) + 78 eigene Songs mit Charts-Feld `"G"`. Zusammen 154 Karten |
| `match.js` | `window.MATCH`: großzügige Prüfung von getipptem Titel/Interpret |
| `music.js` | `window.MUSIC`: sucht Ausschnitt + Cover bei Apple, Cache in localStorage |
| `sfx.js` | Einlogg-Sound (Arcade) und Timer-Piepen per WebAudio, senkt den Song kurz ab (Ducking) |
| `net.js` | `window.NET`: Online-Räume über MQTT |
| `avatars.js` | `window.AVATARS`: Profilbild-Pool |
| `avatars/` | 256×256-JPGs + `CREDITS.md` (Lizenznachweise, muss bleiben) |
| `style.css` | Design inkl. Dark Mode (`[data-theme=dark]`) |
| `ANLEITUNG.md` | Spieleranleitung (englisch) |
| `Beatline starten.command` | Startet den lokalen Server auf Port 8765 |

## Spielregeln (so wie sie im Code umgesetzt sind)

- 2–8 Spieler, solo oder in Teams. Reihenfolge wird zufällig gezogen, dann im Uhrzeigersinn.
- **Teams:** höchstens 4 mit festen Farben (`TEAMS`: Rot, Blau, Lila, Grün). Im Warteraum sitzt jeder einzeln mit eigenem Bild und `team`-Index; Teamwahl durch Tippen auf den eigenen Platz, Host kann Gäste verschieben, „Shuffle teams“ verteilt gleichmäßig. Beim Start fasst `startGame()` jedes Team zu einem Spieler-Eintrag zusammen: gemeinsamer Zeitstrahl, gemeinsame Token, `crew` (Bilder aller Mitglieder) und `cids` (jedes Mitglied darf vom eigenen Gerät aus spielen, siehe `controls()`). Mindestens 2 besetzte Teams.
- Jeder startet mit **1 Token** und einer **verdeckten Startkarte**. Die Startkarten werden reihum gespielt: Titel + Interpret richtig = +1 Token, dann wird aufgedeckt (Phasen `start` → `start-result`).
- **Zug** (`place`): Ausschnitt hören → verdeckte Karte in den eigenen Zeitstrahl ziehen → Titel und Interpret tippen → **Log in**.
  - Titel **und** Interpret richtig = +1 Token, egal ob die Position stimmt. Nur der aktive Spieler kann so Token verdienen. Kein Token-Limit.
- **Token-Phase** (`tokens`, `TIMER_MS = 10_000`): Die anderen haben 10 s, um einen Token in die Lücke zu ziehen, wo der Song ihrer Meinung nach hingehört. Pro Lücke gilt: wer zuerst kommt. Hat niemand sonst Token, wird sofort aufgedeckt.
- **Aufdecken** (`result`): Richtig gelegt → Karte bleibt. Falsch, aber ein Token liegt richtig → dessen Besitzer bekommt die Karte. Sonst Ablagestapel. **Gelegte Token sind immer weg.** Token kann man nur zum Legen benutzen.
- Gleiches Jahr wie eine liegende Karte → darf direkt davor oder dahinter.
- **Schwierigkeit „Month/Year“:** Karten zeigen „Mar 2021“, sortiert wird nach Jahr + Monat, nur exakt gleicher Monat darf auf beide Seiten. Nur Songs mit bekanntem Monat kommen in den Stapel.
- **Sieg:** zuerst `target` Karten (Standard 10, Startkarte zählt).
- **Erkennung** (`match.js`): Groß/klein, Akzente, Satzzeichen, „The“ und Klammerzusätze egal; Tippfehler je nach Länge (bis 4 Buchstaben bei langen Namen), Lautähnlichkeit; beim Titel reicht der Anfang oder ein großer Teil; beim Interpreten Vor- oder Nachname bzw. einer der Featured-Artists. Wörter bis 4 Buchstaben müssen exakt sein.

## Datenformate

**Song** (`songs.js`): `[Jahr, "Interpret", "Titel", Charts, Monat, Apple-id]`
- `Charts`: `"DE"`, `"US"`, `"B"` (beide) oder `"A"` (Adrian's playlist, nur in `playlist.js`; erscheint nur in diesem Deck und die Chart-Decks enthalten sie nicht) oder `"H"` (nur im Deck „Hiphop & RnB“, `hiphop.js`) oder `"G"` (nur im Deck „German charts“, `german.js`). Welche Karten in welches Deck kommen, entscheidet `inDeck(market, song, index)` in `app.js`; das Deck „Hiphop & RnB“ ist die Menge `HIPHOP`, das Deck „German charts“ die Menge `GERMAN`. Englische `"DE"`-Hits (z. B. Modern Talking) sind nur noch in „Charts – 50 years“.
- `german.js`: Jahr = Chart-Jahr; Monat nur, wenn Apples Veröffentlichungsdatum zum Jahr passt (bzw. ein Jahr früher liegt, dann zählt das frühere). Sonst `0`: 39 der 78 neuen Songs haben keinen Monat und fehlen im Modus Month/Year.
- `Monat`: 1–12 = Monat der Erstveröffentlichung der Single, `0` = unbekannt (Song fehlt dann im Modus Month/Year). 492 von 515 haben einen Monat.
- `playlist.js` wird nach `songs.js` geladen und hängt hinten an, damit die Indizes der Chart-Songs gleich bleiben. Jahr/Monat dort = Veröffentlichung von Album bzw. Single laut Apple Music; ausgegraute Spotify-Titel und Songs ohne Datum sind nicht drin.
- `Apple-id`: Track-Nummer bei Apple Music, bevorzugt die **Explicit-Version** (die Apple-Suche liefert nur noch zensierte). Alle Songs haben eine; Songs ganz ohne Apple-Vorschau wurden entfernt (u. a. Tic Tac Toe, „Wir sind wir“, „Horny '98“, „Friesenjung“ – davon gibt es bei Apple nur Klingelton/Sped-up). Bei der Auswahl werden Remixe, Live-, DJ-Mix-, Sped-up- und Neuaufnahme-Versionen gemieden; wo Apples Suche nur solche zeigt, wurde das Original über die Songliste des Künstlers bzw. das Originalalbum gesucht. Neue Songs ohne id gehen auch, dann sucht das Spiel nach Interpret + Titel.
- Die **Karten-id ist der Index in `SONGS`**. Zeilen einfügen/verschieben ändert Indizes, laufende gespeicherte Partien passen dann nicht mehr (nur ein lokales Problem, nach Neustart der Partie ok).
- Jahre stammen ursprünglich aus Modellwissen; Monate aus der Wikipedia-Infobox (vor Wikidata, weil Wikidata-P577 oft Chart- statt Release-Daten hat). Bei Widerspruch zwischen Quellen wurde das frühere Datum genommen.

**Profilbild** (`avatars.js`): `{ id, name, src, tags }`
- `id` wird gespeichert und online verschickt → kurz halten und **nie ändern**.
- `name` + `tags` sind durchsuchbar (Suche ignoriert Akzente).
- Stand: 31 Bilder `p01`–`p31` (Pinterest-Pinnwand des Inhabers, mit Künstlernamen benannt) + 115 Künstlerfotos (`<slug>-<n>`, 51 Künstler, Wikimedia Commons). Für Samra und The Notorious B.I.G. gibt es keine freien Fotos.

## Zustand und Architektur (`app.js`)

- **`S`** = Spielzustand, gespeichert in `localStorage['jg.state.v2']` (Gäste speichern nicht).
  - `S.screen`: `'home' | 'room' | 'game' | 'over'`
  - `S.settings`: `{ teams, target, market: 'ALL'|'DE'|'US'|'ADRIAN', difficulty: 'year'|'month', from, to, teamCount, players: [{name, avatar, team, cid}] }`
    - `market` ist das Deck. Anzeigenamen stehen in `MARKETS`, Beschreibungen in `MARKET_INFO`.
  - `S.game`: `{ teams, target, months, deck, discard, players: [{name, avatar, members, color, tokens, timeline, start, cid, crew?, cids?}], turn, startPlayer, startDone, round, phase, current, slot, guess, check, challenges: [{p, slot}], timerEnd, result, log, winner }`
- **`U`** = reiner Oberflächenzustand (Modals, Drag, Animationen, Track-Cache), wird nicht gespeichert.
- **Rendern:** `render()` baut die ganze Seite per `innerHTML` neu. Fokus und Textauswahl werden über Element-ids wiederhergestellt. Reihenfolge der Ansichten: Gast verbindet sich → `connectingView`, Einladungslink → `joinView`, `game` → `gameView`, `over` → `overView`, `room`/online → `roomView`, sonst `homeView`. Darüber `modals()` (Platz bearbeiten, Raumeinstellungen, Bildauswahl, Toast).
- **Klicks:** Event-Delegation über `data-act="…"` → Objekt `ACTIONS`. Eingabefelder über `data-bind`. Aktionen in `HOST_ONLY` darf online nur der Host.
- **Spielzüge:** `game(act, data)` → lokal/Host führt `runGame()` aus, Gast schickt per `NET.sendAction` an den Host. Jede Aktion trägt `key = phaseKey(g)`; veraltete Aktionen (jemand war schneller) werden ignoriert. `controls(p, from)` prüft, ob ein Gerät für Spieler `p` handeln darf.
- **Reihenfolge-Logik:** `when(id)` liefert den Sortierwert (Jahr bzw. Jahr·12+Monat im Monatsmodus), `slotValid()`, `insertSorted()`, `dateLabel(id)` für die Kartenbeschriftung.
- **Musik:** Startet automatisch und läuft in Schleife bis zum Aufdecken; blockiert der Browser Autoplay, Plattenspieler antippen.
  - `prefetchAhead()` schlägt die nächsten Karten (offene Startkarten + oberste Stapelkarte) vorab nach: gefunden → nächster Zug ohne Wartezeit, ohne Vorschau → still aussortiert (`U.dead`, kommt beim Neumischen nicht zurück).
  - Antwortet Apple nicht (z. B. Sperre wegen zu vieler Anfragen, HTTP 429), wartet `retryTrack()` 3/6/12/20 s und versucht denselben Song erneut. Ab 3 „nicht gefunden“ am Stück wird ebenfalls gewartet statt übersprungen.
  - „Nicht gefunden“ wird nur pro Sitzung gemerkt, nie dauerhaft im Cache.
  - Optionales 6. Song-Feld = Apple-Track-id: dann `lookup?id=` statt Suche (liefert die unzensierte Explicit-Version, die die Suche nicht mehr findet).

## Online-Modus (`net.js`)

- Topics: `jahrgang-q7x2k/v1/<RAUMCODE>/{state,act,hello}` (alter Name bewusst behalten, genau wie die localStorage-Schlüssel `jg.*`: sonst gingen gespeicherte Profile, Spielstände und offene Räume verloren). Raumcode = 5 Zeichen ohne verwechselbare Buchstaben.
- **Host** rechnet das Spiel, abonniert `act` + `hello`, veröffentlicht den Stand als retained `state` (`publicState()`: Stapel nur als Anzahl, verdeckte Karte als `-1`, damit Gäste nichts sehen).
- **Gast** abonniert nur `state`, schickt Züge über `act` und meldet sich mit `hello {cid, name, avatar}`.
- **Songdaten kommen vom Host:** `publicState()` schickt in `game.songs` die Song-Zeilen aller Karten mit, die Gäste sehen dürfen (Zeitstrahlen, aufgedeckte Karte; die verdeckte nie). Gäste lesen Karten über `songOf(id)` daraus statt aus ihrer eigenen `SONGS`-Liste. Grund: Die Karten-id ist ein Index; hat ein Gerät eine andere Version von `songs.js`/`playlist.js` geladen (z. B. alter Tab oder Songs entfernt), zeigte der Gast sonst falsche Titel, Interpreten und Jahre.
- `cid` = zufällige Geräte-id in `localStorage['jg.cid']`; Rolle/Raum in `jg.net`, damit Neuladen wieder in den Raum führt.
- Einladungslink: `?room=CODE` (altes `?raum=` geht auch).
- Achtung: Der Broker ist öffentlich, wer den Code kennt, kann mitlesen. Der Host muss die Seite offen halten.

## Song-Suche und Songwünsche

- **Suchleiste** „Is my song in Beatline?“ auf dem Startbildschirm und im Warteraum (`songCheck()` in `app.js`): sucht in allen Decks, zeigt bis zu 5 Treffer mit den Decks, in denen der Song ist (`songIndex()` fasst gleiche Songs aus mehreren Dateien zusammen). Ohne Treffer oder „Not the one you mean?“ → **Suggest**.
- **Wunsch abschicken:** `NET.wish(text)` legt ihn als retained Nachricht auf einem eigenen Topic `jahrgang-q7x2k/wishes/v1/<zufällig>` beim HiveMQ-Broker ab. Kein Schlüssel im Spiel-Code.
- **Abholen:** Die GitHub Action `.github/workflows/songwuensche.yml` läuft alle 6 Stunden (oder von Hand unter „Actions“), holt mit `.github/scripts/songwuensche.py` alle Wünsche, hängt neue als `- [ ] Datum · \`Wunsch\`` an `SONGWUENSCHE.md` an, pusht auf `main` und löscht die Wünsche danach auf dem Broker. Doppelte Wünsche werden nur einmal eingetragen.
- Grenzen: Der Broker garantiert nicht, dass retained Nachrichten liegen bleiben; Wünsche sind öffentlich lesbar. GitHub schaltet zeitgesteuerte Actions nach 60 Tagen ohne Aktivität im Repo ab (unter „Actions“ wieder einschalten).

## localStorage-Schlüssel

`jg.state.v2` (Spiel), `jg.profile` (Name + Bild-id), `jg.net` (Online-Rolle/Raum), `jg.cid` (Geräte-id), `jg.itcache.v3` (gefundene Apple-Ausschnitte + Cover), `jg.volume`, `jg.theme`.

## Testen

- Es gibt keine automatischen Tests. Im Browser testen und auf Konsolenfehler achten.
- Der Inhaber spielt selbst auf `127.0.0.1:8765`. Zum Testen lieber `http://localhost:8765/` nehmen (eigener localStorage, sein Spielstand bleibt unberührt).
- Online-Test mit zwei Ursprüngen, z. B. Host auf `localhost:8765`, Gast auf einem zweiten Server `127.0.0.1:8766`.
- `node` ist auf dem Rechner nicht installiert; Python 3 und Swift schon.

## Stand der Entwicklung (21.12.2026)

**Live** (alles gepusht, Stand 21.12.2026):
- Tisch-Design mit Plattenspieler und Covern, Token-Ablage, Drag & Drop, Sounds, Einstellungen (⚙) mit Lautstärkereglern, großzügige Erkennung, Online-Räume.
- Startbildschirm (Online / Local / Join room + „Edit profile“), Warteraum am Tisch mit Plätzen, Room settings, Einladungsseite.
- Ganze Oberfläche auf Englisch, `ANLEITUNG.md` englisch.
- Profilbilder: Pool mit 146 Bildern, Auswahlfenster mit Suche.
- Schwierigkeit Year / Month/Year inkl. Monatsdaten in `songs.js`.
- Decks „Charts – 50 years“, „German charts“ (154 deutschsprachige Songs, `german.js`), „US charts“, „Adrian's playlist“ (1.979 Songs, `playlist.js`) und „Hiphop & RnB“ (1.425 Songs, `hiphop.js`: Hip-Hop/R&B-Charthits 1979–heute + Rap aus Adrians Playlists ab ca. 5 Mio. monatlichen Hörern), jeweils mit Beschreibung.
- Team-Modus mit bis zu 4 Farbteams, Teamwahl am Platz, gemeinsamer Teamplatz im Spiel.
- Musik robust: Warten statt Hängen bei Apple-Sperre, Songs ohne Vorschau werden vorab aussortiert.
- Explicit-Versionen: jeder Song hat seine Apple-id (6. Feld), Songs ganz ohne Apple-Vorschau entfernt.
- Seiten-Zoom: passt sich selbst an jede Bildschirmgröße an, auch auf dem iPad (#2).
- Suchleiste „Is my song in Beatline?“ auf Startbildschirm und im Warteraum, Songwünsche landen per GitHub Action in `SONGWUENSCHE.md` (#1).
- Deck „German charts“ nur noch deutschsprachig, 154 Songs (`german.js`, #3).
- To-dos stehen als Issues im Repo, siehe „Zusammenarbeit über GitHub-Issues“.

Wenn du etwas änderst und pushst, diesen Abschnitt mitpflegen.

**Offene Punkte / bekannte Grenzen:**
- 23 Songs ohne Monat (deutsche Hits ohne genaues Datum in Wikipedia, 12 mit Single im Vorjahr des Chart-Jahrs, z. B. „Take On Me“, „Heart of Glass“).
- Keine Profilbilder für Samra und The Notorious B.I.G.
- Apple liefert manchmal Sampler-Cover (z. B. ABBA aus einer Best-of). 5 Songs gibt es bei Apple nur zensiert (u. a. „Crank That“, „My Heart Will Go On“).
- Online hängt am öffentlichen HiveMQ-Broker (kein eigener Server, keine Verschlüsselung).
