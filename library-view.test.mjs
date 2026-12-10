import test from 'node:test';
import assert from 'node:assert/strict';
import { selectLibraryView, availableTags } from './library-view.js';
import { normaliseShelves } from './shelves.js';

const albums = [
  { id: 'old', title: 'Record 10', artist: 'Zulu', type: 'album', shelves: ['on-repeat'], tags: ['Warm'], addedAt: '2025-01-01T00:00:00.000Z' },
  { id: 'new', title: 'Record 2', artist: 'Alpha', type: 'album', shelves: ['on-repeat'], tags: ['warm', 'Jazz'], addedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'unknown', title: 'Other', artist: 'Beta', type: 'album', shelves: ['late-night'], tags: ['Jazz'] },
  { id: 'unrated', title: 'Unrated', artist: 'Alpha', type: 'album', shelves: ['on-repeat'], tags: [] },
];
const collection = { old: { rating: 4, favourite: true }, new: { rating: 4.5 }, unknown: { rating: 0.5 }, unrated: { rating: 0 } };
const library = () => ({ albums, collection, shelves: normaliseShelves() });
const ids = view => view.matches.map(album => album.id);

test('search, shelf, type, rating and tag filters combine without changing shelf totals', () => {
  const result = selectLibraryView({ ...library(), shelf: 'on-repeat', type: 'album', search: 'ALPHA', tag: 'WARM', rating: '4.5' });
  assert.deepEqual(ids(result), ['new']);
  assert.equal(result.total, 3);
  assert.equal(result.filtered, true);
  assert.deepEqual(ids(selectLibraryView({ ...library(), shelf: 'favourites' })), ['old']);
  assert.equal(selectLibraryView({ ...library(), type: 'playlist' }).matches.length, 0);
});

test('half-star minimums and unrated are separate, including albums with no annotation', () => {
  assert.deepEqual(ids(selectLibraryView({ ...library(), rating: '4.5' })), ['new']);
  assert.equal(selectLibraryView({ ...library(), rating: '0.5' }).matches.length, 3);
  const missing = { ...library(), collection: { ...collection, unrated: undefined } };
  assert.deepEqual(ids(selectLibraryView({ ...missing, rating: 'unrated' })), ['unrated']);
  assert.equal(selectLibraryView({ ...library(), rating: '5' }).matches.length, 0);
});

test('sorts dates newest first with unknown dates last, title naturally, and artist with title ties', () => {
  assert.deepEqual(ids(selectLibraryView(library())), ['new', 'old', 'unknown', 'unrated']);
  assert.deepEqual(ids(selectLibraryView({ ...library(), sort: 'title' })), ['unknown', 'new', 'old', 'unrated']);
  assert.deepEqual(ids(selectLibraryView({ ...library(), sort: 'artist' })), ['new', 'unrated', 'unknown', 'old']);
});

test('rating sorts keep unrated albums last in both directions', () => {
  assert.deepEqual(ids(selectLibraryView({ ...library(), sort: 'rating-desc' })), ['new', 'old', 'unknown', 'unrated']);
  assert.deepEqual(ids(selectLibraryView({ ...library(), sort: 'rating-asc' })), ['unknown', 'old', 'new', 'unrated']);
});

test('tag options use current personal overrides and group equivalent spellings', () => {
  const entries = { ...collection, unknown: { tags: ['Dreamy', 'ＷＡＲＭ'] }, old: { tags: [] } };
  assert.deepEqual(availableTags(albums, entries), ['Dreamy', 'Jazz', 'warm']);
  assert.deepEqual(ids(selectLibraryView({ ...library(), collection: entries, tag: 'warm' })), ['new', 'unknown']);
  assert.deepEqual(ids(selectLibraryView({ ...library(), collection: entries, tag: 'Jazz' })), ['new']);
});

test('the view preserves source order, annotations, and record identity; sorting is not a filter', () => {
  const original = JSON.stringify(library());
  const result = selectLibraryView({ ...library(), sort: 'title', search: '  ' });
  assert.equal(result.filtered, false);
  assert.equal(result.matches.find(album => album.id === 'new'), albums[1]);
  assert.equal(JSON.stringify(library()), original);
  assert.deepEqual(ids(selectLibraryView({ ...library(), shelf: 'nonexistent' })), []);
});
