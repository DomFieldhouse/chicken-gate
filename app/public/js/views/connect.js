// Connect screen: the keeper signs in to the coop's MQTT broker.
// The password is typed here and kept only in this browser; it is never in the code.
import { config } from '../config.js';
import { feed, checkUrl } from '../feed.js';
import { esc, panelBack } from '../ui.js';

const STATUS = {
  demo: ['', 'Showing the demo evening (Sunday 22 November).'],
  connecting: ['', 'Connecting to the house…'],
  live: ['calm', 'Connected. The house kit is talking to this phone.'],
  error: ['warm', ''],
};

export const connect = {
  title: 'Connect · The Hen House',
  ui: () => {
    const saved = feed.savedLogin();
    return { url: saved?.url || feed.state.url || config.brokerUrl, user: saved?.user || feed.state.user || '', remember: !!saved?.remember, msg: '' };
  },

  render(s, d) {
    const f = feed.state;
    let [cls, text] = STATUS[f.mode];
    if (f.mode === 'live' && !f.status) [cls, text] = ['', 'Connected to the broker. Waiting to hear from the house kit…'];
    const heard = f.status ? `Last heard ${Math.round((Date.now() - f.statusAt) / 1000)} s ago (firmware ${esc(f.status.fw || '?')}).` : '';
    const signedIn = f.mode === 'live' || f.mode === 'connecting';

    return `
<div class="panel">
  ${panelBack(s)}
  <section class="sheet roomy">
    <span class="grabber" aria-hidden="true"></span>
    <div>
      <h1 class="h1">Connect to the house</h1>
      <p class="sheet-sub">Sign in with the keeper login to see the real coop. Without it the app shows a demo evening.</p>
    </div>

    <div class="alert ${cls}"><div class="alert-text">${esc(f.mode === 'error' ? f.error : text)} ${f.mode === 'live' ? esc(heard) : ''}</div></div>

    ${signedIn ? `
    <div class="card control">
      <div class="control-hint">Signed in as <b style="color:var(--ink)">${esc(f.user)}</b> to <span class="mono">${esc(hostOf(f.url))}</span></div>
      <div class="actions">
        <a class="cancel" href="#/">Back</a>
        <button type="button" class="save" data-action="signOut">Sign out</button>
      </div>
    </div>` : `
    <form class="card control connect-form" data-form="login" autocomplete="on">
      <label class="field"><span>Broker address</span>
        <input name="url" type="url" inputmode="url" required placeholder="wss://xxxx.emqxsl.com:8084/mqtt" value="${esc(d.url)}" spellcheck="false" autocapitalize="off"></label>
      <label class="field"><span>Username</span>
        <input name="user" required autocomplete="username" value="${esc(d.user)}" spellcheck="false" autocapitalize="off"></label>
      <label class="field"><span>Password</span>
        <input name="pass" type="password" required autocomplete="current-password"></label>
      <label class="check"><input name="remember" type="checkbox" ${d.remember ? 'checked' : ''}> Remember me on this phone</label>
      <div class="control-hint">Without "Remember me" the password is forgotten when you close this tab. The connection is encrypted (wss://).</div>
      ${d.msg ? `<div class="form-error" role="alert">${esc(d.msg)}</div>` : ''}
      <div class="actions">
        <a class="cancel" href="#/">Stay on demo</a>
        <button type="submit" class="save">Connect</button>
      </div>
    </form>`}
  </section>
</div>`;
  },

  actions: {
    signOut: () => feed.disconnect(),
  },

  submit(form, { ui }) {
    const data = Object.fromEntries(new FormData(form));
    const login = { url: data.url.trim(), user: data.user.trim(), pass: data.pass, remember: !!data.remember };
    Object.assign(ui, { url: login.url, user: login.user, remember: login.remember });
    ui.msg = checkUrl(login.url);
    if (ui.msg) return;
    feed.connect(login);
  },
};

function hostOf(url) {
  try { return new URL(url).host; } catch { return url; }
}
