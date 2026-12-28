/* 备题草稿与正式作业共用编辑器，创建时才冻结名单。 */
window.BioEditor = function(ctx) {
  'use strict';
  const B=BioBook, AI=BioAI, Media=BioMedia;
  const {actions,views,inputs,changes,go,render,save,editJob,job,group,notify,dialog,close,run,setDirty}=ctx;
  const {$,$$,esc,button,link,tool,field,area,select,option,tag,head,panel,hint,classOptions,size}=BioUI;
  let draft, editing, extracting, matPreview, matToken=0;
  const fresh=cid=>B.job('',group(cid));
  const copyItem=q=>({...q,id:B.id()});
  const ready=q=>!!q && !!q.prompt.trim() && B.ready({mode:draft.mode,items:[q]}) && B.round(q.max)===q.max;
  const existing=()=>ctx.book.draft;
  const xbar=document.createElement('aside');
  xbar.id='extract-progress';xbar.hidden=true;
  ctx.app.before(xbar);
  function showExtract(text,busy=true){
    const btn=$('[data-do=extract]');
    if(btn){btn.classList.toggle('loading',busy);btn.setAttribute('aria-busy',String(busy));}
    if(!busy){xbar.hidden=true;xbar.replaceChildren();return;}
    xbar.hidden=false;
    xbar.innerHTML='<strong role="status">后台提取</strong><progress aria-label="提取进度"></progress><span>'+esc(text)+'</span>'+button('stop-extract','停止','','text');
  }
  actions['stop-extract']=()=>{extracting?.abort();};
  async function renderMat(token){
    const state=matPreview, host=$('#mat-preview');
    if(!state||state.token!==token||!host)return;
    const m=draft.materials.find(f=>f.id===state.id);
    if(!m){host.innerHTML='<p class="preview-error">这份资料已被移除。</p>';return;}
    host.innerHTML='<p class="preview-loading">正在加载资料…</p>';
    Media.zoomable(host,{readout:()=>$('#mat-zoom')});
    try {
      let rendered=false, total=0;
      for await (const {canvas,page,count} of Media.pages(await BioStore.blob(m),m.type,Infinity,1,m.rotation||0)){
        if(!matPreview||matPreview.token!==token||!$('#mat-preview'))return;
        total=count;
        canvas.className='mat-canvas';
        canvas.title='拖动移卷 · 双击放大或还原 · 滚轮或双指缩放';
        canvas.setAttribute('aria-label',m.name+' 第 '+page+' 页');
        const sheet=document.createElement('div');
        sheet.className='mat-sheet';
        sheet.append(canvas);
        $('.preview-loading',host)?.remove();
        host.append(sheet);
        rendered=true;
      }
      if(!rendered)throw Error('empty');
      const info=$('#mat-page-info');
      if(info)info.textContent=(total>1?'共 '+total+' 页':'共 1 页')+(m.rotation?' · 已旋转 '+m.rotation+'°':'');
    } catch {
      if(matPreview&&matPreview.token===token)host.innerHTML='<p class="preview-error">预览失败，请下载原件核对。</p>';
    }
  }
  actions['preview-mat']=id=>{
    const m=draft.materials.find(f=>f.id===id);
    if(!m)return;
    const token=++matToken;
    matPreview={id,token};
    const rotButtons=Media.isImage(m)?`<span class="rot-actions">${button('rotate-mat-left','左转','rotate-left','text rot-btn',m.id)}${button('rotate-mat-right','右转','rotate-right','text rot-btn',m.id)}</span>`:'';
    dialog(m.name,
      `<div class="mat-viewer">
        <div class="mat-toolbar">
          <strong>${esc(m.name)}</strong>
          <span id="mat-page-info">正在加载…</span>
          <span class="spacer"></span>
          ${rotButtons}
          <small class="pan-tip">双指 / 滚轮缩放</small>
          ${button('mat-zoom','100%','','zoom-readout','0','title="还原为 100%" aria-label="当前缩放比例，点击还原"')}
          ${document.fullscreenEnabled?button('mat-full','全屏','scan','text'):''}
        </div>
        <div id="mat-preview" class="mat-preview" tabindex="0" aria-label="资料预览"><p class="preview-loading">正在加载资料…</p></div>
      </div>`,'',null,{wide:'wide preview-dialog',cleanup:()=>{if(matPreview?.token===token)matPreview=null;}});
    renderMat(token);
  };
  async function rotateMaterial(id,delta){
    const m=draft.materials.find(f=>f.id===id);
    if(!m||!Media.isImage(m))return;
    const prev=Media.normRotation(m.rotation||0);
    m.rotation=Media.normRotation(prev+delta);
    try{await persist();}
    catch(e){m.rotation=prev;throw e;}
    const list=$('#materials');
    if(list)list.innerHTML=materials();
    if(matPreview&&matPreview.id===id&&$('#mat-preview')){
      const host=$('#mat-preview'), left=host.scrollLeft, top=host.scrollTop, token=matPreview.token;
      await renderMat(token);
      const now=$('#mat-preview');
      if(now&&matPreview?.token===token)now.scrollTo(left,top);
    }
    notify('已旋转照片至 '+m.rotation+'°'+(m.rotation?'':'（已恢复正向）'));
  }
  actions['rotate-mat-left']=id=>rotateMaterial(id,-90);
  actions['rotate-mat-right']=id=>rotateMaterial(id,90);
  actions['mat-zoom']=step=>$('#mat-preview')?.__paperZoom?.zoomAt(Number(step));
  actions['mat-full']=()=>Media.toggleFull('.mat-viewer');
  document.addEventListener('fullscreenchange',()=>{
    const btn=$('[data-do=mat-full]');
    if(btn)btn.textContent=document.fullscreenElement?'退出全屏':'全屏';
  });
  actions['new-job']=cid=>go('design'+(cid?'/'+cid:''));
  actions['copy-job']=id=>{const src=job(id);return start(src.items,src.title+'（副本）',src.cid,src.mode||B.jobMode(src));};
  function start(items,title,cid,mode='practice') {
    if (existing()&&!confirm('已有备题草稿。继续会替换原草稿，确定吗？')) return;
    const data=fresh(cid);
    data.mode=mode==='exam'?'exam':'practice';
    data.title=title;
    data.items=items.map(q=>{const c=copyItem(q);if(data.mode==='practice')c.max=0;return c;});
    return save(b=>{b.draft=data;}).then(()=>go('design'));
  }
  ctx.start=start;
  ctx.refreshRoster=()=>summary();
  ctx.classCreated=id=>{
    draft.cid=id;
    $('#prepare [name=cid]').innerHTML=classOptions(ctx.book,id,'选择班级');
    setDirty(); summary();
  };
  views.design=()=>{
    const cid=ctx.route[1];
    draft=structuredClone(existing()||fresh(cid|| (ctx.book.classes.length===1?ctx.book.classes[0].id:'')));
    if (group(cid)&&cid!==draft.cid) { draft.cid=cid;setDirty(); }
    if (!group(draft.cid)) draft.cid='';
    editing=false;
    if(!draft.mode) draft.mode=B.jobMode(draft);
    if(draft.mode==='practice') draft.items.forEach(q=>{q.max=0;});
    if(!draft.items.length) draft.items=[B.question()];
    return head('新建作业','先核对题目与答案。练习模式按等级评价，考试模式按分值计分。',
      (existing()?button('discard-draft','清空草稿','trash','text danger'):'')+button('save-draft','保存草稿','folder'))+
      '<div class="steps"><b>1　班级与题目</b><span>2　上传答卷</span><span>3　AI 批改与复核</span><span>4　作业分析</span></div>'+
      panel('作业信息',`<div class="basic" id="prepare">${field('title','作业名称',draft.title,'maxlength="90" required placeholder="例如 第一单元 · 细胞的结构"')}
        ${select('cid','班级',classOptions(ctx.book,draft.cid,'选择班级'),'required')}
        ${button('new-class','新建班级','plus','text')}${field('date','作业日期',draft.date,'type="date" min="1900-01-01" max="9999-12-31" required')}
        ${select('mode','模式',option('practice','练习模式 · 等级评价',draft.mode)+option('exam','考试模式 · 按分值计分',draft.mode))}</div><div id="class-note"></div><div id="mode-note">${hint(draft.mode==='practice'?'练习模式：分值不必填写，按“优 / 良 / 合格 / 不合格”四档评价（全对优，≥80% 良，≥60% 合格，<60% 不合格）。':'考试模式：请为每题填写分值，按得分计分。')}</div>`)+editor();
  };
  ctx.questions=j=>{
    draft=structuredClone(j); editing=true;
    draft.mode=B.jobMode(draft);
    if(draft.mode==='practice')draft.items.forEach(q=>{q.max=0;});
    return editor();
  };
  function editor(){
    ctx.mounted=()=>{summary();if(extracting)$('[data-do=extract]')?.classList.add('loading');};
    return panel('试题与参考答案',`<p class="sub">支持 Word（DOCX）、Excel（XLSX）、TXT、CSV、PDF 和图片。Office 文档提取正文或首张表，含插图请转成 PDF。点击「AI 提取」会在后台自动提取题目、生成参考答案和知识点，有答案资料时以资料为准；结果可直接修改。</p>
      <div class="toolbar">${['题目','参考答案'].map((name,i)=>`<label class="btn">＋ 上传${name}<input type="file" hidden multiple accept="${Media.accept}" data-material="${i?'key':'paper'}"></label>`).join('')}
        ${button('extract','AI 提取题目与答案','sparkles','outline')}${link('settings','模型设置','settings','text')}</div>
      <div id="materials">${materials()}</div><div id="questions">${rows()}</div>
      <div class="actions additions">${additions()}</div>`,(editing?'':button('go-papers','考试中心选题','file'))+button('pick','从题库选择','book')+button('bulk','批量录题','layers'))+
      `<div class="commit"><div id="summary"></div><div class="actions">${editing?'':button('save-draft','保存草稿')}${button('publish',editing?'保存评分标准':'创建作业','check','primary')}</div></div>`;
  }
  const additions=()=>[['choice','单选题'],['multi','多选题'],['judge','判断题'],['fill','填空题'],['short','简答题'],['material','材料分析'],['experiment','实验探究']]
    .map(([kind,label])=>button('add-q',label,'plus','',kind)).join('');
  const multiRefs=()=>{
    const out=[];
    for(let mask=1;mask<16;mask++){
      const value=[...'ABCD'].filter((_,i)=>mask&(1<<i)).join('');
      if(value.length>=2)out.push(value);
    }
    return out;
  };
  function kindFromRef(ref){
    const v=B.trim(ref);
    if(/^[A-D]$/i.test(v))return 'choice';
    if(/^[A-D](?:[\s、,，]*[A-D]){1,3}$/i.test(v))return 'multi';
    if(B.normJudge(v))return 'judge';
    return 'text';
  }
  function refControl(q){
    const ref=q.ref||'';
    if(q.kind==='choice')return select('ref','参考答案',option('','请选择')+[...'ABCD'].map(v=>option(v,v,ref)).join(''));
    if(q.kind==='multi')return select('ref','参考答案',option('','请选择')+multiRefs().map(v=>option(v,v.split('').join('、'),ref)).join(''));
    if(q.kind==='judge')return select('ref','参考答案',option('','请选择')+option('对','对（√）',ref)+option('错','错（×）',ref));
    if(q.kind==='fill')return field('ref','参考答案',ref,'placeholder="多个空用分号分隔，如 叶绿体；线粒体"');
    const label={'short':'参考答案或评分要点','material':'参考答案或评分要点','experiment':'参考答案或评分要点','text':'参考答案'}[q.kind]||'参考答案';
    return area('ref',label,ref,'rows="2" placeholder="参考答案或评分要点"');
  }
  function materials(){
    return draft.materials.map(m=>`<div class="file-line">${tag(m.role==='key'?'参考答案':'题目','green')}<div>${esc(m.name)} · ${size(m.size)}${Media.isImage(m)&&m.rotation?' · 已旋转 '+m.rotation+'°':''}</div>
      ${Media.isImage(m)?`<span class="rot-actions">${button('rotate-mat-left','左转','rotate-left','text rot-btn',m.id)}${button('rotate-mat-right','右转','rotate-right','text rot-btn',m.id)}</span>`:''}
      ${Media.isText(m)?button('read-doc',m.role==='key'?'预览并填入答案':'查看文字','book','text',m.id):
        button('preview-mat',m.role==='key'?'预览参考答案':'预览题目','book','text',m.id)}
      ${tool('download-file','下载原件','download',m.id)}${tool('remove-mat','移除','close',m.id)}</div>`).join('');
  }
  function rows(){
    return draft.items.map((q,i)=>`<section class="q-row" data-index="${i}">
      <div class="split"><strong>第 ${i+1} 题${q.guide?' · '+esc(q.guide):''}</strong><div class="actions">${tag(ready(q)?'已填写':'待完善',ready(q)?'green':'gold')}${tool('remove-q','删除本题','trash',i)}</div></div>
      ${q.paper?ctx.sourceLink(q):''}
      <div class="q-fields${draft.mode==='exam'?' has-max':''}${!B.isObjective(q)?' has-criteria':''}">${select('kind','题型',['choice','multi','judge','fill','short','material','experiment','text'].map(k=>option(k,B.KINDS[k],q.kind)).join(''))}
      ${area('prompt','题目',q.prompt,'rows="2" placeholder="题干、选项或原卷题号说明"')}
      ${refControl(q)}
      ${draft.mode==='exam'?field('max','分值',q.max||'','type="number" min="0.01" step="0.01" required'):''}
      ${field('topic','知识点（选填）',q.topic,'placeholder="AI 自动填写，可修改"')}
      ${!B.isObjective(q)?field('criteria','评分关键词（选填）',q.criteria,'placeholder="多个关键词用顿号分隔，按命中比例初评"'):''}</div>
      </section>`).join('');
  }
  function summary(){
    const n=draft.items.filter(ready).length;
    const count=B.active(group(draft.cid)).length;
    if(!$('#summary'))return;
    const note=$('#class-note');
    if(note&&!editing)note.innerHTML=group(draft.cid)&&!count?hint('这个班还没有学生，可在这里直接导入名单。',button('import','导入名单','users','text',draft.cid),'warn'):'';
    $('#summary').textContent=(editing?'':count+' 名学生 · ')+n+' / '+draft.items.length+' 题已填写 · '+(draft.mode==='practice'?'练习模式（等级评价）':'共 '+draft.items.reduce((a,q)=>a+(B.hasMax(q)?Number(q.max):0),0)+' 分');
  }
  function redraw(){
    setDirty();
    if($('#questions'))$('#questions').innerHTML=rows();
    summary();
  }
  inputs.push(el=>{
    if(!draft)return;
    if(el.closest('#prepare')&&el.name==='mode'){
      draft.mode=el.value==='exam'?'exam':'practice';
      if(draft.mode==='practice')draft.items.forEach(q=>{q.max=0;});
      redraw();
      const note=$('#mode-note');
      if(note)note.innerHTML=hint(draft.mode==='practice'?'练习模式：分值不必填写，按“优 / 良 / 合格 / 不合格”四档评价（全对优，≥80% 良，≥60% 合格，<60% 不合格）。':'考试模式：请为每题填写分值，按得分计分。');
      return;
    }
    const row=el.closest('.q-row');
    if(row){
      const q=draft.items[row.dataset.index];
      q[el.name]=el.name==='max'?(el.value===''?0:Number(el.value)):el.value;
      if(el.name==='kind'){q.ref=q.criteria='';redraw();return;}
      $('.tag',row).outerHTML=tag(ready(q)?'已填写':'待完善',ready(q)?'green':'gold');
    } else if(el.closest('#prepare')) draft[el.name]=el.value;
    else return;
    setDirty();summary();
  });
  actions['add-q']=kind=>{
    draft.items.push(B.question({kind}));redraw();
    $('.q-row:last-child textarea').focus();
  };
  actions['remove-q']=i=>{draft.items.splice(Number(i),1);redraw();};
  function append(items){
    if(draft.items.length===1 && !draft.items[0].prompt && !draft.items[0].ref && !draft.items[0].criteria && !draft.items[0].topic) draft.items=[];
    draft.items.push(...items.map(q=>{const c=copyItem(q);if(draft.mode==='practice')c.max=0;return c;}));redraw();
  }
  actions.pick=()=>{
    const items=ctx.bank();
    dialog('从题库添加',`<div class="choices">${items.map((q,i)=>BioUI.check('q',q.prompt+(draft.mode==='practice'?'':' · '+q.max+' 分'),false,'value="'+i+'"')).join('')}</div>`,
      '添加所选试题',d=>{
        if(!d.has('q'))throw Error('请勾选试题。');
        append(d.getAll('q').map(i=>items[i])); close();
      });
  };
  actions.bulk=()=>dialog('批量录题',hint('每行一题：题目 | 答案 | 分值（选填）| 知识点（选填）。用 | 或制表符分隔；A–D 识别为单选，多个字母如 ABD 识别为多选，对/错识别为判断，其余为解答题。')+
    area('source','从 Excel 粘贴或直接输入','','rows="8" placeholder="控制遗传的结构是？ | 细胞核 | 3 | 细胞结构&#10;光合作用的场所是？ | 叶绿体 | | 细胞结构"'),'添加试题',d=>{
      const data=d.get('source').split(/\r?\n/).filter(x=>x.trim()).map((line,i)=>{
        const parts=line.split(/[\t|｜]/).map(B.trim), [prompt,ref,v='',topic='']=parts;
        if(parts.length>4||!prompt||!ref)throw Error('请检查第 '+(i+1)+' 行的题目和答案。');
        let max=0, note=topic;
        if(parts.length===4){
          if(v!==''){const n=Number(v);if(!Number.isFinite(n)||n<=0||B.round(n)!==n)throw Error('请检查第 '+(i+1)+' 行的分值。');max=n;}
        }else if(parts.length===3&&v!==''){
          const n=Number(v);
          if(Number.isFinite(n)){if(n<=0||B.round(n)!==n)throw Error('请检查第 '+(i+1)+' 行的分值。');max=n;}
          else note=v;
        }
        const kind=kindFromRef(ref), clean=B.cleanRef({kind},ref);
        if(B.isObjective({kind})&&!clean)throw Error('请检查第 '+(i+1)+' 行的答案格式（单选 A–D、多选 2–4 个字母、判断 对/错）。');
        return B.question({prompt,ref:clean,max:draft.mode==='practice'?0:max,topic:note,kind});
      });
      if(!data.length)throw Error('请录入至少一道题。');
      append(data);close();
    });
  async function persist(files=new Map()){
    if(editing) await editJob(draft.id,j=>{j.materials=draft.materials;},files);
    else {
      draft.roster=[];draft.updated=B.now();
      if(draft.mode==='practice')draft.items.forEach(q=>{q.max=0;});
      if(draft.items.some(q=>!Number.isFinite(Number(q.max))||Number(q.max)<0||B.round(Number(q.max))!==Number(q.max)))throw Error('请核对分值，需为不小于 0 且最多两位小数的数字。');
      if(!/^\d{4}-\d\d-\d\d$/.test(draft.date))throw Error('请先填写作业日期。');
      await save(b=>{b.draft=structuredClone(draft);},files);
      setDirty(false);
    }
  }
  changes.push(async el=>{
    if(!el.dataset.material||!el.files.length)return;
    const files=new Map(), before=draft.materials;
    const metas=[...el.files].map(f=>{
      const m=Media.fileInfo(f,el.dataset.material);files.set(m.id,f);return m;
    });
    el.value='';
    draft.materials=before.concat(metas);
    try {await persist(files);} catch(e){draft.materials=before;throw e;}
    $('#materials').innerHTML=materials();
    notify('资料已保存在本机，请提取或填写评分标准。');
  });
  actions['read-doc']=async id=>{
    const m=draft.materials.find(f=>f.id===id);
    const text=await Media.text(await BioStore.blob(m),m.type);
    const key=m.role==='key';
    dialog(m.name,(key?hint('每行写一道答案，例如「1. A」或「2. 叶绿体」。优先匹配原卷题号，只填空缺答案，未录题时按编号生成题目。'):'')+
      area('answers','文档文字',text,'rows="12" '+(key?'':'readonly')),key?'填入答案':'',key?d=>{
        const lines=d.get('answers').trim().split(/\r?\n/).filter(s=>s.trim());
        const answers=new Map();
        for(const line of lines){
          const match=line.match(/^\s*(\d+)(?:[.、．:：,，\s]+)(.+?)\s*$/);
          if(!match||!match[2].trim()||answers.has(+match[1])||+match[1]<1)throw Error('请每行填写一个不重复的正整数题号和答案。');
          answers.set(+match[1],match[2].trim());
        }
        if(!answers.size)throw Error('请至少录入一道题的答案。');
        const blank=!draft.items.length||draft.items.length===1&&!['prompt','ref','criteria','topic'].some(k=>draft.items[0][k]);
        if(blank){
          append([...answers].map(([n,ref])=>{
            const kind=kindFromRef(ref), clean=B.cleanRef({kind},ref);
            if(B.isObjective({kind})&&!clean)throw Error('请检查第 '+n+' 题的答案格式。');
            return B.question({prompt:'原卷第 '+n+' 题',number:String(n),ref:clean,kind});
          }));
        }else{
          const edits=[];
          for(const [n,ref] of answers){
            const found=draft.items.filter((q,i)=>Number(q.number||i+1)===n);
            if(found.length!==1||found[0].ref)continue;
            const clean=B.cleanRef(found[0],ref);
            if(B.isObjective(found[0])&&!clean)throw Error('请检查第 '+n+' 题与题型对应的答案格式。');
            edits.push([found[0],B.isObjective(found[0])?clean:ref]);
          }
          if(!edits.length)throw Error('没有唯一匹配且缺少答案的题目。');
          for(const [q,ref] of edits)q.ref=ref;
          redraw();
          notify('填入 '+edits.length+' 道答案，请核对后保存。');
        }
        close();
      }:null);
  };
  actions['remove-mat']=async id=>{
    if(!confirm('从本机移除这份资料？已录入的题目不受影响。'))return;
    const before=draft.materials;
    draft.materials=before.filter(m=>m.id!==id);
    try{await persist();}catch(e){draft.materials=before;throw e;}
    $('#materials').innerHTML=materials();
  };
  actions.extract=async()=>{
    if(extracting)return notify('后台正在提取，请稍候。');
    if(!draft.materials.length)throw Error('请先上传试题或参考答案。');
    const cfg=AI.config();
    if(!cfg.key)throw Error('请先保存草稿，进入模型设置填写接口和本次会话密钥。');
    AI.validate(cfg);
    const ctrl=new AbortController(), wasEditing=editing, jobId=draft.id, materials=draft.materials;
    extracting=ctrl;
    showExtract('正在后台提取题目，并自动生成参考答案和知识点，可继续编辑或切换页面。');
    try{
      const items=await AI.extract(cfg,materials,ctrl.signal,p=>{
        if(extracting!==ctrl)return;
        showExtract(p.done<p.total?'正在提取第 '+(p.done+1)+' / '+p.total+' 批（共 '+p.pages+' 页），请稍候…':'正在整理提取结果（共 '+p.pages+' 页）…');
      });
      if(ctrl.signal.aborted)return;
      if(draft.mode==='practice')items.forEach(q=>{q.max=0;});
      append(items);
      if(!wasEditing){
        try{await persist();}catch(e){}
      }else{
        const current=job(jobId);
        if(current&&!Object.keys(current.subs).length)await editJob(jobId,j=>{j.items=draft.items;j.mode=draft.mode;});
      }
      notify('已追加 '+items.length+' 题，答案和知识点已自动填入，请核对修改。');
    }catch(e){
      if(ctrl.signal.aborted)notify('已停止后台提取。');
      else notify(e.message,true);
    }finally{
      if(extracting===ctrl){extracting=null;showExtract('',false);}
    }
  };
  actions['go-papers']=async()=>{await persist();go('papers');};
  actions['save-draft']=async()=>{await persist();go('design',true);notify('已保存，可从「我的作业」继续备题。');};
  actions['discard-draft']=async()=>{
    if(!confirm('确定清空备题草稿及草稿内的原件吗？'))return;
    await save(b=>{delete b.draft;});setDirty(false);go('design');
  };
  actions.publish=async()=>{
    const g=group(draft.cid);
    if(!editing){
      if(!draft.title.trim()||!/^\d{4}-\d\d-\d\d$/.test(draft.date||''))throw Error('请填写作业名称和有效日期。');
      if(!g)throw Error('请选择或新建班级。');
      if(!B.active(g).length)throw Error('班级还没有学生。请先在作业信息中导入名单。');
    }
    if(!draft.items.length)throw Error('请至少录入一道题。');
    if(draft.mode==='practice')draft.items.forEach(q=>{q.max=0;});
    if(draft.items.some(q=>!Number.isFinite(Number(q.max))||Number(q.max)<0||B.round(Number(q.max))!==Number(q.max)))throw Error('请核对分值，需为不小于 0 且最多两位小数的数字。');
    const invalid=draft.items.findIndex(q=>!ready(q));
    if(invalid!==-1){
      $$('.q-row')[invalid].scrollIntoView({block:'center'});
      throw Error('请补齐第 '+(invalid+1)+' 题的题目、参考答案或评分要点'+(draft.mode==='exam'?'和正分值（最多两位小数）。':'。'));
    }
    if(editing){
      const original=job(draft.id);
      const changed=JSON.stringify({mode:original.mode||B.jobMode(original),items:original.items})!==JSON.stringify({mode:draft.mode,items:draft.items});
      if(changed&&Object.keys(original.subs).length&&!confirm('调整题目或评分标准可能使已有成绩需要重新复核。变动题目会重新计分，确定保存吗？'))return;
      await editJob(draft.id,j=>{j.mode=draft.mode;B.replaceItems(j,draft.items);});
    }else{
      const j=B.job(draft.title.trim(),g,draft.date,draft.mode);
      j.items=draft.items;j.materials=draft.materials;
      await save(b=>{b.jobs.unshift(j);delete b.draft;});
      draft=j;
    }
    setDirty(false);go('job/'+draft.id);
    notify(editing?'已保存评分标准':(draft.mode==='practice'?'练习作业已创建，请按学生上传答卷。':'考试作业已创建，请按学生上传答卷。'));
  };
};
