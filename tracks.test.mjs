import test from 'node:test';
import assert from 'node:assert/strict';
import { editionsURL, tracksURL, releaseEditions, releaseTracks, formatDuration } from './tracks.js';
import { albums, readLibrary, writeLibrary, releaseGroupForAlbum, artworkForAlbum } from './model.js';

const group = '6e335887-60ba-38f0-95af-fae7774336bf';
const standard = '11111111-1111-1111-1111-111111111111';
const deluxe = '22222222-2222-2222-2222-222222222222';

test('track requests use official release editions and recording details with validated IDs', () => {
  const editions = new URL(editionsURL(group));
  assert.equal(editions.searchParams.get('release-group'), group);
  assert.equal(editions.searchParams.get('status'), 'official');
  assert.equal(editions.searchParams.get('inc'), 'media');
  const tracks = new URL(tracksURL(standard));
  assert.equal(tracks.pathname, `/ws/2/release/${standard}`);
  assert.equal(tracks.searchParams.get('inc'), 'recordings');
  assert.throws(() => editionsURL('../bad'), /matching album/);
  assert.throws(() => tracksURL('javascript:alert(1)'), /edition/);
});

test('edition choices prefer shorter standard editions and keep source data intact', () => {
  const data = { releases: [
    { id: deluxe, title: 'Album (Deluxe)', status: 'Official', date: '2010', country: 'GB', media: [{ format: 'CD', 'track-count': 20 }] },
    { id: standard, title: '앨범 & Album', status: 'Official', date: '2007-10-10', media: [{ format: 'Digital Media', 'track-count': 10 }] },
    { id: standard, title: 'Duplicate', status: 'Official', media: [] },
    { id: '33333333-3333-3333-3333-333333333333', title: 'Bootleg', status: 'Bootleg', media: [] },
    null,
  ] };
  const snapshot = JSON.stringify(data);
  const choices = releaseEditions(data);
  assert.deepEqual(choices.map(edition => edition.id), [standard, deluxe]);
  assert.match(choices[0].label, /앨범 & Album · 2007 · Digital Media · 10 tracks/);
  assert.equal(JSON.stringify(data), snapshot);
  assert.deepEqual(releaseEditions({ releases: [] }), []);
  assert.throws(() => releaseEditions({}), /could not be read/);
});

test('multi-disc tracks keep track order, printed numbers, titles and duration fallbacks', () => {
  const data = { id: standard, media: [
    { position: 2, title: 'Bonus disc', tracks: [{ position: 1, number: 'B1', title: 'Bonus', length: null, recording: { title: 'Recording title', length: 91000 } }] },
    { position: 1, tracks: [
      { position: 2, number: '2', title: '별 & Stars', length: 61500 },
      { position: 1, number: '1', recording: { title: 'Intro', length: 30000 } },
    ] },
  ] };
  const snapshot = JSON.stringify(data);
  const parsed = releaseTracks(data);
  assert.equal(parsed.count, 3);
  assert.deepEqual(parsed.discs.map(disc => disc.position), [1, 2]);
  assert.equal(parsed.discs[0].tracks[0].title, 'Intro');
  assert.equal(parsed.discs[0].tracks[1].title, '별 & Stars');
  assert.equal(parsed.discs[1].tracks[0].number, 'B1');
  assert.equal(parsed.discs[1].tracks[0].title, 'Bonus');
  assert.equal(parsed.discs[1].tracks[0].length, 91000);
  assert.equal(parsed.length, 182500);
  assert.equal(JSON.stringify(data), snapshot);
});

test('missing tracks/durations never become invented durations or crash the list', () => {
  const parsed = releaseTracks({ id: standard, media: [{ position: 1, tracks: [null, { position: 1, number: '1', title: '<Song>', length: -1 }, { title: '', length: 0 }] }] });
  assert.equal(parsed.count, 2);
  assert.equal(parsed.discs[0].tracks[0].length, null);
  assert.equal(parsed.discs[0].tracks[1].title, 'Untitled track');
  assert.equal(parsed.length, null);
  assert.equal(formatDuration(null), '—');
  assert.equal(formatDuration(NaN), '—');
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(185000), '3:05');
  assert.equal(releaseTracks({ id: standard, media: [] }).count, 0);
  assert.throws(() => releaseTracks({ id: standard }), /could not be read/);
});

test('album and edition matches survive refresh separately from artwork and preserve notes', () => {
  const entry = { rating: 3.5, note: 'Keep this', favourite: false, artworkMBID: null, releaseGroupMBID: group, trackReleaseMBID: standard };
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  writeLibrary(storage, { albums: [...albums], collection: { [albums[0].id]: entry } });
  const restored = readLibrary(storage);
  assert.deepEqual(restored.collection[albums[0].id], entry);
  assert.equal(releaseGroupForAlbum(restored.collection, albums[0]), group);
  assert.equal(artworkForAlbum(restored.collection, albums[0]), null);
  assert.equal(releaseGroupForAlbum({ [albums[0].id]: { artworkMBID: group } }, albums[0]), group);
  assert.equal(releaseGroupForAlbum({}, albums[0]), null);
});
