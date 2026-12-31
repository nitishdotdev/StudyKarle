import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

const site = 'https://www.studykarle.me';
const api = 'https://studykarle-backend-4ppc.onrender.com';
const targets = Object.freeze({
  homepage: `${site}/`,
  catalog: `${site}/explore/`,
  year2: `${site}/explore/f/ba992a32-fa9a-49d1-8fa6-c91ded260e38/year-2`,
  coa: `${site}/explore/f/d238c72b-f5f9-4c83-893d-77231a18b1fd/coa`,
  liveness: `${api}/api/health`,
});

const round = (n) => Math.round(n);

export async function benchmark({ fetcher = fetch, now = () => performance.now(), samples = 3 } = {}) {
  if (!Number.isInteger(samples) || samples < 1 || samples > 5) throw new RangeError('Use 1 to 5 samples');
  const observations = {};
  for (const [name, url] of Object.entries(targets)) {
    observations[name] = [];
    for (let i = 0; i < samples; i++) {
      const start = now();
      try {
        const response = await fetcher(url, {
          redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(15_000),
          headers: { accept: name === 'liveness' ? 'application/json' : 'text/html' },
        });
        const headersMs = round(now() - start);
        const bodyBytes = (await response.arrayBuffer()).byteLength;
        observations[name].push({ status: response.status, headersMs, totalMs: round(now() - start), bodyBytes });
      } catch {
        observations[name].push({ status: null, headersMs: null, totalMs: null, bodyBytes: null });
      }
    }
  }
  return observations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const observations = await benchmark();
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), samplesPerRoute: 3, observations }, null, 2));
  if (Object.values(observations).some((rows) => rows.some((row) => row.status !== 200))) process.exitCode = 1;
}
