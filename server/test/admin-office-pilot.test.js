"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {resolveAdminOfficePilot,fileName,matchesOriginal}=require("../src/services/adminOfficePilot");

function setup(){
  const slots=["private-office-bfs-docx","private-office-bfs-pptx"];
  const ownerPermissionId="owner-1";
  const config={ownerEmail:"verified@example.com",sourceFolderId:"private-source-folder",derivativeFolderId:"private-output-folder",rootId:"opaque-root-id",entries:slots.map((slot,i)=>({
    slot,sourceId:"office-source-"+i,version:"21234567890123",sourceSha256:"a".repeat(64),
    derivative:{id:"office-output-"+i,sha256:"b".repeat(64)},
    chain:["office-source-"+i,"private-source-folder","opaque-root-id"].map(id=>({id,aclSha256:"c".repeat(64)}))
  }))};
  const env={GOOGLE_DRIVE_FOLDER_ID:"public-library-root",GOOGLE_COMMUNITY_REVIEW_FOLDER_ID:"private-review-root"};
  const source={id:config.entries[0].sourceId,mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
   version:config.entries[0].version,modifiedTime:"2026-01-01T00:00:00Z",sha256Checksum:"a".repeat(64),size:"123",shared:false,
   parents:[config.sourceFolderId],owners:[{permissionId:ownerPermissionId}],trashed:false,capabilities:{canDownload:true}};
  const table={root:{id:config.rootId},[source.id]:source};
  for(const id of [env.GOOGLE_DRIVE_FOLDER_ID,env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID,config.sourceFolderId,config.derivativeFolderId,config.rootId]) table[id]={
    id,mimeType:"application/vnd.google-apps.folder",shared:false,trashed:false,parents:id===config.rootId?[]:[config.rootId],
    owners:[{permissionId:ownerPermissionId}],
  };
  let calls=0; let owner=ownerPermissionId; let badAcl=false; let faultOutput=false;
  const drive={about:{get:async()=>{calls++;return{data:{user:{permissionId:owner,emailAddress:"verified@example.com"}}}}},files:{get:async({fileId})=>({data:table[fileId]})},
    permissions:{list:async()=>({data:{permissions:[{id:ownerPermissionId,type:"user",role:"owner"}].concat(
      badAcl?[{id:"reader2",type:"user",role:"reader"}]:[])}})}};
  const resolve=async (node, options)=>{
    assert.equal(node.drive_id,source.id);
    assert.equal(options.libraryId,config.sourceFolderId);
    assert.equal(options.folderId,config.derivativeFolderId);
    assert.equal(JSON.parse(options.sourcePilot).sources[0].version,config.entries[0].version);
    return {driveId:config.entries[0].derivative.id,sha256:faultOutput?"f".repeat(64):"b".repeat(64),sizeBytes:99};
  };
  const run=(role="admin",slot=slots[0],active=true,isHeld=()=>false)=>resolveAdminOfficePilot(role?{role}:null,slot,{
    env:{...env,STUDYKARLE_ADMIN_OFFICE_PILOT:active?JSON.stringify(config):undefined},drive,resolve,isHeld,
  });
  return {run,calls:()=>calls,source,table,config,env,wrongOwner:()=>{owner="other-runtime"},share:()=>{badAcl=true},wrongOutput:()=>{faultOutput=true}};
}
test("unset, unauthorized, and unknown aliases do not contact Drive", async()=>{
 const x=setup();for(const [role,alias,active] of [[null],[ "student" ],["admin","office-source-0"],["admin",undefined,false]])
   assert.equal(await x.run(role,alias,active),null);
 assert.equal(x.calls(),0);
});
test("admin resolves exact version, original, and private derivative without exposing provider ids as aliases",async()=>{
 const x=setup(),r=await x.run();assert.equal(r.original.size,123);assert.equal(r.pdf.sizeBytes,99);
 assert.equal(fileName("private-office-bfs-docx"),"BFS Queue Lab.docx");
});
test("runtime identity mismatch rejects",async()=>{const x=setup();x.wrongOwner();assert.equal(await x.run(),null)});
test("original version or hash differs from receipt: reject before preview",async()=>{
 const x=setup();x.source.version="2";assert.equal(await x.run(),null);
 const y=setup();y.source.sha256Checksum="c".repeat(64);assert.equal(await y.run(),null);
});
test("public ancestry overlap or expanded staging ACL rejects",async()=>{
 const x=setup();x.table[x.env.GOOGLE_DRIVE_FOLDER_ID].parents=[x.config.sourceFolderId];assert.equal(await x.run(),null);
 const y=setup();y.share();assert.equal(await y.run(),null);
});
test("exact output pin, two slots, and duplicate aliases fail closed",async()=>{
 const x=setup();x.wrongOutput();assert.equal(await x.run(),null);
 const y=setup();y.config.entries[1].slot=y.config.entries[0].slot;assert.equal(await y.run(),null);
 const z=setup();z.config.entries.push(z.config.entries[0]);assert.equal(await z.run(),null);
});
test("academic holds deny access before contacting Drive",async()=>{const x=setup();assert.equal(await x.run("admin",undefined,true,id=>id===x.config.entries[0].sourceId),null);assert.equal(x.calls(),0)});
test("original bytes must match exact digest and length before serving",()=>{
 const b=Buffer.from("isolated synthetic bytes");
 const hash=createHash("sha256").update(b).digest("hex");
 assert.equal(matchesOriginal(b,{sha256:hash,size:b.length}),true);
 assert.equal(matchesOriginal(Buffer.from("isolated synthetic bytez"),{sha256:hash,size:b.length}),false);
});


test("one-shot Office storage bootstrap gives a status only and verifies private exact artifacts",async()=>{
 const {createAdminOfficeStorageCheck}=require("../src/services/adminOfficePilot");
 const now=Date.parse("2026-01-01T00:00:00Z"), owner="owner-1", root="private-root-id", folderId="private-folder-id";
 const files=["office-out-a","office-out-b"].map(id=>({id,sha256:"a".repeat(64),size:123}));
 const c={until:new Date(now+1000).toISOString(),ownerEmail:"verified@example.com",expectedRootId:root,folderId,files};
 const metadata={
  root:{id:root},
  "public-library-root":{id:"public-library-root",mimeType:"application/vnd.google-apps.folder",parents:[root],trashed:false},
  [root]:{id:root,mimeType:"application/vnd.google-apps.folder",trashed:false},
  [folderId]:{id:folderId,mimeType:"application/vnd.google-apps.folder",parents:[root],trashed:false,shared:false,owners:[{permissionId:owner}]},
 };
 for(const f of files) metadata[f.id]={id:f.id,mimeType:"application/pdf",parents:[folderId],trashed:false,shared:false,sha256Checksum:f.sha256,size:String(f.size),owners:[{permissionId:owner}]};
 let calls=0;
 const make=(config=c,library="public-library-root",principal={permissionId:owner,emailAddress:"verified@example.com"})=>createAdminOfficeStorageCheck({
   env:{NODE_ENV:"production",GOOGLE_DRIVE_FOLDER_ID:library,STUDYKARLE_ADMIN_OFFICE_STORAGE_CHECK:JSON.stringify(config)},
   now:()=>now,getDriveClient:()=>({
     about:{get:async()=>{calls++;return{data:{user:principal}}}},
     files:{get:async({fileId,alt})=>{assert.equal(alt,undefined);return{data:metadata[fileId]}}},
     permissions:{list:async()=>({data:{permissions:[{id:owner,type:"user",role:"owner"}]}})},
   }),
 });
 const verify=make();
 assert.deepEqual(await verify(),{status:"verified"});
 assert.equal(await verify(),null);
 const expired=make({...c,until:new Date(now-1000).toISOString()});
 assert.deepEqual(await expired(),{status:"configuration-rejected"});
 assert.deepEqual(await make(c,"")(),{status:"configuration-rejected"});
 assert.equal(calls,1);
 assert.deepEqual(await make({...c,ownerEmail:"other@example.com"})(),{status:"runtime-owner-mismatch"});
 assert.deepEqual(await make({...c,expectedRootId:"different-root-id"})(),{status:"runtime-root-mismatch"});
 assert.deepEqual(await make(c,"public-library-root",{emailAddress:"verified@example.com"})(),{status:"provider-principal-unavailable"});
 assert.deepEqual(await make(c,"public-library-root",{permissionId:owner})(),{status:"verified"});
 assert.deepEqual(await make(c,"public-library-root",{permissionId:"wrong-owner"})(),{status:"private-storage-not-verified"});
 metadata[files[1].id].sha256Checksum="b".repeat(64);
 assert.deepEqual(await make()(),{status:"private-storage-not-verified"});
});
