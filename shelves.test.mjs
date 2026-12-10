import test from 'node:test';
import assert from 'node:assert/strict';
import { shelves, normaliseShelves, validateShelfName, addShelf, renameShelf, updateShelf, removeShelf, setAlbumShelves, shelfIdsForAlbum, addAlbumsToShelf, MAX_SHELF_DESCRIPTION } from './shelves.js';
import { shelfIcons, normaliseShelfIcon, shelfIconMarkup } from './shelf-icons.js';
import { albums, LIBRARY_STORAGE_KEY, readLibrary, writeLibrary, recordsForShelf, createAlbum, removeAlbum, restoreAlbum } from './model.js';

function storageWith(value) {
  const memory = new Map(value ? [[LIBRARY_STORAGE_KEY, JSON.stringify(value)]] : []);
  return { getItem: key => memory.get(key) ?? null, setItem: (key, data) => memory.set(key, data), removeItem: key => memory.delete(key) };
}
const initial = () => ({ albums: [...albums], collection: {}, shelves: normaliseShelves() });

test('shelf names are trimmed, bounded, and unique across custom and built-in views', () => {
  assert.equal(validateShelfName('  Albums   to revisit  ', shelves), 'Albums to revisit');
  for (const name of ['', '   ', 'x'.repeat(41), 'ALL RECORDS', ' On   repeat ', 'Ｆａｖｏｕｒｉｔｅｓ']) assert.throws(() => validateShelfName(name, shelves));
  assert.equal(validateShelfName('On repeat', shelves, 'on-repeat'), 'On repeat');
  assert.throws(() => addShelf(initial(), 'Shelf', 'all'));
});

test('one album can belong to multiple shelves while shelf queries share the same record', () => {
  const before = initial();
  let next = addShelf(before, 'Studying', 'shelf-study');
  next = addShelf(next, 'Nostalgic', 'shelf-nostalgia');
  next = setAlbumShelves(next, albums[0].id, ['on-repeat', 'shelf-study', 'shelf-nostalgia', 'shelf-study']);
  assert.deepEqual(shelfIdsForAlbum(next.collection, albums[0], next.shelves), ['on-repeat', 'shelf-study', 'shelf-nostalgia']);
  for (const id of ['on-repeat', 'shelf-study', 'shelf-nostalgia']) assert.equal(recordsForShelf(id, next.collection, next.albums, next.shelves)[0], albums[0]);
  assert.equal(before.shelves.length, shelves.length);
  assert.deepEqual(before.collection, {});
  assert.equal(next.albums.length, before.albums.length);
});

test('renaming keeps shelf IDs and memberships stable without changing annotations', () => {
  let library = addShelf(initial(), 'Study', 'shelf-study');
  library.collection[albums[0].id] = { rating: 4.5, note: 'Keep this note', favourite: true, tags: ['Jazz'] };
  library = setAlbumShelves(library, albums[0].id, ['shelf-study']);
  const snapshot = JSON.stringify(library.collection);
  const renamed = renameShelf(library, 'shelf-study', 'Late study');
  assert.equal(renamed.shelves.find(shelf => shelf.id === 'shelf-study').name, 'Late study');
  assert.equal(JSON.stringify(renamed.collection), snapshot);
  assert.equal(recordsForShelf('shelf-study', renamed.collection, renamed.albums, renamed.shelves).length, 1);
  assert.throws(() => renameShelf(library, 'shelf-study', 'On repeat'), /already exists/);
  for (const id of ['all', 'favourites']) {
    assert.throws(() => renameShelf(library, id, 'New'), /built-in/);
    assert.throws(() => removeShelf(library, id), /built-in/);
  }
});

test('deleting a shelf keeps albums, annotations, and memberships in other shelves', () => {
  let library = addShelf(initial(), 'Study', 'shelf-study');
  library = setAlbumShelves(library, albums[0].id, ['shelf-study', 'on-repeat']);
  library.collection[albums[0].id] = { ...library.collection[albums[0].id], rating: 3.5, note: 'Still here', favourite: true, tags: ['Warm'] };
  const deleted = removeShelf(library, 'shelf-study');
  assert.equal(deleted.albums, library.albums);
  assert.deepEqual(shelfIdsForAlbum(deleted.collection, albums[0], deleted.shelves), ['on-repeat']);
  assert.equal(deleted.collection[albums[0].id].note, 'Still here');
  assert.equal(deleted.collection[albums[0].id].rating, 3.5);
  assert.deepEqual(deleted.collection[albums[0].id].tags, ['Warm']);
  assert.equal(recordsForShelf('favourites', deleted.collection, deleted.albums, deleted.shelves).length, 1);
});

test('shelf definitions and membership changes survive refresh, including explicitly empty selections', () => {
  const storage = storageWith();
  let library = addShelf(initial(), 'Study <3', 'shelf-study');
  library = setAlbumShelves(library, albums[0].id, []);
  library = setAlbumShelves(library, albums[1].id, ['shelf-study']);
  writeLibrary(storage, library);
  const restored = readLibrary(storage);
  assert.equal(restored.shelves.at(-1).name, 'Study <3');
  assert.deepEqual(shelfIdsForAlbum(restored.collection, restored.albums[0], restored.shelves), []);
  assert.equal(recordsForShelf('shelf-study', restored.collection, restored.albums, restored.shelves).length, 1);
});

test('old libraries retain starter shelves, while deleting every editable shelf stays deleted', () => {
  const storage = storageWith({ version: 2, albums: [], hiddenStarterIds: [], collection: { [albums[0].id]: { rating: 4.5, note: 'Old note' } } });
  let library = readLibrary(storage);
  assert.deepEqual(library.shelves, shelves);
  assert.deepEqual(shelfIdsForAlbum(library.collection, library.albums[0], library.shelves), ['on-repeat']);
  for (const shelf of shelves.slice(2)) library = removeShelf(library, shelf.id);
  writeLibrary(storage, library);
  library = readLibrary(storage);
  assert.deepEqual(library.shelves.map(shelf => shelf.id), ['all', 'favourites']);
  assert.equal(library.collection[albums[0].id].note, 'Old note');
  assert.deepEqual(shelfIdsForAlbum(library.collection, library.albums[0], library.shelves), []);
});

test('adding/removing/undoing an album preserves custom shelves and prunes obsolete memberships', () => {
  const storage = storageWith();
  let library = addShelf(initial(), 'Study', 'shelf-study');
  const album = createAlbum({ title: 'New', artist: 'Artist' }, 'custom-shelf-test');
  library = setAlbumShelves({ ...library, albums: [...library.albums, album] }, album.id, ['shelf-study']);
  const removed = removeAlbum(library, album.id);
  library = removeShelf(removed.library, 'shelf-study');
  library = restoreAlbum(library, removed.removed);
  writeLibrary(storage, library);
  const restored = readLibrary(storage);
  assert.equal(restored.shelves.some(shelf => shelf.id === 'shelf-study'), false);
  assert.deepEqual(shelfIdsForAlbum(restored.collection, restored.albums.at(-1), restored.shelves), []);
  assert.deepEqual(restored.collection[album.id].shelfIds, []);
  assert.equal(restored.albums.length, albums.length + 1);
});

test('malformed saved shelves cannot replace system views or inject icons; unknown memberships are discarded', () => {
  const definitions = normaliseShelves([
    { id: 'all', name: 'Hijacked' },
    { id: 'shelf-good', name: 'Good', icon: '<img>' },
    { id: 'shelf-copy', name: 'GOOD' }, { id: '<script>', name: 'Bad' }, null,
  ]);
  assert.equal(definitions[0].name, 'All records');
  assert.deepEqual(definitions.at(-1), { id: 'shelf-good', name: 'Good', icon: 'shelf', description: '', cover: 'horizon' });
  assert.equal(definitions.length, 3);
  assert.throws(() => setAlbumShelves(initial(), albums[0].id, ['all']), /no longer exists/);
  assert.throws(() => setAlbumShelves(initial(), albums[0].id, ['shelf-unknown']), /no longer exists/);
});

test('a failed storage write leaves the saved shelf and memberships intact', () => {
  const storage = storageWith();
  const library = setAlbumShelves(addShelf(initial(), 'Study', 'shelf-study'), albums[0].id, ['shelf-study']);
  writeLibrary(storage, library);
  const before = storage.getItem(LIBRARY_STORAGE_KEY);
  assert.throws(() => writeLibrary({ ...storage, setItem() { throw new Error('Storage full'); } }, removeShelf(library, 'shelf-study')), /Storage full/);
  assert.equal(storage.getItem(LIBRARY_STORAGE_KEY), before);
});

test('adding multiple existing albums creates memberships without copies or lost annotations', () => {
  const library = addShelf(initial(), 'Synthpop', 'shelf-synthpop');
  library.collection[albums[0].id] = { rating: 4.5, note: 'Keep this', tags: ['Warm'], favourite: true };
  const before = JSON.stringify(library);
  const next = addAlbumsToShelf(library, 'shelf-synthpop', [albums[0].id, albums[1].id]);
  assert.equal(next.albums, library.albums);
  assert.equal(next.albums.length, albums.length);
  assert.deepEqual(shelfIdsForAlbum(next.collection, albums[0], next.shelves), ['on-repeat', 'shelf-synthpop']);
  assert.deepEqual(shelfIdsForAlbum(next.collection, albums[1], next.shelves), ['late-night', 'shelf-synthpop']);
  assert.equal(next.collection[albums[0].id].note, 'Keep this');
  assert.equal(next.collection[albums[0].id].rating, 4.5);
  assert.deepEqual(next.collection[albums[0].id].tags, ['Warm']);
  assert.equal(JSON.stringify(library), before);
});

test('batch additions are idempotent and repeated album IDs never duplicate memberships', () => {
  let library = addShelf(initial(), 'Study', 'shelf-study');
  library = addAlbumsToShelf(library, 'shelf-study', [albums[0].id, albums[0].id]);
  assert.deepEqual(shelfIdsForAlbum(library.collection, albums[0], library.shelves), ['on-repeat', 'shelf-study']);
  assert.equal(addAlbumsToShelf(library, 'shelf-study', [albums[0].id]), library);
  const storage = storageWith();
  writeLibrary(storage, library);
  const restored = readLibrary(storage);
  assert.equal(recordsForShelf('shelf-study', restored.collection, restored.albums, restored.shelves).length, 1);
});

test('batch additions validate the entire selection before any album changes', () => {
  const library = addShelf(initial(), 'Study', 'shelf-study');
  const before = JSON.stringify(library);
  for (const destination of ['all', 'shelf-missing']) assert.throws(() => addAlbumsToShelf(library, destination, [albums[0].id]), /Choose a shelf/);
  assert.throws(() => addAlbumsToShelf(library, 'shelf-study', []), /at least one/);
  assert.throws(() => addAlbumsToShelf(library, 'shelf-study', [albums[0].id, 'custom-missing']), /no longer/);
  assert.equal(JSON.stringify(library), before);
});

test('existing albums can be added to Favourites without changing other memberships', () => {
  const library = initial();
  const next = addAlbumsToShelf(library, 'favourites', [albums[0].id, albums[1].id]);
  assert.equal(next.collection[albums[0].id].favourite, true);
  assert.deepEqual(shelfIdsForAlbum(next.collection, albums[0], next.shelves), ['on-repeat']);
  assert.equal(recordsForShelf('favourites', next.collection, next.albums, next.shelves).length, 2);
  assert.equal(addAlbumsToShelf(next, 'favourites', [albums[0].id, albums[1].id]), next);
});

test('a newly found album can be saved directly to the originating shelf with its metadata', () => {
  const library = addShelf(initial(), 'Synthpop', 'shelf-synthpop');
  const album = createAlbum({ title: 'New discovery', artist: 'Artist', addedAt: '2026-12-10T07:15:30.123Z', tags: 'Dreamy' }, 'custom-direct');
  const next = addAlbumsToShelf({ ...library, albums: [...library.albums, album] }, 'shelf-synthpop', [album.id]);
  const storage = storageWith();
  writeLibrary(storage, next);
  const restored = readLibrary(storage);
  assert.equal(recordsForShelf('shelf-synthpop', restored.collection, restored.albums, restored.shelves)[0].id, album.id);
  assert.equal(restored.albums.at(-1).addedAt, album.addedAt);
  assert.deepEqual(restored.albums.at(-1).tags, ['Dreamy']);
});

test('a failed batch save leaves the stored library unchanged', () => {
  const storage = storageWith();
  const library = addShelf(initial(), 'Study', 'shelf-study');
  writeLibrary(storage, library);
  const before = storage.getItem(LIBRARY_STORAGE_KEY);
  const next = addAlbumsToShelf(library, 'shelf-study', [albums[0].id, albums[1].id]);
  assert.throws(() => writeLibrary({ ...storage, setItem() { throw new Error('Storage full'); } }, next), /Storage full/);
  assert.equal(storage.getItem(LIBRARY_STORAGE_KEY), before);
  assert.equal(recordsForShelf('shelf-study', library.collection, library.albums, library.shelves).length, 0);
});

test('shelf personality survives saving, renaming, and unrelated album edits', () => {
  const storage = storageWith();
  const description = 'Quiet records.\n\nA longer story with <tags> & personal thoughts.\n' + 'More memories. '.repeat(100);
  const library = addShelf(initial(), '🌙 Night music', 'shelf-night', { icon: 'moon', description });
  const before = JSON.stringify(library);
  let next = updateShelf(library, 'shelf-night', { icon: 'rain', description: description + 'One last line.' });
  next = renameShelf(next, 'shelf-night', 'Rainy nights');
  next = setAlbumShelves(next, albums[0].id, ['shelf-night', 'on-repeat']);
  writeLibrary(storage, next);
  const restored = readLibrary(storage);
  assert.deepEqual(restored.shelves.at(-1), { id: 'shelf-night', name: 'Rainy nights', icon: 'rain', description: description + 'One last line.', cover: 'night' });
  assert.deepEqual(shelfIdsForAlbum(restored.collection, restored.albums[0], restored.shelves), ['shelf-night', 'on-repeat']);
  assert.equal(JSON.stringify(library), before);
  const cleared = updateShelf(restored, 'shelf-night', { description: '' });
  assert.equal(cleared.shelves.at(-1).description, '');
  assert.equal(cleared.shelves.at(-1).icon, 'rain');
});

test('old shelf symbols migrate and damaged personality fields retain their shelf', () => {
  const definitions = normaliseShelves([
    { id: 'late-night', name: 'Night', icon: '☾' },
    { id: 'to-explore', name: 'Discoveries' },
    { id: 'shelf-old', name: 'Old', icon: '▤' },
    { id: 'shelf-reserved', name: 'Reserved symbol', icon: '▦' },
    { id: 'shelf-bad', name: 'Damaged', icon: '__proto__', description: {} },
    { id: 'shelf-long', name: 'Long', icon: 'journal', description: 'a'.repeat(MAX_SHELF_DESCRIPTION + 5) },
  ]);
  assert.equal(definitions.find(shelf => shelf.id === 'late-night').icon, 'moon');
  assert.equal(normaliseShelfIcon(definitions.find(shelf => shelf.id === 'to-explore').icon), 'explore');
  assert.equal(definitions.find(shelf => shelf.id === 'shelf-old').icon, 'shelf');
  assert.equal(definitions.find(shelf => shelf.id === 'shelf-reserved').icon, 'shelf');
  assert.deepEqual(definitions.find(shelf => shelf.id === 'shelf-bad'), { id: 'shelf-bad', name: 'Damaged', icon: 'shelf', description: '', cover: 'horizon' });
  assert.equal(definitions.at(-1).description.length, MAX_SHELF_DESCRIPTION);
  assert.equal(definitions.find(shelf => shelf.id === 'late-night').description, '');
});

test('personality validation is atomic and built-in views cannot be edited', () => {
  const library = addShelf(initial(), 'Study', 'shelf-study');
  const snapshot = JSON.stringify(library);
  for (const details of [{ icon: '<img onerror=alert(1)>' }, { icon: 'toString' }, { description: 'x'.repeat(MAX_SHELF_DESCRIPTION + 1) }, { description: null }]) {
    assert.throws(() => updateShelf(library, 'shelf-study', details));
    assert.throws(() => addShelf(library, 'Invalid', 'shelf-invalid', details));
  }
  for (const id of ['all', 'favourites']) assert.throws(() => updateShelf(library, id, { description: 'No' }), /built-in/);
  assert.throws(() => updateShelf(library, 'shelf-missing', { icon: 'star' }), /no longer/);
  assert.equal(JSON.stringify(library), snapshot);
  assert.equal(updateShelf(library, 'shelf-study', { description: '  One\r\n\r\nTwo  ' }).shelves.at(-1).description, 'One\n\nTwo');
});

test('all twelve choices persist and icon rendering never includes untrusted markup', () => {
  assert.equal(shelfIcons.length, 12);
  for (const icon of shelfIcons) {
    const library = addShelf(initial(), `My ${icon.label}`, 'shelf-choice', { icon: icon.id });
    const storage = storageWith();
    writeLibrary(storage, library);
    assert.equal(readLibrary(storage).shelves.at(-1).icon, icon.id);
    assert.match(shelfIconMarkup(icon.id), /^<svg /);
  }
  for (const icon of ['<img src=x onerror=alert(1)>', '__proto__', 'constructor']) {
    assert.equal(shelfIconMarkup(icon), shelfIconMarkup('shelf'));
  }
});

test('failed personality save preserves the previous stored description and icon', () => {
  const storage = storageWith();
  const library = addShelf(initial(), 'Study', 'shelf-study', { icon: 'coffee', description: 'Original' });
  writeLibrary(storage, library);
  const next = updateShelf(library, 'shelf-study', { icon: 'sun', description: 'Changed' });
  assert.throws(() => writeLibrary({ ...storage, setItem() { throw new Error('Storage full'); } }, next), /Storage full/);
  assert.equal(readLibrary(storage).shelves.at(-1).description, 'Original');
  assert.equal(readLibrary(storage).shelves.at(-1).icon, 'coffee');
});
