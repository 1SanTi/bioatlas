/* 题库和考试中心共用目录，原卷仅在预览时从站内载入。 */
window.BioExams=function(ctx){
  'use strict';
  const {actions,views,inputs,changes,dialog,close,save,go,notify}=ctx;
  const B=BioBook,{$,$$,esc,link,head,button,tag,field,area,select,option,search,empty,hint}=BioUI;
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
  async function fetchPaper(f,signal,progress){
    const urls=[f.url,'https://cdn.jsdelivr.net/gh/1SanTi/bioatlas@main/'+f.url];
    for(const [i,url] of urls.entries()){
      const attempt=new AbortController();
      const stop=()=>attempt.abort();
      signal.throwIfAborted();
      signal.addEventListener('abort',stop);
      const timer=setTimeout(stop,i?60000:20000);
      try{
        const status=i?'正在从备用站点下载':'正在下载原卷';
        progress(status+'…');
        const res=await fetch(url,{signal:attempt.signal,credentials:'omit'});
        if(!res.ok)throw Error('HTTP '+res.status);
        const reader=res.body.getReader(),chunks=[];
        let size=0;
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          chunks.push(value);size+=value.length;
          progress(status+' · '+Math.ceil(size/1024)+' KB');
        }
        const blob=new Blob(chunks,{type:'application/pdf'});
        if(await blob.slice(0,5).text()!=='%PDF-')throw Error('试卷文件无效');
        return blob;
      }catch(e){
        signal.throwIfAborted();
        if(i)throw Error('原卷下载失败，请检查网络后重试。');
      }finally{
        clearTimeout(timer);signal.removeEventListener('abort',stop);
      }
    }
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
    const blob=await ctx.run('正在载入原卷',(signal,progress)=>fetchPaper(f,signal,progress));
    const meta={id:B.id(),name:f.name,size:blob.size,type:'application/pdf',role:'paper',paper:f.code};
    await include(f,[],meta,blob);
  };
  actions['see-page']=val=>{
    const [code,page]=val.split('/');return preview(find(code),Number(page),true);
  };
  actions['choose-paper']=code=>preview(find(code),1,false);
  function preview(f,start,readonly){
    let doc,loader,controller,page=start,seq=0,closed=false,totalPages=0;
    const queue=[];
    const form=readonly?'':`<div class="paper-fields">
      ${field('no','原卷题号','','placeholder="如 3 或 26（1）" maxlength="28"')}
      ${select('kind','题型',['choice','multi','judge','fill','short','material','experiment'].map(k=>option(k,B.KINDS[k])).join(''))}
      ${area('prompt','题干或说明（选填）','','rows="3" placeholder="可选取原卷文字，扫描卷可保留页码和题号"')}
      ${field('ref','参考答案（可稍后补）','','placeholder="单选 A–D；多选如 ABD；判断 对/错；其余填要点"')}
      ${field('max','分值',2,'type="number" min="0.01" step="0.01" required')}
      ${button('basket-add','加入选题篮','plus','outline')}<div id="basket"></div></div>`;
    dialog(title(f),`<div class="paper-viewer"><div class="${readonly?'':'paper-grid'}"><div>
      <div class="toolbar paper-toolbar"><b id="page-no" aria-live="polite">正在读取试卷…</b><span class="spacer"></span>
        <small class="pan-tip">双指 / 滚轮缩放</small>
        ${button('paper-zoom','100%','','zoom-readout','0','title="还原为 100%" aria-label="当前缩放比例，点击还原"')}
        ${document.fullscreenEnabled?button('paper-full','全屏','scan','text'):''}
      </div>
      <div id="pdf-page" class="pdf-page" tabindex="0" aria-label="原卷连续预览"><p class="preview-loading">正在读取试卷…</p></div></div>${form}</div></div>`,readonly?'':'带入备题草稿',readonly?null:async d=>{
        if(d.get('no').trim())add();
        if(!queue.length)throw Error('请填写原卷题号。');
        await include(f,queue);
      },{wide:'wide paper-dialog preview-dialog',cleanup:()=>{closed=true;controller?.abort();loader?.destroy();}});
    const box=$('#pdf-page'), label=$('#page-no');
    BioMedia.zoomable(box,{readout:()=>$('#paper-zoom')});
    async function load(){
      const current=controller=new AbortController();
      current.signal.addEventListener('abort',retry,{once:true});
      const timer=setTimeout(()=>current.abort(),90000);
      const progress=msg=>{if(!closed&&!current.signal.aborted)label.textContent=msg;};
      box.replaceChildren();
      try{
        const suffix=tries++?'?retry='+Date.now():'';
        const [pdf,blob]=await Promise.all([
          import('./vendor/pdfjs/pdf.min.mjs'+suffix),
          fetchPaper(f,current.signal,progress).then(file=>{progress('正在准备阅读器…');return file;})
        ]);
        current.signal.throwIfAborted();
        pdf.GlobalWorkerOptions.workerSrc='./vendor/pdfjs/pdf.worker.min.mjs'+suffix;
        progress('正在解析原卷…');
        const data=await blob.arrayBuffer();
        current.signal.throwIfAborted();
        loader=pdf.getDocument({data,isEvalSupported:false,useSystemFonts:true});
        const loaded=await loader.promise;
        current.signal.throwIfAborted();
        doc=loaded;
        await showAll();
      }catch(e){
        if(!current.signal.aborted)current.abort();
      }finally{clearTimeout(timer);}
    }
    async function showAll(){
      const token=++seq;
      box.replaceChildren();
      const total=totalPages=doc.numPages;
      for(let n=1;n<=total;n++){
        if(token!==seq||closed)return;
        label.textContent='正在加载 '+n+' / '+total+' 页…';
        const p=await doc.getPage(n);
        const base=p.getViewport({scale:1});
        const vp=p.getViewport({scale:Math.min(1600, 1600/base.width)});
        const cv=document.createElement('canvas');
        cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
        await p.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;
        if(token!==seq||closed)return;
        const sheet=document.createElement('div');
        sheet.className='pdf-sheet';sheet.dataset.page=n;
        const content=await p.getTextContent().catch(()=>({items:[]}));
        const text=content.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('').trim();
        if(!readonly&&text){
          const details=document.createElement('details');
          details.innerHTML='<summary>从本页复制题干</summary><pre class="preserve"></pre>';
          $('pre',details).textContent=text;
          sheet.append(details);
        }
        sheet.append(cv);
        p.cleanup();
        box.append(sheet);
        if(n===1)box.scrollTop=0;
      }
      page=Math.min(start,total);
      label.textContent='第 '+page+' / '+total+' 页 · 连续滚动';
      if(start>1){
        const target=$('.pdf-sheet[data-page="'+start+'"]',box);
        if(target){
          const br=box.getBoundingClientRect(),tr=target.getBoundingClientRect();
          box.scrollTop+=tr.top-br.top;
        }
      }
    }
    function currentPage(){
      const sheets=$$('.pdf-sheet',box);
      if(!sheets.length)return page;
      const br=box.getBoundingClientRect(),mid=br.top+Math.min(br.height*0.32,220);
      let best=page,bestDist=Infinity;
      for(const s of sheets){
        const r=s.getBoundingClientRect();
        const d=r.top<=mid&&r.bottom>=mid?0:Math.min(Math.abs(r.top-mid),Math.abs(r.bottom-mid));
        if(d<bestDist){bestDist=d;best=Number(s.dataset.page)||page;}
      }
      return best;
    }
    box.addEventListener('scroll',()=>{
      if(!doc||!totalPages)return;
      const next=currentPage();
      if(next!==page){page=next;label.textContent='第 '+page+' / '+totalPages+' 页 · 连续滚动';}
    },{passive:true});
    actions['paper-zoom']=step=>$('#pdf-page')?.__paperZoom?.zoomAt(Number(step));
    actions['paper-full']=()=>BioMedia.toggleFull('.paper-viewer');
    const fsHandler=()=>{
      if(closed){document.removeEventListener('fullscreenchange',fsHandler);return;}
      const btn=$('[data-do=paper-full]');
      if(btn)btn.textContent=document.fullscreenElement?'退出全屏':'全屏';
    };
    document.addEventListener('fullscreenchange',fsHandler);
    function draw(){
      $('#basket').innerHTML=queue.map((q,i)=>button('basket-remove','第 '+q.page+' 页 · '+q.number,'close','text',i)).join('');
    }
    function add(){
      const form=$('#modal-form'),d=new FormData(form),number=d.get('no').trim(),kind=d.get('kind'),ref=d.get('ref').trim();
      if(!doc||!$('canvas',box))throw Error('请等待试卷加载完成。');
      page=currentPage();
      label.textContent='第 '+page+' / '+totalPages+' 页 · 连续滚动';
      if(!number||!form.reportValidity())throw Error('请核对题号与分值。');
      const clean=B.cleanRef({kind},ref);
      if(ref&&B.isObjective({kind})&&!clean)throw Error('参考答案格式与题型不符，请重新填写。');
      if(queue.some(q=>q.page===page&&q.number===number))throw Error('此题已在选题篮。');
      queue.push(B.question({paper:f.code,page,number,kind,prompt:d.get('prompt').trim()||title(f)+' · 第 '+page+' 页第 '+number+' 题',
        ref:B.isObjective({kind})?clean:ref,max:Number(d.get('max'))}));
      for(const name of ['no','ref','prompt'])form.elements[name].value='';
      ctx.setModalDirty();draw();
    }
    actions['basket-add']=add;
    actions['basket-remove']=i=>{queue.splice(Number(i),1);draw();};
    let tries=0;
    function retry(){
      if(closed)return;
      ++seq;doc=null;loader?.destroy();loader=null;
      label.textContent='原卷加载失败或超时';
      box.innerHTML=button('retry-paper','重新加载','file','outline');
    }
    actions['retry-paper']=load;
    load();
  }
};
