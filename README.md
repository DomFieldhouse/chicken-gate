# Chicken Gate: Are the Hens In?

An ESP32 hen-house monitor for a flock of three hens, built for the MSc
Sensing and Internet of Things module (DESE71003) at Imperial College London.
Two IR break beams across the pop-hole count hens in and out, an AS7343
multispectral sensor tracks dusk, a reed switch reports whether the door is
shut, and the keeper gets phone alerts (ntfy) and a web app, **The Hen House**.

This repository is reference [14] of the report *Are the Hens In? Low-Cost
Sensing to Verify Flock Safety*. It holds the firmware, the raw event logs and
the scripts that replay them.

- **Web app:** https://domfieldhouse.github.io/chicken-gate/ (shows a demo
  evening of real readings from 22 November without a login)
- **Video:** https://youtu.be/EhjKxjfPYFk

## How it fits together

```
 hen house                         cloud                          keeper's phone
┌──────────────┐   MQTT over TLS   ┌──────────────┐   MQTT over   ┌────────────────────┐
│ ESP32 board  │ ───────────────▶ │ MQTT broker  │ ◀──────────── │ The Hen House      │
│ beams, light │    port 8883      │ (EMQX Cloud) │  secure Web-  │ (GitHub Pages)     │
│ door sensor  │  login: board     └──────────────┘  Sockets 8084 │ login: keeper      │
└──────────────┘                                     └────────────────────┘
       │ HTTPS: push alerts (ntfy.sh), sunset time (sunrise-sunset.org)
```

The ESP32 makes every decision (counting, dusk, door, alerts) and keeps the
full logs in its own flash. The cloud only relays copies of its state, so if
the WiFi or broker drops, counting and logging carry on. Both ends connect out
to the broker, so the board accepts no incoming connections, and commands from
the app (fix the hen count or the flock size) are checked on the board before
it acts. Details: [docs/MQTT.md](docs/MQTT.md).

On 9 December firmware v4 was tested end to end: the board joined the WiFi,
connected to EMQX over TLS with the broker's certificate checked, the web app
signed in as the keeper showed its live data, and the ntfy alerts reached the
keeper's phone.

## Results in brief

- **Real hens, 22 November:** every hen entry the keeper tapped was detected
  (4 of 4) and three hovers at the door were ignored. The board's final count
  was 4, not 3: the extra entry came a second before the gate was shut.
  Replaying the evening at 1500 ms gives the correct 3. A second hen evening
  was recorded but its log was corrupted, so it is not here.
- **Hold time:** 300 ms (v1) split crossings where the object paused between
  the beams. Raised to **1500 ms** in v2. In the lab, single crossings went
  from 21/24 and 38/39 to 62/63 (10 cm beams) and 26/26 (5 cm), and all 34
  turn-backs were excluded. A sweep of every log from 100 to 3000 ms puts the
  working range at about 1.1 to 2.0 s.
- **Main limitation:** two hens crossing together are counted as one (all 12
  lab pairs merged at 1500 ms).
- **Dusk:** on 22 November the first hen went in at a light level of 0.18 and
  the flock was in by about 0.06 (23 and 29 minutes after sunset), so the dusk
  threshold was set to 0.2 (sensor units, one evening's calibration).
- **Cost:** the parts for the prototype came to just under £50.

## Firmware versions

| Folder | Version | What changed |
| --- | --- | --- |
| `firmware/chicken_gate_v1/` | v1 | Beam counting (300 ms hold), light logging every 30 s, sunset API, ntfy alerts, local web page. Used on 22 Nov and lab runs 1 and 2. |
| `firmware/chicken_gate_v2/` | v2 | Hold time 1500 ms, dusk threshold 0.2, light logged during crossings, BLOCKED event after 60 s. Lab runs 3 and 4. |
| `firmware/chicken_gate_v3/` | v3 | Reed switch on the door (50 ms debounce), door alerts. |
| `firmware/chicken_gate_v4/` | v4 | v3's sensing plus MQTT over TLS to EMQX, checked commands, certificate checks on all HTTPS calls, local web page off by default. Passwords moved to `secrets.h`. |

v1 to v3 are kept as a record of the work. Their WiFi password, ntfy topic and
hotspot password have been replaced with placeholders, and v4 is the one to
build. For v4, copy `secrets.example.h` to `secrets.h` and fill it in.

Libraries: Arduino core for the ESP32, SparkFun AS7343, and for v4
PubSubClient and ArduinoJson 7.

### Wiring

| Part | Connection to the ESP32 |
| --- | --- |
| AS7343 light sensor | VIN to 3V3, GND, SDA to GPIO21, SCL to GPIO22 |
| IR break beam, outer | Receiver to GPIO26, internal pull-up, interrupt on change |
| IR break beam, inner | Receiver to GPIO27, internal pull-up, interrupt on change |
| Reed switch, normally open | GPIO33 to GND, internal pull-up; shut door reads LOW |

### Settings

| Setting | Value |
| --- | --- |
| Crossing hold time | 1500 ms (v2 onwards; 300 ms in v1) |
| Beam blocked event | 60 s |
| Light sample period | 30 s, automatic gain |
| Dusk threshold | 0.2 (sensor units) |
| Door debounce | 50 ms |
| Late warning | 45 min after sunset |
| Door-open reminder | 20 min |

The coop's latitude and longitude, used for the sunset lookup, are rounded to
the nearest city.

## In this repo

| Folder | What |
| --- | --- |
| `firmware/` | ESP32 firmware v1 to v4 (above). |
| `data/event-logs/` | Raw beam, door and light event logs from the board: the 22 Nov hen evening and the lab runs. See [data/README.md](data/README.md). |
| `analysis/` | Python scripts that replay the logs through the counting logic at any hold time (hold-time sweep, report figures). See [analysis/README.md](analysis/README.md). |
| `app/` | The Hen House web app: plain HTML, CSS and JavaScript, no build step. Live over MQTT, or a demo evening. |
| `docs/` | The MQTT protocol, logins and security choices. |
| `tools/fake_board.py` | A stand-in board that plays an evening over MQTT, for testing the app without the coop. |

## Reproducing the results

```
pip install pandas numpy matplotlib
cd analysis
python run1.py            # scores lab run 1 trial by trial at a chosen hold time
python sweep_fine.py      # replays every log at hold times 100 to 3000 ms
python timing_chart.py    # draws the hold-time sweep figure
```

Replaying a log at 300 ms reproduces every decision the v1 board made, which
is how the replay was checked against the hardware.

## No passwords in here

The keeper types their password into the app. The board's WiFi, broker and
ntfy details go in `secrets.h` on the ESP32, which `.gitignore` keeps out of
the repo.

## Use of generative AI

Claude (Anthropic) was used to help analyse the event logs, produce the
figures and the Python analysis scripts, and write the web app and firmware
code. All measurements, tests and design choices are the author's own, and the
AI-assisted code was checked and edited by hand.
