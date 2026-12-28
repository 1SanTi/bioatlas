/* BIoatlas · 教师工作台。路由只记录随机 ID，便于刷新、前进和后退。 */
(function (B, Store, U, Reports) {
  'use strict';
  const {$,$$,esc,icon,button,tool,link,field,area,select,check,search,option,tag,tile,head,caption,panel,empty,hint,
    table,td,meter,pct,number,date,person,classOptions,statusMap,badge,metrics,jobStatus,updated,jobRow,jobEvalTag,jobEvalShort,chips,csv} = U;
  const app = $('#app'), modal = $('#modal'), busy = $('#busy');
  const actions = Object.create(null), views = Object.create(null), switches = Object.create(null);
  const inputs = [], changes = [];
  let book, route = [], path = '', dirty = false, modalDirty = false, modalSubmit, modalCleanup;
  let toastTimer, filter = 'all', saving = 0, working = false, controller, openGrading = '';
  let writes=Promise.resolve();
  const group = id => B.findClass(book,id);
  const job = (id=route[1]) => B.findJob(book,id);
  const student = (j,sid) => group(j.cid)?.students.find(s=>s.id===sid);
  /* 学号自动顺延：在班学生按顺序编为 001、002…，已移出学生排在后面，避免移出后出现空号。 */
  function compactNumbers(g) {
    const all = g.students;
    if (!all.length || all.some(s=>!/^\d+$/.test(String(s.number ?? '')))) return false;
    const active = all.filter(s=>!s.inactive), inactive = all.filter(s=>s.inactive);
    const ordered = [...active, ...inactive];
    let changed = false;
    ordered.forEach((s,i)=>{
      const no = String(i+1).padStart(3,'0');
      if (s.number !== no) { s.number = no; changed = true; }
    });
    return changed;
  }
  function needsNumberCompact(g) {
    const all = g.students;
    if (!all.length || all.some(s=>!/^\d+$/.test(String(s.number ?? '')))) return false;
    const active = all.filter(s=>!s.inactive), inactive = all.filter(s=>s.inactive);
    if (!inactive.length || !active.length) return false;
    const nums = active.map(s=>Number(s.number)).sort((a,b)=>a-b);
    return nums[0] !== 1 || nums.some((n,i)=>n !== i+1);
  }
  const names = {home:'首页',classes:'班级管理',class:'学生名单',jobs:'我的作业',job:'作业详情',review:'批改答卷',
    grading:'智能批改',analysis:'学情分析',growth:'成长报告',bank:'题库',papers:'考试中心选题',blueprint:'命题设计',design:'新建作业',settings:'工作台设置',help:'使用帮助'};
  function notify(message, error=false) {
    const node = $('#toast');
    clearTimeout(toastTimer);
    node.textContent = message;
    node.className = error ? 'visible error' : 'visible';
    if (node.showPopover && !node.matches(':popover-open')) node.showPopover();
    toastTimer = setTimeout(()=>{
      node.className = '';
      if (node.hidePopover && node.matches(':popover-open')) node.hidePopover();
    },error ? 6200 : 3400);
  }
  function fail(e) {
    const text = e?.message || '操作未完成，请重试。';
    if (modal.open) {
      const feedback = $('#modal-error');
      feedback.hidden = false;
      feedback.textContent = text;
      feedback.scrollIntoView({block:'nearest'});
    } else notify(text,true);
  }
  async function save(edit,blobs) {
    // 前台表单和后台批改共享同一条写入队列。每次事务都从最新提交的版本开始。
    saving++;
    const write=writes.then(async()=>{book=await Store.change(book,edit,blobs);});
    writes=write.catch(()=>{});
    try { await write; }
    finally { saving--; }
  }
  const editJob = (id,edit,blobs) => save(b=>{
    const j = B.findJob(b,id);
    if (!j) throw Error('找不到该作业。');
    edit(j,b);
    j.updated = B.now();
  },blobs);
  function close() {
    window.BioUI?.closePop?.();
    modalDirty = false;
    modalCleanup?.();
    modalCleanup = modalSubmit = null;
    modal.close();
    modal.replaceChildren();
  }
  function discard() {
    return (!modalDirty && !dirty) || confirm('还有未保存的更改，确定放弃吗？');
  }
  function dialog(title,body,label,submit,options={}) {
    if (modal.open) close();
    modalSubmit = submit;
    modalCleanup = options.cleanup;
    modal.className = options.wide || '';
    modal.innerHTML = `<form id="modal-form">
      <div class="modal-head"><h2 id="modal-title">${esc(title)}</h2>${tool('close','关闭','close')}</div>
      <div class="modal-content">${body}<div role="alert" id="modal-error" hidden></div></div>
      <div class="modal-foot">${options.extra || ''}<span class="spacer"></span>
        ${button('close',label?'取消':'关闭')}${label?`<button type="submit" class="btn primary">${esc(label)}</button>`:''}
      </div></form>`;
    modal.showModal();
    const initial = $('[autofocus]',modal) || $('input:not([type=file]):not([data-custom]),textarea:not([data-custom]),.select-trigger,.date-trigger',modal);
    if (initial) initial.focus({preventScroll:true});
  }
  async function run(title,handler,cancellable=true) {
    if (working) throw Error('请等待当前操作完成。');
    working = true;
    controller = new AbortController();
    $('#busy-title').textContent = title;
    $('#busy-text').textContent = '';
    $('#cancel-busy').hidden = !cancellable;
    busy.showModal();
    try { return await handler(controller.signal, message => { $('#busy-text').textContent = message; }); }
    finally { busy.close(); controller = null; working = false; }
  }
  const setDirty = (value=true) => { dirty = value; };
  const setModalDirty = (value=true) => { modalDirty = value; };
  function menu(on) {
    document.body.classList.toggle('nav-open',on);
    $('#mask').hidden = !on;
    $('.menu').setAttribute('aria-expanded',String(on));
  }
  function nav() {
    const [page] = route;
    const current = ({class:'classes',job:'jobs',review:'grading',design:'jobs',papers:'bank'})[page] || page;
    const pending = book.jobs.filter(j=>!j.archived).reduce((n,j)=>n+B.counts(j).review,0);
    const sections = [
      ['', [['home','home'],['classes','users'],['jobs','file'],['grading','check']]],
      ['教学分析',[['analysis','chart'],['growth','growth']]],
      ['教学工具',[['bank','book'],['blueprint','pen'],['help','help']]]
    ];
    $('#nav').innerHTML = sections.map(([name,links])=>`<div class="nav-group">${name?`<small>${name}</small>`:''}
      ${links.map(([key,ic])=>`<a href="#/${key}"${current===key?' aria-current="page"':''}>${icon(ic)}${names[key]}
        ${key==='grading'&&pending?`<b class="nav-count">${pending}</b>`:''}</a>`).join('')}</div>`).join('');
    $('.side-foot a').classList.toggle('current',current==='settings');
    const back = page==='class' ? ['classes','班级管理'] : page==='job' ? ['jobs','我的作业'] : page==='review' ? ['job/'+route[1],'作业详情'] : null;
    $('#crumb').innerHTML = `<a href="#/home">教师工作台</a>${icon('next')}${back?`<a href="#/${esc(back[0])}">${back[1]}</a>${icon('next')}`:''}<strong>${names[page]}</strong>`;
    document.title = (job()?.title || names[page]) + ' · 教师工作台 — BIoatlas';
  }
  function render(reset=false) {
    nav();
    app.dataset.page=route[0];
    const view = views[route[0]];
    app.innerHTML = view?.() || empty('folder','没有找到这条记录','记录可能已被移除。',link('home','返回首页','','primary'));
    if (reset) { window.scrollTo(0,0); app.focus({preventScroll:true}); }
    if (location.hash==='#app') app.focus();
    context.mounted?.();
    context.mounted = null;
  }
  function go(next,replace=false) {
    if ((dirty || modalDirty) && !discard()) {
      history.replaceState(null,'','#/'+path);
      return;
    }
    dirty = false;
    window.BioUI?.closePop?.();
    if (modal.open) close();
    menu(false);
    const parts = next.split('/').slice(0,4);
    if (!Object.hasOwn(names,parts[0]) || !parts.every(p=>/^[\w\u4e00-\u9fa5-]*$/.test(p))) parts.splice(0,parts.length,'home');
    route = parts;
    path = parts.join('/');
    if (location.hash!=='#/'+path) history[replace?'replaceState':'pushState'](null,'','#/'+path);
    filter = route[0]==='grading'&&route[1]==='review'?'review':'all';
    render(true);
  }
  function matches(text, needle) { return B.norm(text).includes(B.norm(needle)); }
  function noJobs() {
    return empty('folder','还没有作业','选择班级，录入题目、答案与分值后开始收卷。',button('new-job','新建作业','plus','primary'));
  }
  function todo(j) {
    const c = B.counts(j);
    if (!j.cid || !c.all) return ['添加学生','users','blue','job/'+j.id];
    if (!B.ready(j)) return ['补充答案','pen','gold','job/'+j.id+'/questions'];
    if (c.grade) return [c.grade+' 份待批改','sparkles','blue','job/'+j.id];
    if (c.review) return [c.review+' 份待复核','check','gold','job/'+j.id];
    if (c.missing) return [c.missing+' 人未提交','upload','green','job/'+j.id];
    return null;
  }

  views.home = () => {
    const jobs = updated(book.jobs.filter(j=>!j.archived));
    const date = new Date(), h = date.getHours();
    const greet = h<5 || h>=18?'晚上好':h<11?'上午好':h<14?'中午好':'下午好';
    const label = date.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'});
    const n = book.classes.reduce((sum,g)=>sum+B.active(g).length,0);
    const sum = key => jobs.reduce((a,j)=>a+B.counts(j)[key],0);
    const tasks = jobs.map(j=>[j,todo(j)]).filter(([,t])=>t);
    const count = jobs.length, review = sum('review');
    const text = !count ? (book.draft?'上次的备题草稿已保存，可继续核对题目和答案。':n?'名单已就绪，备好题目和答案就可以收卷了。':'创建班级，备好题目与答案，就可以按名单收卷了。') : review ? `有 ${review} 份答卷待复核，确认后将更新学情报告。` :
      tasks.length ? `有 ${tasks.length} 份作业正在进行，可从下方继续处理。` : '当前作业已全部复核，可以查看班级学情了。';
    const primary=review?link('grading/review','去复核 '+review+' 份答卷','check','primary'):
      book.draft?button('new-job','继续备题','pen','primary'):
      book.classes.length?button('new-job','新建作业','plus','primary'):button('new-class','新建班级','plus','primary');
    const secondary=review||(!book.classes.length&&!book.draft)?button('new-job',book.draft?'继续备题':'新建作业','file'):button('new-class','新建班级','users');
    const welcome = `<section class="welcome">
      <div class="greeting"><div class="today">${icon('date')}${esc(label)}</div><h1>${greet}，老师</h1><p>${esc(text)}</p>
      <div class="actions">${primary}${secondary}</div></div>
      ${metrics([['我的班级',book.classes.length,'users','green','classes'],['在班学生',n,'user','blue','classes'],
        ['进行中作业',tasks.length,'file','purple','jobs'],['已交答卷',sum('sent'),'upload','teal','grading'],
        ['待复核',review,'clock','gold','grading/review']])}</section>`;
    const recent = panel('最近作业',count?`<div class="job-list">${jobs.slice(0,5).map(j=>jobRow(book,j)).join('')}</div>`:
      `<div class="first-job"><div class="empty-art" aria-hidden="true">${icon('file')}${icon('leaf')}</div><h3>还没有作业</h3>
        <p>建好作业后，可以按学生上传答卷，也可以一次导入全班。</p>
        ${button('new-job',book.draft?'继续备题':'创建第一份作业','plus','outline')}</div>`,link('jobs','全部作业','next','text chevron'));
    const todoList = tasks.length?`<div class="tasks">${tasks.slice(0,4).map(([j,[label,ic,tone,href]])=>
      `<a href="#/${href}" class="task">${tile(ic,tone)}<div><b>${esc(j.title)}</b><small>${esc(label)}</small></div>${icon('next')}</a>`).join('')}</div>`:count?
      empty('check','暂无待办','所有进行中的答卷都已复核。'):
      `<div class="guide-list">${[['建立班级','导入学号与姓名','new-class'],['录入题目与答案','分值可选，考试或练习模式创建','new-job'],['收卷与 AI 批改','配置模型，上传后自动初评','ai-settings']].map(([name,desc,action],i)=>
        `<button data-do="${action}"><span class="rank">${i+1}</span><span><b>${name}</b><small>${desc}</small></span>${icon('next')}</button>`).join('')}</div>`;
    const tools = `<div class="quick">
      ${button('choose-import','导入名单','users')}${link('papers','题库选题','book')}${button('sheet','标准答题卡','scan')}
      ${button('choose-upload','批量上传','upload')}${link('grading','批改记录','check')}${link('settings',BioAI.config().auto?'AI 自动批改中':'AI 批改设置','sparkles')}</div>`;
    const reports = jobs.filter(j=>B.results(j).length).slice(0,4);
    const summaries = reports.length ? panel('作业学情',`<div class="tasks">${reports.map(j=>{
      const s = B.stats(j);
      return `<a class="task" href="#/job/${j.id}/analysis">${tile('chart')}<div><b>${esc(j.title)}</b><small>${esc(group(j.cid)?.name)} · ${s.ids.length} 人已复核</small></div>
        <div class="align-right"><b>${pct(B.rate(s.avg,s.max))}</b><small>${B.scored(j)?'平均得分率':'平均正确率'}</small></div>${icon('next')}</a>`;
    }).join('')}</div>`,link('analysis','查看分析','next','text chevron')) : '';
    const latest=reports[0];
    const history=latest?jobs.filter(j=>j.cid===latest.cid&&B.results(j).length).sort((a,b)=>a.date.localeCompare(b.date)||a.created.localeCompare(b.created)).slice(-5).map(j=>{
      const stats=B.stats(j);return {j,rate:B.rate(stats.avg,stats.max)};
    }):[];
    const growth=history.length>1?panel('近期平均得分率','<p class="sub">'+esc(group(latest.cid).name)+' · 按已复核成绩统计</p>'+Reports.trend(history,'近期平均得分率',true),link('analysis/'+latest.cid,'班级分析','next','text chevron')):'';
    return welcome+tools+`<div class="home-grid"><div class="stack">${recent}${summaries}</div>
      <div class="stack">${panel(count?'待办事项':'快速上手',todoList,count?tag(tasks.length+' 项','green'):link('help','操作指南','next','text chevron'))}${growth}</div></div>`;
  };

  views.classes = () => head('班级管理','维护学生名单，按班级查看作业与成长记录。',button('new-class','新建班级','plus','primary')) +
    (book.classes.length>1?'<div class="toolbar"><select aria-label="按年级筛选" id="grade-filter">'+option('','全部年级')+
      [...new Set(book.classes.map(g=>g.grade))].map(t=>option(t,t)).join('')+'</select>'+search('查找班级','class-filter')+'</div>':'')+
    (book.classes.length ? `<div class="cards">${book.classes.map(g=>{
      const jobs = book.jobs.filter(j=>j.cid === g.id), n = B.active(g).length;
      return `<section class="panel class-card" data-group="${g.id}"><div class="split">${tile('users')}${tool('edit-class','编辑班级','pen',g.id)}</div>
        <h2><a href="#/class/${g.id}">${esc(g.name)}</a></h2><p>${esc(g.grade)} · ${n} 名学生 · ${jobs.length} 份作业</p>
        <div class="actions">${link('class/'+g.id,'学生名单','','outline')}${link('jobs/'+g.id,'班级作业')}${button('new-job','新建作业','plus','text',g.id)}</div></section>`;
    }).join('')}</div><p id="no-class-result" class="muted" hidden>没有匹配的班级，请更换年级或搜索词。</p>` : panel('我的班级',empty('users','创建第一个班级','可以粘贴全班名单，也可以逐个添加学生。',button('new-class','新建班级','plus','primary'))));
  inputs.push(el=>{
    if(el.id!=='grade-filter'&&el.id!=='class-filter')return;
    const level=$('#grade-filter').value;
    $$('.class-card').forEach(card=>{
      const g=group(card.dataset.group);
      card.hidden=!!(level&&level!==g.grade)||!matches(g.name,$('#class-filter').value);
    });
    $('#no-class-result').hidden=!!$('.class-card:not([hidden])');
  });
  function classForm(g,attach='') {
    dialog(g?'编辑班级':'新建班级',field('name','班级名称',g?.name,'required maxlength="48" autofocus placeholder="例如 七年级（1）班"')+
      select('grade','年级',['七年级','一年级','二年级','三年级','四年级','五年级','六年级','八年级','九年级','高一','高二','高三','其他','未分年级'].map(n=>option(n,n,g?.grade)).join(''))+
      (g?'':area('roster','学生名单（可稍后添加）','','rows="4" placeholder="可从 Excel 粘贴学号和姓名，也可每行一个姓名&#10;001  林同学&#10;002  徐同学"')),
      g?'保存班级':attach?'创建并关联':'创建班级',async data=>{
        const name = data.get('name').trim(), grade = data.get('grade');
        if (!name) throw Error('请填写班级名称。');
        if (book.classes.some(x=>x.id!==g?.id && B.norm(x.name)===B.norm(name))) throw Error('班级名已存在，请更换名称。');
        const next = g || B.classroom(name,grade);
        if (!g && data.get('roster').trim()) {
          const parsed = B.parseRoster(data.get('roster'));
          if (parsed.errors.length) throw Error(parsed.errors.slice(0,4).join('。'));
          next.students = parsed.students;
        }
        await save(b=>{
          if (g) Object.assign(B.findClass(b,g.id),{name,grade});
          else b.classes.unshift(next);
          if (attach) {
            const j = B.findJob(b,attach);
            j.cid = next.id;
            j.roster = B.active(next).map(s=>s.id);
            j.updated = B.now();
          }
        });
        close();
        if (!g && route[0]==='design') { context.classCreated(next.id); return; }
        if (g) render(); else go(attach?'job/'+attach:'class/'+next.id);
        notify(g?'班级已更新':'班级已创建');
      },{extra:g&&!g.students.length&&!book.jobs.some(j=>j.cid===g.id)?button('delete-class','删除空班','trash','danger text',g.id):''});
  }
  actions['new-class'] = val => classForm(null,val);
  actions['edit-class'] = id => classForm(group(id));
  actions['delete-class'] = async id=>{
    if (group(id).students.length || book.jobs.some(j=>j.cid===id) || !confirm('确定删除这个空班级吗？')) return;
    await save(b=>{ b.classes = b.classes.filter(g=>g.id!==id); if(b.draft?.cid===id)b.draft.cid=""; });
    close(); go('classes'); notify('空班级已删除');
  };
  views.class = () => {
    const g = group(route[1]);
    if (!g) return;
    const n = B.active(g).length;
    return head(g.name,`${g.grade} · 在班 ${n} 人`,button('edit-class','编辑班级','pen','',g.id)+link('jobs/'+g.id,'班级作业','file')+button('new-job','新建作业','plus','primary',g.id))+
      panel('学生名单',g.students.length?
        `<div class="toolbar">${chips([['all','在班',n],['inactive','已移出',g.students.length-n]],filter)}${search('搜索姓名或学号')}</div><div id="filtered">${classRows(g)}</div>`:
        empty('users','还没有学生','可直接粘贴名单，或选择 Excel、CSV、TXT 文件。',button('import','导入学生名单','upload','primary',g.id)),
        (g.students.length?button('class-csv','导出名单','download','',g.id):'')+button('student','添加学生','plus','',g.id)+button('import','批量导入','upload','primary',g.id));
  };
  function classRows(g,q='') {
    const list = g.students.filter(s=>!!s.inactive === (filter==='inactive') && matches(s.name+' '+s.number,q));
    if (!list.length) return empty('search','没有符合条件的学生');
    return table(['学生','已交作业','已复核','最近得分率','操作'],list.map(s=>{
      const jobs = book.jobs.filter(j=>j.cid===g.id && j.subs[s.id]);
      const rows = B.history(book,g.id,s.id);
      return td([person(s),jobs.length,rows.length,pct(rows.at(-1)?.rate),`<div class="actions">
        ${link('growth/'+g.id+'/'+s.id,'成长报告','','text')}${button('student','编辑','','text',s.id)}
        ${button('inactive',s.inactive?'恢复':'移出','','text dim',s.id)}
        ${s.inactive?button('remove-student','彻底移除','trash','text danger',s.id):''}</div>`]);
    }).join(''));
  }
  function syncBox(g) {
    const count = book.jobs.filter(j=>j.cid===g.id&&!j.archived).length;
    return count?check('sync','同时加入本班 '+count+' 份未归档作业',true):'';
  }
  actions.student = id=>{
    const g = group(route[1]), s = g.students.find(s=>s.id===id);
    dialog(s?'编辑学生':'添加学生',field('number','学号',s?.number,'autofocus required maxlength="40" placeholder="例如 001"')+
      field('name','姓名或代号',s?.name,'required maxlength="40"')+(s?'':syncBox(g)),s?'保存':'添加学生',async data=>{
      const number = data.get('number').trim(), name = data.get('name').trim();
      if (!number || !name) throw Error('请填写学号和姓名。');
      if (g.students.some(p=>p.id!==s?.id && B.norm(p.number)===B.norm(number))) throw Error('学号已存在，请检查在班和已移出的名单。');
      await save(b=>{
        const c = B.findClass(b,g.id);
        if (s) Object.assign(c.students.find(p=>p.id===s.id),{name,number});
        else B.addStudents(b,c,[{id:B.id(),number,name}],data.has('sync'));
      });
      close(); render(); notify(s?'学生资料已更新':'学生已添加');
    });
  };
  actions.inactive = async sid=>{
    const g = group(route[1]), s = g.students.find(s=>s.id===sid);
    if (!s.inactive && !confirm('移出 '+s.name+'？已有答卷和成长记录都会保留，未归档作业中未提交的名单将同步移除。')) return;
    await save(b=>{
      const c = B.findClass(b,g.id);
      const p = c.students.find(x=>x.id===sid);
      p.inactive = !p.inactive;
      for (const j of b.jobs.filter(j=>j.cid===g.id&&!j.archived)) {
        if (p.inactive && !j.subs[sid]) j.roster = j.roster.filter(x=>x!==sid);
        if (!p.inactive && !j.roster.includes(sid)) j.roster.push(sid);
      }
      compactNumbers(c);
    });
    render(); notify(s.inactive?'已恢复在班状态':'已移出，历史成绩保留');
  };
  actions['remove-student']=async sid=>{
    const g=group(route[1]), s=g?.students.find(x=>x.id===sid);
    if(!g||!s)return;
    if(!s.inactive)return notify('请先将该学生移出名单，再彻底移除。',true);
    if(!confirm('彻底移除 '+s.name+'（'+s.number+'）？\n该学生在所有作业中的答卷、评分和成长记录将一并删除，无法恢复。建议先在“设置”中备份数据。'))return;
    await save(b=>{
      const c=B.findClass(b,g.id);
      c.students=c.students.filter(x=>x.id!==sid);
      for(const j of b.jobs){
        j.roster=j.roster.filter(x=>x!==sid);
        if(j.subs[sid])delete j.subs[sid];
      }
      compactNumbers(c);
    });
    render(); notify('已彻底移除 '+s.name+'，学号已重新编排');
  };
  actions['class-csv'] = id=>csv(group(id).name+'-学生名单',[['学号','姓名'],...B.active(group(id)).map(s=>[s.number,s.name])]);
  actions['choose-import'] = ()=>{
    if (!book.classes.length) return classForm();
    if (book.classes.length === 1) return actions.import(book.classes[0].id);
    dialog('选择班级',select('group','导入到',classOptions(book)),'下一步',d=>actions.import(d.get('group')));
  };
  actions.import = id=>{
    const g = group(id);
    dialog('导入学生 · '+g.name,`<div class="split"><label class="btn">${icon('upload')}选择名单文件<input type="file" id="roster-file" accept=".xlsx,.csv,.txt,.tsv" hidden></label>
      ${button('roster-template','下载模板','download','text')}</div>`+
      area('list','粘贴或编辑名单','','autofocus rows="7" placeholder="学号　姓名&#10;001　林同学&#10;002　徐同学"')+
      '<p class="fine">支持 XLSX、CSV、TXT 或直接粘贴 Excel。每行只填姓名时自动分配学号。同名学生请分别填写学号。</p><div id="roster-summary" aria-live="polite"></div>'+
      syncBox(g),'确认导入',async data=>{
        const parsed = B.parseRoster(data.get('list'),g.students);
        if (parsed.errors.length) throw Error(parsed.errors.slice(0,5).join('。'));
        await save(b=>B.addStudents(b,B.findClass(b,g.id),parsed.students,data.has('sync')));
        close();
        if(route[0]==='design') context.refreshRoster();
        else if (route[0]==='job' || route[0]==='class') { filter='all'; render(); } else go('class/'+g.id);
        notify('已导入 '+parsed.students.length+' 名学生');
      });
    const input = $('[name=list]',modal);
    input.oninput = ()=>{
      const parsed = B.parseRoster(input.value,g.students);
      $('#roster-summary').textContent = !input.value.trim()?'':parsed.errors.length?parsed.errors.slice(0,3).join('。'):'可导入 '+parsed.students.length+' 人';
    };
    $('#roster-file').onchange = async e=>{
      const file = e.target.files[0];
      if (!file) return;
      try {
        if (file.size>8*1024*1024) throw Error('名单文件过大，请仅保留学号和姓名两列。');
        input.value = /\.xlsx$/i.test(file.name) ? await BioMedia.workbook(file) : await BioMedia.text(file);
        input.oninput(); modalDirty = true;
      } catch (e) { fail(e); }
    };
  };
  actions['roster-template'] = ()=>csv('学生名单模板',[['学号','姓名'],['001','林同学'],['002','徐同学']]);

  actions['edit-job'] = id=>{
    const j=job(id), locked=Object.keys(j.subs).length>0;
    dialog('编辑作业',field('title','作业名称',j.title,'required maxlength="90" autofocus')+
      select('cid','班级',classOptions(book,j.cid,'选择班级'),locked?'disabled':'required')+
      field('date','作业日期',j.date,'type="date" required min="1900-01-01" max="9999-12-31"')+
      select('mode','作业模式',option('practice','练习模式 · 等级评价',B.jobMode(j))+option('exam','考试模式 · 按分值计分',B.jobMode(j)),locked?'disabled':'')+
      (locked?hint('已有答卷，无法切换班级或模式。可复制作业给其他班。'):hint('切换为练习模式后分值不再计分，按优 / 良 / 合格 / 不合格评价；切换为考试模式后需到题目页补齐每题分值。')),'保存更改',async data=>{
        const title=B.trim(data.get('title')), cid=locked?j.cid:data.get('cid'), mode=locked?B.jobMode(j):data.get('mode');
        if(!title) throw Error('请输入作业名称。');
        await editJob(id,target=>{
          if(target.cid!==cid) target.roster=B.active(group(cid)).map(s=>s.id);
          Object.assign(target,{title,cid,date:data.get('date'),mode});
          if(mode==='practice')target.items.forEach(q=>{q.max=0;});
        });
        close();go('job/'+id);
      },{extra:button('delete-job','删除作业','trash','danger text',j.id)});
  };
  actions['delete-job'] = async id=>{
    const j=job(id);
    if (!confirm(`确定删除「${j.title}」和其中 ${Object.keys(j.subs).length} 份答卷吗？这会同时删除原件和对应成绩，无法撤销。`)) return;
    await save(b=>{ b.jobs=b.jobs.filter(x=>x.id!==id); });
    close(); go('jobs'); notify('作业已删除，班级名单已保留');
  };
  actions.archive = async id=>{
    await editJob(id,j=>{j.archived=!j.archived;});
    render(); notify(job(id).archived?'已移入归档，报告和答卷继续保留':'作业已恢复');
  };
  actions.associate = async id=>{
    const g=group($('#pending-class').value);
    if (!g) throw Error('请选择班级。');
    await editJob(id,j=>{
      if (Object.keys(j.subs).length) throw Error('已有提交，不能直接切换班级。');
      j.cid=g.id;
      j.roster=B.active(g).map(x=>x.id);
    });
    render(); notify('已关联 '+g.name);
  };
  actions.roster = id=>{
    const j=job(id), g=group(j.cid);
    dialog('调整作业名单',hint('已提交的学生将保留在名单中。调整名单只影响这份作业。')+
      `<div class="roster-grid">${g.students.filter(s=>!s.inactive||j.roster.includes(s.id)).map(s=>
        check('members',s.number+' '+s.name,j.roster.includes(s.id),`value="${s.id}" ${j.subs[s.id]?'disabled':''}`)).join('')}</div>`,
      '保存名单',async d=>{
        const list=d.getAll('members');
        await editJob(j.id,item=>{item.roster=g.students.filter(s=>list.includes(s.id)||item.subs[s.id]).map(s=>s.id);});
        close(); render(); notify('作业名单已更新');
      },{extra:button('select-all','全选在班学生','','text',g.id)});
  };
  actions['select-all'] = id=>{
    const active = B.active(group(id)).map(s=>s.id);
    $$('[name=members]',modal).forEach(input=>{if(!input.disabled) input.checked=active.includes(input.value);});
    modalDirty=true;
  };
  function jobList(q='') {
    const jobs = updated(book.jobs.filter(j=>(!route[1]||j.cid===route[1]) && matches(j.title+' '+(group(j.cid)?.name||''),q) &&
      (filter==='archived'?j.archived:!j.archived && (filter==='all'||(filter==='draft'&&(!j.cid||!B.ready(j)))||
        (filter==='done'&&!todo(j))||(filter==='ongoing'&&todo(j))))));
    return jobs.length?`<div class="cards">${jobs.map(j=>{
      const c=B.counts(j);
      return `<section class="panel job-card"><div class="split">${jobStatus(j,c)}<div class="actions">
        ${tool('copy-job','复制作业','copy',j.id)}${tool('edit-job','编辑作业','pen',j.id)}</div></div>
        <h2><a href="#/job/${j.id}">${esc(j.title)}</a></h2><p>${esc(group(j.cid)?.name||'未关联班级')} · ${esc(j.date)} ${jobEvalShort(j)}</p>
        <div class="row-label"><span>已提交</span><b>${c.sent} / ${c.all}</b></div>${meter(B.rate(c.sent,c.all))}
        <div class="row-label"><span>已复核</span><b>${c.done} / ${c.all}</b></div>${meter(B.rate(c.done,c.all),'blue')}
        <div class="split">${link('job/'+j.id,'进入作业','arrow','outline')}${link('job/'+j.id+'/analysis','作业分析','chart','text')}</div>
      </section>`;
    }).join('')}</div>`: empty('folder','没有符合条件的作业','可更换筛选条件，或为当前班级创建作业。',button('new-job','新建作业','plus','primary',route[1]));
  }
  views.jobs = ()=>head('我的作业','先备好题目与评分标准，再按班级收卷、复核和分析。',button('new-job','新建作业','plus','primary',route[1]))+
    (book.draft?hint('备题草稿 · '+(book.draft.title||'未命名作业'),link('design','继续备题','pen','text')):'')+
    (!book.jobs.length?noJobs():`<div class="toolbar">${chips([['all','全部'],['draft','待完善'],['ongoing','进行中'],['done','已完成'],['archived','已归档']],filter)}
      <select aria-label="按班级筛选" data-switch="jobs">${classOptions(book,route[1],'全部班级')}</select>${search('搜索作业')}</div><div id="filtered">${jobList()}</div>`);
  function studentList(j,q='') {
    const students = B.roster(book,j).filter(s=>matches(s.number+' '+s.name,q) &&
      (filter==='all'||filter==='sent'&&j.subs[s.id]||filter===B.status(j,j.subs[s.id])));
    if (!students.length) return empty('search','没有符合条件的学生','请尝试其他姓名、学号或提交状态。');
    return `<div class="student-grid">${students.map(s=>{
      const sub=j.subs[s.id], state=B.status(j,sub);
      const val=j.id+'/'+s.id;
      const label = state==='done'?'查看批改':state==='review'?'复核答卷':state==='grade'?'去批改':'查看答卷';
      const ev = sub ? B.evaluation(j,sub) : null;
      const score = B.complete(j,sub)?(ev.practice?`<div class="student-score"><strong>${ev.level}</strong><small>${pct(ev.rate)}${state==='review'?' · 建议':''}</small></div>`:`<div class="student-score"><strong>${B.total(j,sub)}</strong><small>/ ${B.full(j)} 分${state==='review'?' · 建议':''}</small></div>`):
        `<span class="fine">${sub?(sub.files.length?sub.files.length+' 份原件':'文字作答'):'等待上传'}</span>`;
      return `<article class="student-card ${state}"><div class="split">${person(s)}${context.gradeBadge(sub,state)}</div>
        <div class="split">${score}${sub?tool('upload','补交或替换答卷','upload',val):''}</div>
        ${sub?.error&&!context.pending(sub)?`<small class="error-note">${esc(sub.error)}</small>${state!=='done'?button('retry-grade','重新批改','','text',val):''}`:''}
        ${sub?link('review/'+val,label,'',state==='review'?'outline':''):button('upload','上传答卷','upload','',val)}</article>`;
    }).join('')}</div>`;
  }
  function assignment(j,query='') {
    const g=group(j.cid), c=B.counts(j);
    if (!g) return panel('关联班级',`<p class="sub">这份作业已保存。关联班级后，就可以按学生收卷。也可以先录入题目与答案。</p>
      <div class="toolbar">${book.classes.length?`<select id="pending-class" aria-label="选择班级">${classOptions(book)}</select>
        ${button('associate','关联班级','','primary',j.id)}`:''}
        ${button('new-class','新建班级','plus',book.classes.length?'':'primary',j.id)}${link('job/'+j.id+'/questions','先补题目与答案','pen','text')}</div>`);
    const add = button('import','导入学生','upload','primary',g.id)+link('class/'+g.id,'管理班级','users');
    if (!c.all) return panel('学生答卷',empty('users','这份作业还没有学生','请从班级选择学生或直接导入名单。',B.active(g).length?button('roster','选择学生','users','primary',j.id)+add:add));
    const tabs = [['all','全部',c.all],['sent','已提交',c.sent],['missing','未提交',c.missing],
      ...(c.waiting?[['waiting','待补答案',c.waiting]]:[]),['grade','待批改',c.grade],['review','待复核',c.review],['done','已复核',c.done]];
    const cfg=BioAI.config();
    const mode=cfg.auto?'上传后自动调用 '+cfg.model+' 初评，确认前请遮挡个人信息。':cfg.key?
      '已配置 '+cfg.model+'。当前只在本机初评，可在上传后手动调用模型。':
      '当前使用本机评分。批改普通照片和手写试卷，请先连接视觉模型。';
    return (!B.ready(j)?hint(B.scored(j)?'请先补齐题目、参考答案和分值，再上传答卷。':'请先补齐题目和参考答案，再上传答卷。',link('job/'+j.id+'/questions','补充答案','pen','text'),'warn'):
      hint(mode,link('settings',cfg.key?'批改设置':'连接模型','sparkles','text')))+
      panel('学生答卷',`<div class="toolbar">${chips(tabs,filter)}${search('搜索姓名或学号')}</div><div id="filtered">${studentList(j,query)}</div>`,
        button('roster','调整名单','users','text',j.id)+button('sheet','标准答题卡','scan','',j.id)+
        (c.sent?button('csv','导出成绩','download','',j.id):'')+
        (c.grade||c.review?button('grade-all','批量批改','sparkles','',j.id):'')+
        (c.review?button('next-review','连续复核','check','outline',j.id):'')+button('upload','批量上传','upload','primary',j.id),'paper-panel');
  }
  views.job = (query='')=>{
    const j=job();
    if (!j) return;
    const c=B.counts(j), g=group(j.cid), tab=route[2]||'students';
    const tabs = [['students','学生答卷','users'],['questions','题目与答案','file'],['analysis','作业分析','chart']];
    return head(j.title,(g?.name||'未关联班级')+' · '+j.date+' · '+(B.ready(j)?(B.scored(j)?j.items.length+' 题，满分 '+B.full(j)+' 分':j.items.length+' 题 · 练习模式（等级评价）'):'评分标准待完善'),
      button('edit-job','编辑作业','pen','',j.id)+button('copy-job','复制作业','copy','',j.id)+button('archive',j.archived?'恢复作业':'归档','folder','',j.id),jobEvalTag(j))+
      (j.legacy?hint('来自旧版的真实记录。原系统未保存自定义答案键，请核对参考答案和原成绩后再确认。','','warn'):'')+
      (j.archived?hint('这份作业已归档，首页和待办不再显示，已复核成绩继续计入报告。'):'')+
      `<div class="job-summary"><div>${jobStatus(j,c)}</div><div><span>已提交</span><b>${c.sent} / ${c.all}</b>${meter(B.rate(c.sent,c.all))}</div>
        <div><span>已复核</span><b>${c.done} / ${c.all}</b>${meter(B.rate(c.done,c.all),'blue')}</div>
        <div><span>待复核</span><b>${c.review}</b></div></div>
      <nav class="tabs" aria-label="作业详情">${tabs.map(([key,name,ic])=>`<a href="#/job/${j.id}/${key}" ${key===tab?'aria-current="page"':''}>${icon(ic)}${name}</a>`).join('')}</nav>`+
      (tab==='questions'?context.questions(j):tab==='analysis'?Reports.report(book,j):assignment(j,query));
  };
  function gradingJobs(q='') {
    const list=[];
    for (const j of updated(book.jobs)) {
      if (filter==='archived' && !j.archived) continue;
      const g=group(j.cid);
      const subs=B.roster(book,j).map(s=>({s,sub:j.subs[s.id],state:B.status(j,j.subs[s.id])})).filter(x=>x.sub);
      if (!subs.length) continue;
      let shown=filter==='all'||filter==='archived'?subs:subs.filter(x=>x.state===filter);
      if (q) {
        const jobHit=matches([j.title,g?.name||''].join(' '),q);
        if (!jobHit) shown=shown.filter(x=>matches([x.s.name,x.s.number,x.sub?.answer||''].join(' '),q));
        else shown=shown.slice();
        if (!jobHit && !shown.length) continue;
      }
      if (!shown.length) continue;
      list.push({j,g,subs,shown,q});
    }
    return list.sort((a,b)=>Number(a.j.archived)-Number(b.j.archived));
  }
  function gradingCard({j,g,subs,shown,q}) {
    const c=B.counts(j), open=!!q||openGrading===j.id;
    const status=jobStatus(j,c);
    const rows=shown.map(({s,sub,state})=>{
      const ev=B.evaluation(j,sub), complete=B.complete(j,sub);
      const grade=complete?(ev.practice?`<b class="tone-${ev.tone}">${esc(ev.level)}</b>`:`<b>${esc(ev.total)}</b> <small>/ ${esc(ev.max)}</small>`):'<span class="fine">—</span>';
      const act=state==='waiting'?link('job/'+j.id+'/questions','补充答案','','text'):link('review/'+j.id+'/'+s.id,state==='done'?'查看批改':state==='review'?'去复核':'去批改','','text');
      return `<div class="grade-student" data-student="${esc(s.id)}">${person(s)}${context.gradeBadge(sub,state)}
        <div class="grade-result">${grade}</div><div class="grade-act">${act}</div></div>`;
    }).join('');
    const counts=[['已交',subs.length+(c.all>subs.length?'/'+c.all:'')],['待批改',c.grade],['待复核',c.review],['已复核',c.done]].filter(([,n])=>n).map(([label,n])=>`<span>${label} <b>${n}</b></span>`).join('');
    return `<section class="panel grade-job-card${open?' open':''}${j.archived?' archived':''}" data-grading-job="${esc(j.id)}">
      <div class="grade-job-head">
        <button type="button" class="grade-job-toggle" data-do="toggle-grading-job" data-val="${esc(j.id)}" aria-expanded="${open}" aria-controls="grade-job-${esc(j.id)}">
          <span class="grade-job-caret" aria-hidden="true">${icon('next')}</span>
          <span class="grade-job-title"><b>${esc(j.title)}</b><small>${esc(g?.name||'未关联班级')} · ${esc(j.date)}</small></span>
          <span class="grade-job-meta">${counts}<span class="grade-job-eval">${jobEvalShort(j)}</span></span>
          <span class="grade-job-tags">${status}</span>
        </button>
        <a class="btn text grade-job-link" href="#/job/${esc(j.id)}">进入作业</a>
      </div>
      ${open?`<div class="grade-job-body" id="grade-job-${esc(j.id)}">${rows?
        `<div class="grade-student-list">${rows}</div>`:empty('search','没有符合条件的答卷','换一个关键词或筛选条件试试。')}</div>`:''}
    </section>`;
  }
  function gradeList(q='') {
    const jobs=gradingJobs(q);
    if (!jobs.length) return empty('check','没有符合条件的答卷','上传学生答卷后，可以在这里按作业查看批改进度。',link('jobs','进入我的作业','file','outline'));
    return `<div class="grade-job-list">${jobs.map(gradingCard).join('')}</div>`;
  }
  views.grading=()=>head('智能批改','汇总全部作业（含已归档），按作业查看和继续批改。',button('choose-upload','上传答卷','upload','primary'))+
    panel('批改记录',`<div class="toolbar">${chips([['all','全部'],['waiting','待补答案'],['grade','待批改'],['review','待复核'],['done','已复核'],['archived','已归档']],filter)}${search('搜索学生、班级或作业')}</div><div id="filtered">${gradeList()}</div>`);
  views.analysis=()=>Reports.analysis(book,route[1],route[2]);
  views.growth=()=>Reports.growth(book,route[1],route[2],route[3]);
  actions.csv=id=>Reports.exportJob(book,job(id),false);
  actions.json=id=>Reports.exportJob(book,job(id),true);
  actions['growth-csv']=sid=>Reports.exportGrowth(book,$('[data-switch="growth"]').value,sid,$('[data-switch="term"]').value? $('select[data-switch="term"]').selectedOptions[0].textContent : '');
  actions.lesson=id=>dialog('课堂讲评',Reports.lesson(job(id)),'',null,{wide:'wide'});
  actions['export-report']=jid=>{
    const j=job(jid)||book.jobs.find(x=>x.id===jid);
    if(!j)return fail('找不到该作业。');
    const list=B.roster(book,j).filter(s=>j.subs[s.id]);
    if(!list.length)return fail('这个作业还没有学生答卷，暂不能导出学情报告。');
    const preferred=list.find(s=>B.reviewed(j,j.subs[s.id]))?.id||list[0].id;
    const opts=list.map(s=>{
      const state=B.status(j,j.subs[s.id]);
      return option(s.id,s.number+'　'+s.name+' · '+statusMap[state][0],preferred);
    }).join('');
    const body=`<div class="report-export-form">
      <p class="sub">${esc(group(j.cid)?.name||'')} · ${esc(j.title)} · ${esc(j.date)}</p>
      ${select('student','选择学生',opts,'required')}
      <div class="field"><span class="field-title">报告模式</span>
        <div class="report-mode-pick" role="radiogroup" aria-label="报告模式">
          <label class="report-mode-card"><input type="radio" name="mode" value="simple" checked><span><b>简洁报告</b><small>分数或等级 · 总评评价 · 学生原卷</small></span></label>
          <label class="report-mode-card"><input type="radio" name="mode" value="detail"><span><b>详细报告</b><small>逐题批注评语 · 学生作答 · 参考答案 · 学生原卷</small></span></label>
        </div>
      </div>
      <div class="report-export-checks">${check('showScore','显示分数与等级',true)}${check('showComment','显示总评评价',true)}</div>
      <p class="fine">两种报告都会附上学生原卷影像；A4 排版，下载后可直接打印或发送给家长。</p>
    </div>`;
    dialog('导出学情报告',body,'导出 PDF',async(form,formEl)=>{
      const sid=String(form.get('student')||'');
      const s=student(j,sid);
      if(!s)throw Error('请选择学生。');
      const sub=j.subs?.[sid];
      if(!sub)throw Error('该学生没有答卷，无法导出学情报告。');
      const engine=window.BioReportPDF||window.BioReportPdf;
      if(!engine?.exportReport)throw Error('报告生成模块未加载，请刷新页面后重试。');
      const btn=formEl.querySelector('[type="submit"]');
      const label=btn?btn.textContent:'';
      const setBusy=percent=>{if(btn)btn.textContent='正在生成 '+(Number.isFinite(percent)?percent:0)+'%';};
      try{
        if(btn){btn.disabled=true;setBusy(0);}
        const paper=[];
        const media=window.BioMedia;
        if(!media)throw Error('原卷预览模块未加载，请刷新页面后重试。');
        let n=0;
        const visual=meta=>media.isImage(meta)||/^application\/pdf$/.test(meta.type||'');
        for(const meta of (sub.files||[]).filter(visual)){
          const blob=await Store.blob(meta);
          for await(const page of media.pages(blob,meta.type,Infinity,1,meta.rotation||0)){
            paper.push(page.canvas||page);
            n++;setBusy(Math.min(20,Math.round(n*2)));
          }
        }
        const res=await engine.exportReport({
          book,job:j,student:s,mode:String(form.get('mode')||'simple'),
          showScore:form.get('showScore')!==null,showComment:form.get('showComment')!==null,
          paper,onProgress:p=>{if(p&&p.percent!=null)setBusy(20+Math.round(Number(p.percent)*0.8));}
        });
        close();
        notify('已导出学情报告：'+(res?.filename||'PDF'));
      }catch(error){
        if(btn){btn.textContent=label;btn.disabled=false;}
        throw error;
      }
    },{wide:'wide'});
  };
  actions.print=()=>window.print();
  function updateFilter() {
    const value=$('#filter')?.value||'';
    const content = {jobs:()=>jobList(value),class:()=>classRows(group(route[1]),value),job:()=>studentList(job(),value),
      grading:()=>gradeList(value),bank:()=>context.bankList(value),help:()=>context.helpList(value)};
    $('#filtered').innerHTML=content[route[0]]();
    $$('.chip[data-do=filter]').forEach(el=>{
      el.classList.toggle('selected',el.dataset.val===filter);
      el.setAttribute('aria-pressed',String(el.dataset.val===filter));
    });
  }
  actions.filter=val=>{filter=val;openGrading='';updateFilter();};
  actions['toggle-grading-job']=id=>{openGrading=openGrading===id?'':id;updateFilter();};
  for (const key of ['jobs','analysis','growth']) switches[key]=el=>go(key+(el.value?'/'+el.value:''));
  switches['analysis-job']=el=>go('analysis/'+el.dataset.cid+'/'+el.value);
  switches['growth-student']=el=>go('growth/'+el.dataset.cid+'/'+el.value);
  switches.term=el=>go(el.dataset.path+'/'+el.value);
  actions.menu=()=>menu(!document.body.classList.contains('nav-open'));
  actions.close=()=>{if(!modalDirty||confirm('确定放弃未保存的更改吗？'))close();};
  actions.guide=()=>go('help');

  function refreshGrading(jid,sid) {
    // 只更新进度相关区域，避免切换答卷、编辑作业或再次上传时丢失输入。
    if (route[0]==='review' && route[1]===jid && route[2]===sid && !dirty) {
      render();
      return;
    }
    if (route[0]==='grading') updateFilter();
    if (route[0]==='job' && route[1]===jid && $('.paper-panel')) {
      const template=document.createElement('template');
        template.innerHTML=views.job($('#filter')?.value||'');
      for (const selector of ['.job-summary','.paper-panel>.caption','.paper-panel .chips','#filtered']) {
        const old=$(selector,app), fresh=$(selector,template.content);
        if (old && fresh && old.innerHTML!==fresh.innerHTML) old.replaceWith(fresh);
      }
    }
    if (!dirty && !modal.open && ['home','jobs'].includes(route[0]) && !$('#filter')?.value && !app.contains(document.activeElement)) render();
    else nav();
  }
  const context = {
    get book(){return book;}, get route(){return route;}, get filter(){return filter;}, get dirty(){return dirty;},
    actions,views,switches,inputs,changes,group,job,student,notify,fail,save,editJob,close,dialog,run,
    setDirty,setModalDirty,go,render,matches,app,modal,refreshGrading
  };
  function bindFullscreen() {
    const btn = $('#fsToggle');
    let fake = false;
    const on = () => !!document.fullscreenElement || fake;
    function sync() {
      const active = on();
      if (!btn) return;
      btn.title = active ? '退出全屏' : '全屏';
      btn.setAttribute('aria-label', active ? '退出全屏' : '全屏');
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('on', active);
      document.body.classList.toggle('wb-fs', active);
    }
    async function toggle() {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else if (fake) {
          fake = false;
        } else if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        } else {
          fake = true;
        }
      } catch (e) {
        fake = !fake;
      }
      sync();
    }
    if (btn) btn.addEventListener('click', toggle);
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) fake = false; sync(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'F11' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggle();
      }
    });
    sync();
  }

  function bind() {
    document.addEventListener('click',async e=>{
      const b=e.target.closest('[data-do]');
      const a=e.target.closest('a[href^="#/"]');
      if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        go(a.getAttribute('href').slice(2));
        return;
      }
      if (!b || b.disabled || b.dataset.pending) return;
      e.preventDefault();
      try {
        b.dataset.pending='1';
        await actions[b.dataset.do]?.(b.dataset.val||'',b);
      } catch (error) { fail(error); }
      finally { delete b.dataset.pending; }
    });
    modal.addEventListener('submit',async e=>{
      e.preventDefault();
      const btn=$('[type=submit]',modal);
      if (!modalSubmit || !btn || btn.disabled) return;
      const missing=[...modal.querySelectorAll('select[data-required],input[type=date][data-required]')].find(el=>!el.value);
      if(missing){
        const trigger=missing.nextElementSibling;
        trigger?.classList.add('invalid','shake');
        trigger?.focus();
        setTimeout(()=>trigger?.classList.remove('shake'),420);
        return fail(new Error('请先完成必填项。'));
      }
      $('#modal-error').hidden=true;
      btn.disabled=true;
      try { await modalSubmit(new FormData(e.target),e.target); }
      catch (error) { fail(error); }
      finally { btn.disabled=false; }
    });
    modal.addEventListener('cancel',e=>{e.preventDefault();actions.close();});
    busy.addEventListener('cancel',e=>{e.preventDefault();if(!$('#cancel-busy').hidden)controller?.abort();});
    $('#cancel-busy').onclick=()=>{controller?.abort();};
    document.addEventListener('input',e=>{
      const el=e.target;
      if (modal.contains(el) && !['search','file'].includes(el.type) && modalSubmit) modalDirty=true;
      if (el.id==='filter') updateFilter();
      for (const fn of inputs) fn(el);
    });
    document.addEventListener('change',async e=>{
      const el=e.target;
      try {
        if (el.dataset.switch) switches[el.dataset.switch]?.(el);
        for (const fn of changes) await fn(el);
      } catch (error) { fail(error); }
    });
    window.addEventListener('keydown',e=>{
      if (modal.open||busy.open) return;
      if (e.key==='Escape') menu(false);
      if (e.key==='/'&&!e.ctrlKey&&!e.altKey&&!e.target.closest('input,textarea,select')) {
        e.preventDefault(); actions.search();
      }
    });
    window.addEventListener('beforeunload',e=>{
      if (modalDirty||dirty||working||saving||context.grading()) {e.preventDefault();e.returnValue='';}
    });
    window.addEventListener('hashchange',()=>{
      if (location.hash==='#app') { app.focus();history.replaceState(null,'','#/'+path);return; }
      if (working || saving) {history.replaceState(null,'','#/'+path);return;}
      go(location.hash.replace(/^#\/?/,''),true);
    });
  }
  async function init() {
    bindFullscreen();
    try {
      book=await Store.open();
      // 数据修订：空白作答的历史记录统一改为 0 分（含 AI 误给分的旧答卷），不删除任何作答或评语。
      if (B.sanitizeBlankMarks(structuredClone(book))) {
        await save(b=>{ B.sanitizeBlankMarks(b); });
      }
      if (book.classes.some(needsNumberCompact)) {
        await save(b=>{ for (const c of b.classes) compactNumbers(c); });
      }
      BioWorkflow(context);
      BioEditor(context);
      BioTools(context);
      BioExams(context);
      bind();
      go(location.hash.replace(/^#\/?/,'')||'home',true);
    } catch (error) {
      app.innerHTML=empty('shield','工作台暂时无法打开',error.message+' 请检查本机存储权限后再刷新页面。','<button type="button" class="btn primary" id="retry">重新加载</button>');
      $('#retry').onclick=()=>location.reload();
      console.error(error);
    }
  }
  init();
})(BioBook,BioStore,BioUI,BioReports);
