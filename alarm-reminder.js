const minute = 60_000;
const pad = value => String(value).padStart(2, '0');

// A daily schedule follows the computer's local clock. The upcoming minute can belong to tomorrow.
export function upcomingAlarmTest(housekeeping, now = Date.now()) {
  if (housekeeping?.testScheduled !== true || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(housekeeping.testTime)) return null;
  const startsAt = (Math.floor(Number(now) / minute) + 1) * minute;
  const target = new Date(startsAt);
  const time = pad(target.getHours()) + ':' + pad(target.getMinutes());
  if (time !== housekeeping.testTime) return null;
  // During an autumn clock change the same local minute occurs twice; use its first occurrence.
  const scheduled = new Date(target.getFullYear(), target.getMonth(), target.getDate(), target.getHours(), target.getMinutes());
  if (scheduled.getTime() !== startsAt) return null;
  const day = [target.getFullYear(), pad(target.getMonth() + 1), pad(target.getDate())].join('-');
  return { day, time, startsAt };
}

export function initAlarmReminder(container, session, onShow) {
  container.classList.add('event-alarm-reminder');
  container.setAttribute('role', 'region');
  container.setAttribute('aria-labelledby', 'alarm-reminder-title');
  container.innerHTML = `<h2 id="alarm-reminder-title">Upcoming fire alarm test</h2>
    <p>The test is scheduled for <time id="alarm-reminder-time"></time>.</p>
    <div class="alarm-reminder-actions">
      <button type="button" id="show-alarm-test">Show fire alarm test screen</button>
      <button type="button" id="dismiss-alarm-reminder">Dismiss</button>
    </div>`;
  const clock = container.querySelector('time');
  const live = document.createElement('span');
  live.className = 'event-alarm-live';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-atomic', 'true');
  container.after(live);

  const sessionId = new URL(window.location.href).searchParams.get('session');
  const prefix = 'atlas-reid:event-desk:alarm-reminder:' + sessionId + ':';
  const handled = new Set();
  let active = null;
  let timer;
  let previousFocus;

  function wasHandled(key) {
    if (handled.has(key)) return true;
    for (const store of ['localStorage', 'sessionStorage']) {
      try {
        if (window[store].getItem(key) === '1') { handled.add(key); return true; }
      } catch { /* Keep the reminder usable if the browser restricts storage. */ }
    }
    return false;
  }
  function acknowledge(key) {
    handled.add(key);
    for (const store of ['localStorage', 'sessionStorage']) {
      try { window[store].setItem(key, '1'); } catch { /* In-memory dismissal lasts for this open controller. */ }
    }
  }
  function current(now) {
    const { mode, configs } = session.getState();
    if (mode === 'fire' || mode === 'alarmTest') return null;
    const test = upcomingAlarmTest(configs.housekeeping, now);
    if (!test) return null;
    const key = prefix + session.getEventId() + ':' + test.day + ':' + test.time;
    return wasHandled(key) ? null : { ...test, key };
  }
  function refresh() {
    const now = Date.now();
    const next = current(now);
    if (next && next.key !== active?.key) {
      clock.textContent = clock.dateTime = next.time;
      container.hidden = false;
      live.textContent = 'Upcoming fire alarm test at ' + next.time + '.';
    } else if (!next) {
      const restoreFocus = container.contains(document.activeElement);
      container.hidden = true;
      if (active) live.textContent = '';
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    }
    active = next;
    window.clearTimeout(timer);
    // Wake at each minute boundary; also recheck after a system clock correction.
    timer = window.setTimeout(refresh, Math.min(15_000, minute - now % minute));
  }
  function act(show) {
    // A button can receive a queued click just after expiry, a remote dismissal, or a scene change.
    const test = current(Date.now());
    if (!test || test.key !== active?.key) { refresh(); return; }
    acknowledge(test.key);
    refresh();
    if (show) onShow();
  }
  container.querySelector('#dismiss-alarm-reminder').addEventListener('click', () => act(false));
  container.querySelector('#show-alarm-test').addEventListener('click', () => act(true));
  const rememberFocus = event => {
    if (event.relatedTarget && !container.contains(event.relatedTarget)) previousFocus = event.relatedTarget;
  };
  container.addEventListener('focusin', rememberFocus);
  const storageChanged = event => { if (event.key === null || event.key?.startsWith(prefix)) refresh(); };
  window.addEventListener('storage', storageChanged);
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  const unsubscribe = session.subscribe(refresh);
  return () => {
    unsubscribe();
    window.clearTimeout(timer);
    window.removeEventListener('storage', storageChanged);
    window.removeEventListener('focus', refresh);
    window.removeEventListener('pageshow', refresh);
    document.removeEventListener('visibilitychange', refresh);
    container.removeEventListener('focusin', rememberFocus);
    container.hidden = true;
    container.replaceChildren();
    live.remove();
  };
}
