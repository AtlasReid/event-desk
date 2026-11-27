import { initialState, readTimer } from './session.js';
import { getAgendaPages } from './agenda.js';
import { panelLimits, panelImageLimits } from './panel.js';
import { themes } from './themes.js';

const format = 'atlas-reid-event-desk';
const version = 1;
export const maxEventBytes = 32 * 1024 * 1024;
const defaults = initialState();

function requireValue(valid, path, reason) {
  if (!valid) throw new Error(`The event file has an invalid ${path}. ${reason}`);
}

function record(fields) {
  return (value, path) => {
    requireValue(value && typeof value === 'object' && !Array.isArray(value), path, 'An object is required.');
    const extra = Object.keys(value).find(key => !Object.hasOwn(fields, key));
    requireValue(extra === undefined, path, 'It contains an unrecognised field.');
    return Object.fromEntries(Object.entries(fields).map(([key, read]) =>
      [key, read(Object.hasOwn(value, key) ? value[key] : undefined, path + '.' + key)]));
  };
}

function optional(read, defaultValue) {
  return (value, path) => value === undefined ? structuredClone(defaultValue) : read(value, path);
}

function text(limit, required = false) {
  return (value, path) => {
    requireValue(typeof value === 'string' && value.length <= limit && (!required || value.trim()), path,
      `Use ${required ? 'nonempty ' : ''}text of up to ${limit} characters.`);
    return value;
  };
}

function choice(options) {
  return (value, path) => {
    requireValue(options.includes(value), path, 'Choose a supported value.');
    return value;
  };
}

function integer(value, path) {
  requireValue(Number.isSafeInteger(value) && value >= 0, path, 'A nonnegative whole number is required.');
  return value;
}

function list(read, min = 0, max = Infinity) {
  return (value, path) => {
    requireValue(Array.isArray(value) && value.length >= min && value.length <= max, path, 'Check the number of entries.');
    return value.map((item, index) => read(item, path + '[' + (index + 1) + ']'));
  };
}

function time(value, path) {
  requireValue(value === '' || (typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)),
    path, 'Use a 24-hour time in HH:mm format.');
  return value;
}

function media(kind) {
  const photo = kind === 'photo';
  const prefix = photo ? 'data:image/jpeg;base64,' : 'data:image/png;base64,';
  const max = kind === 'branding' ? 750_000 : panelImageLimits[kind];
  return (value, path) => {
    if (value === '') return '';
    requireValue(typeof value === 'string' && value.length <= max && value.startsWith(prefix), path,
      'Use an embedded image saved by Event desk.');
    const encoded = value.slice(prefix.length);
    requireValue(encoded.startsWith(photo ? '/9j/' : 'iVBORw0KGgo') && encoded.length % 4 === 0 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(encoded), path, 'The embedded image data is invalid.');
    return value;
  };
}

const readBranding = record({ mode: choice(['label', 'name', 'logo', 'hidden']), name: optional(text(64), ''), logo: optional(media('branding'), '') });
const readMessage = record({ message: text(180) });
const readTimed = record({
  minutes(value, path) {
    requireValue(Number.isFinite(value) && value > 0 && value <= 9999, path, 'Duration must be greater than zero and at most 9999 minutes.');
    return value;
  },
  message: optional(text(180), ''),
});
const readSlide = record({ title: text(80), body: optional(text(280), '') });
const readPerson = record({ name: text(72, true), title: optional(text(96), ''), photo: optional(media('photo'), '') });
const readAgendaEntry = record({
  title: text(72, true), start: optional(time, ''), end: optional(time, ''),
  location: optional(text(72), ''), speakers: optional(list(readPerson), []),
});
const readPanel = record({
  title: text(panelLimits.title, true), subtitle: optional(text(panelLimits.subtitle), ''),
  speakers: list(record({ name: text(panelLimits.name, true), title: optional(text(panelLimits.role), ''), photo: optional(media('photo'), '') }), 0, panelLimits.speakers),
  sponsors: list(record({ name: text(panelLimits.name, true), logo: optional(media('logo'), '') }), 0, panelLimits.sponsors),
});
const readHousekeeping = record({
  testScheduled: optional(choice([true, false]), false), testTime: optional(time, ''),
  scheduledNotice: optional(text(160, true), defaults.configs.housekeeping.scheduledNotice),
  fireAlarm: text(160, true), musterPoint: optional(text(160), ''), toilets: optional(text(160), ''),
});
const sceneReaders = {
  start: readTimed, countdown: readTimed, back: readTimed, lunch: readTimed,
  stopwatch: readMessage, alarmTest: record({ message: text(180, true) }),
  fire: record({ message: text(180, true), pulse: optional(choice([true, false]), defaults.configs.fire.pulse) }),
  housekeeping: readHousekeeping, panel: readPanel,
  agenda: record({ title: text(80, true), page: optional(integer, 0), items: list(readAgendaEntry) }),
  presentation: record({ slides: list(readSlide, 1), index: optional(integer, 0) }),
};
const readTimerPosition = record({ elapsed: integer, startedAt: choice([null]) });
const readEvent = record({
  mode: choice(Object.keys(defaults.configs)),
  theme: optional(choice(themes.map(theme => theme.id)), defaults.theme),
  branding: optional(readBranding, defaults.branding),
  configs: record(Object.fromEntries(Object.entries(sceneReaders).map(([key, read]) => [key, optional(read, defaults.configs[key])]))),
  timers: optional(record(Object.fromEntries(Object.entries(defaults.timers).map(([key, value]) =>
    [key, optional(readTimerPosition, value)]))), defaults.timers),
});

export function validateEvent(value) {
  const event = readEvent(value, 'event');
  requireValue(Object.keys(value.configs).length > 0, 'event settings', 'At least one scene is required.');
  const { agenda, presentation, housekeeping } = event.configs;
  requireValue(presentation.index < presentation.slides.length, 'slide number', 'The selected slide is missing.');
  const blankStarter = presentation.slides.length === 1 && presentation.slides[0].title === '' && presentation.slides[0].body === '';
  requireValue(blankStarter || presentation.slides.every(slide => slide.title.trim()), 'slide title', 'Enter a title for each authored slide.');
  requireValue(agenda.page < getAgendaPages(agenda.items).length, 'agenda page', 'The selected page is missing.');
  requireValue(!housekeeping.testScheduled || housekeeping.testTime, 'scheduled test', 'Enter a time for the test.');
  for (const item of agenda.items) requireValue(!item.end || (item.start && item.start < item.end),
    'agenda time', 'Each finish time must follow its start on the same day.');
  requireValue(event.branding.mode !== 'name' || event.branding.name.trim(), 'event branding', 'The selected event name is empty.');
  requireValue(event.branding.mode !== 'logo' || event.branding.logo, 'event branding', 'The selected logo is missing.');
  return event;
}

export function exportEvent(state, now = Date.now()) {
  const timers = Object.fromEntries(Object.keys(defaults.timers).map(mode => {
    const { ms } = readTimer(state, mode, now);
    const elapsed = mode === 'stopwatch' ? ms : Math.round(state.configs[mode].minutes * 60_000) - ms;
    return [mode, { elapsed: Math.round(elapsed), startedAt: null }];
  }));
  return JSON.stringify({ format, version, event: validateEvent({ ...state, timers }) }, null, 2);
}

export function parseEventFile(contents) {
  let file;
  try { file = JSON.parse(contents); }
  catch { throw new Error('This file could not be read as JSON. Choose an Event desk event file.'); }
  if (file?.format !== format) throw new Error('Choose a file created with Save event in Event desk.');
  if (file.version !== version) throw new Error('This version of the event file is unsupported.');
  return validateEvent(file.event);
}

export async function checkEventImages(event) {
  const { panel, agenda } = event.configs;
  const images = new Set([event.branding.logo, ...panel.speakers.map(row => row.photo), ...panel.sponsors.map(row => row.logo)]);
  for (const item of agenda.items) for (const person of item.speakers) images.add(person.photo);
  images.delete('');
  for (const src of images) {
    const img = new Image();
    img.src = src;
    try { await img.decode(); }
    catch { throw new Error('One of the images in this event file could not be read.'); }
    finally { img.removeAttribute('src'); }
  }
}
