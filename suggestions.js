import { isArtworkId } from './model.js';
import { requestMusicBrainz } from './musicbrainz.js';

// Treat completed words as exact terms and prefix the unfinished last word.
export function prefixQuery(value) {
  const words = value.normalize('NFKC').trim().split(/\s+/).filter(Boolean);
  return words.map((word, index) => `${word.replace(/([+\-!(){}\[\]^"~*?:\\/&|])/g, '\\$1')}${index === words.length - 1 ? '*' : ''}`).join(' AND ');
}

function phrase(value) { return `"${value.trim().replace(/["\\]/g, '\\$&')}"`; }

export function artistSuggestionsURL(text) {
  const prefix = prefixQuery(text);
  if (!prefix) throw new Error('Type an artist name to search.');
  const params = new URLSearchParams({ query: `(artist:(${prefix}) OR alias:(${prefix}))`, fmt: 'json', limit: '6' });
  return `https://musicbrainz.org/ws/2/artist/?${params}`;
}

export function albumSuggestionsURL({ title = '', artist = '', artistId = null }) {
  const clauses = [];
  if (title.trim()) {
    const prefix = prefixQuery(title);
    clauses.push(`(releasegroup:${phrase(title)}^12 OR releasegroup:(${prefix})^4 OR alias:(${prefix}))`);
  }
  if (isArtworkId(artistId)) clauses.push(`arid:${artistId}`);
  else if (artist.trim()) {
    const prefix = prefixQuery(artist);
    clauses.push(`(artist:(${prefix}) OR creditname:(${prefix}))`);
  }
  if (!clauses.length) throw new Error('Type an album title or artist to search.');
  // Mini albums and single albums belong on a personal album shelf too.
  clauses.push('(primarytype:album OR primarytype:ep OR primarytype:single)');
  const params = new URLSearchParams({ query: clauses.join(' AND '), fmt: 'json', limit: '25' });
  return `https://musicbrainz.org/ws/2/release-group/?${params}`;
}

export function artistSuggestions(data) {
  if (!Array.isArray(data?.artists)) throw new Error('Artist suggestions could not be read. Please try again.');
  const seen = new Set();
  return data.artists.filter(artist => {
    if (!isArtworkId(artist?.id) || typeof artist.name !== 'string' || !artist.name.trim() || artist.name.length > 120 || seen.has(artist.id)) return false;
    seen.add(artist.id);
    return true;
  }).map(artist => ({
    kind: 'artist', id: artist.id.toLowerCase(), name: artist.name,
    detail: [artist.disambiguation, artist.country, artist.type].filter(value => typeof value === 'string' && value).join(' · ').slice(0, 220),
  }));
}

export function albumSuggestions(data) {
  if (!Array.isArray(data?.['release-groups'])) throw new Error('Album suggestions could not be read. Please try again.');
  const seen = new Set();
  const matches = [];
  for (const group of data['release-groups']) {
    if (!isArtworkId(group?.id) || typeof group.title !== 'string' || !group.title.trim() || group.title.length > 120 || seen.has(group.id)) continue;
    const credits = Array.isArray(group['artist-credit']) ? group['artist-credit'] : [];
    const artist = credits.map(credit => `${typeof credit?.name === 'string' ? credit.name : typeof credit?.artist?.name === 'string' ? credit.artist.name : ''}${typeof credit?.joinphrase === 'string' ? credit.joinphrase : ''}`).join('').trim();
    if (!artist || artist.length > 120) continue;
    seen.add(group.id);
    matches.push({
      kind: 'album', id: group.id.toLowerCase(), title: group.title, artist,
      year: typeof group['first-release-date'] === 'string' ? group['first-release-date'].slice(0, 4) : '',
      type: typeof group['primary-type'] === 'string' ? group['primary-type'].slice(0, 30) : 'Album',
    });
  }
  return matches;
}

export function rankAlbumSuggestions(matches, { title = '', artist = '' } = {}) {
  const normalise = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const titleQuery = normalise(title);
  const artistQuery = normalise(artist);
  const score = match => {
    const name = normalise(match.title);
    return (titleQuery ? name === titleQuery ? 100 : name.startsWith(titleQuery) ? 70 : name.includes(titleQuery) ? 30 : 0 : 0)
      + (artistQuery && normalise(match.artist) === artistQuery ? 15 : 0);
  };
  return [...matches].sort((a, b) => score(b) - score(a)).slice(0, 8);
}

export const findArtistSuggestions = async (text, settings) => artistSuggestions(await requestMusicBrainz(artistSuggestionsURL(text), settings));
export const findAlbumSuggestions = async (fields, settings) => rankAlbumSuggestions(albumSuggestions(await requestMusicBrainz(albumSuggestionsURL(fields), settings)), fields);
