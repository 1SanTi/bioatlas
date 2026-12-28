/* 生命经纬 · 教师工作台学情报告 PDF 引擎（完全离线，无外部依赖）
 *
 * 设计说明：
 * 1. 页面完全用 Canvas 2D 手工排版（A4 竖版 1240×1754，约 150 DPI），中文字体走系统字体栈，
 *    不依赖 html2canvas / jspdf / CDN。排版完成后每页导出 JPEG（0.86），再嵌入最小 PDF 1.4。
 * 2. PDF 写入器 buildPdfFromJpegPages() 是纯字节函数，不依赖 DOM，可在 Node 中直接测试。
 * 3. 报告数据组装与 BioBook 的规则保持一致（优先使用 window.BioBook；Node 下自动 require
 *    ./assessment-book.js；两者都不可用时退回内置的同规则实现）。不访问 IndexedDB。
 * 4. 浏览器中以 window.BioReportPDF 暴露；Node 中通过 module.exports 暴露，便于测试。
 */
(function () {
  'use strict';

  // ===========================================================================
  // 一、常量与配色
  // ===========================================================================
  const PAGE_W = 1240;              // A4 竖版 2x 画布宽（像素）
  const PAGE_H = 1754;              // A4 竖版 2x 画布高（像素）
  const A4_W = 595.28;              // A4 宽（PDF 点）
  const A4_H = 841.89;              // A4 高（PDF 点）
  const MX = 80;                    // 左右页边距
  const CW = PAGE_W - MX * 2;       // 内容区宽度 1080
  const CONTENT_TOP_FIRST = 206;    // 首页页眉下方内容起点
  const CONTENT_TOP_CONT = 126;     // 续页页眉下方内容起点
  const CONTENT_BOTTOM = PAGE_H - 96; // 内容区下边界（页脚上方）
  const CARD_GAP = 24;              // 卡片间距
  const JPEG_QUALITY = 0.86;

  const FONT_STACK = '"Noto Sans SC","PingFang SC","Microsoft YaHei","Heiti SC",sans-serif';

  const COLORS = {
    primary: '#145c43',
    primaryDark: '#123f30',
    primaryInk: '#14382c',
    primarySoft: '#e8f3ee',
    primaryTint: '#f1f8f4',
    bgCard: '#f5faf7',
    border: '#d6e6dd',
    borderLight: '#e0ebe5',
    text: '#21332c',
    textStrong: '#1b2c25',
    gray: '#6c7d75',
    grayLight: '#7b8983',
    red: '#b3261e',
    redDeep: '#9c2a22',
    redSoft: '#fbe9e7',
    greenSoft: '#e3f3ea',
    gold: '#9a620f',
    goldSoft: '#fbf1e0',
    blue: '#1f5fa8',
    blueSoft: '#e8f0fb',
    white: '#ffffff',
    pageBg: '#ffffff'
  };

  // 练习四档等级对应的色调（与 BioBook.level 的 tone 对齐）
  const TONES = {
    green: { main: '#145c43', light: '#e3f3ea', text: '#145c43', darkFill: 'rgba(255,255,255,0.14)' },
    blue: { main: '#1f5fa8', light: '#e8f0fb', text: '#1a4f8a', darkFill: 'rgba(130,190,255,0.24)' },
    gold: { main: '#9a620f', light: '#fbf1e0', text: '#84540d', darkFill: 'rgba(255,214,140,0.28)' },
    red: { main: '#b3261e', light: '#fbe9e7', text: '#9c211a', darkFill: 'rgba(255,150,140,0.30)' },
    gray: { main: '#6c7d75', light: '#eef2f0', text: '#56665f', darkFill: 'rgba(255,255,255,0.14)' }
  };

  // ===========================================================================
  // 二、BioBook 规则适配（优先复用工作台规则，Node/独立加载时提供等价兜底）
  // ===========================================================================
  let cachedBook;

  function getBook() {
    // 浏览器中 assessment-book.js 会挂到 window.BioBook
    if (typeof window !== 'undefined' && window.BioBook) return window.BioBook;
    if (cachedBook !== undefined) return cachedBook;
    cachedBook = null;
    try {
      if (typeof require === 'function') {
        // 在 Node 测试环境加载同目录的 assessment-book.js（与模块自身路径相对）
        const mod = require('./assessment-book.js');
        if (mod && typeof mod.maxOf === 'function' && typeof mod.evaluation === 'function') cachedBook = mod;
      }
    } catch (e) {
      // 浏览器或缺少 BioBook：使用下方兜底实现
    }
    return cachedBook;
  }

  const FALLBACK_KINDS = {
    choice: '单选题', multi: '多选题', judge: '判断题', fill: '填空题',
    short: '简答题', material: '材料分析题', experiment: '实验探究题', text: '解答题'
  };
  const FALLBACK_OBJECTIVE = { choice: 1, multi: 1, judge: 1 };

  function kindOf(q) {
    const B = getBook();
    if (B && typeof B.kindOf === 'function') return B.kindOf(q);
    return FALLBACK_KINDS[q && q.kind] ? q.kind : 'text';
  }
  function kindLabel(q) {
    const B = getBook();
    if (B && typeof B.kindLabel === 'function') return B.kindLabel(q);
    return FALLBACK_KINDS[kindOf(q)];
  }
  function isObjective(q) {
    const B = getBook();
    if (B && typeof B.isObjective === 'function') return B.isObjective(q);
    return !!FALLBACK_OBJECTIVE[kindOf(q)];
  }
  function hasMax(q) {
    const n = Number(q && q.max != null ? q.max : 0);
    return Number.isFinite(n) && n > 0;
  }
  function maxOf(q) {
    const B = getBook();
    if (B && typeof B.maxOf === 'function') return B.maxOf(q);
    return hasMax(q) ? Number(q.max) : 1;
  }
  function jobMode(job) {
    const B = getBook();
    if (B && typeof B.jobMode === 'function') return B.jobMode(job);
    if (job && job.mode === 'exam') return 'exam';
    if (job && job.mode === 'practice') return 'practice';
    const items = job && Array.isArray(job.items) ? job.items : [];
    return items.some(hasMax) ? 'exam' : 'practice';
  }
  function fullOf(job) {
    const B = getBook();
    if (B && typeof B.full === 'function') return B.full(job);
    const items = job && Array.isArray(job.items) ? job.items : [];
    return round2(items.reduce((sum, q) => sum + maxOf(q), 0));
  }
  function hasScoreSafe(q, m) {
    const B = getBook();
    if (B && typeof B.hasScore === 'function') return B.hasScore(q, m);
    const max = maxOf(q);
    const value = String((m && m.answer) != null ? m.answer : '').trim();
    const inRange = Number.isFinite(m && m.score) && m.score >= 0 && m.score <= max;
    if (!inRange) return false;
    const kind = kindOf(q);
    if (kind === 'choice') return ['A', 'B', 'C', 'D', '空白', '多选'].includes(value.toUpperCase());
    if (kind === 'multi') {
      const answer = value === '空白' ? '空白' : normMulti(value);
      return answer === '空白' || /^[A-D]{2,4}$/.test(answer);
    }
    if (kind === 'judge') {
      const answer = value === '空白' ? '空白' : normJudge(value);
      return ['对', '错', '空白'].includes(answer);
    }
    return true;
  }
  function normMulti(v) {
    return [...new Set(String(v || '').trim().normalize('NFKC').toUpperCase().replace(/[^A-D]/g, ''))].sort().join('');
  }
  function normJudge(v) {
    const t = String(v || '').trim().normalize('NFKC').replace(/\s+/g, '').toUpperCase();
    if (['对', '正确', '√', '✓', 'T', 'TRUE', '是'].includes(t)) return '对';
    if (['错', '错误', '×', '✗', '✕', 'F', 'FALSE', '否'].includes(t)) return '错';
    return '';
  }
  function levelOf(total, max) {
    if (!Number.isFinite(total) || !Number.isFinite(max) || max <= 0) return { label: '—', tone: 'gray' };
    const ratio = total / max;
    if (ratio >= 1 - 1e-9) return { label: '优', tone: 'green' };
    if (ratio >= 0.8 - 1e-9) return { label: '良', tone: 'blue' };
    if (ratio >= 0.6 - 1e-9) return { label: '合格', tone: 'gold' };
    return { label: '不合格', tone: 'red' };
  }
  function evaluationOf(job, sub) {
    const B = getBook();
    if (B && typeof B.evaluation === 'function') {
      const ev = B.evaluation(job, sub);
      return {
        practice: !!ev.practice, total: ev.total, max: ev.max, rate: ev.rate,
        judged: ev.judged, level: ev.level, tone: ev.tone
      };
    }
    const items = job && Array.isArray(job.items) ? job.items : [];
    const max = fullOf(job);
    let total = 0, judged = 0;
    for (const q of items) {
      const m = sub && sub.marks ? sub.marks[q.id] : null;
      if (hasScoreSafe(q, m)) { total += Number(m.score); judged++; }
    }
    total = round2(total);
    const lvl = levelOf(total, max);
    return {
      practice: jobMode(job) !== 'exam', total, max,
      rate: max > 0 ? Math.round(total / max * 1000) / 10 : null,
      judged, level: lvl.label, tone: lvl.tone
    };
  }
  function findClass(book, cid) {
    if (!book || !Array.isArray(book.classes)) return null;
    const B = getBook();
    if (B && typeof B.findClass === 'function') {
      try { return B.findClass(book, cid) || null; } catch (e) { /* ignore */ }
    }
    return book.classes.find(g => g && g.id === cid) || null;
  }
  // 兜底自动总评（与 assessment-book.js 的 autoComment 文案一致；通常用不到，BioBook 可用时直接复用）
  function fallbackAutoComment(job, sub) {
    if (!job || !sub || !sub.marks) return '';
    const ev = evaluationOf(job, sub);
    if (!ev.judged) return '';
    const items = job.items || [];
    const done = items.filter(q => hasScoreSafe(q, sub.marks[q.id]));
    const wrong = done.filter(q => sub.marks[q.id].score < maxOf(q));
    const partial = done.filter(q => sub.marks[q.id].score > 0 && sub.marks[q.id].score < maxOf(q));
    const completeAll = done.length === items.length;
    const prefix = completeAll ? '' : `已评 ${done.length} / ${items.length} 题，当前`;
    const head = ev.practice
      ? `${prefix}练习评价为「${ev.level}」，正确率 ${Math.round(ev.rate)}%`
      : `${prefix}得分 ${ev.total} / ${ev.max} 分，得分率 ${Math.round(ev.rate)}%，等级「${ev.level}」`;
    let body;
    if (!wrong.length) {
      body = '全部题目作答正确，基础知识掌握扎实，继续保持。';
    } else {
      const numbers = wrong.map(q => items.indexOf(q) + 1);
      const topics = [...new Set(wrong.map(q => String(q.topic || '').trim()).filter(Boolean))].slice(0, 3);
      const list = numbers.length <= 6 ? numbers.join('、') : numbers.slice(0, 6).join('、') + ' 等';
      const weak = topics.length ? `，主要涉及「${topics.join('」「')}」` : '';
      const ratio = wrong.length / Math.max(1, done.length);
      body = `第 ${list} 题失分${weak}。` +
        (ratio >= 0.5 ? '整体掌握还不够稳固，建议先回归教材梳理核心概念，再逐题订正并整理错题。'
          : partial.length ? `其中第 ${partial.map(q => items.indexOf(q) + 1).join('、')} 题为部分得分，建议对照参考答案补全采分点；其余错题请分析错因并订正。`
            : '建议对照参考答案订正错题，回顾相应知识点并规范答题表述。');
    }
    return head + '。' + body;
  }

  // ===========================================================================
  // 三、通用工具：数值、日期、文本换行
  // ===========================================================================
  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }
  function fmtNum(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return String(round2(Number(n)));
  }
  function fmtRate(rate) {
    if (rate == null || !Number.isFinite(Number(rate))) return '—';
    return fmtNum(rate) + '%';
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function formatLocalDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function formatDateTime(iso) {
    if (!iso) return '—';
    const s = String(iso);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (isNaN(d.getTime())) return s;
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function sanitizeFilename(name) {
    return String(name || '').replace(/[\\/:*?"<>|\r\n\t]+/g, '-').replace(/\s+/g, ' ').trim();
  }
  function fontStr(weight, size) {
    return `${weight || 400} ${size}px ${FONT_STACK}`;
  }

  // 把一段文本拆成换行 token：连续 ASCII 单词/数字不拆开，中文逐字，空白成段。
  function tokenize(text) {
    const out = [];
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === ' ' || ch === '\t') {
        let j = i + 1;
        while (j < text.length && (text[j] === ' ' || text[j] === '\t')) j++;
        out.push(text.slice(i, j));
        i = j;
      } else if (/[A-Za-z0-9]/.test(ch)) {
        let j = i + 1;
        while (j < text.length && /[A-Za-z0-9.,:;%+\-=/\\'’()\[\]]/.test(text[j])) j++;
        out.push(text.slice(i, j));
        i = j;
      } else {
        out.push(ch);
        i++;
      }
    }
    return out;
  }

  // 自动换行：尊重显式换行，超宽 token 再按字符拆分；返回行数组（至少一行）。
  function wrapText(ctx, text, maxWidth, font) {
    const value = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    ctx.font = font;
    const lines = [];
    const paragraphs = value.split('\n');
    for (const para of paragraphs) {
      if (!para) { lines.push(''); continue; }
      const tokens = tokenize(para);
      let cur = '';
      for (const tk of tokens) {
        if (!cur && /^\s+$/.test(tk)) continue;
        if (cur && ctx.measureText(cur + tk).width <= maxWidth) { cur += tk; continue; }
        if (cur) {
          lines.push(cur.replace(/\s+$/, ''));
          cur = '';
          if (/^\s+$/.test(tk)) continue;
        }
        const token = tk.replace(/^\s+/, '');
        if (!token) continue;
        if (ctx.measureText(token).width <= maxWidth) { cur = token; continue; }
        // 单个 token 超宽：按字符硬拆
        for (const ch of token) {
          if (cur && ctx.measureText(cur + ch).width > maxWidth) {
            lines.push(cur);
            cur = ch;
          } else {
            cur += ch;
          }
        }
      }
      if (cur) lines.push(cur.replace(/\s+$/, ''));
    }
    return lines.length ? lines : [''];
  }

  // 单行截断加省略号；force=true 时即使原行未满也补上省略号（表示后面还有被截断的内容）
  function ellipsize(ctx, text, maxWidth, font, force) {
    let s = String(text == null ? '' : text);
    ctx.font = font;
    if (!force && ctx.measureText(s).width <= maxWidth) return s;
    while (s.length > 0 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
    return s + '…';
  }

  // 限制行数的换行（超出加省略号）
  function wrapClamped(ctx, text, maxWidth, font, maxLines) {
    const lines = wrapText(ctx, text, maxWidth, font);
    if (!maxLines || lines.length <= maxLines) return lines;
    const out = lines.slice(0, maxLines);
    out[maxLines - 1] = ellipsize(ctx, out[maxLines - 1], maxWidth, font, true);
    return out;
  }

  // ===========================================================================
  // 四、最小 PDF 1.4 写入器（纯字节，无 DOM 依赖）
  // ===========================================================================
  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (typeof ArrayBuffer !== 'undefined' && data instanceof ArrayBuffer) return new Uint8Array(data);
    if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (Array.isArray(data)) return Uint8Array.from(data, n => n & 255);
    throw new TypeError('JPEG 数据必须是 Uint8Array、ArrayBuffer、TypedArray 或字节数组');
  }
  function latin1Bytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 255;
    return out;
  }
  function pdfNumber(n) {
    return String(Math.round(Number(n) * 100) / 100);
  }

  /**
   * 把若干页 JPEG 字节组装成最小 PDF 1.4 文件。
   * @param {Array<Uint8Array|ArrayBuffer|number[]>} jpegBytesList 每页 JPEG（canvas.toBlob('image/jpeg') 输出）
   * @param {number} widthPx  每页 JPEG 像素宽（用于 /Width；画布统一尺寸）
   * @param {number} heightPx 每页 JPEG 像素高
   * @param {{pageWidth?:number,pageHeight?:number}} [options] PDF 页面尺寸（点），默认 A4
   * @returns {Uint8Array} 完整 PDF 字节
   */
  function buildPdfFromJpegPages(jpegBytesList, widthPx, heightPx, options) {
    const pages = Array.from(jpegBytesList || [], toBytes);
    if (!pages.length) throw new Error('PDF 至少需要一页');
    const imgW = Math.round(Number(widthPx));
    const imgH = Math.round(Number(heightPx));
    if (!(imgW > 0 && imgH > 0)) throw new Error('PDF 需要有效的图像像素尺寸');
    const opts = options || {};
    const pageW = Number(opts.pageWidth) > 0 ? Number(opts.pageWidth) : A4_W;
    const pageH = Number(opts.pageHeight) > 0 ? Number(opts.pageHeight) : A4_H;
    const mediaBox = `[0 0 ${pdfNumber(pageW)} ${pdfNumber(pageH)}]`;

    const chunks = [];
    let length = 0;
    const offsets = [0]; // 对象号 → 字节偏移（下标 0 保留）
    function push(data) {
      const bytes = typeof data === 'string' ? latin1Bytes(data) : data;
      chunks.push(bytes);
      length += bytes.length;
    }

    // 对象布局：1 Catalog，2 Pages，第 i 页（从 0 开始）占 3 个对象：
    //   pageId = 3 + i*3，contentId = pageId+1，imageId = pageId+2
    const pageIds = pages.map((_, i) => 3 + i * 3);
    const size = 3 + pages.length * 3;

    push('%PDF-1.4\n');
    push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A])); // 二进制注释行

    offsets[1] = length;
    push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets[2] = length;
    push(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map(id => id + ' 0 R').join(' ')}] /Count ${pages.length} >>\nendobj\n`);

    pages.forEach((jpeg, i) => {
      const pageId = 3 + i * 3;
      const contentId = pageId + 1;
      const imageId = pageId + 2;

      offsets[pageId] = length;
      push(`${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox ${mediaBox} ` +
        `/Resources << /XObject << /Im0 ${imageId} 0 R >> /ProcSet [/PDF /ImageC] >> ` +
        `/Contents ${contentId} 0 R >>\nendobj\n`);

      // 内容流：直接把图像铺满整页（与 A4 画布比例一致）
      const content = `q\n${pdfNumber(pageW)} 0 0 ${pdfNumber(pageH)} 0 0 cm\n/Im0 Do\nQ\n`;
      offsets[contentId] = length;
      push(`${contentId} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);

      offsets[imageId] = length;
      push(`${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      push(jpeg);
      push('\nendstream\nendobj\n');
    });

    // 交叉引用表：每条 20 字节（"0000000000 65535 f \n"）
    const xrefOffset = length;
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let id = 1; id < size; id++) {
      const off = offsets[id];
      if (!Number.isInteger(off) || off <= 0) throw new Error('PDF 对象偏移缺失：' + id);
      xref += String(off).padStart(10, '0') + ' 00000 n \n';
    }
    push(xref);
    push(`trailer\n<< /Size ${size} /Root 1 0 R /Producer (BioAtlas Report PDF) >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

    const out = new Uint8Array(length);
    let pos = 0;
    for (const chunk of chunks) { out.set(chunk, pos); pos += chunk.length; }
    return out;
  }

  // ===========================================================================
  // 五、Canvas 2D 绘制原语
  // ===========================================================================
  function makeCanvas(factory, w, h) {
    let cv;
    if (factory) {
      cv = factory(w, h);
    } else {
      if (typeof document === 'undefined' || !document.createElement) {
        throw new Error('当前环境无法创建 Canvas：请在浏览器中运行，或注入 createCanvas 供测试');
      }
      cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
    }
    if (!cv) throw new Error('Canvas 创建失败');
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    const ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D 上下文不可用');
    return { canvas: cv, ctx };
  }

  // 圆角矩形路径（手动实现，兼容不支持 ctx.roundRect 的旧浏览器）
  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r || 0, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
  function fillRound(ctx, x, y, w, h, r, color) {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function strokeRound(ctx, x, y, w, h, r, color, lineWidth) {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth || 1.5;
    ctx.stroke();
  }
  function fillRect(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function strokeLine(ctx, x1, y1, x2, y2, color, lineWidth) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth || 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function drawCircle(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
  function measureWidth(ctx, str, size, weight) {
    ctx.font = fontStr(weight || 400, size);
    return ctx.measureText(String(str == null ? '' : str)).width;
  }
  // 以文字顶部为基准绘制
  function textTop(ctx, str, x, y, o) {
    const opt = o || {};
    ctx.font = fontStr(opt.weight || 400, opt.size || 26);
    ctx.fillStyle = opt.color || COLORS.text;
    ctx.textAlign = opt.align || 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(str == null ? '' : str), x, y);
  }
  // 以文字垂直中心为基准绘制
  function textMid(ctx, str, x, y, o) {
    const opt = o || {};
    ctx.font = fontStr(opt.weight || 400, opt.size || 26);
    ctx.fillStyle = opt.color || COLORS.text;
    ctx.textAlign = opt.align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(str == null ? '' : str), x, y);
  }
  // 品牌叶片标记：深绿圆角方块 + 浅色叶片
  function leafMark(ctx, x, y, size, bg, fg) {
    fillRound(ctx, x, y, size, size, size * 0.28, bg);
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.27);
    ctx.quadraticCurveTo(size * 0.27, -size * 0.02, size * 0.12, size * 0.23);
    ctx.quadraticCurveTo(-size * 0.22, size * 0.2, 0, -size * 0.27);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = bg;
    ctx.lineWidth = Math.max(1.5, size * 0.055);
    ctx.beginPath();
    ctx.moveTo(-size * 0.04, size * 0.13);
    ctx.quadraticCurveTo(size * 0.02, size * 0.02, size * 0.1, -size * 0.1);
    ctx.stroke();
    ctx.restore();
  }

  // ===========================================================================
  // 六、报告数据组装（纯数据，不触及 Canvas / DOM）
  // ===========================================================================
  function formatAnswerFor(q, m) {
    if (!m || m.answer == null) return '';
    let value = String(m.answer).trim();
    if (!value) return '';
    if (value === '空白') return '未作答（空白）';
    const kind = kindOf(q);
    if (kind === 'multi') {
      const up = value.normalize('NFKC').toUpperCase().replace(/[^A-D]/g, '');
      if (up.length >= 2) return up.split('').join('、');
      return value;
    }
    if (kind === 'choice') return value.toUpperCase();
    if (kind === 'judge') return value;
    return value;
  }

  function autoFeedbackFor(qData) {
    if (!qData.graded) return '尚未评分。';
    if (qData.score >= qData.max - 1e-9) return '回答正确。';
    if (qData.score <= 1e-9) return '需订正，请对照参考答案订正。';
    return '部分得分，请对照参考答案补全要点。';
  }

  function scoreBadgeFor(qData, showScore, practice) {
    if (!showScore) {
      return qData.graded
        ? { text: '已评', bg: COLORS.gray === '#6c7d75' ? '#eef2f0' : '#eef2f0', color: COLORS.gray }
        : { text: '未评', bg: '#eef2f0', color: COLORS.gray };
    }
    if (!qData.graded) return { text: '未评', bg: '#eef2f0', color: COLORS.gray };
    if (practice) {
      if (qData.score >= qData.max - 1e-9) return { text: '✓ 正确', bg: COLORS.greenSoft, color: COLORS.primary };
      if (qData.score <= 1e-9) return { text: '× 需订正', bg: COLORS.redSoft, color: COLORS.red };
      return { text: `部分 ${fmtNum(qData.score)} / ${fmtNum(qData.max)}`, bg: COLORS.goldSoft, color: COLORS.gold };
    }
    const tone = qData.score >= qData.max - 1e-9
      ? { bg: COLORS.greenSoft, color: COLORS.primary }
      : qData.score <= 1e-9
        ? { bg: COLORS.redSoft, color: COLORS.red }
        : { bg: COLORS.goldSoft, color: COLORS.gold };
    return { text: `${fmtNum(qData.score)} / ${fmtNum(qData.max)} 分`, bg: tone.bg, color: tone.color };
  }

  function commentInfo(job, sub) {
    const note = String(sub && sub.note != null ? sub.note : '').trim();
    const src = sub && sub.noteSource;
    if (src === 'teacher') return { text: note, source: note ? 'teacher' : 'none' };
    if (!src && note) return { text: note, source: 'teacher' }; // 旧版人工评语
    const B = getBook();
    let auto = '';
    if (B && typeof B.autoComment === 'function') {
      try { auto = B.autoComment(job, sub) || ''; } catch (e) { auto = ''; }
    } else {
      auto = fallbackAutoComment(job, sub);
    }
    auto = String(auto || '').trim();
    if (auto) return { text: auto, source: 'auto' };
    return { text: note, source: note ? 'auto' : 'none' };
  }

  // 只取可安全展示的教师人工评语（showScore=false 时自动总评含分数，不能展示）
  function teacherCommentOnly(sub) {
    const note = String(sub && sub.note != null ? sub.note : '').trim();
    const src = sub && sub.noteSource;
    if (src === 'teacher') return note;
    if (!src && note) return note;
    return '';
  }

  function buildWeakSummary(questions) {
    const graded = questions.filter(q => q.graded);
    if (!graded.length) return null;
    const wrong = graded.filter(q => q.score < q.max - 1e-9);
    const partial = graded.length < questions.length;
    if (!wrong.length) {
      return { wrongCount: 0, loss: 0, list: '', nums: [], topics: [], partial, totalGraded: graded.length };
    }
    let loss = 0;
    const topicMap = new Map();
    for (const q of wrong) {
      loss += Math.max(0, q.max - q.score);
      const name = q.topic || '未标注知识点';
      if (!topicMap.has(name)) topicMap.set(name, { name, count: 0, nums: [], loss: 0 });
      const t = topicMap.get(name);
      t.count++;
      t.nums.push(q.n);
      t.loss += Math.max(0, q.max - q.score);
    }
    const nums = wrong.map(q => q.n);
    const list = nums.length <= 8 ? nums.join('、') : nums.slice(0, 8).join('、') + ' 等';
    const topics = [...topicMap.values()].sort((a, b) => b.loss - a.loss || b.count - a.count || a.name.localeCompare(b.name));
    return { wrongCount: wrong.length, loss: round2(loss), list, nums, topics, partial, totalGraded: graded.length };
  }

  function buildReportModel(opts) {
    const o = opts || {};
    const { book, job, student } = o;
    if (!job || typeof job !== 'object') throw new Error('buildReport 需要 job 作业数据');
    const stu = student || {};
    const sub = (job.subs && job.subs[stu.id]) || {
      id: '', submittedAt: '', text: '', files: [], marks: {}, reviewedAt: '', note: '', noteSource: '', error: ''
    };
    const reportMode = o.mode === 'detail' ? 'detail' : 'simple';
    const detail = o.showQuestionDetail === undefined ? reportMode === 'detail' : !!o.showQuestionDetail;
    const showScore = o.showScore === undefined ? true : !!o.showScore;
    const showComment = o.showComment === undefined ? true : !!o.showComment;

    const practice = jobMode(job) !== 'exam';
    const items = Array.isArray(job.items) ? job.items : [];
    const ev = evaluationOf(job, sub);
    const cls = findClass(book, job.cid);

    const rawStudentName = String(stu.name == null ? '' : stu.name).trim();
    const rawStudentNumber = String(stu.number == null ? '' : stu.number).trim();
    const studentName = rawStudentName || '—';
    const studentNumber = rawStudentNumber || '—';
    const className = cls ? String(cls.name == null ? '' : cls.name).trim() : '';
    const jobTitle = String(job.title == null ? '' : job.title).trim() || '未命名作业';
    const jobDate = String(job.date == null ? '' : job.date).trim();
    const generatedDate = formatLocalDate(new Date());
    const reviewedAt = formatDateTime(sub.reviewedAt);
    const modeLabel = practice
      ? '练习模式 · 等级评价'
      : (showScore ? `考试模式 · 满分 ${fmtNum(ev.max)} 分` : '考试模式');
    const title = practice ? '练习作业学情报告' : '考试学情报告';
    const max = ev.max;
    const total = ev.total;
    // 尚未评阅任何题目时，不显示“不合格 / 0%”这类会误导的等级与正确率
    const hasGraded = ev.judged > 0 && max > 0;
    const displayLevel = hasGraded ? ev.level : '—';
    const displayTone = hasGraded ? ev.tone : 'gray';
    const displayRate = hasGraded ? ev.rate : null;

    // 逐题数据装配
    const questions = items.map((q, i) => {
      const n = i + 1;
      const m = sub.marks && q ? sub.marks[q.id] : null;
      const qMax = maxOf(q);
      const graded = !!(m && hasScoreSafe(q, m));
      const score = graded ? Number(m.score) : null;
      const kind = kindOf(q);
      const topic = String(q && q.topic != null ? q.topic : '').trim();
      const prompt = String(q && q.prompt != null ? q.prompt : '').trim();
      const ref = String(q && q.ref != null ? q.ref : '').trim();
      const criteria = String(q && q.criteria != null ? q.criteria : '').trim();
      const teacherNote = String(m && m.note != null ? m.note : '').trim();
      const data = {
        n, index: i, id: q.id, q,
        kind, kindLabel: kindLabel(q), objective: isObjective(q),
        topic, prompt, ref, criteria,
        max: qMax, graded, score,
        answerText: formatAnswerFor(q, m),
        teacherNote,
        note: teacherNote,
        source: m && m.source ? m.source : ''
      };
      data.autoFeedback = autoFeedbackFor(data);
      data.feedbackText = teacherNote || data.autoFeedback;
      data.feedbackAuto = !teacherNote;
      data.feedbackTone = !graded ? 'gray' : score < qMax - 1e-9 ? 'warn' : 'ok';
      data.feedbackColor = data.feedbackTone === 'gray' ? COLORS.gray
        : data.feedbackTone === 'warn' ? COLORS.red : COLORS.primary;
      data.scoreBadge = scoreBadgeFor(data, showScore, practice);
      return data;
    });

    // 总评评语
    let comment = null;
    if (showComment) {
      if (showScore) {
        const c = commentInfo(job, sub);
        comment = { text: c.text || '', source: c.source || 'none' };
      } else {
        const t = teacherCommentOnly(sub);
        comment = t
          ? { text: t, source: 'teacher' }
          : { text: '本报告已隐藏分数与等级，自动总评未展示；请结合逐题反馈查看作答情况。', source: 'none' };
      }
    }

    const weak = (detail && showScore) ? buildWeakSummary(questions) : null;

    const rawName = rawStudentName || '学生';
    const safeJob = jobTitle === '未命名作业' ? '学情报告' : jobTitle;
    const reportKind = (practice ? '练习' : '考试') + '学情报告' + (reportMode === 'detail' ? '-详细' : '');
    let filename = sanitizeFilename([rawName, safeJob, reportKind].join('_')) + '.pdf';
    if (filename.length > 120) filename = filename.slice(0, 116) + '.pdf';

    return {
      practice, reportMode, detail, showScore, showComment,
      title, generatedDate,
      studentName, studentNumber, className, jobTitle, jobDate, modeLabel, reviewedAt,
      items: questions,
      count: questions.length,
      total, max, rate: displayRate, levelLabel: displayLevel, tone: displayTone, judged: ev.judged,
      comment, weak, filename,
      sourceJob: job, sourceSub: sub
    };
  }

  // ===========================================================================
  // 七、页面管理与排版流
  // ===========================================================================
  function newPage(state) {
    const { canvas, ctx } = makeCanvas(state.factory, PAGE_W, PAGE_H);
    // 白色底，避免 JPEG 透明区域发黑
    ctx.fillStyle = COLORS.pageBg;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    const index = state.pages.length;
    const top = index === 0 ? CONTENT_TOP_FIRST : CONTENT_TOP_CONT;
    const page = { canvas, ctx, index, top };
    state.pages.push(page);
    state.page = page;
    state.y = top;
    return page;
  }

  // 页面还有多少空间；不够则换页（空白页不重复换页，避免死循环）
  function ensureSpace(state, needed) {
    if (!state.page) { newPage(state); return; }
    if (state.y + needed <= CONTENT_BOTTOM) return;
    if (state.y > state.page.top + 0.5) newPage(state);
  }

  // ----- 文本块：把一段文本拆成逐行 block（每行一个高度单元，便于卡片跨页） -----
  // style: { size, weight, color, lh, maxWidth, tint, padTop, padBottom, maxLines, indent }
  function textBlocks(mc, text, style) {
    const o = style || {};
    const size = o.size || 26;
    const weight = o.weight || 400;
    const lh = o.lh || Math.round(size * 1.55);
    const padTop = o.padTop || 0;
    const padBottom = o.padBottom || 0;
    const tint = o.tint || '';
    const indent = tint ? 18 : (o.indent || 0);
    const avail = Math.max(40, (o.maxWidth || CW - 68) - indent - (tint ? 18 : 0));
    const font = fontStr(weight, size);
    let lines = wrapText(mc, text, avail, font);
    if (o.maxLines && lines.length > o.maxLines) {
      lines = lines.slice(0, o.maxLines);
      lines[o.maxLines - 1] = ellipsize(mc, lines[o.maxLines - 1], avail, font);
    }
    return lines.map((ln, i) => {
      const isFirst = i === 0, isLast = i === lines.length - 1;
      const extra = (isFirst ? padTop : 0) + (isLast ? padBottom : 0);
      return {
        h: lh + extra,
        draw(ctx, x, y, w) {
          const bh = lh + extra;
          if (tint) fillRect(ctx, x - 12, y, w + 24, bh, tint);
          const ty = y + (isFirst ? padTop : 0) + Math.max(1, (lh - size) / 2 - 1);
          textTop(ctx, ln, x + indent, ty, { size, weight, color: o.color || COLORS.text });
        }
      };
    });
  }

  function gapBlock(h) {
    return { h: h || 10, draw() {} };
  }

  function labelBlock(text, color) {
    const c = color || COLORS.primary;
    return {
      h: 40,
      draw(ctx, x, y) {
        fillRound(ctx, x, y + 9, 5, 21, 2.5, c);
        textMid(ctx, text, x + 16, y + 20, { size: 23, weight: 600, color: c });
      }
    };
  }

  // 卡片流：把 blocks 依次放进圆角卡片；卡片放不下时整块换页，过长则逐行续页（带“（续）”标记）。
  function drawCardFlow(state, blocks, options) {
    const o = options || {};
    if (!blocks || !blocks.length) return;
    const padX = o.padX == null ? 34 : o.padX;
    const padTop = o.padTop == null ? 24 : o.padTop;
    const padBottom = o.padBottom == null ? 26 : o.padBottom;
    const gapAfter = o.gapAfter == null ? 24 : o.gapAfter;
    const radius = o.radius == null ? 18 : o.radius;
    const bg = o.bg || '#ffffff';
    const border = o.border || COLORS.border;
    const x = MX, w = CW;
    const innerX = x + padX;
    const innerW = w - padX * 2;
    let i = 0;
    let first = true;
    let guard = 0;
    while (i < blocks.length) {
      if (++guard > 2000) throw new Error('卡片分页异常：块数量过多');
      const contH = first ? 0 : 46;
      let avail = CONTENT_BOTTOM - state.y;
      if (avail < padTop + contH + blocks[i].h + padBottom + 4) {
        if (state.y > state.page.top + 0.5) { newPage(state); continue; }
        // 空页仍放不下单个 block：只可能是个别超长单元，强制放下避免死循环
      }
      const budget = CONTENT_BOTTOM - state.y - padTop - contH - padBottom;
      let acc = 0, count = 0;
      while (i + count < blocks.length && acc + blocks[i + count].h <= budget) {
        acc += blocks[i + count].h;
        count++;
      }
      if (count === 0) { count = 1; acc = blocks[i].h; }
      const h = padTop + contH + acc + padBottom;
      const ctx = state.page.ctx;
      fillRound(ctx, x, state.y, w, h, radius, bg);
      strokeRound(ctx, x, state.y, w, h, radius, border, 1.5);
      let cy = state.y + padTop;
      if (!first) {
        textMid(ctx, o.continuation || '（续）', innerX, cy + 18, { size: 21, weight: 600, color: COLORS.grayLight });
        cy += contH;
      }
      for (let k = 0; k < count; k++) {
        const b = blocks[i + k];
        b.draw(ctx, innerX, cy, innerW);
        cy += b.h;
      }
      const last = i + count >= blocks.length;
      state.y += h + (last ? gapAfter : 0);
      i += count;
      first = false;
      if (!last) newPage(state);
    }
  }

  // 章节小标题：左侧深绿竖条 + 标题 + 可选的右侧说明
  function sectionHeading(state, title, meta, keepWithNext) {
    const reserve = 58 + 12 + (keepWithNext || 0);
    ensureSpace(state, reserve);
    const ctx = state.page.ctx;
    fillRound(ctx, MX, state.y + 9, 8, 30, 4, COLORS.primary);
    textMid(ctx, title, MX + 22, state.y + 24, { size: 31, weight: 700, color: COLORS.primaryDark });
    if (meta) textMid(ctx, meta, MX + CW, state.y + 25, { size: 21, weight: 500, color: COLORS.gray, align: 'right' });
    state.y += 58;
  }

  // ----- 首页信息卡 -----
  function renderInfoCard(state, model) {
    const mc = state.page.ctx;
    const pad = 30;
    const colW = (CW - pad * 2) / 3;
    const labelSize = 21, valueSize = 27, labelH = 30, lineH = 38;
    const gap = 16;

    const row1 = [
      { label: '学生姓名', lines: wrapClamped(mc, model.studentName, colW - 24, fontStr(500, valueSize), 2) },
      { label: '学号', lines: wrapClamped(mc, model.studentNumber, colW - 24, fontStr(500, valueSize), 1) },
      { label: '班级', lines: wrapClamped(mc, model.className || '—', colW - 24, fontStr(500, valueSize), 2) }
    ];
    const jobLines = wrapClamped(mc, model.jobTitle, CW - pad * 2, fontStr(600, 28), 2);
    const row3 = [
      { label: '作业日期', lines: wrapClamped(mc, model.jobDate || '—', colW - 24, fontStr(500, valueSize), 1) },
      { label: '模式', lines: wrapClamped(mc, model.modeLabel, colW - 24, fontStr(500, valueSize), 2) },
      { label: '已复核时间', lines: wrapClamped(mc, model.reviewedAt, colW - 24, fontStr(500, valueSize), 2) }
    ];
    const row1Lines = Math.max(...row1.map(f => f.lines.length));
    const row3Lines = Math.max(...row3.map(f => f.lines.length));
    const row1H = labelH + row1Lines * lineH;
    const row2H = labelH + jobLines.length * lineH;
    const row3H = labelH + row3Lines * lineH;
    const H = pad * 2 + row1H + gap + row2H + gap + row3H;

    ensureSpace(state, H + 26);
    const ctx = state.page.ctx;
    const x = MX, y = state.y;
    fillRound(ctx, x, y, CW, H, 20, COLORS.bgCard);
    strokeRound(ctx, x, y, CW, H, 20, COLORS.border, 1.5);

    let cy = y + pad;
    row1.forEach((f, i) => {
      const cx = x + pad + i * colW;
      textTop(ctx, f.label, cx, cy, { size: labelSize, weight: 500, color: COLORS.gray });
      f.lines.forEach((ln, li) => textTop(ctx, ln, cx, cy + labelH + 3 + li * lineH, {
        size: valueSize, weight: 500, color: COLORS.textStrong
      }));
    });
    cy += row1H + gap;

    textTop(ctx, '作业名称', x + pad, cy, { size: labelSize, weight: 500, color: COLORS.gray });
    jobLines.forEach((ln, li) => textTop(ctx, ln, x + pad, cy + labelH + 2 + li * lineH, {
      size: 28, weight: 600, color: COLORS.primaryInk
    }));
    cy += row2H + gap;

    row3.forEach((f, i) => {
      const cx = x + pad + i * colW;
      textTop(ctx, f.label, cx, cy, { size: labelSize, weight: 500, color: COLORS.gray });
      f.lines.forEach((ln, li) => textTop(ctx, ln, cx, cy + labelH + 3 + li * lineH, {
        size: valueSize, weight: 500, color: COLORS.textStrong
      }));
    });

    state.y = y + H + 26;
  }

  // ----- 结果摘要卡（深绿主卡） -----
  function renderSummaryCard(state, model) {
    const H = model.showScore ? 252 : 156;
    ensureSpace(state, H + 26);
    const ctx = state.page.ctx;
    const x = MX, y = state.y, w = CW;

    if (!model.showScore) {
      // 隐藏分数与等级时的中性提示卡
      fillRound(ctx, x, y, w, H, 22, COLORS.primaryTint);
      strokeRound(ctx, x, y, w, H, 22, '#cfe4d9', 1.5);
      const cx = x + 78, cy = y + H / 2;
      drawCircle(ctx, cx, cy, 34, '#e3f0e8');
      fillRound(ctx, cx - 14, cy - 2.5, 28, 5, 2.5, COLORS.primary);
      textTop(ctx, '分数与等级已隐藏', x + 136, y + 36, { size: 34, weight: 700, color: COLORS.primary });
      textTop(ctx, '按报告设置，仅展示评语与题目反馈。', x + 136, y + 90, { size: 24, color: '#5b7168' });
      if (model.count) {
        textMid(ctx, `已评 ${model.judged} / ${model.count} 题`, x + w - 36, y + H - 30, {
          size: 21, color: COLORS.grayLight, align: 'right'
        });
      }
      state.y += H + 26;
      return;
    }

    // 深绿主卡 + 淡色生物纹理装饰
    fillRound(ctx, x, y, w, H, 24, COLORS.primary);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x + w - 64, y + 42, 118, 0.25, Math.PI * 1.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w - 18, y + H - 24, 88, Math.PI, Math.PI * 1.92);
    ctx.stroke();
    ctx.restore();

    const tone = TONES[model.tone] || TONES.gray;
    const badgeX = x + 44;
    const badgeH = 172;
    const badgeY = y + (H - badgeH) / 2;
    const badgeW = model.practice ? 172 : 244;
    fillRound(ctx, badgeX, badgeY, badgeW, badgeH, 32, tone.darkFill);
    strokeRound(ctx, badgeX, badgeY, badgeW, badgeH, 32, 'rgba(255,255,255,0.42)', 2);

    if (model.practice) {
      const lvl = model.levelLabel || '—';
      const fs = [...lvl].length >= 3 ? 50 : [...lvl].length === 2 ? 62 : 86;
      textMid(ctx, '练习评价', badgeX + badgeW / 2, badgeY + 26, {
        size: 20, weight: 500, color: 'rgba(255,255,255,0.74)', align: 'center'
      });
      textMid(ctx, lvl, badgeX + badgeW / 2, badgeY + 102, {
        size: fs, weight: 800, color: '#ffffff', align: 'center'
      });
    } else {
      textMid(ctx, '得分', badgeX + badgeW / 2, badgeY + 26, {
        size: 20, weight: 500, color: 'rgba(255,255,255,0.74)', align: 'center'
      });
      textMid(ctx, model.judged ? fmtNum(model.total) : '—', badgeX + badgeW / 2, badgeY + 88, {
        size: 64, weight: 800, color: '#ffffff', align: 'center'
      });
      textMid(ctx, `/ ${fmtNum(model.max)} 分`, badgeX + badgeW / 2, badgeY + 142, {
        size: 23, weight: 500, color: 'rgba(255,255,255,0.82)', align: 'center'
      });
    }

    const rx = badgeX + badgeW + 46;
    const rateText = model.rate == null ? '—' : fmtNum(model.rate) + '%';
    textMid(ctx, model.practice ? '正确率' : '得分率', rx, y + 50, {
      size: 25, weight: 500, color: 'rgba(255,255,255,0.80)'
    });
    textMid(ctx, rateText, rx, y + 112, { size: 74, weight: 800, color: '#ffffff' });

    const barW = Math.min(430, x + w - 44 - rx);
    const barY = y + 174, barH = 12;
    fillRound(ctx, rx, barY, barW, barH, 6, 'rgba(255,255,255,0.22)');
    const ratio = Math.max(0, Math.min(1, (model.rate || 0) / 100));
    if (ratio > 0) fillRound(ctx, rx, barY, Math.max(barH, barW * ratio), barH, 6, '#9fe3c4');

    const pending = model.judged < model.count ? '（暂评）' : '';
    const sub = model.practice
      ? `得分 ${fmtNum(model.total)} / ${fmtNum(model.max)} · 已评 ${model.judged} / ${model.count} 题${pending}`
      : `等级 ${model.levelLabel || '—'} · 已评 ${model.judged} / ${model.count} 题${pending}`;
    textMid(ctx, sub, rx, y + 214, { size: 23, color: 'rgba(255,255,255,0.84)' });

    state.y += H + 26;
  }

  // 段落型卡片（总评、薄弱知识点等）
  function drawParagraphFlow(state, text, o) {
    const opt = o || {};
    const blocks = textBlocks(state.page.ctx, text, {
      size: opt.size || 27,
      weight: opt.weight || 400,
      color: opt.color || '#22352d',
      lh: opt.lh || 44,
      maxWidth: CW - 68
    });
    drawCardFlow(state, blocks, {
      padX: 34, padTop: opt.padTop == null ? 26 : opt.padTop,
      padBottom: opt.padBottom == null ? 28 : opt.padBottom,
      gapAfter: opt.gapAfter == null ? 34 : opt.gapAfter,
      bg: opt.bg || '#ffffff', border: opt.border || COLORS.border, radius: 18,
      continuation: opt.continuation || '（续）'
    });
  }

  function renderComment(state, model) {
    const c = model.comment;
    if (!c) return;
    const tag = c.source === 'teacher' ? '教师评语' : c.source === 'auto' ? '自动总评' : '';
    sectionHeading(state, '总评评语', tag, 170);
    if (!c.text) {
      drawParagraphFlow(state, '暂无评语。', { size: 26, color: COLORS.grayLight, lh: 44, gapAfter: 34 });
      return;
    }
    drawParagraphFlow(state, c.text, {
      size: 27, color: c.source === 'none' ? '#5b7168' : '#22352d', lh: 44, gapAfter: 34
    });
  }

  function renderWeakSummary(state, model) {
    const w = model.weak;
    if (!w) return;
    sectionHeading(state, '错题与薄弱知识点', w.partial ? '仅统计已评题目' : '', 150);
    let text;
    if (!w.wrongCount) {
      text = w.partial ? '已评题目均得满分，未发现失分题目。' : '本次题目全部得满分，未发现失分题目。';
    } else {
      const topicText = w.topics.map(t =>
        `${t.name}（第 ${t.nums.join('、')} 题，失分 ${fmtNum(t.loss)} 分）`).join('；');
      text = `失分题目：第 ${w.list} 题，共 ${w.wrongCount} 题，合计失分 ${fmtNum(w.loss)} 分。\n` +
        `薄弱知识点：${topicText}。`;
    }
    drawParagraphFlow(state, text, { size: 25, lh: 40, gapAfter: 34 });
  }

  // ----- 详细模式：逐题卡片 -----
  function renderQuestionCard(state, q, model) {
    const mc = state.page.ctx;
    const innerW = CW - 68;
    const blocks = [];

    // 卡片头：题号胶囊 + 题型胶囊 + 右侧得分/状态徽章
    blocks.push({
      h: 60,
      draw(ctx, x, y, w) {
        const pill = `第 ${q.n} 题`;
        const pillW = measureWidth(ctx, pill, 24, 700) + 30;
        fillRound(ctx, x, y + 8, pillW, 42, 21, COLORS.primary);
        textMid(ctx, pill, x + pillW / 2, y + 29, { size: 24, weight: 700, color: '#ffffff', align: 'center' });

        const kindText = q.kindLabel;
        const kindW = measureWidth(ctx, kindText, 22, 500) + 26;
        const kx = x + pillW + 12;
        fillRound(ctx, kx, y + 10, kindW, 38, 19, COLORS.primarySoft);
        textMid(ctx, kindText, kx + kindW / 2, y + 29, { size: 22, weight: 500, color: COLORS.primary, align: 'center' });

        const badge = q.scoreBadge;
        const bw = measureWidth(ctx, badge.text, 23, 600) + 30;
        const bx = x + w - bw;
        fillRound(ctx, bx, y + 10, bw, 38, 19, badge.bg);
        textMid(ctx, badge.text, bx + bw / 2, y + 29, { size: 23, weight: 600, color: badge.color, align: 'center' });
      }
    });

    if (q.topic) {
      blocks.push(...textBlocks(mc, `知识点：${q.topic}`, {
        size: 23, weight: 500, color: '#5b7168', lh: 36, maxWidth: innerW
      }));
    }
    blocks.push({
      h: 18,
      draw(ctx, x, y, w) { strokeLine(ctx, x, y + 9, x + w, y + 9, '#e4ede8', 1.2); }
    });

    // 题目 / 题干（完整换行，不截断）
    blocks.push(labelBlock('题目'));
    if (q.prompt) {
      blocks.push(...textBlocks(mc, q.prompt, { size: 26, color: COLORS.text, lh: 42, maxWidth: innerW }));
    } else {
      blocks.push(...textBlocks(mc, '（未录入题干，请见原卷）', { size: 25, color: COLORS.grayLight, lh: 42, maxWidth: innerW }));
    }
    blocks.push(gapBlock(12));

    // 参考答案 / 评分要点
    if (q.ref || q.criteria) {
      if (q.ref) {
        blocks.push(labelBlock('参考答案'));
        blocks.push(...textBlocks(mc, q.ref, {
          size: 26, lh: 42, color: '#1c3b2f', tint: COLORS.primaryTint,
          padTop: 10, padBottom: 10, maxWidth: innerW
        }));
        if (q.criteria && q.criteria !== q.ref) {
          blocks.push(gapBlock(8));
          blocks.push(labelBlock('评分要点'));
          blocks.push(...textBlocks(mc, q.criteria, {
            size: 25, lh: 40, color: '#2a3f36', tint: COLORS.primaryTint,
            padTop: 10, padBottom: 10, maxWidth: innerW
          }));
        }
      } else {
        blocks.push(labelBlock('评分要点'));
        blocks.push(...textBlocks(mc, q.criteria, {
          size: 26, lh: 42, color: '#1c3b2f', tint: COLORS.primaryTint,
          padTop: 10, padBottom: 10, maxWidth: innerW
        }));
      }
      blocks.push(gapBlock(12));
    } else {
      blocks.push(labelBlock('参考答案'));
      blocks.push(...textBlocks(mc, '（未录入参考答案）', { size: 25, color: COLORS.grayLight, lh: 40, maxWidth: innerW }));
      blocks.push(gapBlock(12));
    }

    // 学生作答
    blocks.push(labelBlock('学生作答'));
    if (q.answerText) {
      blocks.push(...textBlocks(mc, q.answerText, {
        size: 26, lh: 42, color: COLORS.text, tint: '#f7f9f8',
        padTop: 10, padBottom: 10, maxWidth: innerW
      }));
    } else {
      blocks.push(...textBlocks(mc, '（未识别到作答）', { size: 25, color: COLORS.grayLight, lh: 40, maxWidth: innerW }));
    }
    blocks.push(gapBlock(12));

    // 评语 / 批注（无评语时自动给简短反馈）
    blocks.push(labelBlock('评语 / 批注', q.feedbackColor === COLORS.red ? COLORS.red : COLORS.primary));
    blocks.push(...textBlocks(mc, q.feedbackText, {
      size: 26, lh: 42, color: q.feedbackColor, weight: q.feedbackAuto ? 400 : 500, maxWidth: innerW
    }));

    drawCardFlow(state, blocks, {
      padX: 34, padTop: 24, padBottom: 28, gapAfter: CARD_GAP,
      bg: '#ffffff', border: COLORS.border, radius: 18,
      continuation: `第 ${q.n} 题（续）`
    });
  }

  // ----- 简洁模式：各题一览表 -----
  function buildSimpleTable(mc, model) {
    const cols = model.showScore
      ? [
          { key: 'no', title: '题号', w: 136, align: 'center' },
          { key: 'kind', title: '题型 · 知识点', w: 290 },
          { key: 'score', title: '得分', w: 170, align: 'center' },
          { key: 'note', title: '简要评语', w: 484 }
        ]
      : [
          { key: 'no', title: '题号', w: 136, align: 'center' },
          { key: 'kind', title: '题型 · 知识点', w: 340 },
          { key: 'feedback', title: '题目反馈', w: 604 }
        ];
    const lineH = 36, padV = 16, padH = 16;
    // 单行最大高度：保证一整页能放下（超长行按行数切分续行）
    const maxRowLines = Math.max(1, Math.floor((CONTENT_BOTTOM - CONTENT_TOP_CONT - 64 - 16 - padV * 2) / lineH));
    const rows = [];

    model.items.forEach((q, rowIdx) => {
      const cells = [];
      cells.push({ text: `第 ${q.n} 题`, size: 25, weight: 700, color: COLORS.primary, align: 'center' });
      cells.push({
        text: q.kindLabel + (q.topic ? '\n' + q.topic : ''),
        size: 24, weight: 400, color: '#33493f'
      });
      if (model.showScore) {
        cells.push({
          text: q.scoreBadge.text, size: 24, weight: 600, color: q.scoreBadge.color, align: 'center'
        });
        cells.push({
          text: q.feedbackText, size: 24, weight: q.feedbackAuto ? 400 : 500,
          color: q.feedbackColor, maxLines: 3
        });
      } else {
        cells.push({
          text: q.feedbackText, size: 24, weight: q.feedbackAuto ? 400 : 500,
          color: q.feedbackColor, maxLines: 3
        });
      }

      const cellLines = cells.map((c, ci) => {
        const col = cols[ci];
        const maxW = col.w - padH * 2;
        const font = fontStr(c.weight, c.size);
        let lines = wrapText(mc, c.text, maxW, font);
        if (c.maxLines && lines.length > c.maxLines) {
          lines = lines.slice(0, c.maxLines);
          lines[c.maxLines - 1] = ellipsize(mc, lines[c.maxLines - 1], maxW, font, true);
        }
        return lines;
      });
      const totalLines = Math.max(...cellLines.map(l => l.length));
      for (let start = 0, chunk = 0; start < totalLines; start += maxRowLines, chunk++) {
        const partLines = cellLines.map(l => l.slice(start, start + maxRowLines));
        if (chunk > 0) partLines[0] = ['（续）'].concat(partLines[0]);
        const rowLines = Math.max(...partLines.map(l => l.length));
        const h = rowLines * lineH + padV * 2;
        const stripe = (rowIdx + chunk) % 2 === 0;
        rows.push({
          h,
          draw(ctx, x, y, w) {
            fillRound(ctx, x, y, w, h, 12, stripe ? '#ffffff' : '#f8fbf9');
            strokeRound(ctx, x, y, w, h, 12, '#dde9e3', 1.2);
            let cx = x;
            cols.forEach((col, ci) => {
              const cell = cells[ci];
              const lines = partLines[ci];
              lines.forEach((ln, li) => {
                const ty = y + padV + li * lineH + (lineH - cell.size) / 2;
                if (col.align === 'center') {
                  textTop(ctx, ln, cx + col.w / 2, ty, {
                    size: cell.size, weight: cell.weight, color: cell.color, align: 'center'
                  });
                } else {
                  textTop(ctx, ln, cx + padH, ty, {
                    size: cell.size, weight: cell.weight, color: cell.color
                  });
                }
              });
              cx += col.w;
            });
          }
        });
      }
    });
    return { cols, rows };
  }

  function drawTableHeader(state, cols) {
    const ctx = state.page.ctx;
    const h = 54;
    fillRound(ctx, MX, state.y, CW, h, 12, COLORS.primary);
    let cx = MX;
    cols.forEach(col => {
      if (col.align === 'center') {
        textMid(ctx, col.title, cx + col.w / 2, state.y + h / 2 + 1, {
          size: 22, weight: 600, color: '#ffffff', align: 'center'
        });
      } else {
        textMid(ctx, col.title, cx + 16, state.y + h / 2 + 1, {
          size: 22, weight: 600, color: '#ffffff'
        });
      }
      cx += col.w;
    });
    state.y += h + 12;
  }

  function renderSimpleTable(state, model) {
    const { cols, rows } = buildSimpleTable(state.page.ctx, model);
    ensureSpace(state, 54 + 12 + Math.min(rows[0] ? rows[0].h : 80, 220));
    drawTableHeader(state, cols);
    for (const row of rows) {
      if (state.y + row.h > CONTENT_BOTTOM && state.y > state.page.top + 0.5) {
        newPage(state);
        drawTableHeader(state, cols);
      }
      row.draw(state.page.ctx, MX, state.y, CW);
      state.y += row.h + 10;
    }
    state.y += 22;
  }

  // ----- 原卷图片页 -----
  function drawableSize(item) {
    if (!item) return null;
    const w = Number(item.naturalWidth || item.videoWidth || item.width || item.displayWidth || 0);
    const h = Number(item.naturalHeight || item.videoHeight || item.height || item.displayHeight || 0);
    if (!(w > 0) || !(h > 0)) return null;
    return { w, h };
  }

  function renderPaperPage(state, item, pageNo, pageTotal) {
    const size = drawableSize(item);
    if (!size) throw new Error(`原卷第 ${pageNo} 页缺少可绘制的图像或尺寸`);
    newPage(state);
    const ctx = state.page.ctx;
    // 页内标题
    textTop(ctx, `原卷 · 第 ${pageNo} 页`, MX, CONTENT_TOP_CONT + 2, {
      size: 30, weight: 700, color: COLORS.primary
    });
    const meta = pageTotal > 1 ? `共 ${pageTotal} 页` : '';
    if (meta) textMid(ctx, meta, MX + CW, CONTENT_TOP_CONT + 20, {
      size: 21, color: COLORS.gray, align: 'right'
    });
    // 图片可用区域：保持比例、不裁切
    const boxX = MX, boxY = CONTENT_TOP_CONT + 58, boxW = CW;
    const boxH = CONTENT_BOTTOM - boxY - 4;
    const scale = Math.min(boxW / size.w, boxH / size.h);
    const dw = Math.max(1, size.w * scale);
    const dh = Math.max(1, size.h * scale);
    const dx = boxX + (boxW - dw) / 2;
    const dy = boxY;
    const src = item && item.canvas ? item.canvas : item;
    ctx.save();
    try {
      ctx.drawImage(src, dx, dy, dw, dh);
    } catch (e) {
      throw new Error(`原卷第 ${pageNo} 页绘制失败：${e && e.message ? e.message : e}`);
    }
    ctx.restore();
    // 细边框，便于区分纸面与报告底色
    ctx.strokeStyle = '#cfdcd5';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(dx + 0.75, dy + 0.75, Math.max(1, dw - 1.5), Math.max(1, dh - 1.5));
  }

  // ----- 页眉页脚（全部页面画完后统一绘制，因此能写出“第 x / y 页”） -----
  function drawChipRight(ctx, label, rightX, cy, bg, color) {
    const tw = measureWidth(ctx, label, 21, 600);
    const w = tw + 30, h = 38;
    const x = rightX - w;
    fillRound(ctx, x, cy - h / 2, w, h, 19, bg);
    textMid(ctx, label, x + w / 2, cy + 1, { size: 21, weight: 600, color, align: 'center' });
    return x - 10;
  }

  function finalizePages(state, model) {
    const total = state.pages.length;
    state.pages.forEach((pg, i) => {
      const ctx = pg.ctx;
      if (i === 0) {
        // 首页页眉：品牌叶片 + 报告标题 + 生成日期 + 模式标签
        leafMark(ctx, MX, 52, 44, COLORS.primary, '#e8f6ef');
        textMid(ctx, 'BioAtlas 教师工作台 · 学情报告', MX + 58, 74, {
          size: 24, weight: 600, color: COLORS.primary
        });
        textMid(ctx, '生成日期 ' + model.generatedDate, MX + CW, 74, {
          size: 22, color: COLORS.gray, align: 'right'
        });
        textTop(ctx, model.title, MX, 112, { size: 46, weight: 700, color: COLORS.primaryDark });
        let chipRight = MX + CW;
        chipRight = drawChipRight(ctx, model.reportMode === 'detail' ? '详细报告' : '简洁报告',
          chipRight, 130, COLORS.primarySoft, COLORS.primary);
        if (!model.showScore) {
          drawChipRight(ctx, '分数已隐藏', chipRight, 130, '#eef2f0', '#56665f');
        }
        strokeLine(ctx, MX, 180, MX + CW, 180, '#d9e5df', 1.5);
      } else {
        // 续页页眉（紧凑）
        leafMark(ctx, MX, 44, 32, COLORS.primary, '#e8f6ef');
        textMid(ctx, 'BioAtlas 教师工作台 · 学情报告', MX + 44, 60, {
          size: 22, weight: 600, color: COLORS.primary
        });
        textMid(ctx, '生成日期 ' + model.generatedDate, MX + CW, 60, {
          size: 20, color: COLORS.gray, align: 'right'
        });
        strokeLine(ctx, MX, 96, MX + CW, 96, '#d9e5df', 1.5);
      }
      // 页脚
      strokeLine(ctx, MX, PAGE_H - 78, MX + CW, PAGE_H - 78, '#dde8e3', 1.2);
      textMid(ctx, `第 ${i + 1} / ${total} 页 · BioAtlas 教师工作台 · 资料仅用于教学反馈`,
        PAGE_W / 2, PAGE_H - 44, { size: 20, color: COLORS.grayLight, align: 'center' });
    });
  }

  // ===========================================================================
  // 八、原卷输入归一化、JPEG 导出、下载
  // ===========================================================================
  function isDrawableLike(item) {
    return !!item && typeof item === 'object' && drawableSize(item) != null;
  }

  async function normalizePaper(paper) {
    if (paper == null) return [];
    let list = [];
    if (Array.isArray(paper)) {
      list = paper.slice();
    } else if (typeof Symbol !== 'undefined' && paper[Symbol.asyncIterator] && typeof paper[Symbol.asyncIterator] === 'function') {
      for await (const item of paper) list.push(item);
    } else if (typeof Symbol !== 'undefined' && paper[Symbol.iterator] && typeof paper[Symbol.iterator] === 'function' && typeof paper !== 'string') {
      list = Array.from(paper);
    } else if (isDrawableLike(paper)) {
      list = [paper];
    } else if (typeof paper === 'object' && typeof paper.length === 'number') {
      list = Array.from(paper);
    }
    return list.map(item => (item && item.canvas ? item.canvas : item)).filter(item => item != null);
  }

  function base64ToBytes(b64) {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    throw new Error('缺少 base64 解码能力');
  }

  function blobToBytes(blob) {
    if (!blob) return Promise.reject(new Error('Canvas 未生成图像数据'));
    if (typeof blob.arrayBuffer === 'function') {
      return blob.arrayBuffer().then(buf => new Uint8Array(buf));
    }
    // 旧浏览器兜底：FileReader
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const url = String(fr.result || '');
        const idx = url.indexOf(',');
        resolve(base64ToBytes(idx >= 0 ? url.slice(idx + 1) : url));
      };
      fr.onerror = () => reject(fr.error || new Error('读取图像数据失败'));
      fr.readAsDataURL(blob);
    });
  }

  // 把单页 canvas 转成 JPEG 字节（优先 toBlob，失败退回 toDataURL）
  function canvasToJpegBytes(canvas, quality) {
    const q = quality == null ? JPEG_QUALITY : quality;
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err, bytes) => {
        if (settled) return;
        settled = true;
        if (err) reject(err); else resolve(bytes);
      };
      const viaDataUrl = () => {
        try {
          if (typeof canvas.toDataURL !== 'function') {
            return done(new Error('Canvas 不支持 toBlob 或 toDataURL'));
          }
          const url = canvas.toDataURL('image/jpeg', q);
          const idx = String(url).indexOf(',');
          if (idx < 0) return done(new Error('Canvas 导出 JPEG 失败'));
          done(null, base64ToBytes(String(url).slice(idx + 1)));
        } catch (err) {
          done(err);
        }
      };
      if (typeof canvas.toBlob !== 'function') { viaDataUrl(); return; }
      try {
        canvas.toBlob(blob => {
          if (!blob) { if (!settled) viaDataUrl(); return; }
          blobToBytes(blob).then(bytes => done(null, bytes), err => {
            if (!settled) viaDataUrl(); else done(err);
          });
        }, 'image/jpeg', q);
      } catch (err) {
        viaDataUrl();
      }
    });
  }

  /**
   * 触发浏览器下载：创建 object URL + a.download。
   */
  function saveBlob(blob, filename) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      throw new Error('saveBlob 需要在浏览器环境中运行');
    }
    const name = sanitizeFilename(filename || '学情报告.pdf') || '学情报告.pdf';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    if (a.style) a.style.display = 'none';
    if (document.body && typeof document.body.appendChild === 'function') document.body.appendChild(a);
    a.click();
    if (typeof a.remove === 'function') a.remove();
    else if (a.parentNode && typeof a.parentNode.removeChild === 'function') a.parentNode.removeChild(a);
    const revoke = () => { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } };
    if (typeof setTimeout === 'function') setTimeout(revoke, 60000);
    else revoke();
    return name;
  }

  // ===========================================================================
  // 九、对外 API
  // ===========================================================================
  /**
   * 生成学情报告 PDF。
   * @param {object} opts
   * @param {object} [opts.book]     完整 book（用于取班级名）
   * @param {object} opts.job        作业对象
   * @param {object} opts.student    学生对象 {id,name,number}
   * @param {'simple'|'detail'} [opts.mode='simple'] 报告模式
   * @param {boolean} [opts.showScore=true]   是否显示分数/等级
   * @param {boolean} [opts.showComment=true] 是否显示总评评语
   * @param {boolean} [opts.showQuestionDetail] 默认跟随 mode==='detail'
   * @param {Array} [opts.paper]     已按 rotation 处理好的 canvas / 可绘制图片数组（或 {canvas}）
   * @param {(ctx:{book:object,job:object,student:object,model:object})=>Promise<Array>|Array} [opts.loadPaper]
   *        未传 paper 时可选回调获取原卷（引擎自身不访问 IndexedDB）
   * @param {(p:{stage:string,current:number,total:number,percent:number})=>void} [opts.onProgress]
   * @param {(w:number,h:number)=>HTMLCanvasElement} [opts.createCanvas] 仅测试注入；默认 document.createElement('canvas')
   * @returns {Promise<{blob: Blob, pages: number, filename: string}>}
   */
  async function buildReport(opts) {
    const o = opts || {};
    const model = buildReportModel(o);
    const factory = typeof o.createCanvas === 'function' ? o.createCanvas : null;
    const onProgress = typeof o.onProgress === 'function' ? o.onProgress : null;
    const emit = (stage, current, total) => {
      if (!onProgress) return;
      try {
        onProgress({
          stage, current, total,
          percent: total > 0 ? Math.max(0, Math.min(100, Math.round(current / total * 100))) : 0
        });
      } catch (e) { /* 进度回调异常不影响报告生成 */ }
    };

    // 原卷：只接受显式传入的 paper 或 loadPaper 回调，绝不自行访问 IndexedDB
    let paper = o.paper;
    if (paper == null && typeof o.loadPaper === 'function') {
      emit('paper-load', 0, 1);
      let loaded;
      try {
        loaded = await o.loadPaper({ book: o.book, job: o.job, student: o.student, model });
      } catch (e) {
        throw new Error('加载原卷图片失败：' + (e && e.message ? e.message : e));
      }
      paper = await normalizePaper(loaded);
    } else {
      paper = await normalizePaper(paper);
    }

    const state = { pages: [], page: null, y: 0, factory };
    newPage(state);
    emit('layout', 0, 1);

    renderInfoCard(state, model);
    renderSummaryCard(state, model);
    if (model.showComment) renderComment(state, model);
    if (model.detail && model.showScore) renderWeakSummary(state, model);

    if (model.detail) {
      const listTitle = '逐题反馈';
      if (model.count) {
        sectionHeading(state, listTitle, `共 ${model.count} 题`, 240);
        for (let i = 0; i < model.items.length; i++) {
          renderQuestionCard(state, model.items[i], model);
          emit('render', i + 1, model.count);
        }
      } else {
        sectionHeading(state, listTitle, '共 0 题', 100);
        drawParagraphFlow(state, '本作业尚未录入题目。', { size: 25, color: COLORS.grayLight, lh: 40, gapAfter: 30 });
      }
    }

    if (!paper.length) {
      ensureSpace(state, 46);
      textTop(state.page.ctx, '注：本报告未附原卷影像。', MX, state.y + 8, { size: 22, color: COLORS.grayLight });
      state.y += 46;
    }

    for (let i = 0; i < paper.length; i++) {
      renderPaperPage(state, paper[i], i + 1, paper.length);
      emit('paper', i + 1, paper.length);
    }

    finalizePages(state, model);

    // 逐页导出 JPEG 并写入 PDF
    const jpegPages = [];
    for (let i = 0; i < state.pages.length; i++) {
      const bytes = await canvasToJpegBytes(state.pages[i].canvas, JPEG_QUALITY);
      jpegPages.push(bytes);
      emit('encode', i + 1, state.pages.length);
    }
    const pdfBytes = buildPdfFromJpegPages(jpegPages, PAGE_W, PAGE_H);
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    emit('done', 1, 1);
    return { blob, pages: state.pages.length, filename: model.filename };
  }

  /**
   * 生成报告并触发浏览器下载。
   * @returns {Promise<{blob: Blob, filename: string}>}
   */
  async function exportReport(opts) {
    const result = await buildReport(opts);
    saveBlob(result.blob, result.filename);
    return { blob: result.blob, filename: result.filename };
  }

  const api = {
    buildReport,
    exportReport,
    saveBlob,
    buildPdfFromJpegPages,
    buildReportModel,
    // 供需要时参考的常量
    PAGE_SIZE: { width: PAGE_W, height: PAGE_H },
    A4_POINTS: { width: A4_W, height: A4_H }
  };

  if (typeof window !== 'undefined') {
    window.BioReportPDF = api;
    // 兼容大小写不同的调用别名（规范名 BioReportPDF；同时挂出 BioReportPdf 便于渐进接入）
    window.BioReportPdf = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
