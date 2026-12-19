# Jahrgang – das Musik-Zeitstrahl-Spiel

Song läuft über Spotify, du ziehst die Karte in deine Zeitleiste und tippst Titel und Interpret. Wer zuerst 10 Karten richtig liegen hat, gewinnt. 2–8 Spieler oder Teams, ~520 Chart-Hits aus Deutschland und den USA (1976–2025).

## Starten

Doppelklick auf **„Jahrgang starten.command“**. Es öffnet sich `http://127.0.0.1:8765/` im Browser.
Das Terminal-Fenster offen lassen, solange ihr spielt.

> Falls macOS beim ersten Mal meckert: Rechtsklick auf die Datei → „Öffnen“ → „Öffnen“.

Wichtig: immer über `127.0.0.1` öffnen, **nicht** über `localhost` – sonst lehnt Spotify den Login ab.

## Spotify einmalig einrichten (ca. 3 Minuten)

Spotify erlaubt Fernsteuerung nur über eine eigene App-ID. Die legst du einmal an:

1. Auf <https://developer.spotify.com/dashboard> mit deinem Spotify-Konto einloggen → **Create app**.
2. Name und Beschreibung egal. Bei **Redirect URI** genau eintragen: `http://127.0.0.1:8765/`
3. Bei den APIs **Web API** anhaken → speichern.
4. In der App unter **Settings** die **Client ID** kopieren und auf der Jahrgang-Seite einfügen.
5. „Mit Spotify anmelden“ klicken und zustimmen.
6. Spotify auf Handy/PC/Box öffnen, kurz irgendwas abspielen, dann in Jahrgang oben rechts das Gerät auswählen.

**Voraussetzungen:** Für eigene Spotify-Apps verlangt Spotify, dass der App-Besitzer **Spotify Premium** hat. Andere Konten (max. 5) kannst du im Dashboard unter *User Management* freischalten – musst du aber nicht, es reicht wenn ein Gerät (deins) die Musik steuert.

## Wie die Musik läuft

- Die Website spielt nichts selbst ab. Sie sagt deiner Spotify-App „spiel jetzt diesen Song“.
- Leg das Handy mit Spotify umgedreht hin, damit niemand den Titel sieht.
- Findet Spotify einen Song nicht, wird er automatisch und kostenlos durch einen neuen ersetzt.
- **Ohne Premium / ohne Spotify:** „Song-Info für DJ“ zeigt dem DJ Titel und Interpret – der sucht ihn dann selbst auf irgendeinem Dienst. Klappt das Fernsteuern nicht, erscheint außerdem „In Spotify öffnen“ (zeigt den Titel auf dem Handy, also nur der DJ schaut).

## Regeln

- 2–8 Spieler oder Teams (Team = gemeinsame Zeitleiste und Token). Reihenfolge wird ausgelost, dann im Uhrzeigersinn.
- Alle starten mit **1 Token** und einer **verdeckten Startkarte**. Reihum wird jede Startkarte abgespielt – Titel und Interpret richtig eintippen = +1 Token. Dann wird sie aufgedeckt.
- **Dein Zug:** Song hören → Karte per Drag & Drop in deine Zeitleiste ziehen (oder auf eine Lücke **+** tippen) → Titel und Interpret eintippen → **Einloggen**.
- Titel und Interpret richtig = +1 Token, egal ob die Position stimmt. Nur wer am Zug ist, kann so Token verdienen. Kein Token-Limit.
- Nach dem Einloggen haben die anderen **10 Sekunden**: Namen antippen, dann die Lücke, wo der Song ihrer Meinung nach hingehört. Wer zuerst auf einer Lücke liegt, hat sie – die anderen nehmen eine andere oder ziehen zurück.
- **Aufdecken:** Richtig gelegt → Karte bleibt. Falsch, aber ein Token liegt richtig → dessen Besitzer bekommt die Karte. Sonst fliegt sie raus. Gelegte Token sind immer weg.
- Token kann man nur zum Legen benutzen (kein Überspringen, kein Kaufen).
- Gleiches Jahr wie eine liegende Karte? Darf davor oder dahinter.
- Wer zuerst **10 Karten** hat (Startkarte zählt mit), gewinnt.

**Wann zählt die Antwort?** Titel muss stimmen; beim Interpret reicht bei Features einer (beide gehen auch). Groß/klein, Akzente, Satzzeichen, „The“ und Zusätze in Klammern sind egal, kleine Tippfehler gehen durch (1 Buchstabe bei kurzen, 2 bei langen Namen).

## Songs anpassen

Alle Songs stehen in `songs.js`, eine Zeile pro Song:

```js
[1983, "Nena", "99 Luftballons", "DE"],
```

Jahr = Jahr der Erstveröffentlichung · Charts: `DE`, `US` oder `B` (beide). Einfach Zeilen hinzufügen oder löschen.
Die Jahre stammen aus meinem Wissen, nicht aus einer Datenbank – wenn dir ein Jahr falsch vorkommt, korrigier es in der Datei.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Seite |
| `app.js` | Spiellogik und Oberfläche |
| `match.js` | Prüft getippte Titel und Interpreten |
| `spotify.js` | Spotify-Login, Songsuche, Fernsteuerung |
| `songs.js` | Songliste |
| `style.css` | Design |
| `Jahrgang starten.command` | Startet den lokalen Server |

Spielstand, Login und gefundene Spotify-Songs werden im Browser gespeichert (localStorage) – nichts verlässt deinen Rechner außer den Anfragen an Spotify.
