import { shelves, normaliseShelves, isShelfId, shelfIdsForAlbum, pruneMemberships } from './shelves.js';
export { shelves } from './shelves.js';

// DATA: stable album information. IDs let us connect a record to your personal notes.
export const albums = [
  { id: 'in-rainbows', title: 'In Rainbows', artist: 'Radiohead', year: 2007, genre: 'Art rock', cover: 'rainbows', shelves: ['on-repeat'], type: 'album' },
  { id: 'modal-soul', title: 'Modal Soul', artist: 'Nujabes', year: 2005, genre: 'Jazz hip-hop', cover: 'modal', shelves: ['late-night'], type: 'album' },
  { id: 'blonde', title: 'Blonde', artist: 'Frank Ocean', year: 2016, genre: 'Alternative R&B', cover: 'blonde', shelves: ['late-night'], type: 'album' },
  { id: 'bewitched', title: 'Bewitched', artist: 'Laufey', year: 2023, genre: 'Jazz pop', cover: 'bewitched', shelves: ['on-repeat'], type: 'album' },
  { id: 'random-access-memories', title: 'Random Access Memories', artist: 'Daft Punk', year: 2013, genre: 'Electronic', cover: 'memories', shelves: ['on-repeat'], type: 'album' },
  { id: 'oncle-jazz', title: 'Oncle Jazz', artist: 'Men I Trust', year: 2019, genre: 'Indie pop', cover: 'oncle', shelves: ['to-explore'], type: 'album' },
];

export const STORAGE_KEY = 'side-a.collection.v1';
export const ALBUMS_STORAGE_KEY = 'side-a.albums.v1';
export const LIBRARY_STORAGE_KEY = 'side-a.library.v2';

export function normaliseAddedAt(value) {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  // Only accept canonical UTC timestamps written by the app.
  return Number.isFinite(date.getTime()) && date.toISOString() === value ? value : null;
}

export function isRating(value) {
  return typeof value === 'number' && value >= 0 && value <= 5 && Number.isInteger(value * 2);
}

export function parseTags(value = []) {
  const parts = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(parts) || parts.some(tag => typeof tag !== 'string')) throw new Error('Enter tags separated by commas.');
  const unique = new Map();
  for (const part of parts) {
    const tag = part.trim();
    if (!tag) continue;
    if (tag.length > 32) throw new Error('Keep each tag within 32 characters.');
    if (!unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag);
  }
  if (unique.size > 8) throw new Error('Use up to 8 tags for each album.');
  return [...unique.values()];
}

export function isArtworkId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function tagsForAlbum(collection, album) {
  return personalEntry(collection, album.id).tags ?? album.tags ?? (album.genre === 'Your collection' ? [] : [album.genre]);
}

export function artworkForAlbum(collection, album) {
  const entry = personalEntry(collection, album.id);
  return Object.hasOwn(entry, 'artworkMBID') ? entry.artworkMBID : album.artworkMBID ?? null;
}

export function releaseGroupForAlbum(collection, album) {
  const entry = personalEntry(collection, album.id);
  return isArtworkId(entry.releaseGroupMBID) ? entry.releaseGroupMBID
    : isArtworkId(album.releaseGroupMBID) ? album.releaseGroupMBID : artworkForAlbum(collection, album);
}

// A stable ID connects album details to ratings/notes, even when titles match.
export function createAlbum(input, id) {
  const invalid = (field, message) => { throw Object.assign(new Error(message), { field }); };
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const artist = typeof input.artist === 'string' ? input.artist.trim() : '';
  const link = typeof input.link === 'string' ? input.link.trim() : '';
  if (!title) invalid('title', 'Give this album a title.');
  if (title.length > 120) invalid('title', 'Keep the title within 120 characters.');
  if (!artist) invalid('artist', 'Who is the artist?');
  if (artist.length > 120) invalid('artist', 'Keep the artist name within 120 characters.');
  if (link) {
    if (link.length > 2048) invalid('link', 'Keep the listening link within 2,048 characters.');
    let url;
    try { url = new URL(link); } catch { invalid('link', 'Enter a full link, starting with https:// or http://.'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      invalid('link', 'Use an https:// or http:// listening link without login details.');
    }
  }
  if (typeof id !== 'string' || !/^custom-[a-z0-9-]{1,80}$/.test(id)) invalid('id', 'Invalid album ID.');
  let tags;
  try { tags = parseTags(input.tags); } catch (error) { invalid('tags', error.message); }
  const artworkMBID = isArtworkId(input.artworkMBID) ? input.artworkMBID.toLowerCase() : null;
  const releaseGroupMBID = isArtworkId(input.releaseGroupMBID) ? input.releaseGroupMBID.toLowerCase() : artworkMBID;
  const addedAt = normaliseAddedAt(input.addedAt);
  return { id, title, artist, link, tags, artworkMBID, releaseGroupMBID, addedAt, year: null, genre: 'Your collection', cover: 'personal', shelves: ['to-explore'], type: 'album' };
}

// Seed albums stay available; only albums you add are written to this key.
export function readAlbums(storage) {
  const records = [...albums];
  try {
    const saved = JSON.parse(storage.getItem(ALBUMS_STORAGE_KEY) || '[]');
    if (!Array.isArray(saved)) return records;
    const seen = new Set(records.map(album => album.id));
    for (const entry of saved) {
      try {
        if (!entry || seen.has(entry.id)) continue;
        const album = createAlbum(entry, entry.id);
        records.push(album);
        seen.add(album.id);
      } catch { /* Skip a damaged record, keeping the rest of the shelf. */ }
    }
  } catch { /* First visit, unavailable storage, or a damaged JSON value. */ }
  return records;
}

// Only accept the shape we understand, including when browser data is malformed.
export function readCollection(storage, records = albums) {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || '{}');
    const collection = {};
    for (const album of records) {
      const entry = saved?.[album.id];
      if (!entry || typeof entry !== 'object') continue;
      collection[album.id] = {
        rating: isRating(entry.rating) ? entry.rating : 0,
        note: typeof entry.note === 'string' ? entry.note.slice(0, 5000) : '',
        favourite: entry.favourite === true,
      };
      if (Object.hasOwn(entry, 'tags')) {
        try { collection[album.id].tags = parseTags(entry.tags); } catch { /* Keep the default tags. */ }
      }
      if (entry.artworkMBID === null || isArtworkId(entry.artworkMBID)) {
        collection[album.id].artworkMBID = entry.artworkMBID?.toLowerCase() ?? null;
      }
      for (const field of ['releaseGroupMBID', 'trackReleaseMBID']) {
        if (isArtworkId(entry[field])) collection[album.id][field] = entry[field].toLowerCase();
        else if (entry[field] === null) collection[album.id][field] = null;
      }
      if (Array.isArray(entry.shelfIds)) collection[album.id].shelfIds = [...new Set(entry.shelfIds.filter(isShelfId))];
    }
    return collection;
  } catch {
    return {};
  }
}

export function personalEntry(collection, id) {
  return collection[id] ?? { rating: 0, note: '', favourite: false };
}

export function recordsForShelf(shelf, collection, records = albums, definitions = shelves) {
  return records.filter(album => shelf === 'all' || (shelf === 'favourites'
    ? personalEntry(collection, album.id).favourite
    : shelfIdsForAlbum(collection, album, definitions).includes(shelf)));
}

// Version 2 stores the library together: one browser write commits an entire change.
// Old keys are read on upgrade so existing albums, notes and artwork survive.
export function readLibrary(storage) {
  try {
    const saved = JSON.parse(storage.getItem(LIBRARY_STORAGE_KEY));
    if (saved?.version === 2 && Array.isArray(saved.albums) && Array.isArray(saved.hiddenStarterIds)) {
      const legacyShape = { getItem: key => JSON.stringify(key === ALBUMS_STORAGE_KEY ? saved.albums : saved.collection ?? {}) };
      const hidden = new Set(saved.hiddenStarterIds);
      const records = readAlbums(legacyShape).filter(album => !hidden.has(album.id));
      const definitions = normaliseShelves(saved.shelves);
      return { albums: records, collection: pruneMemberships(readCollection(legacyShape, records), definitions), shelves: definitions };
    }
  } catch { /* Fall back to the previous format if storage is missing or damaged. */ }
  const records = readAlbums(storage);
  return { albums: records, collection: readCollection(storage, records), shelves: normaliseShelves() };
}

export function writeLibrary(storage, library) {
  const activeIds = new Set(library.albums.map(album => album.id));
  const definitions = normaliseShelves(library.shelves);
  storage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify({
    version: 2,
    albums: library.albums.filter(album => album.id.startsWith('custom-')),
    hiddenStarterIds: albums.filter(album => !activeIds.has(album.id)).map(album => album.id),
    collection: pruneMemberships(library.collection, definitions),
    shelves: definitions.filter(shelf => shelf.id !== 'all' && shelf.id !== 'favourites'),
  }));
  // The new value is already committed. Retire the superseded data when possible.
  try { storage.removeItem(STORAGE_KEY); storage.removeItem(ALBUMS_STORAGE_KEY); } catch { /* Some storage adapters only support get/set. */ }
}

export function removeAlbum(library, id) {
  const index = library.albums.findIndex(album => album.id === id);
  if (index === -1) throw new Error('This album is no longer on your shelf.');
  const removed = { album: library.albums[index], entry: library.collection[id], index };
  const collection = { ...library.collection };
  delete collection[id];
  return { library: { ...library, albums: library.albums.filter(album => album.id !== id), collection }, removed };
}

export function restoreAlbum(library, removed) {
  if (library.albums.some(album => album.id === removed.album.id)) return library;
  const records = [...library.albums];
  records.splice(Math.min(removed.index, records.length), 0, removed.album);
  const collection = { ...library.collection };
  if (removed.entry) collection[removed.album.id] = removed.entry;
  return { ...library, albums: records, collection };
}
