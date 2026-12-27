/* 备题草稿与正式作业共用编辑器，创建时才冻结名单。 */
window.BioEditor = function(ctx) {
  'use strict';
  const B=BioBook, AI=BioAI, Media=BioMedia;
  const {actions,views,inputs,changes,go,render,save,editJob,job,group,notify,dialog,close,run,setDirty}=ctx;
  const {$,$$,esc,button,link,tool,field,area,select,option,tag,head,panel,hint,classOptions,size}=BioUI;
  let draft, editing;
  const fresh=cid=>B.job('',group(cid));
  const copyItem=q=>({...q,id:B.id()});
  const ready=q=>!!q.prompt.trim() && B.ready({items:[q]}) && q.max===B.round(q.max);
  const existing=()=>ctx.book.draft;
  actions['new-job']=cid=>go('design'+(cid?'/'+cid:''));
  actions['copy-job']=id=>start(job(id).items,job(id).title+'（副本）',job(id).cid);
  function start(items,title,cid) {
    if (existing()&&!confirm('已有备题草稿。继续会替换原草稿，确定吗？')) return;
    const data=fresh(cid);
    data.title=title;
    data.items=items.map(copyItem);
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
    if(!draft.items.length) draft.items=[B.question()];
    return head('新建作业','先核对题目与答案。创建后，系统会按班级名单生成收卷列表。',
      (existing()?button('discard-draft','清空草稿','trash','text danger'):'')+button('save-draft','保存草稿','folder'))+
      '<div class="steps"><b>1　班级与题目</b><span>2　上传答卷</span><span>3　AI 批改与复核</span><span>4　作业分析</span></div>'+
      panel('作业信息',`<div class="basic" id="prepare">${field('title','作业名称',draft.title,'maxlength="90" required placeholder="例如 第一单元 · 细胞的结构"')}
        ${select('cid','班级',classOptions(ctx.book,draft.cid,'选择班级'),'required')}
        ${button('new-class','新建班级','plus','text')}${field('date','作业日期',draft.date,'type="date" min="1900-01-01" max="9999-12-31" required')}</div><div id="class-note"></div>`)+editor();
  };
  ctx.questions=j=>{
    draft=structuredClone(j); editing=true;
    return editor();
  };
  function editor(){
    ctx.mounted=summary;
    return panel('试题与参考答案',`<p class="sub">支持 Word（DOCX）、Excel（XLSX）、TXT、CSV、PDF 和图片。Office 文档提取正文或首张表，含插图请转成 PDF。</p>
      <div class="toolbar">${['题目','参考答案'].map((name,i)=>`<label class="btn">＋ 上传${name}<input type="file" hidden multiple accept="${Media.accept}" data-material="${i?'key':'paper'}"></label>`).join('')}
        ${button('extract','AI 提取题目与答案','sparkles','outline')}${link('settings','模型设置','settings','text')}</div>
      <div id="materials">${materials()}</div><div id="questions">${rows()}</div>
      <div class="actions additions">${additions()}</div>`,(editing?'':button('go-papers','考试中心选题','file'))+button('pick','从题库选择','book')+button('bulk','批量录题','layers'))+
      `<div class="commit"><div id="summary"></div><div class="actions">${editing?'':button('save-draft','保存草稿')}${button('publish',editing?'保存评分标准':'创建作业','check','primary')}</div></div>`;
  }
  const additions=()=>button('add-q','单选题','plus','','choice')+button('add-q','填空 / 解答题','plus','','text');
  function materials(){
    return draft.materials.map(m=>`<div class="file-line">${tag(m.role==='key'?'参考答案':'题目','green')}<div>${esc(m.name)} · ${size(m.size)}</div>
      ${Media.isText(m)?button('read-doc',m.role==='key'?'预览并填入答案':'查看文字','book','text',m.id):''}
      ${tool('download-file','下载原件','download',m.id)}${tool('remove-mat','移除','close',m.id)}</div>`).join('');
  }
  function rows(){
    return draft.items.map((q,i)=>`<section class="q-row" data-index="${i}">
      <div class="split"><strong>第 ${i+1} 题${q.guide?' · '+esc(q.guide):''}</strong><div class="actions">${tag(ready(q)?'已填写':'待完善',ready(q)?'green':'gold')}${tool('remove-q','删除本题','trash',i)}</div></div>
      ${q.paper?ctx.sourceLink(q):''}
      <div class="q-fields">${select('kind','题型',option('choice','单选题',q.kind)+option('text','填空 / 解答',q.kind))}
      ${area('prompt','题目',q.prompt,'rows="2" placeholder="题干、选项或原卷题号说明"')}
      ${q.kind==='choice'?select('ref','参考答案',option('','请选择')+[...'ABCD'].map(v=>option(v,v,q.ref)).join('')):area('ref','参考答案',q.ref,'rows="2" placeholder="参考答案或评分要点"')}
      ${field('max','分值',q.max||'','type="number" min="0.01" step="0.01" required')}
      ${field('topic','知识点（选填）',q.topic,'placeholder="用于分析"')}</div>
      ${q.kind==='text'?field('criteria','本机评分关键词（选填，按命中比例初评）',q.criteria,'placeholder="多个关键词用顿号分隔"'):''}</section>`).join('');
  }
  function summary(){
    const n=draft.items.filter(ready).length;
    const count=B.active(group(draft.cid)).length;
    if(!editing)$('#class-note').innerHTML=group(draft.cid)&&!count?hint('这个班还没有学生，可在这里直接导入名单。',button('import','导入名单','users','text',draft.cid),'warn'):'';
    $('#summary').textContent=(editing?'':count+' 名学生 · ')+n+' / '+draft.items.length+' 题已填写 · 共 '+B.full(draft)+' 分';
  }
  function redraw(){
    setDirty(); $('#questions').innerHTML=rows(); summary();
  }
  inputs.push(el=>{
    const row=el.closest('.q-row');
    if(row){
      const q=draft.items[row.dataset.index];
      q[el.name]=el.name==='max'?Number(el.value):el.value;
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
    draft.items.push(...items.map(copyItem));redraw();
  }
  actions.pick=()=>{
    const items=ctx.bank();
    dialog('从题库添加',`<div class="choices">${items.map((q,i)=>BioUI.check('q',q.prompt+' · '+q.max+' 分',false,'value="'+i+'"')).join('')}</div>`,
      '添加所选试题',d=>{
        if(!d.has('q'))throw Error('请勾选试题。');
        append(d.getAll('q').map(i=>items[i])); close();
      });
  };
  actions.bulk=()=>dialog('批量录题',hint('每行一题。依次填写题目、答案、分值、知识点（选填），用 | 或表格制表符分隔。单字母 A–D 自动识别为单选。')+
    area('source','从 Excel 粘贴或直接输入','','rows="8" placeholder="控制遗传的结构是？ | 细胞核 | 3 | 细胞结构"'),'添加试题',d=>{
      const data=d.get('source').split(/\r?\n/).filter(x=>x.trim()).map((line,i)=>{
        const parts=line.split(/[\t|｜]/).map(B.trim), [prompt,ref,v,topic='']=parts;
        if(parts.length>4||!prompt||!ref||!Number.isFinite(+v)||+v<=0||B.round(+v)!==+v)throw Error('请检查第 '+(i+1)+' 行的题目、答案和分值。');
        const choice=/^[A-D]$/i.test(ref);
        return B.question({prompt,ref:choice?ref.toUpperCase():ref,max:+v,topic,kind:choice?'choice':'text'});
      });
      if(!data.length)throw Error('请录入至少一道题。');
      append(data);close();
    });
  async function persist(files=new Map()){
    if(editing) await editJob(draft.id,j=>{j.materials=draft.materials;},files);
    else {
      draft.roster=[];draft.updated=B.now();
      if(draft.items.some(q=>q.max<0||!Number.isFinite(q.max)))throw Error('请核对分值，不能为负数。');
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
        if(!answers.size||answers.size>200)throw Error('请一次录入 1 到 200 道题。');
        const blank=!draft.items.length||draft.items.length===1&&!['prompt','ref','criteria','topic'].some(k=>draft.items[0][k]);
        if(blank){
          append([...answers].map(([n,ref])=>B.question({prompt:'原卷第 '+n+' 题',number:String(n),
            ref:/^[a-d]$/i.test(ref)?ref.toUpperCase():ref,kind:/^[a-d]$/i.test(ref)?'choice':'text'})));
        }else{
          const edits=[];
          for(const [n,ref] of answers){
            const found=draft.items.filter((q,i)=>Number(q.number||i+1)===n);
            if(found.length!==1||found[0].ref)continue;
            if(found[0].kind==='choice'&&!/^[a-d]$/i.test(ref))throw Error('请检查第 '+n+' 题的题型或答案。');
            edits.push([found[0],ref]);
          }
          if(!edits.length)throw Error('没有唯一匹配且缺少答案的题目。');
          for(const [q,ref] of edits)q.ref=q.kind==='choice'?ref.toUpperCase():ref;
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
    if(!draft.materials.length)throw Error('请先上传试题或参考答案。');
    const cfg=AI.config();
    if(!cfg.key)throw Error('请先保存草稿，进入模型设置填写接口和本次会话密钥。');
    AI.validate(cfg);
    if(!confirm('将所列资料发给 '+new URL(cfg.endpoint).host+' 提取题目，结果会追加到下方。请确认已遮挡个人信息。'))return;
    const items=await run('正在提取试题和答案',signal=>AI.extract(cfg,draft.materials,signal));
    append(items);notify('已追加 '+items.length+' 题，请核对题目、分值和答案。');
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
      if(!draft.title.trim()||!$('#prepare input[name=date]').checkValidity())throw Error('请填写作业名称和有效日期。');
      if(!g)throw Error('请选择或新建班级。');
      if(!B.active(g).length)throw Error('班级还没有学生。请先在作业信息中导入名单。');
    }
    if(!draft.items.length)throw Error('请至少录入一道题。');
    const invalid=draft.items.findIndex(q=>!ready(q));
    if(invalid!==-1){
      $$('.q-row')[invalid].scrollIntoView({block:'center'});
      throw Error('请补齐第 '+(invalid+1)+' 题的题目、参考答案或评分要点和正分值（最多两位小数）。');
    }
    if(editing){
      const original=job(draft.id);
      const changed=JSON.stringify(original.items)!==JSON.stringify(draft.items);
      if(changed&&Object.keys(original.subs).length&&!confirm('调整评分标准可能使已有成绩需要重新复核。变动题目会重新计分，确定保存吗？'))return;
      await editJob(draft.id,j=>B.replaceItems(j,draft.items));
    }else{
      const j=B.job(draft.title.trim(),g,draft.date);
      j.items=draft.items;j.materials=draft.materials;
      await save(b=>{b.jobs.unshift(j);delete b.draft;});
      draft=j;
    }
    setDirty(false);go('job/'+draft.id);
    notify(editing?'已保存评分标准':'作业已创建，请按学生上传答卷。');
  };
};
