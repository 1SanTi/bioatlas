/* 生命经纬 BioAtlas — 交互逻辑 */
(function(){
  'use strict';
  var D = window.BIO_DATA;
  var $ = function(s,r){return (r||document).querySelector(s)};
  var $$ = function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};

  /* ---------- SVG 图标 ---------- */
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2C7 7 7 13 12 22c5-9 5-15 0-20Z"/><path d="M12 22c0-6 2-10 6-13M12 22c0-6-2-10-6-13"/></svg>';

  /* ---------- 渲染书架 ---------- */
  function renderShelf(){
    var box = $('#shelfGrid');
    if(!box) return;
    box.innerHTML = D.books.map(function(b){
      return '<article class="book3d" data-book="'+b.id+'" role="button" tabindex="0" aria-label="打开 '+b.title+'">'
        +'<div class="b3-cover" style="background:linear-gradient(150deg,'+b.color+','+shade(b.color,26)+')">'
        +'<span class="b3-tag">人教版 · 生物学</span>'
        +'<div class="b3-title">'+b.title.replace('生物学 · ','')+'</div>'
        +'<div class="b3-sub">'+b.subtitle+'</div>'
        +'<div class="b3-foot"><span class="b3-pages">'+b.pages+' 页 · '+b.chapters.length+' 单元</span></div>'
        +'</div><div class="b3-shadow"></div></article>';
    }).join('');
    $$('.book3d',box).forEach(function(el){
      var open=function(){Reader.open(el.getAttribute('data-book'))};
      el.addEventListener('click',open);
      el.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
    });
  }
  function shade(hex,amt){
    var n=parseInt(hex.slice(1),16),r=(n>>16)&255,g=(n>>8)&255,b=n&255;
    r=Math.min(255,r+amt);g=Math.min(255,g+amt);b=Math.min(255,b+amt);
    return '#'+((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1);
  }

  /* ---------- 渲染实验列表 / 详情 ---------- */
  var currentExp = D.experiments[0].id;
  function renderLabList(){
    var box=$('#labList'); if(!box)return;
    box.innerHTML='<h4>经典实验 · '+D.experiments.length+' 个</h4>'+D.experiments.map(function(e){
      return '<div class="lab-item'+(e.id===currentExp?' active':'')+'" data-exp="'+e.id+'">'
        +'<span class="li-ic">'+e.icon+'</span><div><div class="li-t">'+e.name+'</div><div class="li-c">'+e.category+'</div></div></div>';
    }).join('');
    $$('.lab-item',box).forEach(function(el){
      el.addEventListener('click',function(){
        currentExp=el.getAttribute('data-exp');
        renderLabList(); renderExpDetail();
      });
    });
  }
  function renderExpDetail(){
    var box=$('#labDetail'); if(!box)return;
    var e=D.experiments.filter(function(x){return x.id===currentExp})[0]||D.experiments[0];
    box.innerHTML='<div class="ld-head"><div class="ld-ic">'+e.icon+'</div><div><h3>'+e.name+'</h3>'
      +'<div class="ld-meta">'+e.chapter+'</div><span class="ld-badge">'+e.category+'</span></div></div>'
      +'<div class="ld-block"><h4>实验目标</h4><p>'+e.objective+'</p></div>'
      +'<div class="ld-block"><h4>实验用具</h4><div class="ld-chips">'+e.tools.map(function(t){return '<span class="ld-chip">'+t+'</span>'}).join('')+'</div></div>'
      +'<div class="ld-block"><h4>实验材料</h4><div class="ld-chips">'+e.materials.map(function(t){return '<span class="ld-chip">'+t+'</span>'}).join('')+'</div></div>'
      +'<div class="ld-block"><h4>操作步骤（点击逐步演练）</h4><ol id="stepList">'
      +e.steps.map(function(s,i){return '<li data-step="'+i+'" class="ld-step" style="cursor:pointer;transition:.2s">'+s+'</li>'}).join('')+'</ol></div>'
      +'<div class="ld-block"><h4>观察现象</h4><div class="ld-obs">'+e.observation+'</div></div>'
      +'<div class="ld-block"><h4>注意事项</h4><div class="ld-note">'+e.notes+'</div></div>'
      +'<div class="ld-block"><h4>3D 实验用具台 · 悬停查看立体效果</h4><div class="equip">'
      +D.equipment3D.map(function(q){return '<div class="eq-card"><span class="eq-ic">'+q.emoji+'</span><div class="eq-n">'+q.name+'</div><div class="eq-d">'+q.description+'</div></div>'}).join('')+'</div></div>';
    $$('.ld-step',box).forEach(function(li){
      li.addEventListener('click',function(){
        $$('.ld-step',box).forEach(function(x){x.style.background='';x.style.borderRadius=''});
        li.style.background='var(--green-soft)';li.style.borderRadius='8px';
      });
    });
  }

  /* ---------- 渲染模型 ---------- */
  function renderModels(){
    var box=$('#modelGrid'); if(!box)return;
    box.innerHTML=D.models.map(function(m){
      return '<article class="model-card"><div class="mc-orb" style="background:radial-gradient(circle at 32% 28%,#fff,'+m.color+')">'+m.emoji+'</div>'
        +'<div class="mc-cat">'+m.category+'</div><h4>'+m.name+'</h4><p>'+m.desc+'</p>'
        +'<div class="mc-parts">'+m.keyParts.map(function(p){return '<span class="mc-part">'+p+'</span>'}).join('')+'</div></article>';
    }).join('');
  }

  /* ---------- 渲染板块卡片 ---------- */
  function renderSections(){
    var map={textbook:'#secTextbook',exam:'#secExam',lab:'#secLab',paper:'#secPaper'};
    Object.keys(map).forEach(function(k){
      var box=$(map[k]); if(!box)return;
      var list=D.sections[k];
      box.innerHTML=list.map(function(c){
        return '<article class="sc-card"><div class="sc-ic">'+c.icon+'</div><div class="sc-tag">'+c.tag+'</div>'
          +'<h4>'+c.title+'</h4><p>'+c.desc+'</p></article>';
      }).join('');
      if(k==='paper')box.classList.add('three');
    });
  }

  /* ---------- 3D 翻页阅读器 ---------- */
  var Reader=(function(){
    var book=null, spread=0, zoom=1, busy=false, ready=false;
    var el, bookEl, imgL, imgR, flipFront, flipBack, counter, range, chapterSel, titleEl;
    function init(){
      el=$('#reader'); if(!el)return;
      if(ready)return; ready=true;
      bookEl=$('.book3d-reader',el); imgL=$('#rdLeft',el); imgR=$('#rdRight',el);
      flipFront=$('#flipFront',el); flipBack=$('#flipBack',el);
      counter=$('#rdCounter',el); range=$('#rdRange',el); chapterSel=$('#rdChapter',el);
      titleEl=$('#rdTitle',el);
      $('#rdClose',el).addEventListener('click',close);
      $('#rdPrev',el).addEventListener('click',function(){go(-1)});
      $('#rdNext',el).addEventListener('click',function(){go(1)});
      range.addEventListener('input',function(){jump(parseInt(range.value,10))});
      chapterSel.addEventListener('change',function(){jump(parseInt(chapterSel.value,10))});
      $('#rdZoomIn',el).addEventListener('click',function(){zoom=Math.min(1.6,zoom+.1);applyZoom()});
      $('#rdZoomOut',el).addEventListener('click',function(){zoom=Math.max(.7,zoom-.1);applyZoom()});
      document.addEventListener('keydown',function(e){
        if(!el.classList.contains('open'))return;
        if(e.key==='Escape')close();
        if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();go(1)}
        if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();go(-1)}
      });
      // 触摸滑动
      var tx=0;
      bookEl.addEventListener('touchstart',function(e){tx=e.touches[0].clientX},{passive:true});
      bookEl.addEventListener('touchend',function(e){
        var dx=e.changedTouches[0].clientX-tx;
        if(Math.abs(dx)>50)go(dx<0?1:-1);
      },{passive:true});
    }
    function spans(){return Math.ceil(book.pages/2)}
    function img(n){return 'assets/pages/'+book.id+'/page-'+String(n).padStart(3,'0')+'.jpg'}
    function render(){
      var left=spread*2+1, right=left+1;
      imgL.src=img(left);
      if(right<=book.pages){imgR.src=img(right);imgR.style.visibility='visible'}
      else{imgR.removeAttribute('src');imgR.style.visibility='hidden'}
      counter.textContent=(left)+(right<=book.pages?'–'+right:'')+' / '+book.pages;
      range.value=spread;
      range.max=spans()-1;
      $('#rdPrev').disabled=spread<=0;
      $('#rdNext').disabled=spread>=spans()-1;
      // 当前章节
      var ch=0;
      book.chapters.forEach(function(c,i){if(c.page<=left)ch=i});
      chapterSel.value=ch;
      applyZoom();
    }
    function applyZoom(){bookEl.style.transform='scale('+zoom+')'}
    function go(dir){
      if(busy)return;
      var ns=spread+dir;
      if(ns<0||ns>=spans())return;
      busy=true;
      var left=spread*2+1, right=left+1;
      if(dir>0){
        flipFront.src=img(right);flipBack.src=img(right+2<=book.pages?right+2:right);
        el.classList.remove('flip-prev');el.classList.add('flip-next');
        setTimeout(function(){spread=ns;render();el.classList.remove('flip-next');busy=false},600);
      }else{
        var prevRight=left-1;
        flipFront.src=img(prevRight-1>=1?prevRight-1:1);flipBack.src=img(prevRight);
        el.classList.remove('flip-next');el.classList.add('flip-prev');
        setTimeout(function(){spread=ns;render();el.classList.remove('flip-prev');busy=false},600);
      }
    }
    function jump(n){if(n<0||n>=spans())return;spread=n;render()}
    function open(bookId){
      init();
      book=D.books.filter(function(b){return b.id===bookId})[0];
      if(!book)return;
      spread=0;zoom=1;
      titleEl.innerHTML=book.title+'<small>'+book.subtitle+'</small>';
      chapterSel.innerHTML=book.chapters.map(function(c,i){return '<option value="'+i+'">'+c.title+'</option>'}).join('');
      render();
      el.classList.add('open');
      document.body.style.overflow='hidden';
    }
    function close(){el.classList.remove('open');document.body.style.overflow=''}
    return {open:open,close:close};
  })();

  /* ---------- Hero 书翻面 + 入口 ---------- */
  function initHero(){
    var b=$('#heroBook'), hint=$('#heroFlip');
    if(b&&hint){
      var flip=function(){b.classList.toggle('flipped')};
      hint.addEventListener('click',flip);
      b.addEventListener('click',flip);
      var t=setInterval(function(){if(document.visibilityState==='visible')b.classList.toggle('flipped')},4200);
    }
    var go=$('#heroRead');
    if(go)go.addEventListener('click',function(){Reader.open(D.books[0].id)});
    var go2=$('#heroLab');
    if(go2)go2.addEventListener('click',function(){location.hash='#lab'});
  }

  /* ---------- 导航 / 滚动显现 ---------- */
  function initNav(){
    var mb=$('#menuBtn'),links=$('#navLinks');
    if(mb&&links)mb.addEventListener('click',function(){links.classList.toggle('open')});
    $$('#navLinks a').forEach(function(a){a.addEventListener('click',function(){
      links.classList.remove('open');
      $$('#navLinks a').forEach(function(x){x.classList.remove('active')});
      a.classList.add('active');
    })});
    var obs=new IntersectionObserver(function(es){
      es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');obs.unobserve(e.target)}})
    },{threshold:.12});
    $$('.reveal').forEach(function(el){obs.observe(el)});
  }

  /* ---------- go 暴露给 hero ---------- */
  document.addEventListener('DOMContentLoaded',function(){
    renderShelf();renderLabList();renderExpDetail();renderModels();renderSections();
    initHero();initNav();
  });
})();
