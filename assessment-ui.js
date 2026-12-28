/* 工作台公用视图。外部输入只作为转义后的文本或表单值插入。 */
(function (B) {
  'use strict';
  const $ = (s,p=document) => p.querySelector(s);
  const $$ = (s,p=document) => [...p.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => name ? `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>` : '';
  const button = (action,label,ic='',style='',val='',attrs='') =>
    `<button type="button" class="btn ${style}" data-do="${action}" data-val="${esc(val)}" ${attrs}>${icon(ic)}${esc(label)}</button>`;
  const link = (path,label,ic='',style='') => `<a class="btn ${style}" href="#/${esc(path)}">${icon(ic)}${esc(label)}</a>`;
  const tool = (action,label,ic,val='',style='') => button(action,'',ic,'icon-only '+style,val,`title="${esc(label)}" aria-label="${esc(label)}"`);
  const option = (val,label,selected) => `<option value="${esc(val)}"${String(val) === String(selected) ? ' selected':''}>${esc(label)}</option>`;
  const field = (name,title,value='',attrs='') => `<label class="field">${esc(title)}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const select = (name,title,options,attrs='') => `<label class="field">${esc(title)}<select name="${name}" ${attrs}>${options}</select></label>`;
  const area = (name,title,value='',attrs='') => `<label class="field">${esc(title)}<textarea name="${name}" ${attrs}>${esc(value)}</textarea></label>`;
  const check = (name,label,checked=false,attrs='') => `<label class="check"><input type="checkbox" name="${name}" ${checked?'checked':''} ${attrs}><span>${esc(label)}</span></label>`;
  const search = (label,id='filter') => `<label class="search">${icon('search')}<input id="${id}" type="search" aria-label="${esc(label)}" placeholder="${esc(label)}" autocomplete="off"></label>`;
  const tag = (label,tone='gray') => `<span class="tag ${tone}">${esc(label)}</span>`;
  const tile = (ic,tone='green') => `<span class="tile ${tone}">${icon(ic)}</span>`;
  const head = (title,sub='',actions='',extra='') => `<div class="page-head"><div><h1>${esc(title)}${extra||''}</h1>${sub?`<p>${esc(sub)}</p>`:''}</div><div class="actions">${actions}</div></div>`;
  const caption = (title,actions='') => `<div class="caption"><h2>${esc(title)}</h2><div class="actions">${actions}</div></div>`;
  const panel = (title,body,actions='',style='') => `<section class="panel ${style}">${caption(title,actions)}${body}</section>`;
  const empty = (ic,title,desc='',actions='') => `<div class="empty">${tile(ic)}<h3>${esc(title)}</h3>${desc?`<p>${esc(desc)}</p>`:''}${actions?`<div class="actions">${actions}</div>`:''}</div>`;
  const hint = (text,actions='',tone='') => `<div class="notice ${tone}">${icon(tone==='warn'?'clock':'compass')}<span>${esc(text)}</span>${actions}</div>`;
  const table = (cols,rows,style='') => `<div class="table-wrap ${style}"><table><thead><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  const td = cells => `<tr>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`;
  const meter = (value,tone='') => `<div class="meter ${tone}"><i style="width:${Math.max(0,Math.min(100,value||0))}%"></i></div>`;
  const pct = n => n == null ? '—' : B.round(n) + '%';
  const number = n => n == null ? '—' : B.round(n);
  const date = iso => iso ? new Date(iso).toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}) : '—';
  const size = bytes => bytes >= 1048576 ? (bytes/1048576).toFixed(1)+' MB' : Math.max(1,Math.round(bytes/1024))+' KB';
  const person = s => `<div class="person"><span class="avatar">${esc([...s.name][0])}</span><span><b>${esc(s.name)}</b><small>${esc(s.number)}</small></span></div>`;
  const classOptions = (book,id,first='') => (first ? option('',first,id) : '') + book.classes.map(g => option(g.id,g.name,id)).join('');
  const statusMap = {missing:['未提交','gray'], waiting:['待补答案','gold'], grade:['待批改','blue'], review:['待复核','gold'], done:['已复核','green']};
  const badge = status => tag(...statusMap[status]);
  const metrics = (values,style='') => `<div class="metrics ${style}" style="--count:${values.length}">${values.map(([label,value,ic,tone,path])=>
    `<${path?'a href="#/'+esc(path)+'"':'div'} class="metric">${ic?tile(ic,tone):''}<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div></${path?'a':'div'}>`).join('')}</div>`;
  const jobStatus = (j,c=B.counts(j)) => j.archived ? tag('已归档') : !j.cid || !c.all ? tag('草稿') :
    c.done === c.all ? tag('全部复核','green') : !B.ready(j) ? tag('待补答案','gold') :
    c.review ? tag(c.review+' 份待复核','gold') : c.grade ? tag('待批改','blue') : tag('收卷中','blue');
  const updated = list => [...list].sort((a,b)=>b.updated.localeCompare(a.updated));
  function evalSummary(j) {
    const s = B.stats(j);
    if (!s.ids.length) return null;
    const practice = !B.scored(j), lvl = B.level(s.avg, s.max);
    return {n:s.ids.length, practice, level:lvl.label, tone:lvl.tone, rate:Math.round(B.rate(s.avg, s.max)), avg:B.round(s.avg), max:s.max};
  }
  function jobEvalTag(j) {
    const e = evalSummary(j);
    if (!e) return '';
    return `<span class="title-eval" title="按 ${e.n} 份已复核答卷统计">${e.practice ? `平均等级 <b class="tone-${e.tone}">${esc(e.level)}</b> · 正确率 ${e.rate}%` : `平均 <b>${esc(e.avg)}</b> / ${esc(e.max)} 分`}<small>${e.n} 人已复核</small></span>`;
  }
  function jobEvalShort(j) {
    const e = evalSummary(j);
    if (!e) return '';
    return `<span class="title-eval mini">${e.practice ? `平均 <b class="tone-${e.tone}">${esc(e.level)}</b> · ${e.rate}%` : `平均 <b>${esc(e.avg)}</b> / ${esc(e.max)} 分`}</span>`;
  }
  function subEvalTag(j, sub, id='title-eval') {
    const ev = B.evaluation(j, sub), attr = id ? ` id="${esc(id)}"` : '';
    const judgedAll = j.items.length && j.items.every(q => B.hasScore(q, sub?.marks?.[q.id]));
    if (judgedAll) return `<span class="title-eval"${attr}>${ev.practice ? `练习评价 <b class="tone-${ev.tone}">${esc(ev.level)}</b><small>正确率 ${Math.round(ev.rate)}%</small>` : `得分 <b>${esc(ev.total)}</b> / ${esc(ev.max)} 分`}</span>`;
    if (ev.judged) return `<span class="title-eval"${attr}>已评 <b>${ev.judged}</b> / ${j.items.length} 题</span>`;
    return `<span class="title-eval muted"${attr}>${ev.practice ? '待评等级' : '待评分'}</span>`;
  }
  function jobRow(book,j) {
    const c = B.counts(j), group = B.findClass(book,j.cid);
    return `<a class="job-row" href="#/job/${j.id}">
      ${tile('file',c.done && c.done === c.all?'green':'blue')}
      <div class="row-title"><b>${esc(j.title)}</b><small>${esc(group?.name || '未关联班级')} · ${esc(j.date)} ${jobEvalShort(j)}</small></div>
      <div class="row-progress"><small>提交 ${c.sent}/${c.all}　复核 ${c.done}/${c.all}</small>${meter(B.rate(c.sent,c.all))}</div>
      ${jobStatus(j,c)}${icon('next')}</a>`;
  }
  function chips(tabs,selected) {
    return `<div class="chips">${tabs.map(([val,name,count]) =>
      button('filter',name + (count==null?'':' '+count),'',val===selected?'chip selected':'chip',val,`aria-pressed="${val===selected}"`)).join('')}</div>`;
  }
  function download(name,content,type='application/json') {
    const blob = content instanceof Blob ? content : new Blob([content],{type});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name.replace(/[\\/:*?"<>|]/g,'-');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  function csv(name,rows) {
    const cell = value => {
      let text = String(value ?? '');
      if (/^[\s]*[=+\-@＝＋－＠]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g,'""') + '"';
    };
    download(name+'.csv','\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
  }
  window.BioUI = {$,$$,esc,icon,button,tool,link,field,area,select,check,search,option,tag,tile,head,caption,panel,empty,hint,
    table,td,meter,pct,number,date,size,person,classOptions,statusMap,badge,metrics,jobStatus,updated,jobRow,jobEvalTag,jobEvalShort,subEvalTag,chips,download,csv,
    enhance,closePop};

  // ---- 自定义下拉与日期选择：替换系统简陋弹层，统一样式与动效 ----
  let openPop = null, enhanceRaf = 0;
  function closePop(){
    if(!openPop)return;
    const {trigger,backdrop,menu,keydown}=openPop;
    document.removeEventListener('keydown',keydown,true);
    trigger?.classList.remove('open');
    trigger?.setAttribute('aria-expanded','false');
    backdrop?.classList.remove('show');
    menu?.classList.remove('show');
    const current=openPop; openPop=null;
    setTimeout(()=>{backdrop?.remove();menu?.remove();},180);
  }
  document.addEventListener('pointerdown',e=>{
    if(!openPop)return;
    if(openPop.trigger?.contains(e.target)||openPop.menu?.contains(e.target))return;
    if(openPop.backdrop===e.target)return;
    closePop();
  },true);
  window.addEventListener('resize',closePop);
  window.addEventListener('scroll',e=>{if(openPop&&!openPop.menu?.contains(e.target))closePop();},true);
  function popHost(trigger){return trigger.closest('dialog[open]')||document.body;}
  function unwrapField(el){
    const label=el.closest('label.field');
    if(!label)return {title:el.getAttribute('aria-label')||''};
    const wrap=document.createElement('div');
    wrap.className=label.className;
    const title=document.createElement('span');
    title.className='field-label';
    let text='';
    for(const n of [...label.childNodes]){
      if(n===el)continue;
      if(n.nodeType===3){text+=n.textContent;}
      else if(n.nodeType===1){
        if(n.classList.contains('field-label'))text+=n.textContent;
        else wrap.append(n);
      }
    }
    title.textContent=text.trim();
    wrap.append(title);
    label.replaceWith(wrap);
    wrap.append(el);
    return {title:title.textContent};
  }
  function showPop(host,menu,backdrop){
    host.append(backdrop,menu);
    requestAnimationFrame(()=>{backdrop.classList.add('show');menu.classList.add('show');});
  }
  function placePop(menu,trigger,width){
    const r=trigger.getBoundingClientRect(), vw=innerWidth, vh=innerHeight;
    const w=Math.min(Math.max(width||r.width,Math.max(r.width,190)),vw-16);
    menu.style.width=w+'px';
    menu.style.left=Math.max(8,Math.min(r.left,vw-w-8))+'px';
    menu.style.top='0px';
    const h=menu.getBoundingClientRect().height;
    let top=r.bottom+6;
    if(top+h>vh-8)top=Math.max(8,r.top-h-6);
    menu.style.top=Math.round(top)+'px';
    menu.style.transformOrigin=(top<r.top?'bottom':'top')+' center';
  }
  function keyNav(menu,trigger,onPick){
    return e=>{
      const items=[...menu.querySelectorAll('.select-option,.cal-day:not(:disabled)')].filter(x=>x.offsetParent!==null);
      const idx=items.indexOf(document.activeElement);
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePop();trigger.focus();return;}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        if(!items.length)return;
        const next=e.key==='ArrowDown'?(idx+1)%items.length:(idx-1+items.length)%items.length;
        items[next].focus();
      }else if(e.key==='Home'&&items.length){e.preventDefault();items[0].focus();}
      else if(e.key==='End'&&items.length){e.preventDefault();items[items.length-1].focus();}
    };
  }
  function setupSelect(el){
    if(el.dataset.custom)return;
    el.dataset.custom='1';
    if(el.required){el.dataset.required='1';el.required=false;}
    const info=unwrapField(el);
    el.tabIndex=-1;el.setAttribute('aria-hidden','true');
    const btn=document.createElement('button');
    btn.type='button';btn.className='select-trigger';
    btn.setAttribute('aria-haspopup','listbox');btn.setAttribute('aria-expanded','false');
    if(el.dataset.required)btn.setAttribute('aria-required','true');
    if(info.title)btn.setAttribute('aria-label',info.title);
    btn.innerHTML='<span class="select-value"></span>'+icon('next');
    el.after(btn);
    const valueNode=$('.select-value',btn);
    function sync(){
      const opt=el.options[el.selectedIndex];
      const text=opt?opt.textContent:'请选择';
      if(valueNode.textContent!==text)valueNode.textContent=text;
      btn.classList.toggle('placeholder',!el.value&&!opt?.textContent?.trim());
      btn.disabled=el.disabled;
      if(el.value)btn.classList.remove('invalid','shake');
    }
    el.addEventListener('change',sync);
    el.addEventListener('input',sync);
    sync();
    btn.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      if(el.disabled)return;
      if(openPop?.trigger===btn){closePop();return;}
      closePop();
      openSelect(el,btn);
    });
  }
  function openSelect(el,btn){
    const host=popHost(btn);
    const backdrop=document.createElement('div');backdrop.className='ui-backdrop';
    const menu=document.createElement('div');menu.className='select-menu';menu.setAttribute('role','listbox');
    menu.setAttribute('aria-label',btn.getAttribute('aria-label')||'选项');
    const options=[...el.options];
    menu.innerHTML=options.map((o,i)=>`<button type="button" class="select-option${i===el.selectedIndex?' selected':''}" data-i="${i}" role="option" aria-selected="${i===el.selectedIndex}" style="--i:${Math.min(i,12)}" ${o.disabled?'disabled':''}><span>${esc(o.textContent)}</span>${i===el.selectedIndex?icon('check'):''}</button>`).join('');
    const sheet=matchMedia('(max-width:600px)').matches;
    if(sheet)menu.classList.add('sheet');
    backdrop.addEventListener('click',closePop);
    const keydown=keyNav(menu,btn);
    document.addEventListener('keydown',keydown,true);
    btn.classList.add('open');btn.setAttribute('aria-expanded','true');
    showPop(host,menu,backdrop);
    if(!sheet)placePop(menu,btn);
    const selected=menu.querySelector('.select-option.selected')||menu.querySelector('.select-option:not(:disabled)');
    setTimeout(()=>selected?.focus({preventScroll:true}),40);
    openPop={trigger:btn,backdrop,menu,keydown};
    menu.addEventListener('click',e=>{
      const b=e.target.closest('.select-option');
      if(!b||b.disabled)return;
      const idx=Number(b.dataset.i);
      if(idx!==el.selectedIndex){
        el.selectedIndex=idx;
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
      }
      b.classList.add('chosen');
      setTimeout(closePop,120);
    });
    menu.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){
        const b=e.target.closest('.select-option');
        if(b){e.preventDefault();b.click();}
      }
    });
  }
  const pad=n=>String(n).padStart(2,'0');
  const isoDate=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  function parseIso(v){
    const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(v||'');
    if(!m)return null;
    const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
    return Number.isNaN(d.getTime())?null:d;
  }
  function setupDate(el){
    if(el.dataset.custom)return;
    el.dataset.custom='1';
    if(el.required){el.dataset.required='1';el.required=false;}
    const info=unwrapField(el);
    el.tabIndex=-1;el.setAttribute('aria-hidden','true');
    const btn=document.createElement('button');
    btn.type='button';btn.className='date-trigger';
    btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-expanded','false');
    if(el.dataset.required)btn.setAttribute('aria-required','true');
    if(info.title)btn.setAttribute('aria-label',info.title);
    btn.innerHTML=icon('date')+'<span class="date-value"></span>'+icon('next');
    el.after(btn);
    const valueNode=$('.date-value',btn);
    function sync(){
      const d=parseIso(el.value);
      const text=d?d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日':'请选择日期';
      if(valueNode.textContent!==text)valueNode.textContent=text;
      btn.classList.toggle('placeholder',!d);
      btn.disabled=el.disabled;
      if(d)btn.classList.remove('invalid','shake');
    }
    el.addEventListener('change',sync);
    el.addEventListener('input',sync);
    sync();
    btn.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      if(el.disabled)return;
      if(openPop?.trigger===btn){closePop();return;}
      closePop();
      openDate(el,btn);
    });
  }
  function openDate(el,btn){
    const host=popHost(btn);
    const backdrop=document.createElement('div');backdrop.className='ui-backdrop';
    const menu=document.createElement('div');menu.className='date-menu';
    let view=parseIso(el.value)||new Date();
    view=new Date(view.getFullYear(),view.getMonth(),1);
    const min=el.min||'', max=el.max||'';
    const keydown=keyNav(menu,btn);
    document.addEventListener('keydown',keydown,true);
    btn.classList.add('open');btn.setAttribute('aria-expanded','true');
    backdrop.addEventListener('click',closePop);
    const sheet=matchMedia('(max-width:600px)').matches;
    if(sheet)menu.classList.add('sheet');
    function render(){
      const y=view.getFullYear(),m=view.getMonth(),today=isoDate(new Date()),selected=el.value;
      const first=new Date(y,m,1), start=(first.getDay()+6)%7, days=new Date(y,m+1,0).getDate();
      const prevDays=new Date(y,m,0).getDate();
      const cells=[];
      for(let i=0;i<42;i++){
        const dayNum=i-start+1;
        let date,out=false;
        if(dayNum<1){date=new Date(y,m-1,prevDays+dayNum);out=true;}
        else if(dayNum>days){date=new Date(y,m+1,dayNum-days);out=true;}
        else date=new Date(y,m,dayNum);
        const iso=isoDate(date), disabled=(min&&iso<min)||(max&&iso>max);
        cells.push(`<button type="button" class="cal-day${out?' out':''}${iso===selected?' selected':''}${iso===today?' today':''}" data-date="${iso}" style="--i:${i}" ${disabled?'disabled':''} aria-label="${date.getFullYear()}年${date.getMonth()+1}月${date.getDate()}日${iso===today?' 今天':''}"><span>${date.getDate()}</span></button>`);
      }
      menu.innerHTML=`<div class="cal-head"><button type="button" class="icon-only cal-prev" aria-label="上个月">${icon('back')}</button><strong>${y}年${m+1}月</strong><button type="button" class="icon-only cal-next" aria-label="下个月">${icon('next')}</button></div>
        <div class="cal-week">${['一','二','三','四','五','六','日'].map(d=>'<span>'+d+'</span>').join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
        <div class="cal-foot"><span>点击日期选择</span><button type="button" class="btn text cal-today">今天</button></div>`;
      menu.classList.add('ready');
    }
    render();
    showPop(host,menu,backdrop);
    if(!sheet)placePop(menu,btn,296);
    setTimeout(()=>menu.querySelector('.cal-day.selected')?.focus({preventScroll:true}),40);
    openPop={trigger:btn,backdrop,menu,keydown};
    menu.addEventListener('click',e=>{
      const prev=e.target.closest('.cal-prev'), next=e.target.closest('.cal-next'), today=e.target.closest('.cal-today');
      if(prev){view=new Date(view.getFullYear(),view.getMonth()-1,1);render();return;}
      if(next){view=new Date(view.getFullYear(),view.getMonth()+1,1);render();return;}
      if(today){
        const now=new Date();
        if((min&&isoDate(now)<min)||(max&&isoDate(now)>max))return;
        choose(isoDate(now));return;
      }
      const day=e.target.closest('.cal-day');
      if(day&&!day.disabled)choose(day.dataset.date);
    });
    function choose(value){
      if(el.value!==value){
        el.value=value;
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
      }
      const picked=menu.querySelector('.cal-day.selected')||menu.querySelector('.cal-day[data-date="'+value+'"]');
      picked?.classList.add('picked');
      setTimeout(closePop,130);
    }
  }
  function enhance(root=document){
    if(!root?.querySelectorAll)return;
    root.querySelectorAll('select:not([data-custom])').forEach(setupSelect);
    root.querySelectorAll('input[type=date]:not([data-custom])').forEach(setupDate);
    root.querySelectorAll('select[data-custom]').forEach(el=>{
      const btn=el.nextElementSibling;
      if(!btn?.classList.contains('select-trigger'))return;
      const opt=el.options[el.selectedIndex], text=opt?opt.textContent:'请选择', node=$('.select-value',btn);
      if(node&&node.textContent!==text)node.textContent=text;
      btn.classList.toggle('placeholder',!el.value&&!opt?.textContent?.trim());
      btn.disabled=el.disabled;
      if(el.value)btn.classList.remove('invalid','shake');
    });
    root.querySelectorAll('input[type=date][data-custom]').forEach(el=>{
      const btn=el.nextElementSibling;
      if(!btn?.classList.contains('date-trigger'))return;
      const d=parseIso(el.value), text=d?d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日':'请选择日期', node=$('.date-value',btn);
      if(node&&node.textContent!==text)node.textContent=text;
      btn.classList.toggle('placeholder',!d);
      btn.disabled=el.disabled;
      if(d)btn.classList.remove('invalid','shake');
    });
  }
  function startEnhancer(){
    enhance(document);
    new MutationObserver(()=>{
      if(enhanceRaf)return;
      enhanceRaf=requestAnimationFrame(()=>{enhanceRaf=0;enhance(document);});
    }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','value','min','max']});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startEnhancer);
  else startEnhancer();
})(BioBook);
