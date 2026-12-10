# MQTT protocol: board ⇄ broker ⇄ Hen House app

The board (ESP32) and the web app never talk to each other directly. Both
connect **out** to a cloud MQTT broker over TLS (EMQX Cloud Serverless,
free tier; any broker with MQTT over TLS and WebSockets over TLS will do), each with its own
login. The board accepts no incoming connections.

```
ESP32 board ──MQTT/TLS :8883──▶ EMQX Cloud ◀──MQTT over WSS :8084 /mqtt── The Hen House (GitHub Pages)
  login: board                                      login: keeper (typed in on the phone)
```

## Topics

All topics start with a base topic, one per coop: `chickengate/coop1`.

| Topic | Direction | Retained | Payload |
| --- | --- | --- | --- |
| `<base>/status` | board → app | yes | JSON status, below. Sent on every change and at least every 60 s. |
| `<base>/log` | board → app | yes | JSON array of the most recent events, newest first (the last 20 from firmware v4; `fake_board.py` sends 30). Re-sent whenever an event is added. |
| `<base>/online` | board → app | yes | `online` on connect. `offline` is the board's MQTT last will, so the broker sends it if the board drops off. |
| `<base>/cmd` | app → board | no | JSON command, below. |
| `<base>/ack` | board → app | no | JSON reply to each command. |

Retained messages mean a phone that opens the app at any time gets the
current state and tonight's recent events straight away, without the board
having to keep history for each viewer.

### status

The same fields as the v3 firmware's local `/status` page:

```json
{"fw":"v4","time":"2026-12-04 16:10:05","inside":2,"flock":3,"door":"open","door_since_s":300,
 "light":0.35,"blue_red":1.2,"beam_outer":"clear","beam_inner":"clear",
 "sunset":"15:52","last_pass":"IN @ 16:05:11","uptime_s":5400}
```

`light` is `vis_norm` (`-1` if the light sensor failed). `time` is the
board's local time (UK). `sunset` is `HH:MM`, local.

### log

Rows from `events.csv` (minus the raw `BEAM` edges, which are too chatty):

```json
[{"time":"2026-12-04 16:05:11","type":"PASS","detail":"IN dur_ms=1830 edges=4","inside":2}, ...]
```

Types the app understands: `PASS` (`IN` / `OUT` / `ABORT`), `DOOR` (`OPEN` /
`SHUT`), `DUSK` (light fell below the bedtime level; new in v4), `SUN`,
`NOTIFY`, `NOTIFY_FAIL`, `BOOT`, `SET`, `CMD_REJECTED`, `BLOCKED`, `MARK`.
Anything else is ignored by the app.

### cmd and ack

```json
{"id":"k3j9x2a1","set":{"inside":3}}
{"id":"k3j9x2a1","set":{"flock":4,"inside":4}}
```

The board replies on `ack` with the same `id`:

```json
{"id":"k3j9x2a1","ok":true}
{"id":"k3j9x2a1","ok":false,"error":"Hens inside must be between 0 and the flock size"}
```

**The board checks every command before acting on it**, because the broker
login is the only thing standing between the internet and the board:

1. Payload at most 256 bytes and valid JSON.
2. Has a non-empty `id` and a `set` object, and `set` has only the keys
   `inside` and `flock`. Anything else (for example opening the door, clearing
   logs, changing the WiFi) is refused: those are not remote actions.
3. Values are whole numbers: `flock` 1 to 12, `inside` 0 to `flock`.
4. At most 10 commands a minute.

A refused command is logged as `CMD_REJECTED` and answered with `ok: false`.
`tools/fake_board.py` implements exactly these checks, so it doubles as the
reference for firmware v4.

## Logins and security

| Who | Login | Where the password lives |
| --- | --- | --- |
| Board | `board` | In `secrets.h` on the ESP32, which is in `.gitignore`. |
| Keeper | `keeper` | Typed into the app's Connect screen. Kept for the browser tab only, or on the phone if "Remember me" is ticked. Never in the repo or the page code. |

- TLS everywhere: the board uses port 8883 and checks the broker's certificate
  (no `setInsecure()`); the app only accepts `wss://` addresses (plain `ws://`
  is allowed only for a test broker on `localhost`).
- Two logins means either can be changed or revoked without touching the other.
- If the broker can limit each login to certain topics (EMQX Cloud has an
  Authorization page for this), use these rules so a stolen keeper login can
  only ask, never pretend to be the board:

  | Login | Publish | Subscribe |
  | --- | --- | --- |
  | `board` | `status`, `log`, `online`, `ack` | `cmd` |
  | `keeper` | `cmd` | `status`, `log`, `online`, `ack` |

  Even without them, the board-side checks above still apply.
- The board checks the broker's certificate. EMQX's is signed by a public CA,
  which `fake_board.py` trusts already; the ESP32 needs that root CA
  certificate in its firmware (it is public, not a secret).
- Broker choice: HiveMQ Cloud was the first pick, but it no longer offers a
  free plan (8 Dec 2026), so the project uses EMQX Cloud Serverless. Nothing
  in the app or protocol is tied to one broker.
- The broker address and topic names are not secret and are fine in the code.
