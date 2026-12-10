// Local line icons: no network requests or icon fonts are needed.
export const shelfIcons = [
  { id: 'shelf', label: 'Shelf', shape: '<path d="M4 3v18M9 3v18M14 3v18M18 3l4 18M2 21h20"/>' },
  { id: 'record', label: 'Record', shape: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2"/><path d="M7 12a5 5 0 0 1 5-5m0 10a5 5 0 0 0 5-5"/>' },
  { id: 'repeat', label: 'On repeat', shape: '<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>' },
  { id: 'moon', label: 'Moon', shape: '<path d="M20.9 13a9 9 0 1 1-9.9-9.9A7 7 0 0 0 20.9 13Z"/>' },
  { id: 'explore', label: 'Explore', shape: '<path d="M7 17 17 7M7 7h10v10"/>' },
  { id: 'headphones', label: 'Headphones', shape: '<path d="M3 14v-3a9 9 0 0 1 18 0v3"/><rect x="3" y="12" width="4" height="9" rx="2"/><rect x="17" y="12" width="4" height="9" rx="2"/>' },
  { id: 'heart', label: 'Heart', shape: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>' },
  { id: 'star', label: 'Star', shape: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>' },
  { id: 'coffee', label: 'Coffee', shape: '<path d="M18 8h1a3 3 0 1 1 0 6h-1M3 8h15v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4ZM6 2v2m4-2v2m4-2v2"/>' },
  { id: 'sun', label: 'Sun', shape: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' },
  { id: 'rain', label: 'Rain', shape: '<path d="M4 14.9A7 7 0 1 1 15.7 8H17a5 5 0 0 1 3 9M8 16v4m4-2v4m4-6v4"/>' },
  { id: 'journal', label: 'Journal', shape: '<path d="M12 7v14m0-14C9 5 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 1-10 3Z"/>' },
];

const iconsById = new Map(shelfIcons.map(icon => [icon.id, icon]));
const legacyIcons = { '▤': 'shelf', '↻': 'repeat', '☾': 'moon', '↗': 'explore', '♡': 'heart', '▦': 'grid' };
export const isShelfIcon = id => iconsById.has(id);
export const normaliseShelfIcon = (value, fallback = 'shelf') => isShelfIcon(value) ? value : (typeof value === 'string' && Object.hasOwn(legacyIcons, value) ? legacyIcons[value] : fallback);

export function shelfIconMarkup(id) {
  const icon = id === 'grid' ? 'grid' : normaliseShelfIcon(id);
  const shape = icon === 'grid'
    ? '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>'
    : iconsById.get(icon).shape;
  return `<svg class="shelf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shape}</svg>`;
}
