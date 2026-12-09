(function (win) {
  "use strict";
  win.ProgressProtectionUI = {create:function(options){
    var doc=options.win.document, api=options.api, store=options.store, coordinator=options.coordinator;
    var dialog=doc.getElementById("protectionDialog"), candidate=null, folder=null, connected=false, restoringFolder=false;
    var returnFocus=null, folderMessage="尚未选择备份文件夹", message="", suspended=null, connection=0;
    var disk=api.createDiskWriter({words:options.words,onStatus:function(s){
      var labels={off:"自动备份未设置",checking:"正在检查备份",review:"已有备份待确认",ready:"自动备份已连接",writing:"正在备份…",saved:"已自动备份",permission:"备份需重新授权",error:"自动备份未成功"};
      doc.getElementById("backupStatus").textContent=labels[s.kind] || "自动备份未设置";
      if(s.kind === "saved") folderMessage="备份文件夹："+s.folder+" · 最近备份 "+time(s.latest.savedAt);
      else if(s.kind === "permission")folderMessage="备份文件夹需要重新授权，浏览器中的进度仍会自动保存。";
      else if(s.kind === "error")folderMessage="自动备份未完成："+(s.error || "请检查文件夹权限和空间");
      doc.getElementById("btnBackupResume").hidden=s.kind !== "permission";
      render();
    }});
    function byId(id){return doc.getElementById(id);}
    function time(value){return value ? new Date(value).toLocaleString("zh-CN",{hour12:false}) : "升级前记录";}
    function stats(data){
      return "已掌握 "+Object.keys(data.excluded || {}).length+" 词 · 星标 "+Object.keys(data.starred || {}).length+
        " 词 · 普通已看 "+Object.keys(data.seen || {}).length+" 词 · 生词本已看 "+Object.keys(data.starProgress && data.starProgress.seen || {}).length+
        " 词 · 词根已看 "+Object.keys(data.rootProgress && data.rootProgress.seen || {}).length+" 词";
    }
    function render(){
      byId("folderStatus").textContent=folderMessage;
      byId("protectionMessage").textContent=message;
      if(dialog.hidden)return;
      byId("localProgressStatus").textContent=store.blocked ? "已有存档无法读取，已停止覆盖。请选择有效快照或完整备份恢复。" :
        stats(options.getData())+"。日常自动保存，直接从上次位置继续。";
      var list=byId("snapshotList");list.textContent="";
      store.snapshots().forEach(function(s){
        var b=doc.createElement("button");b.className="btn";b.textContent=time(s.savedAt)+" · "+stats(s.data);
        b.disabled=!coordinator.writable;b.addEventListener("click",function(){preview({data:s.data,savedAt:s.savedAt},"浏览器快照",false);});list.appendChild(b);
      });
      if(!list.childNodes.length){var p=doc.createElement("p");p.textContent="还没有可恢复的快照；学习后会自动保留。";list.appendChild(p);}
    }
    function updateAccess(){
      ["btnBackupFolder","btnBackupResume","btnRestoreProgress","btnUseCurrent","btnImportProgress","btnExportProgress"].forEach(function(id){
        byId(id).disabled=!coordinator.writable || (id === "btnExportProgress" && store.blocked);
      });
      render();
    }
    function open(){
      if(!dialog.hidden)return;
      returnFocus=doc.activeElement;dialog.hidden=false;
      if(typeof dialog.showModal === "function")dialog.showModal();else dialog.setAttribute("open","");
      render();byId("btnProtectionClose").focus();
    }
    function close(){
      if(typeof dialog.close === "function")dialog.close();else dialog.removeAttribute("open");
      dialog.hidden=true;if(returnFocus && returnFocus.isConnected)returnFocus.focus();
    }
    function preview(file,title,fromFolder){
      candidate={file:file,fromFolder:fromFolder};byId("restorePreview").hidden=false;
      byId("previewTitle").textContent=title+" · "+time(file.savedAt);
      byId("previewStats").textContent=stats(file.data)+"。当前位置："+(file.data.mode === "roots" ? file.data.rootProgress && file.data.rootProgress.cursor :
        file.data.mode === "starred" ? file.data.starProgress && file.data.starProgress.cursor : file.data.cursor || "本轮完成/选词台");
      byId("btnUseCurrent").hidden=!fromFolder || store.blocked;
      updateAccess();open();
    }
    function dismiss(){candidate=null;byId("restorePreview").hidden=true;byId("btnUseCurrent").hidden=true;}
    function backup(data,revision,savedAt){
      render();if(!connected || !coordinator.writable)return;
      try { disk.enqueue(data,revision,savedAt).catch(function(e){message=e.message;render();}); }
      catch(e){message=e.message;render();}
    }
    async function rememberFolder(){
      try{await api.handleDB(options.win,options.key,folder,true);}
      catch(e){message="备份已连接，但浏览器未能记住文件夹，下次需重新选择。";render();}
    }
    async function connect(handle,automatic){
      var token=++connection;connected=false;folder=handle;
      folderMessage="正在检查文件夹里的完整备份…";render();
      try {
        var permission=await handle.queryPermission({mode:"readwrite"});
        if(token !== connection || !coordinator.writable)return;
        if(permission !== "granted"){
          suspended=handle;folderMessage="上次的备份文件夹需要重新授权，点“继续自动备份”。";
          byId("backupStatus").textContent="备份需重新授权";byId("btnBackupResume").hidden=false;render();return;
        }
        var file=await disk.connect(handle);
        if(token !== connection || !coordinator.writable)return;
        suspended=null;byId("btnBackupResume").hidden=true;
        var primary;
        try{primary=JSON.parse(options.win.localStorage.getItem(options.key));}catch(_){}
        var meta=primary && primary.storageMeta;
        // A previously authorized folder can resume quietly only if local progress is valid and at least as new.
        var resume=automatic && !store.blocked && meta && file &&
          Date.parse(meta.savedAt) >= Date.parse(file.savedAt) && meta.revision >= file.revision;
        if(file && !resume){preview(file,"文件夹内已有完整备份",true);message="请先恢复备份，或明确选择使用当前进度。确认前不会覆盖目录中的记录。";render();return;}
        disk.acceptExisting();connected=true;folderMessage="备份文件夹："+handle.name;
        await rememberFolder();
        if(coordinator.writable && !store.blocked)backup(options.getData(),store.revision,meta && meta.savedAt);
      }catch(e){if(token === connection){folderMessage=e.message;message=e.message;render();}}
    }
    async function resumeStoredFolder(){
      if(restoringFolder || !coordinator.writable || connected)return;
      restoringFolder=true;
      try{var saved=await api.handleDB(options.win,options.key,null,false);if(saved && coordinator.writable)await connect(saved,true);}
      catch(_){/* No remembered handle does not interfere with ordinary browser saving. */}
      finally{restoringFolder=false;}
    }
    byId("btnProtection").addEventListener("click",open);
    byId("btnProtectionClose").addEventListener("click",close);
    dialog.addEventListener("cancel",function(e){e.preventDefault();close();});
    byId("btnTakeover").addEventListener("click",async function(){
      var b=byId("btnTakeover");b.disabled=true;b.textContent="正在切换…";
      try{await coordinator.takeover();}finally{b.disabled=false;b.textContent="在此页继续";updateAccess();}
    });
    byId("btnBackupFolder").addEventListener("click",async function(){
      if(!coordinator.writable)return;
      if(typeof options.win.showDirectoryPicker !== "function"){
        message="此浏览器不支持自动写入本机文件夹。请在 Chrome 打开原网页设置自动备份，或使用完整备份文件。";render();return;
      }
      try{var handle=await options.win.showDirectoryPicker({id:"cet6-progress",mode:"readwrite"});if(coordinator.writable)await connect(handle,false);}
      catch(e){if(e.name !== "AbortError"){message="文件夹未连接："+e.message;render();}}
    });
    byId("btnBackupResume").addEventListener("click",async function(){
      var handle=suspended || folder;if(!handle || !coordinator.writable)return;
      try{if(await handle.requestPermission({mode:"readwrite"}) === "granted")await connect(handle,true);
        else{message="未获得文件夹授权；浏览器进度仍会自动保存。";render();}}
      catch(e){message=e.message;render();}
    });
    byId("btnImportProgress").addEventListener("click",function(){if(coordinator.writable)byId("progressFile").click();});
    byId("progressFile").addEventListener("change",async function(){
      var file=this.files[0];this.value="";if(!file || !coordinator.writable)return;
      try{if(file.size > 5*1024*1024)throw Error("备份文件过大，请选择本网页生成的完整 JSON 备份。");
        var e=api.parseEnvelope(await file.text(),options.words);if(coordinator.writable)preview(e,"完整备份文件",false);
      }catch(e){message=e.message;dismiss();render();}
    });
    byId("btnExportProgress").addEventListener("click",function(){
      if(!coordinator.writable || store.blocked)return;
      var e=api.envelope(options.getData(),options.words,store.revision);
      options.download(new options.win.Blob([JSON.stringify(e,null,2)],{type:"application/json;charset=utf-8"}),"速记完整进度-"+new Date().toISOString().slice(0,10)+".json");
    });
    byId("btnRestoreProgress").addEventListener("click",async function(){
      if(!candidate || !coordinator.writable)return;
      var selected=candidate;
      if(!options.win.confirm("恢复这份进度？\n"+stats(selected.file.data)+"\n当前有效进度会先保留为浏览器快照。"))return;
      if(!options.restore(selected.file.data)){message="进度未能恢复，原记录仍保留。";render();return;}
      if(selected.fromFolder){disk.acceptExisting();connected=true;await rememberFolder();}
      dismiss();message="已恢复完整进度，可从原位置继续。";render();
      backup(options.getData(),store.revision);
    });
    byId("btnUseCurrent").addEventListener("click",async function(){
      if(!candidate || !candidate.fromFolder || !coordinator.writable || store.blocked)return;
      if(!options.win.confirm("使用当前浏览器进度更新此文件夹？\n"+stats(options.getData())+"\n目录中的备份将逐步替换为当前进度。"))return;
      disk.acceptExisting();connected=true;await rememberFolder();dismiss();message="已启用自动备份。";backup(options.getData(),store.revision);render();
    });
    byId("btnCancelRestore").addEventListener("click",function(){dismiss();message=connected ? "" : "尚未覆盖目录中的已有备份。";render();});
    if(!coordinator.supported){message="此浏览器不支持可靠的多标签页保护，请只打开一个学习页面。";}
    updateAccess();
    return {open:open,close:close,updateAccess:updateAccess,backup:backup,resumeStoredFolder:resumeStoredFolder,
      drain:function(){return disk.drain();}};
  }};
})(window);
