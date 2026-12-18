#!/bin/bash
# Startet Jahrgang lokal und öffnet es im Browser.
cd "$(dirname "$0")"
PORT=8765
echo "Jahrgang läuft auf http://127.0.0.1:$PORT/  (Fenster offen lassen, zum Beenden ctrl+C)"
( sleep 1; open "http://127.0.0.1:$PORT/" ) &
python3 -m http.server $PORT --bind 127.0.0.1
