import { findArtistSuggestions, findAlbumSuggestions } from './suggestions.js';
import { escapeHTML } from './view.js';

export function mountAlbumAutocomplete({ titleInput, artistInput, onArtistPick, onAlbumPick }) {
  const lifetime = new AbortController();
  const inputs = [titleInput, artistInput];
  let request;
  let timer;
  let generation = 0;
  let activeInput;
  let options = [];
  let highlighted = -1;
  let selectedArtist = null;
  let pickedAlbum = null;
  const isArtist = input => input === artistInput;
  const popup = input => document.getElementById(input.getAttribute('aria-controls')).parentElement;
  const list = input => document.getElementById(input.getAttribute('aria-controls'));
  const status = input => popup(input).querySelector('.suggestion-status');
  const snapshot = () => `${titleInput.value}\n${artistInput.value}`;

  function cancelRequest() {
    clearTimeout(timer);
    request?.abort();
    generation++;
  }

  function closeMenus() {
    for (const input of inputs) {
      popup(input).hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      input.removeAttribute('aria-busy');
    }
    options = [];
    highlighted = -1;
  }

  function dismiss() {
    cancelRequest();
    closeMenus();
  }

  function show(input, message, matches = [], retryable = false) {
    if (activeInput !== input || lifetime.signal.aborted) return;
    closeMenus();
    options = matches;
    status(input).textContent = message;
    popup(input).querySelector('.suggestion-retry').hidden = !retryable;
    list(input).innerHTML = matches.map((match, index) => `<button type="button" role="option" tabindex="-1" id="${input.id}-option-${index}" data-suggestion-index="${index}" aria-selected="false"><strong>${escapeHTML(match.kind === 'artist' ? match.name : match.title)}</strong><span>${escapeHTML(match.kind === 'artist' ? match.detail || 'Artist' : [match.artist, match.year, match.type].filter(Boolean).join(' · '))}</span></button>`).join('');
    popup(input).hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function mark(index) {
    highlighted = index;
    const buttons = list(activeInput).querySelectorAll('[role="option"]');
    buttons.forEach((button, position) => button.setAttribute('aria-selected', String(position === index)));
    activeInput.setAttribute('aria-activedescendant', buttons[index].id);
    buttons[index].scrollIntoView({ block: 'nearest' });
  }

  function choose(index) {
    const match = options[index];
    if (!match) return;
    dismiss();
    if (match.kind === 'artist') {
      selectedArtist = { id: match.id, name: match.name };
      pickedAlbum = null;
      artistInput.value = match.name;
      artistInput.setCustomValidity('');
      onArtistPick(match);
      titleInput.focus();
      schedule(titleInput, 0, true);
    } else {
      pickedAlbum = match;
      titleInput.value = match.title;
      artistInput.value = match.artist;
      inputs.forEach(input => input.setCustomValidity(''));
      onAlbumPick(match);
      // Keep the input focused for keyboard users, with its chosen value intact.
      activeInput.focus();
    }
  }

  function canSearch(input) {
    return isArtist(input) ? artistInput.value.trim().length >= 2
      : titleInput.value.trim().length >= 2 || (titleInput.value.trim() === '' && (selectedArtist || artistInput.value.trim().length >= 2));
  }

  function schedule(input, delay = 650, force = false) {
    cancelRequest();
    closeMenus();
    activeInput = input;
    if (!canSearch(input)) return;
    if (!force && pickedAlbum && pickedAlbum.title === titleInput.value && pickedAlbum.artist === artistInput.value) return;
    const currentGeneration = generation;
    const fields = snapshot();
    timer = setTimeout(async () => {
      request = new AbortController();
      const currentRequest = request;
      show(input, isArtist(input) ? 'Looking for artists…' : 'Looking for albums…');
      input.setAttribute('aria-busy', 'true');
      try {
        const matches = isArtist(input)
          ? await findArtistSuggestions(artistInput.value, { signal: currentRequest.signal })
          : await findAlbumSuggestions({ title: titleInput.value, artist: artistInput.value, artistId: selectedArtist?.id }, { signal: currentRequest.signal });
        if (currentRequest.signal.aborted || lifetime.signal.aborted || generation !== currentGeneration || snapshot() !== fields) return;
        show(input, matches.length ? (isArtist(input) ? 'Choose an artist, then an album.' : 'Choose an album to fill both fields.') : 'No matches yet. Try another spelling, or enter the details yourself.', matches);
      } catch (error) {
        if (!currentRequest.signal.aborted && !lifetime.signal.aborted && generation === currentGeneration && snapshot() === fields) {
          show(input, `${error.message || 'Suggestions are unavailable.'} You can still enter the details yourself.`, [], true);
        }
      } finally {
        if (generation === currentGeneration) input.removeAttribute('aria-busy');
      }
    }, delay);
  }

  for (const input of inputs) {
    input.addEventListener('input', event => {
      pickedAlbum = null;
      if (isArtist(input)) selectedArtist = null;
      if (event.isComposing) { dismiss(); return; }
      schedule(input);
    }, { signal: lifetime.signal });
    input.addEventListener('compositionstart', dismiss, { signal: lifetime.signal });
    input.addEventListener('compositionend', () => schedule(input), { signal: lifetime.signal });
    input.addEventListener('focus', () => schedule(input, 0), { signal: lifetime.signal });
    input.addEventListener('blur', event => {
      if (!popup(input).contains(event.relatedTarget)) dismiss();
    }, { signal: lifetime.signal });
    input.addEventListener('keydown', event => {
      if (event.isComposing) return;
      const open = !popup(input).hidden;
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        if (open && options.length) {
          event.preventDefault();
          mark(event.key === 'ArrowDown' ? (highlighted + 1) % options.length : (highlighted <= 0 ? options.length : highlighted) - 1);
        } else if (!open && canSearch(input)) {
          event.preventDefault();
          schedule(input, 0, true);
        }
      } else if (event.key === 'Enter' && open && options.length) {
        event.preventDefault();
        choose(highlighted < 0 ? 0 : highlighted);
      } else if (event.key === 'Enter' && open && !popup(input).querySelector('.suggestion-retry').hidden) {
        event.preventDefault();
        schedule(input, 0, true);
      } else if (event.key === 'Tab') dismiss();
    }, { signal: lifetime.signal });
    popup(input).addEventListener('mousedown', event => {
      if (event.target.closest('[data-suggestion-index]')) event.preventDefault();
    }, { signal: lifetime.signal });
    popup(input).addEventListener('click', event => {
      const button = event.target.closest('[data-suggestion-index]');
      if (button) choose(Number(button.dataset.suggestionIndex));
      else if (event.target.closest('.suggestion-retry')) { input.focus(); schedule(input, 0, true); }
    }, { signal: lifetime.signal });
  }
  return { dismiss, dispose() { dismiss(); lifetime.abort(); } };
}
