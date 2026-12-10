import { recordsForShelf, tagsForAlbum, personalEntry } from './model.js';

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
const tagKey = value => value.normalize('NFKC').trim().toLowerCase();

export function availableTags(albums, collection) {
  const tags = new Map();
  for (const album of albums) {
    for (const tag of tagsForAlbum(collection, album)) {
      if (!tags.has(tagKey(tag))) tags.set(tagKey(tag), tag);
    }
  }
  return [...tags.values()].sort(collator.compare);
}

// Derive the visible records; filtering and sorting never change saved albums.
export function selectLibraryView({ albums, collection, shelves, shelf = 'all', type = 'all', search = '', rating = 'all', tag = '', sort = 'recent' }) {
  const records = recordsForShelf(shelf, collection, albums, shelves);
  const query = search.trim().toLowerCase();
  const filtered = Boolean(query || type !== 'all' || rating !== 'all' || tag);
  const matches = records.filter(album => {
    const tags = tagsForAlbum(collection, album);
    const score = personalEntry(collection, album.id).rating || 0;
    return (type === 'all' || album.type === type) &&
      `${album.title} ${album.artist} ${tags.join(' ')}`.toLowerCase().includes(query) &&
      (rating === 'all' || (rating === 'unrated' ? score === 0 : score >= Number(rating))) &&
      (!tag || tags.some(value => tagKey(value) === tagKey(tag)));
  });
  const byTitle = (a, b) => collator.compare(a.title, b.title) || collator.compare(a.artist, b.artist);
  matches.sort((a, b) => {
    if (sort === 'title') return byTitle(a, b);
    if (sort === 'artist') return collator.compare(a.artist, b.artist) || byTitle(a, b);
    if (sort === 'rating-desc' || sort === 'rating-asc') {
      const left = personalEntry(collection, a.id).rating || 0;
      const right = personalEntry(collection, b.id).rating || 0;
      // Unrated is missing information, and always comes after rated albums.
      if (!left || !right) return Number(!left) - Number(!right) || byTitle(a, b);
      return (sort === 'rating-asc' ? left - right : right - left) || byTitle(a, b);
    }
    const left = Date.parse(a.addedAt);
    const right = Date.parse(b.addedAt);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return Number(!Number.isFinite(left)) - Number(!Number.isFinite(right));
    return right - left;
  });
  return { matches, total: records.length, filtered };
}
