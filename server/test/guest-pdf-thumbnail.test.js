"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createGuestPdfThumbnail, guestPdfThumbnailEligible } = require("../src/services/guestPdfThumbnail");
const node = { nodeId: "fixture-pdf", kind: "file", mimeType: "application/pdf", modifiedTime: "2026-12-29T00:00:00.000Z" };
const jpeg = Buffer.from([255,216,255,224,0,0,255,217]);

test("guest thumbnail eligibility is opt-in, PDF-only and versioned", () => {
  assert.equal(guestPdfThumbnailEligible(node, false), false);
  assert.equal(guestPdfThumbnailEligible(node, true), true);
  for (const patch of [{kind:"folder"}, {mimeType:"application/zip"}, {modifiedTime:null}]) {
    assert.equal(guestPdfThumbnailEligible({...node,...patch}, true), false);
  }
});
test("public raster fetch coalesces requests and invalidates on source version change", async () => {
  let calls = 0;
  let time = 0;
  const get = createGuestPdfThumbnail({ enabled: () => true, now: () => time, load: async (id, options) => {
    calls++; assert.equal(id,node.nodeId); assert.equal(options.width,320); assert.equal(options.maxBytes,512*1024);
    return { mimeType:"image/jpeg",buffer:jpeg };
  }});
  const results = await Promise.all(Array.from({length:16}, () => get(node.nodeId,node)));
  assert.equal(calls,1);
  assert.ok(results.every(x=>x.bytes.equals(jpeg)));
  assert.equal((await get(node.nodeId,node)).mimeType,"image/jpeg");
  assert.equal(calls,1);
  await get(node.nodeId,{...node,modifiedTime:"2026-12-29T00:00:01.000Z"});
  assert.equal(calls,2);
  time = 60001;
  await get(node.nodeId,node);
  assert.equal(calls,3);
});
test("rejects non-raster, mislabeled and oversized data and wrong identity", async () => {
  for (const result of [{mimeType:"image/jpeg",buffer:Buffer.from("%PDF-1.7")},
    {mimeType:"image/png",buffer:jpeg},{mimeType:"image/jpeg",buffer:Buffer.concat([jpeg,Buffer.alloc(512*1024)])}]) {
    const get = createGuestPdfThumbnail({enabled:()=>true,load:async()=>result});
    assert.equal(await get(node.nodeId,node),null);
    assert.equal(await get("other",node),null);
  }
});
test("switch off stops warm public thumbnail reads", async () => {
  let active = true;
  const get = createGuestPdfThumbnail({enabled:()=>active,load:async()=>({mimeType:"image/jpeg",buffer:jpeg})});
  assert.ok(await get(node.nodeId,node));
  active = false;
  assert.equal(await get(node.nodeId,node),null);
});
