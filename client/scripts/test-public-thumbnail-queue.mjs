import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublicThumbnailQueue } from "../src/utils/publicThumbnailQueue.mjs";

test("temporary contention retries only a bounded visible, deduplicated job", async () => {
  let calls = 0;
  const request = createPublicThumbnailQueue(async () => ++calls === 1 ? { deferred: true } : { image: "raster" }, { retryMs: 5 });
  const [a,b] = await Promise.all([request("/eligible"),request("/eligible")]);
  assert.equal(a,"raster");assert.equal(b,"raster");assert.equal(calls,2);
});
test("concurrency and retry cap stay bounded; permanent failures never retry", async () => {
  let active = 0, peak = 0; const counts = {};
  const request = createPublicThumbnailQueue(async url => {
    active++;peak=Math.max(peak,active);counts[url]=(counts[url]||0)+1;
    await new Promise(resolve=>setTimeout(resolve, 2));active--;
    return url==="busy" ? { deferred: true } : null;
  }, { retryMs: 2, maxAttempts: 3, maxEntries: 2 });
  const answers = await Promise.all([request("busy"),request("permanent"),request("overflow")]);
  assert.deepEqual(answers,[null,null,null]);assert.equal(peak,1);
  assert.deepEqual(counts,{busy:3,permanent:1});
});
test("leaving view cancels a deferred job and shared requests retain active subscribers", async () => {
  let calls = 0;
  const request = createPublicThumbnailQueue(async () => {calls++;return { deferred: true };}, { retryMs: 20 });
  const controller=new AbortController();
  const pending=request("visible",{signal:controller.signal});
  await new Promise(resolve=>setTimeout(resolve,5));
  controller.abort();assert.equal(await pending,null);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(calls,1);

  let release;
  const shared = createPublicThumbnailQueue(()=>new Promise(resolve=>{release=resolve;}));
  const a=new AbortController(),b=new AbortController();
  const first=shared("same",{signal:a.signal}),second=shared("same",{signal:b.signal});
  await Promise.resolve();a.abort();release({image:"raster"});
  assert.equal(await first,null);assert.equal(await second,"raster");
});

test("a returning visible observer never joins an already-aborted flight", async () => {
  const releases=[];
  const request=createPublicThumbnailQueue((url,signal)=>new Promise(resolve=>{releases.push({resolve,signal});}));
  const a=new AbortController();
  const first=request("same",{signal:a.signal});
  await Promise.resolve();a.abort();assert.equal(await first,null);
  const second=request("same");
  assert.equal(releases[0].signal.aborted,true);
  releases[0].resolve(null);
  await new Promise(resolve=>setTimeout(resolve,1));
  assert.equal(releases.length,2);
  releases[1].resolve({image:"new raster"});
  assert.equal(await second,"new raster");
});

test("a deferred source does not block unrelated cached cards", async () => {
  const calls = [];
  const request = createPublicThumbnailQueue(async url => {
    calls.push(url);
    return calls.length === 1 ? { deferred: true } : { image: url };
  }, { retryMs: 10 });
  assert.deepEqual(await Promise.all([request("cold"), request("warm")]), ["cold", "warm"]);
  assert.deepEqual(calls, ["cold", "warm", "cold"]);
});
