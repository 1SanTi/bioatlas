/* 生命经纬 · 考命析评工作台
 * 客观题：真实 Canvas OMR + 答案键规则评分；主观题：量规建议 + 教师终审。
 * 演示学生均为虚构代号，不上传答题卡影像。
 */
(function () {
  'use strict';
  var KEY = 'BABAABBBBACCDCABBADBACDCD'.split('');
  var TOPICS = ['生物的特征','生物与环境的关系','生态系统与生物圈','生态系统自动调节','显微镜与真菌','植物体结构与运输','蒸腾作用','呼吸作用应用','植物细胞结构','血液组成与功能','泌尿系统','心脏与血液循环','眼与视觉','神经调节','激素调节','动物类群','动物行为与变温动物','动物行为','病毒与生活','生物多样性','植物的无性生殖','变异的类型','自然选择','免疫与计划免疫','科学探究与对照实验'];
  var RUBRICS = [
    {n:26,score:6,title:'细胞结构与功能综合识图',ref:'液泡；细胞核；细胞核控制遗传；根毛增大吸收面积；鞭毛；共生。',keys:['液泡','细胞核','吸收','鞭毛','共生']},
    {n:27,score:10,title:'洞庭湖候鸟保护与科学探究',ref:'生产者、消费者、分解者；传染源；数量上升与自动调节；射频磁场变量与对照；就地保护及具体行动。',keys:['生产者','消费者','分解者','传染源','自动调节','射频','对照','就地保护']},
    {n:28,score:8,title:'动物分类与生态农业',ref:'鸡；肺；生产者；维持生态平衡；幼虫；蛋白质、氨基酸；能量多级利用与物质循环。',keys:['鸡','肺','生产','生态平衡','幼虫','蛋白质','氨基酸','能量','物质循环']},
    {n:29,score:9,title:'人体呼吸生理与模型评价',ref:'肺与膈肌；膈肌收缩；呼吸道周围毛细血管；温暖空气；指出模型传热和气体流动不足并提出改进。',keys:['肺','膈肌','收缩','毛细血管','温暖','传热','气体','改进']},
    {n:30,score:7,title:'蒸腾作用实验探究',ref:'失水量高于；叶；A 与 C；保卫细胞、气孔张开；密封接口、重复实验、空白对照。',keys:['高于','叶','A','C','保卫','张开','密封','重复','对照']},
    {n:31,score:10,title:'豌豆杂交实践与遗传规律',ref:'自花传粉；柱头；受精卵；子房壁；RR、Rr；3∶1；不可遗传变异与可遗传变异。',keys:['自花传粉','柱头','受精卵','子房壁','RR','Rr','3','不可遗传','可遗传']}
  ];
  var KNOWLEDGE = [
    {name:'生态系统与生物圈',qs:[2,3,4,20],desc:'组成、食物链、自动调节与保护'},
    {name:'科学探究与实验评价',qs:[5,25],desc:'对照、变量、证据与模型改进'},
    {name:'植物生理与结构',qs:[6,7,8,9,21],desc:'运输、蒸腾、呼吸与生殖'},
    {name:'人体生理与调节',qs:[10,11,12,13,14,15],desc:'循环、泌尿、视觉、神经与激素'},
    {name:'动物、微生物与免疫',qs:[16,17,18,19,24],desc:'类群、行为、病毒与免疫'},
    {name:'遗传、变异与进化',qs:[22,23],desc:'变异类型与自然选择'}
  ];
  var $ = function (s, p) { return (p || document).querySelector(s); };
  var $$ = function (s, p) { return Array.prototype.slice.call((p || document).querySelectorAll(s)); };
  var state = {view:'overview',students:[],currentId:null,recognized:[],confidences:[],scanReady:false,imageLoaded:false,gradingMode:'rule',blueprint:null,recordFilter:'all',recordQuery:'',bankType:'all',bankQuery:'',helpCat:'all',helpQuery:'',dims:['生命观念','科学思维','探究实践','规范表达']};
  var canvas, ctx, originalImage = null, toastTimer = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function ico(name) { return '<svg class="ic"><use href="#i-'+name+'"/></svg>'; }

  var HELP_CARDS = [
    {id:'start-overview',cat:'start',catLabel:'快速入门',tint:'t-mint',icon:'home',tag:'快速入门 · 约 2 分钟',title:'认识工作台与评价闭环',desc:'用一条主线串起总览、录入、批改、统计、分析、命题六个环节。',steps:[
      {t:'先看总览',d:'「工作台总览」会汇总已录入答卷、待复核数量、班级均分与知识掌握概览，并显示最近教学任务。'},
      {t:'按闭环推进',d:'点击顶部「教—考—命—析—评」闭环条上的任一步，或左侧导航，即可进入对应工作区；左侧还会显示待复核徽标。'},
      {t:'善用快捷工作区',d:'总览底部的四张快捷卡片可直达扫描、批改记录、题库和使用帮助。'}],tip:'所有页面共用同一份班级数据：在批改页确认成绩后，统计、分析与记录会同步更新。',go:'overview',goLabel:'回到总览'},
    {id:'start-sheet',cat:'start',catLabel:'快速入门',tint:'t-sky',icon:'scan',tag:'快速入门 · 约 3 分钟',title:'上传与识别答题卡',desc:'支持本站标准答题卡 JPG / PNG / WebP 影像，本机完成四角定位与填涂识别。',steps:[
      {t:'准备影像',d:'完整拍下答题卡四角定位块，避免倾斜、阴影、反光和裁切；图片不超过 20MB。'},
      {t:'上传或载入示例',d:'在「录入 · 识别」点击上传区域选择文件，或点「载入示例扫描件」生成一张演示答题卡验证流程。'},
      {t:'确认识别结果',d:'点击「开始 OMR 识别」，查看 25 题识别结果；标黄题号表示置信度较低，可直接用下拉框更正后送入批改。'}],tip:'识别在浏览器 Canvas 内完成，答题卡影像不会自动上传到任何服务器。',go:'scan',goLabel:'去上传答题卡'},
    {id:'grade-omr',cat:'grade',catLabel:'批改流程',tint:'t-butter',icon:'target',tag:'批改流程 · 约 2 分钟',title:'OMR 识别与低置信度复核',desc:'机器读取填涂，但不确定的地方必须由教师确认，避免静默误判。',steps:[
      {t:'看置信度',d:'识别结果区会显示平均置信度、已读取填涂数与建议复核数；置信度低于 0.72 的题号会标黄。'},
      {t:'处理多选与空选',d:'多选会以红色标出并计 0 分；空选可手动补选或保持空白。教师手动更正后置信度按 1 记录。'},
      {t:'核对答案键',d:'标准答案默认 25 个字母，每题 2 分；修改答案键后需保证仍为 25 个 A–D 字母。'}],tip:'在「引擎与设置」中可开启「低置信度选择题必须复核」，让质量门始终保持开启。',go:'scan',goLabel:'去识别答题卡'},
    {id:'grade-obj',cat:'grade',catLabel:'批改流程',tint:'t-sage',icon:'check',tag:'批改流程 · 约 2 分钟',title:'客观题自动评分',desc:'25 道选择题按标准答案逐题比对，程序汇总得分，过程可追溯。',steps:[
      {t:'选择学生',d:'在「智能批改」顶部下拉框切换学生，或在「批改记录」点击某条记录的「查看批改」。'},
      {t:'查看逐题结果',d:'绿色为正确、红色为错误，卡片上同时显示学生作答、标准答案与得分；右侧环形图实时汇总总分。'},
      {t:'重新计算与确认',d:'修改答案键或作答后可点「重新计算客观题」；确认无误后点「确认本次批改」，成绩才进入已复核状态。'}],tip:'客观题评分完全由规则计算，不依赖 AI，也不受网络影响。',go:'grading',goLabel:'去批改'},
    {id:'grade-subj',cat:'grade',catLabel:'批改流程',tint:'t-peach',icon:'pen',tag:'批改流程 · 约 4 分钟',title:'非选择题量规与 AI 复审',desc:'先由量规给出建议，再由教师逐题调整分值并终审，AI 只做辅助。',steps:[
      {t:'录入作答文字',d:'在每题文本框中录入学生作答要点；本地量规会按参考要点命中情况给出建议分与说明。'},
      {t:'可选 AI 复审',d:'在「引擎与设置」配置 OpenAI 兼容接口、模型与 Key 后，切换「AI 量规复审」并点「生成评分建议」；未配置时可继续使用本地量规。'},
      {t:'教师终审',d:'拖动滑块或直接输入分数，核对评语后点「确认本次批改」；AI 建议不会自动归档。'}],tip:'发送给 AI 的只有题目量规与作答文字，请勿发送真实学生姓名等敏感信息。',go:'grading',goLabel:'去批改主观题'},
    {id:'data-stats',cat:'data',catLabel:'数据与命题',tint:'t-aqua',icon:'chart',tag:'数据与命题 · 约 2 分钟',title:'成绩统计与导出',desc:'自动汇总平均分、及格率、标准差、分数分布与低得分率题号。',steps:[
      {t:'查看统计指标',d:'「成绩统计」顶部展示平均分、最高分、及格率、标准差；直方图显示五个分数段人数。'},
      {t:'定位薄弱题号',d:'右侧按得分率由低到高列出选择题，帮助快速发现需要讲评的题目。'},
      {t:'导出数据',d:'可导出 CSV 成绩台账；在总览或批改记录也可导出 JSON 班级报告与记录，便于留档或二次分析。'}],tip:'导出前建议先确认所有待复核任务，避免统计口径混入未终审成绩。',go:'stats',goLabel:'去成绩统计'},
    {id:'data-analysis',cat:'data',catLabel:'数据与命题',tint:'t-lilac',icon:'compass',tag:'数据与命题 · 约 3 分钟',title:'学情分析与教学建议',desc:'把分数还原为知识主题、核心素养与可执行的下一课时教学行动。',steps:[
      {t:'看知识主题掌握度',d:'系统按 6 大主题计算掌握度（实际得分 / 满分），低于 70% 会以暖色提示。'},
      {t:'读优先干预',d:'「优先干预」按掌握度从低到高给出三条诊断线索，帮助区分概念错误、读图错误与表达问题。'},
      {t:'落地教学行动',d:'「下一课时教学建议」给出概念再建构、探究分层训练、补偿与再评价三步行动，教师可据此调整教案。'}],tip:'学情数据来自当前班级的全部演示与本地录入学生，可在「批改记录」中逐份复核原始作答。',go:'analysis',goLabel:'去学情分析'},
    {id:'data-design',cat:'data',catLabel:'数据与命题',tint:'t-rose',icon:'sparkles',tag:'数据与命题 · 约 3 分钟',title:'数据反哺闭环命题',desc:'依据薄弱主题、课标与湖南中考题型，生成补偿练习任务单与命题蓝图。',steps:[
      {t:'填写任务单',d:'在「闭环命题」设置主题、年级、题量、难度结构和命题要求（湖南情境、数据图表、实验探究、评分量规）。'},
      {t:'生成并审校蓝图',d:'点击「生成命题蓝图」得到逐题题型、情境、能力层级、难度与分值建议；蓝图是命题脚手架，不是成品试卷。'},
      {t:'导出与落地',d:'可导出蓝图 JSON，交给教师团队继续命制、审校与排版；题库页的「加入任务单」也能把主题快速带入。'}],tip:'任何 AI 扩写的题干都必须经过科学性、适标性和答案唯一性审查后才能进入学生练习。',go:'design',goLabel:'去生成蓝图'},
    {id:'privacy',cat:'system',catLabel:'系统与隐私',tint:'t-sand',icon:'shield',tag:'系统与隐私 · 约 2 分钟',title:'数据隐私与 AI 接口设置',desc:'本地优先的数据边界，以及 OpenAI 兼容接口的可选配置方式。',steps:[
      {t:'本地存储边界',d:'答题卡影像只在浏览器内识别；自定义学生数据保存在 localStorage，可在设置中关闭「保存本班任务」。'},
      {t:'配置 AI 接口',d:'在「引擎与设置」填写接口地址、模型名与 API Key，先点「测试连接」再保存；Key 仅保存在 sessionStorage，关闭标签页即清除。'},
      {t:'评价质量策略',d:'可勾选关注维度、开启低置信度复核；主观题教师终审始终开启，AI 建议不自动归档。'}],tip:'浏览器直连接口需要服务商允许跨域；若连接失败，可继续使用本地量规与规则评分完成全部流程。',go:'settings',goLabel:'去引擎与设置'}
  ];

  var FAQS = [
    {q:'为什么有些选择题会被标黄？',a:'识别置信度低于 0.72 的题号会标黄，提示教师核对。可能是填涂偏浅、多选、空选或定位偏差；可直接用下拉框手动更正，确认后再送批改。'},
    {q:'可以拍自己的答题卡吗？',a:'可以，但建议使用本站生成的标准答题卡，并完整保留四角定位块，避免倾斜、阴影、反光和裁切。支持 JPG / PNG / WebP，单张不超过 20MB。'},
    {q:'AI 给出的主观题分数会直接生效吗？',a:'不会。AI 或本地量规只生成建议分与评语，必须由教师在「智能批改」中核对并点击「确认本次批改」后才进入已复核状态。'},
    {q:'学生数据和答题卡会上传到服务器吗？',a:'不会自动上传。答题卡影像仅在浏览器内用于 OMR 识别，识别结果与学生数据保存在本机；只有你主动触发 AI 复审时，才会把题目量规和作答文字发送到你配置的接口。'},
    {q:'如何重新批改某位学生？',a:'进入「批改记录」，点击对应行的「查看批改」，或在「智能批改」顶部下拉框切换学生；修改后该记录会回到待复核状态，确认后重新计入统计。'},
    {q:'补偿练习蓝图能直接当作试卷使用吗？',a:'蓝图只提供题量、题型、情境素材、能力层级、难度与分值建议，是命题脚手架；仍需教师或教研组完成题干命制、审校与排版。'},
    {q:'可以导出哪些内容？',a:'可导出 CSV 成绩台账、JSON 班级评价报告、JSON 批改记录以及补偿练习蓝图 JSON，方便留档或二次分析。'}
  ];
  function helpCardById(id) { return HELP_CARDS.filter(function(c){return c.id===id;})[0] || null; }
  function toast(msg) { var t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(function(){t.classList.remove('show');},2600); }
  function objective(student) { return student.answers.reduce(function(sum,a,i){return sum+(a===KEY[i]?2:0);},0); }
  function subjective(student) { return student.subjective.reduce(function(a,b){return a+(+b||0);},0); }
  function total(student) { return objective(student)+subjective(student); }
  function average(list) { return list.length ? list.reduce(function(a,b){return a+b;},0)/list.length : 0; }
  function round1(n) { return Math.round(n*10)/10; }
  function currentStudent() { return state.students.filter(function(s){return s.id===state.currentId;})[0] || state.students[0]; }
  function demoText(r, idx) {
    if (idx % 4 === 0) return r.ref;
    if (idx % 4 === 1) return r.keys.slice(0,Math.max(2,r.keys.length-2)).join('；') + '。';
    if (idx % 4 === 2) return r.keys.slice(0,Math.max(2,Math.floor(r.keys.length*.65))).join('；') + '。';
    return r.keys.slice(0,3).join('；') + '。';
  }
  function makeDemoStudents() {
    var wrongCounts=[2,4,6,3,8,5,1,7,4,9,3,6];
    return wrongCounts.map(function(wc,idx){
      var answers=KEY.slice();
      for(var w=0;w<wc;w++){var q=(idx*3+w*7+4)%25;var wrong=(KEY[q].charCodeAt(0)-65+1+(w%3))%4;answers[q]='ABCD'[wrong];}
      var rate=.94-idx*.025;
      var subs=RUBRICS.map(function(r,j){return Math.max(0,Math.min(r.score,Math.round(r.score*(rate-((idx+j)%4)*.035)*2)/2));});
      return {id:'demo-'+(idx+1),name:'学生 '+String(idx+1).padStart(2,'0'),answers:answers,confidences:KEY.map(function(){return .96;}),subjective:subs,texts:RUBRICS.map(function(r){return demoText(r,idx);}),comments:[],status:idx<3?'pending':'done',demo:true};
    });
  }
  function persist() {
    if (!$('#persistData') || !$('#persistData').checked) return;
    try {
      var custom=state.students.filter(function(s){return !s.demo;});
      localStorage.setItem('bioatlas.assessment.students',JSON.stringify(custom));
    } catch(e) { /* 浏览器禁用存储时仍可完成当前任务 */ }
  }
  function restore() {
    state.students=makeDemoStudents();
    try {
      var custom=JSON.parse(localStorage.getItem('bioatlas.assessment.students')||'[]');
      if(Array.isArray(custom)) custom.forEach(function(s){if(s&&s.id&&Array.isArray(s.answers)&&s.answers.length===25)state.students.push(s);});
    }catch(e){}
    state.currentId=state.students[0].id;
    try {
      $('#apiEndpoint').value=localStorage.getItem('bioatlas.ai.endpoint')||'';
      $('#apiModel').value=localStorage.getItem('bioatlas.ai.model')||'';
      $('#apiKey').value=sessionStorage.getItem('bioatlas.ai.key')||'';
      var dims=JSON.parse(localStorage.getItem('bioatlas.assessment.dims')||'null');
      if(Array.isArray(dims)&&dims.length) state.dims=dims;
    }catch(e){}
    syncDimChips();
    updateAiStatus();
  }
  function syncDimChips() {
    $$('#dimChips .dim-chip').forEach(function(b){b.classList.toggle('selected',state.dims.indexOf(b.getAttribute('data-dim'))>=0);});
  }

  function switchView(view) {
    state.view=view;
    $$('.work-view').forEach(function(v){v.classList.toggle('active',v.id==='view-'+view);});
    $$('.side-link').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-view')===view);});
    var panel=$('#view-'+view); $('#statusCurrent').textContent=panel?panel.getAttribute('data-title'):'工作台';
    if(view==='overview')renderOverview();
    if(view==='grading')renderGrading();
    if(view==='stats')renderStats();
    if(view==='analysis')renderAnalysis();
    if(view==='records')renderRecords();
    if(view==='bank')renderBank();
    if(view==='help')renderHelp();
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function metricHtml(icon,label,value,unit,foot,bg) {
    return '<div class="metric-card" style="--metric-bg:'+(bg||'#edf6ef')+'"><div class="metric-top"><span>'+label+'</span><i class="metric-icon">'+icon+'</i></div><div class="metric-value"><b>'+value+'</b><span>'+unit+'</span></div><div class="metric-foot">'+foot+'</div></div>';
  }
  function knowledgeRates() {
    return KNOWLEDGE.map(function(k){
      var rates=k.qs.map(function(q){return average(state.students.map(function(s){return s.answers[q-1]===KEY[q-1]?1:0;}));});
      return {name:k.name,desc:k.desc,rate:Math.round(average(rates)*100)};
    }).sort(function(a,b){return a.rate-b.rate;});
  }
  function renderOverview() {
    var scores=state.students.map(total), avg=average(scores), pending=state.students.filter(function(s){return s.status!=='done';}).length, done=state.students.length-pending;
    var d=new Date(), wd=['周日','周一','周二','周三','周四','周五','周六'], hour=d.getHours();
    var greet=hour<6?'夜深了':hour<9?'早上好':hour<12?'上午好':hour<14?'中午好':hour<18?'下午好':'晚上好';
    if($('#greetingText'))$('#greetingText').textContent=greet;
    if($('#todayLabel'))$('#todayLabel').textContent='TEACHING OVERVIEW · '+d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日 · '+wd[d.getDay()];
    if($('#heroSummary'))$('#heroSummary').innerHTML='<h3>今日教学速览 <span>LIVE</span></h3><div class="hero-sum-item"><span>已录入答卷</span><b>'+state.students.length+'<small>份</small></b></div><div class="hero-sum-item"><span>已复核</span><b>'+done+'<small>份</small></b></div><div class="hero-sum-item"><span>待复核</span><b>'+pending+'<small>份</small></b></div><div class="hero-sum-item"><span>班级均分</span><b>'+round1(avg)+'<small>分</small></b></div>';
    $('#metricGrid').innerHTML=metricHtml(ico('layers'),'已录入答卷',state.students.length,'份','<em>+1</em> 今日新增扫描任务')+metricHtml(ico('check'),'待教师复核',pending,'份','低置信度与主观题建议','#fff4df')+metricHtml(ico('target'),'班级平均分',round1(avg),'分','<em>客观题 '+round1(average(state.students.map(objective)))+'</em> / 50')+metricHtml(ico('compass'),'知识点覆盖率','100','%','6 大主题 · 25 个选择题考点','#edf3fa');
    var tasks=[
      {icon:ico('check'),name:'2026 湖南生物样卷 · 第一次诊断',desc:'25 道选择题 + 6 道非选择题 · 七年级演示班',status:pending?pending+' 人待复核':'已完成',pending:pending>0,time:'今天 21:30'},
      {icon:ico('scan'),name:'细胞结构与功能 · 随堂检测',desc:'12 份答题卡 · OMR 已完成',status:'已归档',time:'昨天 16:40'},
      {icon:ico('sparkles'),name:'生态系统薄弱点 · 补偿练习',desc:'依据上次诊断生成 · 5 题',status:'蓝图待审校',pending:true,time:'12 月 24 日'}
    ];
    $('#taskList').innerHTML=tasks.map(function(t){return '<div class="task-item"><span class="task-icon">'+t.icon+'</span><div><b>'+t.name+'</b><p>'+t.desc+'</p></div><span class="task-status'+(t.pending?' pending':'')+'">'+t.status+'</span><span class="task-time">'+t.time+'</span></div>';}).join('');
    var ks=knowledgeRates(),weak=ks[0];
    $('#insightSummary').innerHTML='<div class="insight-main"><div class="insight-score"><b>'+weak.rate+'%</b><span>当前最低掌握度<br>'+weak.name+'</span></div><p>建议先用一道湖南地方情境题追溯错误原因，再安排“变量识别—证据解释—方案改进”的阶梯练习，而不是直接重复整卷。</p><div class="insight-tags"><span>'+ks[0].name+'</span><span>'+ks[1].name+'</span><span>实验方案评价</span></div></div>';
    $('#overviewMastery').innerHTML=ks.slice().reverse().map(function(k){return '<div class="mastery-row"><span>'+k.name+'</span><div class="bar-track"><div class="bar-fill'+(k.rate<70?' warn':'')+'" style="width:'+k.rate+'%"></div></div><b>'+k.rate+'%</b></div>';}).join('');
    $('#reviewBadge').textContent=pending;
  }

  /* ---------------- 标准答题卡 OMR ---------------- */
  function resetScan() {
    state.recognized=[];state.confidences=[];state.scanReady=false;state.imageLoaded=false;originalImage=null;
    $('#scanPreview').hidden=true;$('#dropZone').hidden=false;$('#runOmrBtn').disabled=true;$('#sendGradingBtn').disabled=true;
    $('#scanStatus').value='等待答题卡影像';$('#recognizedGrid').innerHTML='';
    $('#recognitionSummary').innerHTML='<div class="empty-mini"><span>◎</span><b>尚未开始识别</b><p>可上传真实答题卡，或先用示例验证流程。</p></div>';
    $('#sheetFile').value='';
  }
  function prepareImage(img) {
    var max=1600,ratio=Math.min(1,max/img.naturalWidth);
    canvas.width=Math.round(img.naturalWidth*ratio);canvas.height=Math.round(img.naturalHeight*ratio);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);originalImage=ctx.getImageData(0,0,canvas.width,canvas.height);
    state.imageLoaded=true;state.scanReady=false;$('#dropZone').hidden=true;$('#scanPreview').hidden=false;$('#runOmrBtn').disabled=false;$('#sendGradingBtn').disabled=true;
    $('#scanStatus').value='影像已载入 · 待识别';
  }
  function loadFile(file) {
    if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type)){toast('请上传 JPG、PNG 或 WebP 图片');return;}
    if(file.size>20*1024*1024){toast('图片请控制在 20MB 以内');return;}
    var reader=new FileReader();reader.onload=function(){var img=new Image();img.onload=function(){prepareImage(img);toast('影像已载入，请开始 OMR 识别');};img.onerror=function(){toast('图片无法解码，请换一张');};img.src=reader.result;};reader.readAsDataURL(file);
  }
  function createDemoScan() {
    resetScan();canvas.width=1240;canvas.height=1754;ctx.fillStyle='#fff';ctx.fillRect(0,0,1240,1754);
    ctx.fillStyle='#111';[[28,60],[1182,60],[28,1664],[1182,1664]].forEach(function(p){ctx.fillRect(p[0],p[1],30,30);});
    ctx.strokeStyle='#c83434';ctx.lineWidth=1.4;ctx.strokeRect(82,104,1076,1508);
    ctx.fillStyle='#23372d';ctx.font='bold 25px sans-serif';ctx.textAlign='center';ctx.fillText('2026 年湖南省初中学业水平考试 · 生物学答题卡',620,165);
    ctx.font='14px sans-serif';ctx.fillText('演示扫描件 · 选择题区域',620,205);ctx.textAlign='left';
    var answers=state.students[4].answers;
    for(var c=0;c<5;c++)for(var r=0;r<5;r++){
      var q=c*5+r,cx=96+c*(1048/5),y=632+r*34;
      ctx.fillStyle='#24372c';ctx.font='bold 14px sans-serif';ctx.fillText(String(q+1),cx+4,y+23);
      for(var o=0;o<4;o++){
        var x=cx+51+o*43;ctx.fillStyle='#b62e2e';ctx.font='bold 12px sans-serif';ctx.fillText('ABCD'[o],x-13,y+22);ctx.strokeStyle='#c83434';ctx.lineWidth=1.1;ctx.strokeRect(x,y+9,15,15);
        if(answers[q]==='ABCD'[o]){ctx.fillStyle='#262626';ctx.fillRect(x+2,y+11,11,11);}
      }
    }
    ctx.fillStyle='#526b5b';ctx.font='12px sans-serif';ctx.fillText('非选择题区域（示例略）',96,875);ctx.strokeRect(96,900,1048,500);
    originalImage=ctx.getImageData(0,0,canvas.width,canvas.height);state.imageLoaded=true;$('#dropZone').hidden=true;$('#scanPreview').hidden=false;$('#runOmrBtn').disabled=false;$('#scanStatus').value='示例扫描件 · 待识别';toast('示例扫描件已生成，正在进行真实像素识别');
  }
  function markerCenter(data,cx,cy,rx,ry) {
    var w=data.width,h=data.height,d=data.data,sx=0,sy=0,n=0;
    var x0=Math.max(0,Math.floor(cx-rx)),x1=Math.min(w-1,Math.ceil(cx+rx)),y0=Math.max(0,Math.floor(cy-ry)),y1=Math.min(h-1,Math.ceil(cy+ry));
    for(var y=y0;y<=y1;y+=2)for(var x=x0;x<=x1;x+=2){var i=(y*w+x)*4,r=d[i],g=d[i+1],b=d[i+2];if(r<72&&g<72&&b<72){sx+=x;sy+=y;n++;}}
    return n>20?{x:sx/n,y:sy/n,n:n}:{x:cx,y:cy,n:0};
  }
  function runOmr() {
    if(!state.imageLoaded||!originalImage)return;
    $('#runOmrBtn').disabled=true;$('#scanStatus').value='正在定位四角并读取填涂区域…';
    setTimeout(function(){
      try{
        ctx.putImageData(originalImage,0,0);var w=canvas.width,h=canvas.height,data=ctx.getImageData(0,0,w,h);
        var tl=markerCenter(data,43*w/1240,75*h/1754,w*.09,h*.08),tr=markerCenter(data,1197*w/1240,75*h/1754,w*.09,h*.08),bl=markerCenter(data,43*w/1240,1679*h/1754,w*.09,h*.08),br=markerCenter(data,1197*w/1240,1679*h/1754,w*.09,h*.08);
        var left=(tl.x+bl.x)/2,right=(tr.x+br.x)/2,top=(tl.y+tr.y)/2,bottom=(bl.y+br.y)/2;
        function mapX(x){return left+(x-43)/(1197-43)*(right-left);}function mapY(y){return top+(y-75)/(1679-75)*(bottom-top);}
        var results=[],conf=[],raw=[];
        for(var c=0;c<5;c++)for(var r=0;r<5;r++){
          var densities=[],cx=96+c*(1048/5),yy=632+r*34;
          for(var o=0;o<4;o++){
            var xx=cx+51+o*43,x0=mapX(xx+3),x1=mapX(xx+12),y0=mapY(yy+12),y1=mapY(yy+21),dark=0,n=0;
            for(var y=Math.floor(y0);y<=Math.ceil(y1);y++)for(var x=Math.floor(x0);x<=Math.ceil(x1);x++){
              if(x<0||y<0||x>=w||y>=h)continue;var i=(y*w+x)*4,rr=data.data[i],gg=data.data[i+1],bb=data.data[i+2],mx=Math.max(rr,gg,bb),mn=Math.min(rr,gg,bb);n++;if((rr+gg+bb)/3<135&&mx-mn<80)dark++;
            }
            densities.push(n?dark/n:0);
          }
          var sorted=densities.map(function(v,i){return {v:v,i:i};}).sort(function(a,b){return b.v-a.v;}),max=sorted[0],second=sorted[1],ans='',cf=0;
          if(max.v<.12){ans='';cf=Math.max(.25,.75-max.v*2);}
          else if(second.v>.12&&max.v-second.v<.13){ans='多选';cf=.42;}
          else{ans='ABCD'[max.i];cf=Math.min(.99,.58+(max.v-second.v)*1.8);}
          results.push(ans);conf.push(cf);raw.push(densities);
        }
        state.recognized=results;state.confidences=conf;state.scanReady=true;
        drawOmrOverlay();renderRecognition();toast('OMR 识别完成，请核对低置信度题号');
      }catch(e){console.error(e);toast('识别失败：请确保答题卡完整、图片清晰');$('#runOmrBtn').disabled=false;$('#scanStatus').value='识别失败 · 请重新拍摄';}
    },80);
  }
  function drawOmrOverlay() {
    ctx.lineWidth=Math.max(1,canvas.width/700);
    for(var q=0;q<25;q++){
      var c=Math.floor(q/5),r=q%5,cx=96+c*(1048/5),y=632+r*34;
      var o=state.recognized[q]?state.recognized[q].charCodeAt(0)-65:-1;
      if(o>=0&&o<4){ctx.strokeStyle=state.confidences[q]<.72?'#dc9b25':'#13965a';ctx.strokeRect((cx+51+o*43-3)*canvas.width/1240,(y+6)*canvas.height/1754,21*canvas.width/1240,21*canvas.height/1754);}
    }
  }
  function renderRecognition() {
    if(!state.scanReady)return;
    var low=state.confidences.filter(function(c){return c<.72;}).length,blank=state.recognized.filter(function(a){return !a;}).length,multi=state.recognized.filter(function(a){return a==='多选';}).length;
    var avg=average(state.confidences);
    $('#recognitionSummary').innerHTML='<div class="recognition-stats"><div><b>'+Math.round(avg*100)+'%</b><span>平均置信度</span></div><div><b>'+(25-blank)+'</b><span>已读取填涂</span></div><div><b>'+(low+multi)+'</b><span>建议复核</span></div></div>';
    $('#recognizedGrid').innerHTML=state.recognized.map(function(a,i){var cls=state.confidences[i]<.72?'low':'';if(a==='多选')cls+=' multi';return '<label class="answer-cell '+cls+'"><small>'+(i+1)+'</small><select data-q="'+i+'"><option value=""'+(!a?' selected':'')+'>空</option>'+['A','B','C','D','多选'].map(function(o){return '<option'+(a===o?' selected':'')+'>'+o+'</option>';}).join('')+'</select><span class="confidence">'+Math.round(state.confidences[i]*100)+'</span></label>';}).join('');
    $('#scanStatus').value=low||multi?'识别完成 · '+(low+multi)+' 项待复核':'识别完成 · 可送批改';$('#runOmrBtn').disabled=false;$('#sendGradingBtn').disabled=false;
  }
  function sendToGrading() {
    if(!state.scanReady)return;
    var alias=$('#studentAlias').value.trim()||'扫描学生 '+String(state.students.length+1).padStart(2,'0');
    var id='scan-'+Date.now(),student={id:id,name:alias,answers:state.recognized.slice(),confidences:state.confidences.slice(),subjective:[0,0,0,0,0,0],texts:['','','','','',''],comments:[],status:'pending',demo:false};
    state.students.push(student);state.currentId=id;persist();switchView('grading');toast('已建立批改任务，请继续复核非选择题');
  }

  /* ---------------- 批改 ---------------- */
  function renderGrading() {
    var select=$('#gradingStudent'),old=state.currentId;
    select.innerHTML=state.students.map(function(s){return '<option value="'+esc(s.id)+'"'+(s.id===old?' selected':'')+'>'+esc(s.name)+' · '+total(s)+' 分</option>';}).join('');
    var s=currentStudent();if(!s)return;
    $('#objectiveScore').textContent=objective(s)+' / 50';
    $('#objectiveGrid').innerHTML=s.answers.map(function(a,i){var correct=a===KEY[i],review=s.confidences&&s.confidences[i]<.72;return '<div class="objective-cell '+(correct?'correct':'wrong')+(review?' review':'')+'" title="标准答案 '+KEY[i]+' · 作答 '+esc(a||'空')+'"><small>'+(i+1)+' · '+TOPICS[i]+'</small><b>'+esc(a||'—')+'</b><span>'+(correct?'+2':(a==='多选'?'多选 · 0':'答案 '+KEY[i]))+'</span></div>';}).join('');
    $('#subjectiveList').innerHTML=RUBRICS.map(function(r,i){return '<div class="subjective-item"><div class="subjective-head"><span class="subjective-num">'+r.n+'</span><div><b>'+r.title+'</b><small>评分量规 · 满分 '+r.score+' 分</small></div><span>'+(s.status==='done'?'已复核':'待复核')+'</span></div><div class="rubric-text"><b>参考要点：</b>'+esc(r.ref)+'</div><textarea data-subtext="'+i+'" placeholder="录入该题作答文字；AI 复审时需要此文本">'+esc(s.texts[i]||'')+'</textarea><div class="subjective-score-row"><input type="range" min="0" max="'+r.score+'" step="0.5" value="'+s.subjective[i]+'" data-subrange="'+i+'" aria-label="第 '+r.n+' 题得分"><input type="number" min="0" max="'+r.score+'" step="0.5" value="'+s.subjective[i]+'" data-subscore="'+i+'" aria-label="第 '+r.n+' 题分数"></div><p class="ai-comment" data-comment="'+i+'">'+esc(s.comments[i]||'')+'</p></div>';}).join('');
    updateScoreOverview();
  }
  function updateScoreOverview() {
    var s=currentStudent();if(!s)return;var obj=objective(s),sub=subjective(s),tot=obj+sub;
    $('#objPart').textContent=obj;$('#subjPart').textContent=sub;$('#totalScore').textContent=tot;$('#scoreRing').style.background='conic-gradient(var(--green) '+(tot*3.6)+'deg,#e7efe8 0deg)';
    var weak=[];s.answers.forEach(function(a,i){if(a!==KEY[i]&&weak.indexOf(TOPICS[i])<0)weak.push(TOPICS[i]);});
    $('#teacherComment').textContent=tot>=85?'基础扎实，能完成多数情境迁移任务。建议加强实验方案评价与规范表达。':tot>=70?'核心概念基本形成，但在 '+weak.slice(0,2).join('、')+' 上仍需针对性巩固。':'建议先回归教材概念与图表，再完成小组补偿练习；教师可依据错题进行个别辅导。';
  }
  function updateSubjective(index,value,source) {
    var s=currentStudent(),max=RUBRICS[index].score,v=Math.max(0,Math.min(max,parseFloat(value)||0));s.subjective[index]=v;
    var range=$('[data-subrange="'+index+'"]'),num=$('[data-subscore="'+index+'"]');if(source!=='range'&&range)range.value=v;if(source!=='number'&&num)num.value=v;
    s.status='pending';updateScoreOverview();
  }
  function localSuggestions() {
    var s=currentStudent();
    RUBRICS.forEach(function(r,i){
      var text=(s.texts[i]||'').replace(/\s/g,''),hits=r.keys.filter(function(k){return text.indexOf(k.replace(/\s/g,''))>=0;});
      var score=text?Math.min(r.score,Math.round((hits.length/r.keys.length)*r.score*2)/2):0;
      if(text&&hits.length===r.keys.length)score=r.score;
      s.subjective[i]=score;s.comments[i]=text?('本地量规：命中 '+hits.length+'/'+r.keys.length+' 个要点。请教师核对等价表述与证据链。'):'未录入作答文字，暂不能给评分建议。';
    });
    s.status='pending';renderGrading();persist();toast('已生成量规建议，请逐题复核分值');
  }
  function aiConfig() {return {endpoint:$('#apiEndpoint').value.trim().replace(/\/+$/,''),model:$('#apiModel').value.trim(),key:$('#apiKey').value.trim()};}
  async function aiOne(r,text,key) {
    var cfg=aiConfig(),url=cfg.endpoint+'/chat/completions';
    var prompt='你是初中生物阅卷助手。严格按评分量规给出建议，不代替教师终审。题目：'+r.title+'，满分 '+r.score+'。参考要点：'+r.ref+'。学生作答：'+text+'。只输出 JSON：{"score":数字,"comment":"不超过80字的采分点与失分点"}';
    var res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.key},body:JSON.stringify({model:cfg.model,messages:[{role:'system',content:'依标评价，公平一致，输出可解析 JSON。'},{role:'user',content:prompt}],temperature:0,response_format:{type:'json_object'}})});
    if(!res.ok)throw new Error('HTTP '+res.status);var data=await res.json(),content=data.choices&&data.choices[0]&&data.choices[0].message&&data.choices[0].message.content;
    var parsed=JSON.parse(content);return {score:Math.max(0,Math.min(r.score,parseFloat(parsed.score)||0)),comment:String(parsed.comment||'AI 已给出建议，请教师复核。')};
  }
  async function generateSuggestions() {
    if(state.gradingMode!=='ai'){localSuggestions();return;}
    var cfg=aiConfig();if(!cfg.endpoint||!cfg.model||!cfg.key){toast('请先在「引擎与设置」配置接口、模型和 Key');switchView('settings');return;}
    var s=currentStudent(),btn=$('#aiReviewBtn');btn.disabled=true;btn.textContent='AI 复审中…';
    try{for(var i=0;i<RUBRICS.length;i++){var text=(s.texts[i]||'').trim();if(!text){s.subjective[i]=0;s.comments[i]='未录入作答文字。';continue;}var out=await aiOne(RUBRICS[i],text,cfg.key);s.subjective[i]=out.score;s.comments[i]='AI 建议：'+out.comment;}s.status='pending';renderGrading();persist();toast('AI 建议已返回，教师确认后才归档');}
    catch(e){console.error(e);toast('AI 复审失败：'+e.message+'，可改用本地量规');}
    finally{btn.disabled=false;btn.textContent='✦ 生成评分建议';}
  }
  function finalizeGrade() {var s=currentStudent();s.status='done';s.reviewedAt=new Date().toISOString();persist();renderGrading();renderOverview();toast('教师复核已确认，成绩进入班级统计');}

  /* ---------------- 统计 / 分析 ---------------- */
  function renderStats() {
    var scores=state.students.map(total),avg=average(scores),sorted=scores.slice().sort(function(a,b){return a-b;}),median=sorted.length%2?sorted[(sorted.length-1)/2]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2;
    var max=Math.max.apply(null,scores),min=Math.min.apply(null,scores),pass=scores.filter(function(x){return x>=60;}).length/scores.length*100;
    $('#statsMetrics').innerHTML=metricHtml(ico('chart'),'平均分',round1(avg),'分','中位数 '+round1(median)+' 分')+metricHtml(ico('star'),'最高分',max,'分','最低分 '+min+' 分','#edf3fa')+metricHtml(ico('check'),'及格率',Math.round(pass),'%','60 分及以上')+metricHtml(ico('layers'),'标准差',round1(Math.sqrt(average(scores.map(function(x){return Math.pow(x-avg,2);})))),'分','用于观察班级离散程度','#fff4df');
    var bins=[{label:'< 60',min:0,max:59},{label:'60–69',min:60,max:69},{label:'70–79',min:70,max:79},{label:'80–89',min:80,max:89},{label:'90–100',min:90,max:100}],counts=bins.map(function(b){return scores.filter(function(x){return x>=b.min&&x<=b.max;}).length;}),maxCount=Math.max.apply(null,counts.concat([1]));
    $('#histogram').innerHTML=bins.map(function(b,i){return '<div class="hist-col"><div class="hist-bar" style="height:'+Math.round(counts[i]/maxCount*170)+'px"><span>'+counts[i]+' 人</span></div><small>'+b.label+'</small></div>';}).join('');
    var rates=KEY.map(function(k,i){return {q:i+1,topic:TOPICS[i],rate:Math.round(average(state.students.map(function(s){return s.answers[i]===k?1:0;}))*100)};}).sort(function(a,b){return a.rate-b.rate;}).slice(0,7);
    $('#questionRates').innerHTML=rates.map(function(r){return '<div class="question-rate"><span>第 '+r.q+' 题</span><div class="bar-track"><div class="bar-fill'+(r.rate<70?' warn':'')+'" style="width:'+r.rate+'%"></div></div><b>'+r.rate+'%</b></div>';}).join('');
    var ordered=state.students.slice().sort(function(a,b){return total(b)-total(a);});
    $('#statsTable').innerHTML=ordered.map(function(s){var lower=scores.filter(function(x){return x<total(s);}).length,pct=Math.round(lower/Math.max(1,scores.length-1)*100);return '<tr><td><b>'+esc(s.name)+'</b></td><td>'+objective(s)+'</td><td>'+subjective(s)+'</td><td class="total">'+total(s)+'</td><td>'+pct+'%</td><td><span class="'+(s.status==='done'?'status-ok':'status-review')+'">'+(s.status==='done'?'已复核':'待复核')+'</span></td><td><button class="row-action" data-student="'+esc(s.id)+'" type="button">查看批改</button></td></tr>';}).join('');
  }
  function renderAnalysis() {
    var ks=knowledgeRates();
    $('#knowledgeMap').innerHTML=ks.map(function(k){return '<div class="knowledge-item"><div><span>'+k.name+'</span><b>'+k.rate+'%</b></div><div class="bar-track"><div class="bar-fill'+(k.rate<70?' warn':'')+'" style="width:'+k.rate+'%"></div></div><small>'+k.desc+'</small></div>';}).join('');
    $('#diagnosisList').innerHTML=ks.slice(0,3).map(function(k,i){return '<div class="diagnosis-item"><span>优先级 0'+(i+1)+'</span><b>'+k.name+' · '+k.rate+'%</b><p>'+(i===0?'先区分概念性错误与读图、信息提取错误，再决定讲解或练习。':i===1?'增加短材料证据题，要求学生圈画变量、对照和结论依据。':'采用一题多问，检查概念之间是否建立联系。')+'</p></div>';}).join('');
    var comp=[{name:'生命观念',value:Math.round(average(ks.slice(2).map(function(k){return k.rate;})))},{name:'科学思维',value:Math.max(45,ks[0].rate+3)},{name:'探究实践',value:ks.filter(function(k){return k.name.indexOf('探究')>=0;})[0].rate},{name:'态度责任',value:Math.min(95,ks.filter(function(k){return k.name.indexOf('生态')>=0;})[0].rate+8)}];
    $('#competencyChart').innerHTML=comp.map(function(c){return '<div class="competency-row"><span>'+c.name+'</span><div class="bar-track"><div class="bar-fill" style="width:'+c.value+'%"></div></div><b>'+c.value+'</b></div>';}).join('');
    var actions=[{title:'概念再建构',text:'围绕“'+ks[0].name+'”绘制概念图，让学生用本卷错题解释概念之间的联系。'},{title:'探究分层训练',text:'设置变量识别、证据解释、方案评价三层任务；对低置信度错误开展面批。'},{title:'补偿与再评价',text:'用 5 题短练习进行 10 分钟再测，掌握度达到 80% 后进入新情境迁移。'}];
    $('#teachingActions').innerHTML=actions.map(function(a,i){return '<div class="teaching-action"><span>ACTION 0'+(i+1)+'</span><b>'+a.title+'</b><p>'+a.text+'</p></div>';}).join('');
    if(!state.blueprint){$('#designTopic').value=ks[0].name+'与科学探究';}
  }

  /* ---------------- 闭环命题 ---------------- */
  function generateBlueprint() {
    var topic=$('#designTopic').value.trim()||'生物学核心概念',count=parseInt($('#designCount').value,10),grade=$('#designGrade').value,diff=$('#designDifficulty').value;
    var reqs=$$('[data-req]').filter(function(x){return x.checked;}).map(function(x){return x.getAttribute('data-req');});
    var contexts=['洞庭湖湿地候鸟监测','蓝山千年鸟道保护','湖南稻—鱼—鸭生态农业','张家界砂岩地貌演替','校园植物蒸腾实验','豌豆杂交实践','洞庭湖水鸟多样性调查','湖南航天育种','家庭食品安全与微生物','校园急救与健康生活'];
    var types=['单项选择','单项选择','单项选择','情境非选择','实验探究','数据分析','单项选择','综合应用','实验评价','情境非选择'];
    var rows=[];
    for(var i=0;i<count;i++){
      var level=diff==='remedial'?(i<count*.5?'基础':i<count*.9?'中档':'较难'):diff==='advanced'?(i<count*.2?'基础':i<count*.6?'中档':'较难'):(i<count*.3?'基础':i<count*.8?'中档':'较难');
      rows.push({n:i+1,type:types[i],topic:topic,context:contexts[i],level:level,ability:i%3===0?'概念理解':i%3===1?'证据解释':'探究迁移',score:types[i]==='单项选择'?2:6});
    }
    state.blueprint={topic:topic,grade:grade,count:count,diff:diff,reqs:reqs,rows:rows,created:new Date().toISOString()};
    $('#blueprintOutput').innerHTML='<div class="blueprint-meta"><span>'+esc(grade)+'</span><span>'+count+' 题</span><span>'+esc(topic)+'</span><span>'+reqs.map(esc).join(' · ')+'</span></div><div class="table-wrap"><table class="blueprint-table"><thead><tr><th>题号</th><th>题型</th><th>情境素材</th><th>能力层级</th><th>难度</th><th>分值</th></tr></thead><tbody>'+rows.map(function(r){return '<tr><td>'+r.n+'</td><td>'+r.type+'</td><td>'+r.context+'</td><td>'+r.ability+'</td><td>'+r.level+'</td><td>'+r.score+'</td></tr>';}).join('')+'</tbody></table></div><div class="blueprint-note"><b>命题与审校提示：</b>以真实素材服务设问，避免情境与考点“两张皮”；每题须能追溯到课标与评分量规。数据图表需标明来源，实验题须检查自变量、因变量、对照与重复，AI 扩写后由教师完成科学性、适标性和答案唯一性审查。</div>';
    toast('命题蓝图已生成，可导出后继续命题');
  }
  function download(name,content,type) {var blob=new Blob([content],{type:type||'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);}
  function exportCsv() {var lines=['学生代号,客观题,非选择题,总分,状态'].concat(state.students.map(function(s){return [s.name,objective(s),subjective(s),total(s),s.status==='done'?'已复核':'待复核'].join(',');}));download('生命经纬-班级成绩.csv','\ufeff'+lines.join('\n'),'text/csv;charset=utf-8');toast('CSV 成绩台账已导出');}
  function exportReport() {var data={title:'生命经纬 · 班级评价报告',created:new Date().toISOString(),exam:'2026 湖南生物样卷',answerKey:KEY.join(''),students:state.students.map(function(s){return {alias:s.name,objective:objective(s),subjective:subjective(s),total:total(s),status:s.status};}),knowledge:knowledgeRates(),note:'演示数据与本地识别结果；AI 建议均须教师终审。'};download('生命经纬-班级评价报告.json',JSON.stringify(data,null,2),'application/json');toast('班级评价报告已导出');}
  function updateAiStatus() {var c=aiConfig(),ok=!!(c.endpoint&&c.model&&c.key);$('#aiStatusText').textContent=ok?'AI 复审已配置':'AI 复审待配置';}
  function saveSettings() {var c=aiConfig();try{localStorage.setItem('bioatlas.ai.endpoint',c.endpoint);localStorage.setItem('bioatlas.ai.model',c.model);sessionStorage.setItem('bioatlas.ai.key',c.key);}catch(e){}updateAiStatus();persist();toast('设置已保存；API Key 仅保留在本次会话');}
  async function testAi() {var c=aiConfig();if(!c.endpoint||!c.key){toast('请填写接口地址与 API Key');return;}var btn=$('#testAiBtn');btn.disabled=true;btn.textContent='测试中…';try{var res=await fetch(c.endpoint+'/models',{headers:{Authorization:'Bearer '+c.key}});if(!res.ok)throw new Error('HTTP '+res.status);toast('连接成功，可使用 AI 量规复审');}catch(e){toast('连接失败：'+e.message+'（可能是跨域或接口配置）');}finally{btn.disabled=false;btn.textContent='测试连接';}}

  /* ---------------- 批改记录 ---------------- */
  function fmtDateTime(iso) {
    if(!iso)return '';
    try{var d=new Date(iso);if(isNaN(d.getTime()))return '';return (d.getMonth()+1)+'月'+d.getDate()+'日 '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}catch(e){return '';}
  }
  function renderRecords() {
    var all=state.students, done=all.filter(function(s){return s.status==='done';}).length, pending=all.length-done, avg=average(all.map(total));
    $('#recordsStats').innerHTML=metricHtml(ico('users'),'已录入学生',all.length,'人','当前班级评价对象','#edf6ef')+metricHtml(ico('check'),'已复核',done,'份','教师已确认归档','#edf3fa')+metricHtml(ico('clock'),'待复核',pending,'份','含低置信度与主观题','#fff4df')+metricHtml(ico('target'),'班级均分',round1(avg),'分','含客观题与非选择题');
    $$('#recordFilters .chip').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-record-filter')===state.recordFilter);});
    var list=all.slice(), f=state.recordFilter, q=state.recordQuery.trim().toLowerCase();
    if(f==='done')list=list.filter(function(s){return s.status==='done';});
    else if(f==='pending')list=list.filter(function(s){return s.status!=='done';});
    if(q)list=list.filter(function(s){return s.name.toLowerCase().indexOf(q)>=0;});
    $('#recordsTable').innerHTML=list.map(function(s){
      var low=(s.confidences||[]).filter(function(c){return c<.72;}).length, time=fmtDateTime(s.reviewedAt)||(s.demo&&s.status==='done'?'演示已复核':'—');
      return '<tr><td><b>'+esc(s.name)+'</b>'+(low?' <span class="step-pill" title="低置信度题数">低置信 '+low+'</span>':'')+'</td><td>'+objective(s)+' / 50</td><td>'+subjective(s)+' / 50</td><td class="total"><b>'+total(s)+'</b></td><td><span class="'+(s.status==='done'?'status-ok':'status-review')+'">'+(s.status==='done'?'已复核':'待复核')+'</span></td><td>'+time+'</td><td><button class="row-action" data-student="'+esc(s.id)+'" type="button">查看批改</button></td></tr>';
    }).join('');
    var wrap=document.querySelector('#view-records .table-wrap'); if(wrap)wrap.hidden=!list.length;
    $('#recordsEmpty').hidden=list.length>0;
  }
  function exportRecords() {
    var lines=['学生,来源,客观题,非选择题,总分,低置信度题数,状态,复核时间'].concat(state.students.map(function(s){
      var low=(s.confidences||[]).filter(function(c){return c<.72;}).length;
      return [s.name,s.demo?'演示数据':'本地扫描',objective(s),subjective(s),total(s),low,s.status==='done'?'已复核':'待复核',fmtDateTime(s.reviewedAt)||''].join(',');
    }));
    download('生命经纬-批改记录.csv','\ufeff'+lines.join('\n'),'text/csv;charset=utf-8');
    toast('批改记录已导出为 CSV');
  }

  /* ---------------- 题库 ---------------- */
  function renderBank() {
    var items=[];
    TOPICS.forEach(function(t,i){items.push({type:'mc',n:i+1,topic:t,title:'第 '+(i+1)+' 题 · '+t,desc:'单项选择题 · 2 分 · 标准答案 '+KEY[i],tags:['选择题','2 分','答案 '+KEY[i]]});});
    RUBRICS.forEach(function(r){items.push({type:'subj',n:r.n,topic:r.title,title:r.n+'．'+r.title,desc:'参考要点：'+r.ref,tags:['非选择题',r.score+' 分','主观题']});});
    var f=state.bankType, q=state.bankQuery.trim().toLowerCase();
    var list=items.filter(function(it){
      if(f==='mc'&&it.type!=='mc')return false;
      if(f==='subj'&&it.type!=='subj')return false;
      if(q&&(it.title+' '+it.desc+' '+it.tags.join(' ')).toLowerCase().indexOf(q)<0)return false;
      return true;
    });
    $$('#bankFilters .chip').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-bank-filter')===state.bankType);});
    $('#bankCount').textContent=list.length+' 道题';
    $('#bankList').innerHTML=list.length?list.map(function(it){
      return '<article class="bank-item'+(it.type==='subj'?' subj':'')+'"><span class="bank-num">'+(it.type==='mc'?String(it.n).padStart(2,'0'):'S'+(it.n-25))+'</span><div class="bank-main"><b>'+esc(it.title)+'</b><p>'+esc(it.desc)+'</p><div class="bank-tags">'+it.tags.map(function(t,i){return '<span'+(i===it.tags.length-1&&it.type==='mc'?' class="ans"':'')+'>'+esc(t)+'</span>';}).join('')+'</div></div><button type="button" class="bank-add" data-bank-topic="'+esc(it.topic)+'">+ 加入任务单</button></article>';
    }).join(''):'<div class="empty-state"><span>'+ico('book')+'</span><h3>没有找到匹配的题目</h3><p>换一个关键词，或切回“全部题目”查看完整题库。</p></div>';
    $('#bankAside').innerHTML='<div class="aside-stat"><span>单项选择题</span><b>25 题</b></div><div class="aside-stat"><span>非选择题</span><b>6 题</b></div><div class="aside-stat"><span>全卷满分</span><b>100 分</b></div><div class="aside-stat"><span>知识主题</span><b>6 大主题</b></div>';
  }

  /* ---------------- 使用帮助 ---------------- */
  function renderHelp() {
    var f=state.helpCat, q=state.helpQuery.trim().toLowerCase();
    var list=HELP_CARDS.filter(function(c){
      if(f!=='all'&&c.cat!==f)return false;
      if(!q)return true;
      var text=(c.title+' '+c.desc+' '+c.tag+' '+c.steps.map(function(s){return s.t+' '+s.d;}).join(' ')).toLowerCase();
      return text.indexOf(q)>=0;
    });
    $$('#helpFilters .chip').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-help-cat')===state.helpCat);});
    $('#helpGrid').innerHTML=list.map(function(c,i){
      var meta=c.tag.replace(c.catLabel+' · ','');
      return '<article class="help-card '+c.tint+'" data-guide-open="'+c.id+'" tabindex="0" role="button" aria-label="查看教程：'+esc(c.title)+'"><span class="help-index">'+String(i+1).padStart(2,'0')+'</span><div class="help-ico">'+ico(c.icon)+'</div><div class="help-meta">'+esc(c.catLabel)+' · '+esc(meta)+'</div><h3>'+esc(c.title)+'</h3><p>'+esc(c.desc)+'</p><div class="help-go" aria-hidden="true">'+ico('arrow')+'</div></article>';
    }).join('');
    $('#helpEmpty').hidden=list.length>0;
    renderFaq();
  }
  function renderFaq() {
    $('#faqList').innerHTML=FAQS.map(function(f){return '<div class="faq-item"><button type="button" class="faq-q" aria-expanded="false"><span>'+esc(f.q)+'</span>'+ico('arrow')+'</button><div class="faq-a"><p>'+esc(f.a)+'</p></div></div>';}).join('');
  }
  function openGuide(id) {
    var c=helpCardById(id); if(!c)return;
    $('#guideKicker').textContent=c.catLabel+' · '+c.tag.replace(c.catLabel+' · ','');
    $('#guideTitle').textContent=c.title;
    $('#guideBody').innerHTML='<p class="guide-desc">'+esc(c.desc)+'</p><div class="guide-steps">'+c.steps.map(function(s,i){return '<div class="guide-step"><i>'+(i+1)+'</i><div><b>'+esc(s.t)+'</b><p>'+esc(s.d)+'</p></div></div>';}).join('')+'</div><div class="guide-tip"><b>小提示：</b>'+esc(c.tip)+'</div>';
    var go=$('#guideGoBtn'); go.setAttribute('data-go',c.go||'overview'); go.innerHTML=esc(c.goLabel||'去试试')+' '+ico('arrow');
    var modal=$('#guideModal'); modal.className='modal guide-modal '+(c.tint||''); modal.hidden=false;
    $('#guideCloseBtn').focus();
  }
  function closeGuide() { $('#guideModal').hidden=true; }
  function toggleFaq(btn) {
    var item=btn.closest('.faq-item'); if(!item)return;
    var open=item.classList.toggle('open'); btn.setAttribute('aria-expanded',open?'true':'false');
  }

  function bind() {
    $$('[data-view]').forEach(function(b){b.addEventListener('click',function(){switchView(b.getAttribute('data-view'));});});
    $$('[data-go]').forEach(function(b){b.addEventListener('click',function(){switchView(b.getAttribute('data-go'));});});
    $('#helpBtn').addEventListener('click',function(){switchView('help');});$('#helpClose').addEventListener('click',function(){$('#helpModal').hidden=true;});$('#helpModal').addEventListener('click',function(e){if(e.target===this)this.hidden=true;});
    document.addEventListener('click',function(e){var g=e.target.closest('[data-guide-open]');if(g){e.preventDefault();openGuide(g.getAttribute('data-guide-open'));}});
    $('#guideClose').addEventListener('click',closeGuide);$('#guideCloseBtn').addEventListener('click',closeGuide);$('#guideModal').addEventListener('click',function(e){if(e.target===this)closeGuide();});
    $('#guideGoBtn').addEventListener('click',function(){var go=this.getAttribute('data-go')||'overview';closeGuide();switchView(go);});
    $('#globalSearch').addEventListener('keydown',function(e){
      if(e.key!=='Enter')return;
      var q=this.value.trim();if(!q)return;
      var stu=state.students.filter(function(s){return s.name.toLowerCase().indexOf(q.toLowerCase())>=0;})[0];
      if(stu){state.currentId=stu.id;switchView('grading');toast('已定位到学生：'+stu.name);return;}
      var card=HELP_CARDS.filter(function(c){return (c.title+c.desc+c.tag).toLowerCase().indexOf(q.toLowerCase())>=0;})[0];
      if(card){state.helpQuery='';$('#helpSearch').value='';switchView('help');openGuide(card.id);return;}
      state.recordQuery=q;$('#recordSearch').value=q;state.bankQuery=q;$('#bankSearch').value=q;state.helpQuery=q;$('#helpSearch').value=q;
      toast('已把“'+q+'”带入记录、题库与帮助的筛选');
    });
    $('#recordFilters').addEventListener('click',function(e){var b=e.target.closest('[data-record-filter]');if(!b)return;state.recordFilter=b.getAttribute('data-record-filter');renderRecords();});
    $('#recordSearch').addEventListener('input',function(){state.recordQuery=this.value;renderRecords();});
    $('#exportRecordsBtn').addEventListener('click',exportRecords);
    $('#recordsTable').addEventListener('click',function(e){var b=e.target.closest('[data-student]');if(b){state.currentId=b.getAttribute('data-student');switchView('grading');}});
    $('#bankFilters').addEventListener('click',function(e){var b=e.target.closest('[data-bank-filter]');if(!b)return;state.bankType=b.getAttribute('data-bank-filter');renderBank();});
    $('#bankSearch').addEventListener('input',function(){state.bankQuery=this.value;renderBank();});
    $('#bankList').addEventListener('click',function(e){var b=e.target.closest('[data-bank-topic]');if(!b)return;var topic=b.getAttribute('data-bank-topic');$('#designTopic').value=topic+' · 补偿练习';switchView('design');toast('已把“'+topic+'”带入命题任务单');});
    $('#helpFilters').addEventListener('click',function(e){var b=e.target.closest('[data-help-cat]');if(!b)return;state.helpCat=b.getAttribute('data-help-cat');renderHelp();});
    $('#helpSearch').addEventListener('input',function(){state.helpQuery=this.value;renderHelp();});
    $('#faqList').addEventListener('click',function(e){var b=e.target.closest('.faq-q');if(b)toggleFaq(b);});
    $('#dimChips').addEventListener('click',function(e){var b=e.target.closest('[data-dim]');if(!b)return;var dim=b.getAttribute('data-dim'),i=state.dims.indexOf(dim);if(i>=0){if(state.dims.length<=1){toast('至少保留一个关注维度');return;}state.dims.splice(i,1);}else{state.dims.push(dim);}syncDimChips();try{localStorage.setItem('bioatlas.assessment.dims',JSON.stringify(state.dims));}catch(err){}toast('关注维度已更新');});
    $('#settingsTopBtn').addEventListener('click',function(){switchView('settings');});
    var fsBtn=$('#fsToggleBtn');
    function isFsActive(){return !!(document.fullscreenElement||document.webkitFullscreenElement||document.body.classList.contains('as-fs-fallback'));}
    function setFsUi(on){if(!fsBtn)return;fsBtn.setAttribute('aria-pressed',on?'true':'false');fsBtn.title=on?'退出全屏':'全屏';fsBtn.setAttribute('aria-label',on?'退出全屏':'进入全屏');var u=fsBtn.querySelector('use');if(u)u.setAttribute('href',on?'#i-collapse':'#i-expand');}
    function enterFallback(){document.body.classList.add('as-fs-fallback');setFsUi(true);}
    function toggleFs(){
      if(isFsActive()){
        if(document.fullscreenElement&&document.exitFullscreen){document.exitFullscreen().catch(function(){});}
        else if(document.webkitFullscreenElement&&document.webkitExitFullscreen){document.webkitExitFullscreen();}
        if(document.body.classList.contains('as-fs-fallback')){document.body.classList.remove('as-fs-fallback');setFsUi(false);}
        return;
      }
      var el=document.documentElement;
      if(el.requestFullscreen){
        var pr=el.requestFullscreen();
        if(pr&&pr.then){pr.then(function(){setFsUi(true);}).catch(enterFallback);}
        else setFsUi(true);
      }else if(el.webkitRequestFullscreen){el.webkitRequestFullscreen();setFsUi(true);}
      else enterFallback();
    }
    if(fsBtn){fsBtn.addEventListener('click',toggleFs);}
    ['fullscreenchange','webkitfullscreenchange'].forEach(function(ev){document.addEventListener(ev,function(){if(document.body.classList.contains('as-fs-fallback'))return;setFsUi(!!(document.fullscreenElement||document.webkitFullscreenElement));});});
    document.addEventListener('keydown',function(e){if(e.key==='F11'&&!e.target.matches('input,textarea')){e.preventDefault();toggleFs();}});$('#classBtn').addEventListener('click',function(){toast('当前为七年级生物演示空间，新扫描任务会加入此班级');});
    $('#exportReportBtn').addEventListener('click',exportReport);$('#exportCsvBtn').addEventListener('click',exportCsv);
    $('#sheetFile').addEventListener('change',function(){loadFile(this.files[0]);});
    var dz=$('#dropZone');['dragenter','dragover'].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();dz.classList.add('drag');});});['dragleave','drop'].forEach(function(ev){dz.addEventListener(ev,function(e){e.preventDefault();dz.classList.remove('drag');});});dz.addEventListener('drop',function(e){loadFile(e.dataTransfer.files[0]);});
    $('#demoScanBtn').addEventListener('click',createDemoScan);$('#runOmrBtn').addEventListener('click',runOmr);$('#clearScanBtn').addEventListener('click',resetScan);$('#sendGradingBtn').addEventListener('click',sendToGrading);
    $('#recognizedGrid').addEventListener('change',function(e){var q=e.target.getAttribute('data-q');if(q===null)return;state.recognized[+q]=e.target.value;state.confidences[+q]=1;renderRecognition();});
    $('#answerKey').addEventListener('change',function(){var v=this.value.toUpperCase().replace(/[^A-D]/g,'').split('');if(v.length!==25){toast('标准答案需包含 25 个 A–D 字母');this.value=KEY.join('');return;}KEY=v;if(state.scanReady)renderRecognition();toast('标准答案已更新');});
    $('#gradingStudent').addEventListener('change',function(){state.currentId=this.value;renderGrading();});
    $$('.mode-btn').forEach(function(b){b.addEventListener('click',function(){state.gradingMode=b.getAttribute('data-mode');$$('.mode-btn').forEach(function(x){x.classList.toggle('active',x===b);});$('#aiReviewBtn').textContent=state.gradingMode==='ai'?'✦ AI 量规复审':'✦ 生成评分建议';});});
    $('#autoGradeBtn').addEventListener('click',function(){renderGrading();toast('客观题已按最新答案键重新计算');});$('#aiReviewBtn').addEventListener('click',generateSuggestions);$('#finalizeGradeBtn').addEventListener('click',finalizeGrade);
    $('#subjectiveList').addEventListener('input',function(e){var r=e.target.getAttribute('data-subrange'),n=e.target.getAttribute('data-subscore'),t=e.target.getAttribute('data-subtext');if(r!==null)updateSubjective(+r,e.target.value,'range');if(n!==null)updateSubjective(+n,e.target.value,'number');if(t!==null){currentStudent().texts[+t]=e.target.value;currentStudent().status='pending';}});
    $('#subjectiveList').addEventListener('change',function(){persist();});
    $('#statsTable').addEventListener('click',function(e){var b=e.target.closest('[data-student]');if(b){state.currentId=b.getAttribute('data-student');switchView('grading');}});
    $('#generateBlueprintBtn').addEventListener('click',generateBlueprint);$('#exportBlueprintBtn').addEventListener('click',function(){if(!state.blueprint){toast('请先生成命题蓝图');return;}download('生命经纬-补偿练习命题蓝图.json',JSON.stringify(state.blueprint,null,2),'application/json');});
    $('#saveSettingsBtn').addEventListener('click',saveSettings);$('#testAiBtn').addEventListener('click',testAi);
    document.addEventListener('keydown',function(e){
      if(e.key==='Escape'){$('#helpModal').hidden=true;closeGuide();}
      if((e.key==='Enter'||e.key===' ')&&e.target&&e.target.matches&&e.target.matches('.help-card')){e.preventDefault();openGuide(e.target.getAttribute('data-guide-open'));}
    });
  }
  function init() {canvas=$('#sheetCanvas');ctx=canvas.getContext('2d',{willReadFrequently:true});$('#answerKey').value=KEY.join('');restore();bind();renderOverview();switchView('overview');}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
