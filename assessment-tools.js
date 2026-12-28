/* 工作台工具：模型设置、备份、跨班检索与可复用试题。 */
window.BioTools=function(ctx){
  'use strict';
  const B=BioBook,AI=BioAI,Store=BioStore,Memory=window.BioMemory;
  const {$,$$,esc,button,link,field,select,check,search,option,tag,head,panel,empty,hint,chips,download}=BioUI;
  const {actions,views,inputs,dialog,close,go,notify,render,save,run,matches,setDirty}=ctx;
  actions['ai-settings']=()=>go('settings');
  function memoryPanel(){
    if(!Memory)return '';
    const fb=Memory.ensure(ctx.book),r=Memory.review(ctx.book);
    const labels={answer:'作答识别',score:'评分',note:'评语',position:'标记位置',comment:'总评',accept:'确认无误'};
    const rows=(r.recent||[]).slice(0,6).map(ex=>`<li><span>${esc(ex.label||ex.topic||'历史题目')} · ${(ex.types||[]).map(t=>labels[t]||t).join('、')||'复核确认'}</span>${button('memory-mute',ex.muted?'恢复':'停用','','text',ex.id)}</li>`).join('');
    return panel('纠错记忆与定位',`<p>${fb.enabled?'已开启':'已关闭'} · 已记录 ${r.corrected} 次纠错、${r.accepted} 次无误确认，位置校准样本 ${r.position.n} 个。</p>
      <div class="actions">${button('memory-toggle',fb.enabled?'暂停记忆':'开启记忆','history','outline')}${button('memory-export','导出脱敏记忆','download','outline')}${button('memory-clear','清除记忆','trash','text')}</div>
      ${rows?`<ul class="memory-list">${rows}</ul>`:''}
      <p class="hint">开启后，教师在“确认复核”时修正的作答、分数、评语和标记位置会脱敏保存在本机并随备份；之后 AI 批改同题、同知识点或同题型时会参考这些历史校准，不额外增加请求，也不会上传记忆库。标记位置样本充足时会校正 AI 的固定偏移，教师手动拖过的标记不会被覆盖。</p>`);
  }
  views.settings=()=>{
    const c=AI.config();
    ctx.mounted=()=>{$('#ai [name=key]').value=c.key;};
    return head('工作台设置','模型连接保存在当前浏览器，关闭后再次打开仍可继续使用。')+
      `<div class="settings-grid">${panel('AI 批改模型',`<form id="ai" autocomplete="off">
        <div class="actions">${button('zk-preset','中科云星 · DeepSeek 1214','sparkles','outline')}${button('load-models','读取可用模型','layers')}${button('check-setup','一键自检','check','outline')}</div>
        <div id="model-list" hidden></div>
        ${field('endpoint','接口地址',c.endpoint,'type="url" placeholder="https://api.openai.com/v1"')}
        ${select('api','兼容协议',option('chat','Chat Completions',c.api)+option('responses','Responses',c.api))}
        ${field('model','模型 ID（不要填密钥名称）',c.model,'placeholder="填写服务商提供的视觉模型 ID"')}
        ${field('key','API Key（保存在本机浏览器）','','type="password" autocomplete="off" placeholder="请使用受限密钥或自管网关"')}
        <strong>批改关注点</strong><div class="actions">${AI.dimensions.map(d=>check('dims',d,c.dims.includes(d),'value="'+d+'"')).join('')}</div>
        ${check('auto','自动批改：上传后自动调用模型初评（无需逐份确认）',c.auto)}
        ${hint('开启后会发送试题、评分标准、学生作答及原卷影像。请先确认授权并遮挡个人信息，教师复核后才计入报告。','','warn')}
        <div class="actions">${button('test-ai','测试连接','sparkles')}${button('test-grade','样题批改','pen')}${button('test-vision','图片测试','scan')}${button('save-ai','保存设置','check','primary')}${button('forget','清除密钥','','text')}</div><div id="ai-result" role="status" hidden></div></form>`,
        tag(c.auto?'自动批改已开启':c.key?'手动调用':'仅本机',c.auto?'green':'gray'))}
      <div class="stack">${memoryPanel()}${panel('连接说明',`<p>填写兼容服务的版本地址或完整端点。浏览器直接请求接口，服务需允许跨域访问。仅本机服务可使用 HTTP。</p>
        <p>中科云星请先填密钥，读取当前分组的模型 ID。DeepSeek 1214 分组使用 Chat Completions。测试连接只发文字，样题批改只发虚拟题目与作答，图片测试只发随机数字图。手写试卷需要通过图片识别，多页试卷会自动分批提取与批改，不再限制页数。选择题按参考答案计分，解答题允许部分得分。</p>
        <p>接口地址、模型名、关注点和密钥只保存在当前浏览器本机，不会上传到网站仓库，也不随备份导出。关闭浏览器后无需重新填写；换设备时在该设备重新填写即可。请勿在公共设备填写长期密钥，可随时点击「清除密钥」。</p>`)}
      ${panel('本机数据与备份',`<p>${ctx.book.classes.length} 个班级 · ${ctx.book.jobs.length} 份作业 · ${Store.filesOf(ctx.book).length} 份原件</p>
        <p>数据只保存在当前网站和浏览器，清理网站数据前请备份。备份包含名单、原件和成绩，请妥善保管。</p>
        <div class="actions">${button('backup','下载备份','download','outline')}<label class="btn">恢复备份<input id="restore" type="file" hidden accept=".bioatlas"></label></div>`)}
      </div></div>`;
  };
  function settings(){
    const d=new FormData($('#ai'));
    return {model:d.get('model').trim(),endpoint:d.get('endpoint').trim(),api:d.get('api'),key:d.get('key').trim(),dims:d.getAll('dims'),auto:d.has('auto')};
  }
  inputs.push(el=>{
    if(el.closest('#plan-form')){blueprint=null;$('#blueprint').replaceChildren();}
    if(el.closest('#ai')){
      setDirty();
      $('#ai-result').hidden=true;
      if(['endpoint','key'].includes(el.name))$('#model-list').hidden=true;
      if(el.name==='endpoint'){
        $('#ai [name=key]').value='';
        $('#ai [name=auto]').checked=false;
      }
    }
    if(el.id==='lookup')$('#found').innerHTML=results(el.value);
  });
  actions['save-ai']=()=>{
    const c=settings();
    if(!c.dims.length)throw Error('请至少选择一项批改关注点。');
    AI.save(c);setDirty(false);render();notify('设置已保存。');
  };
  actions.forget=()=>{
    AI.save({...AI.config(),key:'',auto:false});setDirty(false);render();notify('密钥已清除，当前浏览器不再保存该密钥。');
  };
  actions['memory-toggle']=async()=>{
    if(!Memory)return;
    await save(b=>{Memory.setEnabled(b,!Memory.ensure(b).enabled);});
    render();notify(Memory.ensure(ctx.book).enabled?'已开启纠错记忆，下次确认复核后开始积累。':'已暂停纠错记忆，不再记录或参考历史校准。');
  };
  actions['memory-clear']=async()=>{
    if(!Memory||!confirm('清除本机保存的全部纠错记忆？成绩和答卷不受影响，但已积累的纠错校准不可恢复。'))return;
    await save(b=>{Memory.clear(b);});
    render();notify('纠错记忆已清除。');
  };
  actions['memory-export']=()=>{
    if(!Memory)return;
    download('BIoatlas-纠错记忆-'+B.day()+'.json',new Blob([JSON.stringify(Memory.exportData(ctx.book),null,2)],{type:'application/json'}));
    notify('已导出脱敏记忆。');
  };
  actions['memory-mute']=async id=>{
    if(!Memory||!id)return;
    await save(b=>{Memory.mutes(b,id);});
    render();notify('已更新这条纠错记忆。');
  };
  function chooseModel(id){
    $('#ai [name=model]').value=id;
    if(AI.isZK(settings())&&/^deepseek/i.test(id))$('#ai [name=api]').value='chat';
    setDirty();
    $('#ai-result').hidden=true;
  }
  actions['zk-preset']=()=>{
    const form=$('#ai'),endpoint='https://www.zhongkeyunx.com/v1';
    if(!/^https:\/\/www\.zhongkeyunx\.com(?:\/|$)/i.test(settings().endpoint)){
      form.elements.key.value='';form.elements.auto.checked=false;
    }
    form.elements.endpoint.value=endpoint;
    $('#model-list').hidden=true;
    chooseModel('deepseek-v4.1-flash-1214');
    notify('已填入 1214 分组配置，请测试后保存。');
  };
  function feedback(message,error=false){
    const node=$('#ai-result');node.hidden=false;node.className='notice'+(error?' warn':'');node.textContent=message;
    node.scrollIntoView({block:'nearest'});
  }
  actions['load-models']=async()=>{
    const c=settings();
    try{
      const ids=await run('读取当前密钥可用的模型',signal=>AI.models(c,signal));
      const box=$('#model-list');box.hidden=false;
      box.innerHTML=select('available','可用模型 · '+ids.length+' 个',option('','请选择模型')+ids.map(id=>option(id,id,c.model)).join(''));
      $('select',box).onchange=e=>{if(e.target.value)chooseModel(e.target.value);};
      if(ids.length===1)chooseModel(ids[0]);
      feedback(ids.length===1?'已选中 '+ids[0]+'，请测试并保存。':'请在上方选择模型，测试成功后保存。');
    }catch(e){feedback(e instanceof TypeError?'无法读取模型列表，请检查网络和跨域设置，或手动输入模型 ID。':e.message,true);}
  };
  async function probe(vision){
    const c=settings();
    try{
      AI.validate(c);
      await run(vision?'识别随机数字样图':'测试模型连接',signal=>(vision?AI.testVision:AI.test)(c,signal));
      feedback((vision?'图片识别通过':'文字连接成功')+' · '+c.model+' · '+(c.api==='responses'?'Responses':'Chat Completions')+'。修改后请保存设置。');
    }catch(e){feedback(e.message,true);}
  }
  actions['test-ai']=()=>probe(false);
  async function sampleGrade(c,signal){
    const q=B.question({kind:'text',prompt:'植物细胞中进行光合作用的主要细胞器是什么？',ref:'叶绿体',max:2});
    const sub=B.submission('1. 叶绿体');
    await AI.grade(c,{items:[q]},sub,signal);
    return sub.marks[q.id];
  }
  actions['test-grade']=async()=>{
    const c=settings();
    try{
      AI.validate(c);
      const mark=await run('批改虚拟样题',signal=>sampleGrade(c,signal));
      feedback('样题批改 · '+c.model+' · 作答「叶绿体」 · 得分 '+mark.score+'/2（预期 2 分） '+mark.note,mark.score!==2);
    }catch(e){feedback(e.message,true);}
  };
  actions['check-setup']=async()=>{
    const c=settings(),result=[];
    let warn=false;
    if(!confirm('将依次测试文字连接、虚拟样题评分和随机数字图，共 3 次模型调用，可能产生费用。不会发送学生答卷。继续吗？'))return;
    try{
      AI.validate(c);
      await run('检查模型能力',async(signal,progress)=>{
        progress('1 / 3　文字连接');
        await AI.test(c,signal);
        result.push('文字连接成功');
        for(const [label,fn] of [['样题评分',sampleGrade],['图片识别',AI.testVision]]){
          if(signal.aborted)throw Error('已停止');
          progress((result.length+1)+' / 3　'+label);
          try{
            const mark=await fn(c,signal);
            if(mark&&mark.score!==2)warn=true;
            result.push(label+(mark?' '+mark.score+'/2（预期 2 分）':'通过'));
          }catch(e){
            if(signal.aborted)throw Error('已停止');
            warn=true;result.push(label+'失败，'+e.message);
          }
        }
      });
    }catch(e){warn=true;result.push(e.message);}
    feedback(c.model+' · '+result.join(' ｜ ')+(warn?'':'。如修改了配置，请保存设置。'),warn);
  };
  actions['test-vision']=()=>probe(true);
  actions.backup=async()=>download('BIoatlas-'+B.day()+'.bioatlas',await run('正在打包原件',()=>Store.backup(ctx.book),false));
  ctx.changes.push(async el=>{
    if(el.id!=='restore'||!el.files.length)return;
    const file=el.files[0];el.value='';
    const {book,values}=await run('正在校验备份',()=>Store.unpack(file),false);
    if(!confirm('恢复 '+book.classes.length+' 个班级、'+book.jobs.length+' 份作业，将替换当前全部本机教学数据，确定继续吗？'))return;
    await save(b=>{delete b.draft;Object.assign(b,book);},values);
    setDirty(false);go('home');notify('备份已恢复。');
  });
  function results(q){
    const rows=[];
    const add=(title,desc,href)=>{
      if(matches(title+' '+desc,q))rows.push(`<a class="task" href="#/${href}"><div><b>${esc(title)}</b><small>${esc(desc)}</small></div>${BioUI.icon('next')}</a>`);
    };
    ctx.book.jobs.forEach(j=>add(j.title,'作业 · '+(ctx.group(j.cid)?.name||'未关联班级'),'job/'+j.id));
    for(const g of ctx.book.classes){
      add(g.name,'班级 · '+g.grade,'class/'+g.id);
      g.students.forEach(s=>add(s.name+'　'+s.number,g.name+' · 成长报告','growth/'+g.id+'/'+s.id));
    }
    return rows.slice(0,40).join('')||empty('search','暂无匹配记录');
  }
  actions.search=()=>dialog('搜索工作台',search('班级、作业、姓名或学号','lookup')+'<div id="found">'+results('')+'</div>');
  actions.sheet=id=>{
    const j=ctx.job(id);
    dialog('标准答题卡',hint('固定版式为前 25 道单选和 6 道非选择题。仅前 25 个填涂区支持本机识别，请按原比例打印。')+
      '<canvas id="sheet"></canvas>','',null,{extra:button('save-sheet','下载图片','download')+button('print-sheet','打印答题卡','printer','primary')});
    BioSheet.draw($('#sheet'),j?.title);
  };
  actions['save-sheet']=()=>$('#sheet').toBlob(blob=>download('标准答题卡.png',blob));
  actions['print-sheet']=()=>{
    const root=$('#print-root'), canvas=$('#sheet');
    const copy=document.createElement('canvas');copy.width=canvas.width;copy.height=canvas.height;
    copy.getContext('2d').drawImage(canvas,0,0);root.replaceChildren(copy);
    close();window.print();root.replaceChildren();
  };
  const samples=[
    ['细胞结构','控制细胞物质进出的结构是？ A. 细胞壁　B. 细胞膜　C. 细胞核　D. 液泡','B'],
    ['光合作用','绿色植物光合作用释放的气体是？ A. 氧气　B. 氮气　C. 氢气　D. 二氧化碳','A'],
    ['植物的吸收','根尖吸收水分的主要部位是什么？为什么？','成熟区。大量根毛增大了吸收面积。','成熟区、根毛、吸收面积'],
    ['细胞结构','遗传物质主要储存在哪个细胞结构中？','细胞核','细胞核'],
    ['质量换算','8000 千克减去 7 吨等于多少吨？','1 吨'],
    ['质量比较','5600 千克与 5 吨相比，哪个更重？写出换算过程。','5 吨等于 5000 千克，5600 千克更重。']
  ].map(([topic,prompt,ref,criteria=''])=>B.question({topic,prompt,ref,criteria,kind:ref.length===1?'choice':'text',max:ref.length===1?2:3}));
  const legacy=BioSheet.sampleItems().map((q,i)=>B.question({...q,prompt:'湖南生物样卷第 '+(i+1)+' 题 · '+q.topic+'（见原卷）'}));
  ctx.bank=()=>{
    const items=[...samples,...ctx.book.jobs.flatMap(j=>j.items).filter(q=>q.prompt),...legacy];
    return [...new Map(items.map(q=>[JSON.stringify([q.prompt,q.ref,q.max,q.criteria]),q])).values()];
  };
  ctx.bankList=q=>{
    const items=ctx.bank().map((v,i)=>({...v,i})).filter(v=>{const kind=B.kindOf(v);const byKind=ctx.filter==='all'||(ctx.filter==='text'?!B.isObjective(v)&&kind!=='fill':kind===ctx.filter);return byKind&&matches(v.topic+' '+v.prompt,q);});
    return items.length?`<div class="cards">${items.map(v=>`<section class="panel bank-item">
      <div class="split">${tag(v.topic||'未标注','green')}<small>${B.kindLabel(v)} · ${v.max} 分</small></div>
      <h3>${esc(v.prompt)}</h3><p>参考答案　${esc(v.ref||v.criteria)}</p>${button('use-q','用这道题新建作业','plus','text',v.i)}</section>`).join('')}</div>`:empty('search','暂无匹配题目');
  };
  views.bank=()=>ctx.examNav()+head('题库','从已有作业与示例中选题。新建作业时可一次选多题。',button('sample','载入湖南样卷评分标准','file')+button('new-job','新建作业','plus','primary'))+
    '<div class="toolbar">'+chips([['all','全部'],['choice','单选'],['multi','多选'],['judge','判断'],['fill','填空'],['text','主观题']],ctx.filter)+search('搜索题目或知识点')+'</div><div id="filtered">'+ctx.bankList('')+'</div>';
  actions.sample=()=>ctx.start(legacy,'湖南生物样卷');
  actions['use-q']=i=>ctx.start([ctx.bank()[i]],ctx.bank()[i].topic+' · 练习');
  let focusTopic='', blueprint;
  actions.plan=topic=>{
    focusTopic=topic;
    go('blueprint');
  };
  views.blueprint=()=>{
    const source=BioUI.updated(ctx.book.jobs).find(j=>B.results(j).length);
    const weakest=source&&B.topics(B.stats(source).questions).find(t=>t.rate<100&&t.name!=='未标注知识点');
    const topic=focusTopic||weakest?.name||'';
    focusTopic='';
    blueprint=null;
    return head('命题设计','从薄弱知识点规划巩固练习，核对题目和答案后可直接创建作业。')+
      panel('命题任务单',`<form id="plan-form">
        <div class="basic">${field('topic','知识点',topic,'placeholder="例如 细胞的结构" required maxlength="100"')}
          ${select('grade','年级',['七年级','八年级','九年级','高中','其他'].map(g=>option(g,g)).join(''))}
          ${field('count','题量',5,'type="number" min="1" max="10" required')}
          ${select('level','难度',option('基础巩固','基础巩固')+option('综合提升','综合提升')+option('拓展探究','拓展探究'))}</div>
        <div class="toolbar">${['湖南情境','数据图表','实验探究','评分量规'].map(t=>check('requirements',t,true,'value="'+t+'"')).join('')}
          ${button('generate-plan','生成命题蓝图','sparkles','primary')}</div></form>`)+
      '<div id="blueprint">'+empty('pen','填写任务单，生成练习计划','命题蓝图会列出题型、素材、能力层级和分值建议。')+'</div>';
  };
  actions['generate-plan']=()=>{
    const form=$('#plan-form');
    if(!form.reportValidity())return;
    const d=new FormData(form), topic=d.get('topic').trim(), level=d.get('level'), grade=d.get('grade'), count=Number(d.get('count'));
    if(!topic)throw Error('请输入知识点。');
    const reqs=d.getAll('requirements');
    const contexts=reqs.includes('湖南情境')?['洞庭湖湿地监测','湘江流域生态调查','张家界植物群落','稻鱼共生农田']:['校园观察','生活实例','课堂实验','野外调查'];
    const types=['单选题','单选题',reqs.includes('数据图表')?'数据分析':'简答题',reqs.includes('实验探究')?'实验探究':'情境分析','综合应用'];
    const rows=Array.from({length:count},(_,i)=>{
      const type=types[i%types.length], choice=type==='单选题';
      return {n:i+1,type,kind:choice?'choice':'text',topic,max:choice?2:6,scene:contexts[i%4],ability:['概念理解','证据解释','探究迁移'][i%3],
        difficulty:['基础','中档','较难'][Math.min(2,Math.floor(i/count*2)+Number(level==='拓展探究')+Number(level==='综合提升'&&i/count>.7))]};
    });
    blueprint={topic,grade,level,reqs,rows};
    $('#blueprint').innerHTML=panel(topic+' · '+grade+' · '+level,
      BioUI.table(['题号','题型','建议情境','能力','难度','分值'],rows.map(r=>BioUI.td([r.n,r.type,r.scene,r.ability,r.difficulty,r.max])).join(''))+
      hint('转为草稿后请补充真实题干、选项与答案。'+(reqs.includes('评分量规')?'解答题请分条写明得分要点。':'')),
      button('export-plan','导出蓝图','download')+button('plan-job','转为备题草稿','arrow','primary'));
  };
  actions['export-plan']=()=>download(blueprint.topic+'-命题蓝图.json',JSON.stringify(blueprint,null,2));
  actions['plan-job']=()=>ctx.start(blueprint.rows.map(({kind,topic,max,scene,ability,difficulty,type})=>
    B.question({kind,topic,max,guide:[type,scene,ability,difficulty].join(' · ')})),blueprint.topic+' · 巩固练习');
  const faq=[
    ['如何新建班级？','在班级管理中新建班级，粘贴学号与姓名两列。也可稍后导入 XLSX、CSV 或 TXT 文件。同名学生需要不同学号。','classes'],
    ['如何提前准备评分标准？','可上传 DOCX、XLSX、TXT 或 CSV，按「1. A」的格式每行写一道答案，点击「预览并填入答案」核对。含图片的试题请转成 PDF。题库可复用历次作业。草稿可在我的作业中继续。','design'],
    ['如何连接 AI？','设置兼容接口、模型和密钥，测试连接后保存。识别照片请使用视觉模型。开启自动批改后，提交时会发送内容给指定服务。','settings'],
    ['怎样批量收卷？','在作业内选择批量上传，用学号或学号_姓名命名文件。多页可分配给同一人。不确定的文件需手动指定。上传后可继续收卷，后台最多同时处理两份。切换工作台栏目不会中断，关闭或刷新标签页会停止队列，已保存的原件可以重新批改。','jobs'],
    ['如何复核和订正？','在智能批改中打开答卷，核对原件、改分并确认。自动评分只作建议，未确认的成绩不会计入统计。','grading'],
    ['怎样导出报告？','进入作业分析或个人成长报告后可导出成绩，或打印并另存为 PDF。报告仅包含教师确认过的成绩。','analysis']
  ];
  ctx.helpList=q=>faq.filter(r=>matches(r.join(' '),q)).map(([title,body,path])=>panel(title,'<p>'+body+'</p>',link(path,'前往','arrow','text'))).join('')||empty('search','暂无匹配说明');
  views.help=()=>head('使用帮助','从第一次建班到导出成绩。',search('查找操作说明'))+'<div id="filtered" class="grid-2">'+ctx.helpList('')+'</div>';
};
