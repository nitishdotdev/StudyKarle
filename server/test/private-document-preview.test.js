const assert=require('node:assert/strict');
const {resolvePrivateDocumentPreview:run,artifactName}=require('../src/services/privateDocumentPreview');
const source='source_id_123', library='library_id_123', folder='folder_id_123', root='root_drive_123', pdf='pdf_item_123', mime='application/msword', dir='application/vnd.google-apps.folder', time='2026-12-17T00:00:00Z';
function checks(mode) {
const row={drive_id:source,mime_type:mime,modified_time:time};
const base={shared:false,trashed:false};
let reads=0;
const drive={files:{get:async ({fileId})=>({data:{
root:{id:root}, [root]:{id:root,mimeType:dir,...base},
[library]:{id:library,mimeType:dir,parents:[mode==='ancestor'?folder:root],...base},
[folder]:{id:folder,mimeType:dir,parents:[mode==='nested'?library:root],...base},
[source]:{id:source,mimeType:mime,parents:[library],version:mode==='race'&&++reads>1?'2':'1',modifiedTime:mode==='stale'?'2026-12-16T00:00:00Z':time,...base},
[pdf]:{id:pdf,mimeType:'application/pdf',name:artifactName(source,'1'),parents:[folder],size:mode==='large'?'99999999':'15',...base}
}[fileId]}),list:async ({q})=>{assert.ok(q.includes(artifactName(source,'1')));return {data:{incompleteSearch:mode==='incomplete',files:mode==='duplicate'?[{id:pdf},{id:pdf}]:[{id:pdf}]}}}},
permissions:{list:async ({fileId})=>({data:{permissions:[{type:'user',role:'owner'},...(mode==='public'&&fileId===pdf?[{type:'anyone',role:'reader'}]:[])]}})}};
return run(row,{drive,folderId:mode==='unconfigured'?'':folder,libraryId:library});
}
(async()=>{assert.deepEqual(await checks('ok'),{driveId:pdf,sizeBytes:15});
for(const mode of ['large','stale','race','duplicate','public','incomplete','nested','ancestor','unconfigured'])assert.equal(await checks(mode),null,mode);
console.log('10 synthetic resolver assertions passed');})().catch(e=>{console.error(e);process.exitCode=1;});
