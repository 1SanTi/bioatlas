/* 生命经纬 · 班级、作业、答卷和评分规则。所有统计入口都通过 reviewed 过滤。 */
(function () {
  'use strict';
  const id = () => 'b' + Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join('');
  const now = () => new Date().toISOString();
  const day = (date = new Date()) => new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const sum = values => round(values.reduce((a, b) => a + b, 0));
  const mean = values => values.length ? sum(values) / values.length : null;
  const rate = (n, total) => total ? Math.round(n / total * 1000) / 10 : null;
  const trim = s => String(s ?? '').trim();
  const norm = s => trim(s).normalize('NFKC').toLowerCase();
  const empty = () => ({version:1, revision:0, classes:[], jobs:[]});
  const classroom = (name, grade) => ({id:id(), name, grade, students:[], created:now()});
  const active = group => group?.students.filter(s => !s.inactive) || [];
  const job = (title, group, date = day(), mode = 'practice') => ({
    id:id(), title, date, cid:group?.id || '', mode:mode === 'exam' ? 'exam' : 'practice',
    roster:active(group).map(s => s.id), created:now(), updated:now(), items:[], materials:[], subs:{}
  });
  const question = data => ({id:id(), kind:'choice', topic:'', prompt:'', ref:'', criteria:'', max:0, scope:'', anchor:'', ...data});
  const submission = (text, files = []) => ({
    id:id(), submittedAt:now(), text, files, marks:{}, reviewedAt:'', note:'', noteSource:'', error:''
  });
  const findClass = (book, cid) => book.classes.find(g => g.id === cid);
  const findJob = (book, jid) => book.jobs.find(j => j.id === jid);
  function roster(book, j) {
    const byId = new Map(findClass(book, j.cid)?.students.map(s => [s.id, s]));
    return j.roster.map(sid => byId.get(sid)).filter(Boolean);
  }
  function addStudents(book, group, students, sync) {
    group.students.push(...students);
    if (sync) {
      for (const j of book.jobs) {
        if (j.cid === group.id && !j.archived) j.roster.push(...students.map(s => s.id));
      }
    }
  }

  // 支持 Excel 粘贴、CSV 和逐行姓名。绝不把长学号转成浮点数。
  function parseRoster(text, existing = []) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map(trim).filter(Boolean);
    const fields = line => line.replace(/，/g, ',').split(line.includes('\t') ? /\t/ : /[,，]/.test(line) ? /,/ : /\s+/)
      .map(s => trim(s).replace(/^"(.*)"$/, '$1').replace(/""/g, '"').replace(/^'(?=\d)/, ''));
    let ni = 0, si = 1, offset = 1;
    const header = fields(lines[0] || '');
    const nameIdx = header.findIndex(h => /^(学生)?(姓名|名字|代号|别名)$/.test(h));
    if (nameIdx >= 0) {
      si = nameIdx;
      ni = header.findIndex(h => /^(学号|编号|考号|学生编号|学生学号|座号)$/.test(h));
      lines.shift();
      offset++;
    }
    const used = new Set(existing.map(s => norm(s.number)));
    const names = new Set(existing.map(s => norm(s.name)));
    const students = [], errors = [];
    let seq = 1;
    const rows = lines.map((line, i) => {
      const parts = fields(line), single = parts.length === 1 && offset === 1;
      const name = trim(parts[single ? 0 : si]), number = single ? '' : trim(parts[ni]);
      const prefix = '第 ' + (i + offset) + ' 行';
      if (!name || name.length > 40 || number.length > 40 || (offset === 1 && parts.length > 2)) {
        errors.push(prefix + ' 请核对学号和姓名，每项不超过 40 个字');
      } else if (number && used.has(norm(number))) errors.push(prefix + ' 学号重复，' + number);
      else if (!number && names.has(norm(name))) errors.push(prefix + ' 存在同名学生，请提供不同的学号');
      if (number) used.add(norm(number));
      names.add(norm(name));
      return {name, number};
    });
    for (const row of rows) {
      if (!row.number) {
        do { row.number = String(seq++).padStart(3, '0'); } while (used.has(row.number));
        used.add(row.number);
      }
      students.push({id:id(), ...row});
    }
    if (!lines.length) errors.push('请至少填写一名学生');
    return {students, errors};
  }

  function matchFile(filename, students) {
    const base = norm(filename.replace(/\.[^./]+$/, ''));
    const parts = base.split(/[\s._\-()（）+]+/).filter(Boolean);
    const byNum = students.filter(s => norm(s.number) === base || parts.includes(norm(s.number)));
    const byName = students.filter(s => norm(s.name) === base || parts.includes(norm(s.name)));
    if (byNum.length === 1 && (!byName.length || byName.includes(byNum[0]))) return byNum[0].id;
    if (!byNum.length && byName.length === 1) return byName[0].id;
    return ''; // 同名、冲突和不确定的文件交给教师分配
  }

  // 题型与规范化：客观题（单选/多选/判断）按标准答案判分，主观题按参考要点建议得分。
  const KINDS = {choice:'单选题', multi:'多选题', judge:'判断题', fill:'填空题', short:'简答题', material:'材料分析题', experiment:'实验探究题', text:'解答题'};
  const OBJECTIVE = new Set(['choice','multi','judge']);
  const kindOf = q => KINDS[q?.kind] ? q.kind : 'text';
  const kindLabel = q => KINDS[kindOf(q)];
  // 识别模型/老师常见的空白表述（含标点、零宽字符、全角括号等变体），统一成“空白”，确保空白题只能得 0 分。
  const BLANK_WORDS = /^(?:(?:学生|考生|该题|本题)?(?:空白|空白未答|未作答|未答题|未答|未写|没有作答|没有写|未填写|无作答)(?:没有写|未写|空|无|没有作答|未作答|答案|字迹)?|none|null|blank|n\/a|[-—–_/\\]+)$/i;
  function isBlankAnswer (value) {
    const raw = trim(value).replace(/[\u200b-\u200d\ufeff]/g, '');
    if (!raw) return false;
    const clean = raw.normalize('NFKC').replace(/[\s。.,，、;；:：!！?？"'“”‘’()\[\]{}【】]/g, '');
    return BLANK_WORDS.test(clean);
  }
  function canonicalAnswer (value) {
    const raw = trim(value).replace(/[\u200b-\u200d\ufeff]/g, '');
    return isBlankAnswer(raw) ? '空白' : raw;
  }
  const isObjective = q => OBJECTIVE.has(kindOf(q));
  const normJudge = v => {
    const t = trim(v).normalize('NFKC').replace(/\s+/g,'').toUpperCase();
    if (['对','正确','√','✓','T','TRUE','是'].includes(t)) return '对';
    if (['错','错误','×','✗','✕','F','FALSE','否'].includes(t)) return '错';
    return '';
  };
  const normMulti = v => [...new Set(trim(v).normalize('NFKC').toUpperCase().replace(/[^A-D]/g,''))].sort().join('');
  function cleanRef(q, ref) {
    const kind = kindOf(q), value = trim(ref);
    if (kind === 'choice') return /^[A-D]$/i.test(value) ? value.toUpperCase() : '';
    if (kind === 'multi') { const v = normMulti(value); return v.length >= 2 ? v : ''; }
    if (kind === 'judge') return normJudge(value);
    return value;
  }
  // 分值选填：未设置分值的题目按练习处理，每题有效满分 1，用于等级评价。
  const hasMax = q => { const n = Number(q?.max ?? 0); return Number.isFinite(n) && n > 0; };
  const maxOf = q => hasMax(q) ? Number(q.max) : 1;
  const jobMode = j => j?.mode === 'exam' ? 'exam' : j?.mode === 'practice' ? 'practice' : (j?.items?.some(hasMax) ? 'exam' : 'practice');
  const scored = j => jobMode(j) === 'exam';
  const full = j => sum(j.items.map(maxOf));
  const validMax = q => { const n = Number(q?.max ?? 0); return Number.isFinite(n) && n >= 0; };
  const ready = j => j.items.length > 0 && j.items.every(q => {
    if (!validMax(q) || (jobMode(j) === 'exam' && !hasMax(q))) return false;
    const kind = kindOf(q);
    if (kind === 'choice') return /^[A-D]$/.test(trim(q.ref).toUpperCase());
    if (kind === 'multi') return /^[A-D]{2,4}$/.test(normMulti(q.ref));
    if (kind === 'judge') return ['对','错'].includes(normJudge(q.ref));
    return !!trim(q.ref || q.criteria);
  });
  // 作答格式合法 + 分值在 0～满分内即可。客观题自动判分给出满分或 0 分，
  // 但教师可在复核时手动给部分分（如 0.5），保存与完成判定都应接受该分值。
  const hasScore = (q, m) => {
    const max = maxOf(q), kind = kindOf(q), value = trim(m?.answer);
    const inRange = Number.isFinite(m?.score) && m.score >= 0 && m.score <= max;
    if (!inRange) return false;
    if (isBlankAnswer(value) && m.score > 0) return false;
    if (kind === 'choice') return ['A','B','C','D','空白','多选'].includes(value.toUpperCase());
    if (kind === 'multi') {
      const answer = value === '空白' ? '空白' : normMulti(value);
      return answer === '空白' || /^[A-D]{2,4}$/.test(answer);
    }
    if (kind === 'judge') {
      const answer = value === '空白' ? '空白' : normJudge(value);
      return ['对','错','空白'].includes(answer);
    }
    return true;
  };
  const complete = (j, sub) => !!sub && ready(j) && j.items.every(q => hasScore(q, sub.marks[q.id]));
  const reviewed = (j, sub) => !!sub?.reviewedAt && complete(j, sub);
  const total = (j, sub) => sum(j.items.map(q => { const m = sub?.marks?.[q.id]; return hasScore(q, m) ? m.score : 0; }));
  // 练习四档：全对优，≥80% 良，≥60% 合格，<60% 不合格。
  function level(total, max) {
    if (!Number.isFinite(total) || !Number.isFinite(max) || max <= 0) return {label:'—', tone:'gray'};
    const ratio = total / max;
    if (ratio >= 1 - 1e-9) return {label:'优', tone:'green'};
    if (ratio >= .8 - 1e-9) return {label:'良', tone:'blue'};
    if (ratio >= .6 - 1e-9) return {label:'合格', tone:'gold'};
    return {label:'不合格', tone:'red'};
  }
  function evaluation(j, sub) {
    const practice = !scored(j), max = full(j), totalScore = total(j, sub);
    const judged = sub ? j.items.filter(q => hasScore(q, sub.marks?.[q.id])).length : 0;
    const lvl = level(totalScore, max);
    return {practice, total:totalScore, max, rate:rate(totalScore, max), judged, level:lvl.label, tone:lvl.tone};
  }
  // 自动总评：依据当前已评题目、得分率与失分题生成，教师复核时可直接修改。
  function autoComment(j, sub) {
    if (!j || !sub?.marks) return '';
    const ev = evaluation(j, sub);
    if (!ev.judged) return '';
    const done = j.items.filter(q => hasScore(q, sub.marks[q.id]));
    const wrong = done.filter(q => sub.marks[q.id].score < maxOf(q));
    const partial = done.filter(q => sub.marks[q.id].score > 0 && sub.marks[q.id].score < maxOf(q));
    const completeAll = done.length === j.items.length;
    const prefix = completeAll ? '' : `已评 ${done.length} / ${j.items.length} 题，当前`;
    const head = ev.practice
      ? `${prefix}练习评价为「${ev.level}」，正确率 ${Math.round(ev.rate)}%`
      : `${prefix}得分 ${ev.total} / ${ev.max} 分，得分率 ${Math.round(ev.rate)}%，等级「${ev.level}」`;
    let body;
    if (!wrong.length) {
      body = '全部题目作答正确，基础知识掌握扎实，继续保持。';
    } else {
      const numbers = wrong.map(q => j.items.indexOf(q) + 1);
      const topics = [...new Set(wrong.map(q => trim(q.topic)).filter(Boolean))].slice(0, 3);
      const list = numbers.length <= 6 ? numbers.join('、') : numbers.slice(0, 6).join('、') + ' 等';
      const weak = topics.length ? `，主要涉及「${topics.join('」「')}」` : '';
      const ratio = wrong.length / Math.max(1, done.length);
      body = `第 ${list} 题失分${weak}。` +
        (ratio >= .5 ? '整体掌握还不够稳固，建议先回归教材梳理核心概念，再逐题订正并整理错题。'
          : partial.length ? `其中第 ${partial.map(q => j.items.indexOf(q) + 1).join('、')} 题为部分得分，建议对照参考答案补全采分点；其余错题请分析错因并订正。`
            : '建议对照参考答案订正错题，回顾相应知识点并规范答题表述。');
    }
    return head + '。' + body;
  }
  // 已由教师手动改写的总评优先；旧版已存在的总评也保留为人工评语。
  function commentFor(j, sub) {
    if (sub?.noteSource === 'teacher') return trim(sub.note);
    if (!sub?.noteSource && trim(sub?.note)) return trim(sub.note);
    return autoComment(j, sub) || trim(sub?.note);
  }
  const results = j => j.roster.filter(sid => reviewed(j, j.subs[sid]));
  const status = (j, sub) => !sub ? 'missing' : reviewed(j, sub) ? 'done' :
    !ready(j) ? 'waiting' : complete(j, sub) ? 'review' : 'grade';
  function counts(j) {
    const tally = {all:j.roster.length, missing:0, waiting:0, grade:0, review:0, done:0};
    for (const sid of j.roster) tally[status(j, j.subs[sid])]++;
    tally.sent = tally.all - tally.missing;
    return tally;
  }

  // 按题号匹配文本，连写答案只在题数完全吻合时拆分，避免漏写一道导致整卷错位。
  function parseAnswers(text, items) {
    const src = trim(text).replace(/\r/g, ''), out = {};
    if (!src) return out;
    const choices = items.filter(q => kindOf(q) === 'choice');
    const lines = src.split(/\n+/).map(trim).filter(Boolean);
    const compact = lines[0].normalize('NFKC').toUpperCase().replace(/[\s,、|]/g, '');
    if (choices.length && /^[A-D\-]+$/.test(compact) && choices.length === compact.length) {
      choices.forEach((q, i) => { out[q.id] = compact[i] === '-' ? '空白' : compact[i]; });
      lines.shift();
    }
    const numbered = lines.join('\n').replace(/([A-Da-d])[\s,，、]+(?=\d{1,3}[.．、:：)）])/g, '$1\n');
    // 数值后的空格和小数点可能属于答案，只有明确的题号分隔符才拆行。
    const matches = [...numbered.matchAll(/^第?(\d{1,3})(?:[题、:：)）]|[.．](?!\d)|[ \t]+(?=[A-Da-d]$))[ \t]*(.*)$/gm)];
    if (matches.length) {
      for (const m of matches) {
        const q = items[Number(m[1]) - 1];
        if (q) out[q.id] = trim(m[2]);
      }
    } else {
      const rest = items.filter(q => !(q.id in out));
      if (rest.length === 1) out[rest[0].id] = lines.join('\n');
      else if (lines.length === rest.length) lines.forEach((line, i) => { out[rest[i].id] = line; });
    }
    return out;
  }
  function mark(q, answer, source = '本地', confidence = null) {
    let value = canonicalAnswer(answer), score = null, note = '';
    const max = maxOf(q), kind = kindOf(q);
    if (kind === 'choice') {
      value = value.normalize('NFKC').toUpperCase();
      if (!['A','B','C','D','空白','多选'].includes(value)) value = '';
      if (value && q.ref) score = value === trim(q.ref).toUpperCase() ? max : 0;
    } else if (kind === 'multi') {
      const raw = value.normalize('NFKC').toUpperCase();
      if (/^(空白|未作答|未答|无)$/.test(raw)) value = '空白';
      else value = normMulti(raw);
      if (value && cleanRef(q, q.ref)) score = value === '空白' ? 0 : value === normMulti(q.ref) ? max : 0;
    } else if (kind === 'judge') {
      if (/^(空白|未作答|未答|无)$/.test(value)) value = '空白';
      else value = normJudge(value);
      if (value && normJudge(q.ref)) score = value === '空白' ? 0 : value === normJudge(q.ref) ? max : 0;
    } else if (value) {
      if (value === '空白') score = 0;
      else {
        const clean = t => String(t || '').normalize('NFKC').replace(/\s+/g,'').replace(/[。；;，,、]/g,'');
        if (clean(value) === clean(q.ref)) {
          score = max;
          note = '与参考答案一致，请核对原卷。';
        } else {
          const keys = [...new Set((q.criteria || '').split(/[、,，;；\n]+/).map(trim).filter(Boolean))];
          if (keys.length) {
            const hits = keys.filter(k => value.includes(k));
            const fraction = hits.length / keys.length;
            score = hasMax(q) ? round(max * fraction) : (hits.length ? .5 : 0);
            note = `命中 ${hits.length} / ${keys.length} 个关键词，请核对含义和表述。`;
          } else if (kind === 'fill' && trim(q.ref)) {
            score = 0;
            note = '与参考答案不一致，请核对原卷。';
          }
        }
      }
    }
    if (value === '空白') { score = 0; note = '未作答，得 0 分。'; }
    return {answer:value, score, note, source, confidence};
  }
  function localGrade(j, sub) {
    if (!ready(j) || reviewed(j, sub)) return;
    const answers = parseAnswers(sub.text, j.items);
    for (const q of j.items) {
      const old = sub.marks[q.id];
      if (hasScore(q, old) || old?.source === '教师') continue;
      const value = old?.answer || answers[q.id];
      if (value) sub.marks[q.id] = mark(q, value, old?.source || '本地', old?.confidence);
    }
  }
  function replaceItems(j, items) {
    const old = new Map(j.items.map(q => [q.id, q]));
    const changed = new Set(items.filter(q => {
      const prev = old.get(q.id);
      return !prev || ['kind','ref','prompt','criteria','max'].some(k => q[k] !== prev[k]);
    }).map(q => q.id));
    const invalidate = changed.size > 0 || old.size !== items.length;
    j.items = items;
    if (!invalidate) return;
    for (const sub of Object.values(j.subs)) {
      const previous = sub.marks;
      sub.reviewedAt = '';
      sub.error = '';
      sub.marks = {};
      for (const q of items) {
        const m = previous[q.id];
        if (!m || kindOf(q) !== kindOf(old.get(q.id))) continue;
        if (!changed.has(q.id)) sub.marks[q.id] = m;
        else if (m.answer) sub.marks[q.id] = mark(q, m.answer, '重新计分', m.confidence);
      }
      localGrade(j, sub);
    }
  }

  function stats(j) {
    const ids = results(j), max = full(j);
    const scores = ids.map(sid => total(j, j.subs[sid]));
    const avg = mean(scores);
    const questions = j.items.map((q, i) => {
      const earned = sum(ids.map(sid => j.subs[sid].marks[q.id].score)), possible = round(maxOf(q) * ids.length);
      return {q, n:i + 1, earned, possible, rate:rate(earned, possible)};
    });
    return {ids, scores, max, avg, questions, high:scores.length ? Math.max(...scores) : null,
      pass:rate(scores.filter(n => n >= max * .6).length, scores.length),
      std:scores.length ? Math.sqrt(scores.reduce((s, n) => s + (n - avg) ** 2, 0) / scores.length) : null};
  }
  function topics(questions) {
    const map = new Map();
    for (const {q, earned, possible} of questions) {
      const name = q.topic || '未标注知识点';
      if (!map.has(name)) map.set(name, {name, count:0, earned:0, possible:0});
      const t = map.get(name);
      t.count++;
      t.earned += earned;
      t.possible += possible;
    }
    return [...map.values()].map(t => ({...t, rate:rate(t.earned,t.possible)})).sort((a,b) => a.rate - b.rate);
  }
  function history(book, cid, sid) {
    return book.jobs.filter(j => j.cid === cid && j.roster.includes(sid) && reviewed(j, j.subs[sid]))
      .sort((a,b) => a.date.localeCompare(b.date) || a.created.localeCompare(b.created))
      .map(j => {
        const sub = j.subs[sid], score = total(j, sub), max = full(j);
        return {j, sub, score, max, rate:rate(score, max), questions:j.items.map((q,i) =>
          ({j, q, n:i+1, earned:sub.marks[q.id].score, possible:maxOf(q), mark:sub.marks[q.id]}))};
      });
  }
  // 修订历史数据：空白作答却带有分数的记录统一改为 0 分，避免旧答卷继续显示错误得分。
  function sanitizeBlankMarks(book) {
    let fixed = 0;
    const jobs = book?.draft ? [...book.jobs, book.draft] : book?.jobs || [];
    for (const j of jobs) {
      const byId = new Map((j.items || []).map(q => [q.id, q]));
      for (const sub of Object.values(j.subs || {})) {
        for (const [qid, m] of Object.entries(sub.marks || {})) {
          const q = byId.get(qid);
          if (!q || !m) continue;
          if (!isBlankAnswer(m.answer)) continue;
          if (m.answer !== '空白' || m.score !== 0) {
            fixed++;
            m.answer = '空白';
            m.score = 0;
            if (m.ai && typeof m.ai === 'object') {
              if (isBlankAnswer(m.ai.answer)) m.ai.answer = '空白';
              if (Number(m.ai.score) !== 0) m.ai.score = 0;
            }
          }
        }
        if (sub.noteSource === 'auto') sub.note = autoComment(j, sub);
      }
    }
    return fixed;
  }
  function migrate(records, sampleItems) {
    const book = empty();
    const legacy = Array.isArray(records) ? records.filter(s => s?.id && !s.demo &&
      !String(s.id).startsWith('demo-') && Array.isArray(s.answers) && s.answers.length === 25) : [];
    if (!legacy.length) return book;
    const group = classroom('旧版导入班级', '未分年级');
    group.students = legacy.map((s, i) => ({id:id(), number:String(i+1).padStart(3,'0'), name:trim(s.name) || '学生 ' + (i+1)}));
    const j = job('旧版答题卡记录', group);
    j.items = sampleItems.map(question);
    j.legacy = true;
    legacy.forEach((s, idx) => {
      const sub = submission('');
      j.items.forEach((q, i) => {
        if (i < 25) sub.marks[q.id] = mark(q, s.answers[i] || '空白', '旧版', s.confidences?.[i] ?? null);
        else {
          const m = mark(q, s.texts?.[i-25], '旧版');
          m.score = Number.isFinite(s.subjective?.[i-25]) ? s.subjective[i-25] : null;
          m.note = trim(s.comments?.[i-25]);
          sub.marks[q.id] = m;
        }
      });
      // 旧版不保存自定义答案键，故保留原状态作为提示，由教师核对后计入统计。
      sub.note = s.status === 'done' ? '旧版已复核。请核对原答案键和成绩。' : '旧版待复核';
      j.subs[group.students[idx].id] = sub;
    });
    book.classes.push(group);
    book.jobs.push(j);
    return book;
  }
  const api = {id, now, day, round, sum, mean, rate, trim, norm, empty, classroom, active, job, question, submission,
    KINDS, kindOf, kindLabel, isObjective, isBlankAnswer, canonicalAnswer, sanitizeBlankMarks, normJudge, normMulti, cleanRef,
    findClass, findJob, roster, addStudents, parseRoster, matchFile, hasMax, maxOf, jobMode, scored, full, ready, hasScore, complete,
    reviewed, total, level, evaluation, autoComment, commentFor, results, status, counts, parseAnswers, mark, localGrade, replaceItems, stats, topics,
    history, migrate};
  if (typeof module === 'object') module.exports = api;
  else window.BioBook = api;
})();
