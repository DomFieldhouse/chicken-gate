import { source } from '../source.js';
import { esc, noteIcons, panelBack } from '../ui.js';
import { store } from '../store.js';

export const unreadCount = (s) => {
  if (source.live) return Math.max(0, source.notes().length - (s.liveNotesSeen || 0));
  return s.notesRead ? 0 : source.notes().filter((n) => n.unread).length;
};

const iconColours = (k) => {
  if (k === 'moon' || k === 'sun') return ['#33415F', '#F6E7B8'];
  if (k === 'out') return ['#F6E2B8', '#4A3426'];
  if (k === 'clock') return ['#EFE3C8', '#4A3426'];
  return ['#E7EFD9', '#4A3426'];
};

export const notesView = {
  title: 'House notes · The Hen House',
  ui: () => ({}),

  render(s) {
    const unread = unreadCount(s);
    const notes = source.notes();
    const seen = s.liveNotesSeen || 0;
    return `
<div class="panel">
  ${panelBack(s)}
  <section class="sheet">
    <span class="grabber" aria-hidden="true"></span>
    <div class="sheet-head">
      <div>
        <h1 class="h1">House notes</h1>
        <p class="sheet-sub">${unread ? `${unread} new since you last looked` : 'All caught up'}</p>
      </div>
      <button type="button" class="btn-outline" data-action="markRead" data-key="markRead" ${unread ? '' : 'disabled'}>Mark all read</button>
    </div>

    <h2 class="section-label">${source.live ? 'Tonight' : 'Sunday evening'}</h2>
    <ol class="notes">
      ${notes.length ? notes.map((n, i) => {
        const isUnread = source.live ? i < notes.length - seen : n.unread && !s.notesRead;
        const [bg, fg] = iconColours(n.icon);
        return `
      <li class="note${isUnread ? ' unread' : ''}">
        <span class="note-icon" style="background:${bg}">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${noteIcons[n.icon]}"/></svg>
        </span>
        <div class="note-body">
          <div class="note-text">${esc(n.text)}</div>
          <div class="note-meta"><span>${esc(n.time)}</span><span aria-hidden="true">·</span><span>${n.icon === 'clock' ? 'Logbook only' : 'Sent to your phone'}</span></div>
        </div>
        ${isUnread ? '<span class="unread-dot" role="img" aria-label="Unread"></span>' : ''}
      </li>`;
      }).join('') : '<li class="note"><div class="note-body"><div class="note-text muted">No notes sent to your phone yet tonight.</div></div></li>'}
    </ol>
    <button type="button" class="link-btn" data-action="settings">Notification settings</button>
  </section>
</div>`;
  },

  actions: {
    markRead: () => { store.set(source.live ? { liveNotesSeen: source.notes().length } : { notesRead: true }); },
    settings: (_, { toast }) => toast('Notification settings are not built yet'),
  },
};
