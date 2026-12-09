# Chicken Gate

An ESP32 hen-house monitor for a flock of three hens, built for the MSc
Sensing and IoT module at Imperial College London. Two IR break beams count
hens through the pop-hole, an AS7343 multispectral sensor tracks dusk, a reed
switch reports whether the door is shut, and the keeper gets phone alerts and
a web app, **The Hen House**.

**Web app:** https://domfieldhouse.github.io/chicken-gate/

## How it fits together

```
 hen house                         cloud                          keeper's phone
┌──────────────┐   MQTT over TLS   ┌──────────────┐   MQTT over   ┌────────────────────┐
│ ESP32 board  │ ───────────────▶ │ MQTT broker  │ ◀──────────── │ The Hen House      │
│ beams, light │    port 8883      │ (EMQX Cloud) │  secure Web-  │ (GitHub Pages)     │
│ door sensor  │  login: board     └──────────────┘  Sockets 8084 │ login: keeper      │
└──────────────┘                                     └────────────────────┘
```

Both ends connect out to the broker, so the board accepts no incoming
connections. Commands from the app (fix the hen count or flock size) are
checked on the board before it acts. Details: [docs/MQTT.md](docs/MQTT.md).

## In this repo

| Folder | What |
| --- | --- |
| `app/` | The Hen House web app: plain HTML, CSS and JavaScript, no build step. Live over MQTT, or a demo evening. |
| `docs/` | The MQTT protocol, logins and security choices. |
| `firmware/chicken_gate_v4/` | ESP32 firmware v4: v3's sensing plus MQTT over TLS, checked commands. Copy `secrets.example.h` to `secrets.h` and fill it in. |
| `tools/fake_board.py` | A stand-in board that plays an evening over MQTT, for testing the app without the coop. |

## No passwords in here

The keeper types their password into the app. The board's WiFi and broker
passwords go in `secrets.h` on the ESP32, which `.gitignore` keeps out of the
repo.
