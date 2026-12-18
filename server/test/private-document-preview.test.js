const assert=require('node:assert/strict');
const {resolvePrivateDocumentPreview:run,artifactName}=require('../src/services/privateDocumentPreview');
const source='source_id_123', library='library_id_123', folder='folder_id_123', root='root_drive_123', pdf='pdf_item_123', intermediate='intermediate_id', outside='outside_root_id', mime='application/msword', dir='application/vnd.google-apps.folder', time='2026-12-17T00:00:00Z';
function checks(mode, sourceMime = mime) {
const row={drive_id:source,mime_type:sourceMime,modified_time:time};
const base={shared:false,trashed:false};
let reads=0;
const drive={files:{get:async ({fileId})=>({data:{
root:{id:root}, [root]:{id:root,mimeType:dir,...base},
[library]:{id:library,mimeType:dir,parents:[mode==='ancestor'?folder:root],...base},
[folder]:{id:folder,mimeType:dir,parents:[mode==='nested'?library:root],...base},
[source]:{id:source,mimeType:mode==="mismatch" ? mime : sourceMime,parents:[mode==='moved-direct'?outside:mode==='moved-ancestor'?intermediate:library],version:mode==='race'&&++reads>1?'2':'1',modifiedTime:mode==='stale'?'2026-12-16T00:00:00Z':time,...base},
[intermediate]:{id:intermediate,mimeType:dir,parents:[outside],...base}, [outside]:{id:outside,mimeType:dir,parents:[root],...base},
[pdf]:{id:pdf,mimeType:'application/pdf',name:artifactName(source,'1'),parents:[folder],size:mode==='large'?'99999999':'15',...base}
}[fileId]}),list:async ({q})=>{assert.ok(q.includes(artifactName(source,'1')));return {data:{incompleteSearch:mode==='incomplete',files:mode==='duplicate'?[{id:pdf},{id:pdf}]:[{id:pdf}]}}}},
permissions:{list:async ({fileId})=>({data:{permissions:[{type:'user',role:'owner'},...(mode==='public'&&fileId===pdf?[{type:'anyone',role:'reader'}]:[])]}})}};
return run(row,{drive,folderId:mode==='unconfigured'?'':folder,libraryId:library});
}
(async()=>{assert.deepEqual(await checks('ok'),{driveId:pdf,sizeBytes:15});
for(const mode of ['large','stale','race','duplicate','public','incomplete','nested','ancestor','unconfigured','moved-direct','moved-ancestor'])assert.equal(await checks(mode),null,mode);

const managed = [
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.google-apps.document",
  "application/vnd.google-apps.presentation",
  "application/vnd.google-apps.spreadsheet",
];
for (const type of managed) {
  assert.deepEqual(await checks('ok',type),{driveId:pdf,sizeBytes:15},type);
  for (const mode of ['mismatch','stale','race','public','unconfigured','duplicate','moved-ancestor']) {
    assert.equal(await checks(mode,type),null,mode+" "+type);
  }
}
for (const type of ['application/octet-stream','application/vnd.ms-excel.sheet.macroEnabled.12','application/vnd.google-apps.shortcut']) {
  assert.equal(await checks('ok',type),null,type);
}
console.log('55 synthetic resolver assertions passed');})().catch(e=>{console.error(e);process.exitCode=1;});

const test = require("node:test");
const { createHash } = require("node:crypto");
const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const pptx = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const owner = "fake_owner";
const collaborator = "fake_named_reader";
const ownerPerm = { id:owner, type:"user", role:"owner" };
const namedPerm = { id:collaborator, type:"user", role:"reader",
  permissionDetails:[{ permissionType:"file",role:"reader",inherited:true }] };
const expectedOwner = [[owner,["owner",[]]]];
const expectedShared = [[collaborator,["reader",['["reader",true]']]],...expectedOwner];
const checksum = rows => createHash("sha256").update(JSON.stringify(rows)).digest("hex");
const derivativeSha = "a".repeat(64);
function pilotFixture(mode = "ok", sourceMime = docx) {
  const receipt = {
    ownerPermissionId:owner,
    sources:[{
      sourceId:source,version:"17",derivative:{id:pdf,sha256:derivativeSha},
      chain:[source,intermediate,library,root].map(id => ({
        id,aclSha256:checksum(id===root ? expectedOwner : expectedShared),
      })),
    }],
  };
  if (mode === "missing-receipt-checksum") delete receipt.sources[0].derivative.sha256;
  if (mode === "invalid-receipt-checksum") receipt.sources[0].derivative.sha256 = "a".repeat(32);
  if (mode === "stale-version") receipt.sources[0].version = "18";
  if (mode === "wrong-order") receipt.sources[0].chain.splice(1,2,receipt.sources[0].chain[2],receipt.sources[0].chain[1]);
  if (mode === "unknown-receipt-field") receipt.sources[0].ownership = "asserted";
  if (mode === "unenrolled") {
    receipt.sources[0].chain[0].id = outside;
    receipt.sources[0].sourceId = outside;
  }
  if (mode === "over-batch") receipt.sources.push(receipt.sources[0],receipt.sources[0]);
  let sourceReads = 0;
  let ancestorReads = 0;
  const objects = {
    [root]:{ id:root,mimeType:dir,shared:false },
    [source]:{ id:source,mimeType:sourceMime,parents:[intermediate],version:"17",modifiedTime:time,shared:true },
    [intermediate]:{ id:intermediate,mimeType:dir,parents:[library],shared:true },
    [library]:{ id:library,mimeType:dir,parents:[root],shared:true },
    [folder]:{ id:folder,mimeType:dir,parents:[root],shared:mode==="shared-output" },
    [pdf]:{ id:pdf,mimeType:"application/pdf",
      parents:[mode==="moved-derivative" ? outside : folder],
      name:mode==="renamed-derivative" ? "renamed.pdf" : artifactName(source,"17"),size:"1024",shared:false,
      sha256Checksum:mode==="missing-provider-checksum" ? undefined : mode==="wrong-provider-checksum" ? "b".repeat(64) : derivativeSha,
    },
  };
  const drive = {
    about:{get:async () => ({data:{user:{permissionId:mode==="wrong-oauth-owner" ? "wrong_owner" : owner}}})},
    files:{
      get:async ({fileId,fields}) => {
        assert.ok(!fields.includes("emailAddress"));
        if (fileId==="root") return { data:{id:mode==="wrong-root" ? outside : root} };
        const item = {...objects[fileId],trashed:false,owners:[{permissionId:owner}]};
        if (fileId===source && ++sourceReads>1 && mode==="late-version") item.version = "18";
        if (fileId===intermediate && ++ancestorReads>1 && mode==="late-move") item.parents = [outside];
        if (fileId===library && mode==="wrong-catalog-owner") item.owners = [{permissionId:"foreign_owner"}];
        if (fileId===library && mode==="external-drive") item.driveId = outside;
        if (fileId===library && mode==="unknown-sharing") delete item.shared;
        if (fileId===folder && mode==="output-in-source") item.parents = [library];
        if (fileId===source && mode==="wrong-parent") item.parents = [outside];
        if (fileId===source && mode==="stale-modified") item.modifiedTime = "2026-12-16T00:00:00Z";
        return { data:item };
      },
      list:async ({q}) => {
        assert.ok(q.includes(artifactName(source,"17")));
        return { data:{incompleteSearch:false,files:[{id:mode==="same-name-replacement" ? outside : pdf}]} };
      },
    },
    permissions:{
      list:async ({fileId,includePermissionsForView}) => {
        const pin = includePermissionsForView==="published";
        const shared = pin && [source,intermediate,library].includes(fileId);
        let permissions = shared ? [ownerPerm,{...namedPerm}] : [ownerPerm];
        if (pin && fileId===library) {
          const other = permissions[1];
          if (mode==="permuted") permissions.reverse();
          if (mode==="new-user") permissions.push({...namedPerm,id:"unexpected"});
          if (mode==="changed-role") other.role = "writer";
          if (mode==="group" || mode==="domain" || mode==="anyone") other.type = mode;
          if (mode==="ownership-pending") other.pendingOwner = true;
          if (mode==="expiring-grant") other.expirationTime = "2027-01-01T00:00:00Z";
          if (mode==="inherited-changed") other.permissionDetails = [{...namedPerm.permissionDetails[0],inherited:false}];
          if (mode==="inherited-unknown") other.permissionDetails = [{...namedPerm.permissionDetails[0],inheritedFrom:outside}];
          if (mode==="limited-access") other.inheritedPermissionsDisabled = true;
          if (mode==="published-view") other.view = "published";
          if (mode==="deleted-collaborator") other.deleted = true;
          if (mode==="duplicate-opaque-id") permissions.push({...namedPerm});
          if (mode==="permission-denied") throw new Error("403");
          if (mode==="permission-page") return {data:{nextPageToken:"unseen",permissions}};
          if (mode==="acl-missing") return {data:{}};
        }
        if (fileId===pdf && mode==="derivative-acl-open")
          permissions.push({...namedPerm,type:"anyone",view:"published"});
        if (fileId===folder && mode==="foreign-output-owner")
          permissions = [{...ownerPerm,id:"other_output_owner"}];
        return {data:{permissions}};
      },
    },
  };
  return run({drive_id:source,parent_drive_id:intermediate,mime_type:sourceMime,modified_time:time},{
    drive,folderId:folder,libraryId:library,
    sourcePilot: mode==="no-opt-in" ? "" : mode==="malformed-json" ? "{" : JSON.stringify(receipt),
  });
}
test("explicit DOCX/PPTX private source receipts allow the exact owned path and named ACL only", async () => {
  for (const [mode, format] of [["ok",docx],["permuted",docx],["ok",pptx]]) {
    assert.deepEqual(await pilotFixture(mode,format),{driveId:pdf,sizeBytes:1024,sha256:derivativeSha}, mode+" "+format);
  }
});
test("Office pilot rejects unknown ACL, published access, stale receipts, version and ancestry change", async () => {
  for (const mode of ["no-opt-in","malformed-json","wrong-oauth-owner","wrong-root","wrong-catalog-owner","external-drive",
    "unknown-sharing","wrong-parent","wrong-order","stale-modified","stale-version","late-version","late-move","unknown-receipt-field",
    "unenrolled","over-batch","new-user","changed-role","group","domain","anyone","expiring-grant","ownership-pending",
    "inherited-changed","inherited-unknown","limited-access","published-view","deleted-collaborator","duplicate-opaque-id",
    "permission-denied","permission-page","acl-missing","shared-output","output-in-source","derivative-acl-open","foreign-output-owner",
    "moved-derivative","renamed-derivative","missing-provider-checksum","wrong-provider-checksum","same-name-replacement",
    "missing-receipt-checksum","invalid-receipt-checksum"]) {
    assert.equal(await pilotFixture(mode),null,mode);
  }
  assert.equal(await pilotFixture("ok","application/vnd.google-apps.document"),null);
});
