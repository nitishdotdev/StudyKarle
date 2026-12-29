"use strict";
const {createHash}=require("node:crypto");
const {isHeld}=require("./academicReviewHold");
const {isProtectedNode}=require("./yearScopeService");
const {isSafeRaster}=require("./ownerPageOneRender");
const OWNER_ATTESTATION="owner-attested-current-catalog-2026-12-29";
const MAX_SOURCE=6*1024*1024;
const MAX_RASTER=8*1024;
const MAX_ENTRIES=192;
const TTL=300_000;
const TRANSFER_WINDOW=60*60*1000;
const TRANSFER_BUDGET=12*1024*1024;
const MISS_TTL=30_000;
const DEADLINE=15_000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID=/^[A-Za-z0-9_-]{1,200}$/;
const EMPTY=Object.freeze(Object.create(null));
const enabled=()=>process.env.PUBLIC_PDF_THUMBNAILS_ENABLED===undefined || process.env.PUBLIC_PDF_THUMBNAILS_ENABLED==="true";

// Conservative initial scope: only owner-attested academic notes within
// ordinary subject/unit folders. Known third-party/identity/assessment paths
// are excluded. This does not infer rights from a filename: receipts require
// the separate owner attestation and exact staged catalog fingerprint.
function sourceFingerprint(node) {
  const id=node?.nodeId||node?.drive_id,parent=node?.parentNodeId||node?.parent_drive_id;
  const rawPath=node?.path,size=Number(node?.sizeBytes??node?.size_bytes);
  const time=node?.modifiedTime||node?.modified_time;
  const parsed=time&&new Date(time).getTime();
  if(!node||node.kind!=="file"||(node.mimeType||node.mime_type)!=="application/pdf"||!ID.test(id||"")||!ID.test(parent||"")||
      !Number.isSafeInteger(size)||size<1000||size>MAX_SOURCE||!Number.isFinite(parsed)||isHeld(id)||isHeld(parent)||
      node.held===true||typeof rawPath!=="string"||rawPath.length>1024||rawPath.includes("\x1f")||
      !isProtectedNode(node)||!/(?:^|\/)year[ _-]*0*[1-4]\//i.test(rawPath)||
      !/(?:\/notes\/[^/]+\/(?:unit[ _-]*[1-5]\/)?[^/]+\.pdf$|\/[^/]+\/notes\/(?:unit[ _-]*[1-5]\/)?[^/]+\.pdf$)/i.test(rawPath)||
      /(?:pyq|quesn|question|exam|abesit|miet|internal|answer|solution|result|payment|receipt|\blab\b|assignment|college|university|teacher|one-shot|presentation|\(\d+\)|2023-24)/i.test(rawPath)) return null;
  return createHash("sha256").update([id,parent,String(size),new Date(parsed).toISOString(),rawPath].join("\x1f")).digest("hex");
}

function parseEnrollment(raw) {
  if(typeof raw!=="string"||!raw||raw.length>32768)return EMPTY;
  try {
    const list=JSON.parse(raw), result=Object.create(null);
    if(!Array.isArray(list)||list.length>150)return EMPTY;
    for(const entry of list) {
      if(!entry||!UUID.test(entry.resourceId||"")||!(/^[a-f0-9]{64}$/).test(entry.fingerprint||"")||
          entry.approval!==OWNER_ATTESTATION||Object.hasOwn(result,entry.resourceId.toLowerCase()))return EMPTY;
      result[entry.resourceId.toLowerCase()]=entry.fingerprint;
    }
    return Object.freeze(result);
  } catch {return EMPTY;}
}
const receipts=parseEnrollment(process.env.PUBLIC_GUEST_PDF_OWNER_ENROLLMENT);
function ownerThumbnailEligible(publicId,fingerprint,active=enabled(),enrollment=receipts) {
  return Boolean(active&&typeof publicId==="string"&&UUID.test(publicId)&&
    typeof fingerprint==="string"&&Object.hasOwn(enrollment,publicId.toLowerCase())&&
    enrollment[publicId.toLowerCase()]===fingerprint);
}

function createOwnerThumbnails({active=enabled,enrollment=receipts,now=Date.now,
  load=(id,options)=>require("./guestThumbnailProvider").getOwnerPageThumbnail(id,options),
  deadlineMs=DEADLINE,minimumGapMs=15000,transferBudget=TRANSFER_BUDGET}={}) {
  const cache=new Map();
  let flight=null, lastCold=null, budgetStart=now(), reserved=0;
  const eligible=(uuid,node)=>ownerThumbnailEligible(uuid,node?.ownerGuestThumbnailKey,active(),enrollment);
  return async function ownerThumbnail(uuid,node,{signal,onDeferred}={}) {
    if(!eligible(uuid,node)||signal?.aborted)return null;
    const id=node.nodeId, parent=node.parentNodeId, size=Number(node.sizeBytes);
    const time=node.modifiedTime&&new Date(node.modifiedTime).toISOString();
    if(!ID.test(id||"")||!ID.test(parent||"")||!time||!Number.isSafeInteger(size)||size<1000||size>MAX_SOURCE||
        isHeld(id)||isHeld(parent))return null;
    const key=uuid.toLowerCase()+":"+node.ownerGuestThumbnailKey;
    const existing=cache.get(key);
    if(existing?.until>now())return existing.image;
    if(existing)cache.delete(key);
    // Only temporary contention is retryable. Expired/ineligible sources,
    // failed renders, and the transfer-budget ceiling remain placeholders.
    const defer=()=>{onDeferred?.();return null;};
    if(flight)return flight.key===key ? flight.result:defer();
    if(lastCold!==null&&now()-lastCold<minimumGapMs)return defer();
    if(now()-budgetStart>=TRANSFER_WINDOW){budgetStart=now();reserved=0;}
    if(reserved+size>transferBudget)return null;
    reserved+=size; // failed or canceled fetches still consume the reservation
    lastCold=now();
    const controller=new AbortController();
    let timer;
    const deadline=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},deadlineMs);});
    const work=Promise.resolve().then(()=>load(id,{expectedParentId:parent,expectedModifiedTime:time,expectedSizeBytes:size,signal:controller.signal}))
      .catch(()=>null);
    const result=Promise.race([work,deadline]).then(image=>{
      if(controller.signal.aborted||!eligible(uuid,node)||isHeld(id)||isHeld(parent))return null;
      const safe=image?.mimeType==="image/webp"&&image.bytes?.length<=MAX_RASTER&&isSafeRaster(image.bytes)?image:null;
      while(cache.size>=MAX_ENTRIES)cache.delete(cache.keys().next().value);
      cache.set(key,{image:safe,until:now()+(safe?TTL:MISS_TTL)});
      return safe;
    }).finally(()=>{clearTimeout(timer);controller.abort();});
    // A deadline bounds the response, but don't reopen the only source/render
    // slot until the real work has settled. Prevent canceled work buildup.
    flight={key,result};
    work.finally(()=>{if(flight?.result===result)flight=null;});
    return result;
  };
}
const ownerThumbnail=createOwnerThumbnails();
module.exports={OWNER_ATTESTATION,sourceFingerprint,parseEnrollment,ownerThumbnailEligible,createOwnerThumbnails,ownerThumbnail};
