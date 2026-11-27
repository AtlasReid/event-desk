import { exampleAgenda, normalizeAgendaItems } from './agenda.js';
import { emptyPanel, normalizePanel } from './panel.js';
import { defaultTheme, isTheme } from './themes.js';

export const defaultScheduledNotice = 'A fire alarm test is scheduled for {time}. Follow the venue team’s instructions if the alarm sounds.';
export const defaultAlarmTestMessage = 'We are expecting a fire alarm test. Please do not panic.';

const timedModes = ['start', 'back', 'lunch', 'countdown', 'stopwatch'];
const sessionKey = 'atlas-reid:event-desk:v1';
const peerTimeout = 90_000;

export function blankEvent() {
  return {
    mode: 'presentation',
    theme: defaultTheme,
    branding: { mode: 'hidden', name: '', logo: '' },
    configs: {
      start: { minutes: 5, message: '' },
      presentation: { slides: [{ title: '', body: '' }], index: 0 },
      panel: emptyPanel(),
      agenda: { title: 'Event agenda', page: 0, items: [] },
      housekeeping: {
        testScheduled: false,
        testTime: '',
        scheduledNotice: defaultScheduledNotice,
        fireAlarm: 'No fire alarm test is scheduled during this event. If the alarm sounds, treat it as real and follow the venue’s evacuation instructions.',
        musterPoint: '',
        toilets: '',
      },
      alarmTest: { message: defaultAlarmTestMessage },
      lunch: { minutes: 60, message: '' },
      back: { minutes: 10, message: '' },
      countdown: { minutes: 5, message: '' },
      stopwatch: { message: '' },
      fire: { message: 'Follow the venue’s evacuation instructions.', pulse: true },
    },
    timers: Object.fromEntries(timedModes.map(mode => [mode, { elapsed: 0, startedAt: null }])),
  };
}

export function initialState() {
  const state = blankEvent();
  state.mode = 'start';
  state.branding.mode = 'label';
  state.configs.start.message = 'Please take your seats.';
  state.configs.presentation.slides[0].title = 'Welcome';
  state.configs.agenda = exampleAgenda();
  return state;
}

function elapsedTime(timer, now) {
  return timer.elapsed + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));
}

export function readTimer(state, mode, now = Date.now()) {
  if (!timedModes.includes(mode)) return { ms: 0, running: false, finished: false };
  const timer = state.timers[mode];
  const elapsed = elapsedTime(timer, now);
  const stopwatch = mode === 'stopwatch';
  const ms = stopwatch ? elapsed : Math.max(0, Math.round(state.configs[mode].minutes * 60_000) - elapsed);
  const finished = !stopwatch && ms === 0;
  return { ms, running: timer.startedAt !== null && !finished, finished };
}

export function setTimer(session, action) {
  const state = session.getState();
  const { mode } = state;
  if (!timedModes.includes(mode)) return;
  const timer = state.timers[mode];
  const now = Date.now();
  const reading = readTimer(state, mode, now);
  let next;
  if (action === 'start' && !reading.running) {
    next = { elapsed: reading.finished ? 0 : timer.elapsed, startedAt: now };
  } else if (action === 'pause' && reading.running) {
    next = { elapsed: elapsedTime(timer, now), startedAt: null };
  } else if (action === 'reset') {
    next = { elapsed: 0, startedAt: null };
  } else {
    return;
  }
  session.update({ timers: { [mode]: next } });
}

export function setDuration(session, mode, minutes) {
  if (!timedModes.includes(mode) || mode === 'stopwatch' || !Number.isFinite(minutes) || minutes <= 0 || minutes > 9999) return;
  session.update({
    configs: { [mode]: { minutes } },
    timers: { [mode]: { elapsed: 0, startedAt: null } },
  });
}

function mergeState(state, patch) {
  const next = { ...state };
  if (Object.hasOwn(state.configs, patch.mode)) next.mode = patch.mode;
  if (isTheme(patch.theme)) next.theme = patch.theme;
  if (patch.branding) {
    const { mode, name, logo } = patch.branding;
    next.branding = { ...state.branding };
    if (['label', 'name', 'logo', 'hidden'].includes(mode)) next.branding.mode = mode;
    if (typeof name === 'string') next.branding.name = name.trim().slice(0, 64);
    if (logo === '' || (typeof logo === 'string' && logo.length <= 750_000 && logo.startsWith('data:image/png;base64,iVBORw0KGgo'))) {
      next.branding.logo = logo;
    }
  }
  for (const group of ['configs', 'timers']) {
    if (!patch[group]) continue;
    next[group] = { ...state[group] };
    for (const mode of Object.keys(state[group])) {
      if (patch[group][mode]) next[group][mode] = { ...state[group][mode], ...patch[group][mode] };
    }
  }
  if (patch.configs?.agenda && 'items' in patch.configs.agenda) {
    const items = patch.configs.agenda.items;
    next.configs.agenda.items = Array.isArray(items) ? normalizeAgendaItems(items) : state.configs.agenda.items;
  }
  if (patch.configs?.panel) next.configs.panel = normalizePanel(next.configs.panel);
  return next;
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function parse(value) {
  try { return JSON.parse(value); } catch { return null; }
}

function getSessionId() {
  const url = new URL(location.href);
  const valid = value => typeof value === 'string' && /^[a-z\d_-]{1,80}$/i.test(value);
  const supplied = url.searchParams.get('session');
  if (valid(supplied)) return supplied;
  let id;
  try { id = sessionStorage.getItem(sessionKey); } catch { /* The URL also survives a reload. */ }
  if (!valid(id)) id = newId();
  try { sessionStorage.setItem(sessionKey, id); } catch { /* Storage is optional. */ }
  url.searchParams.set('session', id);
  history.replaceState(history.state, '', url);
  return id;
}

export function createSession(role) {
  const controller = role === 'controller';
  const id = getSessionId();
  const address = `${sessionKey}:${id}`;
  const storageKey = `${address}:state`;
  const signalKey = `${address}:signal`;
  const sender = newId();
  const listeners = new Set();
  const connectionListeners = new Set();
  const peers = new Map();
  let popup = null;
  let channel = null;
  let connected = false;
  let sequence = 0;
  let snapshot = { revision: 0, writer: '', state: initialState() };

  function accept(incoming) {
    if (!Number.isSafeInteger(incoming?.revision) || typeof incoming.writer !== 'string' || !incoming.state?.configs) return;
    if (incoming.revision < snapshot.revision || (incoming.revision === snapshot.revision && incoming.writer <= snapshot.writer)) return;
    const eventId = incoming.eventId ?? snapshot.eventId;
    const replaced = eventId !== snapshot.eventId;
    snapshot = { ...incoming, eventId, state: mergeState(initialState(), incoming.state) };
    for (const fn of listeners) fn(snapshot.state, { replaced });
  }

  function restore() {
    try { accept(parse(localStorage.getItem(storageKey))); } catch { /* Use the live peer when storage is unavailable. */ }
  }

  function checkConnection() {
    const now = Date.now();
    for (const [key, peer] of peers) {
      // A verified peer window remains reachable even when its background timers are suspended.
      if (peer.window ? peer.window.closed : now - peer.seen > peerTimeout) peers.delete(key);
    }
    const next = peers.size > 0;
    if (next === connected) return;
    connected = next;
    for (const fn of connectionListeners) fn(connected);
  }

  function send(type, data) {
    const message = { address, sender, role, type, data, sequence: ++sequence };
    if (channel) channel.postMessage(message);
    else {
      try { localStorage.setItem(signalKey, JSON.stringify(message)); } catch { /* Direct messaging also works without storage. */ }
    }
    const target = controller ? popup : window.opener;
    if (target && !target.closed) target.postMessage(message, location.origin);
  }

  function receive(message, source = null) {
    if (message?.address !== address || typeof message.sender !== 'string' || message.sender === sender) return;
    if (message.role === role) {
      if (message.type === 'state') accept(message.data);
      return;
    }
    if (message.type === 'bye') peers.delete(message.sender);
    else {
      const peer = peers.get(message.sender);
      peers.set(message.sender, { window: source ?? peer?.window, seen: Date.now() });
      if (controller && source) popup = source;
    }
    checkConnection();
    if (message.type === 'state') accept(message.data);
    if (message.type === 'hello') send('state', snapshot);
  }

  function onStorage(event) {
    if (event.key === storageKey) accept(parse(event.newValue));
    if (event.key === signalKey) receive(parse(event.newValue));
  }

  function onMessage(event) {
    if (event.origin === location.origin) receive(event.data, event.source);
  }

  function heartbeat() {
    checkConnection();
    send('presence');
  }

  restore();
  try { channel = new BroadcastChannel(address); } catch { /* Storage events and opener messages are supported alternatives. */ }
  if (channel) channel.onmessage = event => receive(event.data);
  window.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  window.addEventListener('pagehide', () => send('bye'));
  window.addEventListener('pageshow', () => { restore(); send('hello'); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { restore(); send('hello'); } });
  window.setInterval(heartbeat, 3000);
  send('hello');

  function publish(state, eventId) {
    const next = { revision: snapshot.revision + 1, writer: sender, eventId, state };
    let saved = true;
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { saved = false; }
    accept(next);
    send('state', next);
    return saved;
  }

  return {
    getState: () => snapshot.state,
    getEventId: () => snapshot.eventId ?? id,
    update(patch) {
      if (!controller) return;
      restore();
      return publish(mergeState(snapshot.state, patch), snapshot.eventId);
    },
    replaceEvent(state) {
      if (!controller) return;
      restore();
      return publish(mergeState(initialState(), state), newId());
    },
    subscribe(fn) {
      listeners.add(fn);
      fn(snapshot.state);
      return () => listeners.delete(fn);
    },
    subscribeConnection(fn) {
      connectionListeners.add(fn);
      fn(connected);
      return () => connectionListeners.delete(fn);
    },
    openDisplay() {
      if (!controller) return null;
      if (popup && !popup.closed) {
        try {
          if (popup.location.href === displayUrl().href) { popup.focus(); return popup; }
        } catch { /* A named window may have navigated away. */ }
      }
      popup = window.open(displayUrl(), `atlas-event-display-${id}`, 'popup,width=1280,height=720,resizable=yes');
      return popup;
    },
  };

  function displayUrl() {
    const url = new URL('display.html', location.href);
    url.searchParams.set('session', id);
    return url;
  }
}
