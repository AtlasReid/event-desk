export const panelLimits = { title: 100, subtitle: 120, speakers: 8, sponsors: 8, name: 70, role: 120 };
export const panelImageLimits = { photo: 160_000, logo: 100_000 };

export function isPanelImage(value, kind) {
  const prefix = kind === 'photo' ? 'data:image/jpeg;base64,/9j/' : 'data:image/png;base64,iVBORw0KGgo';
  return typeof value === 'string' && value.length <= panelImageLimits[kind] && value.startsWith(prefix);
}

export function emptyPanel() {
  return { title: 'Panel discussion', subtitle: '', speakers: [], sponsors: [] };
}

export function normalizePanel(config) {
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const people = Array.isArray(config.speakers) ? config.speakers : [];
  const sponsors = Array.isArray(config.sponsors) ? config.sponsors : [];
  return {
    title: text(config.title, panelLimits.title) || 'Panel discussion',
    subtitle: text(config.subtitle, panelLimits.subtitle),
    speakers: people.filter(person => text(person?.name, panelLimits.name)).slice(0, panelLimits.speakers).map(person => ({
      name: text(person.name, panelLimits.name),
      title: text(person.title, panelLimits.role),
      photo: isPanelImage(person.photo, 'photo') ? person.photo : '',
    })),
    sponsors: sponsors.filter(sponsor => text(sponsor?.name, panelLimits.name)).slice(0, panelLimits.sponsors).map(sponsor => ({
      name: text(sponsor.name, panelLimits.name),
      logo: isPanelImage(sponsor.logo, 'logo') ? sponsor.logo : '',
    })),
  };
}
