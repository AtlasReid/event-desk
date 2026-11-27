import { readTimer, setDuration, setTimer } from './session.js';
import { getAgendaPages } from './agenda.js';
import { prepareLocalImage } from './local-image.js';
import { makePanelEditor } from './panel-editor.js';

const icons = {
  play: '<path d="m6 3 12 7-12 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6 4v12m8-12v12" stroke-width="3.5"/>',
  reset: '<path d="M3 8a7.2 7.2 0 1 1 .8 6M3 3v5h5"/>',
  minus: '<path d="M4 10h12"/>',
  plus: '<path d="M4 10h12m-6-6v12"/>',
  left: '<path d="m12.5 4-6 6 6 6"/>',
  right: '<path d="m7.5 4 6 6-6 6"/>',
  down: '<path d="m4 7 6 6 6-6"/>',
  edit: '<path d="m12.5 3.5 4 4M3 17l4.5-1 9.2-9.3a2.7 2.7 0 0 0-3.8-3.8L3.8 12.4z"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

function button(label, name, classes = '') {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `ed-button ${classes}`.trim();
  if (name) element.innerHTML = icon(name);
  const text = document.createElement('span');
  text.textContent = label;
  element.append(text);
  return element;
}

// Keep a local edit while a running clock or an unrelated session change refreshes the controls.
function syncField(field, value, force = false) {
  const incoming = String(value ?? '');
  if (!force && incoming === field.dataset.saved) return;
  if (force || field.value === field.dataset.saved || field.dataset.saved === undefined) {
    field.value = incoming;
  }
  field.dataset.saved = incoming;
}

function saveConfig(session, mode, changes) {
  return session.update({ configs: { [mode]: changes } });
}

function makeHousekeepingEditor(container, session, announce) {
  const form = document.createElement('form');
  form.className = 'ed-form';
  form.innerHTML = `<fieldset class="ed-alarm-choice"><legend>Fire alarm testing</legend>
      <div><label><input type="radio" name="testScheduled" value="false" checked>No test planned</label>
      <label><input type="radio" name="testScheduled" value="true">Test scheduled</label></div>
    </fieldset>
    <label class="ed-field"><span>No-test notice</span>
      <textarea name="fireAlarm" rows="2" maxlength="160" required></textarea></label>
    <div class="ed-form" data-scheduled-fields hidden>
      <label class="ed-field"><span>Test time</span>
        <input name="testTime" type="time" step="60" aria-describedby="ed-test-reminder-hint" disabled></label>
      <p class="ed-hint" id="ed-test-reminder-hint">Keep the controller open for a reminder one minute before the test.</p>
      <label class="ed-field"><span>Scheduled-test notice</span>
        <textarea name="scheduledNotice" rows="2" maxlength="160" aria-describedby="ed-test-notice-hint" disabled></textarea></label>
      <p class="ed-hint" id="ed-test-notice-hint">Use <code>{time}</code> where the test time should appear. Leave it out to show the time beneath the notice.</p>
    </div>
    <label class="ed-field"><span>Muster point</span>
      <textarea name="musterPoint" rows="2" maxlength="160" placeholder="Enter the venue’s assembly point"></textarea></label>
    <label class="ed-field"><span>Toilets</span>
      <textarea name="toilets" rows="2" maxlength="160" placeholder="Enter directions to the toilets"></textarea></label>
    <div class="ed-actions"><button class="ed-button ed-primary" type="submit">Save housekeeping</button></div>`;
  container.append(form);
  const fields = form.querySelectorAll('textarea');
  const scheduled = form.querySelector('input[value="true"]');
  const noTest = form.querySelector('input[value="false"]');
  const time = form.elements.namedItem('testTime');
  const scheduledFields = form.querySelector('[data-scheduled-fields]');
  const scheduledNotice = form.elements.namedItem('scheduledNotice');
  const notice = form.elements.namedItem('fireAlarm');
  let savedScheduled;
  function showAlarmFields() {
    notice.closest('label').hidden = scheduled.checked;
    notice.disabled = scheduled.checked;
    notice.required = !scheduled.checked;
    scheduledFields.hidden = !scheduled.checked;
    for (const field of [time, scheduledNotice]) {
      field.disabled = !scheduled.checked;
      field.required = scheduled.checked;
    }
  }
  form.querySelector('fieldset').addEventListener('change', showAlarmFields);
  form.addEventListener('input', event => event.target.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const changes = { testScheduled: scheduled.checked };
    if (scheduled.checked) {
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::00(?:\.0+)?)?$/.test(time.value)) {
        time.setCustomValidity('Enter the test time in hours and minutes.');
      }
      changes.testTime = time.value.slice(0, 5);
    }
    for (const field of fields) {
      if (field.disabled) continue;
      const text = field.value.trim();
      if (field.required && !text) field.setCustomValidity('Enter the fire alarm testing notice.');
      if (text.length > 160) field.setCustomValidity('Use up to 160 characters.');
      changes[field.name] = text;
    }
    if (!form.reportValidity()) return;
    for (const field of fields) {
      if (!field.disabled) field.value = changes[field.name];
    }
    if (scheduled.checked) time.value = changes.testTime;
    const persisted = saveConfig(session, 'housekeeping', changes);
    announce(persisted === false
      ? 'Housekeeping applied to this session. Browser storage could not save it for reload.'
      : 'Housekeeping saved.');
  });
  return state => {
    const config = state.configs.housekeeping;
    if (savedScheduled === undefined || scheduled.checked === savedScheduled) {
      scheduled.checked = config.testScheduled === true;
      noTest.checked = !scheduled.checked;
    }
    savedScheduled = config.testScheduled === true;
    syncField(time, config.testTime);
    for (const field of fields) syncField(field, config[field.name]);
    showAlarmFields();
  };
}

function makeMessageEditor(container, session, mode, announce) {
  const form = document.createElement('form');
  form.className = 'ed-form';
  form.innerHTML = `<label class="ed-field"><span>Audience message</span><textarea rows="2" maxlength="180"></textarea></label>
    <div class="ed-actions"><button class="ed-button ed-primary" type="submit">Save message</button></div>`;
  const required = mode === 'fire' || mode === 'alarmTest';
  if (required) {
    container.append(form);
  } else {
    const details = document.createElement('details');
    details.className = 'ed-disclosure';
    details.innerHTML = `<summary>${icon('edit')}Edit audience message${icon('down')}</summary>`;
    details.append(form);
    container.append(details);
  }
  const field = form.querySelector('textarea');
  field.required = required;
  form.addEventListener('submit', event => {
    event.preventDefault();
    const message = field.value.trim();
    if (field.required && !message) {
      field.setCustomValidity(mode === 'fire' ? 'Enter the evacuation message.' : 'Enter the fire alarm test message.');
      field.reportValidity();
      return;
    }
    field.value = message;
    saveConfig(session, mode, { message });
    announce('Audience message saved.');
  });
  field.addEventListener('input', () => field.setCustomValidity(''));
  return state => syncField(field, state.configs[mode].message);
}

function makeFireEditor(container, session, announce) {
  const label = document.createElement('label');
  label.className = 'ed-fire-pulse';
  label.innerHTML = `<input type="checkbox" name="pulse" role="switch" aria-labelledby="ed-pulse-label" aria-describedby="ed-pulse-help" checked>
    <span><span id="ed-pulse-label">Pulse warning symbol</span><small id="ed-pulse-help">Repeats while the evacuation screen is showing. Switch off for a steady symbol.</small></span>`;
  container.append(label);
  const pulse = label.querySelector('input');
  const updateMessage = makeMessageEditor(container, session, 'fire', announce);
  pulse.addEventListener('change', () => {
    const persisted = saveConfig(session, 'fire', { pulse: pulse.checked });
    if (persisted === false) announce('Pulse setting applied to this session. Browser storage could not save it for reload.');
  });
  return state => {
    pulse.checked = state.configs.fire.pulse !== false;
    updateMessage(state);
  };
}

function makeTimerControls(container, session, mode, announce) {
  const isStopwatch = mode === 'stopwatch';
  const row = document.createElement('div');
  row.className = 'ed-timer-controls';
  let duration, decrease, increase;
  if (!isStopwatch) {
    row.innerHTML = `<div class="ed-duration">
      <label for="ed-duration-input">Duration</label>
      <div class="ed-stepper">
        <button type="button" aria-label="Decrease duration" title="Decrease duration">${icon('minus')}</button>
        <div class="ed-minute-value"><input id="ed-duration-input" type="number" min="1" max="9999" step="1" inputmode="numeric" required aria-label="Duration in minutes"><span aria-hidden="true">min</span></div>
        <button type="button" aria-label="Increase duration" title="Increase duration">${icon('plus')}</button>
      </div></div>`;
    duration = row.querySelector('input');
    [decrease, increase] = row.querySelectorAll('button');
    const changeDuration = minutes => {
      if (minutes !== session.getState().configs[mode].minutes) setDuration(session, mode, minutes);
      syncField(duration, session.getState().configs[mode].minutes, true);
    };
    duration.addEventListener('change', () => {
      if (duration.validity.valid) changeDuration(duration.valueAsNumber);
      else {
        announce('Enter a duration from 1 to 9999 whole minutes.');
        syncField(duration, session.getState().configs[mode].minutes, true);
      }
    });
    duration.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (duration.reportValidity()) changeDuration(duration.valueAsNumber);
      }
    });
    decrease.addEventListener('click', () => changeDuration(Math.max(1, session.getState().configs[mode].minutes - 1)));
    increase.addEventListener('click', () => changeDuration(Math.min(9999, session.getState().configs[mode].minutes + 1)));
  }
  const actions = document.createElement('div');
  actions.className = 'ed-actions ed-transport';
  const toggle = button('', 'play', 'ed-primary');
  const reset = button('Reset', 'reset', 'ed-reset');
  reset.title = isStopwatch ? 'Reset stopwatch' : 'Reset timer';
  actions.append(toggle, reset);
  row.append(actions);
  container.append(row);
  toggle.addEventListener('click', () => {
    const timer = readTimer(session.getState(), mode);
    setTimer(session, timer.running ? 'pause' : 'start');
  });
  reset.addEventListener('click', () => setTimer(session, 'reset'));
  const updateMessage = makeMessageEditor(container, session, mode, announce);
  let previousLabel;
  return state => {
    const timer = readTimer(state, mode);
    const initial = isStopwatch ? 0 : state.configs[mode].minutes * 60000;
    const verb = timer.running ? 'Pause' : timer.finished ? 'Restart' : timer.ms !== initial ? 'Resume' : 'Start';
    const label = `${verb} ${isStopwatch ? 'stopwatch' : 'timer'}`;
    if (previousLabel !== label) {
      toggle.innerHTML = icon(timer.running ? 'pause' : 'play');
      const text = document.createElement('span');
      text.textContent = label;
      toggle.append(text);
      previousLabel = label;
    }
    if (duration) {
      syncField(duration, state.configs[mode].minutes);
      duration.disabled = timer.running;
      decrease.disabled = timer.running || state.configs[mode].minutes <= 1;
      increase.disabled = timer.running || state.configs[mode].minutes >= 9999;
    }
    reset.disabled = !timer.running && timer.ms === initial;
    updateMessage(state);
  };
}

function makeAgendaEditor(container, session, announce) {
  const navigation = document.createElement('div');
  navigation.className = 'ed-agenda-pages';
  const pageLabel = document.createElement('span');
  pageLabel.textContent = 'Audience page';
  const previous = button('Previous agenda page', 'left', 'ed-icon');
  const next = button('Next agenda page', 'right', 'ed-icon');
  previous.title = 'Previous agenda page';
  next.title = 'Next agenda page';
  const pageCount = document.createElement('span');
  pageCount.className = 'ed-slide-count';
  navigation.append(pageLabel, previous, pageCount, next);
  const changePage = offset => {
    const { items, page = 0 } = session.getState().configs.agenda;
    const last = Math.max(0, getAgendaPages(items).length - 1);
    saveConfig(session, 'agenda', { page: Math.min(last, Math.max(0, page + offset)) });
  };
  previous.addEventListener('click', () => changePage(-1));
  next.addEventListener('click', () => changePage(1));

  const form = document.createElement('form');
  form.className = 'ed-form';
  form.noValidate = true; // Open the relevant row before reporting a field error.
  form.innerHTML = `<label class="ed-field"><span>Heading</span><input name="heading" maxlength="80" required></label>
    <div class="ed-agenda-rows"></div>
    <div class="ed-actions"><button class="ed-button ed-primary" type="submit">Save agenda</button></div>`;
  const heading = form.elements.namedItem('heading');
  const rows = form.querySelector('.ed-agenda-rows');
  const add = button('Add session', 'plus');
  form.querySelector('.ed-actions').prepend(add);
  container.append(navigation, form);
  let rowsDirty = false;
  let savedItems;
  let lastItems;
  const portraits = new WeakMap();
  const save = form.querySelector('[type="submit"]');
  const updateSave = () => { save.disabled = Boolean(rows.querySelector('.ed-agenda-person[aria-busy="true"]')); };
  const markRowsChanged = () => { rowsDirty = true; announce(''); };
  function addSpeakerFields(list, addButton, speaker) {
    const person = document.createElement('div');
    person.className = 'ed-agenda-person';
    person.setAttribute('role', 'group');
    person.setAttribute('aria-label', 'Speaker');
    person.innerHTML = `<label class="ed-field"><span>Speaker name</span><input name="speakerName" maxlength="72"></label>
      <label class="ed-field"><span>Professional title (optional)</span><input name="speakerTitle" maxlength="96"></label>`;
    const name = person.querySelector('[name="speakerName"]');
    const title = person.querySelector('[name="speakerTitle"]');
    name.value = speaker?.name || '';
    title.value = speaker?.title || '';
    title.addEventListener('input', () => name.setCustomValidity(''));
    const imageFields = document.createElement('div');
    imageFields.className = 'ed-agenda-photo-fields';
    imageFields.innerHTML = `<img class="ed-agenda-photo-preview" alt="Selected speaker photo" hidden>
      <label class="ed-agenda-file"><span>Choose photo…</span><input type="file" name="speakerPhoto" aria-label="Speaker photo"
        accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"></label>`;
    const file = imageFields.querySelector('input');
    const preview = imageFields.querySelector('img');
    const caption = imageFields.querySelector('label span');
    const clear = button('Clear photo', null, 'ed-remove');
    const status = document.createElement('span');
    status.className = 'ed-agenda-photo-status';
    status.setAttribute('role', 'status');
    imageFields.append(clear, status);
    const media = { photo: speaker?.photo || '', request: null };
    portraits.set(person, media);
    function showPhoto() {
      caption.textContent = media.photo ? 'Replace photo…' : 'Choose photo…';
      clear.hidden = !media.photo && !media.request && !file.validationMessage;
      clear.textContent = file.validationMessage && media.photo ? 'Keep previous photo' : 'Clear photo';
      if (media.photo && preview.getAttribute('src') !== media.photo) {
        preview.hidden = true;
        preview.src = media.photo;
      } else if (!media.photo) {
        preview.hidden = true;
        preview.removeAttribute('src');
      }
    }
    preview.addEventListener('load', () => { preview.hidden = false; });
    preview.addEventListener('error', () => { preview.hidden = true; });
    showPhoto();
    file.addEventListener('change', async () => {
      const selected = file.files[0];
      if (!selected) return;
      file.value = '';
      file.setCustomValidity('');
      media.request?.abort();
      const request = new AbortController();
      media.request = request;
      person.setAttribute('aria-busy', 'true');
      markRowsChanged();
      updateSave();
      showPhoto();
      status.textContent = 'Preparing photo…';
      try {
        const photo = await prepareLocalImage(selected, 'photo', request.signal);
        if (request.signal.aborted) return;
        media.photo = photo;
        name.setCustomValidity('');
        status.textContent = 'Photo ready. Save the agenda to show it.';
      } catch (error) {
        if (request.signal.aborted) return;
        const message = error.message || 'Choose a PNG, JPEG, WebP or SVG image.';
        file.setCustomValidity(message);
        status.textContent = message;
      } finally {
        if (media.request === request) {
          media.request = null;
          person.removeAttribute('aria-busy');
          showPhoto();
          updateSave();
        }
      }
    });
    clear.addEventListener('click', () => {
      const keepPrevious = Boolean(file.validationMessage && media.photo);
      media.request?.abort();
      media.request = null;
      if (!keepPrevious) media.photo = '';
      person.removeAttribute('aria-busy');
      file.setCustomValidity('');
      name.setCustomValidity('');
      status.textContent = keepPrevious ? 'Previous photo selected.' : 'Photo cleared.';
      markRowsChanged();
      showPhoto();
      updateSave();
      file.focus();
    });
    const remove = button('Remove speaker', null, 'ed-remove');
    remove.addEventListener('click', () => {
      const neighbour = person.nextElementSibling || person.previousElementSibling;
      media.request?.abort();
      person.remove();
      updateSave();
      markRowsChanged();
      (neighbour?.querySelector('input') || addButton).focus();
    });
    person.append(remove, imageFields);
    list.append(person);
    if (!speaker) {
      markRowsChanged();
      name.focus();
    }
  }

  function createRow(item, allowUntimed) {
    const row = document.createElement('details');
    row.className = 'ed-agenda-row';
    row.innerHTML = `<summary><span class="ed-agenda-time"></span><span class="ed-agenda-description"><strong></strong><small></small></span>${icon('down')}</summary>
      <div class="ed-agenda-fields">
        <label class="ed-field ed-agenda-wide"><span>Session title</span><input name="title" maxlength="72" required></label>
        <label class="ed-field"><span>Start time</span><input name="start" type="time" step="60"></label>
        <label class="ed-field"><span>Finish time (optional)</span><input name="end" type="time" step="60"></label>
        <label class="ed-field ed-agenda-wide"><span>Location (optional)</span><input name="location" maxlength="72"></label>
      </div><div class="ed-agenda-people"></div><div class="ed-agenda-row-actions"></div>`;
    const fields = Object.fromEntries(Array.from(row.querySelectorAll('input'), input => [input.name, input]));
    for (const [key, field] of Object.entries(fields)) field.value = item[key] ?? '';
    fields.start.required = !allowUntimed;
    const refreshSummary = () => {
      row.querySelector('.ed-agenda-time').textContent = fields.start.value
        ? [fields.start.value.slice(0, 5), fields.end.value.slice(0, 5)].filter(Boolean).join(' – ')
        : fields.start.required ? 'Set time' : 'Untimed';
      row.querySelector('summary strong').textContent = fields.title.value.trim() || 'New session';
      row.querySelector('summary small').textContent = fields.location.value.trim();
    };
    refreshSummary();
    row.addEventListener('input', event => {
      event.target.setCustomValidity('');
      if (event.target === fields.start) fields.end.setCustomValidity('');
      markRowsChanged();
      refreshSummary();
    });
    const people = row.querySelector('.ed-agenda-people');
    const addPerson = button('Add speaker', 'plus');
    for (const speaker of item.speakers || []) addSpeakerFields(people, addPerson, speaker);
    addPerson.addEventListener('click', () => addSpeakerFields(people, addPerson));
    const parallel = button('Add parallel session', 'plus');
    const remove = button('Remove session', null, 'ed-remove ed-remove-session');
    row.querySelector('.ed-agenda-row-actions').append(addPerson, parallel, remove);
    parallel.addEventListener('click', () => addRow({ start: fields.start.value, end: fields.end.value }, row));
    remove.addEventListener('click', () => {
      const neighbour = row.nextElementSibling || row.previousElementSibling;
      for (const person of row.querySelectorAll('.ed-agenda-person')) portraits.get(person)?.request?.abort();
      row.remove();
      updateSave();
      markRowsChanged();
      (neighbour?.querySelector('summary') || add).focus();
    });
    return row;
  }

  function addRow(item, after) {
    const row = createRow(item, false);
    if (after) after.after(row);
    else rows.append(row);
    row.open = true;
    markRowsChanged();
    row.querySelector('[name="title"]').focus();
  }
  add.addEventListener('click', () => addRow({}));
  heading.addEventListener('input', () => heading.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (save.disabled) { announce('Wait for the speaker photos to finish preparing.'); return; }
    heading.setCustomValidity(heading.value.trim() ? '' : 'Enter an agenda heading.');
    const items = Array.from(rows.children, row => {
      const item = Object.fromEntries(Array.from(row.querySelectorAll('.ed-agenda-fields input'), field => [
        field.name, field.type === 'time' ? field.value.slice(0, 5) : field.value.trim(),
      ]));
      row.querySelector('[name="title"]').setCustomValidity(item.title ? '' : 'Enter a session title.');
      let endError = '';
      if (item.end && !item.start) endError = 'Enter a start time before setting a finish time.';
      else if (item.end && item.end <= item.start) endError = 'Choose a finish time later on the same day.';
      row.querySelector('[name="end"]').setCustomValidity(endError);
      item.speakers = [];
      for (const person of row.querySelectorAll('.ed-agenda-person')) {
        const name = person.querySelector('[name="speakerName"]');
        const title = person.querySelector('[name="speakerTitle"]').value.trim();
        const speakerName = name.value.trim();
        const photo = portraits.get(person).photo;
        name.setCustomValidity((title || photo) && !speakerName ? 'Enter a speaker name or clear the speaker details.' : '');
        if (speakerName) item.speakers.push({ name: speakerName, title, photo });
      }
      return item;
    });
    const invalid = form.querySelector('input:invalid');
    if (invalid) {
      const row = invalid.closest('details');
      if (row) row.open = true;
      invalid.reportValidity();
      return;
    }
    heading.value = heading.value.trim();
    rowsDirty = false;
    savedItems = JSON.stringify(items);
    for (const row of rows.children) {
      const start = row.querySelector('[name="start"]');
      start.required = Boolean(start.value);
      for (const person of row.querySelectorAll('.ed-agenda-person')) {
        if (!person.querySelector('[name="speakerName"]').value.trim()) person.remove();
        else person.querySelector('.ed-agenda-photo-status').textContent = '';
      }
    }
    const persisted = saveConfig(session, 'agenda', { title: heading.value, items, page: 0 });
    announce(persisted === false ? 'Agenda applied. Browser storage could not save it for reload.' : 'Agenda saved.');
  });
  return state => {
    const config = state.configs.agenda;
    const pages = Math.max(1, getAgendaPages(config.items).length);
    const page = Math.max(0, Math.min(pages - 1, config.page || 0));
    navigation.hidden = pages < 2;
    pageCount.textContent = `Page ${page + 1} of ${pages}`;
    previous.disabled = page === 0;
    next.disabled = page === pages - 1;
    syncField(heading, config.title);
    if (config.items === lastItems || rowsDirty) return;
    lastItems = config.items;
    const incoming = JSON.stringify(config.items);
    if (incoming === savedItems) return;
    savedItems = incoming;
    rows.replaceChildren(...config.items.map(item => createRow(item, !item.start)));
    if (rows.firstElementChild) rows.firstElementChild.open = true;
  };
}

function makeSlideEditor(container, session, announce) {
  const nav = document.createElement('div');
  nav.className = 'ed-slide-navigation';
  const count = document.createElement('span');
  count.className = 'ed-slide-count';
  const previous = button('Previous slide', 'left', 'ed-icon');
  previous.title = 'Previous slide';
  const next = button('Next slide', 'right', 'ed-icon');
  next.title = 'Next slide';
  const add = button('Add slide', 'plus');
  nav.append(previous, count, next, add);
  const form = document.createElement('form');
  form.className = 'ed-form';
  form.innerHTML = `<label class="ed-field"><span>Slide title</span><input maxlength="80" required></label>
    <label class="ed-field"><span>Slide text</span><textarea rows="3" maxlength="280"></textarea></label>
    <div class="ed-actions"><button class="ed-button ed-primary" type="submit">Save slide</button><button class="ed-button ed-remove" type="button">Remove slide</button></div>`;
  container.append(nav, form);
  const title = form.querySelector('input');
  const body = form.querySelector('textarea');
  const remove = form.querySelector('.ed-remove');
  const config = () => session.getState().configs.presentation;
  title.addEventListener('input', () => title.setCustomValidity(''));
  const currentSlides = () => {
    title.value = title.value.trim();
    if (!title.value) title.setCustomValidity('Enter a slide title.');
    if (!form.reportValidity()) return null;
    const presentation = config();
    return presentation.slides.map((slide, index) => index === presentation.index
      ? { title: title.value, body: body.value.trim() } : slide);
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    const slides = currentSlides();
    if (!slides) return;
    body.value = body.value.trim();
    saveConfig(session, 'presentation', { slides });
    announce('Slide saved.');
  });
  const move = delta => {
    const slides = currentSlides();
    if (slides) saveConfig(session, 'presentation', { slides, index: config().index + delta });
  };
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  add.addEventListener('click', () => {
    const saved = config().slides;
    if (saved.length === 1 && !saved[0].title && !saved[0].body && !title.value.trim() && !body.value.trim()) {
      title.focus();
      announce('Enter the title for slide 1.');
      return;
    }
    const slides = currentSlides();
    if (!slides) return;
    const index = slides.length;
    slides.push({ title: `Slide ${index + 1}`, body: '' });
    saveConfig(session, 'presentation', { slides, index });
    title.focus();
    title.select();
  });
  remove.addEventListener('click', () => {
    const { slides, index } = config();
    if (slides.length < 2 || !window.confirm(`Remove slide ${index + 1} from the presentation?`)) return;
    const remaining = slides.filter((_, position) => position !== index);
    lastIndex = -1;
    saveConfig(session, 'presentation', { slides: remaining, index: Math.min(index, remaining.length - 1) });
    announce('Slide removed.');
  });
  let lastIndex = -1;
  return state => {
    const { slides, index } = state.configs.presentation;
    const slide = slides[index];
    syncField(title, slide.title, index !== lastIndex);
    syncField(body, slide.body, index !== lastIndex);
    count.textContent = `Slide ${index + 1} of ${slides.length}`;
    previous.disabled = index === 0;
    next.disabled = index === slides.length - 1;
    remove.disabled = slides.length <= 1;
    lastIndex = index;
  };
}

export function initSettings(container, session) {
  container.classList.add('event-settings');
  const heading = document.createElement('h2');
  heading.className = 'ed-heading';
  const body = document.createElement('div');
  const notice = document.createElement('p');
  notice.className = 'ed-notice';
  notice.setAttribute('role', 'status');
  container.replaceChildren(heading, body, notice);
  const announce = message => { notice.textContent = message; };
  const editors = new Map();
  let currentMode;
  const refresh = () => {
    const state = session.getState();
    if (state.mode !== currentMode) {
      currentMode = state.mode;
      announce('');
      if (!editors.has(currentMode)) {
        const panel = document.createElement('div');
        let name, update;
        switch (currentMode) {
          case 'panel':
            name = 'Panel details';
            update = makePanelEditor(panel, session, announce);
            break;
          case 'housekeeping':
            name = 'Housekeeping details';
            update = makeHousekeepingEditor(panel, session, announce);
            break;
          case 'agenda':
            name = 'Agenda settings';
            update = makeAgendaEditor(panel, session, announce);
            break;
          case 'presentation':
            name = 'Presentation controls';
            update = makeSlideEditor(panel, session, announce);
            break;
          case 'fire':
            name = 'Evacuation controls';
            update = makeFireEditor(panel, session, announce);
            break;
          case 'alarmTest':
            name = 'Fire alarm test message';
            update = makeMessageEditor(panel, session, currentMode, announce);
            break;
          default:
            name = currentMode === 'stopwatch' ? 'Stopwatch controls' : 'Timer controls';
            update = makeTimerControls(panel, session, currentMode, announce);
        }
        editors.set(currentMode, { panel, name, update });
      }
      const { panel, name } = editors.get(currentMode);
      heading.textContent = name;
      body.replaceChildren(panel);
    }
    editors.get(currentMode).update(state);
  };
  const clearNotice = () => announce('');
  container.addEventListener('input', clearNotice);
  const unsubscribe = session.subscribe(refresh);
  refresh();
  // The timer can reach zero without a new session message.
  const ticker = window.setInterval(() => {
    if (currentMode === 'start' || currentMode === 'back' || currentMode === 'lunch' || currentMode === 'countdown') refresh();
  }, 500);
  return () => {
    window.clearInterval(ticker);
    container.removeEventListener('input', clearNotice);
    unsubscribe?.();
  };
}
