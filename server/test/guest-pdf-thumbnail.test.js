"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createGuestPdfThumbnail, guestPdfThumbnailEligible, parseGuestThumbnailManifest } = require("../src/services/guestPdfThumbnail");
const node = { nodeId: "fixture-pdf", parentNodeId: "fixture-folder", sizeBytes: 1234, kind: "file", mimeType: "application/pdf", modifiedTime: "2026-12-29T00:00:00.000Z" };
const receipt = { nodeId: node.nodeId, parentId: node.parentNodeId, sizeBytes: node.sizeBytes, modifiedTime: node.modifiedTime, approval: "explicit-public-first-page" };
const receipts = parseGuestThumbnailManifest(JSON.stringify([receipt]));
const jpeg = Buffer.from([255,216,255,224,0,0,255,217]);

test("guest thumbnail eligibility requires explicit clearance, public ancestry and exact version", () => {
  assert.equal(guestPdfThumbnailEligible(node, false, receipts), false);
  assert.equal(guestPdfThumbnailEligible(node, true, receipts), true);
  assert.equal(guestPdfThumbnailEligible(node, true, {}), false);
  for (const patch of [{kind:"folder"}, {mimeType:"application/zip"}, {modifiedTime:null}, {parentNodeId:"other"}, {sizeBytes:1}, {ancestors:[{name:"Year 2"}]}, {protected:true}, {held:true}]) {
    assert.equal(guestPdfThumbnailEligible({...node,...patch}, true, receipts), false);
  }
});
test("public raster fetch coalesces requests and invalidates on source version change", async () => {
  let calls = 0;
  let time = 0;
  const get = createGuestPdfThumbnail({ receipts, enabled: () => true, now: () => time, load: async (id, options) => {
    calls++; assert.equal(id,node.nodeId); assert.equal(options.width,320); assert.equal(options.maxBytes,512*1024);
    return { mimeType:"image/jpeg",buffer:jpeg };
  }});
  const results = await Promise.all(Array.from({length:16}, () => get(node.nodeId,node)));
  assert.equal(calls,1);
  assert.ok(results.every(x=>x.bytes.equals(jpeg)));
  assert.equal((await get(node.nodeId,node)).mimeType,"image/jpeg");
  assert.equal(calls,1);
  assert.equal(await get(node.nodeId,{...node,modifiedTime:"2026-12-29T00:00:01.000Z"}),null);
  assert.equal(calls,1);
  time = 60001;
  await get(node.nodeId,node);
  assert.equal(calls,2);
});
test("rejects non-raster, mislabeled and oversized data and wrong identity", async () => {
  for (const result of [{mimeType:"image/jpeg",buffer:Buffer.from("%PDF-1.7")},
    {mimeType:"image/png",buffer:jpeg},{mimeType:"image/jpeg",buffer:Buffer.concat([jpeg,Buffer.alloc(512*1024)])}]) {
    const get = createGuestPdfThumbnail({receipts,enabled:()=>true,load:async()=>result});
    assert.equal(await get(node.nodeId,node),null);
    assert.equal(await get("other",node),null);
  }
});
test("switch off stops warm public thumbnail reads", async () => {
  let active = true;
  const get = createGuestPdfThumbnail({receipts,enabled:()=>active,load:async()=>({mimeType:"image/jpeg",buffer:jpeg})});
  assert.ok(await get(node.nodeId,node));
  active = false;
  assert.equal(await get(node.nodeId,node),null);
});

test("deadline aborts stalled slots, rejects late data and restores capacity", async () => {
  const many = Array.from({length:9}, (_,i) => ({...node,nodeId:"fixture-"+i}));
  const approvals = parseGuestThumbnailManifest(JSON.stringify(many.map(n => ({...receipt,nodeId:n.nodeId}))));
  let stalled=0, aborted=0;
  const get = createGuestPdfThumbnail({receipts:approvals,deadlineMs:20,enabled:()=>true,
    load:async(id,{signal})=> {
      if (id === many[8].nodeId) return {mimeType:"image/jpeg",buffer:jpeg};
      stalled++;
      return new Promise(resolve=>signal.addEventListener("abort",()=>{aborted++;resolve({mimeType:"image/jpeg",buffer:jpeg});},{once:true}));
    }});
  const pending=many.slice(0,8).map(n=>get(n.nodeId,n));
  assert.equal(await get(many[8].nodeId,many[8]),null);
  for (const value of await Promise.all(pending)) assert.equal(value,null);
  assert.equal(stalled,8);
  assert.equal(aborted,8);
  assert.ok(await get(many[8].nodeId,many[8]));
});

test("provider uses one abort signal for OAuth, metadata and raster and refuses unexpected destinations", async () => {
  const { createGuestThumbnailProvider } = require("../src/services/guestThumbnailProvider");
  const config=()=>({clientId:"fake",clientSecret:"fake",refreshToken:"fake"});
  const opts={maxBytes:512*1024,expectedModifiedTime:node.modifiedTime,expectedParentId:node.parentNodeId,
    expectedSizeBytes:node.sizeBytes,width:320,signal:new AbortController().signal};
  const meta={mimeType:"application/pdf",modifiedTime:node.modifiedTime,parents:[node.parentNodeId],
    size:String(node.sizeBytes),thumbnailLink:"https://lh3.googleusercontent.com/fixture=s400"};
  const calls=[];
  const get=createGuestThumbnailProvider({config,fetchImpl:async (url,request)=>{
    calls.push(String(url)); assert.equal(request.signal,opts.signal); assert.equal(request.redirect,"error");
    if(calls.length===1) return Response.json({access_token:"synthetic"});
    if(calls.length===2) return Response.json(meta);
    return new Response(jpeg,{headers:{"content-type":"image/jpeg"}});
  }});
  assert.deepEqual(await get(node.nodeId,opts),{mimeType:"image/jpeg",buffer:jpeg});
  assert.equal(calls.length,3);
  assert.equal(calls[2],"https://lh3.googleusercontent.com/fixture=s320");
  let count=0;
  const reject=createGuestThumbnailProvider({config,fetchImpl:async()=>{
    count++;
    return count===1?Response.json({access_token:"synthetic"}):Response.json({...meta,thumbnailLink:"https://example.com/image"});
  }});
  assert.equal(await reject(node.nodeId,opts),null);
  assert.equal(count,2);
});

for (const stallAt of [1,2,3]) test("provider aborts stalled stage "+stallAt, async()=>{
  const { createGuestThumbnailProvider }=require("../src/services/guestThumbnailProvider");
  const controller=new AbortController();
  let count=0, aborted=false;
  const get=createGuestThumbnailProvider({config:()=>({clientId:"fake",clientSecret:"fake",refreshToken:"fake"}),
    fetchImpl:async(url,{signal})=>{
      count++;
      if(count===stallAt) return new Promise((_,reject)=>signal.addEventListener("abort",()=>{aborted=true;reject(signal.reason);},{once:true}));
      return count===1?Response.json({access_token:"synthetic"}):Response.json({mimeType:"application/pdf",
        modifiedTime:node.modifiedTime,parents:[node.parentNodeId],size:String(node.sizeBytes),thumbnailLink:"https://lh3.googleusercontent.com/fixture"});
    }});
  const work=get(node.nodeId,{maxBytes:524288,expectedModifiedTime:node.modifiedTime,expectedParentId:node.parentNodeId,
    expectedSizeBytes:node.sizeBytes,width:320,signal:controller.signal});
  const waitUntilStage=async()=>{while(count<stallAt) await new Promise(r=>setTimeout(r,1));};
  await waitUntilStage();
  controller.abort();
  assert.equal(await work,null);
  assert.equal(aborted,true);
  assert.equal(count,stallAt);
});
