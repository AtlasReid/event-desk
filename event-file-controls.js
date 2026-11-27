import { checkEventImages, exportEvent, maxEventBytes, parseEventFile, validateEvent } from './event-file.js';
import { blankEvent } from './session.js';

export function initEventFiles(session) {
  const create = document.querySelector('#new-event');
  const save = document.querySelector('#save-event');
  const load = document.querySelector('#load-event');
  const example = document.querySelector('#load-example');
  const fileInput = document.querySelector('#event-file');
  const status = document.querySelector('#event-file-status');
  const dialog = document.querySelector('#replace-event-dialog');
  const title = document.querySelector('#replace-event-title');
  const confirm = document.querySelector('#confirm-event-replacement');
  const description = document.querySelector('#replace-event-description');
  let pending = null;
  let trigger;

  save.addEventListener('click', () => {
    try {
      const blob = new Blob([exportEvent(session.getState())], { type: 'application/json' });
      if (blob.size > maxEventBytes) throw new Error('This event exceeds the 32 MiB file limit. Reduce its image content before saving.');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const link = document.createElement('a');
      link.download = 'atlas-reid-event-' + stamp + '.json';
      link.href = URL.createObjectURL(blob);
      document.body.append(link);
      try { link.click(); }
      finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
      }
      status.textContent = 'Event download started. Timers will reopen paused at their saved positions.';
    } catch (error) { status.textContent = error.message; }
  });

  function busy(value) { create.disabled = load.disabled = example.disabled = value; }
  function askToReplace(eventFactory, message) {
    pending = eventFactory;
    const creating = trigger === create;
    title.textContent = creating ? 'Create a new event?' : 'Replace this event?';
    confirm.textContent = creating ? 'Create new event' : 'Replace event';
    description.textContent = message;
    status.textContent = '';
    dialog.returnValue = 'cancel';
    dialog.showModal();
  }
  create.addEventListener('click', () => {
    if (create.disabled) return;
    trigger = create;
    busy(true);
    askToReplace(blankEvent, 'This clears the current event settings, photos, timers and unapplied edits. Connected displays will show the new event. To keep a copy, choose Cancel and then Save event.');
  });
  async function prepare(file) {
    if (load.disabled || example.disabled) return;
    trigger = file ? load : example;
    busy(true);
    status.textContent = file ? 'Reading event file…' : 'Preparing example…';
    try {
      let event;
      if (file) {
        if (file.size > maxEventBytes) throw new Error('Choose an event file of up to 32 MiB.');
        event = parseEventFile(await file.text());
      } else {
        const { createExampleEvent } = await import('./example-event.js');
        event = validateEvent(await createExampleEvent());
        event.mode = 'agenda';
      }
      await checkEventImages(event);
      const fire = event.mode === 'fire';
      if (fire) event.mode = 'start';
      const source = file ? '“' + file.name + '”' : 'the example';
      askToReplace(() => event, 'Load ' + source + ' and discard the current event and any unapplied edits? Connected displays will show the loaded event. ' +
        (file ? '' : 'The example uses fictional speakers and venue details. ') +
        (fire ? 'This file was saved on Fire evacuation. It will open on Event start.' : 'Timers will open paused.'));
    } catch (error) {
      pending = null;
      status.textContent = error.message || 'This event could not be loaded.';
      busy(false);
    }
  }
  load.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) prepare(file);
  });
  example.addEventListener('click', () => prepare(null));
  dialog.addEventListener('close', () => {
    const eventFactory = pending;
    const creating = trigger === create;
    pending = null;
    busy(false);
    if (eventFactory && dialog.returnValue === 'replace') {
      const saved = session.replaceEvent(eventFactory());
      const result = creating ? 'New event created' : 'Event loaded';
      status.textContent = result + (saved === false
        ? ' for this session. Browser storage could not save it for reload.' : '.');
    } else status.textContent = creating ? 'New event cancelled.' : 'Load cancelled.';
    trigger?.focus();
  });
}
