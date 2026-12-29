"use strict";
// Read-only staging tool for the owner's 29 Dec 2026 current-catalog
// first-page authorization. Run in the authorized deployment environment,
// not a student browser. Output only opaque IDs and fingerprints; no contents,
// original Drive IDs, connection credentials or provider links are emitted.
const db=require("../src/config/db");
const env=require("../src/config/env");
const nodeModel=require("../src/models/driveNodeModel");
const {sourceFingerprint,OWNER_ATTESTATION}=require("../src/services/ownerGuestThumbnail");
const cutoff="2026-12-29T17:08:33.000Z";
async function stage(){
  if(!env.google.driveFolderId)throw Error("Library not configured");
  const maxArg=process.argv[2]||"1";
  const max=Number(maxArg), offsetArg=process.argv[3]||"0",offset=Number(offsetArg);
  if(!/^[1-9][0-9]*$/.test(maxArg)||!Number.isSafeInteger(max)||max>150||!/^\d+$/.test(offsetArg)||!Number.isSafeInteger(offset)||offset<0||offset+max>250)throw Error("Invalid batch size or offset");
  const rows=await db({d:"drive_nodes"}).join({m:"drive_resource_ids"},"m.storage_id","d.drive_id")
    .whereIn("d.drive_id",nodeModel.libraryRows(env.google.driveFolderId).select("drive_id"))
    .where("d.kind","file").where("d.mime_type","application/pdf")
    .whereBetween("d.size_bytes",[1000,6*1024*1024])
    .where("d.created_at","<=",cutoff).where("d.last_synced_at","<=",cutoff).where("d.modified_time","<=",cutoff)
    .where(q=>q.whereRaw("d.path ILIKE ?",["%/notes/%"]).orWhereRaw("d.path ~* ?",["^Year [1-4]/Sem [1-8]"]))
    .select("d.drive_id","d.parent_drive_id","d.kind","d.mime_type","d.size_bytes","d.modified_time","d.path","m.resource_id")
    .orderBy("d.size_bytes").orderBy("m.resource_id").limit(2000);
  const eligible=rows.flatMap(row=>{
    const fingerprint=sourceFingerprint(row);
    return fingerprint?[{resourceId:row.resource_id,fingerprint,approval:OWNER_ATTESTATION}]:[];
  });
  // Stable order, start with the smallest pilot; change the explicit staged
  // config only after production verification. Never enroll future versions.
  process.stdout.write(JSON.stringify(eligible.slice(offset,offset+max))+"\n");
}
stage().catch(()=>{process.stderr.write("Owner thumbnail enrollment staging failed.\n");process.exitCode=1;})
  .finally(()=>db.destroy());
