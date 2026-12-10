import { isShelfIcon, normaliseShelfIcon } from './shelf-icons.js';
import { isShelfCover, normaliseShelfCover } from './shelf-covers.js';

export const MAX_SHELF_DESCRIPTION = 10000;
export const shelves = [
  { id: 'all', name: 'All records', icon: 'grid', description: '', cover: null },
  { id: 'favourites', name: 'Favourites', icon: 'heart', description: '', cover: null },
  { id: 'on-repeat', name: 'On repeat', icon: 'repeat', description: '', cover: 'synth' },
  { id: 'late-night', name: 'Late-night listening', icon: 'moon', description: '', cover: 'night' },
  { id: 'to-explore', name: 'Still to explore', icon: 'explore', description: '', cover: 'horizon' },
];

export const isSystemShelf = id => id === 'all' || id === 'favourites';
const starterIds = new Set(shelves.slice(2).map(shelf => shelf.id));
export const isShelfId = id => typeof id === 'string' && (starterIds.has(id) || /^shelf-[a-z0-9-]{1,80}$/.test(id));
const cleanName = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const nameKey = value => cleanName(value).normalize('NFKC').toLowerCase();
const cleanDescription = value => typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';

function validateShelfDetails({ icon = 'shelf', description = '', cover } = {}, shelf) {
  if (!isShelfIcon(icon)) throw new Error('Choose one of the shelf icons.');
  if (typeof description !== 'string' || description.length > MAX_SHELF_DESCRIPTION) throw new Error('Keep the description within 10,000 characters.');
  if (cover !== undefined && !isShelfCover(cover)) throw new Error('Choose a cover from the gallery, or No cover.');
  return { icon, description: cleanDescription(description), cover: normaliseShelfCover(cover, { ...shelf, icon }) };
}

export function validateShelfName(value, definitions, exceptId = null) {
  const name = cleanName(value);
  if (!name) throw new Error('Give this shelf a name.');
  if (name.length > 40) throw new Error('Keep the shelf name within 40 characters.');
  if (definitions.some(shelf => shelf.id !== exceptId && nameKey(shelf.name) === nameKey(name))) {
    throw new Error('A shelf with that name already exists. Choose another name.');
  }
  return name;
}

export function normaliseShelves(saved) {
  if (!Array.isArray(saved)) return shelves.map(shelf => ({ ...shelf }));
  const definitions = shelves.slice(0, 2).map(shelf => ({ ...shelf }));
  for (const candidate of saved) {
    if (!candidate || !isShelfId(candidate.id) || definitions.some(shelf => shelf.id === candidate.id)) continue;
    try {
      const name = validateShelfName(candidate.name, definitions);
      const fallback = shelves.find(shelf => shelf.id === candidate.id)?.icon || 'shelf';
      const migratedIcon = normaliseShelfIcon(candidate.icon, fallback);
      const icon = isShelfIcon(migratedIcon) ? migratedIcon : fallback;
      const description = cleanDescription(candidate.description).slice(0, MAX_SHELF_DESCRIPTION);
      const cover = normaliseShelfCover(candidate.cover, { id: candidate.id, name, icon });
      definitions.push({ id: candidate.id, name, icon, description, cover });
    } catch { /* Keep valid shelves when one saved definition is damaged. */ }
  }
  return definitions;
}

export function shelfIdsForAlbum(collection, album, definitions = shelves) {
  const selected = collection[album.id]?.shelfIds ?? album.shelves ?? [];
  const available = new Set(definitions.filter(shelf => !isSystemShelf(shelf.id)).map(shelf => shelf.id));
  return Array.isArray(selected) ? [...new Set(selected.filter(id => available.has(id)))] : [];
}

export function pruneMemberships(collection, definitions) {
  const available = new Set(definitions.filter(shelf => !isSystemShelf(shelf.id)).map(shelf => shelf.id));
  return Object.fromEntries(Object.entries(collection).map(([id, entry]) => [id,
    Array.isArray(entry?.shelfIds) ? { ...entry, shelfIds: [...new Set(entry.shelfIds.filter(shelfId => available.has(shelfId)))] } : entry,
  ]));
}

export function addShelf(library, name, id, details = {}) {
  const definitions = library.shelves ?? shelves;
  if (typeof id !== 'string' || !/^shelf-[a-z0-9-]{1,80}$/.test(id) || definitions.some(shelf => shelf.id === id)) throw new Error('Could not create this shelf. Please try again.');
  const validName = validateShelfName(name, definitions);
  const shelf = { id, name: validName, ...validateShelfDetails(details, { id, name: validName }) };
  return { ...library, shelves: [...definitions, shelf] };
}

export function renameShelf(library, id, name) {
  return updateShelf(library, id, { name });
}

export function updateShelf(library, id, changes) {
  const definitions = library.shelves ?? shelves;
  if (isSystemShelf(id)) throw new Error('This is a built-in library view.');
  const existing = definitions.find(shelf => shelf.id === id);
  if (!existing) throw new Error('This shelf no longer exists.');
  const next = { ...existing, ...changes };
  const name = validateShelfName(next.name, definitions, id);
  const details = validateShelfDetails({ icon: normaliseShelfIcon(existing.icon), description: existing.description, cover: existing.cover, ...changes }, { ...existing, name });
  return { ...library, shelves: definitions.map(shelf => shelf.id === id ? { ...shelf, name, ...details } : shelf) };
}

export function removeShelf(library, id) {
  const definitions = library.shelves ?? shelves;
  if (isSystemShelf(id)) throw new Error('This is a built-in library view.');
  if (!definitions.some(shelf => shelf.id === id)) throw new Error('This shelf no longer exists.');
  const collection = { ...library.collection };
  for (const album of library.albums) {
    const memberships = shelfIdsForAlbum(collection, album, definitions);
    if (memberships.includes(id)) collection[album.id] = { ...collection[album.id], shelfIds: memberships.filter(shelfId => shelfId !== id) };
  }
  return { ...library, shelves: definitions.filter(shelf => shelf.id !== id), collection };
}

export function setAlbumShelves(library, albumId, ids) {
  const definitions = library.shelves ?? shelves;
  if (!library.albums.some(album => album.id === albumId)) throw new Error('This album is no longer on your shelf.');
  if (!Array.isArray(ids) || ids.some(id => !definitions.some(shelf => shelf.id === id && !isSystemShelf(id)))) throw new Error('One of these shelves no longer exists. Please try again.');
  return { ...library, collection: { ...library.collection, [albumId]: { ...library.collection[albumId], shelfIds: [...new Set(ids)] } } };
}

// Add existing records by ID: this creates memberships, never album copies.
export function addAlbumsToShelf(library, shelfId, albumIds) {
  const definitions = library.shelves ?? shelves;
  if (shelfId === 'all' || !definitions.some(shelf => shelf.id === shelfId)) throw new Error('Choose a shelf to add these albums to.');
  if (!Array.isArray(albumIds) || !albumIds.length) throw new Error('Choose at least one album.');
  const ids = [...new Set(albumIds)];
  const records = new Map(library.albums.map(album => [album.id, album]));
  if (ids.some(id => !records.has(id))) throw new Error('One of these albums is no longer in your library. Please choose again.');
  const collection = { ...library.collection };
  let changed = false;
  for (const id of ids) {
    const entry = collection[id] || {};
    if (shelfId === 'favourites') {
      if (entry.favourite === true) continue;
      collection[id] = { ...entry, favourite: true };
    } else {
      const memberships = shelfIdsForAlbum(collection, records.get(id), definitions);
      if (memberships.includes(shelfId)) continue;
      collection[id] = { ...entry, shelfIds: [...memberships, shelfId] };
    }
    changed = true;
  }
  return changed ? { ...library, collection } : library;
}
