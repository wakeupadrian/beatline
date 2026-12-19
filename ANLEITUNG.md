# Jahrgang – das Musik-Zeitstrahl-Spiel

Ein 30-Sekunden-Ausschnitt läuft, du ziehst die Karte in deine Zeitleiste und tippst Titel und Interpret. Wer zuerst 10 Karten richtig liegen hat, gewinnt. 2–8 Spieler oder Teams, ~520 Chart-Hits aus Deutschland und den USA (1976–2025).

## Starten

Doppelklick auf **„Jahrgang starten.command“**. Es öffnet sich `http://127.0.0.1:8765/` im Browser.
Das Terminal-Fenster offen lassen, solange ihr spielt.

> Falls macOS beim ersten Mal meckert: Rechtsklick auf die Datei → „Öffnen“ → „Öffnen“.

## Online mit Freunden spielen

1. Seite öffnen: <https://wakeupadrian.github.io/hitster/>
2. Namen eintippen → **Raum erstellen**. Du bist der Host.
3. **Link kopieren** und an deine Freunde schicken. Die öffnen den Link, tippen ihren Namen ein und klicken **Beitreten**.
4. Sobald alle in der Liste stehen: Einstellungen wählen und **Spiel starten**.

Jeder spielt auf seinem eigenen Gerät und hört die Songs dort. Wer dran ist, zieht und tippt bei sich; die anderen sehen live mit und legen ihre Token in den 10 Sekunden auf ihrem eigenen Gerät. Wer zuerst liegt, hat die Lücke.

- Kein Konto nötig. Die Züge laufen über einen kostenlosen, öffentlichen Nachrichten-Server (HiveMQ). Wer den Raum-Code kennt, könnte mitlesen – also nichts Geheimes in die Namen schreiben.
- Seite neu geladen oder kurz offline? Einfach neu laden, man ist wieder drin.
- Der Host muss die Seite offen lassen – er „rechnet“ das Spiel.
- Zusätzlich kann der Host Spieler hinzufügen, die an seinem Gerät mitspielen.
- Tipp: Nebenbei im Discord oder per FaceTime telefonieren.

## So sieht der Tisch aus

- Alle sitzen rund um einen Spieltisch. Wer dran ist, sitzt **unten vorne**, und sein Zeitstrahl liegt groß vor allen – auf jedem Gerät gleich und gerade lesbar. Ist der Nächste dran, dreht sich der Tisch, bis er vorne sitzt.
- In der Mitte steht der **Plattenspieler**: Antippen = Abspielen/Pause. Daneben der Kartenstapel und die Runde bzw. der Token-Timer.
- Jede aufgedeckte Karte zeigt Cover, Jahr, Titel und Interpret. Die Rückseite ist bei allen Karten gleich.
- Beim Aufdecken dreht sich die Karte groß in der Mitte um und fliegt dann an ihren Platz – oder zum Platz von dem, der sie sich schnappt.
- Oben rechts schaltet ☾ / ☀ zwischen dunklem und hellem Modus um.

## Wie die Musik läuft

- Die Ausschnitte (je 30 Sekunden) kommen über die öffentliche Apple-Musiksuche und laufen direkt im Browser. Kein Konto, kein Abo, nichts einzurichten – nur Internet.
- Für die Runde Laptop oder Handy an eine Box hängen. „🔊 Ton testen“ auf der Startseite prüft, ob Sound kommt.
- Der Song startet nach „Weiter“ von selbst und läuft in Schleife, bis aufgedeckt wird. Falls der Browser das blockiert: einfach auf den Plattenspieler tippen. „↺“ spielt den Ausschnitt nochmal von vorn.
- Beim Einloggen kommt ein kurzer Arcade-Klang, während der Token-Timer läuft, piept es jede Sekunde (die letzten 3 Sekunden höher). Leiser wird beides mit dem Lautstärkeregler.
- Titel und Interpret stehen nirgends, bis aufgedeckt wird.
- Gibt es zu einem Song keinen Ausschnitt, wird er automatisch durch einen neuen ersetzt.

## Regeln

- 2–8 Spieler oder Teams (Team = gemeinsame Zeitleiste und Token). Reihenfolge wird ausgelost, dann im Uhrzeigersinn.
- Alle starten mit **1 Token** und einer **verdeckten Startkarte**. Reihum wird jede Startkarte abgespielt – Titel und Interpret richtig eintippen = +1 Token. Dann wird sie aufgedeckt.
- **Dein Zug:** Song hören → die verdeckte Karte, die vor dir liegt, in deinen Zeitstrahl ziehen (die Nachbarkarten rutschen zur Seite) → Titel und Interpret eintippen → **Einloggen**.
- Titel und Interpret richtig = +1 Token, egal ob die Position stimmt. Nur wer am Zug ist, kann so Token verdienen. Kein Token-Limit.
- Nach dem Einloggen haben die anderen **10 Sekunden**: einen Token aus der Ablage rechts neben dem Zeitstrahl in die Lücke ziehen, wo der Song ihrer Meinung nach hingehört (oder Token antippen, dann Lücke). Wer zuerst auf einer Lücke liegt, hat sie – die anderen nehmen eine andere oder ziehen zurück. Hat niemand sonst einen Token, wird sofort aufgedeckt.
- **Aufdecken:** Richtig gelegt → Karte bleibt. Falsch, aber ein Token liegt richtig → dessen Besitzer bekommt die Karte. Sonst fliegt sie raus. Gelegte Token sind immer weg.
- Token kann man nur zum Legen benutzen (kein Überspringen, kein Kaufen).
- Gleiches Jahr wie eine liegende Karte? Darf davor oder dahinter.
- Wer zuerst **10 Karten** hat (Startkarte zählt mit), gewinnt.

**Wann zählt die Antwort?** Großzügig, ähnlich wie bei Krillion:
- Groß/klein, Akzente, Satzzeichen, „The“ und Zusätze in Klammern sind egal.
- Tippfehler gehen durch: je länger der Name, desto mehr (bis 4 Buchstaben bei sehr langen). Gleich klingende Schreibweisen zählen auch („Depesh Mode“, „Gronemeier“, „Bohemian Rapsody“). Sehr kurze Wörter (bis 4 Buchstaben) müssen genau stimmen.
- Beim Titel reicht der Anfang („Atemlos“, „Über sieben Brücken“) oder ein großer Teil.
- Beim Interpret reicht Vor- oder Nachname („Kylie“, „Bourani“), bei Features einer der Artists.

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
| `music.js` | Sucht die Ausschnitte und spielt sie ab |
| `net.js` | Online-Räume über HiveMQ |
| `songs.js` | Songliste |
| `style.css` | Design |
| `Jahrgang starten.command` | Startet den lokalen Server |

Spielstand und gefundene Ausschnitte werden im Browser gespeichert (localStorage). Ins Netz gehen nur die Suchanfragen an Apple und das Laden der Ausschnitte.
