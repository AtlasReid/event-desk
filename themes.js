export const themes = [
  { id: 'nature', name: 'Nature', group: 'general' },
  { id: 'summer', name: 'Summer', group: 'general' },
  { id: 'mono', name: 'Monochrome', group: 'general' },
  { id: 'ocean', name: 'Ocean', group: 'general' },
  { id: 'civic', name: 'Civic Blue', group: 'event' },
  { id: 'field', name: 'Field Olive', group: 'event' },
  { id: 'foundry', name: 'Foundry', group: 'event' },
  { id: 'vitality', name: 'Carbon & Gold', group: 'event' },
  { id: 'tidal', name: 'Harbour Teal', group: 'event' },
];

export const defaultTheme = 'nature';

export function isTheme(value) {
  return themes.some(theme => theme.id === value);
}
