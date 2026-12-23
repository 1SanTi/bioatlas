/* 生命经纬 BioAtlas — 考试中心资料目录与上架清单
   目录：01 初中试卷库 / 02 课程资料 / 99 我的上传；文件编号：目录号-序号（如 0101-03）。
   上架计划：共 50 份，分批进行；当前第 1 批 12 份。 */
window.BIO_EXAM = {
  version: 1,
  updated: '2026-12-23',
  plan: { target: 50, done: 12, batch: 1, batches: 5, schedule: '每日 08:30 续传下一批' },
  folders: [
    { id: 'papers', code: '01', name: '初中试卷库', desc: '中考真题 · 模拟卷 · 命题设计', parent: null, order: 10, lock: true },
    { id: 'zk', code: '0101', name: '中考真题', desc: '2025 年各省市中考生物真题', parent: 'papers', order: 11, lock: true },
    { id: 'mn', code: '0102', name: '模拟·押题', desc: '学考模拟卷与命题终稿', parent: 'papers', order: 12, lock: true },
    { id: 'zl', code: '0103', name: '质量监测·期末', desc: '学业质量监测与期末试题', parent: 'papers', order: 13, lock: true },
    { id: 'mt', code: '0104', name: '命题设计', desc: '细目表、评分标准与命题研究', parent: 'papers', order: 14, lock: true },

    { id: 'class', code: '02', name: '课程资料', desc: '教学设计 · 复习提纲 · 实验探究', parent: null, order: 20, lock: true },
    { id: 'jx', code: '0201', name: '教学设计与导学', desc: '教学设计、教学计划与导学案', parent: 'class', order: 21, lock: true },
    { id: 'zs', code: '0202', name: '知识点·复习提纲', desc: '知识梳理与复习专题', parent: 'class', order: 22, lock: true },
    { id: 'sy', code: '0203', name: '实验·探究', desc: '实验专题与科学探究', parent: 'class', order: 23, lock: true },
    { id: 'kw', code: '0204', name: '课标与教材', desc: '课程标准与教材解读', parent: 'class', order: 24, lock: true },

    { id: 'mine', code: '99', name: '我的上传', desc: '您上传的文档', parent: null, order: 90, lock: true }
  ],
  files: [
    { id: 'builtin-zk-2025-hunan', folder: 'zk', code: '0101-01', builtin: true,
      name: '2025年湖南省中考生物真题.pdf', type: 'pdf', size: 1485076, pages: 6,
      url: 'assets/papers/library/0101-01.pdf', note: 'IMA 知识库 · 湖南省中考真题' },
    { id: 'builtin-zk-2025-changsha', folder: 'zk', code: '0101-02', builtin: true,
      name: '2025年长沙市中考生物学真题原卷完整版.pdf', type: 'pdf', size: 1106090, pages: 4,
      url: 'assets/papers/library/0101-02.pdf', note: 'IMA 知识库 · 长沙中考真题原卷' },
    { id: 'builtin-zk-2025-guangdong', folder: 'zk', code: '0101-03', builtin: true,
      name: '2025年广东省中考生物真题原卷完整版.pdf', type: 'pdf', size: 1243668, pages: 7,
      url: 'assets/papers/library/0101-03.pdf', note: 'IMA 知识库 · 广东中考真题原卷' },
    { id: 'builtin-zk-2025-shanghai', folder: 'zk', code: '0101-04', builtin: true,
      name: '2025年上海市中考生物真题试题（含答案）.pdf', type: 'pdf', size: 5618485, pages: 10,
      url: 'assets/papers/library/0101-04.pdf', note: 'IMA 知识库 · 上海中考真题（含答案）' },
    { id: 'builtin-zk-2025-fujian', folder: 'zk', code: '0101-05', builtin: true,
      name: '2025年福建中考生物真题及答案详解完整官方版.pdf', type: 'pdf', size: 1274923, pages: 7,
      url: 'assets/papers/library/0101-05.pdf', note: 'IMA 知识库 · 福建中考真题（答案详解）' },
    { id: 'builtin-zk-2025-chengdu', folder: 'zk', code: '0101-06', builtin: true,
      name: '2025成都中考生物真题及答案解析.pdf', type: 'pdf', size: 7309733, pages: 9,
      url: 'assets/papers/library/0101-06.pdf', note: 'IMA 知识库 · 成都中考真题（答案解析）' },

    { id: 'builtin-hunan-2026-mock', folder: 'mn', code: '0102-01', builtin: true,
      name: '2026湖南省初中学业水平考试生物学模拟试卷（终稿）.pdf', type: 'pdf', size: 398438, pages: 8,
      url: 'assets/papers/2026湖南省初中学业水平考试生物学模拟试卷（终稿）.pdf',
      note: '2026 湖南学考模拟 · 命题终稿（原已上架）' },
    { id: 'builtin-hunan-2025-teacher-7bio', folder: 'zl', code: '0103-01', builtin: true,
      name: '2025年下学期教师教育质量监测试题卷（乡镇）七年级生物.pdf', type: 'pdf', size: 4336856, pages: 2,
      url: 'assets/papers/2025年下学期教师教育质量监测试题卷（乡镇）七年级生物.pdf',
      note: '七年级生物 · 2025 下学期质量监测（原已上架）' },

    { id: 'builtin-mt-2026-xibiao', folder: 'mt', code: '0104-01', builtin: true,
      name: '2026年湖南省初中学业水平考试生物学模拟试卷设计细目表.pdf', type: 'pdf', size: 139052, pages: 4,
      url: 'assets/papers/library/0104-01.pdf', note: '2026 湖南学考模拟 · 命题多维度细目表' },
    { id: 'builtin-mt-2026-answers', folder: 'mt', code: '0104-02', builtin: true,
      name: '参考答案及评分标准.pdf', type: 'pdf', size: 97990, pages: 2,
      url: 'assets/papers/library/0104-02.pdf', note: '2026 湖南学考模拟卷 · 参考答案及评分标准' },

    { id: 'builtin-jx-8a-design', folder: 'jx', code: '0201-01', builtin: true,
      name: '人教版《生物学》八年级上册教学设计.docx', type: 'docx', size: 51493,
      url: 'assets/papers/library/0201-01.docx', note: 'IMA 知识库 · 人教版八上教学设计' },
    { id: 'builtin-jx-8a-plan', folder: 'jx', code: '0201-02', builtin: true,
      name: '2026年八年级生物上册学期教学计划.docx', type: 'docx', size: 40987,
      url: 'assets/papers/library/0201-02.docx', note: 'IMA 知识库 · 2026 八上教学计划' }
  ]
};
