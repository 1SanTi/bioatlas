/* 报告保留原始满分。趋势以每次作业得分率比较，知识点按实际分值加权。 */
(function (B,U) {
  'use strict';
  const {esc,icon,button,link,option,tag,head,caption,panel,empty,hint,table,td,meter,pct,number,
    person,classOptions,statusMap,badge,metrics,updated,csv,download} = U;

  function trend(rows, label, compact=false) {
    if (!rows.length) return '';
    const width = Math.max(compact?300:510, rows.length * 60 + 60);
    const step = (width - 94) / Math.max(rows.length-1,1);
    const xs = i => rows.length === 1 ? width/2 : 54+i*step;
    const ys = n => 184 - n*1.5;
    const path = rows.map((r,i) => `${xs(i)},${ys(r.rate)}`).join(' ');
    return `<div class="chart-scroll"><svg class="trend" viewBox="0 0 ${width} 224" style="min-width:${width}px" role="img" aria-label="${esc(label)}">
      <defs><linearGradient id="trend-fill" x2="0" y2="1"><stop stop-color="#69c8a3" stop-opacity=".32"/><stop offset="1" stop-color="#69c8a3" stop-opacity=".02"/></linearGradient></defs>
      ${[0,25,50,75,100].map(n=>`<text x="38" y="${ys(n)+4}" text-anchor="end">${n}%</text><path d="M48 ${ys(n)}H${width-20}" stroke="#e6edea" stroke-dasharray="4 4"/>`).join('')}
      <polygon points="${xs(0)},184 ${path} ${xs(rows.length-1)},184" fill="url(#trend-fill)"/>
      <polyline points="${path}" fill="none" stroke="#19865e" stroke-linejoin="round" stroke-width="2.8"/>
      ${rows.map((r,i)=>`<g transform="translate(${xs(i)} ${ys(r.rate)})"><title>${esc(r.j.title)} · ${pct(r.rate)}</title><circle r="5" stroke="#13815a" stroke-width="2.5" fill="#fff"/>
        <text y="-13" text-anchor="middle" class="point">${pct(r.rate)}</text><text y="${209-ys(r.rate)}" text-anchor="middle">${esc(r.j.date.slice(5))}</text></g>`).join('')}</svg></div>`;
  }
  function bars(items) {
    return `<div class="bar-list">${items.map(t=>`<div><div class="bar-copy"><b>${esc(t.name)}</b><small>${t.count} 题</small><strong>${pct(t.rate)}</strong></div>
      ${meter(t.rate,t.rate<60?'amber':'')}</div>`).join('')}</div>`;
  }
  function distribution(scores,max,practice=false) {
    const bins = practice ? [[0,60,'低于60%'],[60,80,'60–80%'],[80,100,'80–100%'],[100,101,'全对']]
      : [[0,60,'低于60%'],[60,70,'60–70%'],[70,80,'70–80%'],[80,90,'80–90%'],[90,101,'≥90%']];
    return `<div class="distribution">${bins.map(([a,b,label]) => {
      const n = scores.filter(s=>s*100>=max*a && s*100<max*b).length;
      return `<div><div class="bar-col"><i style="height:${B.rate(n,scores.length)}%"><b>${n}</b></i></div><small>${label}</small></div>`;
    }).join('')}</div><p class="fine">${practice?'按正确率分为优（全对）、良（≥80%）、合格（≥60%）、不合格（<60%）四档。':'按得分率分组，区间包含下限。'}共 ${scores.length} 份已复核答卷。</p>`;
  }
  function weak(items, personal=false) {
    if (!items.length) return '';
    const sorted = [...items].sort((a,b)=>a.rate-b.rate);
    const targets = sorted.filter(t=>t.rate < 100).slice(0,3);
    if (!targets.length) return hint(personal?'本时段已复核作业均为满分。':'本次已复核答卷全部满分，可安排拓展练习。');
    return `<div class="tasks">${targets.map((t,i) => {
      const misses = t.q.kind === 'choice' ? '核对选项，说明干扰项错在哪里。' : '对照参考要点，补全遗漏的概念和证据。';
      return `<div class="task"><span class="rank">${i+1}</span><div><b>第 ${t.n} 题 · ${esc(t.q.topic || t.q.prompt || '未标注知识点')}</b><p>${personal ? esc(t.j.title)+' · ':''}得分率 ${pct(t.rate)}，${misses}</p></div>
        ${personal ? link('review/'+t.j.id+'/'+t.sid,'回看','','text') : button('plan','出练习','pen','text',t.q.topic || t.q.prompt || '第 '+t.n+' 题')}</div>`;
    }).join('')}</div>`;
  }
  function questionTable(questions) {
    return table(['题号','考查内容','满分','平均分','得分率','参考答案 / 评分要点'],questions.map(({q,n,rate,earned,possible}) => {
      const max=B.maxOf(q);
      return td([String(n),esc(q.topic || q.prompt || (q.kind==='choice'?'单选题':'非选择题')),max,
        number(earned / (possible/max)),tag(pct(rate),rate<60?'gold':'green'),esc(q.ref || q.criteria)]);
    }).join(''),'item-stats');
  }
  function report(book,j) {
    const s = B.stats(j), c = B.counts(j), practice=!B.scored(j);
    if (!s.ids.length) return panel('作业分析', empty('chart','还没有已复核的成绩','教师确认后，这里会显示本次作业的分数分布、逐题得分率和知识点分析。',link('job/'+j.id,'查看答卷','file','primary')));
    const students = B.roster(book,j).filter(p=>s.ids.includes(p.id));
    const levels = students.map(p=>B.level(B.total(j,j.subs[p.id]),s.max));
    const good = levels.filter(l=>l.label==='优'||l.label==='良').length, pass = levels.filter(l=>l.label!=='不合格').length;
    return `<div class="report">
      ${caption('本次作业报告',button('csv','成绩表','download','',j.id)+button('json','导出 JSON','','',j.id)+button('print','打印报告','printer','',j.id)+button('lesson','课堂讲评','play','primary',j.id))}
      <p class="sub">${esc(B.findClass(book,j.cid)?.name)} · ${esc(j.title)} · ${esc(j.date)} · ${practice?'练习模式（按等级评价）':'满分 '+s.max+' 分'} · 已复核 ${s.ids.length}/${c.all} 人</p>
      ${practice?metrics([['平均正确率',pct(B.mean(s.scores.map(x=>B.rate(x,s.max))))],['优',levels.filter(l=>l.label==='优').length+' 人'],['良及以上',pct(B.rate(good,s.ids.length))],['合格及以上',pct(B.rate(pass,s.ids.length))]])
        :metrics([['平均分',number(s.avg)],['最高分',s.high],['及格率',pct(s.pass)],['标准差',number(s.std)]])}
      <div class="grid-2">${panel(practice?'等级分布':'分数分布',distribution(s.scores,s.max,practice))}${panel('知识点得分率',bars(B.topics(s.questions)))}</div>
      ${panel('优先讲评',weak(s.questions))}
      ${panel('逐题分析',questionTable(s.questions))}
      ${panel('已复核成绩',practice?table(['学生','正确率','等级','复核日期',''],students.map(p=>{
        const sub = j.subs[p.id], ev = B.evaluation(j,sub);
        return td([person(p),pct(B.rate(ev.total,ev.max)),tag(ev.level,ev.tone),U.date(sub.reviewedAt),link('review/'+j.id+'/'+p.id,'查看批改','','text')]);
      }).join('')):table(['学生','总分','得分率','复核日期',''],students.map(p=>{
        const sub = j.subs[p.id], score = B.total(j,sub);
        return td([person(p),score+' / '+s.max,pct(B.rate(score,s.max)),U.date(sub.reviewedAt),link('review/'+j.id+'/'+p.id,'查看批改','','text')]);
      }).join('')))}
    </div>`;
  }
  const classPicker = (book,g,action) => `<select aria-label="选择班级" data-switch="${action}">${classOptions(book,g.id)}</select>`;
  function analysis(book,cid,jid) {
    const g = B.findClass(book,cid) || B.findClass(book,updated(book.jobs).find(j=>B.results(j).length)?.cid) || book.classes[0];
    const top = head('学情分析','按班级查看每次作业的成绩和薄弱知识点。');
    if (!g) return top + empty('users','请先建立班级','添加学生后，就能按班级汇总成绩。',button('new-class','新建班级','plus','primary'));
    const jobs = updated(book.jobs.filter(j=>j.cid === g.id));
    const j = jobs.find(j=>j.id === jid) || jobs.find(j=>B.results(j).length) || jobs[0];
    const trendData = [...jobs].sort((a,b)=>a.date.localeCompare(b.date) || a.created.localeCompare(b.created)).map(j=>{
      const stats = B.stats(j);
      return {j, rate:stats.ids.length ? B.rate(stats.avg,stats.max) : null};
    }).filter(t=>t.rate != null);
    return top + `<div class="toolbar">${classPicker(book,g,'analysis')}
      ${j?`<select aria-label="选择作业" data-switch="analysis-job" data-cid="${g.id}">${jobs.map(k=>option(k.id,k.title+' · '+k.date,j.id)).join('')}</select>
      ${link('job/'+j.id,'进入作业','arrow','text')}`:''}</div>` +
      (trendData.length>1 ? panel('班级历次平均得分率',trend(trendData,'班级平均得分率变化')):'') +
      (j ? report(book,j) : empty('file','这个班还没有作业','新建作业，上传答卷并完成复核后生成班级报告。',button('new-job','新建作业','plus','primary',g.id)));
  }
  function term(date) {
    const y = Number(date.slice(0,4)), m = Number(date.slice(5,7)), start = m>=9 ? y : y-1;
    return `${start}–${start+1} 学年${m>=9 || m===1?'上':'下'}学期`;
  }
  function growth(book,cid,sid,semester) {
    const g = B.findClass(book,cid) || book.classes[0];
    const top = head('成长报告','比较不同满分的作业时，统一使用得分率。');
    if (!g) return top + empty('users','请先建立班级','添加学生后即可查看个人成长记录。',button('new-class','新建班级','plus','primary'));
    const s = g.students.find(x=>x.id===sid) || B.active(g)[0] || g.students[0];
    const history = s ? B.history(book,g.id,s.id) : [];
    const terms = [...new Set(history.map(t=>term(t.j.date)))].reverse();
    const period = terms.find(t => t.slice(0,4)+t.at(-3) === semester);
    const rows = history.filter(t=>!period || term(t.j.date)===period);
    const controls = `<div class="toolbar">${classPicker(book,g,'growth')}${s?`<select aria-label="选择学生" data-switch="growth-student" data-cid="${g.id}">${g.students.map(x=>option(x.id,x.number+' '+x.name+(x.inactive?'（已移出）':''),s.id)).join('')}</select>
      <select aria-label="选择学期" data-switch="term" data-path="growth/${g.id}/${s.id}">${option('','全部学期','')}${terms.map(t=>option(t.slice(0,4)+t.at(-3),t,period?semester:'')).join('')}</select>`:''}</div>`;
    if (!s) return top + controls + empty('users','班级还没有学生','先导入名单，再为学生上传作业。',button('import','导入名单','upload','primary',g.id));
    if (!rows.length) return top + controls + empty('growth',s.name+' 还没有已复核的作业','确认第一份作业后自动生成个人记录。',link('jobs/'+g.id,'查看班级作业','file','primary'));
    const latest = rows.at(-1), delta = rows.length>1 ? B.round(latest.rate-rows[0].rate) : null;
    const questions = rows.flatMap(t=>t.questions).map(q=>({...q,sid:s.id,rate:B.rate(q.earned,q.possible)}));
    const mistakes = questions.filter(q=>q.earned<q.possible).reverse();
    return top + controls + `<div class="report">
      ${caption(s.name+' · 个人成长报告',button('growth-csv','导出记录','download','',s.id)+button('print','打印报告','printer','primary'))}
      <p class="sub">${esc(g.name)} · 学号 ${esc(s.number)} · ${esc(period||'全部学期')} · ${esc(rows[0].j.date)} 至 ${esc(latest.j.date)}</p>
      ${metrics([['已复核作业',rows.length+' 份'],['平均得分率',pct(B.mean(rows.map(r=>r.rate)))],['最近得分率',pct(latest.rate)],['相比首次',delta==null?'—':(delta>0?'+':'')+delta+' 个百分点']])}
      <div class="grid-2">${panel('得分率趋势',trend(rows,'个人历次作业得分率')+(rows.length===1?'<p class="fine">完成第二份作业后即可比较变化。</p>':''))}
      ${panel('知识点得分率',bars(B.topics(questions)))}</div>
      ${panel('建议复习',weak(questions,true))}
      ${panel('历次作业',table(['作业日期','作业','成绩','得分率','教师评语',''],[...rows].reverse().map(r=>td([esc(r.j.date),esc(r.j.title),B.scored(r.j)?r.score+' / '+r.max:B.level(r.score,r.max).label,pct(r.rate),esc(r.sub.note || '—'),link('review/'+r.j.id+'/'+s.id,'查看','','text')])).join('')))}
      ${mistakes.length?panel('错题与失分记录',table(['作业','题号与内容','原作答','参考要点','得分'],mistakes.map(({j,n,q,earned,mark})=>td([esc(j.title),esc(n+' · '+(q.topic||q.prompt||'未标注')),esc(mark.answer||'见原卷'),esc(q.ref||q.criteria),earned+' / '+B.maxOf(q)])).join(''))):''}
    </div>`;
  }
  function exportGrowth(book,cid,sid,period) {
    const label = B.findClass(book,cid)?.students.find(s=>s.id===sid)?.name || '学生';
    const rows = B.history(book,cid,sid).filter(t=>!period || term(t.j.date)===period);
    csv(label+'-成长报告',[['日期','作业','得分','满分','得分率','评语'],...rows.map(({j,score,max,rate,sub})=>[j.date,j.title,score,max,pct(rate),sub.note])]);
  }
  function exportJob(book,j,json) {
    const group = B.findClass(book,j.cid), stats = B.stats(j);
    const records = B.roster(book,j).map(s=>{
      const sub = j.subs[s.id], state = B.status(j,sub), done = state === 'done';
      const score=done?B.total(j,sub):null;
      return {number:s.number,name:s.name,status:statusMap[state][0],score,level:done?B.level(score,stats.max).label:null,
        reviewedAt:done?sub.reviewedAt:'',note:done?sub.note:'',marks:done?j.items.map(q=>sub.marks[q.id]):[]};
    });
    const practice=!B.scored(j);
    if (json) return download(j.title+'-作业分析.json',JSON.stringify({
      mode:B.jobMode(j), class:group?.name, title:j.title, date:j.date, full:stats.max, average:stats.avg, pass:stats.pass,
      questions:stats.questions, topics:B.topics(stats.questions), records
    },null,2));
    csv(j.title+'-成绩表',[['学号','姓名','状态','得分','满分',...(practice?['等级']:[]),'复核时间','评语',...j.items.map((_,i)=>'第'+(i+1)+'题')],
      ...records.map(r=>[r.number,r.name,r.status,r.score,stats.max,...(practice?[r.level]:[]),r.reviewedAt,r.note,...j.items.map((_,i)=>r.marks[i]?.score)])]);
  }
  function lesson(j) {
    const stats = B.stats(j);
    return `<p class="sub">${esc(j.title)} · 按得分率从低到高排列 · 已复核 ${stats.ids.length} 份</p>`+
      [...stats.questions].sort((a,b)=>a.rate-b.rate).map(({q,n,rate})=>
        `<details class="lesson"><summary>${tag(pct(rate),rate<60?'gold':'green')}第 ${n} 题　${esc(q.topic || (q.kind==='choice'?'单选题':'非选择题'))}</summary>
          <p>${esc(q.prompt || '请结合原题讲解。')}</p><strong>参考答案</strong><p>${esc(q.ref || q.criteria)}</p></details>`).join('');
  }
  window.BioReports = {report,analysis,growth,exportGrowth,exportJob,lesson,trend};
})(BioBook,BioUI);
