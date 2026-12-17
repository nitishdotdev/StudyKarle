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
