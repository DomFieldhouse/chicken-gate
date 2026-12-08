# The Hen House

Phone web app for the chicken gate monitor: how many hens are home, whether the
coop door is shut, tonight's logbook and the notes sent to your phone.

Plain HTML, CSS and JavaScript. Nothing to install and no build step.

Live at **https://domfieldhouse.github.io/chicken-gate/** (deployed by
`.github/workflows/pages.yml` on every push to `main`).

## Live coop or demo

With no login the app shows a demo evening (Sunday 22 November, real
readings). Tap the **Demo** pill at the top, enter the broker address
(for EMQX Cloud Serverless, `wss://<deployment>.emqxsl.com:8084/mqtt`) and the **keeper** username and
password, and it switches to the live coop over MQTT (see `../docs/MQTT.md`).
The pill turns green (**Live**), or orange (**Quiet**) if the board has not
been heard from for 3 minutes or has dropped off.

- The password is typed in, never stored in the code. Without "Remember me"
  it is forgotten when the tab closes.
- Controls → **Send to the house** sends a command; the board checks it and
  answers, and the app only shows the change once the board confirms it.
- `../tools/fake_board.py` plays an evening over MQTT so all of this can be
  tried without the coop.

## Run it

```powershell
npm start
```

Then open http://localhost:5173 in Chrome. Press `Ctrl+C` in the terminal to stop.

### Debugging in Chrome

- Press `F12`, then the phone icon (top left of DevTools, or `Ctrl+Shift+M`)
  to see the app at phone size.
- Edits show up when you refresh (the server turns caching off).
- In the Console you can poke the state directly:
  - `henHouse.state` shows the current state
  - `henHouse.set({ inside: 1 })` puts 2 hens outside
  - `henHouse.set({ doorShut: true })` shuts the door
  - `henHouse.reset()` goes back to the demo's starting point
  - `henHouse.replay('cloudy')` / `henHouse.replay('sunday')` plays an evening on Home; `henHouse.stop()`
  - `henHouse.light('cloudy')` prints the light analysis for every reading as a table

## Cloudy or dark? (the light analysis)

`public/js/light.js` compares each light reading with what a clear evening reads
at the same time relative to sunset (the baseline is Sunday 22 Nov's real
readings). If the median of the last 5 readings (7.5 min) is well below it, the
sky is marked **Cloudy** (about half the usual light) or **Overcast** (about a
sixth), instead of dusk or dark. The sky's time of day (colour, sun and moon
dial) follows the clock, so a cloudy afternoon never looks like night. Once
even a clear sky would be nearly dark, it keeps its last call.

The "Cloudy" replay button is a simulation: Sunday's readings dimmed by cloud
rolling in from 15:15. The hens go in as much earlier as the light drops below
bedtime (0.2) earlier.

### On an Android phone

With the phone on the same Wi-Fi as the PC, open the "On a phone" address that
`npm start` prints. (If it won't load, allow Node.js through Windows Firewall
for private networks.) "Add to Home screen" works properly from the GitHub Pages
address, because it is HTTPS.

## Where things are

| File | What it does |
| --- | --- |
| `public/index.html` | Page shell and the shared hen drawing |
| `public/styles.css` | All styling; colours are CSS variables at the top |
| `public/js/app.js` | Router (`#/`, `#/controls`, `#/logbook`, `#/notes`) and click handling |
| `public/js/store.js` | Current state, saved in the browser's localStorage |
| `public/js/data.js` | Demo sensor data (Sun 22 Nov, 16:28), used when not connected |
| `public/js/config.js` | Broker address (optional) and base topic. No passwords here |
| `public/js/feed.js` | Live MQTT connection, commands and acks |
| `public/js/source.js` | Picks live or demo data for each screen; turns board events into logbook rows |
| `public/js/vendor/mqtt.esm.js` | MQTT.js 5.17.0 (MIT), bundled so the page loads nothing from a CDN |
| `public/js/light.js` | Light analysis (clear / cloudy / overcast) and sky colours |
| `public/js/live.js` | The current moment for Home, and the evening replays |
| `public/js/views/*.js` | One file per screen (`connect.js` is the sign-in) |
| `serve.js` | Local web server |

## Deploying

The `public/` folder is the whole site, served as static files by GitHub
Pages. All paths are relative, so it works under `/chicken-gate/`.
