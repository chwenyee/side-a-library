import { isArtworkId } from './model.js';
import { createMusicBrainzClient, requestMusicBrainz } from './musicbrainz.js';

// An external API is a second system: expect waiting, missing data and failures.
// User-initiated searches are serialised, spaced out, and cached for this visit.

export function coverURL(id, size = 500) {
  if (!isArtworkId(id)) throw new Error('Invalid cover identifier.');
  return `https://coverartarchive.org/release-group/${id}/front-${size === 250 ? 250 : 500}`;
}

function quoted(value) {
  return `"${value.replace(/([+\-!(){}\[\]^"~*?:\\/&|])/g, '\\$1')}"`;
}

export function searchURL(title, artist) {
  const params = new URLSearchParams({
    query: `releasegroup:${quoted(title.trim())} AND artist:${quoted(artist.trim())} AND primarytype:album`,
    fmt: 'json', limit: '5',
  });
  return `https://musicbrainz.org/ws/2/release-group/?${params}`;
}

export function artworkMatches(data) {
  if (!Array.isArray(data?.['release-groups'])) throw new Error('The album service returned an unexpected response. Try again later.');
  return data['release-groups'].filter(record => isArtworkId(record.id) && typeof record.title === 'string').map(record => ({
    id: record.id.toLowerCase(),
    title: record.title.slice(0, 200),
    artist: Array.isArray(record['artist-credit']) ? record['artist-credit'].map(credit => `${credit.name || credit.artist?.name || ''}${credit.joinphrase || ''}`).join('').slice(0, 200) : 'Unknown artist',
    year: typeof record['first-release-date'] === 'string' ? record['first-release-date'].slice(0, 4) : '',
  }));
}

export function createArtworkSearch(options) {
  const request = createMusicBrainzClient(options);
  return async (title, artist, settings) => artworkMatches(await request(searchURL(title, artist), settings));
}

export const searchArtwork = async (title, artist, settings) => artworkMatches(await requestMusicBrainz(searchURL(title, artist), settings));
