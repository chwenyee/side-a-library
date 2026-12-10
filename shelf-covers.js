// Only bundled artwork IDs are saved; saved data never supplies an image URL.
export const shelfCovers = [
  { id: 'night', name: 'After hours', src: 'assets/shelf-covers/night.jpg', alt: 'An amber-lit room overlooking a blue night sky and crescent moon' },
  { id: 'synth', name: 'Colour waves', src: 'assets/shelf-covers/synth.jpg', alt: 'Layered coral, violet and blue waves beneath an orange sun' },
  { id: 'horizon', name: 'Open horizon', src: 'assets/shelf-covers/horizon.jpg', alt: 'A winding path through sage hills toward a warm horizon' },
  { id: 'study', name: 'Quiet afternoon', src: 'assets/shelf-covers/study.jpg', alt: 'An open book and coffee in the afternoon light by a leafy window' },
];

const coversById = new Map(shelfCovers.map(cover => [cover.id, cover]));
export const isShelfCover = id => id === null || coversById.has(id);

export function defaultShelfCover(shelf = {}) {
  if (shelf.id === 'all' || shelf.id === 'favourites') return null;
  const name = String(shelf.name || '').toLowerCase();
  if (shelf.id === 'late-night' || /night|sleep|evening/.test(name)) return 'night';
  if (/study|studying|focus|reading|work|coffee/.test(name)) return 'study';
  if (shelf.id === 'on-repeat' || /synth|electro|dance|pop/.test(name)) return 'synth';
  if (shelf.icon === 'moon' || shelf.icon === 'rain') return 'night';
  if (shelf.icon === 'coffee' || shelf.icon === 'journal') return 'study';
  return 'horizon';
}

export const normaliseShelfCover = (value, shelf) => isShelfCover(value) ? value : defaultShelfCover(shelf);
export const coverForShelf = shelf => coversById.get(normaliseShelfCover(shelf.cover, shelf)) || null;
