# Beatline – Projektdoku für Claude

Musik-Zeitstrahl-Spiel im Browser mit zwei Spielmodi: **Timeline** (Hauptspiel) und **Lyrics** (seit 21.12.2026, siehe unten). Timeline: Ein 30-Sekunden-Ausschnitt läuft, man legt die Karte an die richtige Stelle seines Zeitstrahls und tippt Titel und Interpret. Wer zuerst 10 Karten in richtiger Reihenfolge hat, gewinnt. Das Prinzip ist an Hitster angelehnt, Name, Regeln und Look sind eigene. Früher hieß das Spiel „Jahrgang“ (Repo `hitster`); seit 19.12.2026 heißt es **Beatline**. Der lokale Ordner heißt weiterhin `jahrgang/`.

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
- **Speicher:** alles in `localStorage`, kein Server. Zugriff nur über `LS.get/set/del` (`store.js`), nie direkt: Bei gesperrtem oder vollem Speicher würde sonst die Seite abstürzen (#42).
- **Seiten-Zoom** (`fitZoom()` in `app.js`): Die Seite skaliert sich per CSS-`zoom` auf `<html>` selbst aufs Fenster, damit niemand Cmd +/– braucht (geht auf dem iPad nicht). Jede Ansicht hat eine Zielhöhe (`ZOOM_H`); Handys (hochkant bis 760 px Breite, quer bis 1000 × 500 px) bleiben ohne Zoom und haben ein eigenes Layout; die Bedingung steht gleichlautend in `PHONE` (`app.js`) und an den Handy-Blöcken in `style.css`. Zoomt jemand im Browser (Cmd +), erkennt das `browserZoom()` und rechnet es nicht wieder heraus (#46). Folgen für neuen Code:
  - In `style.css` keine `vh`/`vw`, sondern `calc(var(--vh, 1vh) * N)` bzw. `--vw`.
  - In JS Maße über `box(el)` statt `getBoundingClientRect()` und `ptX(e)`/`ptY(e)` statt `clientX`/`clientY`, sonst sitzen gezogene Karten neben dem Finger.
- **Design** (#26, „Klavierlack, Messing, Streifen“): Farben, Schriften und Materialien stehen als Variablen oben in `style.css`. Dunkel ist der Standard, hell nur nach Umschalten (`jg.theme`). Tisch, Plattenspieler, Fernseher und Karten sehen in beiden Modi gleich aus (`--sleeve`, `--cream`, `--brass`, `--gold`).
  - Schriften: Bodoni Moda (Überschriften, Jahre) und Figtree (alles andere). Sie liegen in `fonts/` und werden oben in `style.css` eingebunden, bewusst nicht über Google Fonts (#28: sonst erfährt Google die IP jedes Spielers).
  - Karten sind schlichte Karten im Format 1:1,6 (Inhaber-Entscheidung: keine herausschauende Schallplatte); die Rückseite ist `BACK_ART` in `app.js`.
  - Startbildschirm: Der Streifen schließt bündig mit dem rechten und unteren Fensterrand ab und darf dort nicht abgeschnitten sein (`.hs-in`), der Text liegt links am Rand (`--hx`), auf breiten Fenstern wächst die Überschrift mit (`--wide`). Am Handy läuft der Streifen unter dem Text aus dem Bild.
  - Plattenspieler (`deckHtml()`): alle Maße hängen an `--u`, zum Verkleinern nur `--u` ändern.
  - Logo „das b“ (`LOGO` in `app.js`, gleiche Form im Favicon in `index.html`): Der Streifen legt sich um eine Platte. Änderungen immer an beiden Stellen.
  - Zeichen kommen als SVG aus `ICONS`/`volIcon()`, keine Emojis.
  - Die Klasse `narrow` auf `<html>` (setzt `fitZoom()`, Seitenbreite nach Zoom unter 1100 px) schaltet den Startbildschirm auf „Platte unter dem Text“, weil Media Queries den Zoom nicht kennen.
- **Cache-Busting:** In `index.html` hängt an jedem Script/CSS `?v=<Zeitstempel>`. Nach jeder Änderung hochzählen, sonst sehen Spieler (und GitHub Pages) alte Dateien:
  ```bash
  v=$(date +%s) && sed -i '' -E "s/\?v=[0-9]+/?v=$v/g" index.html
  ```
  `avatars.js` hat in den Bild-`src` ebenfalls `?v=`.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Seite, lädt die Scripts in dieser Reihenfolge: store → songs → playlist → hiphop → german → whitegirl → deutschrap → match → sfx → music → mqtt (CDN) → avatars → guard → net → lyricsync → lyrics → app |
| `app.js` | Spiellogik, Zustand, alle Ansichten, Aktionen, Drag & Drop, Online-Anbindung (knapp 3.000 Zeilen, in Abschnitte `// ---------- … ----------` gegliedert) |
| `store.js` | `window.LS`: localStorage, der bei gesperrtem oder vollem Speicher nicht abstürzt |
| `songs.js` | `window.SONGS`: 515 Chart-Songs |
| `playlist.js` | hängt 1.979 Songs aus Adrians Spotify-Playlist an `SONGS` an (Charts-Feld `"A"`, Deck „Adrian's playlist“) |
| `hiphop.js` | Deck „Hiphop & RnB“: `HIPHOP_FROM_PLAYLIST` (Apple-ids von 984 Songs aus `playlist.js`, nicht doppelt gespeichert) + 443 eigene Songs mit Charts-Feld `"H"`. Zusammen 1.426 Karten (eine Apple-id steht in `playlist.js` doppelt, zählt einmal) |
| `german.js` | Deck „German charts“, nur deutschsprachige Songs: `GERMAN_FROM_CHARTS` (Apple-ids von 73 Songs aus `songs.js` und 3 aus `hiphop.js`, nicht doppelt gespeichert) + 78 eigene Songs mit Charts-Feld `"G"`. Zusammen 154 Karten |
| `whitegirl.js` | Deck „Whitegirl“, Pop zum Mitsingen: `WHITEGIRL_FROM_DECKS` (Apple-ids von 76 Songs aus `songs.js`, nicht doppelt gespeichert) + 90 eigene Songs mit Charts-Feld `"W"`. Zusammen 166 Karten |
| `deutschrap.js` | Deck „Deutschrap“, 90er bis heute: `DEUTSCHRAP_FROM_OTHERS` (Apple-ids von 47 Songs aus den anderen Dateien, nicht doppelt gespeichert) + 121 eigene Songs mit Charts-Feld `"R"`. Zusammen 168 Karten |
| `match.js` | `window.MATCH`: großzügige Prüfung von getipptem Titel/Interpret |
| `lyrics.js` | `window.LYR`: kompletter Lyrics-Modus (Regeln, Host-Logik, YouTube-Player, Antwortprüfung, Ansichten, Raumeinstellungen). Wird vor `app.js` geladen und benutzt dessen Globals erst zur Laufzeit |
| `lyricsync.js` | `window.LYRICSYNC`: pro Apple-id `[YouTube-id, LRCLIB-id, [[Start, Stopp, Zeile, Wörter, Prüfsumme], …]]`. Keine Lyrics |
| `music.js` | `window.MUSIC`: sucht Ausschnitt + Cover bei Apple, Cache in localStorage |
| `sfx.js` | Einlogg-Sound (Arcade) und Timer-Piepen per WebAudio, senkt den Song kurz ab (Ducking) |
| `net.js` | `window.NET`: Online-Räume über MQTT, verschlüsselt |
| `guard.js` | `window.GUARD`: prüft alle Daten, die über den Raum hereinkommen |
| `avatars.js` | `window.AVATARS`: Profilbild-Pool |
| `avatars/` | 256×256-JPGs + `CREDITS.md` (Lizenznachweise, muss bleiben) |
| `fonts/` | Bodoni Moda und Figtree als variable WOFF2 (latin + latin-ext) mit Lizenztexten (OFL, müssen bleiben) |
| `preview.jpg` | Vorschaubild für geteilte Links (1200×630, `og:image` in `index.html`). Nach einer Änderung dort `preview.jpg?v=` hochzählen, sonst zeigen WhatsApp & Co. das alte |
| `style.css` | Design inkl. Dark Mode (`[data-theme=dark]`) |
| `test/` | Automatische Tests, siehe „Testen“ |
| `ANLEITUNG.md` | Spieleranleitung (englisch) |
| `Beatline starten.command` | Startet den lokalen Server auf Port 8765 |

## Spielregeln (so wie sie im Code umgesetzt sind)

- 2–8 Spieler, solo oder in Teams. Wer anfängt, wird zufällig gezogen, dann im Uhrzeigersinn. **Auslosen** (#22, beide Modi): Das Spiel startet in der Phase `draw` (`DRAW_MS`); jedes Gerät spielt dabei `drawSpin()` ab (Lichtpunkt läuft um die Plätze, bleibt bei `g.startPlayer` stehen, man selbst sitzt währenddessen vorne, `seatK()`), danach startet der Host die erste Runde (`endDraw()` bzw. `hostTick` im Lyrics-Modus) und der Tisch dreht sich zum Startspieler.
- **Weiter nach dem Aufdecken** (#21, beide Modi): „Next“ darf nur, wer als Nächstes dran ist (`nextUp()` bzw. `upNext()` in `lyrics.js`), oder der Host (`mayAdvance()`); alle anderen sehen „Waiting for X …“.
- **Teams:** höchstens 4 mit festen Farben (`TEAMS`: Rot, Blau, Lila, Grün). Im Warteraum sitzt jeder einzeln mit eigenem Bild und `team`-Index; Teamwahl durch Tippen auf den eigenen Platz, Host kann Gäste verschieben, „Shuffle teams“ verteilt gleichmäßig. Beim Start fasst `startGame()` jedes Team zu einem Spieler-Eintrag zusammen: gemeinsamer Zeitstrahl, gemeinsame Token, `crew` (Bilder aller Mitglieder) und `cids` (jedes Mitglied darf vom eigenen Gerät aus spielen, siehe `controls()`). Mindestens 2 besetzte Teams.
- Jeder startet mit **1 Token** und einer **verdeckten Startkarte**. Die Startkarten werden reihum gespielt: Titel + Interpret richtig = +1 Token, dann wird aufgedeckt (Phasen `start` → `start-result`).
- **Zug** (`place`): Ausschnitt hören → verdeckte Karte in den eigenen Zeitstrahl ziehen → Titel und Interpret tippen → **Log in**.
  - Titel **und** Interpret richtig = +1 Token, egal ob die Position stimmt. Nur der aktive Spieler kann so Token verdienen. Kein Token-Limit.
- **Token-Phase** (`tokens`, `TIMER_MS = 10_000`): Die anderen haben 10 s, um einen Token in die Lücke zu ziehen, wo der Song ihrer Meinung nach hingehört. Pro Lücke gilt: wer zuerst kommt. Hat niemand sonst Token, wird sofort aufgedeckt. **„No token“** (`pass`, `g.passed`): Haben alle mit Token entschieden (Token gelegt oder gepasst, `allDecided()`), wird sofort aufgedeckt. Passen lässt sich bis dahin zurücknehmen. Allein vorzeitig aufdecken kann niemand.
- **Aufdecken** (`result`): Richtig gelegt → Karte bleibt. Falsch, aber ein Token liegt richtig → dessen Besitzer bekommt die Karte. Sonst Ablagestapel. **Gelegte Token sind immer weg.** Token kann man nur zum Legen benutzen.
- Gleiches Jahr wie eine liegende Karte → darf direkt davor oder dahinter.
- **Schwierigkeit „Month/Year“:** Karten zeigen „Mar 2021“, sortiert wird nach Jahr + Monat, nur exakt gleicher Monat darf auf beide Seiten. Nur Songs mit bekanntem Monat kommen in den Stapel.
- **Sieg / Finale** (#35): Hat jemand `target` Karten (Standard 10, Startkarte zählt), wird die Runde bis vor den Startspieler zu Ende gespielt. Dann gewinnt, wer die meisten Karten hat (`roundWinner()`); bei Gleichstand oben folgt eine weitere ganze Runde. Im Lyrics-Modus gewinnt weiter, wer zuerst genug hat.
- **Spieler weg** (#36, beide Modi): Der Host kann den Zug eines Offline-Spielers überspringen (`skipTurn()`, Song auf den Ablagestapel, Karten/Token/Leben bleiben; Startkarte wird ohne Token aufgedeckt) und Spieler oder ganze Teams entfernen (`removePlayer()` bzw. `LYR.remove()`: Karten auf den Ablagestapel, bleibt für den Raum gesperrt; war er dran, gibt es gelegte Token zurück). Bleibt einer übrig, gewinnt er.
- **Erkennung** (`match.js`): Groß/klein, Akzente, Satzzeichen, „The“ und Klammerzusätze egal; Tippfehler je nach Länge (bis 4 Buchstaben bei langen Namen), Lautähnlichkeit; beim Titel reicht der Anfang oder ein großer Teil; beim Interpreten Vor- oder Nachname bzw. einer der Featured-Artists. Wörter bis 4 Buchstaben müssen exakt sein. Eingabe und Lösung laufen durch dieselbe Vereinfachung, „!“ und „$“ in beiden Lesarten (als i/s oder weggelassen: „Pink“ = „P!nk“, „Wham“ = „Wham!“, #37); genau so geschrieben zählt immer, einzelne Zeichen nur exakt.

## Lyrics-Modus (`lyrics.js`)

Eigener Spielmodus mit eigenem Startbildschirm-Tab, eigenen Raumeinstellungen und eigener Spielansicht; Design, Profile, Plätze und Räume kommen aus `app.js`.

- **Regeln:** nur online, 2–8 Spieler, jeder am eigenen Gerät (im Warteraum keine Plätze ohne Gerät), keine Teams. Jeder hat `lives` Leben (Standard 3), Karten werden nur gesammelt (`P.cards`). Reihum: Ausschnitt hören (währenddessen ist die Zeile verdeckt, nur ein Equalizer; letzte Zeile und Lücken erscheinen erst, wenn der Song stoppt) → 20 s (`ANSWER_MS`) die fehlenden Wörter tippen, einmal „Listen again“ (verlängert die Zeit um die Ausschnittlänge). Richtig = Karte. Falsch/Zeit um = −1 Leben, dann 5 s Buzzer (`BUZZ_MS`) für alle Lebenden, die bei diesem Song noch nicht falsch lagen; wer zuerst buzzert, hat 15 s (`STEAL_MS`). Richtig = Karte, falsch = −1 Leben und neue Buzzer-Runde. Keiner mehr übrig = Karte weg. 0 Leben = raus (`P.out`). Sieg: zuerst `target` Karten oder als Letzter am Leben.
- **Einstellungen:** `S.settings.mode = 'timeline' | 'lyrics'`, `S.settings.ly = { market: 'US'|'HIPHOP', target, lives, from, to, customYears }`. Nur die Decks „US charts“ und „Hiphop & RnB“ (Inhaber-Entscheidung 21.12.2026, die Playlist bewusst nicht). Ohne `customYears` gilt immer der volle Jahresbereich der Songs mit Lyrics-Daten.
- **Phasen** (`g.mode === 'lyrics'`): `load` (Host holt Lyrics) → `listen` → `answer` → ggf. `buzz` ⇄ `steal` → `reveal`. `phaseKey` ist hier `songNo|turn|step|phase` (`LYR.keyOf`), `step` zählt jeden Phasenwechsel. Aktionen: `ly-heard` (Gerät des Spielers am Zug meldet „Ausschnitt fertig“), `ly-replay`, `ly-submit`, `ly-buzz`, `ly-skip` (Video spielt beim Spieler am Zug nicht → anderer Song, kein Leben weg), `ly-next`. Abläufe der Zeit prüft nur der Host (`hostTick`).
- **Ausfälle** (#38): Antwortet LRCLIB dreimal nicht (8 s Zeitgrenze, jedes Mal andere Karte), hält der Host an (`g.loadFail`). Lädt der YouTube-Player beim Spieler am Zug nicht (`ly-stuck`, 15 s bzw. sofort bei gesperrtem Skript) oder kommt nach Ausschnitt + 30 s kein `ly-heard`, bleibt die Phase `listen` stehen (`g.stuck` = `youtube` | `silent`), statt die Antwortzeit ohne Ton zu starten. Spieler am Zug und Host können `ly-retry` (baut den Player neu auf) oder `ly-pass` (nächster Spieler, kein Leben weg). `ly-pass` ist auch der Knopf „Skip turn“ des Hosts, wenn der Spieler am Zug offline ist (#36).
- **Lyrics zur Laufzeit:** Der Host lädt `https://lrclib.net/api/get/<LRCLIB-id>`, nimmt zufällig eine der bis zu 3 Stellen und prüft per SHA-1-Prüfsumme (erste 6 Hex-Zeichen der fehlenden Wörter), dass die Lyrics noch dieselben sind; sonst nächste Stelle/Karte. `publicGame()` schickt Gästen nur `prev` (letzte Zeile) und `n` (Anzahl Lücken), die Lösung erst in `reveal`; die aktuelle Karte ist bis dahin `-1`. Lyrics nie ins Repo schreiben (Urheberrecht).
- **YouTube-Player:** ein IFrame-Player pro Gerät in `#yt-dock` direkt im `<body>` (nicht in `#app`, sonst lädt jedes `render()` ihn neu), per `placeDock()` über den Bildschirm `#ly-screen` eines gezeichneten Retro-Fernsehers (`tv()` in `lyrics.js`, `.tv-*` in `style.css`) gelegt. Antenne, Knöpfe und „On air“-Lämpchen sind Deko; das Lämpchen leuchtet, solange auf dem Gerät Ton läuft (`setOnAir`), im Warteraum steht derselbe Fernseher mit Rauschen (`idleTv()`, #15), beim Mischen (`load`) zeigt der Bildschirm Rauschen und der Player liegt beiseite. YouTube-Regeln: Player immer sichtbar, mindestens 200 × 200 px (Bildschirm 268×200, Handy 236×200) und nie etwas darüberlegen – darum gibt es keinen Nur-Ton-Modus. Die Plätze sitzen im Lyrics-Modus weiter außen (`seatPos(k, n, 150)`).
- **Layout:** Die Spielansicht passt ohne Scrollen auf eine Bildschirmhöhe (`main.game.ly` = `100dvh − --top-h`, die Kopfzeilenhöhe setzt `placeDock()`); der Tisch nimmt den Rest, das Feld unten ist kompakt: links die aufgedeckte Karte (nur in `reveal`), Mitte Zeile + Eingabe, rechts der **Buzzer**. Der Buzzer ist immer da (`buzzer()`): grau und gesperrt, solange man nicht darf (mit kurzem Grund darunter), rot und pulsierend in der Buzzer-Phase für alle, die dürfen, „BUZZED“ gedrückt für den, der zuerst war. Spiel-Log über den Knopf „Log“ oben rechts im Feld. Auf dem Handy (≤ 760 px) wächst die Seite normal, passt aber ebenfalls auf eine Höhe. Gestoppt wird nach Songzeit (`getCurrentTime`), nicht nach Uhrzeit – Werbung verschiebt nichts. Blockiert der Browser den Ton (iPhone), blinkt das Lämpchen gelb und im Feld unten steht „No sound? Tap the TV screen once.“ Lautstärke = Song-Regler.
- **Untertitel** (#14): YouTube blendet sie je nach Konto oder Video von selbst ein, `noCaptions()` schaltet sie bei jedem Video aus. Videos mit fest eingebranntem Text stehen in `TEXT_IN_VIDEO` und kommen nicht in den Stapel. Gefunden wurden sie per Texterkennung auf je 3 YouTube-Standbildern, einzelne können also noch fehlen: dann die YouTube-id ergänzen.
- **Weiterspielen** (#16): Nach dem Stopp pausiert `onPlayerState()` das Video sofort wieder, wenn jemand es antippt; außerdem wird an den Anfang des Ausschnitts zurückgespult. Erst in `reveal` darf man weiterhören.
- **Wichtig:** YouTube sperrt Musikvideos auf `127.0.0.1` (Fehler 150), auf `localhost` und der Live-Seite gehen sie. Die Seite zeigt dann einen Hinweis.
- **Daten erzeugen** (`lyricsync.js`): pro Song synchronisierte Lyrics bei LRCLIB suchen (Titel + erster Interpret), dann ein YouTube-Video, dessen Länge auf ±1 s zur LRCLIB-Version passt (bevorzugt „Provided to YouTube“/„- Topic“-Audio, ohne Live/Remix/Lyric-Videos usw.). So stimmen die Zeitstempel ohne Abgleich. Stellen: Zeilen mit 3–6 Wörtern (bei längeren die ersten 5), nicht zu nah am Anfang/Ende, keine Füllwörter-Zeilen, mindestens 20 s Abstand; **nur aus der Hook** (#17: Zeilen, die im Song mindestens zweimal vorkommen). Songs ohne erkennbare Hook sind nicht im Lyrics-Modus. Die Skripte liegen nur lokal in `tools/lyrics/` (per `.git/info/exclude` nicht im Repo): `allsongs.py`, `yt.py`, `lrc.py` + `ytmatch.py` (Chart-Songs), `pipe2.py` (Hiphop-Deck), `build_sync.py` (schreibt `lyricsync.js`).
- **Prototyp:** `lyrics-test/` (lokal, nicht im Repo) ist die erste Testseite mit Bewertungsknöpfen pro Stelle.

## Datenformate

**Song** (`songs.js`): `[Jahr, "Interpret", "Titel", Charts, Monat, Apple-id]`
- `Charts`: `"DE"`, `"US"`, `"B"` (beide) oder `"A"` (Adrian's playlist, nur in `playlist.js`; erscheint nur in diesem Deck und die Chart-Decks enthalten sie nicht) oder `"H"` (nur im Deck „Hiphop & RnB“, `hiphop.js`) oder `"G"` (nur im Deck „German charts“, `german.js`) oder `"W"` (nur im Deck „Whitegirl“, `whitegirl.js`) oder `"R"` (nur im Deck „Deutschrap“, `deutschrap.js`). Welche Karten in welches Deck kommen, entscheidet `inDeck(market, song, index)` in `app.js` (die Mengen der Zusatz-Decks baut `listDeck()`); das Deck „Hiphop & RnB“ ist die Menge `HIPHOP`, das Deck „German charts“ die Menge `GERMAN`, das Deck „Whitegirl“ die Menge `WHITEGIRL`, das Deck „Deutschrap“ (`RAP_DE`) die Menge `DEUTSCHRAP`, das Deck „All songs mixed“ (`MIX`) die Menge `MIX` (alle Dateien, ohne Doppelte; neue Songs kommen automatisch dazu). Englische `"DE"`-Hits (z. B. Modern Talking) sind nur noch in „Charts – 50 years“.
- `german.js`: Jahr = Chart-Jahr; Monat nur, wenn Apples Veröffentlichungsdatum zum Jahr passt (bzw. ein Jahr früher liegt, dann zählt das frühere). Sonst `0`: 39 der 78 neuen Songs haben keinen Monat und fehlen im Modus Month/Year.
- `deutschrap.js`: Jahr = Erstveröffentlichung; Monat laut Apple, `0` bei unsicherem Datum (Platzhalter 1. Januar, Single vor Album, Neuauflage).
- `Monat`: 1–12 = Monat der Erstveröffentlichung der Single, `0` = unbekannt (Song fehlt dann im Modus Month/Year). 492 von 515 haben einen Monat.
- `playlist.js` wird nach `songs.js` geladen und hängt hinten an, damit die Indizes der Chart-Songs gleich bleiben. Jahr/Monat dort = Veröffentlichung von Album bzw. Single laut Apple Music; ausgegraute Spotify-Titel und Songs ohne Datum sind nicht drin.
- `Apple-id`: Track-Nummer bei Apple Music, bevorzugt die **Explicit-Version** (die Apple-Suche liefert nur noch zensierte). Alle Songs haben eine; Songs ganz ohne Apple-Vorschau wurden entfernt (u. a. Tic Tac Toe, „Wir sind wir“, „Horny '98“, „Friesenjung“ – davon gibt es bei Apple nur Klingelton/Sped-up). Bei der Auswahl werden Remixe, Live-, DJ-Mix-, Sped-up- und Neuaufnahme-Versionen gemieden; wo Apples Suche nur solche zeigt, wurde das Original über die Songliste des Künstlers bzw. das Originalalbum gesucht. Neue Songs ohne id gehen auch, dann sucht das Spiel nach Interpret + Titel.
- Die **Karten-id ist der Index in `SONGS`**. Zeilen einfügen/verschieben ändert Indizes, laufende gespeicherte Partien passen dann nicht mehr. Der Spielstand merkt sich darum die Songliste (`songVer`: Anzahl + Prüfsumme); passt sie beim Laden nicht, verwirft `loadLocal()` die Partie mit Hinweis (#42). Hinten angehängte Songs stören nicht.
- Jahre stammen ursprünglich aus Modellwissen; Monate aus der Wikipedia-Infobox (vor Wikidata, weil Wikidata-P577 oft Chart- statt Release-Daten hat). Bei Widerspruch zwischen Quellen wurde das frühere Datum genommen.

**Profilbild** (`avatars.js`): `{ id, name, src, tags }`
- `id` wird gespeichert und online verschickt → kurz halten und **nie ändern**.
- `name` + `tags` sind durchsuchbar (Suche ignoriert Akzente).
- Stand: 31 Bilder `p01`–`p31` (Pinterest-Pinnwand des Inhabers, mit Künstlernamen benannt) + 115 Künstlerfotos (`<slug>-<n>`, 51 Künstler, Wikimedia Commons). Für Samra und The Notorious B.I.G. gibt es keine freien Fotos.

## Zustand und Architektur (`app.js`)

- **`S`** = Spielzustand, gespeichert in `localStorage['jg.state.v2']` (Gäste speichern nicht).
  - `S.screen`: `'home' | 'room' | 'game' | 'over'`
  - `S.settings`: `{ teams, target, market: 'ALL'|'DE'|'US'|'ADRIAN'|'HIPHOP'|'RAP_DE', difficulty: 'year'|'month', from, to, teamCount, players: [{name, avatar, team, cid}] }`
    - `market` ist das Deck. Anzeigenamen stehen in `MARKETS`, Beschreibungen in `MARKET_INFO`.
  - `S.game`: `{ teams, target, months, deck, discard, players: [{name, avatar, members, color, tokens, timeline, start, cid, crew?, cids?}], turn, startPlayer, startDone, round, phase, current, slot, guess, check, challenges: [{p, slot}], timerEnd, result, log, winner }`
- **`U`** = reiner Oberflächenzustand (Modals, Drag, Animationen, Track-Cache), wird nicht gespeichert.
- **Rendern:** `render()` baut die ganze Seite per `innerHTML` neu. Fokus und Textauswahl werden über Element-ids wiederhergestellt. Reihenfolge der Ansichten: Gast verbindet sich → `connectingView`, Einladungslink → `joinView`, `game` → `gameView`, `over` → `overView`, `room`/online → `roomView`, sonst `homeView`. Darüber `modals()` (eigenes Profil und Spielregeln: `homeModals()`, Platz bearbeiten, Raumeinstellungen, Bildauswahl, Toast). Wer ohne Namen „Create room“ oder „Join“ tippt, bekommt über `askName()` erst das Profilfenster und macht danach dort weiter.
- **Tastatur und Screenreader** (#43): Die eigene Karte geht auch ohne Ziehen: antippen oder Enter (`card-pick`, `U.picked`), dann eine Lücke (`slot`). `restoreFocus()` stellt nach jedem Zeichnen den Fokus wieder her (Element über `focusSel()`, also `id` oder `data-*`), sperrt bei offenem Fenster den Hintergrund und gibt den Fokus beim Schließen zurück. Neue Fenster brauchen dafür nur `role="dialog"` und `aria-label`. `say()` liest über `#live` vor, `toast()` tut das von selbst.
- **Klicks:** Event-Delegation über `data-act="…"` → Objekt `ACTIONS`. Eingabefelder über `data-bind`. Aktionen in `HOST_ONLY` darf online nur der Host.
- **Spielzüge:** `game(act, data)` → lokal/Host führt `runGame()` aus, Gast schickt per `NET.sendAction` an den Host. Jede Aktion trägt `key = phaseKey(g)`; veraltete Aktionen (jemand war schneller) werden ignoriert. `controls(p, from)` prüft, ob ein Gerät für Spieler `p` handeln darf.
- **Reihenfolge-Logik:** `when(id)` liefert den Sortierwert (Jahr bzw. Jahr·12+Monat im Monatsmodus), `slotValid()`, `insertSorted()`, `dateLabel(id)` für die Kartenbeschriftung.
- **Große Karte** (`songModal()`, #10): Aufgedeckte Karte antippen zeigt sie groß und spielt sie über einen zweiten Audio-Spieler (`MUSIC.peekPlay`), nur auf diesem Gerät. `syncPeek()` läuft vor jedem Zeichnen: Es schließt das Fenster beim Aufdecken und setzt den Rundensong fort. Details kommen von Apple (`MUSIC.details`); das genaue Datum erscheint nur, wenn es zu Jahr und Monat im Spiel passt (`releaseLabel()`). Im laufenden Lyrics-Spiel ist das aus, weil nichts über dem YouTube-Player liegen darf.
- **Musik:** Startet automatisch und läuft in Schleife bis zum Aufdecken; blockiert der Browser Autoplay, Plattenspieler antippen. Der Pause-Knopf (`pauseBtn()`) wirkt nur auf dem eigenen Gerät und wird nicht verschickt.
  - `prefetchAhead()` schlägt die nächsten Karten (offene Startkarten + oberste Stapelkarte) vorab nach: gefunden → nächster Zug ohne Wartezeit, ohne Vorschau → still aussortiert (`U.dead`, kommt beim Neumischen nicht zurück).
  - Antwortet Apple nicht (z. B. Sperre wegen zu vieler Anfragen, HTTP 429), wartet `retryTrack()` 3/6/12/20 s und versucht denselben Song erneut. Ab 3 „nicht gefunden“ am Stück wird ebenfalls gewartet statt übersprungen.
  - Anfragen an Apple brechen nach 8 s ab und laufen dann über `retryTrack()`. Gemerkte Adressen gelten 30 Tage (`at` im Cache); antwortet Apple dann nicht, zählt der alte Eintrag weiter. Lässt sich eine Adresse nicht laden, wirft `MUSIC.onDead` sie weg und der Host schlägt den Song einmal frisch nach (#41).
  - „Nicht gefunden“ wird nur pro Sitzung gemerkt, nie dauerhaft im Cache.
  - Optionales 6. Song-Feld = Apple-Track-id: dann `lookup?id=` statt Suche (liefert die unzensierte Explicit-Version, die die Suche nicht mehr findet).

## Online-Modus (`net.js`)

- Topics: `jahrgang-q7x2k/v2/<Raum-Kennung>/{state,act,hello,bye,host}` (alter Name bewusst behalten, genau wie die localStorage-Schlüssel `jg.*`: sonst gingen gespeicherte Profile und Spielstände verloren). Raumcode = 8 Zeichen ohne verwechselbare Buchstaben.
- **Verschlüsselung** (`net.js`): Aus dem Raumcode entstehen per PBKDF2 (`roomKeys()`) die Raum-Kennung und der AES-GCM-Schlüssel. Darum den Code nicht kürzen und die Iterationen nicht senken. `seal()` verschlüsselt und unterschreibt jede Nachricht mit dem Schlüsselpaar des Geräts (`jg.key`), `open()` prüft beides. Alles läuft über Warteschlangen (`outQ`, `inQ`), damit die Reihenfolge stimmt.
- **Wer ist wer:** Eine Geräte-id gehört dem Schlüssel, der sich zuerst mit ihr per `hello` meldet (`S.keys`, Ereignis `trust`; nie verschicken). Gäste merken sich genauso den Schlüssel des Hosts (`hostKey` in `jg.net`). Jede Nachricht trägt eine steigende Nummer `n`, alte werden ignoriert.
- **Empfangene Daten** gehen immer zuerst durch `guard.js` (`GUARD.state/action/guest`): Nur bekannte Felder im richtigen Format kommen durch. **Neue Felder in `S.game` oder `S.settings`, die Gäste brauchen, dort eintragen**, sonst fehlen sie beim Gast. Werte im HTML trotzdem immer mit `esc()` einbauen.
- **Content-Security-Policy** in `index.html`: Neue fremde Adressen (Scripts, Bilder, Ton, Abfragen) dort eintragen. Keine Inline-Handler wie `onclick="…"`. Ändert sich das kleine Theme-Script, muss der sha256-Wert neu berechnet werden (`test/raum.test.js` prüft das).
- Online-Räume brauchen https oder localhost (Web Crypto). Räume mit altem 5-stelligen Code: Der Host bekommt beim Laden einen neuen Code und spielt weiter, Gäste treten mit dem neuen Code bei.
- **Host** rechnet das Spiel, abonniert `act` + `hello`, veröffentlicht den Stand als retained `state` (`publicState()`: Stapel nur als Anzahl, verdeckte Karte als `-1`, damit Gäste nichts sehen).
- **Gast** abonniert nur `state`, schickt Züge über `act` und meldet sich mit `hello {cid, name, avatar}`.
- **Songdaten kommen vom Host:** `publicState()` schickt in `game.songs` die Song-Zeilen aller Karten mit, die Gäste sehen dürfen (Zeitstrahlen, aufgedeckte Karte; die verdeckte nie). Gäste lesen Karten über `songOf(id)` daraus statt aus ihrer eigenen `SONGS`-Liste. Grund: Die Karten-id ist ein Index; hat ein Gerät eine andere Version von `songs.js`/`playlist.js` geladen (z. B. alter Tab oder Songs entfernt), zeigte der Gast sonst falsche Titel, Interpreten und Jahre.
- `cid` = zufällige Geräte-id in `localStorage['jg.cid']`; Rolle/Raum in `jg.net`, damit Neuladen wieder in den Raum führt.
- **Host weg** (#39): Der Host meldet sich auf `host` an (`{on:true}`, retained) und hinterlegt dort als MQTT-„Last Will“ `{on:false}`. Gäste zeigen nach 4 s den Balken „The host is offline“ (`U.hostAway`). Kommt die Abmeldung einer alten Verbindung verspätet an, stellt der Host sie selbst richtig.
- **Gast weg** (#36): Gäste hinterlegen einen „Last Will“ auf `bye {cid, sid}`; `sid` ist die Kennung der Verbindung, damit eine verspätete Abmeldung nicht die neue trifft. Der Host zählt offene Verbindungen in `U.seen`, `awayCids()` geht als `away` mit jedem `state` raus. Nach dem Verbinden des Hosts melden sich alle Gäste neu (`hello`), wer 8 s fehlt, gilt als offline.
- **Entfernte Gäste** (#39): `S.kicked` (Geräte-ids, gilt bis zum nächsten neuen Raum) geht mit jedem `state` raus; wer drinsteht, landet mit Hinweis auf dem Startbildschirm, sein `hello` wird ignoriert.
- **„Room not found“** (#39): verbunden, aber 10 s lang kein Stand vom Host (`NO_ROOM_MS`).
- **Nur ein Host-Tab** (#40): Host ist der Tab mit dem Web Lock `jg.host` (`claimHost()`). Weitere Tabs zeigen `blockedView()`, senden und speichern nichts (`NET.maySave`) und übernehmen den Stand aus dem localStorage, sobald der erste zu ist oder per „Play here instead“. Als Host läuft eine gespeicherte Partie erst nach dem Ereignis `ready` weiter.
- Einladungslink: `?room=CODE` (altes `?raum=` geht auch).
- Achtung: Der Broker ist öffentlich. Mitlesen und mitspielen kann nur, wer den Code kennt; stören (z. B. mit vielen Nachrichten) lässt sich ein Raum trotzdem. Der Host muss die Seite offen halten.

## Song-Suche und Songwünsche

- **Suchleiste** „Is my song in Beatline?“ auf dem Startbildschirm und im Warteraum (`songCheck()` in `app.js`): sucht in allen Decks, zeigt bis zu 5 Treffer mit den Decks, in denen der Song ist (`songIndex()` fasst gleiche Songs aus mehreren Dateien zusammen). Ohne Treffer oder „Not the one you mean?“ → **Suggest**.
- **Wunsch abschicken:** `NET.wish(text)` legt ihn als retained Nachricht auf einem eigenen Topic `jahrgang-q7x2k/wishes/v1/<zufällig>` beim HiveMQ-Broker ab. Kein Schlüssel im Spiel-Code.
- **Abholen:** Die GitHub Action `.github/workflows/songwuensche.yml` läuft alle 6 Stunden (oder von Hand unter „Actions“), holt mit `.github/scripts/songwuensche.py` alle Wünsche, hängt neue als `- [ ] Datum · \`Wunsch\`` an `SONGWUENSCHE.md` an, pusht auf `main` und löscht die Wünsche danach auf dem Broker. Doppelte Wünsche werden nur einmal eingetragen.
- Grenzen: Der Broker garantiert nicht, dass retained Nachrichten liegen bleiben; Wünsche sind öffentlich lesbar. GitHub schaltet zeitgesteuerte Actions nach 60 Tagen ohne Aktivität im Repo ab (unter „Actions“ wieder einschalten).

## localStorage-Schlüssel

`jg.state.v2` (Spiel, inkl. `settings.mode`/`settings.ly` des Lyrics-Modus), `jg.profile` (Name + Bild-id), `jg.net` (Online-Rolle/Raum), `jg.cid` (Geräte-id), `jg.key` (Schlüsselpaar des Geräts), `jg.itcache.v3` (gefundene Apple-Ausschnitte + Cover), `jg.volume`, `jg.theme`.

## Testen

- **Automatische Tests** (#44) laufen als GitHub Action (`.github/workflows/tests.yml`) bei jedem Pull Request und auf `main`. **Erst mergen, wenn sie grün sind.** Lokal: `node --test test/*.test.js` und `node test/browser.js` (braucht `playwright-core` und Chrome).
  - `test/songs.test.js`: Songdaten, Decks, `lyricsync.js`, Profilbilder, `?v=` in `index.html`. `test/raten.test.js`: Antwortprüfung über alle Songs. `test/regeln.test.js`: Spielregeln beider Modi und was Gäste sehen dürfen. `test/raum.test.js`: Prüfung empfangener Daten und Content-Security-Policy. `test/browser.js`: Host und Gast spielen eine Partie auf der echten Seite, mit nachgebautem Broker und ohne Internet.
  - `test/laden.js` lädt die Scripts in der Reihenfolge aus `index.html`, ohne Oberfläche. Ändert sich eine Regel, den Test dazu im selben Pull Request anpassen; neue Regeln bekommen einen eigenen Test.
  - Nicht abgedeckt: Ton, YouTube, Apple, der echte Broker, Drag & Drop, Aussehen. Das weiter im Browser testen und auf Konsolenfehler achten.
- Der Inhaber spielt selbst auf `127.0.0.1:8765`. Zum Testen lieber `http://localhost:8765/` nehmen (eigener localStorage, sein Spielstand bleibt unberührt).
- Online-Test mit zwei Ursprüngen, z. B. Host auf `localhost:8765`, Gast auf einem zweiten Server `127.0.0.1:8766`. Für den Lyrics-Modus beide auf `localhost` mit verschiedenen Ports (z. B. 8767 und 8768), weil YouTube auf `127.0.0.1` blockt.
- `node` ist auf Adrians Rechner nicht installiert (Python 3 und Swift schon). Dort die Tests über den Pull Request laufen lassen.

## Stand der Entwicklung (22.12.2026)

**Live** (alles gepusht, Stand 22.12.2026):
- Tisch-Design mit Plattenspieler und Covern, Token-Ablage, Drag & Drop, Sounds, Einstellungen (⚙) mit Lautstärkereglern, großzügige Erkennung, Online-Räume.
- Startbildschirm (Create room / Join room; den Button „Local“ gibt es seit 21.12.2026 nicht mehr), Warteraum am Tisch mit Plätzen, Room settings, Einladungsseite.
- Ganze Oberfläche auf Englisch, `ANLEITUNG.md` englisch.
- Profilbilder: Pool mit 146 Bildern, Auswahlfenster mit Suche.
- Schwierigkeit Year / Month/Year inkl. Monatsdaten in `songs.js`.
- Decks „Charts – 50 years“, „German charts“ (154 deutschsprachige Songs, `german.js`), „US charts“, „Adrian's playlist“ (1.979 Songs, `playlist.js`), „Hiphop & RnB“ (1.426 Songs, `hiphop.js`: Hip-Hop/R&B-Charthits 1979–heute + Rap aus Adrians Playlists ab ca. 5 Mio. monatlichen Hörern) und „Whitegirl“ (166 Mitsing-Pop-Songs, `whitegirl.js`), jeweils mit Beschreibung.
- Deck „Deutschrap“: 168 Songs von 1992 bis 2025 (`deutschrap.js`).
- Deck „All songs mixed“: alle Decks zusammen, ohne Doppelte (3.219 Songs, `MIX` in `app.js`).
- Team-Modus mit bis zu 4 Farbteams, Teamwahl am Platz, gemeinsamer Teamplatz im Spiel.
- Musik robust: Warten statt Hängen bei Apple-Sperre, Songs ohne Vorschau werden vorab aussortiert.
- Explicit-Versionen: jeder Song hat seine Apple-id (6. Feld), Songs ganz ohne Apple-Vorschau entfernt.
- Seiten-Zoom: passt sich selbst an jede Bildschirmgröße an, auch auf dem iPad (#2).
- Suchleiste „Is my song in Beatline?“ auf Startbildschirm und im Warteraum, Songwünsche landen per GitHub Action in `SONGWUENSCHE.md` (#1).
- Deck „German charts“ nur noch deutschsprachig, 154 Songs (`german.js`, #3).
- **Lyrics-Modus** (#12): eigener Spielmodus mit YouTube-Player im Retro-Fernseher, festem Buzzer, Leben und Steal-Runden; Decks US charts (354 von 364 Songs spielbar) und Hiphop & RnB (1.289 von 1.426 spielbar, #19), seit #17 nur Stellen aus der Hook. Startbildschirm ohne „Local“.
- Token-Phase: jede Lücke auch bei langem Zeitstrahl erreichbar (#5), „No token“ statt direktem Skip (#7).
- Pause-Knopf am Plattenspieler (#8), aufgedeckte Karten antippen zeigt sie groß und spielt sie an (#10).
- Lyrics: Fernseher im Warteraum (#15), keine Untertitel (#14), kein Weiterspielen nach dem Stopp (#16), nur Hook-Zeilen (#17).
- Beide Modi: Startspieler wird am Tisch ausgelost (#22), „Next“ nur für den nächsten Spieler oder den Host (#21).
- Alter Spielstand, gesperrter oder voller Speicher führen nicht mehr zu einer leeren Seite (#42).
- Timeline komplett mit Tastatur und Screenreader spielbar, Karte antippen statt ziehen (#43).
- Handy quer mit eigenem Layout, Browser-Zoom wirkt, lange Namen und Emoji in Namen, Songsuche ab zwei Zeichen und in jeder Schrift (#46).
- Neues Design auf allen Seiten (#26): dunkel als Standard, Logo „das b“, Profil als Knopf oben rechts, Vorschaubild für geteilte Links (`preview.jpg`).
- Raten: „P!nk“, „Wham!“, „BA$$“ und Ein-Buchstaben-Titel zählen (#37). Lyrics hält bei Ausfall von LRCLIB oder YouTube an, ohne Leben zu kosten (#38). Tote Hörproben werden von selbst ersetzt (#41).
- Online: Gäste sehen, wenn der Host weg ist oder sie entfernt wurden, falsche Codes enden mit „Room not found“ (#39), pro Browser ist nur ein Tab Host (#40), Offline-Spieler lassen sich überspringen oder entfernen (#36).
- Timeline: Im Finale wird die Runde zu Ende gespielt, Gleichstand geht in die Verlängerung (#35).
- Online-Räume verschlüsselt, Raumcode mit 8 Zeichen, empfangene Daten werden geprüft (`guard.js`), Content-Security-Policy.
- Aufgeräumt (#47): Deck-Bau in `listDeck()`, toter Code und ungenutzte CSS-Klassen weg, README mit Links.
- To-dos stehen als Issues im Repo, siehe „Zusammenarbeit über GitHub-Issues“.

Wenn du etwas änderst und pushst, diesen Abschnitt mitpflegen.

**Offene Punkte / bekannte Grenzen:**
- 23 Songs ohne Monat (deutsche Hits ohne genaues Datum in Wikipedia, 12 mit Single im Vorjahr des Chart-Jahrs, z. B. „Take On Me“, „Heart of Glass“).
- Keine Profilbilder für Samra und The Notorious B.I.G.
- Apple liefert manchmal Sampler-Cover (z. B. ABBA aus einer Best-of). 5 Songs gibt es bei Apple nur zensiert (u. a. „Crank That“, „My Heart Will Go On“).
- Online hängt am öffentlichen HiveMQ-Broker (kein eigener Server).
