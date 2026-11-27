import { isPanelImage } from './panel.js';

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function initials(name) {
  const words = name.trim().split(/\s+/u);
  const first = [...words[0]][0] || '';
  const last = words.length > 1 ? [...words.at(-1)][0] : '';
  return (first + last).toLocaleUpperCase();
}

function speakerCard(speaker) {
  const card = element('li', 'ed-panel-person');
  const portrait = element('div', 'ed-panel-portrait');
  const monogram = element('span', 'ed-panel-initials', initials(speaker.name));
  monogram.setAttribute('aria-hidden', 'true');
  portrait.append(monogram);
  if (isPanelImage(speaker.photo, 'photo')) {
    const photo = element('img', 'ed-panel-photo');
    photo.alt = '';
    photo.addEventListener('error', () => photo.remove(), { once: true });
    photo.src = speaker.photo;
    portrait.append(photo);
  }
  card.append(portrait, element('h3', 'ed-panel-name', speaker.name));
  if (speaker.title) card.append(element('p', 'ed-panel-role', speaker.title));
  return card;
}

function sponsorFooter(sponsors, refit) {
  const footer = element('footer', 'ed-panel-sponsors');
  const list = element('ul', 'ed-panel-sponsor-list');
  list.setAttribute('aria-label', 'Sponsors');
  list.style.setProperty('--ed-sponsor-count', sponsors.length);
  for (const sponsor of sponsors) {
    const item = element('li', 'ed-panel-sponsor', sponsor.name);
    if (isPanelImage(sponsor.logo, 'logo')) {
      const logo = element('img', 'ed-panel-sponsor-logo');
      logo.alt = sponsor.name || 'Sponsor logo';
      logo.addEventListener('error', () => {
        if (sponsor.name) item.textContent = sponsor.name;
        else item.remove();
        if (!list.children.length) footer.remove();
        refit();
      }, { once: true });
      logo.src = sponsor.logo;
      item.replaceChildren(logo);
    }
    list.append(item);
  }
  footer.append(element('p', 'ed-panel-sponsor-label', 'Sponsors'), list);
  return footer;
}

export function buildPanel(copy, config, refit) {
  const header = element('div', 'ed-panel-head');
  header.append(element('h2', 'ed-title ed-panel-title', config.title || 'Panel discussion'));
  if (config.subtitle) header.append(element('p', 'ed-panel-subtitle', config.subtitle));
  copy.append(header);

  const speakers = config.speakers || [];
  if (speakers.length) {
    const list = element('ul', 'ed-panel-people');
    const columns = speakers.length === 5 || speakers.length === 6 ? 3 : Math.min(4, speakers.length);
    list.style.setProperty('--ed-speaker-columns', columns);
    list.dataset.rows = speakers.length > 4 ? 'two' : 'one';
    list.dataset.count = speakers.length;
    list.setAttribute('aria-label', 'Panellists');
    for (const speaker of speakers) list.append(speakerCard(speaker));
    copy.append(list);
  }
  const sponsors = config.sponsors || [];
  if (sponsors.length) copy.append(sponsorFooter(sponsors, refit));
}
