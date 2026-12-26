const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let seq=0; const cache=new Map();
function iter(items, offset=0){return {hasNext:()=>offset<items.length,next:()=>items[offset++],getContinuationToken:()=>{const key='it'+(++seq);cache.set(key,()=>iter(items,offset));return key;}}}
function folder(id,parents=[],child=[],files=[],trashed=false){return {getId:()=>id,getName:()=>id,getParents:()=>iter(parents),getFolders:()=>iter(child),getFiles:()=>iter(files),isTrashed:()=>trashed};}
function file(id,name,parents,type='application/pdf',size=6){return {getId:()=>id,getName:()=>name,getParents:()=>iter(parents),getMimeType:()=>type,getSize:()=>size,getLastUpdated:()=>new Date('2026-01-01T00:00:00Z'),isTrashed:()=>false,getBlob:()=>({getBytes:()=>[37,80,68,70,45,10]})};}
const kids=[],files=[],root=folder('root12345',[],kids,files),outside=folder('outside123'),child=folder('child1234',[root],[],[]);
kids.push(child);const publicOutside=file('outsidefile','outside.pdf',[outside]);const report=file('report123','ok.pdf',[root]);const shortcut=file('shortcut123','secret.pdf',[root],'application/vnd.google-apps.shortcut');
files.push(report,shortcut,...Array.from({length:100},(_,i)=>file('file_'+String(i).padStart(8,'0'),'file'+i+'.pdf',[root])));
const map=new Map([root,child,outside].map(f=>[f.getId(),f]));
const fileMap=new Map([report,publicOutside,shortcut].map(f=>[f.getId(),f]));
const ctx=vm.createContext({DriveApp:{getFolderById:id=>map.get(id),getFileById:id=>fileMap.get(id),continueFolderIterator:id=>cache.get(id)(),continueFileIterator:id=>cache.get(id)()},props_:()=>({getProperty:()=>root.getId()}),CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},Utilities:{getUuid:()=>('cursor-uuid-'+(++seq)),base64Encode:b=>Buffer.from(b).toString('base64')},MAX_PDF:10*1024*1024});
vm.runInContext(fs.readFileSync('Archive.gs','utf8'),ctx);
const first=ctx.archiveList_({},'one@example.test');assert.equal(first.folders.length,1);assert.equal(first.files.length,79);assert(first.cursor);assert(!first.files.some(f=>f.id==='shortcut123'));
assert.throws(()=>ctx.archiveList_({cursor:first.cursor},'other@example.test'),/Invalid archive page/);
const second=ctx.archiveList_({cursor:first.cursor},'one@example.test');assert.equal(second.files.length,22);assert.equal(second.cursor,'');
assert.throws(()=>ctx.archiveList_({folder:'outside123'},'one@example.test'),/outside/);
assert.throws(()=>ctx.archiveFile_({id:'outsidefile'},'one@example.test'),/unavailable/);
assert.throws(()=>ctx.archiveFile_({id:'shortcut123'},'one@example.test'),/unavailable/);
assert.equal(ctx.archiveFile_({id:'report123'},'one@example.test').base64,'JVBERi0K');
const backend=fs.readFileSync('Code.gs','utf8');assert(backend.indexOf("auth_(b.token,c)")<backend.indexOf("if(b.action==='archiveList')"));
for(const html of ['portal.html','workspace-preview.html']){const s=fs.readFileSync(html,'utf8');assert(s.indexOf('archive.js')<s.indexOf('app.js'));}
console.log('Archive: paging, PDF-only filtering, root containment, cursor isolation, download and integration tests passed.');

const frontCtx=vm.createContext({setInterval:()=>{},esc:v=>String(v).replace(/[<>&"']/g,ch=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[ch])),icon:()=>'',empty:()=>''});
vm.runInContext(fs.readFileSync('archive.js','utf8'),frontCtx);
vm.runInContext("arc.folders=[{id:'child1234',name:'<script>not html</script>'}];arc.files=[];",frontCtx);
assert(frontCtx.archiveItems().includes('&lt;script&gt;'));assert(!frontCtx.archiveItems().includes('<script>'));
console.log('Archive front-end escaping test passed.');
