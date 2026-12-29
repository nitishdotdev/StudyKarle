import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmark } from './benchmark-public.mjs';

test('samples only allowlisted public resources without following redirects or sending credentials', async () => {
  const seen = [];
  let time = 0;
  const result = await benchmark({ samples: 1, now: () => time += 5, fetcher: async (url, options) => {
    seen.push(new URL(url));
    assert.equal(options.redirect, 'manual');
    assert.equal(options.credentials, 'omit');
    assert.ok(!Object.keys(options.headers).some((name) => /authorization|cookie/i.test(name)));
    return new Response('abc');
  } });
  assert.deepEqual(seen.map((u) => u.hostname), Array(4).fill('www.studykarle.me').concat('studykarle-backend-4ppc.onrender.com'));
  assert.ok(seen.every((u) => !u.search && !u.hash && !u.pathname.startsWith('/access')));
  assert.deepEqual(result.homepage[0], { status: 200, headersMs: 5, totalMs: 10, bodyBytes: 3 });
});

test('preserves network failure as missing, not an HTTP status or zero latency', async () => {
  const results = await benchmark({ samples: 1, fetcher: async () => { throw new Error('failed'); } });
  assert.deepEqual(results.homepage[0], { status: null, headersMs: null, totalMs: null, bodyBytes: null });
  await assert.rejects(benchmark({ samples: 6 }), RangeError);
});
