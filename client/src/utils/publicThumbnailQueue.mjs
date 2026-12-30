// Public raster work only: one active request, bounded visible subscribers,
// no cross-session persistence, no retry for permanent failures.
export function createPublicThumbnailQueue(load, { maxEntries = 12, maxAttempts = 3,
  retryMs = 15000, timeoutMs = 20000, now = Date.now } = {}) {
  const jobs = new Map();
  let active = null, timer = null;
  function settle(job, image) {
    if (jobs.get(job.url) === job) jobs.delete(job.url);
    for (const sub of job.subs) {
      sub.signal?.removeEventListener("abort", sub.abort);
      sub.resolve(image);
    }
    job.subs.clear();
  }
  function drain() {
    if (active || timer || !jobs.size) return;
    const timestamp = now();
    const job = Array.from(jobs.values()).find(candidate => candidate.nextAt <= timestamp);
    const delay = job ? 0 : Math.min(...Array.from(jobs.values(), candidate => candidate.nextAt)) - timestamp;
    if (delay > 0) {
      timer = setTimeout(() => { timer = null; drain(); }, delay);
      return;
    }

    if (!job.subs.size) { jobs.delete(job.url); drain(); return; }
    const controller = new AbortController();
    active = { job, controller };
    const deadline = setTimeout(() => controller.abort(), timeoutMs);
    job.attempts++;
    Promise.resolve().then(() => load(job.url, controller.signal)).then(result => {
      if (controller.signal.aborted || !job.subs.size) { settle(job, null); return; }
      if (result?.deferred) {
        job.nextAt = now() + retryMs;
        if (job.attempts < maxAttempts) {
          // Rotate the contended row behind other visible rows.
          jobs.delete(job.url);
          jobs.set(job.url, job);
          return;
        }
      }
      settle(job, result?.image || null);
    }).catch(() => settle(job, null)).finally(() => {
      clearTimeout(deadline);
      active = null;
      drain();
    });
  }
  return function request(url, { signal } = {}) {
    return new Promise(resolve => {
      if (!url || signal?.aborted) { resolve(null); return; }
      let job = jobs.get(url);
      if (!job) {
        if (jobs.size >= maxEntries) { resolve(null); return; }
        job = { url, nextAt: 0, attempts: 0, subs: new Set() };
        jobs.set(url, job);
        if (timer) { clearTimeout(timer); timer = null; }
      }
      const sub = { signal, resolve, abort: null };
      sub.abort = () => {
        signal?.removeEventListener("abort", sub.abort);
        job.subs.delete(sub);
        resolve(null);
        if (!job.subs.size) {
          if (active?.job === job) {
            // A new observer must create a fresh job, not join this canceled
            // controller while the actual network operation settles.
            if (jobs.get(url) === job) jobs.delete(url);
            active.controller.abort();
          }
          else {
            jobs.delete(url);
            if (!jobs.size && timer) { clearTimeout(timer); timer = null; }
          }
        }
      };
      job.subs.add(sub);
      signal?.addEventListener("abort", sub.abort, { once: true });
      if (signal?.aborted) sub.abort();
      drain();
    });
  };
}
