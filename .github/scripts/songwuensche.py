"""Holt Songwünsche vom MQTT-Broker und trägt sie in SONGWUENSCHE.md ein.

Das Spiel (net.js, NET.wish) legt jeden Wunsch als retained Nachricht auf einem eigenen Topic
unter WISH_TOPIC ab. Dieses Skript läuft in der GitHub Action .github/workflows/songwuensche.yml:

    python songwuensche.py collect --file SONGWUENSCHE.md --topics topics.txt
        abonniert alle Wünsche, hängt neue an die Datei an, merkt sich die Topics
    python songwuensche.py clear --topics topics.txt
        löscht die abgeholten Wünsche auf dem Broker (erst nach erfolgreichem Push)
"""
import argparse
import json
import re
import sys
import time
import unicodedata

import paho.mqtt.client as mqtt

BROKER, PORT = 'broker.hivemq.com', 1883
WISH_TOPIC = 'jahrgang-q7x2k/wishes/v1/+'
WAIT_S = 8          # so lange retained Nachrichten einsammeln
MAX_LEN = 120

HEADER = """# Songwünsche

Wünsche aus der Suchleiste „Is my song in Beatline?“ im Spiel. Eine GitHub Action
(`.github/workflows/songwuensche.yml`) holt sie alle paar Stunden vom MQTT-Broker und hängt sie hier an.

Song ins Spiel aufgenommen oder abgelehnt? Haken setzen: `- [x]`.

"""


def connect():
    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id='beatline-wishes-' + str(int(time.time())))
    c.connect(BROKER, PORT, keepalive=30)
    return c


def clean(text):
    """Eine Zeile, keine Markdown-Steuerzeichen, begrenzte Länge."""
    t = re.sub(r'\s+', ' ', str(text)).strip()
    t = t.replace('`', "'")
    return t[:MAX_LEN]


def key(text):
    t = unicodedata.normalize('NFD', text.lower())
    t = ''.join(ch for ch in t if not unicodedata.combining(ch))
    return re.sub(r'[\W_]+', ' ', t).strip()  # \W statt a-z: auch arabische oder kyrillische Wünsche zählen


def collect(path, topics_path):
    got = {}

    def on_message(_c, _u, m):
        if m.retain and m.payload:
            got[m.topic] = m.payload

    c = connect()
    c.on_message = on_message
    c.subscribe(WISH_TOPIC, qos=1)
    c.loop_start()
    time.sleep(WAIT_S)
    c.loop_stop()
    c.disconnect()

    try:
        with open(path, encoding='utf-8') as f:
            doc = f.read()
    except FileNotFoundError:
        doc = HEADER
    known = {key(m.group(1)) for m in re.finditer(r'`([^`]*)`', doc)}

    wishes = []
    for payload in got.values():
        try:
            msg = json.loads(payload)
            wishes.append((str(msg.get('at', '')), clean(msg.get('q', ''))))
        except (ValueError, AttributeError):
            continue
    new = []
    for at, text in sorted(wishes):  # älteste zuerst
        day = at[:10] if re.fullmatch(r'\d{4}-\d{2}-\d{2}', at[:10]) else time.strftime('%Y-%m-%d')
        k = key(text)
        if len(k) < 2 or k in known:
            continue
        known.add(k)
        new.append(f'- [ ] {day} · `{text}`\n')

    if new:
        if not doc.endswith('\n'):
            doc += '\n'
        doc += ''.join(new)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(doc)
    with open(topics_path, 'w', encoding='utf-8') as f:
        f.write(''.join(t + '\n' for t in got))
    print(f'{len(got)} Wünsche abgeholt, {len(new)} neu eingetragen.')


def clear(topics_path):
    with open(topics_path, encoding='utf-8') as f:
        topics = [line.strip() for line in f if line.strip().startswith(WISH_TOPIC[:-1])]
    if not topics:
        print('Nichts zu löschen.')
        return
    c = connect()
    c.loop_start()
    for t in topics:
        c.publish(t, b'', qos=1, retain=True).wait_for_publish(10)
    c.loop_stop()
    c.disconnect()
    print(f'{len(topics)} Wünsche auf dem Broker gelöscht.')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['collect', 'clear'])
    ap.add_argument('--file', default='SONGWUENSCHE.md')
    ap.add_argument('--topics', required=True)
    a = ap.parse_args()
    if a.mode == 'collect':
        collect(a.file, a.topics)
    else:
        clear(a.topics)


if __name__ == '__main__':
    sys.exit(main())
