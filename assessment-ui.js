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
  const head = (title,sub='',actions='') => `<div class="page-head"><div><h1>${esc(title)}</h1>${sub?`<p>${esc(sub)}</p>`:''}</div><div class="actions">${actions}</div></div>`;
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
  function jobRow(book,j) {
    const c = B.counts(j), group = B.findClass(book,j.cid);
    return `<a class="job-row" href="#/job/${j.id}">
      ${tile('file',c.done && c.done === c.all?'green':'blue')}
      <div class="row-title"><b>${esc(j.title)}</b><small>${esc(group?.name || '未关联班级')} · ${esc(j.date)}</small></div>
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
    table,td,meter,pct,number,date,size,person,classOptions,statusMap,badge,metrics,jobStatus,updated,jobRow,chips,download,csv};
})(BioBook);
