/** Read-only cloud PDF archive. Every call must pass dispatch_ authentication.
 * Set REPORT_ARCHIVE_FOLDER_ID only in private Apps Script properties.
 * This root is deliberately separate from manually linked inspection documents.
 */
function archiveRoot_(){
 const root=props_().getProperty('REPORT_ARCHIVE_FOLDER_ID');
 if(!root)throw Error('Cloud report library is not configured. Ask the workspace owner to connect the private storage folder.');
 return DriveApp.getFolderById(root);
}
function archiveId_(id){
 if(typeof id!=='string'||!/^[-\w]{8,150}$/.test(id))throw Error('Invalid archive item.');
 return id;
}
function archiveContained_(item,rootId){
 if(item.isTrashed())return false;
 if(item.getId()===rootId)return true;
 const pending=[],seen=new Set();
 let parents=item.getParents();while(parents.hasNext())pending.push(parents.next());
 while(pending.length&&seen.size<200){
  const f=pending.shift(),id=f.getId();if(seen.has(id))continue;seen.add(id);
  if(f.isTrashed())continue;if(id===rootId)return true;
  parents=f.getParents();while(parents.hasNext())pending.push(parents.next());
 }
 return false;
}
function archivePdf_(f){
 return !f.isTrashed()&&f.getMimeType()==='application/pdf'&&/\.pdf$/i.test(f.getName());
}
function archiveList_(b,email){
 const root=archiveRoot_(),rootId=root.getId(),id=b.folder?archiveId_(b.folder):rootId;
 if(root.isTrashed())throw Error('Cloud report library is unavailable.');
 const folder=id===rootId?root:DriveApp.getFolderById(id);
 if(!archiveContained_(folder,rootId))throw Error('This folder is outside the report archive.');
 const cache=CacheService.getScriptCache();
 let scan={email,rootId,id,phase:'folders',token:''};
 if(b.cursor){
  if(typeof b.cursor!=='string'||!/^[-\w]{10,80}$/.test(b.cursor))throw Error('Invalid archive page.');
  const raw=cache.get('CMM_ARC_'+b.cursor);if(!raw)throw Error('Archive page expired. Refresh this folder.');
  scan=JSON.parse(raw);
  if(scan.email!==email||scan.rootId!==rootId||scan.id!==id)throw Error('Invalid archive page.');
 }
 const folders=[],files=[],start=Date.now(),available=()=>folders.length+files.length<80&&Date.now()-start<6500;
 if(scan.phase==='folders'){
  const it=scan.token?DriveApp.continueFolderIterator(scan.token):folder.getFolders();
  while(it.hasNext()&&available()){const child=it.next();if(!child.isTrashed())folders.push({id:child.getId(),name:child.getName()});}
  if(it.hasNext())scan.token=it.getContinuationToken();else{scan.phase='files';scan.token='';}
 }
 if(scan.phase==='files'&&available()){
  const it=scan.token?DriveApp.continueFileIterator(scan.token):folder.getFiles();
  while(it.hasNext()&&available()){
   const f=it.next();if(!archivePdf_(f))continue;
   files.push({id:f.getId(),name:f.getName(),size:f.getSize(),modified:f.getLastUpdated().toISOString()});
  }
  if(it.hasNext())scan.token=it.getContinuationToken();else scan.phase='done';
 }
 let cursor='';if(scan.phase!=='done'){cursor=Utilities.getUuid();cache.put('CMM_ARC_'+cursor,JSON.stringify(scan),600);}
 return {folders,files,cursor};
}
function archiveFile_(b,email){
 const root=archiveRoot_();if(root.isTrashed())throw Error('Cloud report library is unavailable.');
 const f=DriveApp.getFileById(archiveId_(b.id));
 if(!archiveContained_(f,root.getId())||!archivePdf_(f))throw Error('This PDF is unavailable in the report archive.');
 if(f.getSize()>MAX_PDF)throw Error('This PDF exceeds the portal download limit of 10 MB.');
 const bytes=f.getBlob().getBytes();if(bytes.length>MAX_PDF)throw Error('This PDF exceeds the portal download limit of 10 MB.');
 if(bytes.length<5||String.fromCharCode.apply(null,bytes.slice(0,5))!=='%PDF-')throw Error('The PDF is not ready or is invalid. Please retry after synchronization.');
 return {name:f.getName(),base64:Utilities.base64Encode(bytes)};
}
