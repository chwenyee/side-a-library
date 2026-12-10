import test from 'node:test';
import assert from 'node:assert/strict';
import { searchURL, coverURL, artworkMatches, createArtworkSearch } from './artwork.js';
import { escapeHTML, starsMarkup } from './view.js';

const id = 'c31a5e2b-0bf8-32e0-8aeb-ef4ba9973932';
const responseData = { 'release-groups': [{ id, title: 'Example Album', 'artist-credit': [{ name: 'Artist A', joinphrase: ' & ' }, { artist: { name: 'Artist B' } }], 'first-release-date': '2007-10-10' }] };

test('album search escapes search syntax and narrows results to albums', () => {
  const url = new URL(searchURL(' Title "Special" ', 'Artist: A & B'));
  assert.equal(url.origin, 'https://musicbrainz.org');
  assert.equal(url.searchParams.get('fmt'), 'json');
  assert.equal(url.searchParams.get('limit'), '5');
  assert.equal(url.searchParams.get('query'), 'releasegroup:"Title \\"Special\\"" AND artist:"Artist\\: A \\& B" AND primarytype:album');
});

test('cover URLs accept only validated MusicBrainz identifiers', () => {
  assert.equal(coverURL(id), `https://coverartarchive.org/release-group/${id}/front-500`);
  assert.equal(coverURL(id, 250), `https://coverartarchive.org/release-group/${id}/front-250`);
  assert.throws(() => coverURL('https://evil.example/'), /Invalid/);
  assert.deepEqual(artworkMatches(responseData), [{ id, title: 'Example Album', artist: 'Artist A & Artist B', year: '2007' }]);
  assert.deepEqual(artworkMatches({ 'release-groups': [{ id: '<script>', title: 'Bad' }] }), []);
  assert.throws(() => artworkMatches({}), /unexpected response/);
});

test('API requests are serialised, spaced apart, and cached', async () => {
  let time = 10000;
  const calls = [];
  const search = createArtworkSearch({
    now: () => time,
    wait: async ms => { time += ms; },
    fetcher: async (url, options) => {
      calls.push({ url, time, options });
      return { ok: true, json: async () => responseData };
    },
  });
  await Promise.all([search('First', 'Artist'), search('Second', 'Artist'), search('First', 'Artist')]);
  assert.equal(calls.length, 2);
  assert.ok(calls[1].time - calls[0].time >= 1100);
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.referrerPolicy, 'no-referrer');
});

test('failed searches report network problems and allow a retry', async () => {
  let fail = true;
  const search = createArtworkSearch({ wait: async () => {}, fetcher: async () => {
    if (fail) throw new TypeError('Failed to fetch');
    return { ok: true, json: async () => ({ 'release-groups': [] }) };
  } });
  await assert.rejects(search('Album', 'Artist'), /Check your connection/);
  fail = false;
  assert.deepEqual(await search('Album', 'Artist'), []);
});

test('a slow API response still leaves a quiet interval before the next request', async () => {
  let time = 10000;
  let previousFinish = null;
  const gaps = [];
  const search = createArtworkSearch({
    now: () => time,
    wait: async milliseconds => { time += milliseconds; },
    fetcher: async () => {
      if (previousFinish !== null) gaps.push(time - previousFinish);
      time += 2500;
      previousFinish = time;
      return { ok: true, json: async () => responseData };
    },
  });
  await search('First album', 'Artist');
  await search('Second album', 'Artist');
  assert.ok(gaps[0] >= 1100);
});

test('rate limiting respects a cooldown without repeatedly calling the API', async () => {
  let calls = 0;
  const search = createArtworkSearch({ now: () => 10000, wait: async () => {}, fetcher: async () => {
    calls++;
    return { ok: false, status: 429, headers: { get: () => '30' } };
  } });
  await assert.rejects(search('Album', 'Artist'), /busy/);
  await assert.rejects(search('Another', 'Artist'), /busy/);
  assert.equal(calls, 1);
});

test('cancelled searches do not send requests or return stale results', async () => {
  const controller = new AbortController();
  controller.abort();
  const search = createArtworkSearch({ fetcher: async () => { throw new Error('Should not fetch'); } });
  await assert.rejects(search('Album', 'Artist', { signal: controller.signal }), error => error.name === 'AbortError');
});

test('user-provided text stays text in HTML and half-stars are not rounded', () => {
  assert.equal(escapeHTML('<img src=x onerror="alert(1)"> & \'x\''), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;x&#39;');
  assert.match(starsMarkup(3.5), /width:70%/);
  assert.match(starsMarkup(0.5), /width:10%/);
});
