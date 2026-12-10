import { readLibrary, writeLibrary, removeAlbum, restoreAlbum, createAlbum, personalEntry, recordsForShelf, parseTags, tagsForAlbum, artworkForAlbum, releaseGroupForAlbum } from './model.js';
import { isSystemShelf, shelfIdsForAlbum, addShelf, updateShelf, removeShelf, setAlbumShelves, addAlbumsToShelf } from './shelves.js';
import { shelfIcons, normaliseShelfIcon, shelfIconMarkup } from './shelf-icons.js';
import { shelfCovers, normaliseShelfCover, coverForShelf } from './shelf-covers.js';
import { escapeHTML, starsMarkup, addedDateMarkup } from './view.js';
import { coverURL } from './artwork.js';
import { mountArtworkPicker } from './artwork-picker.js';
import { mountTrackList } from './track-list.js';
import { mountAlbumAutocomplete } from './album-autocomplete.js';
import { selectLibraryView, availableTags } from './library-view.js';

const $ = selector => document.querySelector(selector);
// STATE: the app's memory. Collection is saved; filters only last for this visit.
let storage;
try { storage = window.localStorage; } catch { /* A restricted browser can disable storage. */ }
const state = { ...readLibrary(storage), shelf: 'all', type: 'all', search: '', rating: 'all', tag: '', sort: 'recent', selectedId: null };
const dialog = $('#album-dialog');
const addDialog = $('#add-album-dialog');
const addForm = $('#add-album-form');
const libraryForm = $('#library-album-form');
let addTargetId = 'all';
let addMethod = null;
let addReturnTarget;
const librarySelection = new Set();
const shelfDialog = $('#shelf-dialog');
let shelfContext;
let shelfReturnTarget;
let descriptionShelfId;
let descriptionExpanded = false;
let addedAlbumId = null;
let toastTimer;
let returnFocusId;
let addArtworkPicker;
let detailArtworkPicker;
let detailTrackList;
let draftArtwork = null;
let draftReleaseGroup = null;
let albumAutocomplete;
const sortOptions = [['recent', 'Recently added'], ['rating-desc', 'Highest rating'], ['rating-asc', 'Lowest rating'], ['title', 'Album title A–Z'], ['artist', 'Artist A–Z']];
const ratingOptions = [['all', 'All ratings'], ['unrated', 'Unrated only'], ...Array.from({ length: 10 }, (_, index) => {
  const score = (index + 1) / 2;
  return [String(score), score === 5 ? '5 ★' : `${score}+ ★`];
})];

function renderFilterDropdown(key, options, label, defaultValue) {
  const current = state[key];
  const selectedLabel = options.find(([value]) => value === current)?.[1] || label;
  const active = current !== defaultValue;
  const summary = $(`#library-${key}-toggle`);
  const caption = active && key !== 'sort' ? `${label} · ${selectedLabel}` : label;
  summary.innerHTML = `<span class="filter-caption">${escapeHTML(caption)}</span><span class="filter-chevron" aria-hidden="true">⌄</span>`;
  summary.title = `${label}: ${selectedLabel}`;
  summary.setAttribute('aria-label', summary.title);
  summary.parentElement.classList.toggle('is-active', active);
  $(`#library-${key}`).innerHTML = options.map(([value, text]) => `<button type="button" class="filter-option" data-filter-option="${key}" data-value="${escapeHTML(value)}" aria-label="${escapeHTML(text)}" aria-pressed="${value === current}"><span>${escapeHTML(text)}</span><span class="filter-option-check" aria-hidden="true">${value === current ? '✓' : ''}</span></button>`).join('');
}

function announce(message, action) {
  const status = $('#status');
  // Modal dialogs sit above the page. Put feedback inside the active dialog
  // so it is visible and accessible while that dialog stays open.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
  if (status.parentElement !== host) host.append(status);
  status.replaceChildren(document.createTextNode(message));
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'undo-button';
    button.textContent = action.label;
    button.addEventListener('click', action.run);
    status.append(button);
  }
  $('#status').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (status.contains(document.activeElement)) $('#add-album-button').focus();
    status.classList.remove('visible');
    status.replaceChildren();
  }, action ? 15000 : 3200);
}

function saveEntry(id, changes) {
  state.collection[id] = { ...personalEntry(state.collection, id), ...changes };
  try {
    writeLibrary(storage, state);
    return true;
  } catch {
    announce('Changes work for this visit, but your browser could not save them.');
    return false;
  }
}

// COMPONENT: a reusable function that produces one piece of the interface.
// These are original abstract illustrations, not the albums' official covers.
function coverArtwork(album) {
  const designs = {
    rainbows: `<rect width="300" height="300" fill="#e34f28"/><path d="M-40 260 180-40M5 320 225 20M65 360 285 60M125 400 345 100" stroke="#f5b83e" stroke-width="24"/><path d="m-60 170 410 70M-60 208l410 70" stroke="#702f5a" stroke-width="20"/><text x="20" y="53" fill="#fff1d9" font-size="29" font-weight="900">IN RAINBOWS</text><text x="20" y="278" fill="#fff1d9" font-size="15" letter-spacing="5">RADIOHEAD</text>`,
    modal: `<rect width="300" height="300" fill="#a35f40"/><circle cx="205" cy="103" r="83" fill="#d4a16d"/><path d="M-15 320V146q50-90 106 0t110 0 110 0v174" fill="#3d5651"/><path d="M-15 320v-89q50-90 106 0t110 0 110 0v89" fill="#243f3b"/><text x="21" y="37" fill="#f6e3c4" font-size="16" letter-spacing="3">NUJABES</text><text x="20" y="275" fill="#f6e3c4" font-family="Georgia,serif" font-style="italic" font-size="38">modal soul</text>`,
    blonde: `<rect width="300" height="300" fill="#e5e5d8"/><rect x="30" y="45" width="240" height="217" fill="#93a18a"/><path d="M85 262v-81q-12-85 62-86 72 4 62 86v81" fill="#596b54"/><ellipse cx="147" cy="145" rx="45" ry="57" fill="#b1b89c"/><path d="M101 125q-12-75 54-64 52 4 39 71l-25-23-25 12-20-14z" fill="#477265"/><path d="m113 186 61-48 17 22-60 55z" fill="#d2d1b7"/><text x="28" y="35" font-family="Georgia,serif" font-style="italic" font-size="30" fill="#3d493b">blond</text>`,
    bewitched: `<rect width="300" height="300" fill="#263f4b"/><circle cx="211" cy="78" r="39" fill="#e4dbaf"/><circle cx="227" cy="65" r="35" fill="#263f4b"/><path d="m-20 300 88-146 73 146m-5 0 91-180 98 180" fill="#40584f"/><path d="M0 263q91-77 167-10t150-12v59H0" fill="#192f32"/><g fill="#e4dbaf"><circle cx="48" cy="70" r="2"/><circle cx="121" cy="40" r="2"/><circle cx="155" cy="110" r="2"/></g><text x="24" y="210" fill="#f3e9c9" font-family="Georgia,serif" font-size="38" font-style="italic">Bewitched</text><text x="26" y="239" fill="#f3e9c9" font-size="12" letter-spacing="7">LAUFEY</text>`,
    memories: `<rect width="300" height="300" fill="#25282b"/><circle cx="150" cy="143" r="91" fill="#454b50"/><path d="M150 52a91 91 0 0 0 0 182z" fill="#b6b9b6"/><path d="M150 52a91 91 0 0 1 0 182z" fill="#b59c62"/><rect x="71" y="112" width="158" height="49" rx="21" fill="#242b30"/><path d="M87 127h53m20 0h52" stroke="#728c8c" stroke-width="4"/><path d="M150 53v180" stroke="#282d30" stroke-width="7"/><text x="150" y="267" text-anchor="middle" fill="#e3dfd5" font-family="Georgia,serif" font-size="17" font-style="italic">Random Access Memories</text>`,
    oncle: `<rect width="300" height="300" fill="#e7cd67"/><rect x="21" y="19" width="258" height="262" fill="none" stroke="#566b47" stroke-width="2"/><path d="M66 243q-35-77 0-128 39-48 92-20 72-14 83 57l-20 91z" fill="#74875a"/><ellipse cx="157" cy="147" rx="55" ry="61" fill="#d0bb75"/><path d="m109 121 13-67 37 48m21 0 42-48-8 86" fill="#74875a"/><path d="m132 142 9 6m32 0 9-6" stroke="#465a3b" stroke-width="5"/><path d="m151 166 14 0-7 7z" fill="#465a3b"/><text x="150" y="48" text-anchor="middle" fill="#3c553a" font-size="21" letter-spacing="2">MEN I TRUST</text><text x="150" y="269" text-anchor="middle" fill="#3c553a" font-family="Georgia,serif" font-size="23">Oncle Jazz</text>`,
  };
  const personalCover = `<rect width="300" height="300" fill="#d9decd"/><path d="M0 240 300 60v240H0" fill="#b4bea2"/><circle cx="150" cy="146" r="91" fill="#303a31"/><circle cx="150" cy="146" r="77" fill="none" stroke="#5b6656"/><circle cx="150" cy="146" r="64" fill="none" stroke="#5b6656"/><circle cx="150" cy="146" r="29" fill="#b94c30"/><circle cx="150" cy="146" r="5" fill="#ede9d9"/><text x="22" y="32" fill="#364431" font-size="11" letter-spacing="3">YOUR PERSONAL COLLECTION</text><text x="22" y="278" fill="#364431" font-family="Georgia,serif" font-style="italic" font-size="22">a new discovery.</text>`;
  const artworkId = artworkForAlbum(state.collection, album);
  return `<svg viewBox="0 0 300 300" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${designs[album.cover] || personalCover}</svg>${artworkId ? `<img class="cover-image" src="${coverURL(artworkId)}" alt="Album artwork for ${escapeHTML(album.title)}" loading="lazy" referrerpolicy="no-referrer" />` : ''}`;
}

function albumCard(album, index) {
  const entry = personalEntry(state.collection, album.id);
  const tags = tagsForAlbum(state.collection, album);
  return `<article class="album-card" style="--card-index:${index}"><button class="album-open" data-album="${album.id}" aria-label="Open ${escapeHTML(album.title)} by ${escapeHTML(album.artist)}"><span class="album-cover">${coverArtwork(album)}<span class="cover-open" aria-hidden="true">↗</span></span><span class="card-title">${escapeHTML(album.title)}</span><span class="card-artist">${escapeHTML(album.artist)}${album.year ? ` <span>· ${album.year}</span>` : ''}</span></button><div class="card-bottom"><span class="card-tags">${tags.slice(0, 2).map(tag => `<span class="genre-tag">${escapeHTML(tag)}</span>`).join('')}${tags.length > 2 ? `<span class="extra-tags">+${tags.length - 2}</span>` : ''}</span><span class="card-rating ${entry.rating ? 'is-rated' : ''}" aria-label="${entry.rating ? `${entry.rating} out of 5 stars` : 'Not rated'}">${entry.rating ? `${starsMarkup(entry.rating)}<span class="rating-number">${entry.rating}</span>` : '— / 5'}</span>${entry.favourite ? '<span class="card-heart" aria-label="Favourite">♥</span>' : ''}</div>${addedDateMarkup(album)}</article>`;
}

function renderNavigation() {
  const item = shelf => `<button class="nav-item ${state.shelf === shelf.id ? 'selected' : ''}" data-shelf="${shelf.id}" ${state.shelf === shelf.id ? 'aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${shelfIconMarkup(shelf.icon)}</span><span class="nav-name">${escapeHTML(shelf.name)}</span><span class="nav-count">${recordsForShelf(shelf.id, state.collection, state.albums, state.shelves).length}</span></button>`;
  $('#shelf-navigation').innerHTML = `<p class="nav-label">YOUR LIBRARY</p>${state.shelves.filter(shelf => isSystemShelf(shelf.id)).map(item).join('')}<div class="shelves-nav-heading"><p class="nav-label">YOUR SHELVES</p><button type="button" id="new-shelf-button" class="new-shelf-button"><span aria-hidden="true">+</span> New shelf</button></div>${state.shelves.filter(shelf => !isSystemShelf(shelf.id)).map(item).join('')}`;
}

function updateDescriptionToggle() {
  const text = $('#shelf-description');
  const button = $('#toggle-shelf-description');
  button.hidden = $('#shelf-introduction').hidden || (!descriptionExpanded && text.scrollHeight <= text.clientHeight + 1);
}

function renderShelfIntroduction() {
  const shelf = state.shelves.find(shelf => shelf.id === state.shelf);
  if (descriptionShelfId !== shelf.id) descriptionExpanded = false;
  descriptionShelfId = shelf.id;
  const editable = !isSystemShelf(shelf.id);
  $('.intro').hidden = editable;
  $('.collection').classList.toggle('is-shelf-view', editable);
  const cover = editable ? coverForShelf(shelf) : null;
  $('#shelf-cover-banner').hidden = !cover;
  if (cover) {
    const image = $('#shelf-cover-image');
    if (image.getAttribute('src') !== cover.src) image.src = cover.src;
    image.alt = cover.alt;
  } else {
    $('#shelf-cover-image').removeAttribute('src');
    $('#shelf-cover-image').alt = '';
  }
  $('#collection-shelf-icon').hidden = !editable;
  $('#collection-shelf-icon').innerHTML = editable ? shelfIconMarkup(shelf.icon) : '';
  $('#shelf-introduction').hidden = !editable || !shelf.description;
  $('#shelf-description').textContent = shelf.description || '';
  $('#shelf-description').classList.toggle('is-collapsed', !descriptionExpanded);
  $('#toggle-shelf-description').textContent = descriptionExpanded ? 'Read less' : 'Read more';
  $('#toggle-shelf-description').setAttribute('aria-expanded', String(descriptionExpanded));
  updateDescriptionToggle();
}

$('#toggle-shelf-description').addEventListener('click', () => {
  descriptionExpanded = !descriptionExpanded;
  renderShelfIntroduction();
});
// Recheck wrapping when the page width or downloaded fonts change.
new ResizeObserver(updateDescriptionToggle).observe($('#shelf-description'));

function renderLibrary() {
  if (!state.shelves.some(shelf => shelf.id === state.shelf)) state.shelf = 'all';
  const { matches, total, filtered } = selectLibraryView(state);
  const tags = availableTags(state.albums, state.collection);
  // Keep an active tag visible if an edit/deletion removes its last album.
  if (state.tag && !tags.includes(state.tag)) tags.push(state.tag);
  renderFilterDropdown('sort', sortOptions, 'Sort by', 'recent');
  renderFilterDropdown('rating', ratingOptions, 'Rating', 'all');
  renderFilterDropdown('tag', [['', 'All tags'], ...tags.map(tag => [tag, tag])], 'Tag', '');
  $('#library-result-count').textContent = `${matches.length} of ${total} ${total === 1 ? 'record' : 'records'}`;
  $('#clear-library-filters').hidden = !filtered;
  $('#album-grid').innerHTML = matches.map(albumCard).join('');
  $('#record-count').textContent = total;
  $('#collection-heading').textContent = state.shelves.find(shelf => shelf.id === state.shelf).name;
  renderShelfIntroduction();
  $('#edit-shelf-button').hidden = isSystemShelf(state.shelf);
  $('.collection-hint').textContent = state.shelf === 'all' ? 'A few good places to begin.' : 'A little collection within your collection.';
  $('.collection-hint').hidden = !isSystemShelf(state.shelf);
  $('#empty-state').hidden = matches.length > 0;
  const canAddFromEmpty = !filtered;
  $('#empty-state-message').hidden = canAddFromEmpty;
  $('#empty-state-add').hidden = !canAddFromEmpty;
  $('#empty-state-message').textContent = state.type === 'playlist' && !state.search.trim() && state.rating === 'all' && !state.tag ? 'Your playlists will live here. This first chapter starts with albums.' : 'No records match these filters. Try a different search, rating or tag, or choose Clear filters.';
  $('#empty-state-add').textContent = state.shelf === 'all' ? 'Your library is ready for its first record. Choose Add album to begin.' : 'This shelf is waiting for its first record. Choose Add album to find something new or pick from your library.';
  renderNavigation();
}

function renderRating(entry) {
  $('#rating-buttons').innerHTML = [1, 2, 3, 4, 5].map(value => `<span class="rating-star-pair"><span class="rating-star-visual" aria-hidden="true">★<span style="width:${Math.max(0, Math.min(1, entry.rating - value + 1)) * 100}%">★</span></span>${[value - 0.5, value].map(rating => `<button class="rating-half" data-rating="${rating}" aria-label="Rate ${rating} out of 5" title="${rating} / 5" aria-pressed="${rating === entry.rating}"></button>`).join('')}</span>`).join('');
  $('#rating-description').textContent = entry.rating ? `${entry.rating} / 5 — your take` : 'Not rated yet';
  $('#clear-rating').hidden = !entry.rating;
}

function renderDetail(album) {
  detailArtworkPicker?.dispose();
  detailTrackList?.dispose();
  const entry = personalEntry(state.collection, album.id);
  const listeningLink = album.link || `https://open.spotify.com/search/${encodeURIComponent(`${album.artist} ${album.title}`)}`;
  $('#album-detail').innerHTML = `
    <button class="dialog-close" aria-label="Close album details">×</button>
    <div class="detail-layout">
      <div>
        <div class="detail-cover">${coverArtwork(album)}</div>
        <p class="cover-caption" id="detail-cover-caption"></p>
        <div id="detail-artwork-picker" class="artwork-picker" aria-label="Album artwork lookup"></div>
        <a class="listen-link" href="${escapeHTML(listeningLink)}" target="_blank" rel="noopener noreferrer">${album.link ? 'Open listening link' : 'Find on Spotify'} <span aria-hidden="true">↗</span></a>
        <div id="album-tracklist"></div>
      </div>
      <div class="detail-copy">
        <p class="eyebrow">ALBUM${album.year ? ` / ${album.year}` : ''}</p>
        <h2 id="detail-title">${escapeHTML(album.title)}</h2><p class="detail-artist">${escapeHTML(album.artist)}</p>
        ${addedDateMarkup(album, true)}
        <form id="album-shelves-form" class="shelves-editor">
          <fieldset><legend>Your shelves</legend><div id="album-shelf-options" class="album-shelf-options"></div></fieldset>
          <div class="membership-actions"><button type="submit" id="retry-shelves-save" class="secondary-button" hidden>Retry save</button><button type="button" id="create-shelf-from-album" class="text-button">+ New shelf</button></div>
          <p id="album-shelves-status" class="form-hint" role="status">Changes save automatically. An album can live on more than one shelf.</p>
        </form>
        <form id="album-tags-form" class="tags-editor">
          <label class="note-label" for="album-tags">Your tags</label><div id="detail-tags" class="detail-tags"></div>
          <div class="tags-input-row"><input id="album-tags" name="tags" type="text" maxlength="270" placeholder="Jazz, Late night, Nostalgic" aria-describedby="tags-hint" /><button class="secondary-button" type="submit">Save tags</button></div>
          <p id="tags-hint" class="form-hint">Comma-separated · up to 8 tags, 32 characters each.</p>
        </form>
        <div class="rating-heading"><h3>Your rating</h3><button id="favourite-button" class="favourite-button" aria-label="Favourite album" aria-pressed="${entry.favourite}">${entry.favourite ? '♥ Kept close' : '♡ Favourite'}</button></div>
        <div id="rating-buttons" class="rating-buttons" role="group" aria-label="Your rating in half-star steps"></div>
        <p class="form-hint rating-help">Left half = half star · right half = whole star.</p>
        <div class="rating-caption"><span id="rating-description"></span><button id="clear-rating" class="text-button">Clear rating</button></div>
        <label class="note-label" for="album-note">Your listening notes</label><p class="note-prompt" id="note-hint">A favourite moment, a memory, a reason to come back.</p>
        <textarea id="album-note" maxlength="5000" rows="5" aria-describedby="note-hint note-storage" placeholder="What does this record feel like to you?"></textarea>
        <div class="note-footer"><span id="note-storage">Saved in this browser</span><button id="save-note" class="primary-button">Save note <span aria-hidden="true">↗</span></button></div>
        <div class="delete-album-section">
          <button type="button" id="delete-album-button" class="delete-button" aria-expanded="false" aria-controls="delete-album-confirmation">Delete album</button>
          <div id="delete-album-confirmation" hidden>
            <p>Remove <strong>${escapeHTML(album.title)}</strong> from your shelf? Its rating, tags, and listening notes will also be removed.</p>
            <div class="delete-actions"><button type="button" id="cancel-delete-album" class="secondary-button">Keep album</button><button type="button" id="confirm-delete-album" class="danger-button">Delete from shelf</button></div>
            <p id="delete-album-error" class="form-error" role="alert" hidden></p>
          </div>
        </div>
      </div>
    </div>`;
  // Use the DOM value property for user text; never interpolate notes into HTML.
  $('#album-note').value = entry.note;
  $('#note-storage').textContent = storage ? 'Notes stay in this browser' : 'Storage unavailable — this visit only';
  $('#album-tags').value = tagsForAlbum(state.collection, album).join(', ');
  renderTags(album);
  renderAlbumShelves(album);
  renderCoverCaption(album);
  detailArtworkPicker = mountArtworkPicker($('#detail-artwork-picker'), {
    getAlbum: () => album,
    selectedId: artworkForAlbum(state.collection, album),
    onPick: artworkMBID => {
      const previousGroup = releaseGroupForAlbum(state.collection, album);
      const releaseGroupMBID = artworkMBID || previousGroup;
      saveEntry(album.id, { artworkMBID, releaseGroupMBID, ...(releaseGroupMBID !== previousGroup ? { trackReleaseMBID: null } : {}) });
      $('.detail-cover').innerHTML = coverArtwork(album);
      renderCoverCaption(album);
      renderLibrary();
      if (releaseGroupMBID !== previousGroup) renderTrackList(album);
    },
  });
  renderTrackList(album);
  renderRating(entry);
}

function renderTrackList(album) {
  detailTrackList?.dispose();
  detailTrackList = mountTrackList($('#album-tracklist'), {
    album,
    groupId: releaseGroupForAlbum(state.collection, album),
    releaseId: personalEntry(state.collection, album.id).trackReleaseMBID,
    onGroupPick: releaseGroupMBID => saveEntry(album.id, { releaseGroupMBID, trackReleaseMBID: null }),
    onReleasePick: (releaseGroupMBID, trackReleaseMBID) => {
      const entry = personalEntry(state.collection, album.id);
      if (entry.releaseGroupMBID !== releaseGroupMBID || entry.trackReleaseMBID !== trackReleaseMBID) {
        saveEntry(album.id, { releaseGroupMBID, trackReleaseMBID });
      }
    },
  });
}

function renderCoverCaption(album) {
  const artworkId = artworkForAlbum(state.collection, album);
  $('#detail-cover-caption').innerHTML = artworkId ? `<a href="https://musicbrainz.org/release-group/${artworkId}" target="_blank" rel="noopener noreferrer">MusicBrainz / Cover Art Archive ↗</a>` : 'ILLUSTRATED PLACEHOLDER COVER';
}

function renderTags(album) {
  const tags = tagsForAlbum(state.collection, album);
  $('#detail-tags').innerHTML = tags.length ? tags.map(tag => `<span class="genre-tag">${escapeHTML(tag)}</span>`).join('') : '<span class="form-hint">No personal tags yet.</span>';
}

function renderAlbumShelves(album) {
  $('#retry-shelves-save').hidden = true;
  $('#album-shelves-status').classList.remove('membership-error');
  const selected = shelfIdsForAlbum(state.collection, album, state.shelves);
  const available = state.shelves.filter(shelf => !isSystemShelf(shelf.id));
  $('#album-shelf-options').innerHTML = available.length ? available.map(shelf => `<label class="shelf-check"><input type="checkbox" name="shelfIds" value="${shelf.id}" ${selected.includes(shelf.id) ? 'checked' : ''} /><span>${escapeHTML(shelf.name)}</span></label>`).join('') : '<p class="form-hint">Create a shelf to start organising. This album stays in All records.</p>';
}

function persistAlbumShelves() {
  const status = $('#album-shelves-status');
  try {
    const next = setAlbumShelves(state, state.selectedId, new FormData($('#album-shelves-form')).getAll('shelfIds'));
    writeLibrary(storage, next);
    Object.assign(state, next);
    renderLibrary();
    status.textContent = 'Shelves saved. This album stays in All records too.';
    status.classList.remove('membership-error');
    $('#retry-shelves-save').hidden = true;
    return true;
  } catch {
    status.textContent = 'Could not save shelf changes. Your selection is still here; please retry saving.';
    status.classList.add('membership-error');
    $('#retry-shelves-save').hidden = false;
    return false;
  }
}

function persistNote({ force = false } = {}) {
  if (!state.albums.some(album => album.id === state.selectedId)) return null;
  const entry = personalEntry(state.collection, state.selectedId);
  const note = $('#album-note').value;
  if (note !== entry.note || force) {
    const saved = saveEntry(state.selectedId, { note });
    $('#note-storage').textContent = saved ? 'Saved in this browser' : 'This visit only — could not save';
    return saved;
  }
  return null;
}

$('#shelf-navigation').addEventListener('click', event => {
  if (event.target.closest('#new-shelf-button')) { openShelfEditor(); return; }
  const button = event.target.closest('[data-shelf]');
  if (!button) return;
  state.shelf = button.dataset.shelf;
  renderLibrary();
  document.querySelector(`[data-shelf="${state.shelf}"]`).focus();
});
function setTypeFilter(type) {
  state.type = type;
  document.querySelectorAll('[data-type]').forEach(item => {
    const selected = item.dataset.type === state.type;
    item.classList.toggle('active', selected);
    item.setAttribute('aria-pressed', String(selected));
  });
}
$('.type-filters').addEventListener('click', event => {
  const button = event.target.closest('[data-type]');
  if (!button) return;
  setTypeFilter(button.dataset.type);
  renderLibrary();
});
$('#search').addEventListener('input', event => { state.search = event.target.value; renderLibrary(); });
function closeFilterDropdowns(except) {
  document.querySelectorAll('.filter-dropdown[open]').forEach(dropdown => {
    if (dropdown !== except) dropdown.open = false;
  });
}
$('.library-controls').addEventListener('click', event => {
  const summary = event.target.closest('summary');
  if (summary) closeFilterDropdowns(summary.parentElement);
  const option = event.target.closest('[data-filter-option]');
  if (!option) return;
  const dropdown = option.closest('.filter-dropdown');
  state[option.dataset.filterOption] = option.dataset.value;
  renderLibrary();
  dropdown.open = false;
  dropdown.querySelector('summary').focus();
});
document.addEventListener('click', event => {
  if (!event.target.closest('.filter-dropdown')) closeFilterDropdowns();
});
$('.library-controls').addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const dropdown = event.target.closest('.filter-dropdown');
  if (!dropdown?.open) return;
  event.preventDefault();
  dropdown.open = false;
  dropdown.querySelector('summary').focus();
});
$('.library-controls').addEventListener('focusout', event => {
  const dropdown = event.target.closest('.filter-dropdown');
  if (event.relatedTarget && dropdown && !dropdown.contains(event.relatedTarget)) dropdown.open = false;
});
function clearLibraryFilters() {
  state.search = '';
  state.rating = 'all';
  state.tag = '';
  $('#search').value = '';
  setTypeFilter('all');
}
$('#clear-library-filters').addEventListener('click', () => {
  clearLibraryFilters();
  renderLibrary();
  $('#search').focus();
});
$('#album-grid').addEventListener('click', event => {
  const button = event.target.closest('[data-album]');
  if (!button) return;
  state.selectedId = button.dataset.album;
  returnFocusId = state.selectedId;
  renderDetail(state.albums.find(album => album.id === state.selectedId));
  dialog.showModal();
});
dialog.addEventListener('click', event => {
  if (event.target.closest('.dialog-close') || event.target === dialog) { persistNote(); dialog.close(); return; }
  const rating = event.target.closest('[data-rating]');
  if (rating || event.target.closest('#clear-rating')) {
    saveEntry(state.selectedId, { rating: rating ? Number(rating.dataset.rating) : 0 });
    renderRating(personalEntry(state.collection, state.selectedId));
    (rating ? document.querySelector(`[data-rating="${rating.dataset.rating}"]`) : document.querySelector('[data-rating="0.5"]')).focus();
    renderLibrary();
  }
  if (event.target.closest('#favourite-button')) {
    const favourite = !personalEntry(state.collection, state.selectedId).favourite;
    saveEntry(state.selectedId, { favourite });
    $('#favourite-button').setAttribute('aria-pressed', String(favourite));
    $('#favourite-button').textContent = favourite ? '♥ Kept close' : '♡ Favourite';
    renderLibrary();
  }
  if (event.target.closest('#save-note')) {
    const saved = persistNote({ force: true });
    if (saved === true) announce('Listening note saved.');
  }
  if (event.target.closest('#delete-album-button')) {
    $('#delete-album-confirmation').hidden = false;
    $('#delete-album-button').setAttribute('aria-expanded', 'true');
    $('#cancel-delete-album').focus();
  }
  if (event.target.closest('#cancel-delete-album')) {
    $('#delete-album-confirmation').hidden = true;
    $('#delete-album-button').setAttribute('aria-expanded', 'false');
    $('#delete-album-button').focus();
  }
  if (event.target.closest('#confirm-delete-album')) deleteSelectedAlbum();
  if (event.target.closest('#create-shelf-from-album')) {
    openShelfEditor({ albumId: state.selectedId, pendingIds: new FormData($('#album-shelves-form')).getAll('shelfIds') });
  }
});

function deleteSelectedAlbum() {
  persistNote();
  const change = removeAlbum(state, state.selectedId);
  try {
    writeLibrary(storage, change.library);
  } catch {
    $('#delete-album-error').textContent = 'Your browser could not save this deletion. The album is still on your shelf. Please try again.';
    $('#delete-album-error').hidden = false;
    return;
  }
  Object.assign(state, change.library);
  detailArtworkPicker?.dispose();
  dialog.close();
  renderLibrary();
  const undo = () => {
    const restored = restoreAlbum(state, change.removed);
    try { writeLibrary(storage, restored); } catch {
      announce('Could not restore the album. Please try again.', { label: 'Undo', run: undo });
      return;
    }
    Object.assign(state, restored);
    renderLibrary();
    (document.querySelector(`[data-album="${change.removed.album.id}"]`) || document.querySelector(`[data-shelf="${state.shelf}"]`)).focus();
    announce(`${change.removed.album.title} restored.`);
  };
  announce(`${change.removed.album.title} deleted.`, { label: 'Undo', run: undo });
}
dialog.addEventListener('input', event => {
  if (event.target.id === 'album-note') $('#note-storage').textContent = 'Unsaved changes';
  if (event.target.id === 'album-tags') event.target.setCustomValidity('');
});
dialog.addEventListener('change', event => {
  if (event.target.matches('#album-shelf-options input[name="shelfIds"]')) persistAlbumShelves();
});

dialog.addEventListener('submit', event => {
  if (event.target.id === 'album-shelves-form') {
    event.preventDefault();
    if (persistAlbumShelves()) announce('Your shelves are saved.');
    return;
  }
  if (event.target.id !== 'album-tags-form') return;
  event.preventDefault();
  let tags;
  try { tags = parseTags($('#album-tags').value); } catch (error) {
    $('#album-tags').setCustomValidity(error.message);
    $('#album-tags').reportValidity();
    return;
  }
  const saved = saveEntry(state.selectedId, { tags });
  $('#album-tags').value = tags.join(', ');
  renderTags(state.albums.find(album => album.id === state.selectedId));
  renderLibrary();
  if (saved) announce('Your tags are saved.');
});
// Save on leaving the field or closing, including the Escape key.
dialog.addEventListener('focusout', event => {
  if (event.target.id === 'album-note' && event.relatedTarget?.id !== 'save-note') persistNote();
});
dialog.addEventListener('cancel', () => persistNote());
dialog.addEventListener('close', () => {
  detailArtworkPicker?.dispose();
  detailTrackList?.dispose();
  renderLibrary();
  (document.querySelector(`[data-album="${returnFocusId}"]`) || document.querySelector(`[data-shelf="${state.shelf}"]`)).focus();
});

function openAddAlbum(event) {
  addReturnTarget = event.currentTarget;
  addTargetId = state.shelf;
  addMethod = null;
  librarySelection.clear();
  libraryForm.reset();
  $('#library-album-error').hidden = true;
  $('#library-target-shelf').innerHTML = '<option value="" disabled>Choose a shelf…</option>' + state.shelves.filter(shelf => shelf.id !== 'all').map(shelf => `<option value="${shelf.id}">${escapeHTML(shelf.name)}</option>`).join('');
  $('#library-target-shelf').value = addTargetId === 'all' ? '' : addTargetId;
  addForm.hidden = true;
  libraryForm.hidden = true;
  $('#find-new-album').setAttribute('aria-pressed', 'false');
  $('#choose-library-albums').setAttribute('aria-pressed', 'false');
  updateAddHeading();
  addForm.reset();
  addedAlbumId = null;
  $('#add-album-error').hidden = true;
  addForm.querySelectorAll('input').forEach(input => input.setCustomValidity(''));
  const target = state.shelves.find(shelf => shelf.id === addTargetId);
  const defaultShelf = state.shelves.find(shelf => shelf.id === 'to-explore');
  $('.add-storage-note').textContent = addTargetId !== 'all' ? `Added to ${target.name} and All records. Saved in this browser.` : defaultShelf ? `Added to All records and ${defaultShelf.name}. Saved in this browser.` : 'Added to All records. Saved in this browser.';
  resetAddArtwork();
  albumAutocomplete?.dispose();
  albumAutocomplete = mountAlbumAutocomplete({
    titleInput: $('#new-album-title'),
    artistInput: $('#new-album-artist'),
    onArtistPick: () => resetAddArtwork(),
    onAlbumPick: match => {
      resetAddArtwork({ artworkMBID: match.id, releaseGroupMBID: match.id });
      $('#add-album-error').hidden = true;
    },
  });
  addDialog.showModal();
  $('#find-new-album').focus();
}
$('#add-album-button').addEventListener('click', openAddAlbum);
$('#empty-state-add').addEventListener('click', openAddAlbum);
$('#find-new-album').addEventListener('click', () => chooseAddMethod('new'));
$('#choose-library-albums').addEventListener('click', () => chooseAddMethod('library'));
$('#close-add-album').addEventListener('click', () => addDialog.close());
$('#cancel-add-album').addEventListener('click', () => addDialog.close());
$('#cancel-library-albums').addEventListener('click', () => addDialog.close());
addDialog.addEventListener('click', event => { if (event.target === addDialog) addDialog.close(); });
addDialog.addEventListener('close', () => {
  addArtworkPicker?.dispose();
  albumAutocomplete?.dispose();
  const addedCard = addedAlbumId && document.querySelector(`[data-album="${addedAlbumId}"]`);
  const returnTarget = addReturnTarget?.checkVisibility() ? addReturnTarget : $('#add-album-button');
  (addedCard || returnTarget).focus();
});

// A message from a closed panel should not reappear when that panel is reopened.
for (const modal of [dialog, addDialog, shelfDialog]) {
  modal.addEventListener('close', () => {
    const status = $('#status');
    if (status.parentElement !== modal) return;
    clearTimeout(toastTimer);
    status.classList.remove('visible');
    status.replaceChildren();
    document.body.append(status);
  });
}
addForm.addEventListener('input', event => {
  event.target.setCustomValidity?.('');
  $('#add-album-error').hidden = true;
  if (['new-album-title', 'new-album-artist'].includes(event.target.id)) resetAddArtwork();
});

function resetAddArtwork({ artworkMBID = null, releaseGroupMBID = null } = {}) {
  addArtworkPicker?.dispose();
  draftArtwork = artworkMBID;
  draftReleaseGroup = releaseGroupMBID;
  addArtworkPicker = mountArtworkPicker($('#new-album-artwork'), {
    selectedId: draftArtwork,
    getAlbum: () => createAlbum({ title: $('#new-album-title').value, artist: $('#new-album-artist').value }, 'custom-preview'),
    onPick: id => { draftArtwork = id; if (id) draftReleaseGroup = id; },
  });
}
addForm.addEventListener('submit', event => {
  event.preventDefault();
  albumAutocomplete?.dismiss();
  let album;
  try {
    album = createAlbum({ ...Object.fromEntries(new FormData(addForm)), artworkMBID: draftArtwork, releaseGroupMBID: draftReleaseGroup, addedAt: new Date().toISOString() }, `custom-${crypto.randomUUID()}`);
  } catch (error) {
    const field = addForm.elements.namedItem(error.field);
    if (field) {
      field.setCustomValidity(error.message);
      field.reportValidity();
    } else {
      $('#add-album-error').textContent = 'Could not create this album. Please try again.';
      $('#add-album-error').hidden = false;
    }
    return;
  }
  let next = { ...state, albums: [...state.albums, album] };
  try {
    // Save first: a failed write leaves the filled form open so no details are lost.
    if (addTargetId !== 'all') next = addAlbumsToShelf(next, addTargetId, [album.id]);
    writeLibrary(storage, next);
  } catch {
    $('#add-album-error').textContent = 'Your browser could not save this album. Allow site storage and try again. Your details are still here.';
    $('#add-album-error').hidden = false;
    return;
  }
  Object.assign(state, next);
  state.shelf = addTargetId;
  clearLibraryFilters();
  renderLibrary();
  addedAlbumId = album.id;
  addDialog.close();
  announce(`${album.title} added to your shelf.`);
});

function updateAddHeading() {
  const id = addMethod === 'library' ? $('#library-target-shelf').value : addTargetId;
  const target = state.shelves.find(shelf => shelf.id === id);
  $('#add-album-title').textContent = target && id !== 'all' ? `Add to ${target.name}.` : 'Add to your library.';
  $('#add-album-description').textContent = addMethod === 'library' ? 'Choose a destination and select albums you’ve already saved.' : addMethod === 'new' ? 'Search by title or artist, or enter an album yourself.' : 'Find a new discovery, or choose albums already in your library.';
}

function chooseAddMethod(method) {
  addMethod = method;
  albumAutocomplete?.dismiss();
  $('#find-new-album').setAttribute('aria-pressed', String(method === 'new'));
  $('#choose-library-albums').setAttribute('aria-pressed', String(method === 'library'));
  addForm.hidden = method !== 'new';
  libraryForm.hidden = method !== 'library';
  updateAddHeading();
  if (method === 'new') {
    resetAddArtwork({ artworkMBID: draftArtwork, releaseGroupMBID: draftReleaseGroup });
    $('#new-album-title').focus();
  } else {
    addArtworkPicker?.dispose();
    renderLibraryPicker();
    ($('#library-target-shelf').value ? $('#library-album-search') : $('#library-target-shelf')).focus();
  }
}

function isOnPickerShelf(album) {
  const id = $('#library-target-shelf').value;
  return id === 'favourites' ? personalEntry(state.collection, album.id).favourite : shelfIdsForAlbum(state.collection, album, state.shelves).includes(id);
}

function updateLibrarySelection() {
  $('#library-selection-count').textContent = `${librarySelection.size} selected`;
  $('#clear-library-selection').hidden = librarySelection.size === 0;
  $('#add-library-albums').disabled = !librarySelection.size || !$('#library-target-shelf').value;
  $('#add-library-albums').textContent = librarySelection.size ? `Add ${librarySelection.size} ${librarySelection.size === 1 ? 'album' : 'albums'}` : 'Add selected albums';
}

function renderLibraryPicker() {
  const query = $('#library-album-search').value.trim().toLowerCase();
  for (const album of state.albums) if (isOnPickerShelf(album)) librarySelection.delete(album.id);
  const matches = state.albums.filter(album => `${album.title} ${album.artist} ${tagsForAlbum(state.collection, album).join(' ')}`.toLowerCase().includes(query));
  $('#library-album-options').innerHTML = matches.map(album => {
    const already = isOnPickerShelf(album);
    return `<label class="library-album-row ${already ? 'already-added' : ''}"><input type="checkbox" data-library-album="${album.id}" ${already || librarySelection.has(album.id) ? 'checked' : ''} ${already ? 'disabled' : ''} /><span class="library-album-artwork" aria-hidden="true">${coverArtwork(album)}</span><span class="library-album-copy"><strong>${escapeHTML(album.title)}</strong><span>${escapeHTML(album.artist)}</span>${already ? '<small>Already added</small>' : ''}</span></label>`;
  }).join('');
  $('#library-album-empty').hidden = matches.length > 0;
  $('#library-album-empty').textContent = state.albums.length ? 'No matching albums in your library.' : 'Your library is empty. Choose Find a new album to begin.';
  updateLibrarySelection();
}

$('#library-album-search').addEventListener('input', renderLibraryPicker);
$('#library-target-shelf').addEventListener('change', () => {
  $('#library-album-error').hidden = true;
  updateAddHeading();
  renderLibraryPicker();
});
$('#library-album-options').addEventListener('change', event => {
  const input = event.target.closest('[data-library-album]');
  if (!input || input.disabled) return;
  if (input.checked) librarySelection.add(input.dataset.libraryAlbum);
  else librarySelection.delete(input.dataset.libraryAlbum);
  $('#library-album-error').hidden = true;
  updateLibrarySelection();
});
$('#clear-library-selection').addEventListener('click', () => { librarySelection.clear(); renderLibraryPicker(); });
libraryForm.addEventListener('submit', event => {
  event.preventDefault();
  const id = $('#library-target-shelf').value;
  const count = librarySelection.size;
  let next;
  try {
    next = addAlbumsToShelf(state, id, [...librarySelection]);
    writeLibrary(storage, next);
  } catch {
    $('#library-album-error').textContent = 'Could not add these albums. Your selection is still here; please try again.';
    $('#library-album-error').hidden = false;
    return;
  }
  Object.assign(state, next);
  state.shelf = id;
  clearLibraryFilters();
  renderLibrary();
  const name = state.shelves.find(shelf => shelf.id === id).name;
  addDialog.close();
  announce(`${count} ${count === 1 ? 'album' : 'albums'} added to ${name}.`);
});

function openShelfEditor(context = {}) {
  const existing = context.id && state.shelves.find(shelf => shelf.id === context.id);
  if (context.id && (!existing || isSystemShelf(context.id))) return;
  shelfContext = context;
  shelfReturnTarget = document.activeElement;
  $('#shelf-form').reset();
  $('#shelf-name').setCustomValidity('');
  $('#shelf-name').value = existing?.name || '';
  $('#shelf-description-input').value = existing?.description || '';
  const selectedCover = normaliseShelfCover(existing?.cover, existing || { name: '', icon: 'shelf' });
  $('#shelf-cover-picker').innerHTML = shelfCovers.map(cover => `<label class="shelf-cover-choice"><input type="radio" name="cover" value="${cover.id}" ${cover.id === selectedCover ? 'checked' : ''} required /><span><img src="${cover.src}" alt="" width="2172" height="724" /><span>${cover.name}</span></span></label>`).join('') + `<label class="shelf-cover-choice no-cover-choice"><input type="radio" name="cover" value="none" ${selectedCover === null ? 'checked' : ''} required /><span>No cover</span></label>`;
  const selectedIcon = normaliseShelfIcon(existing?.icon);
  $('#shelf-icon-picker').innerHTML = shelfIcons.map(icon => `<label class="shelf-icon-choice"><input type="radio" name="icon" value="${icon.id}" ${icon.id === selectedIcon ? 'checked' : ''} required /><span>${shelfIconMarkup(icon.id)}<span>${icon.label}</span></span></label>`).join('');
  $('#shelf-dialog-title').textContent = existing ? 'Edit your shelf.' : 'Create a shelf.';
  $('#save-shelf-button').textContent = existing ? 'Save changes' : 'Create shelf';
  $('#shelf-dialog-description').textContent = existing
    ? 'Give this collection a little personality. Your albums stay connected.'
    : context.albumId ? 'Name your new shelf. This album will be added to it along with your current selections.'
      : 'Choose an icon and tell the story behind your collection.';
  $('#shelf-delete-section').hidden = !existing;
  $('#delete-shelf-confirmation').hidden = true;
  $('#delete-shelf-button').setAttribute('aria-expanded', 'false');
  $('#shelf-form-error').hidden = true;
  if (existing) $('#delete-shelf-description').textContent = `Delete “${existing.name}”? Only this shelf is removed. Its albums, ratings, and notes stay in All records.`;
  shelfDialog.showModal();
  if (existing) $('#shelf-name').select();
  if (context.focusCover) $('#shelf-cover-picker input:checked').focus();
}

$('#edit-shelf-button').addEventListener('click', () => openShelfEditor({ id: state.shelf }));
$('#change-shelf-cover').addEventListener('click', () => openShelfEditor({ id: state.shelf, focusCover: true }));
$('#close-shelf-dialog').addEventListener('click', () => shelfDialog.close());
$('#cancel-shelf-dialog').addEventListener('click', () => shelfDialog.close());
shelfDialog.addEventListener('click', event => { if (event.target === shelfDialog) shelfDialog.close(); });
shelfDialog.addEventListener('close', () => {
  const fallback = $('#edit-shelf-button').hidden ? document.querySelector(`[data-shelf="${state.shelf}"]`) : $('#edit-shelf-button');
  const target = shelfReturnTarget?.isConnected && shelfReturnTarget.getClientRects().length ? shelfReturnTarget : fallback;
  target?.focus();
});
$('#shelf-name').addEventListener('input', () => {
  $('#shelf-name').setCustomValidity('');
  $('#shelf-form-error').hidden = true;
});
$('#shelf-form').addEventListener('input', () => { $('#shelf-form-error').hidden = true; });
$('#shelf-form').addEventListener('submit', event => {
  event.preventDefault();
  const isEdit = Boolean(shelfContext.id);
  const id = shelfContext.id || `shelf-${crypto.randomUUID()}`;
  let next;
  try {
    const form = new FormData($('#shelf-form'));
    const cover = form.get('cover');
    const details = { icon: form.get('icon'), description: $('#shelf-description-input').value, cover: cover === 'none' ? null : cover };
    next = isEdit ? updateShelf(state, id, { name: $('#shelf-name').value, ...details }) : addShelf(state, $('#shelf-name').value, id, details);
    if (!isEdit && shelfContext.albumId) next = setAlbumShelves(next, shelfContext.albumId, [...shelfContext.pendingIds, id]);
  } catch (error) {
    $('#shelf-form-error').textContent = error.message;
    $('#shelf-form-error').hidden = false;
    return;
  }
  try { writeLibrary(storage, next); } catch {
    $('#shelf-form-error').textContent = 'Could not save this shelf. Your details are still here. Please try again.';
    $('#shelf-form-error').hidden = false;
    return;
  }
  Object.assign(state, next);
  if (!isEdit && !shelfContext.albumId) {
    state.shelf = id;
    clearLibraryFilters();
  }
  renderLibrary();
  if (shelfContext.albumId && dialog.open) {
    const album = state.albums.find(record => record.id === shelfContext.albumId);
    if (album) renderAlbumShelves(album);
    $('#album-shelves-status').textContent = 'New shelf created and your album added.';
  }
  const name = state.shelves.find(shelf => shelf.id === id).name;
  shelfDialog.close();
  announce(isEdit ? `${name} updated.` : `${name} created.`);
});
$('#delete-shelf-button').addEventListener('click', () => {
  $('#delete-shelf-confirmation').hidden = false;
  $('#delete-shelf-button').setAttribute('aria-expanded', 'true');
  $('#keep-shelf-button').focus();
});
$('#keep-shelf-button').addEventListener('click', () => {
  $('#delete-shelf-confirmation').hidden = true;
  $('#delete-shelf-button').setAttribute('aria-expanded', 'false');
  $('#delete-shelf-button').focus();
});
$('#confirm-delete-shelf').addEventListener('click', () => {
  let next;
  const name = state.shelves.find(shelf => shelf.id === shelfContext.id)?.name;
  try {
    next = removeShelf(state, shelfContext.id);
    writeLibrary(storage, next);
  } catch {
    $('#shelf-form-error').textContent = 'Could not delete this shelf. Your albums and shelf are unchanged. Please try again.';
    $('#shelf-form-error').hidden = false;
    return;
  }
  Object.assign(state, next);
  state.shelf = 'all';
  clearLibraryFilters();
  renderLibrary();
  shelfDialog.close();
  announce(`${name} deleted. Your albums are still in All records.`);
});
// If remote artwork disappears, the illustration underneath remains usable.
document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains('cover-image')) event.target.remove();
}, true);
renderLibrary();
