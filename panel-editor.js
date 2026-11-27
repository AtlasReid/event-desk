import { panelLimits } from './panel.js';
import { prepareLocalImage } from './local-image.js';

const fileTypes = '.png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml';
const groups = {
  speakers: { kind: 'speaker', heading: 'Speakers', nameLabel: 'Speaker name', media: 'photo', assetLabel: 'Portrait' },
  sponsors: { kind: 'sponsor', heading: 'Sponsors', nameLabel: 'Sponsor name', media: 'logo', assetLabel: 'Sponsor logo' },
};

function readText(input) {
  const text = input.value.trim();
  input.setCustomValidity('');
  if (input.required && !text) input.setCustomValidity('Enter a ' + input.labels[0].textContent.trim().toLowerCase() + '.');
  else if (text.length > input.maxLength) input.setCustomValidity(`Use up to ${input.maxLength} characters.`);
  return text;
}

function makeList(form, key, refreshSave) {
  const { kind, heading, nameLabel, media, assetLabel } = groups[key];
  const speaker = kind === 'speaker';
  const asset = speaker ? 'portrait' : 'logo';
  const section = document.createElement('section');
  section.className = 'panel-roster';
  section.setAttribute('aria-label', heading);
  section.innerHTML = `<div class="panel-roster-header"><h3>${heading}</h3>
    <button class="ed-button" type="button">Add ${kind}</button></div><div class="panel-roster-rows"></div>`;
  form.append(section);
  const add = section.querySelector('button');
  const list = section.querySelector('.panel-roster-rows');
  const rows = new Map();
  let baseline;
  let dirty = false;

  function addRow(item, open) {
    const row = document.createElement('details');
    row.className = 'panel-entry';
    row.dataset.kind = kind;
    row.open = open;
    row.innerHTML = `<summary><span></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg></summary>
      <div class="panel-entry-body">
        <div class="panel-text-fields">
          <label class="ed-field"><span>${nameLabel}</span><input name="name" maxlength="${panelLimits.name}" required></label>
          ${speaker ? `<label class="ed-field"><span>Speaker title</span><textarea name="title" rows="2" maxlength="${panelLimits.role}"></textarea></label>` : ''}
        </div>
        <div class="panel-image-section">
          <div class="panel-sample" hidden><img alt="Selected ${asset} preview"></div>
          <div class="panel-upload-controls"><label class="panel-upload-label"><span>${assetLabel}</span>
            <span class="panel-upload-picker"><span aria-hidden="true">Choose ${asset}…</span>
              <input type="file" name="${media}" accept="${fileTypes}"></span></label>
            <button class="ed-button ed-remove panel-clear" type="button" hidden>Clear ${asset}</button></div>
        </div>
        <p class="panel-image-status" role="status"></p>
        <button type="button" class="ed-button ed-remove panel-remove">Remove ${kind}</button>
      </div>`;
    const name = row.querySelector('[name="name"]');
    const title = row.querySelector('[name="title"]');
    const file = row.querySelector('[type="file"]');
    const preview = row.querySelector('img');
    const swatch = preview.parentElement;
    const clear = row.querySelector('.panel-clear');
    const status = row.querySelector('.panel-image-status');
    const summary = row.querySelector('summary span');
    const entry = { name, title, image: item[media] || '', request: null, status };
    name.value = item.name || '';
    if (title) title.value = item.title || '';
    function updateSummary() {
      summary.textContent = name.value.trim() || `New ${kind}`;
    }
    function updateAsset() {
      swatch.hidden = !entry.image;
      if (entry.image && preview.getAttribute('src') !== entry.image) preview.src = entry.image;
      if (!entry.image) preview.removeAttribute('src');
      clear.hidden = !entry.image && !entry.request && !file.validationMessage;
      clear.textContent = file.validationMessage && entry.image ? `Keep previous ${asset}` : `Clear ${asset}`;
    }
    function cancelLoading() {
      entry.request?.abort();
      entry.request = null;
      file.value = '';
    }
    row.addEventListener('input', event => {
      dirty = true;
      event.target.setCustomValidity('');
      if (event.target === name) updateSummary();
    });
    file.addEventListener('change', async () => {
      const selected = file.files[0];
      if (!selected) return;
      dirty = true;
      cancelLoading();
      const request = new AbortController();
      entry.request = request;
      file.setCustomValidity('');
      status.textContent = `Preparing ${asset}…`;
      updateAsset();
      refreshSave();
      try {
        const image = await prepareLocalImage(selected, media, request.signal);
        if (entry.request !== request) return;
        entry.image = image;
        status.textContent = `${assetLabel} ready. Save the panel to show it.`;
      } catch (error) {
        if (entry.request !== request) return;
        const message = error?.message || `Choose a PNG, JPEG, WebP or SVG ${asset}.`;
        file.setCustomValidity(message);
        status.textContent = message;
      } finally {
        if (entry.request === request) {
          entry.request = null;
          updateAsset();
          refreshSave();
        }
      }
    });
    clear.addEventListener('click', () => {
      const keepPrevious = Boolean(file.validationMessage && entry.image);
      cancelLoading();
      file.setCustomValidity('');
      if (!keepPrevious) entry.image = '';
      status.textContent = keepPrevious ? `Previous ${asset} selected.` : `${assetLabel} cleared.`;
      dirty = true;
      updateAsset();
      refreshSave();
      file.focus();
    });
    row.querySelector('.panel-remove').addEventListener('click', () => {
      const neighbour = row.nextElementSibling || row.previousElementSibling;
      cancelLoading();
      row.remove();
      rows.delete(row);
      dirty = true;
      add.disabled = false;
      refreshSave();
      (neighbour?.querySelector('summary') || add).focus();
    });
    rows.set(row, entry);
    list.append(row);
    add.disabled = rows.size >= panelLimits[key];
    updateSummary();
    updateAsset();
    return name;
  }
  add.addEventListener('click', () => {
    if (rows.size >= panelLimits[key]) return;
    dirty = true;
    addRow({}, true).focus();
  });
  return {
    pending: () => Array.from(rows.values()).some(row => row.request),
    read() {
      return Array.from(rows.values(), entry => {
        const item = { name: readText(entry.name) };
        if (entry.title) item.title = readText(entry.title);
        item[media] = entry.image;
        return item;
      });
    },
    saved(items) {
      dirty = false;
      baseline = items;
      for (const row of rows.values()) {
        row.name.value = row.name.value.trim();
        if (row.title) row.title.value = row.title.value.trim();
        row.status.textContent = '';
      }
    },
    update(items) {
      if (dirty || items === baseline) return;
      // Other scene updates can deliver fresh arrays with identical panel content.
      const same = baseline && items.length === baseline.length && items.every((item, index) => {
        const saved = baseline[index];
        return item.name === saved.name && item.title === saved.title && item[media] === saved[media];
      });
      baseline = items;
      if (same) return;
      list.replaceChildren();
      rows.clear();
      add.disabled = false;
      items.forEach((item, index) => addRow(item, index === 0));
    },
  };
}

export function makePanelEditor(container, session, announce) {
  const form = document.createElement('form');
  form.className = 'ed-form panel-editor';
  form.noValidate = true; // Expand the row containing the first invalid input.
  form.innerHTML = `<div class="panel-text-fields">
    <label class="ed-field"><span>Panel title</span><input name="panelTitle" maxlength="${panelLimits.title}" required></label>
    <label class="ed-field"><span>Subtitle</span><input name="subtitle" maxlength="${panelLimits.subtitle}"></label>
    </div>`;
  const title = form.elements.namedItem('panelTitle');
  const subtitle = form.elements.namedItem('subtitle');
  const actions = document.createElement('div');
  actions.className = 'ed-actions';
  actions.innerHTML = '<button class="ed-button ed-primary" type="submit">Save panel</button>';
  const save = actions.querySelector('button');
  const refreshSave = () => { save.disabled = speakers.pending() || sponsors.pending(); };
  const speakers = makeList(form, 'speakers', refreshSave);
  const sponsors = makeList(form, 'sponsors', refreshSave);
  form.append(actions);
  container.append(form);
  form.addEventListener('input', event => event.target.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (speakers.pending() || sponsors.pending()) {
      announce('Wait for the images to finish preparing.');
      return;
    }
    const panel = { title: readText(title), subtitle: readText(subtitle), speakers: speakers.read(), sponsors: sponsors.read() };
    const invalid = form.querySelector(':invalid');
    if (invalid) {
      const row = invalid.closest('details');
      if (row) row.open = true;
      invalid.reportValidity();
      return;
    }
    title.value = panel.title;
    subtitle.value = panel.subtitle;
    speakers.saved(panel.speakers);
    sponsors.saved(panel.sponsors);
    const persisted = session.update({ configs: { panel } });
    announce(persisted === false
      ? 'Panel applied to this session. Browser storage could not save it for reload.'
      : 'Panel saved.');
  });
  return state => {
    const panel = state.configs.panel;
    for (const [field, value] of [[title, panel.title], [subtitle, panel.subtitle]]) {
      if (field.dataset.saved !== value) {
        if (field.dataset.saved === undefined || field.value === field.dataset.saved) field.value = value;
        field.dataset.saved = value;
      }
    }
    speakers.update(panel.speakers);
    sponsors.update(panel.sponsors);
  };
}
