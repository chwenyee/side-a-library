import test from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { shelfCovers, defaultShelfCover, coverForShelf } from './shelf-covers.js';
import { addShelf, updateShelf, renameShelf, normaliseShelves, setAlbumShelves } from './shelves.js';
import { albums, readLibrary, writeLibrary, LIBRARY_STORAGE_KEY } from './model.js';

const initial = () => ({ albums: [...albums], collection: {}, shelves: normaliseShelves() });
const memoryStorage = () => {
  const memory = new Map();
  return { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
};

test('existing shelves receive covers without changing their names, descriptions or memberships', () => {
  const definitions = normaliseShelves([
    { id: 'late-night', name: 'Late-night listening', icon: 'moon', description: 'Keep this' },
    { id: 'shelf-synth', name: 'Synthpop', icon: 'shelf' },
    { id: 'shelf-study', name: 'Studying', icon: 'shelf' },
    { id: 'shelf-future', name: 'FUTURE Pickup', icon: 'shelf' },
  ]);
  assert.deepEqual(definitions.slice(2).map(shelf => shelf.cover), ['night', 'synth', 'study', 'horizon']);
  assert.equal(definitions[2].description, 'Keep this');
  for (const id of ['all', 'favourites']) assert.equal(defaultShelfCover({ id }), null);
  assert.equal(coverForShelf(definitions[0]), null);
});

test('each cover and explicit no-cover survive renaming, annotation edits and refresh', () => {
  for (const cover of [...shelfCovers.map(cover => cover.id), null]) {
    const storage = memoryStorage();
    let library = addShelf(initial(), 'My shelf', 'shelf-mine', { icon: 'coffee', description: 'A story', cover });
    library = renameShelf(library, 'shelf-mine', 'Night listening');
    library = setAlbumShelves(library, albums[0].id, ['shelf-mine']);
    writeLibrary(storage, library);
    const restored = readLibrary(storage);
    assert.equal(restored.shelves.at(-1).cover, cover);
    assert.equal(restored.shelves.at(-1).description, 'A story');
    assert.deepEqual(restored.collection[albums[0].id].shelfIds, ['shelf-mine']);
    assert.equal(coverForShelf(restored.shelves.at(-1))?.id ?? null, cover);
  }
});

test('damaged saved covers fall back locally, and updates reject unknown images atomically', () => {
  const library = addShelf(initial(), 'Studying', 'shelf-study');
  const before = JSON.stringify(library);
  for (const cover of ['https://example.com/image.jpg', '<img>', '__proto__', {}, 12]) {
    assert.throws(() => updateShelf(library, 'shelf-study', { cover }), /Choose a cover/);
    const restored = normaliseShelves([{ id: 'shelf-study', name: 'Studying', cover }]);
    assert.equal(restored.at(-1).cover, 'study');
  }
  assert.equal(JSON.stringify(library), before);
  assert.throws(() => updateShelf(library, 'all', { cover: 'night' }), /built-in/);
});

test('failed cover writes retain the saved choice and leave the draft independent', () => {
  const storage = memoryStorage();
  const library = addShelf(initial(), 'Night', 'shelf-night', { cover: 'night' });
  writeLibrary(storage, library);
  const before = storage.getItem(LIBRARY_STORAGE_KEY);
  const draft = updateShelf(library, 'shelf-night', { cover: null });
  assert.throws(() => writeLibrary({ ...storage, setItem() { throw new Error('Full'); } }, draft), /Full/);
  assert.equal(storage.getItem(LIBRARY_STORAGE_KEY), before);
  assert.equal(library.shelves.at(-1).cover, 'night');
  assert.equal(draft.shelves.at(-1).cover, null);
});

test('every bundled cover resolves to a real project asset', async () => {
  for (const cover of shelfCovers) {
    const info = await stat(new URL(cover.src, import.meta.url));
    assert.ok(info.isFile());
    assert.ok(info.size > 0);
  }
});
