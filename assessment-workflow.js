/* 作业工作流。上传先落盘，再以作业和学生 ID 逐份识别，保留教师终审。 */
window.BioWorkflow = function (ctx) {
  'use strict';
  const B=BioBook, Store=BioStore, Media=BioMedia, AI=BioAI;
  const {$,$$,esc,icon,button,link,tool,field,area,select,check,option,tag,tile,head,caption,panel,empty,hint,
    table,td,meter,person,badge,size,updated,download}=BioUI;
  const {actions,views,switches,inputs,changes,job,student,group,notify,fail,editJob,dialog,close,modal,
    run,render,go,setDirty,setModalDirty}=ctx;
  const configReady = c=>!!(c.endpoint && c.model && c.key);
  const roster = j=>B.roster(ctx.book,j);
  const options = (list,selected)=>list.map(s=>option(s.id,s.number+'　'+s.name,selected)).join('');
  const isVisual = file=>file.type!=='text/plain';
  const locateFile = id=>Store.filesOf(ctx.book).find(f=>f.id===id);
  const autoCopy = () => AI.config().auto ?
    '已开启自动 AI 批改。答卷内容和题目将发往 '+new URL(AI.config().endpoint).host+'，请先遮挡个人信息。' :
    '在本机识别标准答题卡和文字答案。普通照片或手写作答可在设置中开启 AI 批改。';

  async function process(jid,sids,mode='auto') {
    const j=job(jid), cfg=AI.config();
    if (!B.ready(j)) throw Error('请先补齐题目、参考答案和分值。');
    const ids=sids.filter(id=>j.subs[id]&&!B.reviewed(j,j.subs[id]));
    if (!ids.length) return '';
    const remote=mode==='ai'||(mode==='auto'&&cfg.auto);
    if (remote) AI.validate(cfg);
    let done=0,errors=0;
    await run(remote?'AI 智能批改':'本机识别与批改',async (signal,progress)=>{
      for (const sid of ids) {
        if (signal.aborted) break;
        progress(`正在处理第 ${done+1} / ${ids.length} 份，停止后已保存的答卷会保留。`);
        const sub=structuredClone(j.subs[sid]);
        sub.error='';
        await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
        try { await Media.recognize(j,sub); }
        catch { sub.error='原件无法在本机识别，请检查文件或手动录入。'; }
        if (signal.aborted) break;
        if (remote) {
          try { await AI.grade(cfg,j,sub,signal); }
          catch (e) { sub.error=e.message; }
        }
        if (signal.aborted) break;
        if (!B.complete(j,sub) && !sub.error) sub.error=remote?'仍有题目缺少分数，请手动核对。':'部分题目需要手动批改或使用 AI 识别。';
        if (sub.error) errors++;
        await editJob(jid,current=>{
          if (current.subs[sid].id!==sub.id || B.reviewed(current,current.subs[sid])) throw Error('答卷已更新，请重新批改。');
          current.subs[sid]=sub;
        });
        done++;
      }
    });
    return done<ids.length ? `已停止。处理 ${done} / ${ids.length} 份，剩余答卷可稍后批改。` :
      errors?`已处理 ${done} 份，其中 ${errors} 份需核对提示。`:`已完成 ${done} 份初评，请教师复核。`;
  }
  async function afterUpload(jid,sids,message) {
    close();
    setDirty(false);
    if (ctx.route[0]!=='job'||ctx.route[1]!==jid||ctx.route[2]==='questions') go('job/'+jid);
    else render();
    const result=await process(jid,sids);
    render();
    notify(result||message);
  }
  actions['grade-all']=id=>{
    const j=job(id), cfg=AI.config(), pending=Object.keys(j.subs).filter(sid=>!B.reviewed(j,j.subs[sid]));
    if (!B.ready(j)) return go('job/'+id+'/questions');
    dialog('批量批改',`<p>本次处理 ${pending.length} 份未复核答卷，保留已确认的成绩和教师手动评分。</p>`+
      select('method','批改方式',option('local','仅本机识别与规则评分',cfg.auto?'':'local')+option('ai','本地识别 + AI 批改',cfg.auto?'ai':''))+
      hint(configReady(cfg)?'使用 AI 时，作答文字、答卷影像和评分标准会发送至 '+new URL(cfg.endpoint).host+'。请先遮挡身份信息。':'本机可独立处理标准答题卡和文字答案。若要批改普通照片，请配置视觉模型。',link('settings','AI 设置','','text')),
      '开始批改',async d=>{
        const method=d.get('method');
        if (method==='ai') AI.validate(cfg);
        close();
        const result=await process(j.id,pending,method);
        render(); notify(result);
      });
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
    return `<label class="drop" id="drop-zone">${icon('upload')}<strong>${esc(label)}</strong><small>拖入或选择 JPG、PNG、WebP、PDF（每份 ≤ 20 MB）、TXT（≤ 1 MB）</small>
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
  function fileLine(meta,actions='') {
    return `<div class="file-line">${tile(isVisual(meta)?'file':'book','blue')}<div><b>${esc(meta.name)}</b><small>${size(meta.size)}</small></div>${actions}</div>`;
  }
  function collect(entries,files,role) {
    const fresh=files.map(f=>({file:f,meta:Media.fileInfo(f,role)}));
    entries.push(...fresh);
    $('#modal-error').hidden=true;
    setModalDirty(true);
    return fresh;
  }
  actions.upload = val=>{
    if (ctx.dirty) throw Error('请先保存当前批改，再更换答卷。');
    const [jid,sid]=val.split('/'), j=job(jid), students=roster(j), current=students.find(s=>s.id===sid);
    if (!B.ready(j)) return go('job/'+jid+'/questions');
    if (!students.length) return go('job/'+jid);
    const entries=[];
    const existing=sid&&j.subs[sid];
    const title=current?current.number+' '+current.name+' · 上传答卷':'批量上传答卷';
    const info=current?'同一名学生可一次上传多页。也可以直接录入文字。':'文件名使用学号、姓名或「学号_姓名」，同一学生的多份文件会合并为一份答卷。';
    const body=`<p class="sub">${esc(j.title)} · ${esc(group(j.cid).name)}</p><p>${esc(info)}</p>${dropZone(current?'选择该学生的答卷':'选择全班答卷')}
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
        for (const entry of files.filter(f=>!isVisual(f.meta))) texts.push((await Media.text(entry.file)).trim());
        const text=texts.filter(Boolean).join('\n');
        const metas=[...prev?.files||[],...files.map(f=>f.meta)];
        if (!text&&!metas.some(isVisual)) throw Error('发现空白文字答卷，请检查文件。');
        subs[key]=B.submission(text,metas);
      }
      await editJob(j.id,target=>Object.assign(target.subs,subs),blobs);
      await afterUpload(j.id,Object.keys(subs),'已保存 '+grouped.size+' 份答卷');
    },{wide:current?'':'wide'});
    function draw() {
      $('#upload-list').innerHTML=(entries.length?`<p class="fine">${entries.length} 个文件 · 已分配 ${new Set(entries.map(e=>e.sid).filter(Boolean)).size} 人 · ${entries.filter(e=>!e.sid).length} 个待指定</p>`:'')+
        entries.map((e,i)=>fileLine(e.meta,(sid?'':`<select data-assign="${i}" aria-label="分配 ${esc(e.meta.name)}" class="${e.sid?'':'unmatched'}">${option('','请指定学生',e.sid)}${options(students,e.sid)}</select>`)+
          tool('remove-entry','移除文件','close',i))).join('');
    }
    onFiles(files=>{
      for (const entry of collect(entries,files,'paper')) entry.sid=sid||B.matchFile(entry.meta.name,students);
      draw();
    });
    $('#upload-list').onchange=e=>{
      if (e.target.dataset.assign==null) return;
      entries[Number(e.target.dataset.assign)].sid=e.target.value;draw();
    };
    actions['remove-entry']=i=>{entries.splice(Number(i),1);draw();};
  };

  actions['download-file']=async id=>{
    const meta=locateFile(id);
    if (meta) download(meta.name,await Store.blob(meta));
  };
  actions['delete-sub']=async val=>{
    const [jid,sid]=val.split('/'), j=job(jid);
    if (!confirm('确定移除 '+student(j,sid).name+' 的本次答卷、原件和成绩吗？班级名单不受影响。')) return;
    await editJob(jid,j=>{delete j.subs[sid];});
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
        close(); go('review/'+jid+'/'+key);
      });
  };

  function markRow(q,i,m){
    const value=m?.answer||'', score=m?.score??'';
    const choice=q.kind==='choice';
    const answer=choice?select('answer','学生作答',option('','待识别')+['A','B','C','D','空白','多选'].map(a=>option(a,a,value)).join('')):
      area('answer','学生作答',value,'rows="2" placeholder="对照原件补录"');
    return `<section class="mark" data-mark="${i}">
      <div class="split"><strong>第 ${i+1} 题 · ${esc(q.topic||(choice?'单选题':'填空 / 解答'))}</strong>
      ${tag((m?.source||'待批改')+(m?.confidence!=null?' · 置信度 '+Math.round(m.confidence*100)+'%':''),m?.source==='AI'?'purple':m?.confidence<.7&&m?.confidence!=null?'gold':'gray')}</div>
      ${q.paper?ctx.sourceLink(q):''}<p class="preserve">${esc(q.prompt)}</p><p class="key">参考答案　${esc(q.ref||q.criteria)}</p>
      <div class="mark-fields">${answer}${field('score','得分 / '+q.max,score,'type="number" step="0.01" min="0" max="'+q.max+'" '+(choice?'readonly':''))}</div>
      ${field('note','逐题评语',m?.note,'placeholder="记录采分点或订正建议"')}</section>`;
  }
  function drawPins(sheet,j,sub,index){
    j.items.forEach((q,i)=>{
      const m=sub.marks[q.id], pos=m?.position;
      if(pos?.page!==index||![pos.x,pos.y].every(Number.isFinite))return;
      const b=document.createElement('button');
      b.className='grade-pin';
      b.style.left=Math.max(2,Math.min(98,pos.x/10))+'%';
      b.style.top=Math.max(3,Math.min(97,pos.y/10))+'%';
      b.dataset.do='jump-mark';b.dataset.val=i;
      b.title='查看第 '+(i+1)+' 题';
      showScore(b,m.score,q.max);
      sheet.append(b);
    });
  }
  function showScore(b,score,max){
    b.textContent=score==null?'?':score===max?'✓':score===0?'×':'+'+score;
  }
  actions['jump-mark']=i=>{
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
    for(const file of sub.files.filter(isVisual)){
      try {
        for await (const {canvas,page,count} of Media.pages(await Store.blob(file),file.type,12)){
          if(!box.isConnected)return;
          canvas.setAttribute('aria-label',file.name+' 第 '+page+' 页');
          const sheet=document.createElement('div');
          sheet.className='sheet-view';
          sheet.append(canvas);drawPins(sheet,j,sub,++index);box.append(sheet);
          if(page===12&&count>page)box.append('仅预览前 12 页，请下载原件查看全部内容。');
        }
      } catch {box.append('预览失败，请下载原件核对。');}
    }
  }
  views.review=()=>{
    const [,jid,sid]=ctx.route, j=job(jid), sub=j?.subs[sid];
    if(!sub)return;
    const s=student(j,sid), val=jid+'/'+sid, done=B.reviewed(j,sub);
    const pins=Object.values(sub.marks).some(m=>m.position);
    ctx.mounted=()=>showOriginal(sub);
    return head(s.name+' · '+s.number,group(j.cid).name+' / '+j.title,
      link('job/'+jid,'返回作业','back')+button('upload','补交或替换','upload','',val)+button('reassign','更正归属','user','',val)+
      tool('delete-sub','移除本次答卷','trash',val,'danger'))+
      (sub.error?hint(sub.error,'','warn'):'')+
      (!B.ready(j)?hint('请先完善参考答案和分值。',link('job/'+jid+'/questions','编辑评分标准','pen','text'),'warn'):'')+
      `<div class="review-grid">${panel('学生原卷',
        (pins?'<p class="fine">标记为模型估计位置，点击可跳到对应试题。请对照原件复核。</p>':'')+
        sub.files.map(f=>fileLine(f,tool('download-file','下载原件','download',f.id))).join('')+
        '<div id="original">'+(sub.text?'<p class="preserve">'+esc(sub.text)+'</p>':'')+'</div>',
        (pins?button('toggle-marks','隐藏标记','','text'):'')+(sub.files.some(isVisual)?button('zoom','放大 / 还原','search','text'):''),'viewer')}
      ${panel('逐题复核',j.items.map((q,i)=>markRow(q,i,sub.marks[q.id])).join('')+
        area('comment','教师总评',sub.note,'rows="3"'),badge(B.status(j,sub))+
        (!done?button('grade-one','AI 批改','sparkles','outline',val):''),'mark-list')}</div>
      <div class="commit"><strong id="score-total">已评 ${B.total(j,sub)} / ${B.full(j)} 分</strong><div class="actions">
        ${button('save-review','暂存评分')}${button('confirm-review','确认复核','check','primary')}${button('confirm-review','确认并下一份','next','outline','next')}</div></div>`;
  };
  actions.zoom=()=>$('#original').classList.toggle('zoom');
  inputs.push(el=>{
    const row=el.closest('[data-mark]');
    if(!row&&el.name!=='comment')return;
    setDirty();
    if(!row)return;
    const j=job(), q=j.items[row.dataset.mark];
    row.dataset.edited='1';
    if(el.name==='answer'){
      const m=B.mark(q,el.value);
      $('[name=score]',row).value=m.score??'';
      $('[name=note]',row).value=m.note;
    }
    const pin=$$('.grade-pin').find(b=>b.dataset.val===row.dataset.mark);
    if(pin)showScore(pin,$('[name=score]',row).value===''?null:Number($('[name=score]',row).value),q.max);
    $('#score-total').textContent='已评 '+B.sum($$('.mark [name=score]').map(x=>Number(x.value)))+' / '+B.full(j)+' 分';
  });
  actions['grade-one']=async val=>{
    if(ctx.dirty)throw Error('请先暂存已修改的评分。');
    const cfg=AI.config(), [jid,sid]=val.split('/');
    if(!cfg.key)return dialog('连接批改模型',hint('请先设置支持图片的模型和本次会话密钥。保存后可从智能批改返回。',link('settings','去设置','settings','primary')));
    AI.validate(cfg);
    if(!confirm('将此份答卷、题目和评分标准发送给 '+new URL(cfg.endpoint).host+'。请确认已遮挡个人信息。'))return;
    const msg=await process(jid,[sid],'ai');render();notify(msg);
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
    if(!B.ready(j))throw Error('请先完善评分标准。');
    if(!final&&B.reviewed(j,sub)&&!confirm('暂存将撤回复核，成绩暂时移出报告。继续吗？'))return;
    for(const row of $$('.mark')){
      const q=j.items[row.dataset.mark], score=$('[name=score]',row);
      if(!score.checkValidity()){score.reportValidity();return;}
      if(row.dataset.edited){
        const m=B.mark(q,$('[name=answer]',row).value,'教师');
        m.score=score.value===''?null:Number(score.value);
        m.note=$('[name=note]',row).value.trim();
        if(sub.marks[q.id]?.position)m.position=sub.marks[q.id].position;
        sub.marks[q.id]=m;
      }
      if(final&&!B.hasScore(q,sub.marks[q.id])){
        row.scrollIntoView({block:'center'});
        throw Error('请完成第 '+(Number(row.dataset.mark)+1)+' 题的评分。');
      }
    }
    sub.note=$('[name=comment]').value.trim();
    sub.reviewedAt=final?B.now():'';
    if(final)sub.error='';
    await editJob(j.id,target=>{target.subs[sid]=sub;});
    setDirty(false);
    if(next)return nextReview(j.id,sid);
    if(final)go('job/'+j.id);else render();
    notify(final?'复核完成，已更新作业分析和成长报告。':'评分已暂存。');
  }
  actions['save-review']=()=>saveReview(false);
  actions['confirm-review']=val=>saveReview(true,val==='next');
};
