// Artwork and track lists share one request queue, cache, and cooldown.
export function createMusicBrainzClient({ fetcher = fetch, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  let queue = Promise.resolve();
  let lastRequest = 0;
  const cache = new Map();
  return function request(url, { signal } = {}) {
    const task = queue.catch(() => {}).then(async () => {
      signal?.throwIfAborted();
      if (cache.has(url)) return cache.get(url);
      if (lastRequest > now()) throw new Error('The album service is busy. Please wait a little before trying again.');
      await wait(Math.max(0, 1100 - (now() - lastRequest)));
      signal?.throwIfAborted();
      lastRequest = now();
      let response;
      try {
        response = await fetcher(url, {
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
          headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer',
        });
        // Leave a quiet interval after a response too: slow requests should not
        // cause the next artwork/track request to start immediately afterwards.
        lastRequest = now();
      } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error('Could not reach the album service. Check your connection and try again.');
      }
      if (response.status === 429 || response.status === 503) {
        const retrySeconds = Number(response.headers?.get('Retry-After')) || 15;
        lastRequest = now() + Math.min(Math.max(retrySeconds, 1), 300) * 1000;
        throw new Error('The album service is busy. Please wait a little before trying again.');
      }
      if (!response.ok) throw new Error('Album information is unavailable right now. Please try again later.');
      let data;
      try { data = await response.json(); } catch { throw new Error('The album service returned an unreadable response. Please try again later.'); }
      if (cache.size >= 50) cache.delete(cache.keys().next().value);
      cache.set(url, data);
      return data;
    });
    queue = task;
    return task;
  };
}

export const requestMusicBrainz = createMusicBrainzClient();
