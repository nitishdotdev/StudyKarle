"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {createHash,randomUUID}=require("node:crypto");
const {sourceFingerprint,parseEnrollment,parseEnrollmentSlices,ownerThumbnailEligible,OWNER_ATTESTATION,createOwnerThumbnails}=require("../src/services/ownerGuestThumbnail");
const {createOwnerPageProvider}=require("../src/services/guestThumbnailProvider");
const {renderOwnerPageOne,isSafeRaster,inspectChildRss}=require("../src/services/ownerPageOneRender");

const node={nodeId:"fixture-owner",parentNodeId:"fixture-unit",kind:"file",mimeType:"application/pdf",sizeBytes:1234,
  modifiedTime:"2026-12-29T00:00:00.000Z",path:"Year 1/Notes/Mechanics/Unit 5/Original note.pdf"};
const uuid=randomUUID();
const fingerprint=sourceFingerprint(node);
const enrollment=parseEnrollment(JSON.stringify([{resourceId:uuid,fingerprint,approval:OWNER_ATTESTATION}]));
test("owner enrollment pins exact opaque UUID and metadata, excludes uncertain categories and stale/moved versions",()=>{
  assert.match(fingerprint,/^[a-f0-9]{64}$/);
  assert.equal(ownerThumbnailEligible(uuid,fingerprint,true,enrollment),true);
  assert.equal(ownerThumbnailEligible(uuid,fingerprint,false,enrollment),false);
  assert.equal(ownerThumbnailEligible(randomUUID(),fingerprint,true,enrollment),false);
  for (const patch of [{sizeBytes:1},{modifiedTime:null},{mimeType:"application/zip"},{kind:"folder"},{held:true},
    {path:"Year 1/Notes/Mechanics/Unit 5/ABESIT paper.pdf"},{path:"Year 2/Notes/MIET/Unit 1/Note.pdf"},
    {path:"Year 1/Quesn/PYQ.pdf"},{path:"Year 1/Notes/Mechanics/Teacher/Note.pdf"},{path:"Payments/receipt.pdf"}]) {
    assert.equal(sourceFingerprint({...node,...patch}),null);
  }
  for(const patch of [{modifiedTime:"2026-12-29T00:01:00.000Z"},{parentNodeId:"other-folder"},{sizeBytes:1235},{path:node.path.replace("Unit 5","Unit 4")}])
    assert.equal(ownerThumbnailEligible(uuid,sourceFingerprint({...node,...patch}),true,enrollment),false);
  assert.equal(Object.keys(parseEnrollment(JSON.stringify([{resourceId:uuid,fingerprint,approval:"unverified"}]))).length,0);
});

function syntheticPdf() {
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 5 0 R >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 6 0 R >>",
    ...["1 0 0 rg 0 0 100 100 re f","0 0 1 rg 0 0 100 100 re f"].map(c=>"<< /Length "+c.length+" >>\nstream\n"+c+"\nendstream")
  ];
  let doc="%PDF-1.4\n";const offsets=[0];
  for(const [i,obj] of objects.entries()){offsets.push(doc.length);doc+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";}
  const xref=doc.length;
  doc+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n";
  for(const offset of offsets.slice(1))doc+=String(offset).padStart(10,"0")+" 00000 n \n";
  doc+="trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return Buffer.from(doc);
}

test("RSS monitor distinguishes exited children from unreadable or excessive live RSS",()=>{
  const gone=()=>{throw Object.assign(new Error("fixture"),{code:"ENOENT"});};
  assert.equal(inspectChildRss(gone,()=>false),"exited");
  assert.equal(inspectChildRss(gone,()=>true),"rss-unavailable");
  assert.equal(inspectChildRss(()=> "State:\tZ (zombie)\n",()=>true),"exited");
  assert.equal(inspectChildRss(()=> "State:\tS (sleeping)\n",()=>true),"rss-unavailable");
  assert.equal(inspectChildRss(()=> "State:\tR (running)\n",()=>true,undefined,()=> "0 0 0 0 0 0 0"),"ok");
  assert.equal(inspectChildRss(()=> "State:\tR (running)\n",()=>true,undefined,()=> "1 1 0 0 0 0 0"),"rss-unavailable");
  assert.equal(inspectChildRss(()=> "VmRSS:\t150000 kB\n",()=>true),"ok");
  assert.equal(inspectChildRss(()=> "VmRSS:\t160000 kB\n",()=>true),"rss-limit");
});
test("actual isolated renderer emits first page only, never original or second page",async()=>{
  const reasons=[];
  const image=await renderOwnerPageOne(syntheticPdf(),{onDiagnostic:reason=>reasons.push(reason)});
  assert.ok(isSafeRaster(image),"isolated page-one renderer must be available on the Linux CI runner; "+reasons.join(","));
  assert.ok(image.length<=1024,"simple synthetic page is compressed below 1 KiB");
  assert.doesNotMatch(image.toString("ascii"),/EXIF|ICCP|XMP /);
  const {loadImage,createCanvas}=require("@napi-rs/canvas");
  const decoded=await loadImage(image);
  assert.equal(decoded.width,100);assert.equal(decoded.height,100);
  const canvas=createCanvas(100,100),ctx=canvas.getContext("2d");
  ctx.drawImage(decoded,0,0);
  const [r,g,b]=ctx.getImageData(50,50,1,1).data;
  assert.ok(r>240&&g<20&&b<20,"red first page, not blue second page");
  assert.equal(await renderOwnerPageOne(Buffer.from("invalid document")),null);
  assert.equal(await renderOwnerPageOne(Buffer.alloc(6*1024*1024+1)),null);
});

test("provider validates current version, parent, size and hash before rendering",async()=>{
  const pdf=syntheticPdf(),hash=createHash("sha256").update(pdf).digest("hex");
  const meta={id:node.nodeId,trashed:false,mimeType:"application/pdf",parents:[node.parentNodeId],
    size:String(pdf.length),modifiedTime:node.modifiedTime,version:"7",sha256Checksum:hash};
  const config=()=>({clientId:"fake",clientSecret:"fake",refreshToken:"fake"});
  for(const mode of ["ok","moved","changed","wrong-hash","no-hash"]){
    let calls=0,rendered=0;
    const controller=new AbortController();
    const provider=createOwnerPageProvider({config,fetchImpl:async(url,options)=>{
      calls++;assert.equal(options.signal,controller.signal);assert.equal(options.redirect,"error");
      if(calls===1)return Response.json({access_token:"fixture"});
      if(calls===2)return Response.json(mode==="moved"?{...meta,parents:["other"]}:mode==="no-hash"?{...meta,sha256Checksum:undefined}:mode==="wrong-hash"?{...meta,sha256Checksum:"a".repeat(64)}:meta);
      if(calls===3){assert.match(String(url),/\?alt=media$/);return new Response(pdf,{headers:{"content-type":"application/pdf"}});}
      if(calls===4)return Response.json(mode==="changed"?{...meta,version:"8"}:meta);
      assert.fail("unexpected request");
    },render:async(bytes,options)=>{rendered++;assert.deepEqual(bytes,pdf);assert.equal(options.signal,controller.signal);return Buffer.from("synthetic");}});
    const result=await provider(node.nodeId,{expectedParentId:node.parentNodeId,expectedSizeBytes:pdf.length,
      expectedModifiedTime:node.modifiedTime,signal:controller.signal});
    assert.equal(rendered,mode==="ok"?1:0);
    assert.equal(Boolean(result),mode==="ok");
  }
});

test("guest page-one cache fails closed, one flight, no document bytes",async()=>{
  const image={mimeType:"image/webp",bytes:require("./private-thumbnail-fixture").bytes[160]};
  let calls=0, now=100;
  const active=()=>true;
  const get=createOwnerThumbnails({active,enrollment,now:()=>now,minimumGapMs:0,load:async()=>{calls++;return image;}});
  const publicNode={...node,ownerGuestThumbnailKey:fingerprint};
  assert.equal(await get(randomUUID(),publicNode),null);
  const results=await Promise.all([get(uuid,publicNode),get(uuid,publicNode)]);
  assert.equal(calls,1);assert.deepEqual(results,[image,image]);
  assert.deepEqual(await get(uuid,publicNode),image);assert.equal(calls,1);
  assert.equal(await get(uuid,{...publicNode,ownerGuestThumbnailKey:"0".repeat(64)}),null);
  now+=300001;
  assert.deepEqual(await get(uuid,publicNode),image);assert.equal(calls,2);
});

test("temporary owner renderer contention is retryable but missing eligibility and exhausted budget are not", async()=>{
  const image={mimeType:"image/webp",bytes:require("./private-thumbnail-fixture").bytes[160]};
  const other=randomUUID(), otherNode={...node,nodeId:"fixture-other",ownerGuestThumbnailKey:null};
  otherNode.ownerGuestThumbnailKey=sourceFingerprint(otherNode);
  const enroll=parseEnrollment(JSON.stringify([{resourceId:uuid,fingerprint,approval:OWNER_ATTESTATION},
    {resourceId:other,fingerprint:otherNode.ownerGuestThumbnailKey,approval:OWNER_ATTESTATION}]));
  let now=0, release, deferred=0;
  const options={onDeferred:()=>deferred++};
  const retrieve=createOwnerThumbnails({active:()=>true,enrollment:enroll,now:()=>now,
    minimumGapMs:15000,transferBudget:node.sizeBytes,load:()=>new Promise(resolve=>{release=resolve;})});
  const first=retrieve(uuid,{...node,ownerGuestThumbnailKey:fingerprint});
  await Promise.resolve();
  assert.equal(await retrieve(other,otherNode,options),null);assert.equal(deferred,1);
  release(image);assert.deepEqual(await first,image);
  assert.equal(await retrieve(other,otherNode,options),null);assert.equal(deferred,2);
  now=15001;
  assert.equal(await retrieve(other,otherNode,options),null);assert.equal(deferred,2);
  assert.equal(await retrieve(randomUUID(),otherNode,options),null);assert.equal(deferred,2);
});

test("semester generic subject/unit receipts remain version-bound; explicit named and private sources excluded",()=>{
  const subject={...node,path:"Year 1/Sem 2(Chemistry Group)/Chemistry/Theory/Unit 1/Green Chemistry.pdf"};
  const direct={...node,path:"Year 3/Sem 5/DBMS/Unit 4 - Transactions.pdf"};
  assert.match(sourceFingerprint(subject),/^[a-f0-9]{64}$/);
  assert.match(sourceFingerprint(direct),/^[a-f0-9]{64}$/);
  for (const path of [
    "Year 2/Sem 3/CS/Notes/Neha Ma'am/Cyber Security.pdf",
    "Year 2/Sem 3/DS/Data Structures - Quantum.pdf",
    "Year 1/Sem 1(Physics Group)/Notes/Soft Skills/Satish/Notes.pdf",
    "Year 1/Sem 2(Chemistry Group)/Chemistry/Unit 2 - Gateway.pdf",
    "Year 1/Sem 2(Chemistry Group)/Chemistry/Lab(Graphics)/Notes.pdf",
    "Year 2/Sem 3/Private/Handout.pdf",
    "Year 2/Sem 3/Quantum/Unit 1.pdf",
    "Year 2/Sem 3/Gateway/Unit 1.pdf",
    "Year 2/Sem 3/DS/Private.pdf",
    "Year 2/Sem 3/DS/Personal notes.pdf",
    "Year 2/Sem 3/DS/Copy of Unit 4 PDF.pdf",
    "Year 2/Sem 3/DS/Questions.pdf",
    "Year 2/Sem 3/DS/One Shot GW Notes.pdf",
    "Year 2/Sem 3/Handout.pdf",
  ])assert.equal(sourceFingerprint({...node,path}),null,path);
  const expanded=sourceFingerprint(subject);
  const receipt=parseEnrollmentSlices(JSON.stringify([{resourceId:uuid,fingerprint,approval:OWNER_ATTESTATION}]),
    JSON.stringify([{resourceId:randomUUID(),fingerprint:expanded,approval:OWNER_ATTESTATION}]));
  assert.equal(Object.keys(receipt).length,2);
  assert.equal(ownerThumbnailEligible(uuid,expanded,true,receipt),false);
});

test("segmented receipt parser caps each slice and aggregate and rejects duplicates or corrupt secondary",()=>{
  const row=()=>({resourceId:randomUUID(),fingerprint,approval:OWNER_ATTESTATION});
  const make=n=>Array.from({length:n},row);
  const a=make(150),b=make(100);
  assert.equal(Object.keys(parseEnrollmentSlices(JSON.stringify(a),JSON.stringify(b))).length,250);
  assert.equal(Object.keys(parseEnrollmentSlices(JSON.stringify(a),JSON.stringify([...b,row()]))).length,0);
  assert.equal(Object.keys(parseEnrollmentSlices(JSON.stringify([...a,row()]),JSON.stringify([]))).length,0);
  assert.equal(Object.keys(parseEnrollmentSlices(JSON.stringify(a),"{bad json")).length,0);
  assert.equal(Object.keys(parseEnrollmentSlices(JSON.stringify(a),JSON.stringify([a[0]]))).length,0);
  assert.equal(Object.keys(parseEnrollmentSlices(JSON.stringify(a),undefined)).length,150);
});

test("current provider metadata and isolated raster reuse precede source reservation", async () => {
  const { createCanvas } = require("@napi-rs/canvas");
  const canvas = createCanvas(320, 420);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 320, 420);
  assert.equal(await renderOwnerPageOne(canvas.toBuffer("image/png"), { raster: true }), null);
  ctx.fillStyle = "black";
  ctx.fillRect(10, 30, 300, 14);
  const bytes = canvas.toBuffer("image/png");
  const calls = [];
  let saved = null, reservations = 0;
  const provider = createOwnerPageProvider({
    config: () => ({ clientId: "fixture", clientSecret: "fixture", refreshToken: "fixture" }),
    store: {
      currentRaster: async () => saved,
      storePage: async (id, version, image) => { saved = { bytes: image, mime_type: "image/webp", id, version }; },
    },
    fetchImpl: async url => {
      calls.push(String(url));
      if (String(url).includes("oauth2")) return Response.json({ access_token: "fixture" });
      if (String(url).includes("googleusercontent")) return new Response(bytes, { headers: { "content-type": "image/png" } });
      return Response.json({ id: node.nodeId, trashed: false, mimeType: node.mimeType, parents: [node.parentNodeId],
        size: String(node.sizeBytes), modifiedTime: node.modifiedTime, version: "1", sha256Checksum: "a".repeat(64),
        thumbnailLink: "https://lh3.googleusercontent.com/fixture=s220" });
    },
  });
  const opts = { expectedModifiedTime: node.modifiedTime, expectedParentId: node.parentNodeId,
    expectedSizeBytes: node.sizeBytes, signal: new AbortController().signal, reserveSource: () => { reservations++; return false; } };
  assert.ok(isSafeRaster((await provider(node.nodeId, opts))?.bytes));
  assert.equal(saved.version, node.modifiedTime);
  assert.ok(isSafeRaster((await provider(node.nodeId, opts))?.bytes));
  assert.equal(calls.filter(url => url.includes("googleusercontent")).length, 1);
  assert.equal(reservations, 0);
  assert.equal(await provider(node.nodeId, { ...opts, expectedParentId: "moved" }), null);
});
