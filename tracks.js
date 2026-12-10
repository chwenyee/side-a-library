import { isArtworkId } from './model.js';

export function editionsURL(groupId) {
  if (!isArtworkId(groupId)) throw new Error('Choose a matching album first.');
  const params = new URLSearchParams({ 'release-group': groupId, status: 'official', inc: 'media', limit: '25', fmt: 'json' });
  return `https://musicbrainz.org/ws/2/release?${params}`;
}

export function tracksURL(releaseId) {
  if (!isArtworkId(releaseId)) throw new Error('Choose an album edition first.');
  return `https://musicbrainz.org/ws/2/release/${releaseId}?inc=recordings&fmt=json`;
}

export function releaseEditions(data) {
  if (!Array.isArray(data?.releases)) throw new Error('Album editions could not be read. Please try again.');
  const seen = new Set();
  return data.releases.filter(release => {
    if (!isArtworkId(release?.id) || typeof release.title !== 'string' || seen.has(release.id)) return false;
    seen.add(release.id);
    return !release.status || release.status === 'Official';
  }).map(release => {
    const media = Array.isArray(release.media) ? release.media : [];
    const count = media.reduce((sum, disc) => sum + (Number.isInteger(disc?.['track-count']) && disc['track-count'] > 0 ? disc['track-count'] : 0), 0);
    const formats = [...new Set(media.map(disc => typeof disc?.format === 'string' ? disc.format : '').filter(Boolean))].join(' / ');
    const date = typeof release.date === 'string' ? release.date : '';
    const country = typeof release.country === 'string' ? release.country : '';
    const label = [release.title, date.slice(0, 4), formats, country, count ? `${count} tracks` : ''].filter(Boolean).join(' · ');
    return { id: release.id.toLowerCase(), label, count, date, digital: formats === 'Digital Media' };
  }).sort((a, b) => (a.count || Infinity) - (b.count || Infinity) || Number(b.digital) - Number(a.digital) || (a.date || '9999').localeCompare(b.date || '9999'));
}

function duration(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function releaseTracks(data) {
  if (!isArtworkId(data?.id) || !Array.isArray(data.media)) throw new Error('The track list could not be read. Please try another edition.');
  const discs = data.media.filter(medium => medium && Array.isArray(medium.tracks)).map((medium, discIndex) => ({
    position: Number.isInteger(medium.position) && medium.position > 0 ? medium.position : discIndex + 1,
    title: typeof medium.title === 'string' ? medium.title : '',
    tracks: medium.tracks.filter(track => track && typeof track === 'object').map((track, index) => ({
      position: Number.isInteger(track.position) && track.position > 0 ? track.position : index + 1,
      number: typeof track.number === 'string' ? track.number.slice(0, 12) : String(index + 1),
      title: (typeof track.title === 'string' && track.title.trim() ? track.title : typeof track.recording?.title === 'string' ? track.recording.title : 'Untitled track').slice(0, 500),
      length: duration(track.length) ?? duration(track.recording?.length),
    })).sort((a, b) => a.position - b.position),
  })).filter(disc => disc.tracks.length).sort((a, b) => a.position - b.position);
  const tracks = discs.flatMap(disc => disc.tracks);
  return { id: data.id.toLowerCase(), discs, count: tracks.length, length: tracks.length && tracks.every(track => track.length !== null) ? tracks.reduce((sum, track) => sum + track.length, 0) : null };
}

export function formatDuration(milliseconds) {
  if (duration(milliseconds) === null) return '—';
  const seconds = Math.round(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
