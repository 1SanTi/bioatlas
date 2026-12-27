/* 题库和考试中心共用目录，原卷仅在预览时从站内载入。 */
window.BioExams=function(ctx){
  'use strict';
  const {actions,views,inputs,changes,dialog,close,save,go,notify}=ctx;
  const B=BioBook,{$,esc,link,head,button,tag,field,area,select,option,search,empty,hint}=BioUI;
  const categories={zk:'中考真题',gk:'高考真题',mn:'模拟试卷',zl:'质量监测'};
  const papers=BIO_EXAM.files.filter(f=>Object.hasOwn(categories,f.folder)&&f.type==='pdf'&&f.url.startsWith('assets/papers/'));
  const find=code=>papers.find(f=>f.code===code);
  const title=f=>f.name.replace(/\.pdf$/i,'');
  ctx.examNav=()=>`<nav class="tabs"><a href="#/papers" ${ctx.route[0]==='papers'?'aria-current="page"':''}>考试中心 · ${papers.length} 份原卷</a><a href="#/bank" ${ctx.route[0]==='bank'?'aria-current="page"':''}>单题与历史作业</a></nav>`;
  ctx.sourceLink=q=>{
    const f=find(q.paper);
    return f?button('see-page',title(f)+' · 第 '+q.page+' 页 · 原题 '+q.number,'file','text source',f.code+'/'+q.page):'';
  };
  function list(query='',category=''){
    const shown=papers.filter(f=>(!category||category===f.folder)&&ctx.matches(f.name+f.code+categories[f.folder],query));
    return shown.length?`<div class="cards">${shown.map(f=>`<article class="panel bank-item">
      <div class="split">${tag(categories[f.folder],f.folder==='gk'?'blue':'green')}<small>${esc(f.code)} · ${f.pages||'多'} 页</small></div>
      <h3>${esc(title(f))}</h3>
      <div class="actions">${button('choose-paper','预览选题','search','outline',f.code)}${button('whole-paper','整卷备题','file','text',f.code)}</div>
      </article>`).join('')}</div>`:empty('search','未找到匹配试卷','可搜索地区、年份或试卷编号。');
  }
  views.papers=()=>{
    const f=find(ctx.route[1]);
    if(f)ctx.mounted=()=>actions['choose-paper'](f.code);
    return ctx.examNav()+head('从考试中心选题','按页选取原题，或把整卷作为备题资料。已有草稿将保留。',link('design',ctx.book.draft?'继续备题':'新建作业','pen','primary'))+
      `<div class="toolbar"><select id="paper-category" aria-label="试卷类型">${option('','全部试卷')+Object.entries(categories).map(([key,name])=>option(key,name)).join('')}</select>${search('搜索年份、地区或编号','paper-query')}</div>
      <div id="paper-results">${list()}</div>`;
  };
  const refresh=()=>{$('#paper-results').innerHTML=list($('#paper-query').value,$('#paper-category').value);};
  inputs.push(el=>{if(el.id==='paper-query')refresh();});
  changes.push(el=>{if(el.id==='paper-category')refresh();});
  async function fetchPaper(f,signal){
    const res=await fetch(f.url,{signal});
    if(!res.ok)throw Error('试卷下载失败，请稍后重试。');
    const blob=await res.blob();
    if(!(await blob.slice(0,5).text()).startsWith('%PDF-'))throw Error('试卷文件无效。');
    return blob;
  }
  async function include(f,items,meta,blob){
    await save(b=>{
      const d=b.draft ||= B.job(title(f));
      if(!d.title.trim())d.title=title(f);
      if(meta){
        if(d.materials.some(m=>m.paper===f.code))throw Error('草稿中已有这份试卷。');
        d.materials.push(meta);
      }
      if(items.some(q=>d.items.some(x=>x.paper===q.paper&&x.number===q.number&&x.page===q.page)))throw Error('该题已在草稿中，请勿重复添加。');
      if(d.items.length===1&&!['prompt','topic','ref','criteria'].some(k=>d.items[0][k]))d.items=[];
      d.items.push(...items);d.updated=B.now();
    },meta?new Map([[meta.id,blob]]):undefined);
    close();go('design');notify(meta?'原卷已加入资料，可提取题目或手动录入。':'已加入 '+items.length+' 道原题，请核对答案与分值。');
  }
  actions['whole-paper']=async code=>{
    const f=find(code);
    const blob=await ctx.run('正在载入原卷',signal=>fetchPaper(f,signal));
    const meta={id:B.id(),name:f.name,size:blob.size,type:'application/pdf',role:'paper',paper:f.code};
    await include(f,[],meta,blob);
  };
  actions['see-page']=val=>{
    const [code,page]=val.split('/');return preview(find(code),Number(page),true);
  };
  actions['choose-paper']=code=>preview(find(code),1,false);
  function preview(f,start,readonly){
    let doc,loader,page=1,seq=0,closed=false;
    const queue=[];
    const form=readonly?'':`<div class="paper-fields">
      ${field('no','原卷题号','','placeholder="如 3 或 26（1）" maxlength="28"')}
      ${select('kind','题型',option('choice','单选题')+option('text','填空 / 解答'))}
      ${area('prompt','题干或说明（选填）','','rows="3" placeholder="可选取原卷文字，扫描卷可保留页码和题号"')}
      ${field('ref','参考答案（可稍后补）','','placeholder="单选填 A 至 D"')}
      ${field('max','分值',2,'type="number" min="0.01" step="0.01" required')}
      ${button('basket-add','加入选题篮','plus','outline')}<div id="basket"></div></div>`;
    dialog(title(f),`<div class="${readonly?'':'paper-grid'}"><div>
      <div class="toolbar">${button('paper-prev','上一页')}<b id="page-no">正在读取试卷…</b>${button('paper-next','下一页')}</div>
      <div id="pdf-page" class="pdf-page"></div></div>${form}</div>`,readonly?'':'带入备题草稿',readonly?null:async d=>{
        if(d.get('no').trim())add();
        if(!queue.length)throw Error('请填写原卷题号。');
        await include(f,queue);
      },{wide:'wide paper-dialog',cleanup:()=>{closed=true;loader?.destroy();}});
    const box=$('#pdf-page'), label=$('#page-no');
    async function show(n){
      if(!doc||closed||n<1||n>doc.numPages)return;
      const token=++seq;page=n;
      label.textContent=n+' / '+doc.numPages+' 页';
      box.textContent='正在加载…';
      const p=await doc.getPage(n);
      const cv=document.createElement('canvas'),vp=p.getViewport({scale:1400/p.getViewport({scale:1}).width});
      cv.width=vp.width;cv.height=vp.height;
      await p.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;
      if(token!==seq||closed)return;
      box.replaceChildren(cv);box.scrollTop=0;
      cv.onclick=()=>cv.classList.toggle('large');
      const content=await p.getTextContent();
      if(token!==seq||closed)return;
      const text=content.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('').trim();
      if(!readonly&&text){
        const details=document.createElement('details');details.innerHTML='<summary>从本页复制题干</summary><pre class="preserve"></pre>';
        $('pre',details).textContent=text;box.prepend(details);
      }
    }
    actions['paper-prev']=()=>show(page-1);
    actions['paper-next']=()=>show(page+1);
    function draw(){
      $('#basket').innerHTML=queue.map((q,i)=>button('basket-remove','第 '+q.page+' 页 · '+q.number,'close','text',i)).join('');
    }
    function add(){
      const form=$('#modal-form'),d=new FormData(form),number=d.get('no').trim(),kind=d.get('kind'),ref=d.get('ref').trim();
      if(!doc||!$('canvas',box))throw Error('请等待当前页加载完成。');
      if(!number||!form.reportValidity())throw Error('请核对题号与分值。');
      if(kind==='choice'&&ref&&!/^[A-D]$/i.test(ref))throw Error('单选题答案请填 A 至 D。');
      if(queue.some(q=>q.page===page&&q.number===number))throw Error('此题已在选题篮。');
      queue.push(B.question({paper:f.code,page,number,kind,prompt:d.get('prompt').trim()||title(f)+' · 第 '+page+' 页第 '+number+' 题',
        ref:kind==='choice'?ref.toUpperCase():ref,max:Number(d.get('max'))}));
      for(const name of ['no','ref','prompt'])form.elements[name].value='';
      ctx.setModalDirty();draw();
    }
    actions['basket-add']=add;
    actions['basket-remove']=i=>{queue.splice(Number(i),1);draw();};
    (async()=>{
      const pdf=await import('./vendor/pdfjs/pdf.min.mjs');
      pdf.GlobalWorkerOptions.workerSrc='./vendor/pdfjs/pdf.worker.min.mjs';
      if(closed)return;
      loader=pdf.getDocument({url:f.url,isEvalSupported:false,useSystemFonts:true});
      doc=await loader.promise;await show(Math.min(start,doc.numPages));
    })().catch(()=>{if(!closed)label.textContent='原卷加载失败，请稍后重试';});
  }
};
