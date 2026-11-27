import { prepareLocalImage } from './local-image.js';
import { defaultTheme, themes } from './themes.js';

const choices = { label: 'Event display', name: 'Event name', logo: 'Logo', hidden: 'Hidden' };
const formatHint = 'Choose a PNG, JPEG, WebP or SVG image.';
const chevron = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>';

export function initThemePicker(container, session) {
  const families = [['general', 'General themes'], ['event', 'Event presets']];
  container.innerHTML = `<details class="brand-panel theme-panel">
    <summary><span class="brand-heading">Display theme</span>
      <span class="brand-saved theme-current"><i class="theme-strip" aria-hidden="true"></i><span></span></span>${chevron}</summary>
    <fieldset class="theme-picker" aria-describedby="theme-hint"><legend>Audience colour theme</legend>
      <p id="theme-hint">Changes apply immediately.</p>
      ${families.map(([group, heading]) => `<div class="theme-group" role="group" aria-labelledby="theme-group-${group}">
        <h3 id="theme-group-${group}">${heading}</h3>
        <div class="theme-options">${themes.filter(theme => theme.group === group).map(theme =>
          `<label class="theme-choice"><input type="radio" name="eventTheme" value="${theme.id}">
            <i class="theme-strip" data-theme="${theme.id}" aria-hidden="true"></i><span>${theme.name}</span></label>`).join('')}</div>
      </div>`).join('')}
      <p class="theme-notice" role="status"></p>
    </fieldset>
  </details>`;
  const picker = container.querySelector('fieldset');
  const radios = picker.querySelectorAll('input');
  const swatch = container.querySelector('.theme-current .theme-strip');
  const currentName = container.querySelector('.theme-current span');
  const hint = picker.querySelector('#theme-hint');
  const notice = picker.querySelector('.theme-notice');
  let applied;
  picker.addEventListener('change', event => {
    if (!event.target.matches('input[name="eventTheme"]:checked')) return;
    const persisted = session.update({ theme: event.target.value });
    notice.textContent = persisted === false
      ? 'Theme applied to this session. Browser storage could not save it for reload.' : '';
  });
  const unsubscribe = session.subscribe((state, change) => {
    if (change?.replaced) notice.textContent = '';
    const help = state.mode === 'fire' || state.mode === 'alarmTest'
      ? 'This screen uses safety colours. Your choice applies to the other event scenes.'
      : 'Changes apply immediately.';
    if (hint.textContent !== help) hint.textContent = help;
    const id = state.theme ?? defaultTheme;
    if (applied === id) return;
    const theme = themes.find(option => option.id === id) ?? themes.find(option => option.id === defaultTheme);
    for (const radio of radios) radio.checked = radio.value === theme.id;
    currentName.textContent = theme.name;
    swatch.dataset.theme = theme.id;
    notice.textContent = '';
    applied = theme.id;
  });
  return () => { unsubscribe(); container.replaceChildren(); };
}

export function initBranding(container, session) {
  container.innerHTML = `<details class="brand-panel">
    <summary><span class="brand-heading">Display branding</span><span class="brand-saved"></span>
      ${chevron}
    </summary>
    <form novalidate>
      <label class="brand-field"><span>Audience corner</span><select name="mode">
        <option value="label">Event display</option><option value="name">Event name</option>
        <option value="logo">Logo</option><option value="hidden">Hidden</option>
      </select></label>
      <label class="brand-field" data-field="name" hidden><span>Event name</span>
        <input name="name" maxlength="64" type="text" autocomplete="off"></label>
      <div class="brand-file" data-field="logo" hidden>
        <label class="brand-field"><span>Logo file</span>
          <span class="brand-file-button"><span aria-hidden="true">Choose logo…</span>
            <input name="logo" type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml" aria-describedby="logo-formats">
          </span>
        </label>
        <p id="logo-formats">PNG, JPEG, WebP or SVG</p>
        <div class="brand-swatch" hidden><img alt="Selected logo preview"></div>
      </div>
      <p class="brand-fire-note" hidden>Fire evacuation always shows “Emergency announcement”. Your branding appears again when you change scenes.</p>
      <div class="brand-actions"><button class="brand-apply" type="submit">Apply branding</button>
        <button class="brand-revert" type="button" hidden>Discard edits</button></div>
      <p class="brand-notice" role="status"></p>
    </form>
  </details>`;
  const form = container.querySelector('form');
  const mode = form.elements.namedItem('mode');
  const name = form.elements.namedItem('name');
  const file = form.elements.namedItem('logo');
  const savedLabel = container.querySelector('.brand-saved');
  const fireNote = container.querySelector('.brand-fire-note');
  const nameArea = container.querySelector('[data-field="name"]');
  const logoArea = container.querySelector('[data-field="logo"]');
  const swatch = container.querySelector('.brand-swatch');
  const preview = swatch.querySelector('img');
  const notice = form.querySelector('.brand-notice');
  const apply = form.querySelector('.brand-apply');
  const revert = form.querySelector('.brand-revert');
  let saved, draftLogo = '', processing = null, fileError = '';

  function refresh() {
    nameArea.hidden = mode.value !== 'name';
    logoArea.hidden = mode.value !== 'logo';
    swatch.hidden = !draftLogo;
    if (draftLogo && preview.getAttribute('src') !== draftLogo) preview.src = draftLogo;
    if (!draftLogo) preview.removeAttribute('src');
    apply.disabled = mode.value === 'logo' && Boolean(processing);
    revert.hidden = !processing && !fileError && mode.value === saved.mode && name.value === saved.name && draftLogo === saved.logo;
  }

  function cancelFile() {
    processing?.abort();
    processing = null;
    fileError = '';
    file.setCustomValidity('');
  }
  const unsubscribe = session.subscribe(state => {
    fireNote.hidden = state.mode !== 'fire';
    const themeId = state.theme ?? defaultTheme;
    if (swatch.dataset.theme !== themeId) swatch.dataset.theme = themeId;
    const branding = state.branding;
    if (!saved || mode.value === saved.mode) mode.value = branding.mode;
    if (!saved || name.value === saved.name) name.value = branding.name;
    if (!saved || (!processing && !fileError && draftLogo === saved.logo)) draftLogo = branding.logo;
    saved = branding;
    savedLabel.textContent = branding.mode === 'name' ? branding.name : choices[branding.mode];
    refresh();
  });

  mode.addEventListener('change', () => {
    cancelFile();
    notice.textContent = '';
    refresh();
  });
  name.addEventListener('input', () => {
    name.setCustomValidity('');
    notice.textContent = '';
    refresh();
  });
  file.addEventListener('change', async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = ''; // Allow selecting the same file again after an edit or a failed decode.
    cancelFile();
    const request = new AbortController();
    processing = request;
    notice.textContent = 'Preparing logo…';
    refresh();
    try {
      const png = await prepareLocalImage(selected, 'branding', request.signal);
      if (processing !== request) return;
      draftLogo = png;
      notice.textContent = 'Logo ready to apply.';
    } catch (error) {
      if (processing !== request) return;
      fileError = error instanceof DOMException ? 'This logo could not be converted. ' + formatHint : error.message;
      notice.textContent = fileError;
    } finally {
      if (processing === request) { processing = null; refresh(); }
    }
  });
  revert.addEventListener('click', () => {
    cancelFile();
    mode.value = saved.mode;
    name.value = saved.name;
    name.setCustomValidity('');
    draftLogo = saved.logo;
    notice.textContent = 'Saved branding restored.';
    refresh();
    mode.focus();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const branding = { mode: mode.value };
    if (mode.value === 'name') {
      const trimmed = name.value.trim();
      if (!trimmed || trimmed.length > 64) {
        name.setCustomValidity('Enter an event name of up to 64 characters.');
        name.reportValidity();
        return;
      }
      branding.name = name.value = trimmed;
    }
    if (mode.value === 'logo') {
      if (processing) return;
      if (fileError || !draftLogo) {
        file.setCustomValidity(fileError || 'Choose a logo first.');
        file.reportValidity();
        return;
      }
      branding.logo = draftLogo;
    }
    const persisted = session.update({ branding });
    notice.textContent = persisted === false
      ? 'Branding applied to this session. Browser storage could not save it for reload.'
      : 'Branding applied.';
    refresh();
  });
  return () => { cancelFile(); unsubscribe(); container.replaceChildren(); };
}
