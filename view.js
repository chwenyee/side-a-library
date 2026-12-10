export function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function starsMarkup(rating) {
  return `<span class="stars-display" aria-hidden="true"><span>★★★★★</span><span class="stars-fill" style="width:${rating * 20}%">★★★★★</span></span>`;
}

export function addedDateMarkup(album, includeTime = false) {
  if (!album.addedAt) return '<span class="added-date unknown-date">Added date unknown</span>';
  const options = includeTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' };
  const text = new Intl.DateTimeFormat(undefined, options).format(new Date(album.addedAt));
  return `<span class="added-date">Added <time datetime="${escapeHTML(album.addedAt)}">${escapeHTML(text)}</time></span>`;
}
