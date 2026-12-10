import test from 'node:test';
import assert from 'node:assert/strict';
import { prefixQuery, artistSuggestionsURL, albumSuggestionsURL, artistSuggestions, albumSuggestions, rankAlbumSuggestions } from './suggestions.js';
import { albums, createAlbum, readLibrary, writeLibrary, releaseGroupForAlbum, artworkForAlbum } from './model.js';

const artistId = '11111111-1111-1111-1111-111111111111';
const albumId = '22222222-2222-2222-2222-222222222222';

test('artist prefixes search names and aliases, preserving Korean and escaping operators', () => {
  assert.equal(prefixQuery('  Taylor   Swift '), 'Taylor AND Swift*');
  assert.equal(prefixQuery('뉴진스'), '뉴진스*');
  assert.equal(prefixQuery('A & B (Live)'), 'A AND \\& AND B AND \\(Live\\)*');
  const url = new URL(artistSuggestionsURL('Radio'));
  assert.equal(url.pathname, '/ws/2/artist/');
  assert.equal(url.searchParams.get('query'), '(artist:(Radio*) OR alias:(Radio*))');
  assert.throws(() => artistSuggestionsURL(' '), /Type an artist/);
});

test('album-only input works and includes EPs and single albums', () => {
  const url = new URL(albumSuggestionsURL({ title: 'Get U' }));
  const query = url.searchParams.get('query');
  assert.match(query, /releasegroup:\(Get AND U\*\)/);
  assert.match(query, /alias:/);
  assert.match(query, /primarytype:ep/);
  assert.match(query, /primarytype:single/);
  assert.equal(query.includes('artist:'), false);
  assert.equal(url.searchParams.get('limit'), '25');
});

test('artist-first input works with a name or exact selected artist ID', () => {
  const byName = new URL(albumSuggestionsURL({ artist: 'NewJeans' })).searchParams.get('query');
  assert.match(byName, /artist:\(NewJeans\*\)/);
  assert.equal(byName.includes('releasegroup:'), false);
  const byId = new URL(albumSuggestionsURL({ title: 'Get', artist: 'A display alias', artistId })).searchParams.get('query');
  assert.ok(byId.includes(`arid:${artistId}`));
  assert.equal(byId.includes('A*'), false);
  assert.match(byId, /releasegroup:\(Get\*\)/);
  assert.throws(() => albumSuggestionsURL({}), /Type an album/);
});

test('artist suggestions identify ambiguous names and skip malformed/duplicate entries', () => {
  const results = artistSuggestions({ artists: [
    { id: artistId, name: '뉴진스', disambiguation: 'South Korean group', country: 'KR', type: 'Group' },
    { id: artistId, name: 'Duplicate' }, null, { id: '<script>', name: 'Bad' },
  ] });
  assert.deepEqual(results, [{ kind: 'artist', id: artistId, name: '뉴진스', detail: 'South Korean group · KR · Group' }]);
  assert.throws(() => artistSuggestions({}), /could not be read/);
});

test('album suggestions preserve credited names and only offer usable title/artist pairs', () => {
  const group = { id: albumId, title: 'Get Up', 'primary-type': 'EP', 'first-release-date': '2023-07-21', 'artist-credit': [{ name: 'Artist A', joinphrase: ' & ' }, { artist: { name: 'Artist B' } }] };
  const results = albumSuggestions({ 'release-groups': [group, group, null, { id: artistId, title: 'No artist' }] });
  assert.deepEqual(results, [{ kind: 'album', id: albumId, title: 'Get Up', artist: 'Artist A & Artist B', year: '2023', type: 'EP' }]);
  assert.deepEqual(albumSuggestions({ 'release-groups': [] }), []);
  assert.throws(() => albumSuggestions({}), /could not be read/);
});

test('a selected album match remains available for tracks when adding with an illustration', () => {
  const album = createAlbum({ title: 'Get Up', artist: 'NewJeans', releaseGroupMBID: albumId, artworkMBID: null }, 'custom-suggestion');
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  writeLibrary(storage, { albums: [...albums, album], collection: {} });
  const library = readLibrary(storage);
  const restored = library.albums.find(record => record.id === album.id);
  assert.equal(releaseGroupForAlbum(library.collection, restored), albumId);
  assert.equal(artworkForAlbum(library.collection, restored), null);
  assert.equal(releaseGroupForAlbum({ [album.id]: { releaseGroupMBID: artistId } }, restored), artistId);
});

test('album suggestions prioritise exact titles and then title prefixes without mutating input', () => {
  const matches = [
    { title: 'Walking in Rainbows', artist: 'Other' },
    { title: 'In Rainbows: From the Basement', artist: 'Radiohead' },
    { title: 'In Rainbows', artist: 'Radiohead' },
    { title: 'Something else', artist: 'Radiohead' },
  ];
  const before = JSON.stringify(matches);
  assert.equal(rankAlbumSuggestions(matches, { title: 'In Rainbows' })[0].title, 'In Rainbows');
  assert.equal(rankAlbumSuggestions(matches, { title: 'In Rain' })[0].title.startsWith('In Rain'), true);
  assert.equal(JSON.stringify(matches), before);
  assert.ok(rankAlbumSuggestions(Array.from({ length: 20 }, () => matches[0])).length <= 8);
});
