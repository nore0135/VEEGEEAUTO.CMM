/* Private authenticated cloud archive: folder-at-a-time, no public URLs or local cache. */
let arc={trail:[],folders:[],files:[],cursor:'',error:'',loaded:false,busy:false,generation:0,q:''};
function archiveReset(){
 arc={trail:[],folders:[],files:[],cursor:'',error:'',loaded:false,busy:false,generation:arc.generation+1,q:''};
}
function archiveRefresh(){
 arc.folders=[];arc.files=[];arc.cursor='';arc.error='';arc.loaded=false;arc.busy=false;arc.generation++;archiveLoad(false);
}
function archiveOpen(id,name){
 arc.trail.push({id,name});arc.q='';archiveRefresh();
}
function archiveGo(index){
 arc.trail=arc.trail.slice(0,index+1);arc.q='';archiveRefresh();
}
async function archiveLoad(more){
 if(preview||!state||arc.busy)return;
 const generation=arc.generation,folder=arc.trail.length?arc.trail[arc.trail.length-1].id:'';
 arc.busy=true;arc.loaded=true;arc.error='';
 if(view==='archive')render();
 try{
  const r=await api('archiveList',{folder,cursor:more?arc.cursor:''});
  if(generation!==arc.generation)return;
  const merge=(a,b)=>[...new Map([...a,...b].map(x=>[x.id,x])).values()].sort((x,y)=>x.name.localeCompare(y.name,undefined,{numeric:true}));
  arc.folders=merge(more?arc.folders:[],r.folders||[]);arc.files=merge(more?arc.files:[],r.files||[]);arc.cursor=r.cursor||'';
 }catch(e){if(generation===arc.generation)arc.error=/Select a valid option|Unknown action|Invalid action|Administrator access is required/i.test(e.message)?'The cloud archive backend has not been deployed yet. Ask the workspace owner.':e.message;}
 finally{if(generation===arc.generation){arc.busy=false;if(state&&view==='archive')render();}}
}
function archiveItems(){
 const matches=x=>!arc.q||x.name.toLowerCase().includes(arc.q.toLowerCase());
 const folders=arc.folders.filter(matches),files=arc.files.filter(matches);
 return `<div class="report-grid">${folders.map(f=>`<article class="report-card"><div class="report-meta"><span class="file-icon">${icon('drive')}</span><span class="line-tag">Folder</span></div><h3>${esc(f.name)}</h3><div class="actions"><button type="button" class="btn" data-arc-folder="${esc(f.id)}">Open folder ${icon('chevron')}</button></div></article>`).join('')}${files.map(f=>`<article class="report-card"><div class="report-meta"><span class="file-icon">${icon('file')}</span><span class="line-tag">PDF</span></div><h3>${esc(f.name)}</h3><div class="report-meta"><span>${Math.ceil(f.size/1024)} KB</span><span>${esc(new Date(f.modified).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}))}</span></div><div class="actions"><button class="btn" data-arc-file="${esc(f.id)}" data-arc-mode="view">${icon('eye')} View</button><button class="btn" data-arc-file="${esc(f.id)}">${icon('download')} Download</button></div></article>`).join('')}</div>${!folders.length&&!files.length&&!arc.busy&&!arc.error?empty(arc.q?'No matching items in this page':'No PDFs or folders yet',arc.cursor?'Load more to see additional items.':'New reports appear here after they sync to private cloud storage.'):''}`;
}
function archiveRender(){
 const controls='<button type="button" class="btn" id="arc-refresh">'+icon('refresh')+' Refresh folder</button>';
 if(preview)return heading('Cloud report library','Browse synchronized reports from private cloud storage.')+empty('Not connected','Cloud reports are only available in the signed-in workspace.');
 return heading('Cloud report library','Browse synchronized PDFs by their original production folder and date.',controls)+
 `<section class="panel" style="margin-bottom:21px"><div class="filterbar" style="flex-wrap:wrap"><button type="button" class="btn" data-arc-crumb="-1">Archive</button>${arc.trail.map((f,i)=>`<span>/</span><button class="btn" type="button" data-arc-crumb="${i}">${esc(f.name)}</button>`).join('')}<div class="searchbox">${icon('search')}<input id="arc-search" value="${esc(arc.q)}" placeholder="Filter loaded items" aria-label="Filter loaded archive items"></div></div></section>${arc.error?`<div class="notice info" role="alert">${esc(arc.error)}</div>`:''}<div id="arc-items">${archiveItems()}</div>${arc.busy?'<p role="status">Loading cloud reports…</p>':''}${arc.cursor&&!arc.busy?'<div class="actions"><button type="button" class="btn" id="arc-more">Load more</button></div>':''}`;
}
function archiveBindItems(){
 $$('[data-arc-folder]').forEach(el=>el.onclick=()=>{const f=arc.folders.find(x=>x.id===el.dataset.arcFolder);if(f)archiveOpen(f.id,f.name);});
 $$('[data-arc-file]').forEach(el=>el.onclick=()=>archiveDownload(el.dataset.arcFile,el.dataset.arcMode));
}
function archiveMount(){
 if(view!=='archive'||preview||!state)return;
 $('#arc-refresh').onclick=archiveRefresh;
 $$('[data-arc-crumb]').forEach(el=>el.onclick=()=>archiveGo(Number(el.dataset.arcCrumb)));
 if($('#arc-more'))$('#arc-more').onclick=()=>archiveLoad(true);
 $('#arc-search').oninput=e=>{arc.q=e.target.value;$('#arc-items').innerHTML=archiveItems();archiveBindItems();};
 archiveBindItems();
 if(!arc.loaded&&!arc.busy)archiveLoad(false);
}
async function archiveDownload(id,mode){
 const popup=mode==='view'?window.open('about:blank','_blank'):null;
 if(popup)popup.opener=null;
 const generation=arc.generation;
 try{
  toast('Preparing cloud PDF…');const r=await api('archiveFile',{id});
  if(!state||generation!==arc.generation){if(popup)popup.close();return;}
  const bytes=Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  if(popup)popup.location.href=url;else{const a=document.createElement('a');a.href=url;a.download=r.name;a.click();}
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  toast(mode==='view'&&popup?'Cloud PDF opened.':'PDF download ready.');
 }catch(e){if(popup)popup.close();toast(e.message);}
}

/* Refresh small, fully loaded folders automatically while visibly open.
 * Large/paged folders keep their place until the user refreshes explicitly. */
setInterval(async()=>{
 if(typeof state==='undefined'||!state||preview||view!=='archive'||document.hidden||arc.busy||arc.error||arc.cursor||!arc.loaded||arc.folders.length+arc.files.length>=80||document.activeElement?.id==='arc-search')return;
 const generation=arc.generation,folder=arc.trail.length?arc.trail[arc.trail.length-1].id:'';
 arc.busy=true;
 try{
  const r=await api('archiveList',{folder,cursor:''});if(generation!==arc.generation)return;
  const sorted=a=>(a||[]).slice().sort((x,y)=>x.name.localeCompare(y.name,undefined,{numeric:true}));
  const folders=sorted(r.folders),files=sorted(r.files);
  if(JSON.stringify([arc.folders,arc.files])!==JSON.stringify([folders,files])||arc.cursor!==(r.cursor||'')){
   arc.folders=folders;arc.files=files;arc.cursor=r.cursor||'';arc.busy=false;
   if(view==='archive'&&state)render();
  }
 }catch(e){/* A transient poll failure must not discard already loaded reports. */}
 finally{if(generation===arc.generation)arc.busy=false;}
},120000);
