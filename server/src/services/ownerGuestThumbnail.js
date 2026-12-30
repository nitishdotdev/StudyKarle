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

// Scope is current owner-attested academic notes and generic semester
// subject/unit materials only. Explicit contradictory source/identity,
// private or assessment markers remain excluded; metadata does not establish
// rights without separate owner attestation and version-bound receipt.
function sourceFingerprint(node) {
  const id=node?.nodeId||node?.drive_id,parent=node?.parentNodeId||node?.parent_drive_id;
  const rawPath=node?.path,size=Number(node?.sizeBytes??node?.size_bytes);
  const time=node?.modifiedTime||node?.modified_time;
  const pathText=typeof rawPath==="string"?rawPath:"";
  const noteScope=/(?:\/notes\/[^/]+\/(?:unit[ _-]*[1-5]\/)?[^/]+\.pdf$|\/[^/]+\/notes\/(?:unit[ _-]*[1-5]\/)?[^/]+\.pdf$)/i.test(pathText);
  const semesterScope=/^Year [1-4]\/Sem [1-8](?:\([A-Za-z ]+ Group\))?\/[^/]+\/(?:Theory(?:\([A-Za-z ]+\))?\/)?(?:Unit [1-5]\/)?[^/]+\.pdf$/i.test(pathText);
  const parsed=time&&new Date(time).getTime();
  if(!node||node.kind!=="file"||(node.mimeType||node.mime_type)!=="application/pdf"||!ID.test(id||"")||!ID.test(parent||"")||
      !Number.isSafeInteger(size)||size<1000||size>MAX_SOURCE||!Number.isFinite(parsed)||isHeld(id)||isHeld(parent)||
      node.held===true||typeof rawPath!=="string"||rawPath.length>1024||rawPath.includes("\x1f")||
      !isProtectedNode(node)||!/(?:^|\/)year[ _-]*0*[1-4]\//i.test(rawPath)||
      !(noteScope||semesterScope)||
      /(?:^|[\/ _.-])(?:satish|anupam|neha ma.am|private|personal|account|admin|staff)(?:[\/ _.-]|$)|\/lab\(/i.test(rawPath)||
      /(?:quantum|gateway|amit sharma|spipecee|copy of|new doc|\bpractical\b|\bworkshop\b|\bviva\b|one shot|lc\.pdf$)/i.test(rawPath)||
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
// Keep both independently bounded slices; an invalid configured slice or
// duplicate opaque ID invalidates the whole combined set rather than falling
// back to a partial allowlist. This is not a storage-ID lookup alias.
function parseEnrollmentSlices(primary,secondary) {
  const first=parseEnrollment(primary),second=parseEnrollment(secondary);
  if((primary && first===EMPTY)||(secondary && second===EMPTY))return EMPTY;
  const ids=Object.keys(first);
  if(ids.length+Object.keys(second).length>250)return EMPTY;
  const combined=Object.assign(Object.create(null),first);
  for(const id of Object.keys(second)){
    if(Object.hasOwn(combined,id))return EMPTY;
    combined[id]=second[id];
  }
  return Object.freeze(combined);
}
const receipts=parseEnrollmentSlices(process.env.PUBLIC_GUEST_PDF_OWNER_ENROLLMENT,process.env.PUBLIC_GUEST_PDF_OWNER_ENROLLMENT_2);
function ownerThumbnailEligible(publicId,fingerprint,active=enabled(),enrollment=receipts) {
  return Boolean(active&&typeof publicId==="string"&&UUID.test(publicId)&&
    typeof fingerprint==="string"&&Object.hasOwn(enrollment,publicId.toLowerCase())&&
    enrollment[publicId.toLowerCase()]===fingerprint);
}

function createOwnerThumbnails({active=enabled,enrollment=receipts,now=Date.now,
  load,
  deadlineMs=DEADLINE,minimumGapMs=15000,transferBudget=TRANSFER_BUDGET}={}) {
  const cache=new Map();
  let flight=null, lastCold=null, budgetStart=now(), reserved=0;
  const eligible=(uuid,node)=>ownerThumbnailEligible(uuid,node?.ownerGuestThumbnailKey,active(),enrollment);
  return async function ownerThumbnail(uuid,node,{signal,onDeferred,onMiss}={}) {
    if(!eligible(uuid,node)||signal?.aborted)return null;
    const id=node.nodeId, parent=node.parentNodeId, size=Number(node.sizeBytes);
    const time=node.modifiedTime&&new Date(node.modifiedTime).toISOString();
    if(!ID.test(id||"")||!ID.test(parent||"")||!time||!Number.isSafeInteger(size)||size<1000||size>MAX_SOURCE||
        isHeld(id)||isHeld(parent))return null;
    const key=uuid.toLowerCase()+":"+node.ownerGuestThumbnailKey;
    const existing=cache.get(key);
    if (existing?.until > now()) {
      if (!existing.image) onMiss?.(existing.reason);
      return existing.image;
    }
    if(existing)cache.delete(key);
    // Only temporary contention is retryable. Expired/ineligible sources,
    // failed renders, and the transfer-budget ceiling remain placeholders.
    const defer=()=>{onDeferred?.();return null;};
    if(flight)return flight.key===key ? flight.result:defer();
    let delayed = false;
    let reason = "unavailable";
    const report = stage => { reason = stage; };
    function reserveSource() {
      if (lastCold !== null && now() - lastCold < minimumGapMs) {
        delayed = true;
        return false;
      }
      if (now() - budgetStart >= TRANSFER_WINDOW) { budgetStart = now(); reserved = 0; }
      if (reserved + size > transferBudget) { report("source-budget"); return false; }
      reserved += size;
      lastCold = now();
      return true;
    }
    if (load && !reserveSource()) return delayed ? defer() : null;
    const provider = load || require("./guestThumbnailProvider").getOwnerPageThumbnail;
    const controller=new AbortController();
    let timer;
    const deadline=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},deadlineMs);});
    const work=Promise.resolve().then(()=>provider(id,{report,reserveSource,expectedParentId:parent,expectedModifiedTime:time,expectedSizeBytes:size,signal:controller.signal}))
      .catch(()=>null);
    const result=Promise.race([work,deadline]).then(image=>{
      if (controller.signal.aborted) { onMiss?.("deadline"); return null; }
      if(!eligible(uuid,node)||isHeld(id)||isHeld(parent))return null;
      if (delayed) return defer();
      const safe=image?.mimeType==="image/webp"&&image.bytes?.length<=MAX_RASTER&&isSafeRaster(image.bytes)?image:null;
      while(cache.size>=MAX_ENTRIES)cache.delete(cache.keys().next().value);
      if (!safe) onMiss?.(reason);
      cache.set(key,{image:safe,reason,until:now()+(safe?TTL:MISS_TTL)});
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
module.exports={OWNER_ATTESTATION,sourceFingerprint,parseEnrollment,parseEnrollmentSlices,ownerThumbnailEligible,createOwnerThumbnails,ownerThumbnail};
