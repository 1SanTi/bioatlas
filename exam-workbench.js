/* ============================================================
   BIoatlas · 命题析评工作台（考 · 命 · 析 · 评）
   - 题库：命题入库（单选/多选/判断/填空/简答）
   - 组卷：选题、智能组卷、导出试卷、生成 OMR 答题卡
   - 批改：客观题自动判分；填空/简答 本地要点匹配 或 兼容 OpenAI 协议的 AI 评分
           扫描/拍照答题卡：栅格化 → 局部自适应二值化 → 气泡暗度采样 → 置信度 → 低置信度进复核队列
   - 析评：平均分、及格率、分数段分布、逐题得分率、知识点掌握度、讲评建议、CSV 导出
   数据全部保存在本机浏览器 localStorage，不上传服务器。
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'bioatlas.wk.v1';
  var AIKEY = 'bioatlas.wk.ai';
  var LS_PANEL = 'bioatlas.wk.ui';

  /* ---------------- 内置示例题库（人教版初中生物） ---------------- */
  var SEED = [
    { type: 'single', kp: '种子萌发', diff: 1, score: 2, stem: '种子萌发所需的外界条件不包括（　）', opts: ['适宜的温度', '一定的水分', '充足的空气', '充足的光照'], ans: 'D', ana: '种子萌发需要适宜的温度、一定的水分和充足的空气，光照不是必需条件。' },
    { type: 'single', kp: '根的生长', diff: 1, score: 2, stem: '根尖吸收水分和无机盐的主要部位是（　）', opts: ['根冠', '分生区', '伸长区', '成熟区'], ans: 'D', ana: '成熟区生有大量根毛，是根吸收水分和无机盐的主要部位。' },
    { type: 'single', kp: '光合作用', diff: 1, score: 2, stem: '植物进行光合作用的主要器官是（　）', opts: ['根', '茎', '叶', '花'], ans: 'C', ana: '叶片含有大量叶绿体，是光合作用的主要器官。' },
    { type: 'single', kp: '光合作用', diff: 1, score: 2, stem: '光合作用的原料是（　）', opts: ['二氧化碳和水', '有机物和氧气', '水和氧气', '二氧化碳和有机物'], ans: 'A', ana: '光合作用把二氧化碳和水转化成有机物，并释放氧气。' },
    { type: 'single', kp: '呼吸作用', diff: 1, score: 2, stem: '植物细胞进行呼吸作用的主要场所是（　）', opts: ['细胞核', '线粒体', '叶绿体', '液泡'], ans: 'B', ana: '线粒体是呼吸作用的主要场所，分解有机物释放能量。' },
    { type: 'single', kp: '蒸腾作用', diff: 1, score: 2, stem: '移栽植物时剪去部分枝叶，主要目的是（　）', opts: ['降低光合作用', '降低蒸腾作用', '降低呼吸作用', '减轻质量便于搬运'], ans: 'B', ana: '剪去部分枝叶可减少水分散失，提高移栽成活率。' },
    { type: 'single', kp: '人体消化', diff: 1, score: 2, stem: '人体消化和吸收的主要器官是（　）', opts: ['胃', '小肠', '大肠', '食道'], ans: 'B', ana: '小肠长、有皱襞和小肠绒毛、消化液丰富，是消化吸收的主要器官。' },
    { type: 'single', kp: '人体消化', diff: 1, score: 2, stem: '人体内最大的消化腺是（　）', opts: ['唾液腺', '肝脏', '胰腺', '肠腺'], ans: 'B', ana: '肝脏是人体内最大的消化腺，分泌的胆汁不含消化酶，但能乳化脂肪。' },
    { type: 'single', kp: '血液与循环', diff: 1, score: 2, stem: '血液中运输氧气的主要成分是（　）', opts: ['红细胞', '白细胞', '血小板', '血浆'], ans: 'A', ana: '红细胞内含血红蛋白，能在氧浓度高处与氧结合、低处放出氧。' },
    { type: 'single', kp: '血液与循环', diff: 1, score: 2, stem: '心脏四个腔中，壁最厚的是（　）', opts: ['左心房', '左心室', '右心房', '右心室'], ans: 'B', ana: '左心室把血液泵往全身，路径最长，壁最厚。' },
    { type: 'single', kp: '人体呼吸', diff: 1, score: 2, stem: '人体呼吸系统中气体交换的主要场所是（　）', opts: ['鼻', '咽', '气管', '肺'], ans: 'D', ana: '肺内肺泡数量多、壁薄、外面缠绕毛细血管，利于气体交换。' },
    { type: 'single', kp: '人体内废物的排出', diff: 2, score: 2, stem: '尿液形成过程中，肾小球和肾小囊内壁的作用是（　）', opts: ['滤过作用', '重吸收作用', '分泌作用', '运输作用'], ans: 'A', ana: '血液流经肾小球时，除血细胞和大分子蛋白质外，其他成分滤过到肾小囊中形成原尿。' },
    { type: 'single', kp: '眼与视觉', diff: 1, score: 2, stem: '视觉感受器位于（　）', opts: ['角膜', '晶状体', '视网膜', '视神经'], ans: 'C', ana: '视网膜上含有感光细胞，是视觉感受器。' },
    { type: 'single', kp: '神经调节', diff: 1, score: 2, stem: '神经系统结构和功能的基本单位是（　）', opts: ['神经元', '神经', '脑', '脊髓'], ans: 'A', ana: '神经元（神经细胞）是神经系统结构和功能的基本单位。' },
    { type: 'single', kp: '神经调节', diff: 2, score: 2, stem: '完成反射的结构基础是（　）', opts: ['神经元', '反射弧', '神经中枢', '感受器'], ans: 'B', ana: '反射必须通过完整的反射弧完成，反射弧任一环节受损反射都不能完成。' },
    { type: 'single', kp: '激素调节', diff: 2, score: 2, stem: '幼年时期生长激素分泌不足会患（　）', opts: ['侏儒症', '巨人症', '呆小症', '糖尿病'], ans: 'A', ana: '幼年生长激素不足患侏儒症；甲状腺激素不足患呆小症。' },
    { type: 'multi', kp: '光合作用', diff: 2, score: 3, stem: '下列属于光合作用产物的是（　）', opts: ['有机物', '氧气', '二氧化碳', '水'], ans: 'AB', ana: '光合作用产物是有机物和氧气；二氧化碳和水是原料。' },
    { type: 'multi', kp: '血液与循环', diff: 2, score: 3, stem: '下列关于人体血液循环的说法，正确的是（　）', opts: ['体循环的起点是左心室', '肺循环的起点是右心室', '动脉中流的一定是动脉血', '心脏左右两侧不相通'], ans: 'ABD', ana: '肺动脉中流的是静脉血，所以 C 错误；心脏左右两侧被隔开，不相通。' },
    { type: 'multi', kp: '细菌和真菌', diff: 2, score: 3, stem: '下列属于细菌和真菌共同特征的是（　）', opts: ['都有细胞壁', '都有成形的细胞核', '都有叶绿体', '都只能利用现成的有机物'], ans: 'AD', ana: '细菌无成形细胞核、真菌有；两者都没有叶绿体，营腐生或寄生生活。' },
    { type: 'judge', kp: '光合作用与呼吸作用', diff: 1, score: 2, stem: '植物白天进行光合作用，晚上进行呼吸作用。', ans: '错', ana: '呼吸作用昼夜不停地进行，光合作用只在有光时进行。' },
    { type: 'judge', kp: '血液与循环', diff: 2, score: 2, stem: '动脉里流的一定是动脉血。', ans: '错', ana: '肺动脉中流的是静脉血，动脉中不一定流动脉血。' },
    { type: 'judge', kp: '人体内废物的排出', diff: 1, score: 2, stem: '肾单位是肾脏结构和功能的基本单位。', ans: '对', ana: '每个肾脏由一百多万个肾单位组成，肾单位包括肾小球、肾小囊和肾小管。' },
    { type: 'judge', kp: '病毒', diff: 1, score: 2, stem: '病毒没有细胞结构，只能寄生在活细胞内。', ans: '对', ana: '病毒由蛋白质外壳和内部的遗传物质组成，必须寄生在活细胞中才能增殖。' },
    { type: 'judge', kp: '蒸腾作用', diff: 1, score: 2, stem: '蒸腾作用能促进植物对水分和无机盐的吸收和运输。', ans: '对', ana: '蒸腾作用产生的拉力是水分和无机盐向上运输的主要动力。' },
    { type: 'fill', kp: '光合作用', diff: 2, score: 3, stem: '光合作用的原料是______和______，产物是有机物和______。', ans: '二氧化碳；水；氧气', keys: ['二氧化碳', '水', '氧气'], ana: '光合作用：二氧化碳 + 水 →（光能、叶绿体）有机物 + 氧气。' },
    { type: 'fill', kp: '人体内废物的排出', diff: 1, score: 2, stem: '人体将二氧化碳、尿素以及多余的水和无机盐排出体外的过程叫做______。', ans: '排泄', keys: ['排泄'], ana: '排泄有三条途径：呼吸、排汗和排尿。' },
    { type: 'fill', kp: '神经调节', diff: 1, score: 2, stem: '神经系统由脑、脊髓和它们所发出的______组成。', ans: '神经', keys: ['神经'], ana: '脑和脊髓构成中枢神经系统，脑神经和脊神经构成周围神经系统。' },
    { type: 'fill', kp: '种子萌发', diff: 2, score: 2, stem: '种子萌发时，最先突破种皮的结构是______，它将来发育成植物的根。', ans: '胚根', keys: ['胚根'], ana: '胚根发育成根，胚芽发育成茎和叶，胚轴发育成连接根和茎的部位。' },
    { type: 'short', kp: '蒸腾作用', diff: 2, score: 4, stem: '移栽植物时为什么要剪去部分枝叶，并选择阴天或傍晚进行？', keys: ['降低蒸腾作用', '减少水分散失', '提高成活率'], ana: '剪去部分枝叶可降低蒸腾作用，减少水分散失；阴天或傍晚光照弱、温度低，蒸腾作用弱，有利于提高移栽成活率。' },
    { type: 'short', kp: '人体消化', diff: 3, score: 4, stem: '简述小肠适于消化和吸收的结构特点（至少答出三点）。', keys: ['很长', '皱襞', '小肠绒毛', '毛细血管', '消化液'], ana: '小肠很长；内表面有皱襞和小肠绒毛，大大增加表面积；小肠绒毛内有丰富的毛细血管；小肠内有多种消化液。' },
    { type: 'short', kp: '光合作用与呼吸作用', diff: 3, score: 4, stem: '说明光合作用和呼吸作用在场所、条件、原料与产物上的区别，并指出两者的联系。', keys: ['叶绿体', '线粒体', '光', '相互依存', '有机物'], ana: '光合作用在叶绿体中进行、需要光，把二氧化碳和水合成有机物并释放氧气；呼吸作用在线粒体中进行、昼夜都进行，分解有机物、消耗氧气、释放能量。两者相互依存：光合作用为呼吸作用提供有机物和氧气，呼吸作用为光合作用提供二氧化碳和能量。' }
  ];

  /* ---------------- 基础工具 ---------------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid(p) { return p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(ts) { var d = new Date(ts || Date.now()); return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  var TYPE_LABEL = { single: '单选', multi: '多选', judge: '判断', fill: '填空', short: '简答' };
  var TYPE_FULL = { single: '单选题', multi: '多选题', judge: '判断题', fill: '填空题', short: '简答题' };
  var DIFF_LABEL = { 1: '易', 2: '中', 3: '难' };

  /* ---------------- 状态与持久化 ---------------- */
  var S = null;
  var ui = { tab: 'bank', editId: null, filterType: 'all', kw: '', gradeMode: 'key', gradePaperId: null, student: '', answers: {}, scanAnswers: {}, recDraft: null };
  var saveT = 0;
  var lastSaved = 0;

  function defaultState() {
    var bank = SEED.map(function (q, i) {
      return {
        id: 'sq' + pad2(i + 1), type: q.type, stem: q.stem, opts: q.opts ? q.opts.slice() : [],
        ans: q.ans, keys: q.keys ? q.keys.slice() : [], ana: q.ana || '', kp: q.kp || '未分类',
        diff: q.diff || 2, score: q.score || 2, src: 'seed', at: Date.now()
      };
    });
    return { v: 1, bank: bank, papers: [], records: [] };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && Array.isArray(d.bank) && Array.isArray(d.papers) && Array.isArray(d.records)) {
          lastSaved = d.savedAt || 0;
          return d;
        }
      }
    } catch (e) {}
    return defaultState();
  }
  function save(now) {
    clearTimeout(saveT);
    var run = function () {
      try {
        S.savedAt = Date.now(); lastSaved = S.savedAt;
        localStorage.setItem(KEY, JSON.stringify(S));
      } catch (e) { toast('保存失败：浏览器本地存储已满或被禁用'); }
      syncStatus();
    };
    if (now) run(); else saveT = setTimeout(run, 260);
  }
  function qById(id) { for (var i = 0; i < S.bank.length; i++) if (S.bank[i].id === id) return S.bank[i]; return null; }
  function paperById(id) { for (var i = 0; i < S.papers.length; i++) if (S.papers[i].id === id) return S.papers[i]; return null; }
  function paperMax(p) { var t = 0; (p.qids || []).forEach(function (id) { var q = qById(id); if (q) t += +q.score || 0; }); return t; }

  /* ---------------- 轻提示 ---------------- */
  var toastT = 0;
  function toast(msg) {
    var el = $('#wkToast'); if (!el) return;
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, 2200);
  }

  /* ---------------- 状态栏 ---------------- */
  function aiCfg() {
    try { return JSON.parse(localStorage.getItem(AIKEY) || 'null') || {}; } catch (e) { return {}; }
  }
  function aiReady() { var c = aiCfg(); return !!(c.base && c.key && c.model); }
  function syncStatus() {
    if (!S) return;
    var pending = 0;
    S.records.forEach(function (r) { if (r.review) pending++; });
    var set = function (id, v) { var el = $('#' + id); if (el) el.textContent = v; };
    set('wkSbBank', S.bank.length);
    set('wkSbPaper', S.papers.length);
    set('wkSbGraded', S.records.length);
    set('wkSbReview', pending);
    set('wkSbAi', aiReady() ? (aiCfg().model || '在线 AI') : '本地要点匹配');
    set('wkSbTime', lastSaved ? fmtTime(lastSaved) : '—');
    var dot = $('#wkDot'); if (dot) dot.classList.toggle('busy', !!busyCount);
    set('wkState', busyCount ? '正在批改…' : (pending ? '有 ' + pending + ' 份待复核' : '系统就绪'));
  }
  var busyCount = 0;

  /* ---------------- 切换模块 ---------------- */
  function setTab(t) {
    ui.tab = t;
    $$('.wk-tab').forEach(function (b) {
      var on = b.getAttribute('data-wk') === t;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.wk-view').forEach(function (v) { v.classList.toggle('on', v.getAttribute('data-view') === t); });
    if (t === 'bank') renderBank();
    if (t === 'paper') renderPaper();
    if (t === 'grade') renderGrade();
    if (t === 'report') renderReport();
    var wrap = $('.wk-wrap'); if (wrap) wrap.scrollTop = 0;
  }

  /* ============================================================
     01 · 命题 · 题库
     ============================================================ */
  function renderBank() {
    var kps = {}; S.bank.forEach(function (q) { if (q.kp) kps[q.kp] = 1; });
    var dl = $('#wkKpList');
    if (dl) dl.innerHTML = Object.keys(kps).sort().map(function (k) { return '<option value="' + esc(k) + '"></option>'; }).join('');
    var kw = ui.kw.trim().toLowerCase();
    var list = S.bank.filter(function (q) {
      if (ui.filterType !== 'all' && q.type !== ui.filterType) return false;
      if (kw && (q.stem + ' ' + q.kp).toLowerCase().indexOf(kw) < 0) return false;
      return true;
    });
    var meta = $('#wkBankMeta');
    if (meta) {
      var totalScore = 0; list.forEach(function (q) { totalScore += +q.score || 0; });
      meta.innerHTML = '共 <b>' + list.length + '</b> 题 · 合计 <b>' + totalScore + '</b> 分' +
        (kw || ui.filterType !== 'all' ? '（已筛选，题库共 ' + S.bank.length + ' 题）' : '');
    }
    var box = $('#wkQList');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="wk-empty">没有符合条件的题目。可在右侧录入新题，或清空搜索条件。</div>';
      return;
    }
    box.innerHTML = list.map(function (q, i) {
      var optHtml = '';
      if (q.type === 'single' || q.type === 'multi') {
        optHtml = '<div class="wk-q-opts">' + (q.opts || []).map(function (o, j) {
          var L = 'ABCDE'[j];
          var right = q.type === 'multi' ? (q.ans || '').indexOf(L) >= 0 : q.ans === L;
          return '<span class="' + (right ? 'right' : '') + '"><em>' + L + '</em>' + esc(o) + '</span>';
        }).join('') + '</div>';
      } else if (q.type === 'judge') {
        optHtml = '<div class="wk-q-opts"><span class="' + (q.ans === '对' ? 'right' : '') + '"><em>√</em>正确</span><span class="' + (q.ans === '错' ? 'right' : '') + '"><em>×</em>错误</span></div>';
      } else {
        optHtml = '<div class="wk-q-keys"><b>答案</b>' + esc(q.ans || '') + '</div>';
      }
      var inPaper = curPaperHas(q.id);
      return '<article class="wk-q" data-id="' + q.id + '">' +
        '<header><span class="wk-q-no">' + pad2(i + 1) + '</span>' +
        '<span class="wk-q-type t-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>' +
        '<span class="wk-q-kp">' + esc(q.kp || '未分类') + '</span>' +
        '<span class="wk-q-tags">' + DIFF_LABEL[q.diff] + ' · ' + q.score + ' 分' + (q.src === 'user' ? ' · 自编' : '') + '</span></header>' +
        '<div class="wk-q-stem">' + esc(q.stem) + '</div>' + optHtml +
        (q.ana ? '<div class="wk-q-ana"><b>解析</b>' + esc(q.ana) + '</div>' : '') +
        '<footer>' +
        '<button type="button" class="wk-mini" data-act="add" ' + (inPaper ? 'disabled' : '') + '>' + (inPaper ? '已入卷' : '加入试卷') + '</button>' +
        '<button type="button" class="wk-mini" data-act="edit">编辑</button>' +
        '<button type="button" class="wk-mini" data-act="dup">复制</button>' +
        (q.src === 'user' ? '<button type="button" class="wk-mini danger" data-act="del">删除</button>' : '') +
        '</footer></article>';
    }).join('');
  }
  function curPaperHas(qid) {
    var d = draftPaper || S.papers[S.papers.length - 1];
    return !!(d && (d.qids || []).indexOf(qid) >= 0);
  }

  /* --- 题目编辑表单 --- */
  var edOpts = ['A', 'B', 'C', 'D'];
  function renderOptInputs(opts) {
    var wrap = $('#wkFOpts'); if (!wrap) return;
    edOpts = opts && opts.length ? opts.slice() : ['', '', '', ''];
    wrap.innerHTML = edOpts.map(function (o, j) {
      return '<div class="wk-opt-row"><em>' + 'ABCDE'[j] + '</em><input type="text" data-oi="' + j + '" value="' + esc(o) + '" placeholder="选项 ' + 'ABCDE'[j] + ' 内容" autocomplete="off">' +
        (edOpts.length > 2 ? '<button type="button" class="wk-mini wk-opt-del" data-del="' + j + '" title="删除该选项">✕</button>' : '') + '</div>';
    }).join('');
    $$('input[data-oi]', wrap).forEach(function (inp) {
      inp.addEventListener('input', function () { edOpts[+inp.getAttribute('data-oi')] = inp.value; });
    });
    $$('.wk-opt-del', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        var j = +b.getAttribute('data-del');
        edOpts.splice(j, 1);
        renderOptInputs(edOpts);
      });
    });
  }
  function syncEditorType() {
    var t = ($('#wkFType') || {}).value || 'single';
    var wrap = $('#wkFOptsWrap'), hint = $('#wkFAnsHint');
    if (wrap) wrap.style.display = (t === 'single' || t === 'multi') ? '' : 'none';
    if (hint) hint.textContent = t === 'multi' ? '（多选，如 ABD）' : t === 'judge' ? '（填「对」或「错」）' : t === 'single' ? '（如 A）' : '（参考答案）';
    if (t === 'judge') { var a = $('#wkFAns'); if (a && !a.value.trim()) a.value = '对'; }
  }
  function fillEditor(q) {
    ui.editId = q ? q.id : null;
    var ed = $('#wkEdTitle'); if (ed) ed.textContent = q ? '编辑题目' : '新建题目';
    var set = function (id, v) { var el = $('#' + id); if (el) el.value = v == null ? '' : v; };
    set('wkFType', q ? q.type : 'single');
    set('wkFDiff', q ? q.diff : 2);
    set('wkFKp', q ? q.kp : '');
    set('wkFScore', q ? q.score : 2);
    set('wkFStem', q ? q.stem : '');
    set('wkFAns', q ? q.ans : '');
    set('wkFKeys', q ? (q.keys || []).join('；') : '');
    set('wkFAna', q ? q.ana : '');
    renderOptInputs(q && q.opts && q.opts.length ? q.opts : ['', '', '', '']);
    syncEditorType();
  }
  function saveQuestion() {
    var t = $('#wkFType').value, stem = $('#wkFStem').value.trim();
    if (!stem) { toast('请填写题干'); $('#wkFStem').focus(); return; }
    var opts = [];
    if (t === 'single' || t === 'multi') {
      edOpts.forEach(function (o) { if (o.trim()) opts.push(o.trim()); });
      if (opts.length < 2) { toast('至少填写两个选项'); return; }
    }
    var ans = $('#wkFAns').value.trim();
    if (t === 'judge') ans = /^(错|错误|×|x|X|false|F)$/.test(ans) ? '错' : '对';
    if (t === 'single') {
      ans = ans.toUpperCase().replace(/[^A-E]/g, '').slice(0, 1);
      if (!ans || 'ABCDE'.indexOf(ans) >= opts.length) { toast('请填写正确选项字母（A–' + 'ABCDE'[opts.length - 1] + '）'); return; }
    }
    if (t === 'multi') {
      ans = ans.toUpperCase().replace(/[^A-E]/g, '').split('').filter(function (c, i, a) { return a.indexOf(c) === i && 'ABCDE'.indexOf(c) < opts.length; }).sort().join('');
      if (!ans) { toast('请填写正确选项（如 ABD）'); return; }
    }
    if (!ans) { toast('请填写答案'); return; }
    var keys = $('#wkFKeys').value.split(/[；;|]/).map(function (s) { return s.trim(); }).filter(Boolean);
    var obj = {
      type: t, stem: stem, opts: opts, ans: ans, keys: keys,
      kp: $('#wkFKp').value.trim() || '未分类', diff: +$('#wkFDiff').value || 2,
      score: Math.max(1, Math.min(30, +$('#wkFScore').value || 2)), ana: $('#wkFAna').value.trim()
    };
    if (ui.editId) {
      var q = qById(ui.editId);
      if (q) { Object.keys(obj).forEach(function (k) { q[k] = obj[k]; }); q.at = Date.now(); }
      toast('题目已更新');
    } else {
      obj.id = uid('q'); obj.src = 'user'; obj.at = Date.now();
      S.bank.unshift(obj);
      toast('已保存到题库');
    }
    save(); fillEditor(null); renderBank();
  }

  /* ============================================================
     02 · 组卷 · 答题卡
     ============================================================ */
  var draftPaper = null; /* 当前正在编辑的试卷（未保存） */
  function ensureDraft() {
    if (!draftPaper) {
      var last = S.papers[S.papers.length - 1];
      if (last && !last.locked) {
        draftPaper = { id: last.id, title: last.title, qids: last.qids.slice(), saved: true, loadedFrom: last.id };
        ui.gradePaperId = last.id;
      } else {
        draftPaper = { id: uid('p'), title: '', qids: [], saved: false };
      }
    }
    return draftPaper;
  }
  function renderPaper() {
    var d = ensureDraft();
    var titleEl = $('#wkPaperTitle'); if (titleEl && titleEl.value !== d.title) titleEl.value = d.title;
    var qs = d.qids.map(qById).filter(Boolean);
    var total = 0, cnt = { single: 0, multi: 0, judge: 0, fill: 0, short: 0 };
    qs.forEach(function (q) { total += +q.score || 0; cnt[q.type] = (cnt[q.type] || 0) + 1; });
    var meta = $('#wkPaperMeta');
    if (meta) {
      meta.innerHTML = '共 <b>' + qs.length + '</b> 题 · 满分 <b>' + total + '</b> 分' +
        '<span class="wk-meta-sep"></span>' + Object.keys(cnt).filter(function (k) { return cnt[k]; }).map(function (k) { return TYPE_LABEL[k] + ' ' + cnt[k]; }).join(' · ') +
        (d.saved ? '<span class="wk-meta-sep"></span><span class="wk-tag ok">已保存</span>' : '<span class="wk-meta-sep"></span><span class="wk-tag">未保存</span>');
    }
    var box = $('#wkPaperList');
    if (box) {
      if (!qs.length) box.innerHTML = '<div class="wk-empty">试卷还是空的。可在右侧「题库选入」逐题添加，或点上方「智能组卷」按分值自动生成一份。</div>';
      else box.innerHTML = qs.map(function (q, i) {
        return '<div class="wk-pitem" data-id="' + q.id + '"><span class="wk-pno">' + (i + 1) + '</span>' +
          '<span class="wk-q-type t-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>' +
          '<span class="wk-pstem">' + esc(q.stem) + '</span>' +
          '<span class="wk-pscore">' + q.score + ' 分</span>' +
          '<button type="button" class="wk-mini" data-pact="up" title="上移">↑</button>' +
          '<button type="button" class="wk-mini" data-pact="down" title="下移">↓</button>' +
          '<button type="button" class="wk-mini danger" data-pact="rm" title="移出试卷">✕</button></div>';
      }).join('');
    }
    var pick = $('#wkPickList');
    if (pick) {
      pick.innerHTML = S.bank.map(function (q) {
        var on = d.qids.indexOf(q.id) >= 0;
        return '<button type="button" class="wk-pickbtn' + (on ? ' on' : '') + '" data-pid="' + q.id + '">' +
          '<span class="wk-q-type t-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>' +
          '<span class="wk-pick-stem">' + esc(q.stem) + '</span>' +
          '<span class="wk-pick-score">' + q.score + '分</span><i>' + (on ? '✓' : '＋') + '</i></button>';
      }).join('');
    }
    var hint = $('#wkPickHint'); if (hint) hint.textContent = '已选 ' + d.qids.length + ' / ' + S.bank.length;
  }
  function clearDraftPaper() { draftPaper = null; scan.canvas = null; scan.result = null; }
  function draftToggle(qid) {
    var d = ensureDraft(), i = d.qids.indexOf(qid);
    if (i >= 0) d.qids.splice(i, 1); else d.qids.push(qid);
    d.saved = false;
    renderPaper(); renderBank();
  }
  function autoBuild() {
    var d = ensureDraft();
    if (d.qids.length) { toast('试卷已有题目，请先清空再智能组卷'); return; }
    var target = 100, total = 0;
    var pick = function (q) { if (total + q.score > target) return false; d.qids.push(q.id); total += q.score; return true; };
    /* 结构：单选 20 题（40 分）→ 多选 6 题（18 分）→ 判断 8 题（16 分）→ 填空 6 题（14 分）→ 简答 3 题（12 分），按知识点轮转覆盖 */
    var plan = [['single', 20], ['multi', 6], ['judge', 8], ['fill', 6], ['short', 3]];
    plan.forEach(function (pl) {
      var pool = S.bank.filter(function (q) { return q.type === pl[0]; }).sort(function (a, b) { return (a.diff - b.diff) || (a.kp < b.kp ? -1 : 1); });
      var used = {}, n = 0;
      for (var round = 0; round < 4 && n < pl[1]; round++) {
        for (var i = 0; i < pool.length && n < pl[1]; i++) {
          var q = pool[i];
          if (used[q.id]) continue;
          if (round > 0 && used['kp:' + q.kp]) continue;
          if (pick(q)) { used[q.id] = 1; used['kp:' + q.kp] = 1; n++; }
        }
      }
    });
    d.saved = false;
    if (!d.title) { d.title = '生物智能组卷 · ' + fmtTime(Date.now()); }
    renderPaper(); renderBank();
    toast('已按 100 分结构组卷：' + d.qids.length + ' 题 / ' + total + ' 分');
  }
  function savePaper() {
    var d = ensureDraft();
    if (!d.qids.length) { toast('试卷为空，无法保存'); return; }
    var title = ($('#wkPaperTitle').value || '').trim() || ('生物试卷 ' + fmtTime(Date.now()));
    d.title = title;
    var rec = { id: d.id, title: title, qids: d.qids.slice(), at: Date.now() };
    var idx = -1;
    for (var i = 0; i < S.papers.length; i++) if (S.papers[i].id === rec.id) { idx = i; break; }
    if (idx >= 0) S.papers[idx] = rec; else S.papers.push(rec);
    d.saved = true; d.loadedFrom = rec.id; ui.gradePaperId = rec.id; draftPaper = null;
    save(true); renderPaper();
    toast('试卷已保存，可在「批改」中选用');
  }
  function paperPlainText(p) {
    var qs = p.qids.map(qById).filter(Boolean);
    var out = [p.title || '生物试卷', '满分：' + paperMax(p) + ' 分', ''];
    qs.forEach(function (q, i) {
      out.push((i + 1) + '．（' + TYPE_LABEL[q.type] + '，' + q.score + '分）' + q.stem);
      if (q.type === 'single' || q.type === 'multi') (q.opts || []).forEach(function (o, j) { out.push('   ' + 'ABCDE'[j] + '．' + o); });
      if (q.type === 'judge') out.push('   （　）正确　（　）错误');
      out.push('');
    });
    return out.join('\n');
  }
  function exportPaper() {
    var d = ensureDraft();
    if (!d.qids.length) { toast('试卷为空'); return; }
    var p = { title: ($('#wkPaperTitle').value || '').trim() || '生物试卷', qids: d.qids };
    var txt = paperPlainText(p);
    var out = $('#wkPaperOut');
    if (out) {
      out.style.display = '';
      out.innerHTML = '<div class="wk-out-head"><b>试卷预览（可复制 / 打印）</b><span><button type="button" class="wk-mini" id="wkPaperCopy">复制全文</button><button type="button" class="wk-mini" id="wkPaperPrint">打印</button></span></div><pre>' + esc(txt) + '</pre>';
      $('#wkPaperCopy').addEventListener('click', function () {
        copyText(txt); toast('已复制试卷全文');
      });
      $('#wkPaperPrint').addEventListener('click', function () {
        var w = window.open('', '_blank'); if (!w) { toast('浏览器拦截了弹出窗口'); return; }
        w.document.write('<meta charset="utf-8"><title>' + esc(p.title) + '</title><style>body{font-family:"Songti SC",SimSun,serif;line-height:1.9;padding:36px 44px;white-space:pre-wrap;font-size:15px}</style><body>' + esc(txt) + '</body>');
        w.document.close(); w.focus(); try { w.print(); } catch (e) {}
      });
    }
    toast('已生成试卷预览');
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).catch(function () {}); return; }
    var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta);
  }

  /* ============================================================
     答题卡：生成 / 绘制 / OMR 识别
     ============================================================ */
  var SHEET_W = 1240, SHEET_H = 1754;
  var SHEET_MX = 96, SHEET_TOP = 330, CELL_H = 46, BUB_R = 11, BUB_GAP = 34;

  function optCountOf(q) {
    if (q.type === 'judge') return 2;
    if (q.type === 'single' || q.type === 'multi') return Math.max(2, Math.min(5, (q.opts || []).length || 4));
    return 0;
  }
  function optLabels(q) { return q.type === 'judge' ? ['对', '错'] : 'ABCDE'.slice(0, optCountOf(q)).split(''); }

  function buildSheetSpec(paper) {
    var qs = (paper.qids || []).map(qById).filter(Boolean);
    var n = qs.length;
    var cols = n > 30 ? 3 : 2;
    var rowsPerCol = Math.max(1, Math.ceil(n / cols));
    var regionW = SHEET_W - SHEET_MX * 2;
    var colW = regionW / cols;
    var region = { x: SHEET_MX, y: SHEET_TOP, w: regionW, h: rowsPerCol * CELL_H };
    var items = [], cells = [];
    qs.forEach(function (q, i) {
      var col = Math.floor(i / rowsPerCol), row = i % rowsPerCol;
      var cx = region.x + col * colW, cy = region.y + row * CELL_H;
      cells.push({ qid: q.id, num: i + 1, x: cx, y: cy, w: colW, h: CELL_H, q: q });
      var oc = optCountOf(q);
      if (!oc) { items.push({ qid: q.id, num: i + 1, bubbles: [] }); return; }
      var bub = [];
      for (var k = 0; k < oc; k++) {
        var bx = cx + 60 + k * BUB_GAP + 12, by = cy + CELL_H / 2;
        bub.push({
          label: optLabels(q)[k],
          nx: (bx - region.x) / region.w, ny: (by - region.y) / region.h,
          rx: BUB_R / region.w, ry: BUB_R / region.h
        });
      }
      items.push({ qid: q.id, num: i + 1, type: q.type, bubbles: bub });
    });
    return { qCount: n, cols: cols, rowsPerCol: rowsPerCol, region: region, items: items, cells: cells, title: paper.title || '生物试卷' };
  }

  function drawSheet(canvas, spec, fillMap) {
    canvas.width = SHEET_W; canvas.height = SHEET_H;
    var g = canvas.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, SHEET_W, SHEET_H);
    g.fillStyle = '#111111';
    g.textBaseline = 'middle';
    /* 标题 */
    g.font = '600 34px "Songti SC","Noto Serif SC",SimSun,serif';
    g.textAlign = 'center';
    g.fillText(spec.title, SHEET_W / 2, 92);
    g.font = '400 20px "Songti SC","Noto Serif SC",SimSun,serif';
    g.fillStyle = '#444444';
    g.fillText('答 题 卡', SHEET_W / 2, 138);
    /* 信息栏 */
    g.textAlign = 'left'; g.font = '400 20px "Songti SC","Noto Serif SC",SimSun,serif'; g.fillStyle = '#222222';
    g.fillText('姓　名：__________________', SHEET_MX, 196);
    g.fillText('班　级：__________________', SHEET_MX + 520, 196);
    g.fillText('学　号：__________________', SHEET_MX, 236);
    g.fillText('总　分：__________________', SHEET_MX + 520, 236);
    g.font = '400 17px "Songti SC","Noto Serif SC",SimSun,serif'; g.fillStyle = '#666666';
    g.fillText('填涂说明：用 2B 铅笔将所选选项对应的方框/圆圈涂满、涂黑；修改时用橡皮擦干净。主观题请写在答题区域。', SHEET_MX, 284);
    /* 对齐框 */
    var R = spec.region;
    g.strokeStyle = '#111111'; g.lineWidth = 3;
    g.strokeRect(R.x, R.y, R.w, R.h);
    /* 四角角标 */
    g.lineWidth = 8; g.strokeStyle = '#111111';
    [[R.x, R.y, 1, 1], [R.x + R.w, R.y, -1, 1], [R.x, R.y + R.h, 1, -1], [R.x + R.w, R.y + R.h, -1, -1]].forEach(function (c) {
      g.beginPath(); g.moveTo(c[0] + 18 * c[2], c[1]); g.lineTo(c[0], c[1]); g.lineTo(c[0], c[1] + 18 * c[3]); g.stroke();
    });
    /* 单元格 */
    g.textAlign = 'left'; g.textBaseline = 'middle';
    spec.cells.forEach(function (c) {
      var q = c.q;
      g.font = '600 21px Menlo,Consolas,monospace'; g.fillStyle = '#111111';
      g.fillText(String(c.num), c.x + 18, c.y + CELL_H / 2 + 1);
      var oc = optCountOf(q);
      if (!oc) {
        g.font = '400 17px "Songti SC",SimSun,serif'; g.fillStyle = '#888888';
        g.fillText('主观题 · 写在答题区', c.x + 62, c.y + CELL_H / 2);
        return;
      }
      var labels = optLabels(q);
      for (var k = 0; k < oc; k++) {
        var bx = c.x + 60 + k * BUB_GAP + 12, by = c.y + CELL_H / 2;
        var filled = fillMap && fillMap[q.id] && fillMap[q.id].indexOf(labels[k]) >= 0;
        g.beginPath(); g.arc(bx, by, BUB_R, 0, Math.PI * 2);
        g.lineWidth = 2; g.strokeStyle = '#222222'; g.stroke();
        if (filled) { g.fillStyle = '#1a1a1a'; g.fill(); }
        else { g.fillStyle = '#222222'; g.font = '600 15px Menlo,Consolas,monospace'; g.textAlign = 'center'; g.fillText(labels[k], bx, by + 1); g.textAlign = 'left'; }
      }
    });
    /* 底部说明 */
    g.font = '400 16px "Songti SC",SimSun,serif'; g.fillStyle = '#999999'; g.textAlign = 'center';
    g.fillText('BIoatlas · 命题析评工作台 生成 · 拍照上传本卡即可自动识别客观题', SHEET_W / 2, SHEET_H - 70);
    return spec;
  }

  /* ---- 自动定位答题区 ----
     ① Otsu 全局阈值把「纸张（亮）」与「桌面/背景（暗）」分开，取最大亮块的外接框作为纸面；
     ② 在纸面范围内用积分图局部自适应二值化（抗阴影/暖光）找最长的连续暗线，取最上/最下/最左/最右四条
        即答题卡外框 → 映射回原图坐标；找不到可信边框时返回 null，由调用方回退到手动裁剪框。 */
  function autoLocateRegion(srcCanvas) {
    var DW = 480;
    var sc = srcCanvas.width / DW, DH = Math.max(1, Math.round(srcCanvas.height / sc));
    var c = document.createElement('canvas'); c.width = DW; c.height = DH;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(srcCanvas, 0, 0, DW, DH);
    var d = g.getImageData(0, 0, DW, DH).data;
    var N = DW * DH, gray = new Float32Array(N);
    for (var i = 0, j = 0; i < N; i++, j += 4) gray[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
    /* ① Otsu */
    var hist = new Array(256).fill(0);
    for (var k = 0; k < N; k++) hist[Math.max(0, Math.min(255, gray[k] | 0))]++;
    var sum = 0; for (var t = 0; t < 256; t++) sum += t * hist[t];
    var sumB = 0, wB = 0, best = -1, thr = 128;
    for (var t2 = 0; t2 < 256; t2++) {
      wB += hist[t2]; if (!wB) continue;
      var wF = N - wB; if (!wF) break;
      sumB += t2 * hist[t2];
      var mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t2; }
    }
    /* 纸面外接框：亮像素按行/列投影，先平滑（答题卡内部文字密集处投影会变低），
       再取最长的连续「亮行/亮列」区段 */
    var rowB = new Float32Array(DH), colB = new Float32Array(DW);
    for (var y = 0; y < DH; y++) for (var x = 0; x < DW; x++) if (gray[y * DW + x] > thr) { rowB[y]++; colB[x]++; }
    function span(profile, len) {
      var sm = new Float32Array(len), k = 12;
      for (var q = 0; q < len; q++) { var s = 0, n = 0; for (var j = Math.max(0, q - k); j <= Math.min(len - 1, q + k); j++) { s += profile[j]; n++; } sm[q] = s / n; }
      var mx = 0; for (var q2 = 0; q2 < len; q2++) if (sm[q2] > mx) mx = sm[q2];
      var th = mx * 0.28, first = -1, last = -1;
      for (var q3 = 0; q3 < len; q3++) { if (sm[q3] >= th) { if (first < 0) first = q3; last = q3; } }
      return first < 0 ? { a: 0, b: len - 1 } : { a: first, b: last };
    }
    var spR = span(rowB, DH), spC = span(colB, DW);
    var px0 = spC.a, px1 = spC.b, py0 = spR.a, py1 = spR.b;
    var pageW = px1 - px0 + 1, pageH = py1 - py0 + 1;
    /* ② 局部自适应阈值找黑色外框线 */
    var IW = DW + 1, II = new Float64Array(IW * (DH + 1));
    for (var y2 = 0; y2 < DH; y2++) { var rs = 0; for (var x2 = 0; x2 < DW; x2++) { rs += gray[y2 * DW + x2]; II[(y2 + 1) * IW + (x2 + 1)] = II[y2 * IW + (x2 + 1)] + rs; } }
    var rw = 10;
    function mean(x3, y3) {
      var x0 = Math.max(0, x3 - rw), x1 = Math.min(DW - 1, x3 + rw), y0 = Math.max(0, y3 - rw), y1 = Math.min(DH - 1, y3 + rw);
      var s3 = II[(y1 + 1) * IW + (x1 + 1)] - II[y0 * IW + (x1 + 1)] - II[(y1 + 1) * IW + x0] + II[y0 * IW + x0];
      return s3 / ((x1 - x0 + 1) * (y1 - y0 + 1));
    }
    function isDark(x3, y3) { var v = gray[y3 * DW + x3], m = mean(x3, y3); return v < Math.min(m - 24, m * 0.74); }
    /* 排除纸面最外圈（纸边与桌面的明暗交界会被误当成黑框） */
    var insetX = Math.round(pageW * 0.045), insetY = Math.round(pageH * 0.045);
    var sx0 = px0 + insetX, sx1 = px1 - insetX, sy0 = py0 + insetY, sy1 = py1 - insetY;
    var innerW = sx1 - sx0 + 1, innerH = sy1 - sy0 + 1;
    var minRunH = Math.round(innerW * 0.55), minRunV = Math.round(innerH * 0.22);
    function hRuns(y3) { /* 返回该行在纸面内的最长连续暗段长度 */
      var bestL = 0, cur = 0;
      for (var x3 = sx0; x3 <= sx1; x3++) { if (isDark(x3, y3)) { cur++; if (cur > bestL) bestL = cur; } else cur = 0; }
      return bestL;
    }
    function vRuns(x3) {
      var bestL = 0, cur = 0;
      for (var y3 = sy0; y3 <= sy1; y3++) { if (isDark(x3, y3)) { cur++; if (cur > bestL) bestL = cur; } else cur = 0; }
      return bestL;
    }
    function cluster(idx, minIdx, maxIdx) {
      var out = [], cur = [];
      idx.sort(function (a, b) { return a - b; });
      for (var q = 0; q < idx.length; q++) { if (cur.length && idx[q] - cur[cur.length - 1] > 3) { out.push(cur); cur = []; } cur.push(idx[q]); }
      if (cur.length) out.push(cur);
      return out.map(function (grp) { return Math.round(grp.reduce(function (a, v) { return a + v; }, 0) / grp.length); });
    }
    var strongRows = [], strongCols = [];
    for (var yr = sy0; yr <= sy1; yr++) if (hRuns(yr) >= minRunH) strongRows.push(yr);
    for (var xc = sx0; xc <= sx1; xc++) if (vRuns(xc) >= minRunV) strongCols.push(xc);
    var rG = cluster(strongRows), cG = cluster(strongCols);
    if (rG.length < 2 || cG.length < 2) return null;
    var top = rG[0], bot = rG[rG.length - 1], left = cG[0], right = cG[cG.length - 1];
    var wPx = (right - left) * sc, hPx = (bot - top) * sc;
    if (wPx < srcCanvas.width * 0.3 || hPx < srcCanvas.height * 0.15) return null;
    return { x: Math.round(left * sc), y: Math.round(top * sc), w: Math.round(wPx), h: Math.round(hPx), auto: true };
  }

  /* ---- OMR：局部自适应阈值 + 气泡暗度采样 ---- */
  function omrRecognize(srcCanvas, spec, crop) {
    var W = 1000;
    crop = crop || { x: 0, y: 0, w: srcCanvas.width, h: srcCanvas.height };
    var sc = crop.w / W;
    var H = Math.max(1, Math.round(crop.h / sc));
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(srcCanvas, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
    var data = g.getImageData(0, 0, W, H).data;
    var gray = new Float32Array(W * H);
    for (var i = 0, j = 0; i < data.length; i += 4, j++) gray[j] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    /* 积分图求局部均值 */
    var IW = W + 1;
    var I = new Float64Array(IW * (H + 1));
    for (var y = 0; y < H; y++) {
      var rs = 0;
      for (var x = 0; x < W; x++) { rs += gray[y * W + x]; I[(y + 1) * IW + (x + 1)] = I[y * IW + (x + 1)] + rs; }
    }
    var rw = Math.max(14, Math.round(W * 0.04));
    function mean(x, y) {
      var x0 = Math.max(0, x - rw), x1 = Math.min(W - 1, x + rw), y0 = Math.max(0, y - rw), y1 = Math.min(H - 1, y + rw);
      var s = I[(y1 + 1) * IW + (x1 + 1)] - I[y0 * IW + (x1 + 1)] - I[(y1 + 1) * IW + x0] + I[y0 * IW + x0];
      return s / ((x1 - x0 + 1) * (y1 - y0 + 1));
    }
    function ratio(b) {
      var cx = b.nx * W, cy = b.ny * H, ax = Math.max(2, b.rx * W * 0.74), ay = Math.max(2, b.ry * H * 0.74);
      var x0 = Math.max(0, Math.floor(cx - ax)), x1 = Math.min(W - 1, Math.ceil(cx + ax));
      var y0 = Math.max(0, Math.floor(cy - ay)), y1 = Math.min(H - 1, Math.ceil(cy + ay));
      var dark = 0, tot = 0;
      for (var yy = y0; yy <= y1; yy++) {
        for (var xx = x0; xx <= x1; xx++) {
          var dx = (xx - cx) / ax, dy = (yy - cy) / ay;
          if (dx * dx + dy * dy > 1) continue;
          tot++;
          var v = gray[yy * W + xx], m = mean(xx, yy);
          if (v < Math.min(m - 18, m * 0.78)) dark++;
        }
      }
      return tot ? dark / tot : 0;
    }
    var out = {};
    spec.items.forEach(function (it) {
      if (!it.bubbles || !it.bubbles.length) { out[it.qid] = { ans: null, conf: 0, subjective: true, ratios: [], review: true }; return; }
      var rs = it.bubbles.map(function (b) { return ratio(b); });
      var idx = rs.map(function (v, k) { return k; }).sort(function (a, b) { return rs[b] - rs[a]; });
      var r1 = rs[idx[0]], r2 = idx.length > 1 ? rs[idx[1]] : 0;
      var q = qById(it.qid);
      var res;
      if (it.type === 'multi') {
        var thr = Math.max(0.32, r1 * 0.62);
        var picked = idx.filter(function (k) { return rs[k] >= thr && rs[k] >= 0.30; }).sort(function (a, b) { return a - b; });
        var minIn = picked.length ? Math.min.apply(null, picked.map(function (k) { return rs[k]; })) : 0;
        var outIdx = idx.filter(function (k) { return picked.indexOf(k) < 0; });
        var maxOut = outIdx.length ? Math.max.apply(null, outIdx.map(function (k) { return rs[k]; })) : 0;
        var conf = picked.length ? clamp01(0.45 + (minIn - maxOut) * 2.2) : 0.15;
        res = { ans: picked.length ? picked.map(function (k) { return it.bubbles[k].label; }).join('') : null, conf: conf, ratios: rs, review: !picked.length || conf < 0.55 };
      } else {
        if (r1 < 0.30) { res = { ans: null, conf: 0.12, ratios: rs, review: true }; }
        else {
          var conf2 = clamp01(0.40 + (r1 - r2) * 2.0);
          res = { ans: it.bubbles[idx[0]].label, conf: conf2, ratios: rs, review: conf2 < 0.55 };
        }
      }
      res.type = it.type; res.maxRatio = r1; res.subjective = false;
      out[it.qid] = res;
    });
    return out;
  }

  /* ============================================================
     03 · 批改 · 扫描
     ============================================================ */
  function ensureGradePaper() {
    if (ui.gradePaperId && paperById(ui.gradePaperId)) return ui.gradePaperId;
    if (draftPaper && draftPaper.qids && draftPaper.qids.length) return draftPaper.id;
    if (S.papers.length) return S.papers[S.papers.length - 1].id;
    return null;
  }
  function gradePaperObj() {
    var id = ensureGradePaper();
    if (!id) return null;
    var saved = paperById(id);
    if (saved) return saved;
    if (draftPaper && draftPaper.id === id) return { id: draftPaper.id, title: draftPaper.title || '未命名试卷', qids: draftPaper.qids.slice() };
    return null;
  }

  function renderGrade() {
    var sel = $('#wkGradePaper');
    var papers = S.papers.slice();
    var d = draftPaper && draftPaper.qids && draftPaper.qids.length && !papers.some(function (p) { return p.id === draftPaper.id; })
      ? papers.concat([{ id: draftPaper.id, title: (draftPaper.title || '未命名试卷') + '（未保存）', qids: draftPaper.qids.slice() }]) : papers;
    ui.gradePaperId = ensureGradePaper();
    if (sel) {
      if (!papers.length && !(draftPaper && draftPaper.qids.length)) {
        sel.innerHTML = '<option value="">（暂无试卷）</option>';
      } else {
        sel.innerHTML = papers.map(function (p) {
          return '<option value="' + p.id + '"' + (p.id === ui.gradePaperId ? ' selected' : '') + '>' + esc(p.title) + ' · ' + p.qids.length + ' 题</option>';
        }).join('');
      }
    }
    $$('#wkGradeModes .wk-chip').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === ui.gradeMode); });
    var stage = $('#wkGradeStage');
    if (!stage) return;
    if (!gradePaperObj()) {
      stage.innerHTML = '<div class="wk-empty">还没有可批改的试卷。请先到「组卷 · 答题卡」选题并保存试卷（或直接使用未保存的组卷）。</div>';
      renderRecs(); return;
    }
    if (ui.gradeMode === 'scan') renderScan(stage); else renderKeyStage(stage);
    renderRecs();
  }

  /* ---- 逐题录入 ---- */
  function renderKeyStage(stage) {
    var p = gradePaperObj();
    var qs = p.qids.map(qById).filter(Boolean);
    var stName = $('#wkStudent'); if (stName && stName.value !== ui.student) stName.value = ui.student;
    var html = '<div class="wk-key-wrap"><div class="wk-key-list">' + qs.map(function (q, i) {
      var a = ui.answers[q.id];
      var head = '<div class="wk-gq-head"><b>' + (i + 1) + '</b><span class="wk-q-type t-' + q.type + '">' + TYPE_LABEL[q.type] + '</span><span class="wk-gq-score">' + q.score + ' 分</span>' +
        (q.type === 'fill' || q.type === 'short' ? '<span class="wk-gq-ai">AI 评分</span>' : '') + '</div>';
      var stem = '<div class="wk-gq-stem">' + esc(q.stem) + '</div>';
      var body = '';
      if (q.type === 'single' || q.type === 'multi') {
        var labels = optLabels(q);
        body = '<div class="wk-gq-opts" data-qid="' + q.id + '">' + (q.opts || []).map(function (o, j) {
          var L = labels[j];
          var on = q.type === 'multi' ? !!(a && a.indexOf(L) >= 0) : a === L;
          return '<button type="button" class="wk-opt' + (on ? ' on' : '') + '" data-o="' + L + '"><em>' + L + '</em><span>' + esc(o) + '</span></button>';
        }).join('') + '</div>';
      } else if (q.type === 'judge') {
        body = '<div class="wk-gq-opts" data-qid="' + q.id + '">' + ['对', '错'].map(function (L) {
          return '<button type="button" class="wk-opt' + (a === L ? ' on' : '') + '" data-o="' + L + '"><em>' + (L === '对' ? '√' : '×') + '</em><span>' + L + '</span></button>';
        }).join('') + '</div>';
      } else {
        body = '<div class="wk-gq-text"><textarea rows="2" data-qid="' + q.id + '" placeholder="录入学生作答…">' + esc(a || '') + '</textarea>' +
          '<button type="button" class="wk-mini wk-ai-one" data-qid="' + q.id + '">AI 批改本题</button></div>';
      }
      return '<div class="wk-gq" data-qid="' + q.id + '">' + head + stem + body +
        '<div class="wk-gq-res" data-res="' + q.id + '"></div></div>';
    }).join('') + '</div>' +
      '<div class="wk-key-foot"><button type="button" class="btn-paper" id="wkSaveRec">保存批改记录</button><button type="button" class="btn-paper ghost" id="wkGradeAll">批改全部主观题</button><button type="button" class="btn-paper ghost" id="wkClearAns">清空作答</button><span class="wk-key-tip">客观题录入即判；填空 / 简答点「AI 批改」由引擎按评分要点打分，可手动改分。确认无误后点「保存批改记录」。</span></div></div>';
    stage.innerHTML = html;

    /* 事件：选项点击 */
    $$('.wk-gq-opts', stage).forEach(function (box) {
      box.addEventListener('click', function (e) {
        var b = e.target.closest('.wk-opt'); if (!b) return;
        var qid = box.getAttribute('data-qid'), q = qById(qid), L = b.getAttribute('data-o');
        if (q.type === 'multi') {
          var cur = (ui.answers[qid] || '').split('').filter(Boolean);
          var k = cur.indexOf(L); if (k >= 0) cur.splice(k, 1); else cur.push(L);
          cur.sort(); ui.answers[qid] = cur.join('');
        } else {
          ui.answers[qid] = (ui.answers[qid] === L) ? '' : L;
        }
        renderKeyStage(stage); saveDraftAns();
      });
    });
    /* 主观题输入 */
    $$('.wk-gq-text textarea', stage).forEach(function (ta) {
      ta.addEventListener('input', function () { ui.answers[ta.getAttribute('data-qid')] = ta.value; saveDraftAns(); });
    });
    /* 单题 AI */
    $$('.wk-ai-one', stage).forEach(function (b) {
      b.addEventListener('click', function () { gradeOneSubjective(b.getAttribute('data-qid'), stage); });
    });
    var all = $('#wkGradeAll'); if (all) all.addEventListener('click', function () { gradeAllSubjective(stage); });
    var srec = $('#wkSaveRec'); if (srec) srec.addEventListener('click', function () { saveRecord(); });
    var clr = $('#wkClearAns'); if (clr) clr.addEventListener('click', function () { ui.answers = {}; ui.subj = {}; saveDraftAns(); renderKeyStage(stage); });
    refreshKeyResults(stage);
  }
  var draftAnsT = 0;
  function saveDraftAns() {
    clearTimeout(draftAnsT);
    draftAnsT = setTimeout(function () {
      try { localStorage.setItem('bioatlas.wk.draft.' + (ui.gradePaperId || ''), JSON.stringify({ student: ui.student, answers: ui.answers, subj: ui.subj || {} })); } catch (e) {}
    }, 200);
  }

  function objectiveCorrect(q, ans) {
    if (ans == null || ans === '') return false;
    if (q.type === 'multi') {
      var a = ans.toUpperCase().split('').filter(function (c) { return 'ABCDE'.indexOf(c) >= 0; }).sort().join('');
      return a === (q.ans || '').toUpperCase();
    }
    return ans === q.ans;
  }
  function refreshKeyResults(stage) {
    var p = gradePaperObj(); if (!p) return;
    var qs = p.qids.map(qById).filter(Boolean);
    qs.forEach(function (q) {
      var box = $('[data-res="' + q.id + '"]', stage); if (!box) return;
      if (q.type === 'single' || q.type === 'multi' || q.type === 'judge') {
        var a = ui.answers[q.id];
        if (!a) { box.innerHTML = '<span class="wk-res-wait">未作答</span>'; return; }
        var ok = objectiveCorrect(q, a);
        box.innerHTML = '<span class="wk-res ' + (ok ? 'ok' : 'bad') + '">' + (ok ? '✓ 正确' : '✗ 错误') + ' · ' + (ok ? q.score : 0) + ' / ' + q.score + ' 分</span>' +
          (ok ? '' : '<span class="wk-res-key">正确答案：' + esc(q.ans) + '</span>');
      } else {
        var s = (ui.subj || {})[q.id];
        if (s) box.innerHTML = subjResultHTML(q, s);
      }
    });
  }
  function subjResultHTML(q, s) {
    return '<div class="wk-res-subj">' +
      '<span class="wk-res ' + (s.score >= q.score * 0.6 ? 'ok' : s.score > 0 ? 'mid' : 'bad') + '">得分 ' + s.score + ' / ' + q.score + '</span>' +
      '<span class="wk-res-engine">' + (s.engine === 'ai' ? 'AI 评分' : '本地要点匹配') + '</span>' +
      '<label class="wk-res-adj">改分 <input type="number" min="0" max="' + q.score + '" step="0.5" value="' + s.score + '" data-adj="' + q.id + '"></label>' +
      (s.comment ? '<p class="wk-res-comment">' + esc(s.comment) + '</p>' : '') + '</div>';
  }
  function bindAdj(stage) {
    $$('[data-adj]', stage).forEach(function (inp) {
      inp.addEventListener('change', function () {
        var qid = inp.getAttribute('data-adj'), q = qById(qid), s = (ui.subj || {})[qid];
        if (!s || !q) return;
        s.score = Math.max(0, Math.min(q.score, +inp.value || 0));
        s.manual = true; saveDraftAns();
        /* 延后重绘：change 事件里直接替换祖先 innerHTML 会触发 blur 期节点移除异常 */
        setTimeout(function () {
          var box = $('[data-res="' + qid + '"]', stage);
          if (box) { box.innerHTML = subjResultHTML(q, s); bindAdj(stage); }
        }, 0);
      });
    });
  }
  /* ---- 本地要点匹配评分 ---- */
  function localGrade(q, ans) {
    var text = (ans || '').trim();
    var max = +q.score || 2;
    if (!text) return { score: 0, comment: '未作答。', engine: 'local', conf: 0.9 };
    var keys = (q.keys && q.keys.length) ? q.keys : String(q.ans || '').split(/[；;]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!keys.length) return { score: 0, comment: '该题没有设置评分要点，请手动给分。', engine: 'local', conf: 0.2 };
    var hit = [], miss = [];
    keys.forEach(function (k) {
      var variants = k.split(/[\/|或]/).map(function (s) { return s.trim(); }).filter(Boolean);
      var ok = variants.some(function (v) {
        if (text.indexOf(v) >= 0) return true;
        if (v.length >= 4) {
          var toks = v.replace(/[的与和及、，,。；;（）()]/g, '').match(/[\u4e00-\u9fa5A-Za-z0-9]{2,}/g) || [];
          return toks.length >= 2 && toks.filter(function (t) { return text.indexOf(t) >= 0; }).length >= Math.ceil(toks.length * 0.6);
        }
        return false;
      });
      (ok ? hit : miss).push(k);
    });
    var frac = hit.length / keys.length;
    var score = Math.round(max * frac * 2) / 2;
    var comment = '命中要点 ' + hit.length + '/' + keys.length + (hit.length ? '：' + hit.join('、') : '') + (miss.length ? '；未答出：' + miss.join('、') : '') + '。';
    return { score: score, comment: comment, engine: 'local', conf: frac >= 1 ? 0.8 : frac >= 0.5 ? 0.65 : 0.45 };
  }
  /* ---- 在线 AI 评分（兼容 OpenAI Chat Completions） ---- */
  function aiPrompt(q, ans) {
    return '你是初中生物老师，请按评分要点给学生的简答题打分。\n' +
      '题目：' + q.stem + '\n' +
      '满分：' + q.score + ' 分\n' +
      '评分要点（每点均分）：' + ((q.keys && q.keys.length ? q.keys.join('；') : q.ans) || '') + '\n' +
      '参考答案：' + (q.ans || '') + '\n' +
      '学生作答：' + (ans || '（空）') + '\n' +
      '请只返回 JSON：{"score": 数字, "comment": "不超过60字的评语，指出命中与缺失的要点"}';
  }
  function aiGrade(q, ans) {
    var cfg = aiCfg();
    if (!(cfg.base && cfg.key && cfg.model)) return Promise.reject(new Error('no-config'));
    var url = cfg.base.replace(/\/+$/, '') + '/chat/completions';
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify({ model: cfg.model, temperature: 0.2, messages: [{ role: 'user', content: aiPrompt(q, ans) }] }),
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      clearTimeout(timer);
      var content = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '';
      var m = content.match(/\{[\s\S]*\}/);
      var obj = m ? JSON.parse(m[0]) : null;
      if (!obj || typeof obj.score !== 'number') throw new Error('bad-format');
      return { score: Math.max(0, Math.min(+q.score, Math.round(obj.score * 2) / 2)), comment: String(obj.comment || '').slice(0, 120), engine: 'ai', conf: 0.85 };
    }).catch(function (e) { clearTimeout(timer); throw e; });
  }
  function gradeSubjective(q, ans) {
    if (!aiReady()) return Promise.resolve(localGrade(q, ans));
    busyCount++; syncStatus();
    return aiGrade(q, ans).catch(function () {
      var r = localGrade(q, ans); r.note = 'AI 接口不可用，已改用本地要点匹配'; return r;
    }).then(function (r) { busyCount--; syncStatus(); return r; });
  }
  function gradeOneSubjective(qid, stage) {
    var q = qById(qid); if (!q) return;
    var ans = ui.answers[qid] || '';
    ui.subj = ui.subj || {};
    busyCount++; syncStatus();
    gradeSubjective(q, ans).then(function (r) {
      ui.subj[qid] = r; saveDraftAns();
      var box = $('[data-res="' + qid + '"]', stage);
      if (box) { box.innerHTML = subjResultHTML(q, r); bindAdj(stage); }
      if (r.note) toast(r.note);
    });
  }
  function gradeAllSubjective(stage) {
    var p = gradePaperObj(); if (!p) return;
    var qs = p.qids.map(qById).filter(function (q) { return q && (q.type === 'fill' || q.type === 'short'); });
    if (!qs.length) { toast('本卷没有填空 / 简答题'); return; }
    ui.subj = ui.subj || {};
    qs.forEach(function (q) {
      busyCount++; syncStatus();
      gradeSubjective(q, ui.answers[q.id] || '').then(function (r) {
        ui.subj[q.id] = r; saveDraftAns();
        var box = $('[data-res="' + q.id + '"]', stage);
        if (box) { box.innerHTML = subjResultHTML(q, r); bindAdj(stage); }
      });
    });
    toast('正在批改 ' + qs.length + ' 道主观题…');
  }

  /* ---- 汇总并保存批改记录 ---- */
  function collectItems() {
    var p = gradePaperObj(); if (!p) return null;
    var qs = p.qids.map(qById).filter(Boolean);
    var items = [], total = 0, max = 0, review = false;
    qs.forEach(function (q) {
      var it = { qid: q.id, type: q.type, max: +q.score || 0, score: 0, ans: '', correct: false, conf: 1, review: false, comment: '' };
      if (q.type === 'single' || q.type === 'multi' || q.type === 'judge') {
        var a = ui.answers[q.id] || '';
        it.ans = a; it.correct = objectiveCorrect(q, a); it.score = it.correct ? it.max : 0;
        it.review = false;
      } else {
        var s = (ui.subj || {})[q.id];
        if (s) { it.ans = ui.answers[q.id] || ''; it.score = s.score; it.comment = s.comment || ''; it.conf = s.conf != null ? s.conf : 0.7; it.engine = s.engine; it.correct = s.score >= it.max * 0.6; it.review = it.conf < 0.55; }
        else { it.ans = ui.answers[q.id] || ''; it.score = 0; it.review = true; it.comment = '未批改'; it.conf = 0; }
      }
      if (it.review) review = true;
      total += it.score; max += it.max; items.push(it);
    });
    return { paperId: p.id, paperTitle: p.title || '未命名试卷', items: items, total: total, max: max, review: review };
  }
  function saveRecord() {
    var data = collectItems(); if (!data) return;
    var student = ($('#wkStudent') && $('#wkStudent').value || '').trim() || '匿名学生';
    ui.student = student;
    var rec = {
      id: uid('r'), paperId: data.paperId, paperTitle: data.paperTitle, student: student,
      at: Date.now(), items: data.items, total: data.total, max: data.max, review: data.review, source: ui.gradeMode === 'scan' ? 'scan' : 'key'
    };
    S.records.unshift(rec);
    save(true);
    toast('已保存：' + student + ' ' + data.total + ' / ' + data.max + ' 分' + (data.review ? '（含待复核项）' : ''));
    renderRecs();
  }

  function renderRecs() {
    var box = $('#wkRecs'); if (!box) return;
    var hint = $('#wkRecHint');
    if (hint) hint.textContent = S.records.length ? '共 ' + S.records.length + ' 份' : '';
    if (!S.records.length) { box.innerHTML = '<div class="wk-empty">还没有批改记录。完成一次批改并保存后会出现在这里。</div>'; return; }
    box.innerHTML = S.records.slice(0, 30).map(function (r) {
      var pct = r.max ? Math.round(r.total / r.max * 100) : 0;
      return '<div class="wk-rec" data-rid="' + r.id + '">' +
        '<div class="wk-rec-top"><b>' + esc(r.student) + '</b><span class="wk-rec-score">' + r.total + ' / ' + r.max + '</span>' +
        (r.review ? '<span class="wk-tag warn">待复核</span>' : '<span class="wk-tag ok">已完成</span>') + '</div>' +
        '<div class="wk-rec-sub">' + esc(r.paperTitle) + ' · ' + fmtTime(r.at) + ' · ' + (r.source === 'scan' ? '扫描识别' : '逐题录入') + '</div>' +
        '<div class="wk-rec-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="wk-rec-acts"><button type="button" class="wk-mini" data-ract="view">查看详情</button><button type="button" class="wk-mini danger" data-ract="del">删除</button></div>' +
        '</div>';
    }).join('');
  }
  function recDetailHTML(r) {
    var rows = r.items.map(function (it, i) {
      var q = qById(it.qid);
      var tag = it.type === 'single' || it.type === 'multi' || it.type === 'judge' ? (it.correct ? 'ok' : 'bad') : (it.score >= it.max * 0.6 ? 'ok' : it.score > 0 ? 'mid' : 'bad');
      var ansTxt = String(it.ans || '—'); if (ansTxt.length > 26) ansTxt = ansTxt.slice(0, 26) + '…';
      return '<tr><td>' + (i + 1) + '</td><td>' + TYPE_LABEL[it.type] + '</td><td>' + esc(q ? q.kp : '') + '</td><td>' + esc(ansTxt) + '</td><td><span class="wk-res ' + tag + '">' + it.score + ' / ' + it.max + '</span>' + (it.review ? ' <span class="wk-tag warn">复核</span>' : '') + '</td><td class="wk-td-cm">' + esc(it.comment || '') + '</td></tr>';
    }).join('');
    return '<div class="wk-recdetail"><div class="wk-card-head"><h3>' + esc(r.student) + ' · ' + r.total + ' / ' + r.max + ' 分</h3><button type="button" class="wk-mini" id="wkRecClose">关闭</button></div>' +
      '<div class="wk-recdetail-meta">' + esc(r.paperTitle) + ' · ' + fmtTime(r.at) + ' · ' + (r.source === 'scan' ? '扫描识别' : '逐题录入') + '</div>' +
      '<div class="wk-table-wrap"><table class="wk-table"><thead><tr><th>#</th><th>题型</th><th>知识点</th><th>作答</th><th>得分</th><th>评语</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }

  /* ---- 扫描面板 ---- */
  var scan = { canvas: null, crop: null, spec: null, result: null, demo: false };
  function renderScan(stage) {
    var p = gradePaperObj();
    var qs = p.qids.map(qById).filter(Boolean);
    stage.innerHTML = '<div class="wk-scan">' +
      '<div class="wk-scan-bar">' +
      '<label class="btn-paper ghost wk-upload">上传答题卡照片<input type="file" id="wkScanFile" accept="image/*" hidden></label>' +
      '<button type="button" class="btn-paper ghost" id="wkScanDemo">示例：生成已作答样卡并识别</button>' +
      '<button type="button" class="btn-paper ghost" id="wkScanSheet">导出空白答题卡</button>' +
      '<button type="button" class="btn-paper ghost" id="wkScanLocate" ' + (scan.canvas ? '' : 'disabled') + '>自动定位答题区</button>' +
      '<button type="button" class="btn-paper" id="wkScanRun" ' + (scan.canvas ? '' : 'disabled') + '>开始识别</button>' +
      '</div>' +
      '<div class="wk-scan-tip"><b>识别原理</b> 图片栅格化 → 积分图局部自适应二值化（抗阴影）→ 按答题卡模板逐气泡采样暗度 → 置信度判定；低置信度自动标记「待复核」。<b>拍摄要求</b> 尽量正对答题卡、光线均匀，把下方对齐框拖到答题卡黑色边框上。</div>' +
      '<div class="wk-scan-body" id="wkScanBody"></div>' +
      '<div class="wk-scan-result" id="wkScanResult"></div>' +
      '</div>';
    var body = $('#wkScanBody');
    if (!scan.canvas) {
      body.innerHTML = '<div class="wk-scan-empty"><div class="wk-scan-ic">▣</div><p>上传一张答题卡照片，或点「示例」用当前试卷自动生成一张已作答的样卡来体验完整识别流程。</p><p class="wk-scan-sub">当前试卷共 ' + qs.length + ' 题，其中客观题 ' + qs.filter(function (q) { return optCountOf(q) > 0; }).length + ' 题可自动识别。</p></div>';
      bindScanBar(stage);
      return;
    }
    body.innerHTML = '<div class="wk-scan-view" id="wkScanView"><canvas id="wkScanCanvas"></canvas><div class="wk-crop" id="wkCrop"><i class="wk-crop-h" data-h="nw"></i><i class="wk-crop-h" data-h="se"></i></div></div>';
    var cv = $('#wkScanCanvas');
    cv.width = scan.canvas.width; cv.height = scan.canvas.height;
    cv.getContext('2d').drawImage(scan.canvas, 0, 0);
    layoutCrop();
    bindScanBar(stage);
    bindCropDrag();
    if (scan.result) renderScanResult(stage);
  }
  function layoutCrop() {
    var cv = $('#wkScanCanvas'), cropEl = $('#wkCrop'); if (!cv || !cropEl || !scan.crop) return;
    var cr = scan.crop, W = scan.canvas.width, H = scan.canvas.height;
    cropEl.style.left = (cr.x / W * 100) + '%'; cropEl.style.top = (cr.y / H * 100) + '%';
    cropEl.style.width = (cr.w / W * 100) + '%'; cropEl.style.height = (cr.h / H * 100) + '%';
  }
  function bindCropDrag() {
    var cropEl = $('#wkCrop'), cv = $('#wkScanCanvas'); if (!cropEl || !cv) return;
    var drag = null;
    function toCanvas(e) {
      var r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * scan.canvas.width, y: (e.clientY - r.top) / r.height * scan.canvas.height };
    }
    cropEl.addEventListener('pointerdown', function (e) {
      var h = e.target.closest('.wk-crop-h');
      var p = toCanvas(e);
      drag = { mode: h ? 'resize' : 'move', h: h ? h.getAttribute('data-h') : '', x0: p.x, y0: p.y, c0: { x: scan.crop.x, y: scan.crop.y, w: scan.crop.w, h: scan.crop.h } };
      e.preventDefault();
      try { cropEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    cropEl.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var p = toCanvas(e), dx = p.x - drag.x0, dy = p.y - drag.y0, c = drag.c0, W = scan.canvas.width, H = scan.canvas.height;
      if (drag.mode === 'move') {
        scan.crop = { x: Math.max(0, Math.min(W - c.w, c.x + dx)), y: Math.max(0, Math.min(H - c.h, c.y + dy)), w: c.w, h: c.h };
      } else {
        var nx = c.x, ny = c.y, nw = c.w, nh = c.h;
        if (drag.h === 'se') { nw = Math.max(60, Math.min(W - c.x, c.w + dx)); nh = Math.max(60, Math.min(H - c.y, c.h + dy)); }
        else { nx = Math.max(0, Math.min(c.x + c.w - 60, c.x + dx)); ny = Math.max(0, Math.min(c.y + c.h - 60, c.y + dy)); nw = c.x + c.w - nx; nh = c.y + c.h - ny; }
        scan.crop = { x: nx, y: ny, w: nw, h: nh };
      }
      layoutCrop();
    });
    var end = function () { drag = null; };
    cropEl.addEventListener('pointerup', end);
    cropEl.addEventListener('pointercancel', end);
  }
  function bindScanBar(stage) {
    var f = $('#wkScanFile');
    if (f) f.addEventListener('change', function () {
      var file = f.files && f.files[0]; if (!file) return;
      var img = new Image();
      img.onload = function () {
        var W = Math.min(1400, img.naturalWidth || img.width), sc = W / (img.naturalWidth || img.width);
        var H = Math.round((img.naturalHeight || img.height) * sc);
        var c = document.createElement('canvas'); c.width = W; c.height = H;
        c.getContext('2d').drawImage(img, 0, 0, W, H);
        scan.canvas = c; scan.demo = false;
        scan.spec = buildSheetSpec(gradePaperObj()); scan.result = null;
        scan.crop = autoLocateRegion(c) || { x: Math.round(W * 0.06), y: Math.round(H * 0.08), w: Math.round(W * 0.88), h: Math.round(H * 0.84) };
        renderScan(stage);
        toast(scan.crop.auto ? '已自动定位答题区，可拖动绿框微调后点「开始识别」' : '未自动识别到答题卡边框，请手动拖动绿框对准答题区');
      };
      img.onerror = function () { toast('图片读取失败，请换一张 JPG / PNG'); };
      img.src = URL.createObjectURL(file);
    });
    var loc = $('#wkScanLocate');
    if (loc) loc.addEventListener('click', function () {
      if (!scan.canvas) { toast('请先上传答题卡照片'); return; }
      var r = autoLocateRegion(scan.canvas);
      if (!r) { toast('没有找到清晰的答题卡黑色边框，请把绿框手动拖到答题区'); return; }
      scan.crop = r; scan.result = null;
      var body = $('#wkScanBody');
      if (body) { /* 只重定位裁剪框，避免重绘整页 */
        var cr = $('#wkCrop'); if (cr) { var W = scan.canvas.width, H = scan.canvas.height; cr.style.left = (r.x / W * 100) + '%'; cr.style.top = (r.y / H * 100) + '%'; cr.style.width = (r.w / W * 100) + '%'; cr.style.height = (r.h / H * 100) + '%'; }
      }
      toast('已自动定位答题区，确认后点「开始识别」');
    });
    var run = $('#wkScanRun');
    if (run) run.addEventListener('click', function () {
      if (!scan.canvas) { toast('请先上传答题卡照片'); return; }
      scan.spec = buildSheetSpec(gradePaperObj());
      scan.result = omrRecognize(scan.canvas, scan.spec, scan.crop);
      renderScanResult(stage);
    });
    var demo = $('#wkScanDemo');
    if (demo) demo.addEventListener('click', function () {
      var p = gradePaperObj(); if (!p) return;
      var spec = buildSheetSpec(p);
      var qs = p.qids.map(qById).filter(Boolean);
      var truth = {};
      qs.forEach(function (q) {
        var oc = optCountOf(q); if (!oc) return;
        var labels = optLabels(q);
        if (q.type === 'multi') truth[q.id] = labels.filter(function () { return Math.random() < 0.72; }).join('') || labels[0];
        else truth[q.id] = labels[Math.floor(Math.random() * oc)];
      });
      var c = document.createElement('canvas');
      drawSheet(c, spec, truth);
      scan.canvas = c; scan.crop = { x: spec.region.x, y: spec.region.y, w: spec.region.w, h: spec.region.h };
      scan.spec = spec; scan.truth = truth; scan.demo = true;
      scan.result = omrRecognize(scan.canvas, scan.spec, scan.crop);
      /* 与「真实答案」比对给出识别准确率（仅示例用） */
      var total = 0, right = 0;
      Object.keys(truth).forEach(function (qid) {
        var q = qById(qid), got = scan.result[qid] && scan.result[qid].ans;
        if (q.type === 'multi') {
          var t = truth[qid].split('').sort().join(''), g = (got || '').split('').sort().join('');
          total++; if (t === g) right++;
        } else { total++; if (got === truth[qid]) right++; }
      });
      scan.demoAcc = total ? Math.round(right / total * 100) : 0;
      renderScan(stage);
    });
    var sheet = $('#wkScanSheet');
    if (sheet) sheet.addEventListener('click', function () {
      var p = gradePaperObj(); if (!p) return;
      var spec = buildSheetSpec(p);
      var c = document.createElement('canvas');
      drawSheet(c, spec, null);
      var a = document.createElement('a');
      a.download = (p.title || '生物试卷').replace(/[\\/:*?"<>|]/g, '_') + '-答题卡.png';
      a.href = c.toDataURL('image/png');
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      toast('已导出空白答题卡 PNG，可打印后发放给学生');
    });
  }
  function renderScanResult(stage) {
    var box = $('#wkScanResult'); if (!box) return;
    var p = gradePaperObj(); if (!p) return;
    var qs = p.qids.map(qById).filter(Boolean);
    var res = scan.result || {};
    var html = '';
    if (scan.demo) html += '<div class="wk-scan-demo">示例样卡（模拟学生填涂）· 客观题识别准确率 <b>' + (scan.demoAcc != null ? scan.demoAcc + '%' : '—') + '</b> · 识别为空白或低置信度的气泡会进入复核队列</div>';
    html += '<div class="wk-scan-list">' + qs.map(function (q, i) {
      var r = res[q.id] || {};
      var oc = optCountOf(q);
      if (!oc) {
        return '<div class="wk-sres wk-sres-subj" data-qid="' + q.id + '"><span class="wk-pno">' + (i + 1) + '</span><span class="wk-q-type t-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>' +
          '<span class="wk-sres-stem">' + esc(q.stem) + '</span><span class="wk-sres-ans">主观题 · 需人工评分</span>' +
          '<label class="wk-sres-input">得分 <input type="number" min="0" max="' + q.score + '" step="0.5" value="0" data-sscore="' + q.id + '"></label></div>';
      }
      var conf = Math.round((r.conf || 0) * 100);
      var tag = r.review ? '<span class="wk-tag warn">待复核</span>' : '<span class="wk-tag ok">置信 ' + conf + '%</span>';
      return '<div class="wk-sres" data-qid="' + q.id + '"><span class="wk-pno">' + (i + 1) + '</span><span class="wk-q-type t-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>' +
        '<span class="wk-sres-stem">' + esc(q.stem) + '</span>' +
        '<span class="wk-sres-ans">识别：<b>' + esc(r.ans || '空白') + '</b></span>' + tag + '</div>';
    }).join('') + '</div>';
    var obj = qs.filter(function (q) { return optCountOf(q) > 0; });
    var low = obj.filter(function (q) { return res[q.id] && res[q.id].review; }).length;
    if (scan.demo && scan.truth) {
      html += '<div class="wk-scan-truth"><b>模拟学生填涂（真值）</b>' + qs.filter(function (q) { return optCountOf(q) > 0; }).map(function (q, i) { return '<span>' + (i + 1) + '.' + esc(scan.truth[q.id] || '') + '</span>'; }).join('') + '</div>';
    }
    html += '<div class="wk-scan-acts"><button type="button" class="btn-paper" id="wkScanApply">应用识别结果并保存记录</button>' +
      '<span class="wk-scan-sum">客观题 ' + obj.length + ' 题，自动判定 ' + (obj.length - low) + ' 题，进入复核 ' + low + ' 题</span></div>';
    box.innerHTML = html;
    var apply = $('#wkScanApply');
    if (apply) apply.addEventListener('click', function () {
      /* 写入记录：客观题按识别结果自动判分，主观题按人工填写分数 */
      var items = [], total = 0, max = 0, review = false;
      qs.forEach(function (q) {
        var it = { qid: q.id, type: q.type, max: +q.score || 0, score: 0, ans: '', correct: false, conf: 1, review: false, comment: '' };
        var oc = optCountOf(q);
        if (oc) {
          var r = res[q.id] || {};
          it.ans = r.ans || ''; it.correct = objectiveCorrect(q, r.ans); it.score = it.correct ? it.max : 0;
          it.conf = r.conf || 0; it.review = !!r.review;
          if (it.review) it.comment = '识别置信度低，请复核';
        } else {
          var inp = $('[data-sscore="' + q.id + '"]', box);
          var sc = inp ? Math.max(0, Math.min(it.max, +inp.value || 0)) : 0;
          it.score = sc; it.correct = sc >= it.max * 0.6; it.review = true; it.comment = '主观题由教师评分';
        }
        if (it.review) review = true;
        total += it.score; max += it.max; items.push(it);
      });
      var student = ($('#wkStudent') && $('#wkStudent').value || '').trim() || '匿名学生';
      ui.student = student;
      S.records.unshift({ id: uid('r'), paperId: p.id, paperTitle: p.title || '未命名试卷', student: student, at: Date.now(), items: items, total: total, max: max, review: review, source: 'scan' });
      save(true); renderRecs();
      toast('已保存扫描批改记录：' + student + ' ' + total + ' / ' + max + ' 分');
    });
  }

  /* ============================================================
     04 · 析评 · 学情
     ============================================================ */
  function computeStats(records) {
    var st = { n: records.length, avg: 0, max: 0, min: 0, pass: 0, exc: 0, dist: [0, 0, 0, 0, 0], q: {}, kp: {}, subjAvg: 0, objAvg: 0, objN: 0, subjN: 0, review: 0 };
    if (!records.length) return st;
    var sum = 0, objS = 0, objM = 0, subS = 0, subM = 0;
    records.forEach(function (r) {
      var pct = r.max ? r.total / r.max * 100 : 0;
      sum += pct;
      st.max = Math.max(st.max, pct); st.min = st.min ? Math.min(st.min, pct) : pct;
      if (pct >= 60) st.pass++;
      if (pct >= 85) st.exc++;
      st.dist[Math.min(4, Math.floor(pct / 20))]++;
      if (r.review) st.review++;
      r.items.forEach(function (it) {
        var q = qById(it.qid);
        var qk = it.qid;
        if (!st.q[qk]) st.q[qk] = { n: 0, sum: 0, max: 0, kp: q ? q.kp : '未知', type: it.type };
        st.q[qk].n++; st.q[qk].sum += it.score; st.q[qk].max += it.max;
        if (q) {
          if (!st.kp[q.kp]) st.kp[q.kp] = { n: 0, sum: 0, max: 0 };
          st.kp[q.kp].n++; st.kp[q.kp].sum += it.score; st.kp[q.kp].max += it.max;
        }
        if (it.type === 'fill' || it.type === 'short') { subS += it.score; subM += it.max; st.subjN++; }
        else { objS += it.score; objM += it.max; st.objN++; }
      });
    });
    st.avg = sum / records.length;
    st.passRate = st.pass / records.length * 100;
    st.excRate = st.exc / records.length * 100;
    st.objAvg = objM ? objS / objM * 100 : 0;
    st.subjAvg = subM ? subS / subM * 100 : 0;
    return st;
  }
  function barRow(label, pct, extra, cls) {
    return '<div class="wk-bar-row"><span class="wk-bar-lb">' + label + '</span><span class="wk-bar-track"><i class="' + (cls || '') + '" style="width:' + Math.max(0, Math.min(100, pct)).toFixed(1) + '%"></i></span><span class="wk-bar-val">' + (extra != null ? extra : pct.toFixed(1) + '%') + '</span></div>';
  }
  function renderReport() {
    var box = $('#wkReport'); if (!box) return;
    var recs = S.records;
    if (!recs.length) {
      box.innerHTML = '<div class="wk-empty wk-empty-big"><div class="wk-scan-ic">◔</div><p>还没有学情数据。先到「批改 · 扫描」完成一份试卷的批改并保存，这里会自动生成班级报告。</p><button type="button" class="btn-paper ghost" id="wkGoGrade">去批改</button></div>';
      var g = $('#wkGoGrade'); if (g) g.addEventListener('click', function () { setTab('grade'); });
      return;
    }
    var st = computeStats(recs);
    var distLabels = ['0–59', '60–69', '70–79', '80–89', '90–100'];
    var maxD = Math.max.apply(null, st.dist) || 1;
    /* 逐题得分率（按最近一份试卷的题目顺序，跨全部记录汇总） */
    var lastPaperId = recs[0].paperId;
    var p = paperById(lastPaperId) || (draftPaper && draftPaper.id === lastPaperId ? draftPaper : null);
    var qids = p ? p.qids.slice() : recs[0].items.map(function (it) { return it.qid; });
    var qRows = qids.map(function (qid, i) {
      var s = st.q[qid]; var q = qById(qid);
      if (!s) return '';
      var pct = s.max ? s.sum / s.max * 100 : 0;
      return '<div class="wk-qrow"><span class="wk-qrow-no">' + (i + 1) + '</span><span class="wk-qrow-stem" title="' + esc(q ? q.stem : '') + '">' + esc(q ? q.stem : qid) + '</span><span class="wk-qrow-bar"><i class="' + (pct < 60 ? 'bad' : pct < 80 ? 'mid' : '') + '" style="width:' + pct.toFixed(1) + '%"></i></span><span class="wk-qrow-val">' + pct.toFixed(0) + '%</span></div>';
    }).join('');
    /* 知识点 */
    var kps = Object.keys(st.kp).map(function (k) { var v = st.kp[k]; return { k: k, pct: v.max ? v.sum / v.max * 100 : 0, n: v.n }; }).sort(function (a, b) { return a.pct - b.pct; });
    var weak = kps.filter(function (x) { return x.pct < 60; });
    var mid = kps.filter(function (x) { return x.pct >= 60 && x.pct < 80; });
    var kpRows = kps.map(function (x) {
      return barRow(esc(x.k) + ' <em>' + x.n + '人次</em>', x.pct, x.pct.toFixed(0) + '%', x.pct < 60 ? 'bad' : x.pct < 80 ? 'mid' : '');
    }).join('');
    /* 讲评建议 */
    var sug = [];
    weak.slice(0, 4).forEach(function (x) { sug.push('<li><b>' + esc(x.k) + '</b> 得分率仅 ' + x.pct.toFixed(0) + '%，建议课堂用变式题重讲概念，并配套 3–5 道同类巩固练习。</li>'); });
    if (st.subjAvg && st.subjAvg < st.objAvg - 12) sug.push('<li>主观题得分率（' + st.subjAvg.toFixed(0) + '%）明显低于客观题（' + st.objAvg.toFixed(0) + '%），需加强<strong>规范表达与要点作答</strong>训练：先列要点，再组织语言。</li>');
    if (st.passRate < 70) sug.push('<li>及格率 ' + st.passRate.toFixed(0) + '%，低于 70%，建议对 60 分以下学生做一次面对面错题归因，区分「概念不清」与「审题失误」。</li>');
    if (st.review) sug.push('<li>仍有 ' + st.review + ' 份记录存在待复核项，复核后数据更准确。</li>');
    if (!sug.length) sug.push('<li>整体掌握良好，可针对 80% 以下的知识点布置少量拔高题，并增加情境化、探究性题目训练。</li>');

    box.innerHTML =
      '<div class="wk-rep-kpis">' +
      '<div class="wk-kpi"><span>批改份数</span><b>' + st.n + '</b><em>份</em></div>' +
      '<div class="wk-kpi"><span>平均得分率</span><b>' + st.avg.toFixed(1) + '</b><em>%</em></div>' +
      '<div class="wk-kpi"><span>及格率（≥60%）</span><b>' + st.passRate.toFixed(0) + '</b><em>%</em></div>' +
      '<div class="wk-kpi"><span>优秀率（≥85%）</span><b>' + st.excRate.toFixed(0) + '</b><em>%</em></div>' +
      '<div class="wk-kpi"><span>客观题得分率</span><b>' + st.objAvg.toFixed(0) + '</b><em>%</em></div>' +
      '<div class="wk-kpi"><span>主观题得分率</span><b>' + st.subjAvg.toFixed(0) + '</b><em>%</em></div>' +
      '</div>' +
      '<div class="wk-rep-grid">' +
      '<div class="wk-rep-card"><div class="wk-card-head"><h3>分数段分布</h3><span class="wk-hint">共 ' + st.n + ' 份</span></div><div class="wk-hist">' +
      st.dist.map(function (c, i) { return '<div class="wk-hist-col"><span class="wk-hist-v">' + c + '</span><i style="height:' + Math.max(4, c / maxD * 100) + '%"></i><span class="wk-hist-l">' + distLabels[i] + '</span></div>'; }).join('') +
      '</div></div>' +
      '<div class="wk-rep-card"><div class="wk-card-head"><h3>知识点掌握度</h3><span class="wk-hint">由低到高</span></div><div class="wk-bars">' + kpRows + '</div></div>' +
      '<div class="wk-rep-card wk-rep-wide"><div class="wk-card-head"><h3>逐题得分率 · ' + esc(p ? p.title || '最近试卷' : '最近试卷') + '</h3><span class="wk-hint">跨全部记录汇总</span></div><div class="wk-qrows">' + qRows + '</div></div>' +
      '<div class="wk-rep-card wk-rep-wide"><div class="wk-card-head"><h3>讲评建议</h3><span class="wk-hint">依据得分率自动生成</span></div><ul class="wk-sug">' + sug.join('') + '</ul>' +
      '<div class="wk-rep-acts"><button type="button" class="btn-paper ghost" id="wkExportCsv">导出成绩 CSV</button><button type="button" class="btn-paper ghost" id="wkGoReview">处理待复核（' + st.review + '）</button></div></div>' +
      '</div>';
    var csv = $('#wkExportCsv');
    if (csv) csv.addEventListener('click', function () { exportCSV(); });
    var rv = $('#wkGoReview');
    if (rv) rv.addEventListener('click', function () { setTab('grade'); toast('在右侧批改记录中点「查看详情」，对标记「复核」的题目核对后可重新批改保存'); });
  }
  function exportCSV() {
    if (!S.records.length) { toast('没有可导出的记录'); return; }
    var rows = [['学生', '试卷', '得分', '满分', '得分率', '批改方式', '时间', '待复核']];
    S.records.forEach(function (r) {
      rows.push([r.student, r.paperTitle, r.total, r.max, (r.max ? (r.total / r.max * 100).toFixed(1) : '0') + '%', r.source === 'scan' ? '扫描识别' : '逐题录入', fmtTime(r.at), r.review ? '是' : '否']);
    });
    var csv = '\ufeff' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '生物成绩-' + fmtTime(Date.now()).replace(/[ :]/g, '') + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast('已导出成绩 CSV');
  }

  /* ============================================================
     AI 设置弹层
     ============================================================ */
  function openAiModal() {
    var m = $('#wkModal'); if (!m) return;
    var c = aiCfg();
    $('#wkAiBase').value = c.base || '';
    $('#wkAiKey').value = c.key || '';
    $('#wkAiModel').value = c.model || '';
    m.classList.add('on'); m.setAttribute('aria-hidden', 'false');
  }
  function closeAiModal() { var m = $('#wkModal'); if (!m) return; m.classList.remove('on'); m.setAttribute('aria-hidden', 'true'); }
  function bindAiModal() {
    var m = $('#wkModal'); if (!m) return;
    $('#wkAiBtn').addEventListener('click', openAiModal);
    $('#wkModalX').addEventListener('click', closeAiModal);
    m.addEventListener('click', function (e) { if (e.target === m) closeAiModal(); });
    $('#wkAiSave').addEventListener('click', function () {
      var c = { base: $('#wkAiBase').value.trim(), key: $('#wkAiKey').value.trim(), model: $('#wkAiModel').value.trim() };
      if (!c.base || !c.key || !c.model) { toast('三项都填写后才能启用在线 AI；留空将使用本地要点匹配'); return; }
      if (!/^https?:\/\//i.test(c.base)) { toast('接口地址需以 http:// 或 https:// 开头'); return; }
      try { localStorage.setItem(AIKEY, JSON.stringify(c)); } catch (e) {}
      syncStatus(); closeAiModal(); toast('AI 设置已保存，简答题将调用在线模型评分');
    });
    $('#wkAiClear').addEventListener('click', function () {
      try { localStorage.removeItem(AIKEY); } catch (e) {}
      $('#wkAiBase').value = ''; $('#wkAiKey').value = ''; $('#wkAiModel').value = '';
      syncStatus(); closeAiModal(); toast('已清除 AI 配置，恢复本地要点匹配');
    });
  }

  /* ============================================================
     初始化与事件绑定
     ============================================================ */
  var inited = false;
  function init() {
    if (inited) return;
    var root = $('.panel-work'); if (!root) return;
    inited = true;
    S = load();
    ui.subj = {};
    /* 恢复上次的作答草稿 */
    try {
      var d = localStorage.getItem('bioatlas.wk.draft.' + (ensureGradePaper() || ''));
      if (d) { var o = JSON.parse(d); ui.answers = o.answers || {}; ui.subj = o.subj || {}; ui.student = o.student || ''; }
    } catch (e) {}

    /* 标签切换 */
    var tabs = $('#wkTabs');
    if (tabs) tabs.addEventListener('click', function (e) {
      var b = e.target.closest('.wk-tab'); if (b) setTab(b.getAttribute('data-wk'));
    });
    /* 题库筛选 */
    var chips = $('#wkTypeChips');
    if (chips) chips.addEventListener('click', function (e) {
      var b = e.target.closest('.wk-chip'); if (!b) return;
      ui.filterType = b.getAttribute('data-type');
      $$('.wk-chip', chips).forEach(function (c) { c.classList.toggle('on', c === b); });
      renderBank();
    });
    var srch = $('#wkSearch');
    if (srch) srch.addEventListener('input', function () { ui.kw = srch.value; renderBank(); });
    /* 题库列表操作 */
    var qlist = $('#wkQList');
    if (qlist) qlist.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var art = b.closest('.wk-q'), id = art.getAttribute('data-id'), q = qById(id), act = b.getAttribute('data-act');
      if (!q) return;
      if (act === 'edit') { fillEditor(q); var ed = $('#wkEditor'); if (ed) ed.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      if (act === 'add') {
        var d = ensureDraft();
        if (d.qids.indexOf(id) < 0) { d.qids.push(id); d.saved = false; }
        save(); renderBank(); toast('已加入试卷（共 ' + d.qids.length + ' 题）');
      }
      if (act === 'dup') {
        var c = JSON.parse(JSON.stringify(q)); c.id = uid('q'); c.src = 'user'; c.at = Date.now(); c.stem = q.stem + '（副本）';
        S.bank.unshift(c); save(); renderBank(); toast('已复制为新题');
      }
      if (act === 'del') {
        if (!confirm('确定删除这道题吗？已保存试卷中引用它的位置会显示为缺失。')) return;
        S.bank = S.bank.filter(function (x) { return x.id !== id; });
        save(); renderBank();
      }
    });
    /* 编辑表单 */
    var ftype = $('#wkFType'); if (ftype) ftype.addEventListener('change', syncEditorType);
    /* 全局兜底：未预期的异常给出提示，避免界面静默失效 */
    window.addEventListener('error', function (ev) {
      if (ev && ev.filename && ev.filename.indexOf('exam-workbench') >= 0) { try { toast('工作台脚本异常：' + (ev.message || '')); } catch (e) {} }
    });
    var addOpt = $('#wkAddOpt'); if (addOpt) addOpt.addEventListener('click', function () {
      if (edOpts.length >= 5) { toast('最多 5 个选项（A–E）'); return; }
      edOpts.push(''); renderOptInputs(edOpts);
    });
    var saveQ = $('#wkSaveQ'); if (saveQ) saveQ.addEventListener('click', saveQuestion);
    var cancelQ = $('#wkCancelQ'); if (cancelQ) cancelQ.addEventListener('click', function () { fillEditor(null); });
    var resetQ = $('#wkEdReset'); if (resetQ) resetQ.addEventListener('click', function () { fillEditor(null); });

    /* 组卷 */
    var titleEl = $('#wkPaperTitle');
    if (titleEl) titleEl.addEventListener('input', function () { ensureDraft().title = titleEl.value; ensureDraft().saved = false; });
    var autoB = $('#wkAutoBuild'); if (autoB) autoB.addEventListener('click', function () {
      var d = ensureDraft();
      if (d.qids.length) { draftPaper = { id: uid('p'), title: '', qids: [], saved: false }; }
      autoBuild();
    });
    var clrP = $('#wkClearPaper'); if (clrP) clrP.addEventListener('click', function () {
      draftPaper = { id: uid('p'), title: '', qids: [], saved: false };
      renderPaper(); renderBank();
    });
    var plist = $('#wkPaperList');
    if (plist) plist.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pact]'); if (!b) return;
      var id = b.closest('.wk-pitem').getAttribute('data-id'), d = ensureDraft(), i = d.qids.indexOf(id), act = b.getAttribute('data-pact');
      if (i < 0) return;
      if (act === 'rm') d.qids.splice(i, 1);
      if (act === 'up' && i > 0) { d.qids.splice(i, 1); d.qids.splice(i - 1, 0, id); }
      if (act === 'down' && i < d.qids.length - 1) { d.qids.splice(i, 1); d.qids.splice(i + 1, 0, id); }
      d.saved = false; renderPaper(); renderBank();
    });
    var pick = $('#wkPickList');
    if (pick) pick.addEventListener('click', function (e) {
      var b = e.target.closest('.wk-pickbtn'); if (!b) return;
      draftToggle(b.getAttribute('data-pid'));
    });
    var saveP = $('#wkSavePaper'); if (saveP) saveP.addEventListener('click', savePaper);
    var expP = $('#wkPrintPaper'); if (expP) expP.addEventListener('click', exportPaper);
    var mkSheet = $('#wkMakeSheet'); if (mkSheet) mkSheet.addEventListener('click', function () {
      var d = ensureDraft();
      if (!d.qids.length) { toast('试卷为空，无法生成答题卡'); return; }
      if (!d.saved) savePaper();
      setTab('grade'); ui.gradeMode = 'scan';
      scan.canvas = null; scan.result = null;
      renderGrade();
      toast('已按本卷生成答题卡模板，可上传照片或点「示例」体验识别');
    });

    /* 批改 */
    var gsel = $('#wkGradePaper');
    if (gsel) gsel.addEventListener('change', function () { ui.gradePaperId = gsel.value; ui.answers = {}; ui.subj = {}; scan.canvas = null; scan.result = null; renderGrade(); });
    var stInp = $('#wkStudent');
    if (stInp) stInp.addEventListener('input', function () { ui.student = stInp.value; saveDraftAns(); });
    var modes = $('#wkGradeModes');
    if (modes) modes.addEventListener('click', function (e) {
      var b = e.target.closest('.wk-chip'); if (!b) return;
      ui.gradeMode = b.getAttribute('data-mode');
      renderGrade();
    });
    var recs = $('#wkRecs');
    if (recs) recs.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ract]'); if (!b) return;
      var rid = b.closest('.wk-rec').getAttribute('data-rid'), r = null;
      for (var i = 0; i < S.records.length; i++) if (S.records[i].id === rid) { r = S.records[i]; break; }
      if (!r) return;
      if (b.getAttribute('data-ract') === 'del') {
        if (!confirm('确定删除 ' + r.student + ' 的这份批改记录吗？')) return;
        S.records = S.records.filter(function (x) { return x.id !== rid; });
        save(true); renderRecs(); if (ui.tab === 'report') renderReport();
      } else {
        var holder = $('#wkRecDetail');
        if (!holder) { holder = document.createElement('div'); holder.id = 'wkRecDetail'; holder.className = 'wk-rec-detail'; $('#wkRecs').parentNode.appendChild(holder); }
        holder.innerHTML = recDetailHTML(r);
        holder.style.display = '';
        $('#wkRecClose').addEventListener('click', function () { holder.style.display = 'none'; });
        holder.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });

    /* 状态栏按钮 */
    bindAiModal();
    fillEditor(null);
    renderBank();
    syncStatus();
  }

  /* 进入面板时刷新（供 app.js 调用） */
  function onPanel(k) {
    if (k !== 5 || !inited) return;
    syncStatus();
    if (ui.tab === 'bank') renderBank();
    else if (ui.tab === 'paper') renderPaper();
    else if (ui.tab === 'grade') renderGrade();
    else renderReport();
  }

  window.BioWorkbench = { init: init, onPanel: onPanel, _state: function () { return S; }, _autoLocate: autoLocateRegion };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
})();
