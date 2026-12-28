# Beatline – the music timeline game

A 30-second preview plays, you drag the card into your timeline and type title and artist. Get 10 cards in the right order to win. 2–8 players, solo or in up to 4 teams, more than 3,200 songs from 1975 to 2026 in eight decks.

## Start

Double-click **“Beatline starten.command”**. It opens `http://127.0.0.1:8765/` in your browser.
Keep the Terminal window open while you play.

> If macOS complains the first time: right-click the file → “Open” → “Open”.

## Start screen

- At the top you pick the game: **Timeline** (the classic game, described below) or **Lyrics** (see [Lyrics mode](#lyrics-mode)).
- **Your profile** (button at the top right): your name and profile picture. Click the picture to open the picker with search.
- **Create room**: opens an online room right away. You are the host. (There is no separate local mode any more – to play on one screen, the host fills free seats with players on their device.)
- **Join room**: type an 8-character room code and click **Join**.

## Waiting room

- The turntable (switched off) is in the middle, with the seats around it. Every player sits there with picture and name.
- **Online:** the room code is at the top left. **Copy invite link** and send it around. Whoever opens the link only sees their profile (picture + name) and **Join room**, then takes a seat at the table. The host can also fill free seats with players who play on the host's device.
- **Room settings** (host only): Solo or Teams (2–4 teams, “Shuffle teams” spreads everyone evenly), difficulty (Year or Month/Year), deck (Charts – 50 years, German charts, US charts, Adrian's playlist, Hiphop & RnB, Whitegirl, Deutschrap, All songs mixed – each with a short description and the number of songs), cards to win, from/to year.
- **Start game** (host only) starts the game.

## Playing online

Everyone plays on their own device and hears the songs there. Whoever's turn it is drags and types on their device; the others watch live and place their tokens within the 10 seconds on their own device. First token on a gap owns it.

Someone lost their connection? Their seat shows **offline**. The host can **skip their turn** (they keep cards, tokens and lives) or **remove** them with the ✕ on their seat. Removed players cannot come back to that room.

- No account needed. Moves go through a free public message server (HiveMQ). Everything is encrypted with the room code, so only people who have the code or the invite link can follow the game.
- Reloaded the page or briefly offline? Just reload and you're back in.
- The host must keep the page open, because the host's page runs the game.
- Tip: call each other on Discord or FaceTime while playing.

## The table

- Everyone sits around a table. Whoever's turn it is sits **at the front**, and their timeline lies large in front of everyone, the same on every device. When the next turn starts, the table rotates.
- The **turntable** in the middle plays the preview on a loop. Next to it are the deck and the round or token timer.
- Every revealed card shows cover, year, title and artist. All card backs look the same.
- **Tap a revealed card** to see it large: full title and artist, release date, album, genre and length. The song plays on your device only; the song of the round pauses and carries on when you close the card.
- ⚙ at the top right: volume for the song, the log-in sound and the timer. ☾ / ☀ switches dark and light mode.

## Music

- The previews (30 seconds each) come from Apple's public music search and play right in the browser. No account, no subscription, nothing to set up – just internet.
- Connect your laptop or phone to a speaker. ⚙ → ▶ next to “Song” tests the sound.
- The song starts by itself and loops until the reveal. If the browser blocks it, tap the turntable. “↺” plays the preview from the start, “❚❚” pauses it – only on your device, the others keep listening.
- Logging in plays a short arcade sound; while the token timer runs, it beeps every second (higher for the last 3 seconds).
- Title and artist are shown nowhere until the reveal.
- If a song has no preview, it is replaced automatically.

## Rules

- 2–8 players, solo or in teams. At the start a light runs around the table and stops at the player who begins, then it goes clockwise.
- After a card is revealed, the player whose turn is next (or the host) taps **Next** – everyone else sees who they're waiting for.
- **Teams:** up to 4 – red, blue, purple, green. In the waiting room everyone keeps their own seat and picture; tap your seat to pick your team (the host can also move people). In the game each team gets one seat with all member pictures, a shared timeline and shared tokens. Every member can drag and type on their own device. At least 2 teams need players to start.
- Everyone starts with **1 token** and a **face-down start card**. Each start card is played in turn – type title and artist correctly for +1 token. Then it's revealed.
- **Your turn:** listen → drag the face-down card into your timeline (or tap it, then tap a gap) → type title and artist → **Log in**.
- Title and artist right = +1 token, whether the position is right or not. Only the player whose turn it is can earn tokens this way. No token limit.
- After you log in, the others have **10 seconds**: drag a token from the tray next to the timeline into the gap where they think the song belongs (or tap a token, then a gap). First come, first served on each gap. Don't want to place one? Tap **No token**. As soon as everyone else with a token has decided – placed a token or tapped No token – the card is revealed without waiting for the timer. Until then you can still change your mind. If nobody else has a token, the card is revealed right away.
- **Reveal:** placed right → you keep the card. Wrong, but a token is right → its owner gets the card. Otherwise it's discarded. Placed tokens are always gone.
- Tokens can only be used for placing.
- **Keyboard:** Tab and Enter are enough for a whole turn – Enter on the card, Enter on a gap, type, **Log in**. Esc closes windows.
- Same year as a card in the timeline? It may go right before or after it.
- **Difficulty Month/Year:** cards show month and year (e.g. “Mar 2021”) and the order has to be right down to the month; only the same month and year may go either side. Good for rounds within one decade. Only songs with a known release month are in the deck.
- Once someone has **10 cards** (start card counts), the round is played to the end. Then the most cards win. Tied at the top? Another full round, until one player is ahead.

**When does an answer count?** Generously:
- Case, accents, punctuation, “The” and extras in brackets don't matter.
- Typos are fine: the longer the name, the more (up to 4 letters for very long ones). Spellings that sound the same count too (“Depesh Mode”, “Gronemeier”, “Bohemian Rapsody”). Very short words (up to 4 letters) must be exact.
- For the title, the beginning (“Atemlos”, “Über sieben Brücken”) or a large part is enough.
- For the artist, first or last name is enough (“Kylie”, “Bourani”); with features, one of the artists.

## Lyrics mode

A second game, online only – everyone plays on their own phone or laptop.

- **Start:** pick **Lyrics** at the top of the start screen → **Create room** and send the invite link. Guests who open the link land in the Lyrics room automatically.
- **Room settings:** deck (**US charts** or **Hiphop & RnB**), cards to win (default 10), lives (default 3), from/to year.
- **Who starts** is drawn at the table, then it goes clockwise. After a song is revealed, the next player (or the host) taps **Next song**.
- **Your turn:** the song plays on everyone's device (YouTube) and stops right before a line of the hook. Only then do you see the last words that were sung and one gap per missing word (3–6 words, up to the end of the line). You have 20 seconds to type them and may listen once more (that time doesn't count).
- **Right:** you get the card. **Wrong or too slow:** you lose a life, and everyone else has 5 seconds to **BUZZ** – the buzzer bottom right is grey until you're allowed to press it, then it turns red. The first one gets 15 seconds – right steals the card, wrong costs a life and the rest can buzz again. Each player gets one try per song. Nobody knows it → the card is gone.
- **Checking:** capitals, punctuation and apostrophes don't matter, small typos in longer words are fine, “gonna” counts as “going to”. Every missing word has to be there.
- **Out and winning:** at 0 lives you're out and watch the rest. First to 10 cards wins – or the last one with lives left.
- **Sound:** the song plays on the TV in the middle of the table. If a phone stays silent, tap the TV screen once (the lamp blinks yellow and a hint shows up). YouTube may show a short ad before a song – the game waits for it.
- **Nothing plays?** If YouTube won't load for the player whose turn it is (often an ad blocker) or the lyrics server doesn't answer, the game pauses and says why. That player or the host can tap **Try again** or, if the song won't play, **Skip this turn**. Nobody loses a life.
- **Note:** YouTube blocks music videos when the page runs on `127.0.0.1`. For Lyrics use the live site or `http://localhost:8765/`.
- The lyrics come from lrclib.net while you play; they are not stored in the game.

## Profile pictures

The pictures come from `avatars.js`: 31 from the Pinterest board and 115 artist photos (51 artists) from Wikimedia Commons. The artist photos are freely licensed; authors and licenses are listed in `avatars/CREDITS.md` – keep that file. Search finds artists by name (accents don't matter).

To add more: Put the image files in the `avatars/` folder and add one line per picture:

```js
{ id: 'fox', name: 'Fox', src: 'avatars/fox.png', tags: 'animal orange' },
```

`id` is saved and sent online, so keep it short and don't change it later. `name` and `tags` are used for the search. Without a picture, the initials are shown.

## Changing songs

All songs are in `songs.js`, one line per song:

```js
[1983, "Nena", "99 Luftballons", "DE", 1],
```

Year = year of first release · Charts: `DE`, `US`, `B` (both) `A` (Adrian's playlist, in `playlist.js`) `H` (Hiphop & RnB, in `hiphop.js`) `G` (German charts, in `german.js`) `W` (Whitegirl, in `whitegirl.js`) or `R` (Deutschrap, in `deutschrap.js`) · last number = release month (1–12, 0 = unknown; only used for Month/Year). Just add or delete lines.
The years come from my knowledge, not from a database – if a year looks wrong, fix it in the file.

## Files

| File | Contents |
|---|---|
| `index.html` | Page |
| `app.js` | Game logic and interface |
| `avatars.js` | Profile picture pool |
| `match.js` | Checks typed titles and artists |
| `music.js` | Finds the previews and plays them |
| `net.js` | Online rooms over HiveMQ |
| `sfx.js` | Log-in and timer sounds |
| `songs.js` | Song list (charts) |
| `playlist.js` | Adrian's playlist (deck “Adrian's playlist”) |
| `hiphop.js` | Deck “Hiphop & RnB” (own songs plus songs from Adrian's playlist, listed by Apple id) |
| `german.js` | Deck “German charts”: German-language songs only (own songs plus German-language hits from the other lists, listed by Apple id) |
| `whitegirl.js` | Deck “Whitegirl”: sing-along pop (own songs plus pop hits from `songs.js`, listed by Apple id) |
| `deutschrap.js` | Deck “Deutschrap”: German rap from the 90s until today (own songs plus German rap from the other lists, listed by Apple id) |
| `lyrics.js` | Lyrics mode: rules, YouTube player, answer check, screens |
| `lyricsync.js` | Lyrics mode: for each song the YouTube video and up to 3 stopping points in the hook (no lyrics) |
| `store.js` | Saves data in the browser, also copes with blocked or full storage |
| `style.css` | Design |
| `Beatline starten.command` | Starts the local server |

Game state, profile and found previews are saved in the browser (localStorage). Only the searches to Apple, loading the previews, online rooms and – in Lyrics mode – YouTube and lrclib.net use the network.
