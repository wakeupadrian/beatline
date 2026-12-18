# Jahrgang – das Musik-Zeitstrahl-Spiel

Song läuft über Spotify, du legst ihn in deine Zeitleiste – vor, hinter oder zwischen deine Karten. Wer zuerst 10 Karten richtig liegen hat, gewinnt. 2–8 Spieler oder Koop, ~520 Chart-Hits aus Deutschland und den USA (1976–2025).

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

## Regeln (kurz)

- Jede:r startet mit 1 offenen Karte und 2 Token. Älteste Startkarte beginnt.
- Song hören → Lücke in der eigenen Zeitleiste anklicken → „Hier ablegen“.
- **Interpret + Titel** richtig gesagt = +1 Token (max. 5), auch wenn die Position falsch ist.
- **Überspringen:** 1 Token.
- **Einspruch!:** 1 Token. Andere legen ihren Token in *deine* Zeitleiste dorthin, wo der Song ihrer Meinung nach hingehört. Liegst du falsch und sie richtig, kriegen sie die Karte. Token ist so oder so weg.
- **Karte kaufen:** 3 Token, jederzeit – Karte wird direkt richtig einsortiert.
- Gleiches Jahr wie eine liegende Karte? Darf davor oder dahinter.
- **Profi:** zusätzlich Interpret + Titel nötig (5 Token, keine neuen). **Experte:** zusätzlich exaktes Jahr (3 Token, keine neuen). Stufen sind pro Spieler mischbar.
- **Koop:** eine gemeinsame Zeitleiste, 5 Token, jeder Fehler kostet einen.

Ob jemand Interpret/Titel/Jahr richtig gesagt hat, hakt ihr nach dem Aufdecken selbst ab – wie am Tisch.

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
| `spotify.js` | Spotify-Login, Songsuche, Fernsteuerung |
| `songs.js` | Songliste |
| `style.css` | Design |
| `Jahrgang starten.command` | Startet den lokalen Server |

Spielstand, Login und gefundene Spotify-Songs werden im Browser gespeichert (localStorage) – nichts verlässt deinen Rechner außer den Anfragen an Spotify.
