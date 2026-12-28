/* 作业工作流。上传先落盘，再以作业和学生 ID 逐份识别，保留教师终审。 */
window.BioWorkflow = function (ctx) {
  'use strict';
  const B=BioBook, Store=BioStore, Media=BioMedia, AI=BioAI;
  const {$,$$,esc,icon,button,link,tool,field,area,select,check,option,tag,tile,head,caption,panel,empty,hint,
    table,td,meter,person,badge,size,updated,download,subEvalTag}=BioUI;
  const {actions,views,inputs,job,student,group,notify,fail,editJob,dialog,close,modal,
    render,go,setDirty,setModalDirty,save}=ctx;
  const configReady = c=>!!(c.endpoint && c.model && c.key);
  const roster = j=>B.roster(ctx.book,j);
  const options = (list,selected)=>list.map(s=>option(s.id,s.number+'　'+s.name,selected)).join('');
  const isVisual = file=>!Media.isText(file);
  const locateFile = id=>Store.filesOf(ctx.book).find(f=>f.id===id);
  const autoCopy = () => AI.config().auto ?
    '已开启自动 AI 批改。答卷内容和题目将发往 '+new URL(AI.config().endpoint).host+'，请先遮挡个人信息。' :
    '在本机识别标准答题卡和文字答案。普通照片或手写作答可在设置中开启 AI 批改。';

  // 仅在此工作台标签页内运行，原卷先写入 IndexedDB，排队记录不保存密钥。
  const queue=new Map();
  const bar=document.createElement('aside');
  bar.id='grading-progress';bar.hidden=true;
  ctx.app.before(bar);
  let total=0, attention=0, running=0;
  ctx.grading=()=>queue.size>0;
  ctx.pending=sub=>queue.has(sub?.id);
  ctx.gradeBadge=(sub,state)=>{
    const task=queue.get(sub?.id);
    if(!task)return badge(state);
    return task.started
      ? '<span class="tag purple grading-tag"><span class="mini-spin" aria-hidden="true"></span>批改中</span>'
      : '<span class="tag blue grading-tag"><span class="mini-dot" aria-hidden="true"></span>排队中</span>';
  };
  function progress(){
    const left=queue.size, finished=total-left;
    bar.hidden=!left;
    if(left){
      bar.innerHTML='<strong role="status">后台批改　'+finished+' / '+total+'</strong>'+
        '<progress value="'+finished+'" max="'+total+'" aria-label="已处理份数"></progress>'+
        '<span>可继续上传或切换工作台页面，请保留此标签页。</span>'+
        link('grading','查看进度','','text')+button('stop-queue','停止全部','','text');
    }else{
      bar.replaceChildren();
      if(total&&!modal.open)notify(attention?'已处理 '+total+' 份，其中 '+attention+' 份需核对或重试。':'已完成 '+total+' 份初评，请教师复核。');
      total=attention=0;
    }
  }
  function cancel(sub){
    const task=queue.get(sub?.id);
    if(!task)return;
    task.controller.abort();
    queue.delete(sub.id);
    total--;
  }
  actions['stop-queue']=()=>{
    if(!confirm('停止所有排队和批改中的任务？已保存的原卷和评分会保留。'))return;
    for(const id of queue.keys())cancel({id});
    progress();ctx.refreshGrading(ctx.route[1],ctx.route[2]);
    notify('队列已停止。可在作业页重新批改。');
  };
  const aiBinding=c=>JSON.stringify([c.endpoint,c.model,c.api,c.auto]);
  function valid(task,j){
    const sub=j?.subs[task.sid];
    return !task.controller.signal.aborted && sub?.id===task.id && !B.reviewed(j,sub) &&
      JSON.stringify(j.items)===task.questions && JSON.stringify(sub)===task.original;
  }
  async function grade(task){
    const {jid,sid,controller,binding}=task, signal=controller.signal;
    const j=job(jid);
    if(!valid(task,j))return false;
    const sub=structuredClone(j.subs[sid]);
    sub.error='';
    try { await Media.recognize(j,sub); }
    catch { sub.error='原件无法在本机识别，请检查文件或手动录入。'; }
    if(!valid(task,job(jid)))return false;
    if(binding){
      const cfg=AI.config();
      try {
        if(!cfg.key||aiBinding(cfg)!==binding)throw Error('模型设置已变更，请核对设置后重新批改。');
        await AI.grade(cfg,j,sub,signal,undefined,ctx.book);
        sub.aiModel=cfg.model||'';
        for(const q of j.items){
          const m=sub.marks?.[q.id];
          if(m&&m.source==='AI'&&!m.ai){
            m.ai={answer:m.answer,score:m.score,note:m.note||'',position:m.position?Object.assign({},m.position):null,
              rawPosition:m.positionRaw?Object.assign({},m.positionRaw):(m.position?Object.assign({},m.position):null),source:'AI'};
          }
        }
      } catch(e){sub.error=e.message;}
    }
    if(!valid(task,job(jid)))return false;
    if(!B.complete(j,sub)&&!sub.error)sub.error=binding?'仍有题目缺少分数，请手动核对。':'部分题目需要手动批改或使用 AI 识别。';
    if(sub.noteSource!=='teacher'){
      const auto=B.autoComment(j,sub);
      if(auto){sub.note=auto;sub.noteSource='auto';}
    }
    await editJob(jid,current=>{
      if(!valid(task,current))throw Error('答卷或评分标准已变更，跳过旧结果。');
      current.subs[sid]=sub;
    });
    return !sub.error;
  }
  function pump(){
    const changed=new Set();
    for(const task of queue.values()){
      if(running>=2)break;
      if(task.started)continue;
      running++;
      task.started=true;
      changed.add(task.jid);
      grade(task).catch(e=>{
        if(!task.controller.signal.aborted)notify(e.message,true);
        return false;
      }).then(ok=>{
        running--;
        if(queue.get(task.id)===task){
          queue.delete(task.id);
          if(!ok)attention++;
          progress();
          ctx.refreshGrading(task.jid,task.sid);
        }
        pump();
      });
    }
    if(changed.has(ctx.route[1])||ctx.route[0]==='grading')ctx.refreshGrading(ctx.route[1]);
  }
  function enqueue(jid,sids,mode='auto'){
    const j=job(jid),cfg=AI.config();
    if(!B.ready(j))throw Error(B.jobMode(j)==='exam'?'请先补齐题目、参考答案和分值。':'请先补齐题目和参考答案。');
    const remote=mode==='ai'||(mode==='auto'&&cfg.auto);
    if(remote)AI.validate(cfg);
    const questions=JSON.stringify(j.items);
    let added=0;
    for(const sid of sids){
      const sub=j.subs[sid];
      if(!sub||B.reviewed(j,sub)||ctx.pending(sub))continue;
      queue.set(sub.id,{id:sub.id,jid,sid,questions,original:JSON.stringify(sub),
        controller:new AbortController(),binding:remote?aiBinding(cfg):null});
      added++;
    }
    if(!added)return notify('答卷已在队列中或已复核。');
    total+=added;
    progress();
    setTimeout(pump,0);
  }
  function afterUpload(jid,sids){
    close();
    setDirty(false);
    if(ctx.route[0]!=='job'||ctx.route[1]!==jid||ctx.route[2]==='questions')go('job/'+jid);
    else render();
    enqueue(jid,sids);
  }
  actions['retry-grade']=val=>{
    const [jid,sid]=val.split('/');
    const cfg=AI.config();
    if(cfg.key)return actions['grade-one'](val);
    enqueue(jid,[sid],'local');
  };
  actions['grade-all']=id=>{
    const j=job(id), cfg=AI.config(), pending=Object.keys(j.subs).filter(sid=>!ctx.pending(j.subs[sid])&&!B.reviewed(j,j.subs[sid]));
    if (!B.ready(j)) return go('job/'+id+'/questions');
    if(!pending.length)return notify('答卷已在队列中或已复核。');
    const remote=configReady(cfg);
    if(remote)AI.validate(cfg);
    enqueue(j.id,pending,remote?'ai':'local');
    notify('已开始在后台批改 '+pending.length+' 份答卷，可继续其他操作。');
  };
  actions['choose-upload']=()=>{
    const list=updated(ctx.book.jobs.filter(j=>!j.archived));
    if (!list.length) return actions['new-job']('');
    const choose = j=>j.roster.length?actions.upload(j.id):go('job/'+j.id);
    if (list.length===1) return choose(list[0]);
    dialog('选择作业',select('jid','上传到',list.map(j=>option(j.id,(group(j.cid)?.name||'未关联班级')+' · '+j.title+' · '+j.date)).join('')),
      '下一步',d=>choose(job(d.get('jid'))));
  };
  function dropZone(label) {
    return `<label class="drop" id="drop-zone">${icon('upload')}<strong>${esc(label)}</strong><small>可多选 JPG、PNG、WebP、PDF、DOCX（≤ 20 MB）、XLSX（≤ 8 MB）、TXT、CSV（≤ 1 MB）。文档只提取文字或首张表格，不含插图。</small>
      <input type="file" id="upload-files" multiple accept="${Media.accept}" aria-label="选择文件"></label>`;
  }
  function onFiles(fn) {
    const zone=$('#drop-zone');
    $('#upload-files').onchange=e=>{
      try { fn([...e.target.files]); }
      catch (err) { fail(err); }
      e.target.value='';
    };
    zone.ondragover=e=>{e.preventDefault();zone.classList.add('over');};
    zone.ondragleave=()=>zone.classList.remove('over');
    zone.ondrop=e=>{
      e.preventDefault();zone.classList.remove('over');
      try { fn([...e.dataTransfer.files]); }
      catch (err) { fail(err); }
    };
  }
  function fileLine(meta,actions='',opts={}) {
    return `<div class="file-line">${opts.lead||tile(isVisual(meta)?'file':'book','blue')}<div><b>${esc(meta.name)}</b><small>${size(meta.size)}${Media.isImage(meta)&&meta.rotation?' · 已旋转 '+meta.rotation+'°':''}</small></div>${actions}</div>`;
  }
  function collect(entries,files,role) {
    let seq=entries.reduce((max,e)=>Math.max(max,Number(e.seq)||0),0);
    const fresh=files.map(f=>({file:f,meta:Media.fileInfo(f,role),seq:++seq}));
    // 上传列表仍把新加入的文件显示在最上方；保存时再按 seq 还原为选择/上传的先后顺序。
    entries.unshift(...fresh);
    $('#modal-error').hidden=true;
    setModalDirty(true);
    return fresh;
  }
  actions.upload = val=>openUpload(val);
  function openUpload(val,entries=[]){
    if (ctx.dirty) throw Error('请先保存当前批改，再更换答卷。');
    const [jid,sid]=val.split('/'), j=job(jid), students=roster(j), current=students.find(s=>s.id===sid);
    if (!B.ready(j)) return go('job/'+jid+'/questions');
    if (!students.length) return go('job/'+jid);
    const existing=sid&&j.subs[sid];
    const title=current?current.number+' '+current.name+' · 上传答卷':'批量上传答卷';
    const info=current?'同一名学生可一次上传多页。也可以直接录入文字。':'文件名使用学号、姓名或「学号_姓名」，同一学生的多份文件会合并为一份答卷。';
    const body=`<div class="split"><p class="sub">${esc(j.title)} · ${esc(group(j.cid).name)}</p>${current?button('switch-batch','改为多人上传','users','text'):''}</div><p>${esc(info)}</p>${dropZone(current?'选择该学生的答卷':'选择全班答卷')}
      <div id="upload-list"></div>${current?area('text','文字作答（选填）','','rows="4" placeholder="可输入 ABCD、逐行作答，或按题号填写，如 1. A&#10;2. 细胞核"'):''}
      ${existing||(!sid && Object.keys(j.subs).length)?select('policy','遇到已有答卷时',option('append','追加到原件后，重新批改')+option('replace','替换原答卷，重新批改')):''}
      ${hint(autoCopy())}`;
    dialog(title,body,'确认上传',async data=>{
      const typed=B.trim(data.get('text')), grouped=new Map(), blobs=new Map();
      if (!entries.length&&!typed) throw Error('请选择文件或填写文字作答。');
      if (current) grouped.set(sid,[]);
      for (const entry of entries) {
        if (!entry.sid) throw Error('请为每一份文件指定学生，或移除无法匹配的文件。');
        if (!grouped.has(entry.sid)) grouped.set(entry.sid,[]);
        grouped.get(entry.sid).push(entry);
        blobs.set(entry.meta.id,entry.file);
      }
      const overwrites=[...grouped.keys()].filter(key=>j.subs[key]);
      const append=data.get('policy')==='append';
      if (overwrites.length && !confirm(`其中 ${overwrites.length} 人已有答卷。将${append?'追加原件':'替换原件'}并清除这些答卷的原评分和复核状态，确定继续吗？`)) return;
      const subs={};
      for (const [key,files] of grouped) {
        const prev=append?j.subs[key]:null;
        const texts=[prev?.text,typed];
        for (const entry of files.filter(f=>!isVisual(f.meta))) texts.push((await Media.text(entry.file,entry.meta.type)).trim());
        const text=texts.filter(Boolean).join('\n');
        const batch=[...files].sort((a,b)=>(Number(a.seq)||0)-(Number(b.seq)||0)).map(f=>f.meta);
        // 继续上传时新页排在旧页之后；同一批内保持选择顺序，避免复核时页序颠倒。
        const metas=prev ? [...prev.files,...batch] : batch;
        if (!text&&!metas.some(isVisual)) throw Error('发现空白文字答卷，请检查文件。');
        subs[key]=B.submission(text,metas);
      }
      await editJob(j.id,target=>Object.assign(target.subs,subs),blobs);
      for(const id of overwrites)cancel(j.subs[id]);
      afterUpload(j.id,Object.keys(subs));
    },{wide:current?'':'wide',cleanup:()=>closeEntryPreview()});
    let thumbRun=0, previewRun=0, preview=null;
    function closeEntryPreview(){
      previewRun++;
      if(preview){try{preview.close();}catch{}preview.remove();preview=null;}
    }
    function thumbLead(i){
      return `<button type="button" class="file-thumb" data-do="preview-entry" data-val="${i}" aria-label="放大预览 ${esc(entries[i].meta.name)}" title="点击放大预览"><span class="thumb-fit"></span><span class="thumb-zoom">${icon('expand')}</span></button>`;
    }
    async function paintThumbs(){
      const run=++thumbRun, list=$('#upload-list');
      if(!list)return;
      for(const [i,e] of entries.entries()){
        if(!Media.isImage(e.meta))continue;
        const host=$('.file-thumb[data-val="'+i+'"] .thumb-fit',list);
        if(!host)continue;
        try{
          const cv=await Media.thumb(e.file,e.meta.rotation||0,180);
          if(run!==thumbRun||!host.isConnected)continue;
          cv.className='thumb-canvas';
          host.replaceChildren(cv);
        }catch{}
      }
    }
    function draw() {
      const list=$('#upload-list');
      list.innerHTML=(entries.length?`<p class="fine">${entries.length} 个文件 · 已分配 ${new Set(entries.map(e=>e.sid).filter(Boolean)).size} 人 · ${entries.filter(e=>!e.sid).length} 个待指定</p>`:'')+
        entries.map((e,i)=>fileLine(e.meta,(sid?'':`<select data-assign="${i}" aria-label="分配 ${esc(e.meta.name)}" class="${e.sid?'':'unmatched'}">${option('','请指定学生',e.sid)}${options(students,e.sid)}</select>`)+
          (Media.isImage(e.meta)?`<span class="rot-actions">${button('rotate-entry-left','左转','rotate-left','text rot-btn',i)}${button('rotate-entry-right','右转','rotate-right','text rot-btn',i)}</span>`:'')+
          tool('remove-entry','移除文件','close',i),Media.isImage(e.meta)?{lead:thumbLead(i)}:undefined)).join('');
      paintThumbs();
    }
    function ensureEntryPreview(){
      if(preview)return preview;
      const d=document.createElement('dialog');
      d.className='entry-preview-dialog';
      d.setAttribute('aria-label','照片预览');
      d.addEventListener('cancel',e=>{e.preventDefault();closeEntryPreview();});
      d.addEventListener('click',e=>{if(e.target===d)closeEntryPreview();});
      document.body.append(d);
      preview=d;
      try{d.showModal();}catch{}
      return d;
    }
    async function showEntryPreview(i){
      const e=entries[i];
      if(!e||!Media.isImage(e.meta))return;
      const d=ensureEntryPreview(), run=++previewRun, deg=Media.normRotation(e.meta.rotation||0);
      d.dataset.idx=String(i);
      d.innerHTML=`<div class="entry-preview-card">
        <div class="entry-preview-head">
          <div><b>${esc(e.meta.name)}</b><small>${deg?'已旋转 '+deg+'°':'原始方向'} · ${size(e.meta.size)}</small></div>
          <span class="spacer"></span>
          <span class="rot-actions">${button('preview-entry-left','左转','rotate-left','text rot-btn',i)}${button('preview-entry-right','右转','rotate-right','text rot-btn',i)}</span>
          <button type="button" class="btn icon-only" data-do="close-entry-preview" aria-label="关闭预览">${icon('close')}</button>
        </div>
        <div class="entry-preview-stage"><p class="preview-loading">正在生成预览…</p></div>
        <p class="entry-preview-tip">点击空白处或按 Esc 返回上传列表</p>
      </div>`;
      try{
        const cv=await Media.thumb(e.file,deg,1300);
        if(run!==previewRun||preview!==d||d.dataset.idx!==String(i))return;
        cv.className='entry-preview-canvas';
        $('.entry-preview-stage',d)?.replaceChildren(cv);
      }catch{
        if(run===previewRun&&preview===d){const stage=$('.entry-preview-stage',d);if(stage)stage.innerHTML='<p class="preview-loading">无法预览这张照片，请检查图片格式。</p>';}
      }
    }
    function rotateEntry(i,delta){
      const e=entries[i];if(!e||!Media.isImage(e.meta))return;
      e.meta.rotation=Media.normRotation((e.meta.rotation||0)+delta);
      setModalDirty(true);draw();
      if(preview&&preview.dataset.idx===String(i))showEntryPreview(i);
    }
    onFiles(files=>{
      for (const entry of collect(entries,files,'paper')) entry.sid=sid||B.matchFile(entry.meta.name,students);
      draw();
    });
    $('#upload-list').onchange=e=>{
      if (e.target.dataset.assign==null) return;
      entries[Number(e.target.dataset.assign)].sid=e.target.value;draw();
    };
    actions['preview-entry']=i=>showEntryPreview(Number(i));
    actions['close-entry-preview']=()=>closeEntryPreview();
    actions['remove-entry']=i=>{entries.splice(Number(i),1);draw();};
    actions['rotate-entry-left']=i=>rotateEntry(Number(i),-90);
    actions['rotate-entry-right']=i=>rotateEntry(Number(i),90);
    actions['preview-entry-left']=i=>rotateEntry(Number(i),-90);
    actions['preview-entry-right']=i=>rotateEntry(Number(i),90);
    actions['switch-batch']=()=>{
      if($('[name=text]',modal)?.value.trim())throw Error('请先提交这名学生的文字作答，再切换为多人上传。');
      for(const entry of entries)entry.sid=B.matchFile(entry.meta.name,students);
      openUpload(jid,entries);
    };
    if(entries.length){setModalDirty();draw();}
  }

  actions['download-file']=async id=>{
    const meta=locateFile(id);
    if (meta) download(meta.name,await Store.blob(meta));
  };
  actions['delete-sub']=async val=>{
    const [jid,sid]=val.split('/'), j=job(jid);
    if (!confirm('确定移除 '+student(j,sid).name+' 的本次答卷、原件和成绩吗？班级名单不受影响。')) return;
    await editJob(jid,j=>{delete j.subs[sid];});
    cancel(j.subs[sid]);progress();
    setDirty(false);go('job/'+jid);notify('已移除本次答卷');
  };
  actions.reassign=val=>{
    if (ctx.dirty) throw Error('请先保存当前批改。');
    const [jid,sid]=val.split('/'),j=job(jid);
    const list=roster(j).filter(s=>!j.subs[s.id]);
    if (!list.length) throw Error('当前没有未提交的学生，无法更换归属。');
    dialog('更正答卷归属',hint('当前归属为 '+student(j,sid).name+'。更正后保留原件与评分，需重新复核。','','warn')+
      select('sid','转交给未提交的学生',options(list)),'确认更正',async d=>{
        const key=d.get('sid');
        await editJob(jid,target=>{
          if (!target.roster.includes(key)||target.subs[key]) throw Error('目标学生已有答卷。');
          target.subs[key]={...target.subs[sid],reviewedAt:''};
          delete target.subs[sid];
        });
        cancel(j.subs[sid]);progress();
        close(); go('review/'+jid+'/'+key);
      });
  };

  const multiRefs=()=>{
    const out=[];
    for(let mask=1;mask<16;mask++){
      const value=[...'ABCD'].filter((_,i)=>mask&(1<<i)).join('');
      if(value.length>=2)out.push(value);
    }
    return out;
  };
  function scoreStepFor(practice,max){
    if(practice)return .5;
    if(max<=5)return Number.isInteger(max)?1:.5;
    return Math.max(1,Math.round(max/10));
  }
  function scoreField(q,i,m,practice,max){
    const raw=m?.score??'';
    const value=raw===''?'':String(Number(raw));
    const step=scoreStepFor(practice,max), top=practice?1:max;
    return `<div class="field score-field"><span class="field-label">得分 <small>${practice?'满分 1':'满分 '+esc(max)}</small></span>
      <div class="score-box${value===''?' empty':''}">
        <div class="score-value">
          <input name="score" value="${esc(value)}" type="number" inputmode="decimal" class="score-wheel" step="any" data-step="${step}" min="0" max="${esc(max)}" placeholder="0" aria-label="第 ${i+1} 题得分，可输入或上下滑动选择">
          <small>/ ${esc(top)}</small>
          <small class="score-hint">上下滑动 / 输入</small>
        </div>
        <span class="score-arrows" aria-hidden="true"><button type="button" class="score-arrow up" data-do="score-step" data-val="${i}|1" tabindex="-1">▲</button><button type="button" class="score-arrow down" data-do="score-step" data-val="${i}|-1" tabindex="-1">▼</button></span>
      </div></div>`;
  }
  function syncScore(row){
    const input=$('[name=score]',row); if(!input)return;
    const box=$('.score-box',row), value=input.value.trim();
    const high=value!==''&&(Number(value)<0||Number(value)>Number(input.max));
    box?.classList.toggle('empty',value==='');
    box?.classList.toggle('over',high);
  }
  function stepScore(row,dir,startValue,steps=1){
    const input=$('[name=score]',row); if(!input)return;
    const max=Number(input.max)||1, step=Number(input.dataset.step)||1;
    let cur;
    if(startValue!==undefined){
      const start=startValue===''?null:Number(startValue);
      const base=start==null?(dir>0?max:0):start;
      cur=base+dir*steps*step;
    }else if(input.value.trim()==='')cur=dir>0?max:0;
    else cur=Number(input.value)+dir*step;
    if(!Number.isFinite(cur))cur=0;
    cur=Math.max(0,Math.min(max,Math.round(cur*100)/100));
    if(input.value===String(cur))return;
    input.value=String(cur);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  actions['score-step']=val=>{
    const [i,s]=String(val).split('|'), row=$$('.mark')[Number(i)];
    if(row)stepScore(row,Number(s));
  };
  // 分数单框：上下滑动 / 滚轮 / ▲▼ 步进，也可直接输入精确分值。
  if(!window.__scoreWheelBound){
    window.__scoreWheelBound=true;
    let touch=null;
    document.addEventListener('touchstart',e=>{
      const input=e.target.closest?.('.score-wheel');
      if(!input||e.touches.length!==1){touch=null;return;}
      touch={input,y:e.touches[0].clientY,start:input.value,active:false};
    },{passive:true});
    document.addEventListener('touchmove',e=>{
      if(!touch||e.touches.length!==1)return;
      const dy=touch.y-e.touches[0].clientY;
      if(!touch.active&&Math.abs(dy)<7)return;
      touch.active=true;
      if(e.cancelable)e.preventDefault();
      const input=touch.input, row=input.closest('.mark'); if(!row)return;
      const step=Number(input.dataset.step)||1, max=Number(input.max)||1;
      const start=touch.start===''?null:Number(touch.start);
      const dir=dy>=0?1:-1, steps=Math.max(0,Math.round(Math.abs(dy)/26));
      const base=start==null?(dir>0?max:0):start;
      const value=Math.max(0,Math.min(max,Math.round((base+dir*steps*step)*100)/100));
      if(input.value!==String(value)){
        input.value=String(value);
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }
    },{passive:false});
    const endTouch=()=>{const was=touch;touch=null;if(was?.active)was.input.blur?.();};
    document.addEventListener('touchend',endTouch,{passive:true});
    document.addEventListener('touchcancel',endTouch,{passive:true});
    document.addEventListener('wheel',e=>{
      const input=e.target.closest?.('.score-wheel');
      if(!input||!e.deltaY)return;
      e.preventDefault();
      const now=Date.now();
      if(input._wheelAt&&now-input._wheelAt<80)return;
      input._wheelAt=now;
      const row=input.closest('.mark'); if(row)stepScore(row,e.deltaY<0?1:-1);
    },{passive:false});
  }
  function markRow(q,i,m,j){
    const value=m?.answer||'', kind=B.kindOf(q), practice=!B.scored(j), max=B.maxOf(q);
    let answer;
    if(kind==='choice')answer=select('answer','作答',option('','待识别')+['A','B','C','D','空白','多选'].map(a=>option(a,a,value)).join(''));
    else if(kind==='multi'){
      const list=multiRefs();
      if(value&&value!=='空白'&&!list.includes(value))list.push(value);
      answer=select('answer','作答',option('','待识别')+list.map(a=>option(a,a.split('').join('、'),value)).join('')+option('空白','空白',value));
    }else if(kind==='judge')answer=select('answer','作答',option('','待识别')+['对','错','空白'].map(a=>option(a,a,value)).join(''));
    else answer=area('answer','作答',value,'rows="2" placeholder="对照原件补录"');
    return `<section class="mark" data-mark="${i}">
      <div class="split"><strong>第 ${i+1} 题 · ${esc(q.topic||B.kindLabel(q))}</strong>
      ${tag((m?.source||'待批改')+(m?.confidence!=null?' · 置信度 '+Math.round(m.confidence*100)+'%':''),m?.source==='AI'?'purple':m?.confidence<.7&&m?.confidence!=null?'gold':'gray')}</div>
      ${q.paper?ctx.sourceLink(q):''}<p class="preserve">${esc(q.prompt)}</p><p class="key">参考答案　${esc(q.ref||q.criteria)}</p>
      <div class="mark-fields">${answer}${scoreField(q,i,m,practice,max)}</div>
      ${field('note','评语',m?.note,'placeholder="采分点或订正建议"')}</section>`;
  }
  function totalText(j,sub){
    const ev=B.evaluation(j,sub);
    if(ev.practice)return ev.judged?'等级：'+ev.level:'待评';
    return '得分：'+ev.total+' 分';
  }
  // 卷面只盖一个极简结果章：练习只写等级，考试只写得分；位置由教师自由拖动并持久保存。
  function stampHTML(j,sub){
    const ev=B.evaluation(j,sub);
    if(!ev.judged)return '';
    return ev.practice
      ? `<div class="ps-level">${esc(ev.level)}</div>`
      : `<div class="ps-score">${esc(ev.total)}<small> 分</small></div>`;
  }
  const validStamp = pos => pos && Number.isFinite(pos.x) && Number.isFinite(pos.y);
  function ensureStamp(j,sub){
    const box=$('#original'), sheets=box?[...box.querySelectorAll('.sheet-view')]:[];
    if(!sheets.length)return null;
    const ev=B.evaluation(j,sub);
    let stamp=$('.paper-stamp');
    if(!ev.judged){stamp?.remove();return null;}
    const saved=validStamp(sub.stamp)?sub.stamp:null;
    const dragging=stamp?.classList.contains('dragging');
    const sheet=sheets[Math.min(sheets.length,Math.max(1,saved?.page||1))-1]||sheets[0];
    if(!stamp){
      stamp=document.createElement('div');
      stamp.className='paper-stamp';
      stamp.tabIndex=0;
      stamp.title='按住拖动结果章到卷面合适位置';
      stamp.setAttribute('aria-label','拖动结果章');
      bindStampDrag(stamp);
      stamp.style.left='5%';stamp.style.top='13%';
    }
    stamp.className='paper-stamp tone-'+ev.tone+(dragging?' dragging':'');
    stamp.innerHTML=stampHTML(j,sub);
    if(stamp.parentElement!==sheet)sheet.append(stamp);
    if(saved&&!stamp.classList.contains('dragging')){
      stamp.style.left=Math.max(2,Math.min(96,saved.x/10))+'%';
      stamp.style.top=Math.max(2,Math.min(96,saved.y/10))+'%';
    }
    return stamp;
  }
  function bindStampDrag(stamp){
    if(stamp.dataset.dragBound)return;
    stamp.dataset.dragBound='1';
    let drag=null;
    stamp.addEventListener('pointerdown',e=>{
      if(e.button!==undefined&&e.button!==0)return;
      const sheet=stamp.closest('.sheet-view'),box=stamp.closest('#original');
      if(!sheet||!box)return;
      const sr=sheet.getBoundingClientRect();
      const startLeft=sr.left+(parseFloat(stamp.style.left)||5)/100*sr.width;
      const startTop=sr.top+(parseFloat(stamp.style.top)||13)/100*sr.height;
      drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,sheet,box,moved:false,
        grabX:e.clientX-startLeft,grabY:e.clientY-startTop,
        origParent:sheet,origLeft:stamp.style.left,origTop:stamp.style.top};
      stamp.setPointerCapture?.(e.pointerId);
      e.preventDefault();e.stopPropagation();
    });
    stamp.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY;
      if(!drag.moved&&Math.hypot(dx,dy)<5)return;
      drag.moved=true;
      stamp.classList.add('dragging');
      const under=(document.elementsFromPoint?.(e.clientX,e.clientY)||[])
        .map(node=>node.closest?.('.sheet-view')).find(s=>s&&drag.box.contains(s));
      const target=under||drag.sheet;
      if(target!==stamp.parentElement)target.append(stamp);
      drag.sheet=target;
      const r=target.getBoundingClientRect();
      const left=Math.max(2,Math.min(96,(e.clientX-drag.grabX-r.left)/r.width*100));
      const top=Math.max(2,Math.min(96,(e.clientY-drag.grabY-r.top)/r.height*100));
      stamp.style.left=left+'%';
      stamp.style.top=top+'%';
      e.preventDefault();
    });
    async function endDrag(e,cancelled){
      if(!drag||drag.id!==e.pointerId)return;
      const d=drag;drag=null;
      try{stamp.releasePointerCapture?.(e.pointerId);}catch{}
      stamp.classList.remove('dragging');
      if(!d.moved)return;
      if(cancelled){
        d.origParent.append(stamp);
        stamp.style.left=d.origLeft;stamp.style.top=d.origTop;
        return;
      }
      const j=job(),sid=ctx.route[2],sub=j?.subs?.[sid];
      if(!j||!sub||ctx.route[0]!=='review')return;
      const left=Math.max(2,Math.min(96,parseFloat(stamp.style.left)||0));
      const top=Math.max(2,Math.min(96,parseFloat(stamp.style.top)||0));
      const sheets=[...$('#original').querySelectorAll('.sheet-view')];
      const page=Math.max(1,sheets.indexOf(stamp.parentElement)+1);
      const pos={page,x:Math.round(left*10),y:Math.round(top*10)};
      const old=sub.stamp;
      try{
        await editJob(j.id,target=>{const s=target.subs?.[sid];if(s)s.stamp=pos;});
        sub.stamp=pos;
      }catch(err){
        sub.stamp=old;
        if(d.origParent!==stamp.parentElement)d.origParent.append(stamp);
        stamp.style.left=d.origLeft;stamp.style.top=d.origTop;
        fail(err);
      }
    }
    stamp.addEventListener('pointerup',e=>endDrag(e,false));
    stamp.addEventListener('pointercancel',e=>endDrag(e,true));
  }
  function syncAutoComment(j,sub){
    const el=$('[name=comment]');
    if(!el||el.dataset.auto!=='1')return;
    const auto=B.autoComment(j,sub)||'';
    if(el.value!==auto)el.value=auto;
  }
  function uiSub(j){
    const marks={};
    for(const row of $$('.mark')){
      const q=j.items[row.dataset.mark];
      if(!q)continue;
      const v=$('[name=score]',row).value;
      marks[q.id]={answer:$('[name=answer]',row).value,score:v===''?null:Number(v)};
    }
    return {marks};
  }
  const validPos = pos => pos && Number.isFinite(pos.page) && pos.page >= 1 &&
    [pos.x,pos.y].every(v=>Number.isFinite(v));
  function pinPoint(sheet,clientX,clientY){
    const r=sheet.getBoundingClientRect();
    const left=Math.max(2,Math.min(98,(clientX-r.left)/r.width*100));
    const top=Math.max(3,Math.min(97,(clientY-r.top)/r.height*100));
    return {left,top,x:Math.round(left*10),y:Math.round(top*10)};
  }
  async function persistPinPosition(pin,page){
    const j=job(), sid=ctx.route[2], sub=j?.subs?.[sid];
    if(!j||!sub||ctx.route[0]!=='review')return;
    const index=Number(pin.dataset.val), q=j.items[index];
    if(!q||!sub.marks?.[q.id])return;
    const left=Math.max(2,Math.min(98,parseFloat(pin.style.left)||0));
    const top=Math.max(3,Math.min(97,parseFloat(pin.style.top)||0));
    const position={page:Math.max(1,Math.round(page)),x:Math.round(left*10),y:Math.round(top*10)};
    try{
      await editJob(j.id,target=>{
        const m=target.subs?.[sid]?.marks?.[q.id];
        if(m){
          if(!m.ai&&m.source==='AI'){
            m.ai={answer:m.answer,score:m.score,note:m.note||'',position:m.position?Object.assign({},m.position):null,
              rawPosition:m.positionRaw?Object.assign({},m.positionRaw):(m.position?Object.assign({},m.position):null),source:'AI'};
          }
          m.position=position;m.positionManual=true;
        }
      });
      if(pin.classList.contains('fallback')){
        pin.classList.remove('fallback');
        showScore(pin,sub.marks[q.id].score,B.maxOf(q));
      }
      pin.classList.add('manual');pin.dataset.manual='1';
      pin.title='第 '+(index+1)+' 题 · 点击跳到题目，拖动调整标记位置（教师已校准）';
    }catch(e){fail(e);}
  }
  // 教师可直接拖动卷面标记到对应题位；拖动结果按页坐标保存，之后打开或重新批改仍保留在卷面上。
  function bindPinDrag(pin){
    if(pin.dataset.dragBound)return;
    pin.dataset.dragBound='1';
    let drag=null;
    pin.addEventListener('click',e=>{
      if(pin._suppressClick){e.preventDefault();e.stopImmediatePropagation();}
    },true);
    pin.addEventListener('pointerdown',e=>{
      if(e.button!==undefined&&e.button!==0)return;
      const sheet=pin.closest('.sheet-view'), box=pin.closest('#original');
      if(!sheet||!box)return;
      const sr=sheet.getBoundingClientRect();
      const startLeft=sr.left+(parseFloat(pin.style.left)||50)/100*sr.width;
      const startTop=sr.top+(parseFloat(pin.style.top)||50)/100*sr.height;
      drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,sheet,moved:false,point:null,
        grabX:e.clientX-startLeft,grabY:e.clientY-startTop,
        origParent:pin.parentElement,origLeft:pin.style.left,origTop:pin.style.top};
      pin.setPointerCapture?.(e.pointerId);
      e.stopPropagation();
    });
    pin.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const dx=e.clientX-drag.startX, dy=e.clientY-drag.startY;
      if(!drag.moved&&Math.hypot(dx,dy)<6)return;
      drag.moved=true;
      pin.classList.add('dragging');
      const under=(document.elementsFromPoint?.(e.clientX,e.clientY)||[])
        .map(node=>node.closest?.('.sheet-view')).find(Boolean);
      const target=under||drag.sheet;
      if(target!==pin.parentElement)target.append(pin);
      drag.sheet=target;
      const r=target.getBoundingClientRect();
      const left=Math.max(2,Math.min(98,(e.clientX-drag.grabX-r.left)/r.width*100));
      const top=Math.max(3,Math.min(97,(e.clientY-drag.grabY-r.top)/r.height*100));
      drag.point={left,top,x:Math.round(left*10),y:Math.round(top*10)};
      pin.style.left=left+'%';
      pin.style.top=top+'%';
      e.preventDefault();
    });
    async function endDrag(e,cancelled){
      if(!drag||drag.id!==e.pointerId)return;
      const d=drag;
      drag=null;
      try{pin.releasePointerCapture?.(e.pointerId);}catch{}
      pin.classList.remove('dragging');
      if(!d.moved)return;
      pin._suppressClick=true;
      setTimeout(()=>{pin._suppressClick=false;},500);
      if(cancelled){
        d.origParent.append(pin);
        pin.style.left=d.origLeft;pin.style.top=d.origTop;
        return;
      }
      const point=d.point||pinPoint(d.sheet,e.clientX,e.clientY);
      const sheets=[...$('#original').querySelectorAll('.sheet-view')];
      const page=sheets.indexOf(pin.closest('.sheet-view'))+1;
      pin.style.left=point.left+'%';
      pin.style.top=point.top+'%';
      await persistPinPosition(pin,page||1);
    }
    pin.addEventListener('pointerup',e=>endDrag(e,false));
    pin.addEventListener('pointercancel',e=>endDrag(e,true));
  }
  // 批改符号的样式分型：选择/判断题用小符号贴近括号；填空题按小题用小符号贴近横线；其余大题用大符号/大分数。
  function pinKind(q){
    // 显式 scope/anchor 优先（可表达“整题给分的大题”或“同一大题下按小题给分”），否则按题型推断。
    const scope=String(q?.scope||'').trim(), anchor=String(q?.anchor||'').trim();
    if(scope==='part'||scope==='blank')return 'small';
    if(scope==='question')return 'big';
    if(anchor==='bracket')return 'choice';
    if(anchor==='blankLine')return 'small';
    if(anchor==='answerBox')return 'big';
    const kind=String(q?.kind||'');
    if(['choice','multi','judge'].includes(kind))return 'choice';
    if(kind==='fill')return 'small';
    return 'big';
  }
  function applyPinKind(b,q){
    b.dataset.kind=pinKind(q);
  }
  function drawPins(sheet,j,sub,index){
    j.items.forEach((q,i)=>{
      const m=sub.marks?.[q.id], pos=m?.position;
      if(!validPos(pos)||Math.round(pos.page)!==index)return;
      const b=document.createElement('button');
      b.className='grade-pin'+(m.positionManual?' manual':'');
      b.style.left=Math.max(2,Math.min(98,pos.x/10))+'%';
      b.style.top=Math.max(3,Math.min(97,pos.y/10))+'%';
      b.dataset.do='jump-mark';b.dataset.val=i;b.dataset.manual=m.positionManual?'1':'0';
      applyPinKind(b,q);
      b.title='第 '+(i+1)+' 题 · 点击跳到题目，拖动调整标记位置'+(m.positionManual?'（教师已校准）':'');
      showScore(b,m.score,B.maxOf(q));
      sheet.append(b);
      bindPinDrag(b);
    });
  }
  function showScore(b,score,max){
    const mark=score==null?'?':score===max?'✓':score===0?'×':'+'+score;
    b.dataset.symbol=score==null?'pending':score===max?'check':score===0?'cross':'score';
    b.textContent=mark;
    b.setAttribute('aria-label','第 '+(Number(b.dataset.val)+1)+' 题批改标记 '+mark);
  }
  function fallbackPosition(slot,onlySheet){
    const col=Math.floor(slot/10), row=slot%10;
    return {left:Math.max(64,94-col*7), top:Math.min(88,10+row*7.2)};
  }
  function fallbackPin(j,index,score){
    const q=j.items[index], b=document.createElement('button');
    b.className='grade-pin fallback';
    b.dataset.do='jump-mark';b.dataset.val=index;
    applyPinKind(b,q);
    b.title='第 '+(index+1)+' 题 · 批改痕迹，点击跳到对应试题，拖动调整位置';
    showScore(b,score,B.maxOf(q));
    return b;
  }
  // 兜底：AI/本地/人工评分没有可用原卷坐标时，把批改痕迹集中标在首页右侧，保证每份已评答卷都有可见标记。
  function drawFallbackPins(box,j,sub){
    const sheets=[...box.querySelectorAll('.sheet-view')];
    if(!sheets.length)return;
    const placed=new Set([...box.querySelectorAll('.grade-pin')].map(b=>String(b.dataset.val)));
    const missing=j.items.map((q,i)=>({q,i,m:sub.marks?.[q.id]})).filter(({q,i,m})=>!placed.has(String(i))&&m&&B.hasScore(q,m));
    if(!missing.length)return;
    const sheet=sheets[0];
    missing.forEach(({q,i,m},slot)=>{
      const b=fallbackPin(j,i,m.score), p=fallbackPosition(slot);
      b.style.left=p.left+'%';b.style.top=p.top+'%';
      sheet.append(b);
      bindPinDrag(b);
    });
  }
  function updatePin(j,index,score){
    const box=$('#original');if(!box)return;
    const q=j.items[index];if(!q)return;
    const pin=$$('.grade-pin',box).find(b=>b.dataset.val===String(index));
    if(pin){applyPinKind(pin,q);showScore(pin,score,B.maxOf(q));return;}
    if(score==null)return;
    const sheet=box.querySelector('.sheet-view');if(!sheet)return;
    const count=$$('.grade-pin.fallback',sheet).length;
    const p=fallbackPosition(count);
    const b=fallbackPin(j,index,score);
    b.style.left=p.left+'%';b.style.top=p.top+'%';
    sheet.append(b);
    bindPinDrag(b);
  }
  actions['jump-mark']=async (i,btn)=>{
    if(btn?._suppressClick)return;
    if(document.fullscreenElement===$('.viewer'))await document.exitFullscreen();
    const row=$$('.mark')[i];
    row.scrollIntoView({block:'center'});
    $('[name=answer]',row).focus({preventScroll:true});
  };
  actions['toggle-marks']=(_,btn)=>{
    btn.textContent=$('#original').classList.toggle('no-pins')?'显示标记':'隐藏标记';
  };
  async function showOriginal(sub){
    const j=job();
    let index=0;
    const box=$('#original');
    box.querySelectorAll('.sheet-view,.preview-loading,.sheet-label').forEach(node=>node.remove());
    box.scrollTop=0;
    if(sub.files.some(isVisual))activeZoom=Media.zoomable(box,{readout:'[data-do=zoom][data-val="0"]'});
    for(const file of sub.files.filter(isVisual)){
      if(!box.isConnected)return;
      const loading=document.createElement('p');
      loading.className='preview-loading';
      loading.textContent='正在加载原卷…';
      box.append(loading);
      try {
        for await (const {canvas,page,count} of Media.pages(await Store.blob(file),file.type,Infinity,1,file.rotation||0)){
          if(!box.isConnected)return;
          canvas.setAttribute('aria-label',file.name+' 第 '+page+' 页');
          const sheet=document.createElement('div');
          canvas.title='拖动移卷 · 双击放大或还原 · 滚轮或双指缩放';
          sheet.className='sheet-view';
          const pageIndex=++index;
          sheet.dataset.page=String(pageIndex);
          sheet.append(canvas);drawPins(sheet,j,sub,pageIndex);
          const label=document.createElement('div');
          label.className='sheet-label';label.textContent='第 '+pageIndex+' 页';
          loading.before(label);loading.before(sheet);
        }
      } catch {box.append('预览失败，请下载原件核对。');}
      finally { loading.remove(); }
    }
    if(box.isConnected){drawFallbackPins(box,j,sub);ensureStamp(j,sub);}
  }
  async function rotateSubImages(delta,onlyId=null){
    const j=job(), sid=ctx.route[2], sub=j?.subs?.[sid];
    if(!sub)return;
    const ids=new Set(sub.files.filter(f=>Media.isImage(f)&&(!onlyId||f.id===onlyId)).map(f=>f.id));
    if(!ids.size)return;
    let sample=0;
    await editJob(j.id,target=>{
      const s=target.subs[sid];
      if(!s)return;
      for(const f of s.files)if(ids.has(f.id)){
        f.rotation=Media.normRotation((f.rotation||0)+delta);
        if(!sample||ids.size===1)sample=f.rotation;
      }
      // 原卷方向变了，之前按旧方向估计的定位标记不再可靠，清掉等重新批改生成。
      for(const m of Object.values(s.marks||{})){if(m?.position)m.position=null;if(m?.positionManual)m.positionManual=false;}
      if(s.stamp)s.stamp=null;
    });
    if(ctx.route[0]==='review'&&ctx.route[2]===sid){
      const fresh=job(j.id)?.subs?.[sid];
      if(fresh)await showOriginal(fresh);
    }
    notify('已旋转照片至 '+sample+'°；原定位标记与结果章位置已重置，如需按新方向识别请重新 AI 批改。');
  }
  actions['rotate-sub-left']=()=>rotateSubImages(-90);
  actions['rotate-sub-right']=()=>rotateSubImages(90);
  actions['rotate-file-left']=id=>rotateSubImages(-90,id);
  actions['rotate-file-right']=id=>rotateSubImages(90,id);
  function scoredMarks(j,sub){
    return j.items.map((q,i)=>({q,i,m:sub.marks?.[q.id]})).filter(({q,m})=>m&&B.hasScore(q,m));
  }
  function missingLocations(j,sub){
    const scored=scoredMarks(j,sub);
    if(!scored.length)return [];
    if(scored.some(({m})=>!m.positionManual&&validPos(m.position)))return [];
    return scored.filter(({m})=>!m.positionManual&&!validPos(m.position));
  }
  let locatingNow=false;
  const autoLocateTried=new Set();
  async function runRelocate(jid,sid,btn,onlyMissing,quiet){
    const j=job(jid), sub=j?.subs?.[sid];
    if(!j||!sub)return 0;
    if(!B.ready(j)){if(!quiet)notify('请先完善参考答案和分值。',true);return 0;}
    if(ctx.pending(sub)){if(!quiet)notify('答卷正在批改，请稍候再定位。',true);return 0;}
    const cfg=AI.config();
    if(!configReady(cfg)){if(!quiet)notify('请先在设置中连接支持图片的批改模型，再重新定位。',true);return 0;}
    if(locatingNow){if(!quiet)notify('正在定位批改标记，请稍候。',true);return 0;}
    if(!sub.files.some(isVisual)){if(!quiet)notify('没有可用于定位的原卷图片。',true);return 0;}
    locatingNow=true;
    if(btn){btn.classList.add('loading');btn.disabled=true;}
    let applied=0, cleared=0;
    try{
      const probe=structuredClone(sub);
      await AI.relocate(cfg,j,probe,undefined,undefined,{onlyMissing:!!onlyMissing});
      await editJob(jid,target=>{
        const s=target.subs?.[sid];if(!s)return;
        for(const q of j.items){
          const dst=s.marks?.[q.id], src=probe.marks?.[q.id];
          if(!dst||!src||dst.positionManual)continue;
          const a=dst.position, b=src.position;
          if(onlyMissing&&validPos(a))continue;
          if(validPos(b)){
            if(!a||a.page!==b.page||a.x!==b.x||a.y!==b.y){
              dst.position={page:b.page,x:b.x,y:b.y,...(Array.isArray(b.bbox)?{bbox:b.bbox}:{})};
              applied++;
            }
          }else if(validPos(a)&&!onlyMissing){
            dst.position=null;cleared++;
          }
        }
      });
      const fresh=job(jid)?.subs?.[sid];
      if(fresh&&ctx.route[0]==='review'&&ctx.route[2]===sid)await showOriginal(fresh);
      if(!quiet){
        if(applied)notify('已重新定位 '+applied+' 处批改标记，教师手动校准的位置已保留。');
        else if(cleared)notify('已清除 '+cleared+' 处失效位置，可拖动标记手动校准。');
        else notify('模型没有返回新的可用位置，可手动拖动标记校准。',true);
      }
      return applied;
    }catch(e){
      if(!quiet)notify(e.message||'重新定位失败。',true);
      return 0;
    }finally{
      locatingNow=false;
      if(btn){btn.classList.remove('loading');btn.disabled=false;}
    }
  }
  function scheduleAutoLocate(jid,sid){
    const j=job(jid), sub=j?.subs?.[sid];
    if(ctx.route[0]!=='review'||ctx.route[2]!==sid)return;
    if(!sub||sub.positionAuto||ctx.pending(sub)||!missingLocations(j,sub).length)return;
    if(autoLocateTried.has(sid))return;
    const cfg=AI.config();
    if(!configReady(cfg))return;
    autoLocateTried.add(sid);
    setTimeout(async()=>{
      const cur=job(jid), fresh=cur?.subs?.[sid];
      if(!fresh||ctx.route[0]!=='review'||ctx.route[2]!==sid)return;
      if(!missingLocations(cur,fresh).length)return;
      try{
        await editJob(jid,t=>{const s=t.subs?.[sid];if(s)s.positionAuto=true;});
      }catch{return;}
      await runRelocate(jid,sid,null,true,true);
    },0);
  }
  actions['relocate-marks']=async (val,btn)=>{
    const [jid,sid]=String(val).split('/');
    await runRelocate(jid,sid,btn,false,false);
  };
  views.review=()=>{
    const [,jid,sid]=ctx.route, j=job(jid), sub=j?.subs[sid];
    if(!sub)return;
    const s=student(j,sid), val=jid+'/'+sid, done=B.reviewed(j,sub), practice=!B.scored(j);
    const pins=j.items.some(q=>{const m=sub.marks?.[q.id];return m&&B.hasScore(q,m);});
    ctx.mounted=()=>showOriginal(sub).then(()=>scheduleAutoLocate(jid,sid));
    return head(s.name+' · '+s.number,group(j.cid).name+' / '+j.title,
      link('job/'+jid,'返回作业','back')+button('upload','补交或替换','upload','',val)+button('reassign','更正归属','user','',val)+
      tool('delete-sub','移除本次答卷','trash',val,'danger'),subEvalTag(j,sub))+
      (sub.error&&!ctx.pending(sub)?hint(sub.error,'','warn'):'')+
      (!B.ready(j)?hint(practice?'请先完善参考答案。':'请先完善参考答案和分值。',link('job/'+jid+'/questions','编辑评分标准','pen','text'),'warn'):'')+
      `<div class="review-grid">${panel('学生原卷',
        (sub.files.length?`<details class="review-files"><summary>原件下载 · ${sub.files.length} 个文件</summary><div>
          ${sub.files.map(f=>fileLine(f,(Media.isImage(f)?`<span class="rot-actions">${button('rotate-file-left','左转','rotate-left','text rot-btn',f.id)}${button('rotate-file-right','右转','rotate-right','text rot-btn',f.id)}</span>`:'')+tool('download-file','下载原件','download',f.id))).join('')}</div></details>`:'')+
        '<div class="paper-stage"><div id="original" tabindex="0" aria-label="学生原卷预览" title="批改标记与结果章可按住拖动；点击标记跳到对应试题">'+(sub.text?'<p class="preserve">'+esc(sub.text)+'</p>':'')+'</div></div>',
        (pins?button('toggle-marks','隐藏标记','','text'):'')+(sub.files.some(isVisual)?
          '<span class="viewer-tools">'+
          (sub.files.some(Media.isImage)?`<span class="rot-actions">${button('rotate-sub-left','左转','rotate-left','text rot-btn')}${button('rotate-sub-right','右转','rotate-right','text rot-btn')}</span>`:'')+
          (scoredMarks(j,sub).some(({m})=>!m.positionManual)?button('relocate-marks','重新定位','target','text rot-btn',val,'title="按模型识别结果重新定位批改标记，保留教师手动位置"'):'')+
          '<small class="pan-tip">双指 / 滚轮缩放</small>'+
          button('zoom','100%','','zoom-readout','0','title="还原为 100%" aria-label="当前缩放比例，点击还原"')+
          (document.fullscreenEnabled?button('full-paper','全屏','scan','text'):'')+'</span>':''),'viewer')}
      ${panel('逐题复核',j.items.map((q,i)=>markRow(q,i,sub.marks[q.id],j)).join('')+
        area('comment','教师总评',B.commentFor(j,sub),'rows="3" data-auto="'+(sub.noteSource!=='teacher'&&!(!sub.noteSource&&B.trim(sub.note))?'1':'0')+'" placeholder="批改后自动生成，可直接修改"'),
        ctx.gradeBadge(sub,B.status(j,sub))+
        (!done?button('grade-one','AI 批改','sparkles','outline',val):''),'mark-list')}</div>
      <div class="commit"><strong id="score-total">${totalText(j,sub)}</strong><div class="actions">
        ${button('save-review','暂存评分')}${button('confirm-review','确认复核','check','primary')}${button('confirm-review','确认并下一份','next','outline','next')}</div></div>`;
  };
  let activeZoom=null;
  actions.zoom=step=>activeZoom?.zoomAt(Number(step));
  actions['full-paper']=()=>document.fullscreenElement?document.exitFullscreen():$('.viewer').requestFullscreen();
  document.addEventListener('fullscreenchange',()=>{
    const btn=$('[data-do=full-paper]');
    if(btn)btn.textContent=document.fullscreenElement?'退出全屏':'全屏';
  });
  inputs.push(el=>{
    const row=el.closest('[data-mark]');
    if(!row&&el.name!=='comment')return;
    setDirty();
    const j=job(), sub=j?.subs[ctx.route[2]];
    if(ctx.pending(sub)){
      cancel(sub);progress();
      $('.mark-list .caption .tag').outerHTML=badge(B.status(j,sub));
      notify('已停止此份初评，保留你的手动修改。');
    }
    if(!row){
      if(el.name==='comment'&&j){
        const auto=B.autoComment(j,uiSub(j));
        el.dataset.auto=el.value.trim()===auto?'1':'0';
      }
      return;
    }
    const q=j.items[row.dataset.mark];
    row.dataset.edited='1';
    if(el.name==='answer'){
      const m=B.mark(q,el.value);
      $('[name=score]',row).value=m.score??'';
      $('[name=note]',row).value=m.note;
    }
    syncScore(row);
    const current=uiSub(j);
    updatePin(j,Number(row.dataset.mark),$('[name=score]',row).value===''?null:Number($('[name=score]',row).value));
    const stageSub=Object.assign({},sub,{marks:Object.assign({},sub?.marks,current.marks),stamp:sub?.stamp});
    ensureStamp(j,stageSub);
    $('#score-total').textContent=totalText(j,current);
    const ev=$$('#title-eval')[0];
    if(ev)ev.outerHTML=subEvalTag(j,current);
    syncAutoComment(j,current);
  });
  actions['grade-one']=async (val,btn)=>{
    if(ctx.dirty)throw Error('请先暂存已修改的评分。');
    const cfg=AI.config(), [jid,sid]=val.split('/');
    if(ctx.pending(job(jid).subs[sid]))return notify('答卷已在队列中。');
    if(!cfg.key)return dialog('连接批改模型',hint('请先设置支持图片的模型和 API Key。保存后可从智能批改返回。',link('settings','去设置','settings','primary')));
    AI.validate(cfg);
    enqueue(jid,[sid],'ai');
    const j=job(jid),sub=j.subs[sid];
    const label=$('.mark-list .caption .tag');
    if(label)label.outerHTML=ctx.gradeBadge(sub,B.status(j,sub));
    btn?.classList.add('loading');
    setTimeout(()=>btn?.classList.remove('loading'),1400);
    notify('已在后台开始批改，可继续其他操作。');
  };
  function nextReview(id,exclude){
    const j=job(id), ids=j.roster.filter(sid=>sid!==exclude&&j.subs[sid]&&!B.reviewed(j,j.subs[sid]));
    const sid=ids.find(x=>B.complete(j,j.subs[x]))||ids[0];
    go(sid?'review/'+id+'/'+sid:'job/'+id);
    if(!sid)notify('已复核全部已交答卷。');
  }
  actions['next-review']=id=>nextReview(id);
  async function saveReview(final,next){
    const j=job(), sid=ctx.route[2], sub=structuredClone(j.subs[sid]);
    const beforeFinal=structuredClone(j.subs[sid]);
    if(!B.ready(j))throw Error(B.jobMode(j)==='exam'?'请先完善参考答案和分值。':'请先完善参考答案。');
    if(!final&&B.reviewed(j,sub)&&!confirm('暂存将撤回复核，成绩暂时移出报告。继续吗？'))return;
    for(const row of $$('.mark')){
      const q=j.items[row.dataset.mark], score=$('[name=score]',row);
      if(!score.checkValidity()){score.reportValidity();return;}
      if(row.dataset.edited){
        const prev=sub.marks[q.id]||{};
        const m=B.mark(q,$('[name=answer]',row).value,'教师');
        m.score=score.value===''?null:Number(score.value);
        m.note=$('[name=note]',row).value.trim();
        if(prev.position){m.position=prev.position;m.positionManual=!!prev.positionManual;}
        if(prev.positionRaw!=null)m.positionRaw=prev.positionRaw;
        if(prev.positionMeta)m.positionMeta=prev.positionMeta;
        if(prev.ai)m.ai=prev.ai;
        sub.marks[q.id]=m;
      }
      if(final&&!B.hasScore(q,sub.marks[q.id])){
        row.scrollIntoView({block:'center'});
        throw Error('请完成第 '+(Number(row.dataset.mark)+1)+' 题的评分。');
      }
    }
    const commentEl=$('[name=comment]'), autoNote=B.autoComment(j,sub);
    const note=commentEl?commentEl.value.trim():'';
    if(commentEl?.dataset.auto==='1'||note===autoNote){
      sub.note=autoNote;
      sub.noteSource='auto';
    }else{
      sub.note=note;
      sub.noteSource='teacher';
    }
    sub.reviewedAt=final?B.now():'';
    if(final)sub.error='';
    cancel(j.subs[sid]);progress();
    await editJob(j.id,(current,book)=>{
      if(final&&window.BioMemory){
        try{
          const prev=current.subs[sid]||beforeFinal;
          const modelTag=sub.aiModel||j.modelTag||(AI.config().model||''); window.BioMemory.record(book,j,sub,prev,B.now(),{sid,modelTag});
        }catch(e){console.warn('纠错记忆记录失败：'+e.message);}
      }
      current.subs[sid]=sub;
    });
    setDirty(false);
    if(next)return nextReview(j.id,sid);
    if(final)go('job/'+j.id);else render();
    notify(final?'复核完成，已更新作业分析和成长报告。':'评分已暂存。');
  }
  actions['save-review']=()=>saveReview(false);
  actions['confirm-review']=val=>saveReview(true,val==='next');
};
