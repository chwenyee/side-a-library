import { searchArtwork } from './artwork.js';
import { requestMusicBrainz } from './musicbrainz.js';
import { editionsURL, tracksURL, releaseEditions, releaseTracks, formatDuration } from './tracks.js';
import { escapeHTML } from './view.js';

export function mountTrackList(root, { album, groupId, releaseId, onGroupPick, onReleasePick }) {
  const controller = new AbortController();
  let busy = false;
  let retry;
  let editions = [];
  let selectedGroup = groupId;
  root.innerHTML = `
    <section class="album-tracks" aria-labelledby="tracklist-heading">
      <div class="tracklist-heading"><h3 id="tracklist-heading">Track list</h3><span class="tracklist-summary"></span></div>
      <p class="tracklist-status form-hint" role="status">${groupId ? 'Loading album editions…' : 'Find this album to see its songs.'}</p>
      <div class="tracklist-controls"><button type="button" class="secondary-button find-tracks">${groupId ? 'Change album match' : 'Find tracks'}</button><button type="button" class="text-button retry-tracks" hidden>Try again</button></div>
      <div class="track-album-matches"></div>
      <div class="track-edition-field" hidden><label for="track-edition">Edition</label><select id="track-edition" aria-describedby="track-edition-hint"></select><p id="track-edition-hint" class="form-hint">Track lists can vary by edition.</p></div>
      <div class="tracklist-body"></div>
    </section>`;
  const status = root.querySelector('.tracklist-status');
  const matchesRoot = root.querySelector('.track-album-matches');
  const body = root.querySelector('.tracklist-body');
  const select = root.querySelector('#track-edition');
  const summary = root.querySelector('.tracklist-summary');
  const retryButton = root.querySelector('.retry-tracks');
  const active = () => !controller.signal.aborted && root.isConnected;

  function setBusy(value) {
    busy = value;
    root.setAttribute('aria-busy', String(value));
    root.querySelectorAll('button, select').forEach(control => { control.disabled = value; });
  }

  async function run(work, again) {
    if (busy || !active()) return;
    setBusy(true);
    retry = again;
    retryButton.hidden = true;
    try { await work(); } catch (error) {
      if (active()) {
        status.textContent = error.message || 'Could not load this track list. Please try again.';
        retryButton.hidden = false;
      }
    } finally { if (active()) setBusy(false); }
  }

  async function showEdition(id) {
    body.replaceChildren();
    summary.textContent = '';
    status.textContent = 'Loading songs…';
    const data = releaseTracks(await requestMusicBrainz(tracksURL(id), { signal: controller.signal }));
    if (!active()) return;
    if (!data.count) {
      status.textContent = 'No songs are listed for this edition. Try another edition.';
      return;
    }
    select.value = id;
    onReleasePick(selectedGroup, id);
    summary.textContent = `${data.count} ${data.count === 1 ? 'song' : 'songs'}${data.length === null ? '' : ` · ${formatDuration(data.length)}`}`;
    status.textContent = '';
    body.innerHTML = data.discs.map(disc => `${data.discs.length > 1 ? `<h4 class="track-disc-title">Disc ${disc.position}${disc.title ? ` · ${escapeHTML(disc.title)}` : ''}</h4>` : ''}<ol class="track-list">${disc.tracks.map(track => `<li><span class="track-number" aria-label="Track ${escapeHTML(track.number)}">${escapeHTML(track.number)}</span><span class="track-title">${escapeHTML(track.title)}</span><span class="track-duration" aria-label="Duration">${formatDuration(track.length)}</span></li>`).join('')}</ol>`).join('') + `<a class="tracklist-source" href="https://musicbrainz.org/release/${data.id}" target="_blank" rel="noopener noreferrer">Track list from MusicBrainz ↗</a>`;
  }

  function loadGroup(id, preferredRelease = null) {
    return run(async () => {
      selectedGroup = id;
      body.replaceChildren();
      summary.textContent = '';
      matchesRoot.replaceChildren();
      root.querySelector('.track-edition-field').hidden = true;
      status.textContent = 'Loading album editions…';
      editions = releaseEditions(await requestMusicBrainz(editionsURL(id), { signal: controller.signal }));
      if (!active()) return;
      if (preferredRelease && !editions.some(edition => edition.id === preferredRelease)) {
        editions.unshift({ id: preferredRelease, label: 'Previously selected edition' });
      }
      if (!editions.length) {
        status.textContent = 'No official editions are listed for this album yet. Try another album match.';
        return;
      }
      select.innerHTML = editions.map(edition => `<option value="${edition.id}">${escapeHTML(edition.label)}</option>`).join('');
      const chosen = editions.find(edition => edition.id === preferredRelease) || editions[0];
      select.value = chosen.id;
      select.disabled = true;
      root.querySelector('.track-edition-field').hidden = false;
      root.querySelector('.find-tracks').textContent = 'Change album match';
      await showEdition(chosen.id);
    }, () => loadGroup(id, preferredRelease));
  }

  function findAlbum() {
    return run(async () => {
      status.textContent = 'Looking for matching albums…';
      matchesRoot.replaceChildren();
      const matches = await searchArtwork(album.title, album.artist, { signal: controller.signal });
      if (!active()) return;
      status.textContent = matches.length ? 'Choose your album to load its songs.' : 'No matching album found. Check its title and artist, or try again later.';
      matchesRoot.innerHTML = matches.map(match => `<button type="button" class="track-album-match" data-track-group="${match.id}"><strong>${escapeHTML(match.title)}</strong><span>${escapeHTML(match.artist)}${match.year ? ` · ${escapeHTML(match.year)}` : ''}</span></button>`).join('');
    }, findAlbum);
  }

  function loadEdition(id) {
    return run(() => showEdition(id), () => loadEdition(id));
  }

  root.addEventListener('click', event => {
    if (busy) return;
    const match = event.target.closest('[data-track-group]');
    if (match) {
      onGroupPick(match.dataset.trackGroup);
      loadGroup(match.dataset.trackGroup);
    } else if (event.target.closest('.find-tracks')) findAlbum();
    else if (event.target.closest('.retry-tracks')) retry?.();
  }, { signal: controller.signal });
  select.addEventListener('change', () => {
    const id = select.value;
    if (editions.some(edition => edition.id === id)) loadEdition(id);
  }, { signal: controller.signal });
  if (groupId) loadGroup(groupId, releaseId);
  return { dispose() { controller.abort(); } };
}
