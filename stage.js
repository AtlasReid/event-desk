import { defaultAlarmTestMessage, defaultScheduledNotice, readTimer } from './session.js';
import { getAgendaActivity, getAgendaPages } from './agenda.js';
import { buildPanel } from './panel-stage.js';
import { defaultTheme } from './themes.js';

const stages = new WeakMap();
const svgNS = 'http://www.w3.org/2000/svg';
const activityLabels = { now: 'Happening now', next: 'Up next' };
const timerTitles = {
  start: 'Event starts in',
  back: 'We’ll be back in',
  lunch: 'Lunch break',
  countdown: 'Countdown',
  stopwatch: 'Stopwatch'
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function svg(tag, attributes) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function clockFace() {
  const face = svg('svg', { viewBox: '-152 -152 304 304', class: 'ed-dial', 'aria-hidden': 'true' });
  for (const [radius, className] of [[148, 'ed-ring-outer'], [140, 'ed-ring-outer'], [126, 'ed-ring-face'], [103, 'ed-ring-fine'], [98, 'ed-ring-fine']]) {
    face.append(svg('circle', { r: radius, class: className }));
  }
  for (let tick = 0; tick < 60; tick++) {
    const hour = tick % 5 === 0;
    face.append(svg('line', {
      x1: 0, x2: 0, y1: -120, y2: hour ? -106 : -115,
      transform: 'rotate(' + tick * 6 + ')',
      class: hour ? 'ed-hour-mark' : 'ed-minute-mark'
    }));
  }
  const guide = svg('path', { d: 'M-83 0H83 M0 -83V83', class: 'ed-dial-guide' });
  const hour = svg('line', { x1: 0, x2: 0, y1: 5, y2: -58, class: 'ed-hand-hour' });
  const minute = svg('line', { x1: 0, x2: 0, y1: 6, y2: -92, class: 'ed-hand-minute' });
  const second = svg('line', { x1: 0, x2: 0, y1: 20, y2: -111, class: 'ed-hand-second' });
  face.append(guide, hour, minute, second,
    svg('circle', { r: 5.4, class: 'ed-dial-hub' }),
    svg('circle', { r: 1.8, class: 'ed-dial-pin' }));
  return { face, hour, minute, second };
}

function evacuationSymbol() {
  const symbol = svg('svg', { viewBox: '-50 -62 100 100', class: 'ed-alert-symbol', 'aria-hidden': 'true' });
  symbol.append(
    svg('path', { class: 'ed-alert-triangle', d: 'M-2.5 -49.67Q0 -54 2.5 -49.67L44.265 22.67Q46.765 27 41.765 27H-41.765Q-46.765 27 -44.265 22.67Z', stroke: 'currentColor', 'stroke-width': 4.5, 'stroke-linejoin': 'round' }),
    svg('path', { class: 'ed-alert-stem', d: 'M0 -26V0', stroke: 'currentColor', 'stroke-width': 6, 'stroke-linecap': 'round' }),
    svg('circle', { class: 'ed-alert-dot', cx: 0, cy: 12, r: 3.7, fill: 'currentColor' })
  );
  return symbol;
}

function fitCopy(view) {
  const { area, copy } = view;
  if (!area.clientWidth || !area.clientHeight) return;
  const minimum = ['housekeeping', 'panel', 'fire', 'alarmTest'].includes(view.mode) ? .01 : .22;
  const fitThreshold = view.mode === 'panel' ? 1 : .996;
  let scale = 1;
  copy.style.setProperty('--ed-fit', '1');
  for (let i = 0; i < 8; i++) {
    const ratio = Math.min(area.clientHeight / Math.max(1, copy.scrollHeight),
      area.clientWidth / Math.max(1, copy.scrollWidth));
    if (ratio >= fitThreshold) break;
    scale = Math.max(minimum, scale * Math.min(.97, Math.sqrt(ratio)));
    copy.style.setProperty('--ed-fit', scale.toFixed(3));
  }
}

function fitBrandName(view) {
  if (view.mark?.kind !== 'name' || !view.label.clientHeight) return;
  const text = view.label.firstElementChild;
  let scale = 1;
  text.style.setProperty('--ed-name-fit', '1');
  while (text.scrollHeight > view.label.clientHeight && scale > .4) {
    scale *= .9;
    text.style.setProperty('--ed-name-fit', scale.toFixed(3));
  }
}

function updateBranding(view, branding, scene) {
  const { label } = view;
  const name = branding?.name || '';
  let kind = scene === 'fire' ? 'label' : branding?.mode;
  let value;
  let alt = '';
  if (kind === 'logo' && branding.logo?.startsWith('data:image/png;base64,')) {
    value = branding.logo;
    alt = name || 'Event logo';
  } else if (kind === 'name' && name) {
    value = name;
  } else if (kind === 'hidden') {
    value = '';
  } else {
    kind = 'label';
    value = scene === 'fire' ? 'Emergency announcement' : 'Event display';
  }
  const last = view.mark;
  if (last?.kind === kind && last.value === value && last.alt === alt) return false;
  label.dataset.brand = kind;
  label.hidden = kind === 'hidden';
  if (kind === 'logo') {
    const img = last?.kind === 'logo' ? label.firstElementChild : element('img', 'ed-brand-logo');
    if (last?.kind !== kind || last.value !== value) img.src = value;
    img.alt = alt;
    if (!img.parentNode) label.replaceChildren(img);
  } else if (kind === 'name') {
    label.replaceChildren(element('span', 'ed-brand-name', value));
  } else {
    label.textContent = value;
  }
  view.mark = { kind, value, alt };
  return true;
}

function makeStage(container) {
  const frame = element('div', 'event-stage');
  const label = element('div', 'ed-label');
  const area = element('div', 'ed-copy-area');
  const copy = element('div', 'ed-copy');
  area.append(copy);
  const cornerMarks = element('div', 'ed-marks');
  cornerMarks.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) cornerMarks.append(element('i'));
  const clock = clockFace();
  frame.append(clock.face, evacuationSymbol(), cornerMarks, label, area);
  container.replaceChildren(frame);
  const view = { frame, label, area, copy, clock, lastSecond: null };
  if (typeof ResizeObserver === 'function') {
    view.observer = new ResizeObserver(() => { fitCopy(view); fitBrandName(view); });
    view.observer.observe(frame);
  }
  stages.set(container, view);
  return view;
}

function formatTime(ms, stopwatch) {
  const seconds = Math.max(0, (stopwatch ? Math.floor : Math.ceil)(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor(seconds / 60) % 60;
  const pad = n => String(n).padStart(2, '0');
  return (hours ? hours + ':' : '') + pad(mins) + ':' + pad(seconds % 60);
}

function updateClock(view, now) {
  const tick = Math.floor(now / 1000);
  if (tick === view.lastSecond) return;
  view.lastSecond = tick;
  const time = new Date(now);
  const second = time.getSeconds();
  if (view.agendaClock) {
    const local = [time.getHours(), time.getMinutes(), second].map(value => String(value).padStart(2, '0')).join(':');
    view.agendaClock.textContent = local;
    view.agendaClock.dateTime = local;
    const minute = local.slice(0, 5);
    if (minute === view.agenda.minute) return;
    view.agenda.minute = minute;
    return updateAgendaActivity(view, minute);
  }
  const minute = time.getMinutes() + second / 60;
  const hour = time.getHours() % 12 + minute / 60;
  for (const [hand, angle] of [[view.clock.hour, hour * 30], [view.clock.minute, minute * 6], [view.clock.second, second * 6]]) {
    hand.setAttribute('transform', 'rotate(' + angle + ')');
  }
}

function formatPages(numbers) {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const ranges = [];
  for (const page of sorted) {
    const previous = ranges.at(-1);
    if (previous && page === previous[1] + 1) previous[1] = page;
    else ranges.push([page, page]);
  }
  const labels = ranges.map(([start, end]) => start === end ? String(start) : start + '–' + end);
  const compact = labels.length > 4 ? [...labels.slice(0, 2), '…', labels.at(-1)] : labels;
  return (sorted.length === 1 ? 'Page ' : 'Pages ') + compact.join(', ');
}

function updateAgendaActivity(view, minute) {
  const board = view.agenda;
  const activity = getAgendaActivity(view.config.items, minute);
  let changed = false;
  for (const { label, session } of board.sharedSlots.values()) {
    label.hidden = !activity.now.has(session);
  }
  for (const [session, entry] of board.entries) {
    const state = activity.now.has(session) ? 'now' : activity.next.has(session) ? 'next' : '';
    if (state === (entry.dataset.activity || '')) continue;
    changed = true;
    entry.querySelector('.ed-session-status')?.remove();
    if (state) {
      entry.dataset.activity = state;
      if (state !== 'now' || !board.sharedSlots.has(session.start)) {
        entry.prepend(element('span', 'ed-session-status', activityLabels[state]));
      }
    } else {
      delete entry.dataset.activity;
    }
  }
  if (!board.context) return changed;

  const summaries = [];
  for (const state of ['now', 'next']) {
    const elsewhere = [...activity[state]].filter(item => !board.entries.has(item));
    if (!elsewhere.length) continue;
    const names = elsewhere.length <= 2
      ? elsewhere.map(item => item.title).join(' / ')
      : elsewhere[0].title + ' +' + (elsewhere.length - 1) + ' more';
    const caption = state === 'next' ? activity.nextStart + ' · ' + names : names;
    const pages = formatPages(elsewhere.map(item => board.pageNumber.get(item)));
    summaries.push({ state, caption, pages });
  }
  const summaryKey = JSON.stringify(summaries);
  if (summaryKey === board.summaryKey) return changed;
  board.summaryKey = summaryKey;
  const lines = summaries.map(({ state, caption, pages }) => {
    const line = element('div', 'ed-context-line');
    line.dataset.activity = state;
    line.append(element('span', 'ed-context-status', activityLabels[state]),
      element('span', 'ed-context-caption', caption), element('span', 'ed-context-pages', pages));
    return line;
  });
  board.context.replaceChildren(...lines);
  return true;
}

function agendaSession(item, sharedEnd) {
  const entry = element('li', 'ed-agenda-session');
  entry.append(element('h3', 'ed-session-title', item.title));
  if (item.speakers?.length) {
    const list = element('ul', 'ed-session-speakers');
    list.setAttribute('aria-label', 'Speakers');
    for (const speaker of item.speakers) {
      const person = element('li', '');
      if (speaker.photo) {
        const portrait = element('img', 'ed-agenda-speaker-photo');
        portrait.alt = '';
        portrait.addEventListener('load', () => portrait.classList.add('is-ready'), { once: true });
        portrait.addEventListener('error', () => portrait.remove(), { once: true });
        portrait.src = speaker.photo;
        person.append(portrait);
      }
      const text = element('span', 'ed-agenda-speaker-details');
      text.append(element('span', 'ed-agenda-speaker-name', speaker.name));
      if (speaker.title) text.append(', ', element('span', 'ed-agenda-speaker-title', speaker.title));
      person.append(text);
      list.append(person);
    }
    entry.append(list);
  }
  const showEnd = item.end && !sharedEnd;
  if (showEnd || item.location) {
    const details = element('div', 'ed-session-details');
    if (showEnd) {
      const ends = element('span', 'ed-session-end', 'Ends ');
      const time = element('time', '', item.end);
      time.dateTime = item.end;
      ends.append(time);
      details.append(ends);
    }
    if (item.location) {
      const location = element('span', 'ed-session-location');
      const pin = svg('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 });
      pin.append(svg('path', { d: 'M13 6.5c0 3.2-5 7.7-5 7.7S3 9.7 3 6.5a5 5 0 1 1 10 0Z' }), svg('circle', { cx: 8, cy: 6.3, r: 1.6 }));
      location.append(pin, document.createTextNode(item.location));
      details.append(location);
    }
    entry.append(details);
  }
  return entry;
}

function buildAgenda(view, config) {
  const pages = getAgendaPages(config.items);
  const page = Math.max(0, Math.min(pages.length - 1, Number.isInteger(config.page) ? config.page : 0));
  const board = { entries: new Map(), sharedSlots: new Map(), minute: null };
  view.agenda = board;
  const header = element('div', 'ed-agenda-head');
  const clock = element('div', 'ed-agenda-clock');
  view.agendaClock = element('time', 'ed-agenda-clock-value');
  clock.append(element('span', 'ed-agenda-clock-label', 'Local time'), view.agendaClock);
  header.append(element('h2', 'ed-title', config.title || 'Agenda'), clock);

  const slots = element('ol', 'ed-agenda');
  const intervals = new Map();
  for (const item of config.items) {
    const interval = intervals.get(item.start);
    if (interval) {
      interval.parallel = true;
      if (interval.end !== item.end) interval.end = '';
    } else {
      intervals.set(item.start, { end: item.end, parallel: false });
    }
  }
  for (const group of pages[page]) {
    const row = element('li', 'ed-agenda-row');
    const interval = intervals.get(group.start);
    const sharedEnd = group.start && interval.end;
    if (group.start) {
      const rail = element('div', 'ed-slot-rail');
      const start = element('time', 'ed-slot-time', group.start);
      start.dateTime = group.start;
      start.setAttribute('aria-label', 'Starts at ' + group.start);
      rail.append(start);
      if (sharedEnd) {
        const end = element('time', 'ed-slot-end', sharedEnd);
        end.dateTime = sharedEnd;
        end.setAttribute('aria-label', 'Ends at ' + sharedEnd);
        rail.append(' – ', end);
        if (interval.parallel) {
          const label = element('span', 'ed-slot-status', activityLabels.now);
          label.hidden = true;
          rail.append(label);
          board.sharedSlots.set(group.start, { label, session: group.items[0] });
        }
      }
      row.append(rail);
    }
    const sessions = element('ul', 'ed-slot-sessions');
    sessions.style.setProperty('--ed-columns', Math.min(3, group.items.length));
    for (const item of group.items) {
      const entry = agendaSession(item, sharedEnd);
      board.entries.set(item, entry);
      sessions.append(entry);
    }
    row.append(sessions);
    slots.append(row);
  }
  view.copy.append(header, slots);
  if (pages.length > 1) {
    board.pageNumber = new Map();
    pages.forEach((groups, index) => {
      for (const group of groups) {
        for (const item of group.items) board.pageNumber.set(item, index + 1);
      }
    });
    board.context = element('div', 'ed-agenda-context');
    view.copy.append(board.context);
    view.agendaPage = element('div', 'ed-agenda-page', (page + 1) + ' / ' + pages.length);
    view.agendaPage.setAttribute('aria-label', 'Page ' + (page + 1) + ' of ' + pages.length);
    view.frame.append(view.agendaPage);
  }
}

function scheduledTestTime(housekeeping) {
  const time = housekeeping?.testTime;
  return housekeeping?.testScheduled === true && typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '';
}

function renderScheduledNotice(message, config, fallback) {
  if (!scheduledTestTime(config)) {
    message.textContent = fallback;
    return;
  }
  const notice = config.scheduledNotice?.trim() ? config.scheduledNotice : defaultScheduledNotice;
  const parts = notice.split('{time}');
  const time = element('time', '', config.testTime);
  time.dateTime = config.testTime;
  message.replaceChildren(parts[0]);
  if (parts.length === 1) {
    const line = element('span', 'ed-housekeeping-test-time', 'Test time ');
    line.append(time);
    message.append(' ', line);
  } else {
    for (const part of parts.slice(1)) message.append(time.cloneNode(true), part);
  }
}

function buildHousekeeping(copy, config) {
  const topics = [
    ['fireAlarm', 'Fire alarm testing', 'Ask the event team about fire alarm testing.',
      'M5 15h14l-2-3V9a5 5 0 0 0-10 0v3l-2 3zm5 3a2.3 2.3 0 0 0 4 0M12 2v2'],
    ['musterPoint', 'Muster point', 'Ask the event team for the muster point.',
      'M19 10c0 4.5-7 11-7 11S5 14.5 5 10a7 7 0 1 1 14 0zm-4.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'],
    ['toilets', 'Toilets', 'Ask the event team for directions to the toilets.',
      'M2 7l2 10 2.5-6 2.5 6 2-10m10 1.5a4.2 4.2 0 0 0-3.2-1.6c-2.8 0-4.5 2-4.5 5.1s1.7 5.1 4.5 5.1a4.2 4.2 0 0 0 3.2-1.6'],
  ];
  const list = element('div', 'ed-housekeeping-notices');
  for (const [key, title, fallback, outline] of topics) {
    const row = element('section', 'ed-housekeeping-row');
    row.dataset.topic = key;
    const heading = element('h3', 'ed-housekeeping-topic');
    const icon = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    icon.append(svg('path', { d: outline }));
    heading.append(icon, element('span', '', title));
    const message = element('p', 'ed-housekeeping-message', config[key]?.trim() ? config[key] : fallback);
    if (key === 'fireAlarm' && config.testScheduled === true) {
      renderScheduledNotice(message, config, fallback);
    }
    row.append(heading, message);
    list.append(row);
  }
  copy.append(element('h2', 'ed-title', 'Housekeeping'), list);
}

function buildAlarmTest(copy, config, scheduledFor) {
  const heading = element('h2', 'ed-title ed-alarm-test-title');
  const bell = svg('svg', { class: 'ed-alarm-test-bell', viewBox: '0 0 32 32', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  bell.append(svg('path', { d: 'M16 4v2m-7 8a7 7 0 0 1 14 0v4l2.5 4h-19L9 18zm4.4 11.5a3 3 0 0 0 5.2 0' }));
  heading.append(bell, element('span', '', 'Fire alarm test'));
  const notice = config?.message?.trim() ? config.message : defaultAlarmTestMessage;
  copy.append(heading, element('p', 'ed-alarm-test-message', notice));
  if (scheduledFor) {
    const line = element('p', 'ed-alarm-test-schedule', 'Scheduled for ');
    const time = element('time', '', scheduledFor);
    time.dateTime = scheduledFor;
    line.append(time);
    copy.append(line);
  }
  copy.append(element('p', 'ed-alarm-test-guidance', 'Follow the venue team’s instructions.'));
}

function buildScene(view, mode, config, timer) {
  const { frame, copy } = view;
  frame.dataset.scene = mode;
  frame.classList.toggle('ed-fire-cue', mode === 'fire' && config.pulse !== false);
  frame.classList.toggle('ed-timed', Boolean(timer));
  copy.replaceChildren();
  view.timerText = null;
  view.agendaClock = null;
  view.agenda = null;
  view.lastSecond = null;
  view.agendaPage?.remove();
  view.agendaPage = null;
  if (timer) {
    const title = timerTitles[mode];
    const titleEl = element('h2', 'ed-title', title);
    view.timerText = element('div', 'ed-time');
    view.timerText.setAttribute('role', 'timer');
    view.timerText.setAttribute('aria-label', mode === 'stopwatch' ? 'Elapsed time' : 'Time remaining');
    const helper = config.message?.trim();
    copy.append(titleEl, view.timerText);
    if (helper) copy.append(element('p', 'ed-message', helper));
  } else if (mode === 'agenda') {
    buildAgenda(view, config);
  } else if (mode === 'housekeeping') {
    buildHousekeeping(copy, config);
  } else if (mode === 'alarmTest') {
    buildAlarmTest(copy, config, view.scheduledFor);
  } else if (mode === 'panel') {
    buildPanel(copy, config, () => fitCopy(view));
  } else if (mode === 'presentation') {
    const slide = config.slides[config.index] || config.slides[0];
    if (slide?.title) copy.append(element('h2', 'ed-title', slide.title));
    if (slide?.body) copy.append(element('p', 'ed-slide-body', slide.body));
  } else if (mode === 'fire') {
    copy.append(element('h2', 'ed-title', 'Fire evacuation'));
    if (config.message) copy.append(element('p', 'ed-slide-body', config.message));
    if (view.musterPoint) {
      const muster = element('section', 'ed-fire-muster');
      muster.append(element('h3', 'ed-fire-muster-label', 'Muster point'),
        element('p', 'ed-fire-muster-value', view.musterPoint));
      copy.append(muster);
    }
  }
}

export function renderStage(container, state, now = Date.now()) {
  const view = stages.get(container) || makeStage(container);
  const theme = state.theme || defaultTheme;
  if (view.frame.dataset.theme !== theme) view.frame.dataset.theme = theme;
  const mode = state.mode;
  const config = state.configs[mode];
  const savedMusterPoint = mode === 'fire' && state.configs.housekeeping?.musterPoint;
  const musterPoint = typeof savedMusterPoint === 'string' && savedMusterPoint.trim() ? savedMusterPoint : '';
  const scheduledFor = mode === 'alarmTest' ? scheduledTestTime(state.configs.housekeeping) : '';
  const timer = Object.hasOwn(timerTitles, mode) ? readTimer(state, mode, now) : null;
  const rebuild = view.mode !== mode || view.config !== config || view.musterPoint !== musterPoint || view.scheduledFor !== scheduledFor;
  if (rebuild) {
    view.mode = mode;
    view.config = config;
    view.musterPoint = musterPoint;
    view.scheduledFor = scheduledFor;
    buildScene(view, mode, config, timer);
  }
  const brandChanged = updateBranding(view, state.branding, mode);
  if (brandChanged || rebuild) fitBrandName(view);
  let refit = rebuild || (brandChanged && mode === 'panel');
  if (timer) {
    const text = formatTime(timer.ms, mode === 'stopwatch');
    if (view.timerText.textContent !== text) {
      refit ||= text.length !== view.timerText.textContent.length;
      view.timerText.textContent = text;
      view.timerText.classList.toggle('ed-time-long', text.length > 5);
    }
  }
  const activityChanged = (timer || view.agendaClock) && updateClock(view, now);
  if (refit || activityChanged) fitCopy(view);
}
