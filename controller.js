import { createSession } from './session.js';
import { renderStage } from './stage.js';
import { initSettings } from './settings.js';
import { initBranding, initThemePicker } from './branding.js';
import { initEventFiles } from './event-file-controls.js';
import { initAlarmReminder } from './alarm-reminder.js';

const scenes = [
  ['start', 'Event start', 'Count down to the opening'],
  ['presentation', 'Presentation', 'Show your slides'],
  ['panel', 'Panel', 'Introduce speakers and sponsors'],
  ['agenda', 'Agenda', 'Show session times and rooms'],
  ['housekeeping', 'Housekeeping', 'Share practical venue information'],
  ['alarmTest', 'Fire alarm test', 'Announce an expected test'],
  ['lunch', 'Lunch break', 'Show the lunch interval'],
  ['back', 'Back in…', 'Set a return countdown'],
  ['countdown', 'Countdown', 'Time a session or activity'],
  ['stopwatch', 'Stopwatch', 'Track elapsed time'],
  ['fire', 'Fire evacuation', 'Show evacuation instructions'],
];

const session = createSession('controller');
const entryAddress = new URL(location.href);
const requestedView = entryAddress.searchParams.get('view');
if (['agenda', 'housekeeping', 'panel'].includes(requestedView)) {
  // Consume the entry link once so refreshing later restores the presenter's current scene.
  entryAddress.searchParams.delete('view');
  history.replaceState(history.state, '', entryAddress);
  if (session.getState().mode !== requestedView) session.update({ mode: requestedView });
}
const choices = document.querySelector('#scene-choices');
const openButton = document.querySelector('#open-display');
const connection = document.querySelector('#connection');
const launchError = document.querySelector('#launch-error');
const launchNote = document.querySelector('#launch-note');
const tabLink = document.querySelector('#display-tab');
const preview = document.querySelector('#preview');
const fireDialog = document.querySelector('#fire-dialog');
const time = document.querySelector('#local-time');
const copyrightYear = document.querySelector('#copyright-year');
const formatter = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
let connected = false;
let launchTimeout;
const displayAddress = new URL('display.html', location.href);
displayAddress.search = location.search;
tabLink.href = displayAddress.href;
tabLink.target = 'atlas-event-display-' + displayAddress.searchParams.get('session');

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.append(use);
  return svg;
}

function span(className, text) {
  const element = document.createElement('span');
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

for (const [mode, name, detail] of scenes) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'scene-choice';
  button.dataset.mode = mode;
  const glyph = span('scene-icon');
  glyph.append(icon(mode));
  const labels = span('scene-text');
  labels.append(span('scene-name', name), span('scene-detail', detail));
  const check = span('selection-check');
  check.append(icon('check'));
  button.append(glyph, labels, check);
  if (mode === 'fire') {
    const group = document.createElement('div');
    group.className = 'emergency-scene';
    group.append(button);
    choices.append(group);
  } else {
    choices.append(button);
  }
}

function selectScene(mode) {
  session.update({ mode });
  if (window.matchMedia('(max-width: 700px)').matches) {
    const heading = document.querySelector('#preview-heading');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }
}

choices.addEventListener('click', event => {
  const button = event.target.closest('[data-mode]');
  if (!button || button.dataset.mode === session.getState().mode) return;
  if (button.dataset.mode === 'fire' && connected) {
    fireDialog.returnValue = '';
    fireDialog.showModal();
  } else {
    selectScene(button.dataset.mode);
  }
});

fireDialog.addEventListener('close', () => {
  if (fireDialog.returnValue === 'show') selectScene('fire');
});

openButton.addEventListener('click', () => {
  const display = session.openDisplay();
  clearTimeout(launchTimeout);
  launchError.hidden = true;
  if (!display) {
    launchNote.textContent = 'The audience window was blocked.';
    launchError.hidden = false;
  } else if (!connected) {
    launchTimeout = setTimeout(() => {
      if (connected) return;
      launchNote.textContent = 'Waiting for the audience window. Open both views in the same browser.';
      launchError.hidden = false;
    }, 3500);
  }
});

session.subscribeConnection(value => {
  connected = value;
  connection.classList.toggle('connected', value);
  connection.querySelector('span').textContent = value ? 'Display connected' : 'Display closed';
  openButton.querySelector('span').textContent = value ? 'Focus audience display' : 'Open audience display';
  if (value) {
    clearTimeout(launchTimeout);
    launchError.hidden = true;
  }
});

let closeSettings, closeBranding;
function resetEditors() {
  closeSettings?.();
  closeBranding?.();
  closeSettings = initSettings(document.querySelector('#settings'), session);
  closeBranding = initBranding(document.querySelector('#branding'), session);
}

session.subscribe((state, change) => {
  for (const button of choices.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode));
  }
  renderStage(preview, state);
  if (change?.replaced) resetEditors();
});
resetEditors();
initThemePicker(document.querySelector('#display-theme'), session);
initEventFiles(session);
initAlarmReminder(document.querySelector('#alarm-reminder'), session, () => selectScene('alarmTest'));

function refreshClock() {
  const now = Date.now();
  const local = formatter.format(now);
  if (time.textContent !== local) {
    time.textContent = local;
    time.dateTime = local;
    const year = String(new Date(now).getFullYear());
    if (copyrightYear.textContent !== year) copyrightYear.textContent = year;
  }
  renderStage(preview, session.getState(), now);
}
refreshClock();
window.setInterval(refreshClock, 250);
