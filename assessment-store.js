/* 元数据和原件在一个 IndexedDB 事务内写入。旧 localStorage 仅在首次打开时读取。 */
(function (B) {
  'use strict';
  let db, opening;
  const records = book => book.draft ? [...book.jobs,book.draft] : book.jobs;
  const filesOf = book => records(book).flatMap(j => j.materials.concat(...Object.values(j.subs).map(s => s.files)));
  const request = r => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const closingError = () => {
    const err = Error('本机数据库连接已断开，正在重新连接并保存。');
    err.name = 'InvalidStateError';
    return err;
  };
  const isClosing = err => !!err && (err.name === 'InvalidStateError' || err.name === 'TransactionInactiveError' ||
    /connection is closing|database connection is closing/i.test(String(err.message || '')));
  function resetDb(conn) {
    if (conn) { try { conn.close(); } catch {} }
    if (!conn || db === conn) { db = null; opening = null; }
  }
  function ensureDb() {
    if (db) return Promise.resolve(db);
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        let req;
        try { req = indexedDB.open('bioatlas.teacher', 1); }
        catch (err) { opening = null; reject(err); return; }
        req.onupgradeneeded = () => {
          const conn = req.result;
          if (!conn.objectStoreNames.contains('books')) conn.createObjectStore('books');
          if (!conn.objectStoreNames.contains('files')) conn.createObjectStore('files');
        };
        req.onerror = () => { opening = null; reject(req.error || Error('无法打开本机数据库。')); };
        req.onsuccess = () => {
          const conn = req.result;
          db = conn; opening = null;
          conn.onversionchange = () => resetDb(conn);
          conn.onclose = () => { if (db === conn) { db = null; opening = null; } };
          resolve(conn);
        };
      });
    }
    return opening;
  }
  // 手机浏览器在文件选择、切后台或标签页争用时可能主动关闭 IndexedDB 连接。
  // 所有读写都经这里：发现连接已关闭就重建连接，并把被中止的事务安全重试一次。
  async function withDb(fn) {
    let conn = await ensureDb();
    try { return await fn(conn); }
    catch (err) {
      if (!isClosing(err)) throw err;
      resetDb(conn);
      conn = await ensureDb();
      return await fn(conn);
    }
  }
  const read = (store, key) => withDb(conn => request(conn.transaction(store).objectStore(store).get(key)));
  async function blob(meta) {
    const value = await read('files', meta.id);
    if (!value || value.size !== meta.size) throw Error('找不到原始文件，请重新上传。');
    return value;
  }
  async function open() {
    await ensureDb();
    const saved = await read('books', 'main');
    if (saved) return saved;
    let old;
    try { old = JSON.parse(localStorage.getItem('bioatlas.assessment.students') || '[]'); }
    catch { throw Error('无法读取旧版记录。已保留原数据，请检查浏览器的存储权限或旧数据格式。'); }
    const initial = B.migrate(old, BioSheet.sampleItems());
    if (initial.jobs.length) return change(B.empty(), b => Object.assign(b, initial));
    return initial;
  }
  function change(book, edit, blobs = new Map()) {
    const next = structuredClone(book);
    edit(next);
    next.revision = book.revision + 1;
    const ids = new Set(filesOf(next).map(f => f.id));
    const obsolete = filesOf(book).filter(f => !ids.has(f.id));
    return withDb(conn => new Promise((resolve, reject) => {
      let connClosed = false;
      const onClose = () => { connClosed = true; };
      conn.addEventListener('close', onClose);
      const cleanup = () => conn.removeEventListener('close', onClose);
      let tx;
      try { tx = conn.transaction(['books','files'], 'readwrite'); }
      catch (err) { cleanup(); reject(err); return; }
      const books = tx.objectStore('books'), files = tx.objectStore('files');
      const get = books.get('main');
      let reason;
      get.onsuccess = () => {
        try {
          if ((get.result?.revision || 0) !== book.revision) {
            throw Error('另一个标签页已更新数据，请刷新后重试。本次更改未保存。');
          }
          for (const f of obsolete) files.delete(f.id);
          for (const [key, value] of blobs) if (ids.has(key)) files.put(value, key);
          books.put(next, 'main');
        } catch (err) { reason = err; try { tx.abort(); } catch {} }
      };
      tx.oncomplete = () => { cleanup(); resolve(next); };
      tx.onabort = () => {
        cleanup();
        if (connClosed || isClosing(tx.error) || (!reason && tx.error?.name === 'AbortError')) return reject(closingError());
        reject(reason || (tx.error?.name === 'QuotaExceededError'
          ? Error('本机存储空间不足，本次修改未保存。请先备份并清理空间。')
          : Error('数据保存失败，原有记录已保留。请检查浏览器存储权限和可用空间。')));
      };
    }));
  }

  // 备份以长度固定的头部和 JSON 清单开头，随后按清单顺序拼接原件，不把照片转为大段 base64。
  const signature = 'BioAtlas/1\n';
  async function backup(book) {
    const manifest = new Blob([JSON.stringify(book)]);
    const head = signature + String(manifest.size).padStart(12,'0') + '\n';
    const parts = [head, manifest];
    for (const meta of filesOf(book)) parts.push(await blob(meta));
    return new Blob(parts, {type:'application/octet-stream'});
  }
  function validate(book) {
    const check = condition => { if (!condition) throw Error('备份格式或记录不完整，原数据未变动。'); };
    const validId = value => typeof value === 'string' && /^b[a-z0-9]{3,32}$/.test(value);
    const keys = new Set();
    const unique = key => {
      check(validId(key) && !keys.has(key));
      keys.add(key);
    };
    const str = value => typeof value === 'string';
    check(book?.version === 1 && Array.isArray(book.jobs) && Array.isArray(book.classes));
    for (const g of book.classes) {
      unique(g.id);
      check(str(g.name) && str(g.grade) && Array.isArray(g.students));
      for (const s of g.students) {
        unique(s.id);
        check(str(s.name) && str(s.number));
      }
    }
    for (const j of records(book)) {
      unique(j.id);
      check(str(j.title) && str(j.created) && str(j.updated) && /^\d{4}-\d\d-\d\d$/.test(j.date) &&
        Array.isArray(j.roster) && Array.isArray(j.materials) && Array.isArray(j.items) && j.subs && typeof j.subs === 'object');
      check((!j.cid || B.findClass(book,j.cid)) && B.roster(book,j).length === j.roster.length && new Set(j.roster).size === j.roster.length);
      for (const q of j.items) {
        unique(q.id);
        check(Object.hasOwn(B.KINDS, q.kind) && Number.isFinite(q.max) && (j === book.draft || B.jobMode(j) === 'practice' ? q.max >= 0 : q.max > 0) &&
          [q.topic,q.prompt,q.ref,q.criteria].every(str));
      }
      for (const [sid,s] of Object.entries(j.subs)) {
        unique(s.id);
        check(j.roster.includes(sid) && Array.isArray(s.files) && str(s.text) && str(s.submittedAt) &&
          str(s.reviewedAt) && s.marks && typeof s.marks === 'object');
        for (const [qid,m] of Object.entries(s.marks)) {
          check(j.items.some(q => q.id === qid) && str(m.answer) &&
            (m.score === null || Number.isFinite(m.score)) && (m.confidence == null || Number.isFinite(m.confidence)));
        }
        check(!s.reviewedAt || B.complete(j,s));
      }
    }
    for (const f of filesOf(book)) {
      unique(f.id);
      check(str(f.name) && Number.isSafeInteger(f.size) && f.size > 0 &&
        ['image/jpeg','image/png','image/webp','application/pdf','text/plain',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(f.type));
    }
  }
  async function unpack(file) {
    const len = signature.length + 13;
    const head = await file.slice(0,len).text(), bytes = Number(head.slice(signature.length));
    if (!head.startsWith(signature) || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > 128*1024*1024) throw Error('请选择BIoatlas工作台生成的备份文件。');
    let pos = len + bytes;
    const book = JSON.parse(await file.slice(len,pos).text());
    validate(book);
    const values = new Map();
    for (const f of filesOf(book)) {
      values.set(f.id,file.slice(pos,pos+f.size,f.type));
      pos += f.size;
    }
    if (pos !== file.size) throw Error('备份文件不完整，请换一个备份重试。');
    return {book, values};
  }
  window.BioStore = {open, change, blob, filesOf, backup, unpack};
})(BioBook);
