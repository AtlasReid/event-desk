import { isPanelImage } from './panel.js';

const entriesPerPage = 6;

export function exampleAgenda() {
  return {
    title: 'Event agenda',
    page: 0,
    items: normalizeAgendaItems([
      { title: 'Welcome', start: '08:00', end: '09:00', location: 'Lobby' },
      { title: 'Breakout A', start: '09:00', end: '10:00', location: 'Room A' },
      { title: 'Breakout B', start: '09:00', end: '10:00', location: 'Room B' },
      { title: 'Breakout C', start: '09:00', end: '10:00', location: 'Room C' },
      { title: 'Pitch presentation', start: '10:00', end: '', location: 'Theatre' },
    ]),
  };
}

// Earlier sessions stored the running order as plain strings with no time or place.
export function normalizeAgendaItems(items) {
  const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '';
  return items.flatMap(item => {
    if (typeof item === 'string') item = { title: item };
    if (!item || typeof item.title !== 'string') return [];
    const speakers = [];
    if (Array.isArray(item.speakers)) {
      for (const person of item.speakers) {
        const name = typeof person?.name === 'string' ? person.name.trim() : '';
        if (name) speakers.push({
          name,
          title: typeof person.title === 'string' ? person.title.trim() : '',
          photo: isPanelImage(person.photo, 'photo') ? person.photo : '',
        });
      }
    }
    return [{
      title: item.title,
      start: time(item.start),
      end: time(item.end),
      location: typeof item.location === 'string' ? item.location : '',
      speakers,
    }];
  });
}

// Times use the same local 24-hour HH:mm representation as the stage clock.
export function getAgendaActivity(items, clockHHmm) {
  let latestStart = '';
  let nextStart = '';
  for (const { start } of items) {
    if (!start) continue;
    if (start <= clockHHmm) {
      if (start > latestStart) latestStart = start;
    } else if (!nextStart || start < nextStart) {
      nextStart = start;
    }
  }

  const now = new Set();
  const next = new Set();
  for (const item of items) {
    if (!item.start) continue;
    if (item.start === nextStart) next.add(item);
    if (item.start > clockHHmm) continue;
    // Without a finish, a session runs until the next distinct start on this event day.
    if (item.end ? clockHHmm < item.end : item.start === latestStart) now.add(item);
  }
  return { now, next, nextStart };
}

export function getAgendaPages(items) {
  const slots = new Map();
  const untimed = [];
  for (const item of items) {
    if (!item.start) {
      untimed.push({ start: '', items: [item] });
      continue;
    }
    if (!slots.has(item.start)) slots.set(item.start, { start: item.start, items: [] });
    slots.get(item.start).items.push(item);
  }
  const groups = [...slots.values()].sort((a, b) => a.start.localeCompare(b.start)).concat(untimed);
  const pages = [];
  let page = [];
  let count = 0;
  for (const group of groups) {
    // Keep simultaneous sessions on one screen whenever they fit together.
    if (count && count + group.items.length > entriesPerPage) {
      pages.push(page);
      page = [];
      count = 0;
    }
    for (let offset = 0; offset < group.items.length; offset += entriesPerPage) {
      const chunk = group.items.slice(offset, offset + entriesPerPage);
      page.push({ start: group.start, items: chunk });
      count += chunk.length;
      if (count === entriesPerPage) {
        pages.push(page);
        page = [];
        count = 0;
      }
    }
  }
  if (page.length || !pages.length) pages.push(page);
  return pages;
}
