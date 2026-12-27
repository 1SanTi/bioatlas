/* 生命经纬 · 2026 湖南样卷、标准答题卡绘制与四角定位识别 */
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
  var SHEET_W=1240, SHEET_H=1754, SHEET_R=13;
  function sheetColX(c){ return 96+c*(1048/5); }
  function sheetRowY(r){ return 632+r*34; }
  function drawAnswerSheet(cv,title,fillMap){
    var g=cv.getContext('2d');
    cv.width=SHEET_W;cv.height=SHEET_H;
    g.fillStyle='#fff';g.fillRect(0,0,SHEET_W,SHEET_H);
    // 四角定位块（与 OMR 的 markerCenter 采样中心 43/75、1197/75、43/1679、1197/1679 严格一致）
    g.fillStyle='#111';
    [[28,60],[1182,60],[28,1664],[1182,1664]].forEach(function(p){g.fillRect(p[0],p[1],30,30);});
    // 外框（红色，非“暗色”，不干扰定位块质心）
    g.strokeStyle='#c83434';g.lineWidth=1.6;g.strokeRect(82,104,1076,1508);
    // 标题（避开四角定位块采样区：y>215 或 x 居中）
    g.textAlign='center';
    g.fillStyle='#1e5a3a';g.font='bold 30px "Noto Serif CJK SC","Songti SC",serif';
    g.fillText(title||'生物学答题卡',620,250,1000);
    g.fillStyle='#4f7a63';g.font='14px sans-serif';
    g.fillText('请用 2B 铅笔填涂选择题，非选择题用 0.5 mm 黑色签字笔在指定区域内作答',620,290);
    // 考生信息栏
    g.textAlign='left';
    g.fillStyle='#2f5f47';g.font='16px sans-serif';
    g.fillText('姓名',120,352);g.fillText('班级',440,352);g.fillText('考号',760,352);
    g.strokeStyle='#7fa892';g.lineWidth=1.4;
    [160,480,800].forEach(function(x){g.beginPath();g.moveTo(x,356);g.lineTo(x+240,356);g.stroke();});
    // 一、选择题
    g.fillStyle='#1e5a3a';g.font='bold 18px sans-serif';
    g.fillText('一、选择题（共 25 题，每题 2 分，共 50 分）',110,436);
    // 填涂说明 + 正确填涂示例
    g.fillStyle='#4f7a63';g.font='13px sans-serif';
    g.fillText('填涂说明：将所选选项对应的圆圈涂满、涂黑；修改时用橡皮擦干净。',110,470);
    g.fillText('正确填涂',1010,470);
    g.beginPath();g.arc(1086,465,13,0,Math.PI*2);g.fillStyle='#222';g.fill();
    // 选项列标题 A B C D
    g.textAlign='center';g.fillStyle='#2f5f47';g.font='bold 14px sans-serif';
    for(var c=0;c<5;c++){for(var o=0;o<4;o++){g.fillText('ABCD'[o],sheetColX(c)+51+o*43+7.5,514);}}
    // 选项气泡（中心 = 采样中心：cx+51+o*43+7.5, y+16.5）
    g.textAlign='left';
    for(var cc=0;cc<5;cc++){
      for(var rr=0;rr<5;rr++){
        var q=cc*5+rr, x0=sheetColX(cc), y0=sheetRowY(rr);
        g.fillStyle='#24372c';g.font='bold 15px sans-serif';
        g.fillText(String(q+1),x0+4,y0+22);
        for(var oo=0;oo<4;oo++){
          var bx=x0+51+oo*43+7.5, by=y0+16.5;
          g.beginPath();g.arc(bx,by,SHEET_R,0,Math.PI*2);
          g.strokeStyle='#b23a3a';g.lineWidth=1.7;g.stroke();
          if(fillMap&&fillMap[q]==='ABCD'[oo]){g.beginPath();g.arc(bx,by,SHEET_R-1.5,0,Math.PI*2);g.fillStyle='#222';g.fill();}
        }
      }
    }
    // 二、非选择题
    g.fillStyle='#1e5a3a';g.font='bold 18px sans-serif';
    g.fillText('二、非选择题（共 6 题，共 50 分）',110,884);
    g.strokeStyle='#b23a3a';g.lineWidth=1.4;
    var subj=[['26',6],['27',10],['28',8],['29',9],['30',7],['31',10]];
    var top=906, heights=[92,118,104,110,96,118];
    for(var i=0;i<subj.length;i++){
      g.strokeRect(110,top,1040,heights[i]);
      g.fillStyle='#2f5f47';g.font='bold 14px sans-serif';
      g.fillText(subj[i][0]+'．（'+subj[i][1]+' 分）',122,top+22);
      top+=heights[i]+6;
    }
    // 页脚提示（居中，避开底部定位块采样区）
    g.textAlign='center';g.fillStyle='#4f7a63';g.font='13px sans-serif';
    g.fillText('请在各题目的答题区域内作答，超出红色矩形边框限定区域的答案无效',620,1590);
    g.textAlign='left';
    return cv;
  }
  function omrIntegral(gr){
    var w=gr.w,h=gr.h,IW=w+1,I=new Float64Array(IW*(h+1));
    for(var y=0;y<h;y++){var rs=0;for(var x=0;x<w;x++){rs+=gr.g[y*w+x];I[(y+1)*IW+(x+1)]=I[y*IW+(x+1)]+rs;}}
    return {I:I,IW:IW};
  }
  function omrBoxMean(gr,ig,x,y,rw){
    var x0=Math.max(0,x-rw),x1=Math.min(gr.w-1,x+rw),y0=Math.max(0,y-rw),y1=Math.min(gr.h-1,y+rw);
    var s=ig.I[(y1+1)*ig.IW+(x1+1)]-ig.I[y0*ig.IW+(x1+1)]-ig.I[(y1+1)*ig.IW+x0]+ig.I[y0*ig.IW+x0];
    return s/((x1-x0+1)*(y1-y0+1));
  }
  function omrHomography(src,dst){
    // 解 8 元线性方程组 A*h=b（高斯消元）
    var A=[],b=[];
    for(var i=0;i<4;i++){
      var x=src[i][0],y=src[i][1],u=dst[i][0],v=dst[i][1];
      A.push([x,y,1,0,0,0,-u*x,-u*y]); b.push(u);
      A.push([0,0,0,x,y,1,-v*x,-v*y]); b.push(v);
    }
    var n=8;
    for(var col=0;col<n;col++){
      var piv=col;
      for(var r2=col+1;r2<n;r2++) if(Math.abs(A[r2][col])>Math.abs(A[piv][col])) piv=r2;
      if(Math.abs(A[piv][col])<1e-9) return null;
      var t=A[col];A[col]=A[piv];A[piv]=t; var tb=b[col];b[col]=b[piv];b[piv]=tb;
      var pv=A[col][col];
      for(var c2=col;c2<n;c2++) A[col][c2]/=pv; b[col]/=pv;
      for(var r3=0;r3<n;r3++){
        if(r3===col) continue;
        var f=A[r3][col]; if(!f) continue;
        for(var c3=col;c3<n;c3++) A[r3][c3]-=f*A[col][c3];
        b[r3]-=f*b[col];
      }
    }
    var hh=b;
    return function(x,y){
      var w2=hh[6]*x+hh[7]*y+1;
      return [(hh[0]*x+hh[1]*y+hh[2])/w2,(hh[3]*x+hh[4]*y+hh[5])/w2];
    };
  }
  /* 全图检测四角定位块：暗块连通域（面积/紧凑度过滤），按象限极值配对 */
  function omrMarkers(canvas){
    var w=canvas.width,h=canvas.height;
    // 先缩到 DW 宽做连通域，速度快且抗噪
    var DW=420, sc=w/DW, DH=Math.max(1,Math.round(h/sc));
    var c=document.createElement('canvas');c.width=DW;c.height=DH;
    var g=c.getContext('2d',{willReadFrequently:true});
    g.drawImage(canvas,0,0,DW,DH);
    var d=g.getImageData(0,0,DW,DH).data, gray=new Float32Array(DW*DH);
    for(var k=0,l=0;k<gray.length;k++,l+=4) gray[k]=0.299*d[l]+0.587*d[l+1]+0.114*d[l+2];
    var N=DW*DH;
    // 局部均值（积分图）
    var IW=DW+1,I=new Float64Array(IW*(DH+1));
    for(var y=0;y<DH;y++){var rs=0;for(var x=0;x<DW;x++){rs+=gray[y*DW+x];I[(y+1)*IW+(x+1)]=I[y*IW+(x+1)]+rs;}}
    var rw=Math.max(10,Math.round(DW*0.035));
    function mean(x,y){var x0=Math.max(0,x-rw),x1=Math.min(DW-1,x+rw),y0=Math.max(0,y-rw),y1=Math.min(DH-1,y+rw);var s2=I[(y1+1)*IW+(x1+1)]-I[y0*IW+(x1+1)]-I[(y1+1)*IW+x0]+I[y0*IW+x0];return s2/((x1-x0+1)*(y1-y0+1));}
    var mask=new Uint8Array(N);
    for(var y2=0;y2<DH;y2++)for(var x2=0;x2<DW;x2++){var v2=gray[y2*DW+x2],m2=mean(x2,y2);if(v2<m2-26&&v2<115)mask[y2*DW+x2]=1;}
    // 连通域（4 邻域）
    var lab=new Int32Array(N).fill(-1), blobs=[];
    var stack=new Int32Array(N);
    for(var p=0;p<N;p++){
      if(!mask[p]||lab[p]>=0)continue;
      var bi=blobs.length, top=0;stack[top++]=p;lab[p]=bi;
      var area=0,minx=DW,maxx=0,miny=DH,maxy=0,sx=0,sy=0;
      while(top>0){
        var q=stack[--top];var qy=(q/DW)|0,qx=q-qy*DW;
        area++;sx+=qx;sy+=qy;
        if(qx<minx)minx=qx;if(qx>maxx)maxx=qx;if(qy<miny)miny=qy;if(qy>maxy)maxy=qy;
        if(qx>0&&mask[q-1]&&lab[q-1]<0){lab[q-1]=bi;stack[top++]=q-1;}
        if(qx<DW-1&&mask[q+1]&&lab[q+1]<0){lab[q+1]=bi;stack[top++]=q+1;}
        if(qy>0&&mask[q-DW]&&lab[q-DW]<0){lab[q-DW]=bi;stack[top++]=q-DW;}
        if(qy<DH-1&&mask[q+DW]&&lab[q+DW]<0){lab[q+DW]=bi;stack[top++]=q+DW;}
      }
      var bw=maxx-minx+1,bh=maxy-miny+1,fill=area/(bw*bh),asp=bw/bh;
      blobs.push({x:sx/area,y:sy/area,area:area,bw:bw,bh:bh,fill:fill,asp:asp});
    }
    // 定位块：面积 28~400（DW=420 下 30px 块约 10px→面积~90），紧凑（fill≥0.5），近似方形
    var cands=blobs.filter(function(b){return b.area>=26&&b.area<=420&&b.fill>=0.5&&b.asp>=0.55&&b.asp<=1.8;});
    if(cands.length<4) return null;
    // 四角极值配对（在 DW 坐标下）
    var tl=null,tr=null,bl=null,br=null;
    cands.forEach(function(b){
      var s1=b.x+b.y, s2=(DW-b.x)+b.y, s3=b.x+(DH-b.y), s4=(DW-b.x)+(DH-b.y);
      if(!tl||s1<tl.s) tl={s:s1,b:b};
      if(!tr||s2<tr.s) tr={s:s2,b:b};
      if(!bl||s3<bl.s) bl={s:s3,b:b};
      if(!br||s4<br.s) br={s:s4,b:b};
    });
    if(!tl||!tr||!bl||!br) return null;
    // 基本几何校验：不重复且成合理四边形
    var pts=[tl.b,tr.b,bl.b,br.b];
    for(var a=0;a<4;a++)for(var b2=a+1;b2<4;b2++) if(Math.abs(pts[a].x-pts[b2].x)<3&&Math.abs(pts[a].y-pts[b2].y)<3) return null;
    if(tl.b.x>=tr.b.x||bl.b.x>=br.b.x||tl.b.y>=bl.b.y||tr.b.y>=br.b.y) return null;
    return {tl:{x:tl.b.x*sc,y:tl.b.y*sc},tr:{x:tr.b.x*sc,y:tr.b.y*sc},bl:{x:bl.b.x*sc,y:bl.b.y*sc},br:{x:br.b.x*sc,y:br.b.y*sc}};
  }
  function read(canvas) {
    // 限制采样图长宽比，避免不相干的图片分配过大的缓冲区。
    const aspect = canvas.height / canvas.width;
    if (aspect < 0.75 || aspect > 2.5 || canvas.width < 250) return null;
    const gr = {w:canvas.width, h:canvas.height};
    const mk = omrMarkers(canvas);
    if (!mk) return null;
    const width = (mk.tr.x - mk.tl.x + mk.br.x - mk.bl.x) / 2;
    const height = (mk.bl.y - mk.tl.y + mk.br.y - mk.tr.y) / 2;
    if (width < gr.w * .45 || height < gr.h * .45 || height / width < .9 || height / width > 2) return null;
    // 设计坐标下定位块中心：左上(43,75) 右上(1197,75) 左下(43,1679) 右下(1197,1679)
    var src=[[43,75],[1197,75],[43,1679],[1197,1679]];
    var dst=[[mk.tl.x,mk.tl.y],[mk.tr.x,mk.tr.y],[mk.bl.x,mk.bl.y],[mk.br.x,mk.br.y]];
    var map=omrHomography(src,dst);
    if(!map) return null;
    // 识别用：先缩小到 W=1000 提升速度与稳定性
    var W=1000, sc=gr.w/W, H=Math.max(1,Math.round(gr.h/sc));
    var c2=document.createElement('canvas');c2.width=W;c2.height=H;
    var g2=c2.getContext('2d',{willReadFrequently:true});
    g2.drawImage(canvas,0,0,gr.w,gr.h,0,0,W,H);
    var small={w:W,h:H,g:null};
    var d2=g2.getImageData(0,0,W,H).data, gg=new Float32Array(W*H);
    for(var i2=0,j2=0;i2<gg.length;i2++,j2+=4) gg[i2]=0.299*d2[j2]+0.587*d2[j2+1]+0.114*d2[j2+2];
    small.g=gg; small.rgb=d2;
    var ig2=omrIntegral(small);
    var rw=Math.max(14,Math.round(W*0.04));
    function ratio(x,y){
      // 设计坐标 → 照片坐标 → 缩小图坐标
      var p=map(x,y), px=p[0]/sc, py=p[1]/sc;
      var ax=Math.max(2, (map(x+8.5,y)[0]-map(x-8.5,y)[0])/sc*0.92);
      var ay=Math.max(2, (map(x,y+8.5)[1]-map(x,y-8.5)[1])/sc*0.92);
      var x0=Math.max(0,Math.floor(px-ax)),x1=Math.min(W-1,Math.ceil(px+ax));
      var y0=Math.max(0,Math.floor(py-ay)),y1=Math.min(H-1,Math.ceil(py+ay));
      var dark=0,tot=0;
      for(var yy=y0;yy<=y1;yy++)for(var xx=x0;xx<=x1;xx++){
        var dx=(xx-px)/ax,dy=(yy-py)/ay;if(dx*dx+dy*dy>1)continue;
        tot++;
        var v=small.g[yy*W+xx],m=omrBoxMean(small,ig2,xx,yy,rw);
        var pi=(yy*W+xx)*4, rr=small.rgb[pi], gg2=small.rgb[pi+1], bb=small.rgb[pi+2];
        var chroma=Math.max(rr,gg2,bb)-Math.min(rr,gg2,bb);
        if(v<Math.min(m-18,m*0.78)&&chroma<70) dark++;
      }
      return tot?dark/tot:0;
    }
    var results=[],conf=[];
    for(var cc=0;cc<5;cc++)for(var rr=0;rr<5;rr++){
      var q=cc*5+rr,cx=sheetColX(cc),y=sheetRowY(rr);
      var rs=[];
      for(var o=0;o<4;o++) rs.push(ratio(cx+51+o*43+7.5,y+16.5));
      var sorted=rs.map(function(v,k){return {v:v,k:k};}).sort(function(a,b){return b.v-a.v;});
      var r1=sorted[0].v,r2=sorted[1].v,ans='',cf=0;
      if(r1<0.30){ans='';cf=Math.max(.25,.70-r1*2);}
      else if(r2>0.30&&r1-r2<0.14){ans='多选';cf=.42;}
      else{ans='ABCD'[sorted[0].k];cf=Math.min(.99,.58+(r1-r2)*1.8);}
      results.push(ans);conf.push(cf);
    }
    return {answers:results, confidences:conf, corners:mk, map};
  }
  function sampleItems() {
    return TOPICS.map((topic, i) => ({kind:'choice', topic, prompt:'', ref:KEY[i], max:2}))
      .concat(RUBRICS.map(r => ({kind:'text', topic:r.title, prompt:'', ref:r.ref, criteria:r.keys.join('、'), max:r.score})));
  }
  window.BioSheet = {draw:drawAnswerSheet, read, sampleItems};
})();
