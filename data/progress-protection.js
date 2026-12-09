/* Local progress safety. No account, network or vocabulary changes. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ProgressProtection = api;
})(typeof window === "object" ? window : this, function () {
  "use strict";
  var slots = ["速记进度-A.json", "速记进度-B.json"];
  var identities=new WeakMap(), vocabularies=new WeakMap(), multiply=Math.imul;
  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = multiply(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, "0");
  }
  function bankId(words) { if(!identities.has(words))identities.set(words,"words-"+words.length+"-"+hash(JSON.stringify(words)));return identities.get(words); }
  function object(value) { return value && typeof value === "object" && !Array.isArray(value); }
  function payload(data) { var d = Object.assign({}, data); delete d.storageMeta; delete d._requiresMigration; return d; }
  function remapProgress(data, words) {
    var copy = JSON.parse(JSON.stringify(data)), known = new Set(words), aliases = Object.create(null), changed = false;
    words.forEach(function (word) {
      var key = String(word).normalize("NFKC").toLowerCase();
      if (!aliases[key]) aliases[key] = word;
      else if (aliases[key] !== word) aliases[key] = null;
    });
    function word(value) {
      if (typeof value !== "string") return value;
      if (known.has(value)) return value;
      var match = aliases[value.normalize("NFKC").toLowerCase()];
      if (match) { changed = true; return match; }
      changed = true; return null;
    }
    function mapKeys(value) {
      if (value === undefined) return;
      if (!object(value)) return;
      var next = Object.create(null);
      Object.keys(value).forEach(function (key) {
        var mapped = word(key);
        if (mapped) {
          if (Object.prototype.hasOwnProperty.call(next, mapped) && next[mapped] !== value[key]) changed = true;
          next[mapped] = value[key];
        }
      });
      if (Object.keys(next).length !== Object.keys(value).length || Object.keys(next).some(function (key) { return !Object.prototype.hasOwnProperty.call(value, key); })) changed = true;
      Object.keys(value).forEach(function (key) { if (word(key) !== key) changed = true; });
      return next;
    }
    ["excluded", "seen", "starred"].forEach(function (key) { if (copy[key] !== undefined) copy[key] = mapKeys(copy[key]); });
    ["cursor"].forEach(function (key) { if (copy[key] !== undefined) copy[key] = word(copy[key]); });
    ["starProgress", "rootProgress"].forEach(function (key) {
      var progress = copy[key]; if (!object(progress)) return;
      if (progress.seen !== undefined) progress.seen = mapKeys(progress.seen);
      if (progress.cursor !== undefined) progress.cursor = word(progress.cursor);
      if (object(progress.cursors)) Object.keys(progress.cursors).forEach(function (id) { progress.cursors[id] = word(progress.cursors[id]); });
    });
    if (object(copy.lastAction) && Array.isArray(copy.lastAction.entries)) {
      copy.lastAction.entries = copy.lastAction.entries.filter(function (entry) {
        if (!object(entry)) return true;
        var mapped = word(entry.word);
        if (!mapped) return false;
        entry.word = mapped; return true;
      });
      if (!copy.lastAction.entries.length) copy.lastAction = null;
      else if (copy.lastAction.cursor !== undefined) copy.lastAction.cursor = word(copy.lastAction.cursor);
    }
    if (changed) copy._requiresMigration = true;
    return copy;
  }
  function validate(data, words, strict) {
    if (!object(data) || !["excluded", "seen", "starred", "rootProgress", "starProgress"].some(function (k) { return k in data; }))
      throw Error("存档没有有效的学习进度");
    if (data.version !== undefined && ![1, 2, 3, 4].includes(data.version)) throw Error("不支持此存档版本");
    if(!vocabularies.has(words))vocabularies.set(words,new Set(words));var known=vocabularies.get(words);
    function map(m, required) {
      if (m === undefined && !required) return;
      if (!object(m) || Object.keys(m).some(function (w) { return !known.has(w) || m[w] !== 1; })) throw Error("存档词库或标记无效");
    }
    function cursor(c, required) {
      if (c === undefined && !required) return;
      if (c !== null && !known.has(c)) throw Error("存档当前位置不属于此词库");
    }
    ["excluded", "seen", "starred"].forEach(function (k) { map(data[k], strict); }); cursor(data.cursor, strict);
    ["starProgress", "rootProgress"].forEach(function (k) {
      if (data[k] === undefined && !strict) return;
      if (!object(data[k])) throw Error("存档模式进度无效");
      map(data[k].seen, strict); cursor(data[k].cursor, strict);
      if (strict && typeof data[k].backtracking !== "boolean") throw Error("存档模式进度不完整");
    });
    if (strict && (data.version !== 4 || typeof data.studyActive !== "boolean" || typeof data.backtracking !== "boolean" ||
        !["all", "starred", "roots"].includes(data.mode) || !["library", "group", "study"].includes(data.rootScreen)))
      throw Error("存档状态不完整");
    if (data.lastAction != null) {
      var a = data.lastAction;
      if (!object(a) || !["exclude", "restore"].includes(a.type) || !Array.isArray(a.entries) ||
          a.entries.some(function (e) { return !object(e) || !known.has(e.word) ||
            ["excluded", "starred", "seen", "starSeen", "rootSeen"].some(function (k) { return e[k] !== 0 && e[k] !== 1; }); }))
        throw Error("存档撤销记录无效");
    }
    return data;
  }
  function envelope(data, words, revision, savedAt) {
    data = payload(data); validate(data, words, true);
    return {format:"cet6-speed-progress", formatVersion:1, bankId:bankId(words), wordCount:words.length,
      savedAt:savedAt || new Date().toISOString(), revision:revision || 0, data:data, checksum:hash(JSON.stringify(data))};
  }
  function parseEnvelope(text, words) {
    var e;
    try { e = JSON.parse(text); } catch (_) { throw Error("备份不是有效的 JSON 文件"); }
    if (!object(e) || e.format !== "cet6-speed-progress" || e.formatVersion !== 1) throw Error("不支持此备份版本");
    if (e.checksum !== hash(JSON.stringify(e.data))) throw Error("备份校验失败，文件可能已损坏");
    if (!Number.isSafeInteger(e.revision) || e.revision < 0 || !Number.isFinite(Date.parse(e.savedAt))) throw Error("备份时间或修订号无效");
    if (e.bankId !== bankId(words) || e.wordCount !== words.length) {
      var delta = Math.abs(Number(e.wordCount) - words.length);
      if (!Number.isSafeInteger(e.wordCount) || delta > Math.max(10, Math.ceil(words.length * 0.02))) throw Error("这份备份与当前词库差异过大");
      e.data = payload(remapProgress(e.data, words));
      validate(e.data, words, true);
      e.bankId = bankId(words); e.wordCount = words.length;
      e.checksum = hash(JSON.stringify(e.data)); e.migrated = true;
    } else validate(e.data, words, true);
    return e;
  }
  function createStore(options) {
    var storage=options.storage, key=options.key, words=options.words, baseline=null, blocked=false, revision=0, lastError=null;
    function status(kind, message) { lastError = kind === "saved" ? null : message; if (options.onStatus) options.onStatus({kind:kind,message:message}); }
    function decode(raw) {
      var d=JSON.parse(raw), meta=d && d.storageMeta, staleBank=false;
      if (meta) {
        if (meta.version !== 1 || meta.checksum !== hash(JSON.stringify(payload(d))) ||
            !Number.isSafeInteger(meta.revision) || meta.revision < 1 || !Number.isFinite(Date.parse(meta.savedAt))) throw Error("进度存档校验失败");
        staleBank = meta.bankId !== bankId(words);
      }
      if (staleBank || !meta) d=remapProgress(d, words);
      validate(d, words, false);
      if (staleBank) d._requiresMigration = true;
      return d;
    }
    function snapshots() {
      var list=[];
      ["-snapshot-0", "-snapshot-1", "-snapshot-2", "-before-notebook", "-before-morphology"].forEach(function (suffix) {
        try {
          var raw=storage.getItem(key+suffix); if (!raw) return;
          var d=decode(raw), m=d.storageMeta || {};
          list.push({id:key+suffix,data:payload(d),savedAt:m.savedAt || null,revision:m.revision || 0,migrated:!!d._requiresMigration});
        } catch (_) { /* Invalid snapshots are never recovery candidates. */ }
      });
      return list.sort(function (a,b) { return b.revision-a.revision || (Date.parse(b.savedAt)||0)-(Date.parse(a.savedAt)||0); });
    }
    function read() {
      var raw;
      try { raw=storage.getItem(key); baseline=raw; }
      catch (_) { blocked=true; status("error","浏览器未能读取进度，请检查存储设置。已有记录不会被覆盖。"); return {data:null,blocked:true}; }
      var d;
      try {
        if (raw !== null) d=decode(raw);
        else {
          var available=snapshots();
          if (available.length) { d=available[0].data; blocked=false;revision=available[0].revision;status("recovered","主进度缺失，已读取最近有效快照。"); return {data:d,recovered:true,blocked:false}; }
        }
        blocked=false; revision=d && d.storageMeta ? d.storageMeta.revision : 0;
        return {data:d ? payload(d) : null,blocked:false,revision:revision,migrated:!!(d && d._requiresMigration),savedAt:d && d.storageMeta && d.storageMeta.savedAt};
      } catch (_) {
        var history=snapshots();
        if (history.length) {
          blocked=false; revision=history[0].revision;
          status("recovered","当前存档损坏，已读取最近有效快照；损坏原文会保留。");
          return {data:history[0].data,recovered:true,migrated:!!history[0].data._requiresMigration,blocked:false};
        }
        blocked=true; status("blocked","已有进度无法读取，已停止覆盖。请在“进度保护”中恢复完整备份。");
        return {data:null,blocked:true};
      }
    }
    function save(data, requireSnapshot) {
      if (options.canWrite && !options.canWrite()) { status("readonly","另一页面正在学习，本页不会写入进度。"); return false; }
      if (blocked) { status("blocked","已有存档损坏，恢复前不会写入空进度。"); return false; }
      var historyFailed=false;
      try {
        var latest=storage.getItem(key);
        if (latest !== baseline) {
          status("conflict","已发现其他页面的新进度，本次操作未写入。已同步最新进度。");
          if (options.onConflict) options.onConflict(); return false;
        }
        validate(data,words,false);
        if (latest) {
          try {
            decode(latest); var snapshotKey=key+"-snapshot-"+(revision%3);storage.setItem(snapshotKey,latest);
            if(storage.getItem(snapshotKey) !== latest)throw Error("快照校验失败");
          }
          catch (e) {
            var damaged=false;try {decode(latest);}catch(_){damaged=true;}
            if(damaged){
              var preserved=JSON.stringify({savedAt:new Date().toISOString(),raw:latest});storage.setItem(key+"-damaged",preserved);
              if(storage.getItem(key+"-damaged") !== preserved)throw Error("损坏原文未能留存");
            } else {
              if(requireSnapshot)throw Error("恢复前快照未能保存，原进度未改变。请检查浏览器存储空间。");
              historyFailed=true;
            }
          }
        }
        var next=payload(data), now=new Date().toISOString();
        next.storageMeta={version:1,bankId:bankId(words),revision:revision+1,savedAt:now,checksum:hash(JSON.stringify(payload(next)))};
        var raw=JSON.stringify(next); storage.setItem(key,raw); baseline=raw; revision++;
        if (storage.getItem(key) !== raw) throw Error("存档写入校验失败");
        status(historyFailed ? "warning" : "saved",historyFailed ? "进度已保存，但浏览器恢复快照保存失败，请检查存储空间。" : "进度已自动保存");
        if (options.onSaved) options.onSaved(payload(next),revision,now);
        return true;
      } catch (e) { status("error",e.message.includes("恢复前") ? e.message : "浏览器未能保存进度。当前操作关闭后可能丢失，请检查存储空间或设置。"); return false; }
    }
    return {read:read, save:save, snapshots:snapshots,
      restore:function(data) { try { validate(data,words,false); } catch (_) { return false; } var wasBlocked=blocked;blocked=false;var ok=save(data,true);if(!ok)blocked=wasBlocked;return ok; },
      get blocked(){return blocked;}, get revision(){return revision;}, get error(){return lastError;}};
  }
  function createDiskWriter(options) {
    var words=options.words, dir=null, awaiting=false, tail=Promise.resolve(), counter=0, latest=null, currentStatus="off", generation=0, seedNeeded=false;
    function status(kind,error) { currentStatus=kind; if(options.onStatus)options.onStatus({kind:kind,error:error,folder:dir && dir.name,latest:latest}); }
    async function connect(handle) {
      var token=++generation;
      dir=null; awaiting=true; status("checking");
      var candidates=[], invalid=0, foreign=false;
      for(var name of slots) {
        try {
          var f=await handle.getFileHandle(name), text=await (await f.getFile()).text();
          try { candidates.push(parseEnvelope(text,words)); }
          catch(e) { invalid++; if(e.message.includes("词库") || e.message.includes("版本")) foreign=true; }
        } catch(e) { if(e.name !== "NotFoundError") {if(token === generation)status("error",e.message);throw e;} }
      }
      if(token !== generation)throw Error("备份文件夹选择已更新");
      if(foreign || (invalid && !candidates.length)) {status("error","目录中的备份损坏或不兼容，未写入。");throw Error("目录中的备份损坏或不兼容，请选择其他文件夹或恢复有效备份。");}
      candidates.sort(function(a,b){return Date.parse(b.savedAt)-Date.parse(a.savedAt)||b.revision-a.revision;});
      var newest=candidates[0] || null, nextCounter=0;
      // Start with the other slot, preserving the newest complete file if a write fails.
      if(newest) {
        var first=await handle.getFileHandle(slots[0]).catch(function(){return null;});
        var firstText=first ? await (await first.getFile()).text() : null;
        var firstBackup;try{firstBackup=firstText && parseEnvelope(firstText,words);}catch(_){}
        nextCounter=firstBackup && firstBackup.checksum === newest.checksum && firstBackup.revision === newest.revision && firstBackup.savedAt === newest.savedAt ? 1 : 0;
      }
      if(token !== generation)throw Error("备份文件夹选择已更新");
      dir=handle;latest=newest;awaiting=!!newest;counter=nextCounter;seedNeeded=!newest;
      status(awaiting ? "review" : "ready"); return latest;
    }
    function enqueue(data,revision,savedAt) {
      if(awaiting) return Promise.reject(Error("先确认目录中已有备份的处理方式"));
      if(!dir) return Promise.reject(Error("尚未设置自动备份文件夹"));
      // Freeze each accepted commit before it enters the asynchronous write queue.
      var e=envelope(JSON.parse(JSON.stringify(data)),words,revision,savedAt), handle=dir, token=generation;
      var job=tail.catch(function(){}).then(async function(){
        if(token !== generation || handle !== dir || awaiting) throw Error("备份设置已改变");
        try {
          if(await handle.queryPermission({mode:"readwrite"}) !== "granted") {status("permission");throw Error("自动备份需要重新授权，请点“继续自动备份”。");}
          if(token !== generation || handle !== dir)throw Error("备份设置已改变");
          status("writing");
          var copies=seedNeeded ? 2 : 1;
          for(var i=0;i<copies;i++){
            if(token !== generation || handle !== dir)throw Error("备份设置已改变");
            var filename=slots[counter%2], f=await handle.getFileHandle(filename,{create:true}), stream=await f.createWritable();
            try {await stream.write(JSON.stringify(e));await stream.close();}catch(error){if(stream.abort)await stream.abort().catch(function(){});throw error;}
            var verified=parseEnvelope(await (await f.getFile()).text(),words);
            if(verified.checksum !== e.checksum || verified.savedAt !== e.savedAt || verified.revision !== e.revision) throw Error("磁盘备份写入校验失败");
            if(token !== generation || handle !== dir)throw Error("备份设置已改变");
            counter++;seedNeeded=false;
          }
          latest=e;status("saved");return e;
        } catch(error) {if(token === generation && currentStatus !== "permission")status("error",error.message);throw error;}
      });
      tail=job;return job;
    }
    return {connect:connect, enqueue:enqueue, acceptExisting:function(){awaiting=false;status("ready");},
      drain:function(){return tail.catch(function(){});},
      get status(){return currentStatus;}, get latest(){return latest;}, get handle(){return dir;}};
  }
  function handleDB(win,key,value,write) {
    return new Promise(function(resolve,reject){
      if(!win.indexedDB) {reject(Error("此浏览器无法保留备份文件夹授权"));return;}
      var req=win.indexedDB.open("cet6-progress-protection",1);
      req.onupgradeneeded=function(){req.result.createObjectStore("handles");};
      req.onerror=function(){reject(req.error);};
      req.onsuccess=function(){
        var db=req.result, tx=db.transaction("handles",write ? "readwrite":"readonly"), store=tx.objectStore("handles");
        var operation=write ? store.put(value,key) : store.get(key);
        tx.oncomplete=function(){db.close();resolve(write ? value : operation.result);};
        tx.onerror=tx.onabort=function(){db.close();reject(tx.error || Error("文件夹设置未能保存"));};
      };
    });
  }
  function createCoordinator(win,key,onChange,beforeRelease) {
    var supported=!!(win.navigator.locks && win.navigator.locks.request), writable=!supported, release=null, waiting=false;
    var channel=typeof win.BroadcastChannel === "function" ? new win.BroadcastChannel(key+"-tabs") : null;
    var closed=false, requestId=key+"-takeover", id=String(Math.random()), retryTimer=null;
    function changed(active) {writable=active;if(onChange)onChange(active);}
    function yieldLock(){if(release){changed(false);var r=release;release=null;Promise.resolve(beforeRelease && beforeRelease()).catch(function(){}).then(r);}}
    function message(m){if(m && m.type === "takeover" && m.id !== id)yieldLock();}
    if(channel)channel.onmessage=function(e){message(e.data);};
    win.addEventListener("storage",function(e){if(e.key === requestId && e.newValue){try{message(JSON.parse(e.newValue));}catch(_){}}});
    function request(takeover) {
      if(!supported) {changed(true);return Promise.resolve(true);}
      if(writable || waiting || closed)return Promise.resolve(writable);
      waiting=true;
      var acquired;
      var ready=new Promise(function(resolve){acquired=resolve;});
      var opts=takeover ? {} : {ifAvailable:true};
      win.navigator.locks.request(key+"-writer",opts,function(lock){
        waiting=false;
        if(!lock || closed){acquired(false);return;}
        return new Promise(function(resolve){release=resolve;changed(true);acquired(true);});
      }).catch(function(){waiting=false;changed(false);acquired(false);});
      if(takeover){var m={type:"takeover",id:id,time:Date.now()};if(channel)channel.postMessage(m);try{win.localStorage.setItem(requestId,JSON.stringify(m));}catch(_){}}
      return ready;
    }
    function retry(){if(supported && !retryTimer)retryTimer=win.setInterval(function(){if(!writable && !waiting && !closed)request(false);},1500);}
    win.addEventListener("pagehide",function(){closed=true;yieldLock();if(retryTimer)win.clearInterval(retryTimer);retryTimer=null;});
    win.addEventListener("pageshow",function(e){if(e.persisted){closed=false;retry();request(false);}});
    retry();
    return {supported:supported,get writable(){return writable;},takeover:function(){return request(true);},start:function(){return request(false);}};
  }
  return {bankId:bankId,envelope:envelope,parseEnvelope:parseEnvelope,createStore:createStore,createDiskWriter:createDiskWriter,
    createCoordinator:createCoordinator,handleDB:handleDB};
});
