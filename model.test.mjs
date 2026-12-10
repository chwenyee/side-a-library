import test from 'node:test';
import assert from 'node:assert/strict';
import { albums, STORAGE_KEY, ALBUMS_STORAGE_KEY, LIBRARY_STORAGE_KEY, createAlbum, readAlbums, readCollection, recordsForShelf, isRating, parseTags, tagsForAlbum, artworkForAlbum, normaliseAddedAt, readLibrary, writeLibrary, removeAlbum, restoreAlbum } from './model.js';
import { addedDateMarkup } from './view.js';

test('ratings, notes and favourites survive a storage round trip', () => {
  const entry = { rating: 4, note: 'A late-night favourite.\nKeep the ending. <3', favourite: true };
  const memory = new Map([[STORAGE_KEY, JSON.stringify({ [albums[0].id]: entry })]]);
  const restored = readCollection({ getItem: key => memory.get(key) });
  assert.deepEqual(restored[albums[0].id], entry);
  assert.deepEqual(recordsForShelf('favourites', restored).map(album => album.id), [albums[0].id]);
});

test('broken or unavailable storage does not prevent opening the collection', () => {
  for (const value of ['{broken', 'null', '[]', '42']) {
    assert.deepEqual(readCollection({ getItem: () => value }), {});
  }
  assert.deepEqual(readCollection({ getItem() { throw new Error('Storage blocked'); } }), {});
  assert.deepEqual(readCollection(undefined), {});
});

test('unexpected saved values are bounded and never treated as valid ratings', () => {
  const restored = readCollection({ getItem: () => JSON.stringify({
    [albums[0].id]: { rating: 100, note: 'x'.repeat(6000), favourite: 'true' },
    [albums[1].id]: { rating: 2.7, note: {}, favourite: false },
    unknownAlbum: { rating: 5 },
  }) });
  assert.equal(restored[albums[0].id].rating, 0);
  assert.equal(restored[albums[0].id].note.length, 5000);
  assert.equal(restored[albums[0].id].favourite, false);
  assert.equal(restored[albums[1].id].rating, 0);
  assert.equal(restored[albums[1].id].note, '');
  assert.equal(restored.unknownAlbum, undefined);
});

test('added albums restore with their own ratings/notes while starter notes stay intact', () => {
  const custom = createAlbum({ title: '  A new discovery  ', artist: '  Someone & Friends  ', link: ' https://example.com/listen?a=1&b=2 ' }, 'custom-example');
  const duplicateTitle = createAlbum({ title: custom.title, artist: custom.artist }, 'custom-another');
  const existing = { rating: 4, note: 'Keep my original note.', favourite: true };
  const added = { rating: 5, note: 'My new favourite. <3', favourite: true };
  const memory = new Map([
    [ALBUMS_STORAGE_KEY, JSON.stringify([custom, duplicateTitle])],
    [STORAGE_KEY, JSON.stringify({ [albums[0].id]: existing, [custom.id]: added })],
  ]);
  const storage = { getItem: key => memory.get(key) };
  const restored = readAlbums(storage);
  const collection = readCollection(storage, restored);
  assert.equal(restored.length, albums.length + 2);
  assert.equal(restored.at(-2).title, 'A new discovery');
  assert.equal(restored.at(-2).artist, 'Someone & Friends');
  assert.equal(restored.at(-2).link, 'https://example.com/listen?a=1&b=2');
  assert.equal(restored.at(-1).link, '');
  assert.deepEqual(collection[albums[0].id], existing);
  assert.deepEqual(collection[custom.id], added);
  assert.equal(collection[duplicateTitle.id], undefined);
  assert.ok(recordsForShelf('to-explore', collection, restored).some(album => album.id === custom.id));
  assert.deepEqual(recordsForShelf('favourites', collection, restored).map(album => album.id), [albums[0].id, custom.id]);
});

test('album validation requires real text and permits only ordinary web listening links', () => {
  const valid = { title: 'Album', artist: 'Artist' };
  for (const title of ['', '   ', 'x'.repeat(121)]) {
    assert.throws(() => createAlbum({ ...valid, title }, 'custom-test'), error => error.field === 'title');
  }
  for (const artist of ['', '\n\t', 'x'.repeat(121)]) {
    assert.throws(() => createAlbum({ ...valid, artist }, 'custom-test'), error => error.field === 'artist');
  }
  for (const link of ['spotify:album:123', 'javascript:alert(1)', 'data:text/html,test', '/relative', 'https://', 'https://user:password@example.com', 'https://example.com/' + 'a'.repeat(2048)]) {
    assert.throws(() => createAlbum({ ...valid, link }, 'custom-test'), error => error.field === 'link');
  }
  assert.equal(createAlbum({ ...valid, link: 'http://example.com' }, 'custom-test').link, 'http://example.com');
  assert.equal(createAlbum({ title: '<Album> "A" & B', artist: "Artist's name" }, 'custom-test').title, '<Album> "A" & B');
});

test('damaged album storage falls back to starters and skips invalid or duplicate records', () => {
  for (const value of ['{broken', 'null', '{}', '42']) {
    assert.deepEqual(readAlbums({ getItem: () => value }), albums);
  }
  assert.deepEqual(readAlbums(undefined), albums);
  const custom = createAlbum({ title: 'Valid album', artist: 'Artist' }, 'custom-valid');
  const records = readAlbums({ getItem: () => JSON.stringify([
    null, custom, custom,
    { ...custom, id: albums[0].id },
    { ...custom, id: 'custom-empty', title: ' ' },
    { ...custom, id: 'custom-script', link: 'javascript:alert(1)' },
    { ...custom, id: 'custom-<invalid>' },
  ]) });
  assert.equal(records.length, albums.length + 1);
  assert.deepEqual(records.at(-1), custom);
});

test('all half-star ratings survive saving; other fractional values are rejected', () => {
  for (let rating = 0; rating <= 5; rating += 0.5) {
    assert.equal(isRating(rating), true);
    const restored = readCollection({ getItem: () => JSON.stringify({ [albums[0].id]: { rating } }) });
    assert.equal(restored[albums[0].id].rating, rating);
  }
  for (const rating of [-0.5, 5.5, 1.2, 4.75, NaN, Infinity, '3.5', null]) assert.equal(isRating(rating), false);
});

test('editable tags are trimmed, deduplicated and can explicitly replace or clear defaults', () => {
  assert.deepEqual(parseTags(' Jazz, late night, jazz, , Nostalgic '), ['Jazz', 'late night', 'Nostalgic']);
  assert.deepEqual(parseTags(''), []);
  assert.throws(() => parseTags('x'.repeat(33)), /32 characters/);
  assert.throws(() => parseTags(Array.from({ length: 9 }, (_, index) => `tag${index}`)), /8 tags/);
  const saved = { [albums[0].id]: { rating: 3.5, note: 'Keep this note', tags: [] }, [albums[1].id]: { tags: ['Dreamy', 'Jazz'] } };
  const restored = readCollection({ getItem: () => JSON.stringify(saved) });
  assert.deepEqual(tagsForAlbum({}, albums[0]), ['Art rock']);
  assert.deepEqual(tagsForAlbum(restored, albums[0]), []);
  assert.deepEqual(tagsForAlbum(restored, albums[1]), ['Dreamy', 'Jazz']);
  assert.equal(restored[albums[0].id].note, 'Keep this note');
  assert.equal(restored[albums[0].id].rating, 3.5);
});

test('custom and starter album artwork selections persist and can be reverted to illustrations', () => {
  const id = 'c31a5e2b-0bf8-32e0-8aeb-ef4ba9973932';
  const album = createAlbum({ title: 'New', artist: 'Artist', tags: 'Jazz, Favourite', artworkMBID: id }, 'custom-art');
  const memory = new Map([[ALBUMS_STORAGE_KEY, JSON.stringify([album])], [STORAGE_KEY, JSON.stringify({
    [albums[0].id]: { artworkMBID: id, rating: 4.5 }, [album.id]: { artworkMBID: null },
  })]]);
  const storage = { getItem: key => memory.get(key) };
  const records = readAlbums(storage);
  const restored = readCollection(storage, records);
  assert.equal(artworkForAlbum({}, records.at(-1)), id);
  assert.equal(artworkForAlbum(restored, records.at(-1)), null);
  assert.equal(artworkForAlbum(restored, albums[0]), id);
  assert.deepEqual(tagsForAlbum(restored, records.at(-1)), ['Jazz', 'Favourite']);
  const malicious = readCollection({ getItem: () => JSON.stringify({ [albums[0].id]: { artworkMBID: 'javascript:alert(1)', tags: [false] } }) });
  assert.equal(artworkForAlbum(malicious, albums[0]), null);
  assert.deepEqual(tagsForAlbum(malicious, albums[0]), ['Art rock']);
});

function memoryStorage(entries = []) {
  const memory = new Map(entries);
  return { memory, getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
}

test('new addition timestamps survive refresh; older albums keep an unknown date', () => {
  const addedAt = '2026-12-10T07:15:30.123Z';
  const album = createAlbum({ title: 'New album', artist: 'Artist', addedAt }, 'custom-dated');
  const oldAlbum = createAlbum({ title: 'Older album', artist: 'Artist' }, 'custom-undated');
  const storage = memoryStorage();
  writeLibrary(storage, { albums: [...albums, oldAlbum, album], collection: { [album.id]: { rating: 3.5, note: 'Later edit' } } });
  const restored = readLibrary(storage);
  assert.equal(restored.albums.at(-1).addedAt, addedAt);
  assert.equal(restored.albums.at(-2).addedAt, null);
  assert.equal(restored.collection[album.id].note, 'Later edit');
  assert.match(addedDateMarkup(album, true), /datetime="2026-12-10T07:15:30.123Z"/);
  assert.match(addedDateMarkup(oldAlbum), /Added date unknown/);
  for (const invalid of ['not a date', '2026-02-30T00:00:00.000Z', 123, null]) assert.equal(normaliseAddedAt(invalid), null);
});

test('upgrading old storage preserves custom albums and all personal annotations', () => {
  const custom = createAlbum({ title: 'Existing custom', artist: 'Artist', tags: 'K-pop' }, 'custom-existing');
  const entry = { rating: 4.5, note: 'Keep me', favourite: true, tags: ['Dreamy'], artworkMBID: 'c31a5e2b-0bf8-32e0-8aeb-ef4ba9973932' };
  const storage = memoryStorage([[ALBUMS_STORAGE_KEY, JSON.stringify([custom])], [STORAGE_KEY, JSON.stringify({ [custom.id]: entry, [albums[0].id]: entry })]]);
  const upgraded = readLibrary(storage);
  assert.equal(upgraded.albums.length, albums.length + 1);
  assert.deepEqual(upgraded.collection[custom.id], entry);
  assert.deepEqual(upgraded.collection[albums[0].id], entry);
  writeLibrary(storage, upgraded);
  assert.ok(storage.memory.has(LIBRARY_STORAGE_KEY));
  assert.equal(storage.memory.has(STORAGE_KEY), false);
  assert.equal(storage.memory.has(ALBUMS_STORAGE_KEY), false);
  assert.deepEqual(readLibrary(storage), upgraded);
});

test('deleting custom or starter albums removes their annotations and survives refresh', () => {
  for (const isStarter of [false, true]) {
    const custom = createAlbum({ title: 'Test album', artist: 'Artist', addedAt: '2026-12-10T07:15:30.123Z' }, 'custom-delete');
    const id = isStarter ? albums[0].id : custom.id;
    const library = { albums: [...albums, custom], collection: { [id]: { rating: 4.5, favourite: true, note: 'Remove together', tags: ['Jazz'] }, [albums[1].id]: { rating: 2, note: 'Keep this' } } };
    const change = removeAlbum(library, id);
    assert.ok(library.albums.some(album => album.id === id));
    assert.equal(library.collection[id].note, 'Remove together');
    const storage = memoryStorage();
    writeLibrary(storage, change.library);
    const restored = readLibrary(storage);
    assert.equal(restored.albums.some(album => album.id === id), false);
    assert.equal(restored.collection[id], undefined);
    assert.equal(recordsForShelf('favourites', restored.collection, restored.albums).length, 0);
    assert.equal(restored.collection[albums[1].id].note, 'Keep this');
    restored.collection[albums[1].id].note = 'Updated after deletion';
    writeLibrary(storage, restored);
    assert.equal(readLibrary(storage).albums.some(album => album.id === id), false);
    assert.equal(JSON.parse(storage.getItem(LIBRARY_STORAGE_KEY)).collection[id], undefined);
  }
});

test('undo restores the original album/date/notes and preserves later edits to other albums', () => {
  const custom = createAlbum({ title: 'Test album', artist: 'Artist', addedAt: '2026-12-10T07:15:30.123Z' }, 'custom-undo');
  const entry = { rating: 0.5, note: 'Restore me', favourite: true };
  const before = { albums: [...albums, custom], collection: { [custom.id]: entry } };
  const change = removeAlbum(before, custom.id);
  change.library.collection[albums[0].id] = { rating: 3.5, note: 'New edit' };
  const undone = restoreAlbum(change.library, change.removed);
  assert.deepEqual(undone.albums.at(-1), custom);
  assert.deepEqual(undone.collection[custom.id], entry);
  assert.equal(undone.collection[albums[0].id].note, 'New edit');
  assert.equal(restoreAlbum(undone, change.removed).albums.length, undone.albums.length);
});

test('a failed deletion write leaves the previously saved library intact', () => {
  const storage = memoryStorage();
  const library = { albums: [...albums], collection: { [albums[0].id]: { rating: 5, note: 'Still here' } } };
  writeLibrary(storage, library);
  const snapshot = storage.getItem(LIBRARY_STORAGE_KEY);
  const change = removeAlbum(library, albums[0].id);
  const blocked = { ...storage, setItem() { throw new Error('Quota exceeded'); } };
  assert.throws(() => writeLibrary(blocked, change.library), /Quota exceeded/);
  assert.equal(storage.getItem(LIBRARY_STORAGE_KEY), snapshot);
  assert.equal(readLibrary(storage).collection[albums[0].id].note, 'Still here');
});
