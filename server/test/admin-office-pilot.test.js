"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {resolveAdminOfficePilot,fileName,matchesOriginal}=require("../src/services/adminOfficePilot");
const {permissionDigest}=require("../src/services/privateDocumentPreview");
const {createOfficeDriveReader,createTokenProvider,officeCredentials,SCOPE}=require("../src/services/officeDriveClient");

function setup(){
  const slots=["private-office-bfs-docx","private-office-bfs-pptx"];
  const ownerPermissionId="owner-1";
  const ownerAcl={permissions:[{id:ownerPermissionId,type:"user",role:"owner"}]};
  const aclHash=permissionDigest(ownerAcl,ownerPermissionId,false);
  const config={ownerEmail:"verified@example.com",ownerPermissionId,sourceFolderId:"private-source-folder",derivativeFolderId:"private-output-folder",
    rootId:"opaque-root-id",folderAclSha256:[aclHash,aclHash,aclHash],entries:slots.map((slot,i)=>({
      slot,sourceId:"office-source-"+i,version:"21234567890123",sourceSha256:"a".repeat(64),sourceSize:123,
      derivative:{id:"office-output-"+i,sha256:"b".repeat(64),version:"72",size:99},
    }))};
  const env={GOOGLE_DRIVE_FOLDER_ID:"public-library-root",GOOGLE_COMMUNITY_REVIEW_FOLDER_ID:"private-review-root"};
  const owner={ownedByMe:true,owners:[{permissionId:ownerPermissionId}],shared:false,trashed:false};
  const table={};
  for(const id of [config.sourceFolderId,config.derivativeFolderId,config.rootId]) table[id]={
    ...owner,id,mimeType:"application/vnd.google-apps.folder",parents:id===config.rootId?[]:[config.rootId],
  };
  for (const [i,e] of config.entries.entries()) {
    const stat={...owner,capabilities:{canDownload:true},isAppAuthorized:true,modifiedTime:"2026-01-01T00:00:00Z"};
    table[e.sourceId]={...stat,id:e.sourceId,version:e.version,mimeType:i===0?
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      parents:[config.sourceFolderId],size:String(e.sourceSize),sha256Checksum:e.sourceSha256};
    table[e.derivative.id]={...stat,id:e.derivative.id,version:e.derivative.version,mimeType:"application/pdf",
      parents:[config.derivativeFolderId],size:String(e.derivative.size),sha256Checksum:e.derivative.sha256};
  }
  let calls=0; let identity=ownerPermissionId; let root=config.rootId; let badAcl=false; const reads=[];
  const drive={
    identity:async()=>{calls++;return {permissionId:identity,emailAddress:"verified@example.com"}},
    root:async()=>root,
    metadata:async id=>{assert.ok(table[id],"unbound file or catalog metadata requested");return table[id]},
    acl:async id=>{assert.ok(table[id],"unbound ACL requested");return badAcl?
      {permissions:[...ownerAcl.permissions,{id:"reader2",type:"user",role:"reader"}]}:ownerAcl},
    read:async(id,limit)=>{reads.push([id,limit]);return Buffer.from(id);},
  };
  const run=(role="admin",slot=slots[0],active=true,isHeld=()=>false,isolated=drive)=>resolveAdminOfficePilot(role?{role}:null,slot,{
    env:{...env,STUDYKARLE_ADMIN_OFFICE_PILOT:active?JSON.stringify(config):undefined},drive:isolated,isHeld,
  });
  return {run,calls:()=>calls,source:table[config.entries[0].sourceId],output:table[config.entries[0].derivative.id],table,
    config,env,reads,wrongOwner:()=>{identity="other-runtime"},wrongRoot:()=>{root="another-root"},share:()=>{badAcl=true}};
}
test("disabled, unauthorized and unknown Office aliases do not access Drive", async()=>{
 const x=setup();for(const [role,alias,active] of [[null],[ "student" ],["admin","office-source-0"],["admin",undefined,false]])
   assert.equal(await x.run(role,alias,active),null);
 assert.equal(x.calls(),0);
});
test("catalog credentials alone never enable Office Drive", async()=>{
 const x=setup();
 assert.equal(await x.run("admin",undefined,true,()=>false,null),null);
 assert.equal(x.calls(),0);
});
test("administrator gets pinned sources and private derivative bytes only from the Office client",async()=>{
 const x=setup(),r=await x.run();assert.equal(r.original.size,123);assert.equal(r.pdf.sizeBytes,99);
 assert.equal(fileName("private-office-bfs-docx"),"BFS Queue Lab.docx");
 assert.equal((await r.readOriginal()).toString(),"office-source-0");
 assert.equal((await r.readPreview()).toString(),"office-output-0");
 assert.deepEqual(x.reads,[["office-source-0",123],["office-output-0",99]]);
 assert.equal((await x.run("admin","private-office-bfs-pptx")).node.drive_id,"office-source-1");
});
test("runtime identity or root mismatch rejects without reading content",async()=>{
 for(const fail of [x=>x.wrongOwner(),x=>x.wrongRoot()]) {
   const x=setup();fail(x);assert.equal(await x.run(),null);assert.deepEqual(x.reads,[]);
 }
});
test("changed version, revoked file selection, wrong digest, size or parent fail closed",async()=>{
 for(const fail of [x=>x.source.version="2",x=>x.source.sha256Checksum="c".repeat(64),x=>x.output.version="8",
  x=>x.output.isAppAuthorized=false,x=>x.output.sha256Checksum="f".repeat(64),x=>x.output.size="100",
  x=>x.output.parents=["unverified-parent"],x=>x.source.capabilities.canDownload=false]) {
   const x=setup();fail(x);assert.equal(await x.run(),null);assert.deepEqual(x.reads,[]);
 }
});
test("private topology, full ACL, public catalog separation and duplicate slots fail closed",async()=>{
 for(const fail of [x=>x.table[x.config.sourceFolderId].parents=["unverified-parent"],
   x=>x.config.sourceFolderId=x.env.GOOGLE_DRIVE_FOLDER_ID,x=>x.share(),
   x=>x.config.folderAclSha256[1]="e".repeat(64),x=>x.config.entries[1].slot=x.config.entries[0].slot,
   x=>x.config.entries.push(x.config.entries[0])]) {
   const x=setup();fail(x);assert.equal(await x.run(),null);assert.deepEqual(x.reads,[]);
 }
});
test("a file-only grant that cannot prove root or ancestor ACLs cannot enroll",async()=>{
 const x=setup();
 for (const key of ["root","metadata","acl"]) {
   const denied={identity:async()=>({permissionId:x.config.ownerPermissionId,emailAddress:x.config.ownerEmail}),
    root:async()=>x.config.rootId,metadata:async(id)=>x.table[id],acl:async()=>({permissions:[
      {id:x.config.ownerPermissionId,type:"user",role:"owner"}]}),
    read:async()=>assert.fail("Bytes requested without topology proof")};
   denied[key]=async()=>{throw new Error("Provider access denied");};
   assert.equal(await x.run("admin",undefined,true,()=>false,denied),null);
 }
});
test("academic holds deny access before contacting Drive",async()=>{
 const x=setup();assert.equal(await x.run("admin",undefined,true,id=>id===x.config.entries[0].sourceId),null);assert.equal(x.calls(),0);
});
test("original content must match exact byte count and digest",()=>{
 const b=Buffer.from("isolated synthetic bytes");
 const hash=createHash("sha256").update(b).digest("hex");
 assert.equal(matchesOriginal(b,{sha256:hash,size:b.length}),true);
 assert.equal(matchesOriginal(Buffer.from("isolated synthetic bytez"),{sha256:hash,size:b.length}),false);
});
const fixtureCredentials={clientId:"fixture-office-client.apps.googleusercontent.com",clientSecret:"office-fixture-secret",refreshToken:"office-fixture-refresh"};
test("Office credential must differ from every catalog or login OAuth client",()=>{
 const env={GOOGLE_CLIENT_ID:"fixture-catalog-client.apps.googleusercontent.com",GOOGLE_OAUTH_CLIENT_ID:"fixture-login-client.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET:"catalog-fixture-secret",GOOGLE_REFRESH_TOKEN:"catalog-fixture-refresh",
  STUDYKARLE_OFFICE_DRIVE_CLIENT_ID:fixtureCredentials.clientId,STUDYKARLE_OFFICE_DRIVE_CLIENT_SECRET:fixtureCredentials.clientSecret,
  STUDYKARLE_OFFICE_DRIVE_REFRESH_TOKEN:fixtureCredentials.refreshToken};
 assert.deepEqual(officeCredentials(env),fixtureCredentials);
 for (const changes of [
  {STUDYKARLE_OFFICE_DRIVE_CLIENT_ID:env.GOOGLE_CLIENT_ID},{STUDYKARLE_OFFICE_DRIVE_CLIENT_ID:env.GOOGLE_OAUTH_CLIENT_ID},
  {STUDYKARLE_OFFICE_DRIVE_REFRESH_TOKEN:env.GOOGLE_REFRESH_TOKEN},{STUDYKARLE_OFFICE_DRIVE_CLIENT_SECRET:undefined},
 ]) assert.equal(officeCredentials({...env,...changes}),null);
});
test("each refreshed Office token must have exactly drive.file and the dedicated audience",async()=>{
 const cases=[{scope:SCOPE,aud:fixtureCredentials.clientId,ok:true},{scope:SCOPE+" https://www.googleapis.com/auth/drive.readonly"},
  {scope:"https://www.googleapis.com/auth/drive"}, {scope:""}, {aud:"another-client"}, {azp:"another-client"}];
 for(const {ok,...fields} of cases) {
   const requests=[];
   const fetcher=async(url,init)=>{requests.push([url,init.method]);assert.equal(init.redirect,"error");
    return new Response(JSON.stringify(url.endsWith("/token")?
      {access_token:"fixture-access-token",token_type:"Bearer",expires_in:3600}:
      {scope:SCOPE,aud:fixtureCredentials.clientId,expires_in:"3600",...fields}));};
   const grant=createTokenProvider(fixtureCredentials,fetcher);
   if (ok) {
     assert.deepEqual(await Promise.all([grant(),grant()]),["fixture-access-token","fixture-access-token"]);
     assert.equal(await grant(),"fixture-access-token");
   } else await assert.rejects(grant,/Office Drive access unavailable/);
   assert.deepEqual(requests.map(([url,method])=>[new URL(url).pathname,method]),[["/token","POST"],["/tokeninfo","POST"]]);
 }
});
test("the Office transport permits only selected-file bytes and fixed metadata GETs",async()=>{
 const x=setup(),requests=[];
 const drive=createOfficeDriveReader(x.config,{getToken:async()=>"fixture-access-token",fetcher:async(url,init)=>{
   const u=new URL(url);requests.push([u.pathname,u.searchParams.get("alt")]);
   assert.equal(u.origin,"https://www.googleapis.com");assert.equal(init.method,"GET");assert.equal(init.redirect,"error");
   return new Response(u.searchParams.has("alt")?"four":JSON.stringify({id:"mock"}));
 }});
 assert.throws(()=>drive.metadata("public-library-root"),/unavailable/);
 assert.throws(()=>drive.acl("unselected-private"),/unavailable/);
 await assert.rejects(drive.read(x.config.rootId,8),/unavailable/);
 await assert.rejects(drive.read(x.config.derivativeFolderId,8),/unavailable/);
 await assert.rejects(drive.read("unselected-private",8),/unavailable/);
 assert.equal(requests.length,0);
 await drive.root();await drive.metadata(x.config.derivativeFolderId);
 assert.equal((await drive.read(x.config.entries[1].derivative.id,4)).toString(),"four");
 await assert.rejects(drive.read(x.config.entries[0].sourceId,3),/unavailable/);
 assert.deepEqual(requests,[["/drive/v3/files/root",null],["/drive/v3/files/private-output-folder",null],
   ["/drive/v3/files/office-output-1","media"],["/drive/v3/files/office-source-0","media"]]);
 assert.equal(drive.list,undefined);
 assert.equal(drive.update,undefined);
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
