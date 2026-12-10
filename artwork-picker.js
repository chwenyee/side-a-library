import { searchArtwork, coverURL } from './artwork.js';
import { escapeHTML } from './view.js';

export function mountArtworkPicker(root, { getAlbum, onPick, selectedId = null }) {
  const controller = new AbortController();
  let selected = selectedId;
  let busy = false;
  const timers = [];
  root.innerHTML = `<div class="artwork-controls"><button type="button" class="secondary-button find-cover">Find album cover</button><button type="button" class="text-button remove-cover" ${selected ? '' : 'hidden'}>Use illustration</button></div><p class="form-hint artwork-status" role="status">${selected ? 'Album matched. Artwork will load when available.' : 'Optional: search MusicBrainz and choose a matching album cover.'}</p><div class="artwork-results"></div>`;
  const status = root.querySelector('.artwork-status');
  const findButton = root.querySelector('.find-cover');
  const removeButton = root.querySelector('.remove-cover');
  const results = root.querySelector('.artwork-results');
  const active = () => !controller.signal.aborted && root.isConnected;

  root.addEventListener('click', async event => {
    if (event.target.closest('.remove-cover')) {
      selected = null;
      onPick(null);
      removeButton.hidden = true;
      status.textContent = 'Using an illustrated cover.';
      return;
    }
    const choice = event.target.closest('[data-cover-choice]');
    if (choice) {
      selected = choice.dataset.coverChoice;
      onPick(selected);
      status.textContent = 'Album cover selected.';
      removeButton.hidden = false;
      results.innerHTML = '';
      findButton.focus();
      return;
    }
    if (!event.target.closest('.find-cover') || busy) return;
    let album;
    try { album = getAlbum(); } catch (error) { status.textContent = error.message; return; }
    busy = true;
    findButton.disabled = true;
    root.setAttribute('aria-busy', 'true');
    status.textContent = 'Looking for matching albums…';
    results.innerHTML = '';
    try {
      const matches = await searchArtwork(album.title, album.artist, { signal: controller.signal });
      if (!active()) return;
      status.textContent = matches.length ? 'Choose the matching cover. Some albums may not have artwork.' : 'No matching albums found. You can keep the illustration and try again later.';
      results.innerHTML = matches.map(match => `<div class="artwork-result"><div class="artwork-thumbnail"><img src="${coverURL(match.id, 250)}" alt="Cover preview for ${escapeHTML(match.title)}" referrerpolicy="no-referrer" /></div><div class="artwork-result-copy"><strong>${escapeHTML(match.title)}</strong><span>${escapeHTML(match.artist)}${match.year ? ` · ${escapeHTML(match.year)}` : ''}</span><a href="https://musicbrainz.org/release-group/${match.id}" target="_blank" rel="noopener noreferrer">Album details ↗</a><button type="button" class="secondary-button" data-cover-choice="${match.id}" disabled>Loading cover…</button></div></div>`).join('');
      results.querySelectorAll('.artwork-result').forEach(row => {
        const image = row.querySelector('img');
        const button = row.querySelector('[data-cover-choice]');
        const finish = available => {
          if (!active() || !row.isConnected) return;
          button.disabled = !available;
          button.textContent = available ? 'Use this cover' : 'Cover unavailable';
          if (!available) image.hidden = true;
        };
        const timer = setTimeout(() => finish(false), 15000);
        timers.push(timer);
        image.addEventListener('load', () => { clearTimeout(timer); finish(true); }, { once: true, signal: controller.signal });
        image.addEventListener('error', () => { clearTimeout(timer); finish(false); }, { once: true, signal: controller.signal });
        if (image.complete) { clearTimeout(timer); finish(image.naturalWidth > 0); }
      });
    } catch (error) {
      if (active()) status.textContent = error.message || 'Could not find album artwork. Please try again.';
    } finally {
      if (active()) {
        busy = false;
        findButton.disabled = false;
        root.removeAttribute('aria-busy');
      }
    }
  }, { signal: controller.signal });
  return { dispose() { controller.abort(); timers.forEach(clearTimeout); root.removeAttribute('aria-busy'); } };
}
