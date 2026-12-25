# 生命经纬 · 每日命题素材工作流

每天 08:30（Asia/Shanghai）由定时任务 `schedule-c89b6c65-a73c-4db4-9e63-c2257997dcb5` 触发，产出一篇可溯源、配图、经审核智能体复核的 Word 命题素材，上架到考试中心「04 每日命题素材 → 0401 命题素材日报」。

## 目录
- `build_daily.py`：纯标准库 OOXML .docx 生成器（无第三方依赖），输入 `spec-YYYY-MM-DD.json`，输出 `../assets/papers/daily/YYYY-MM-DD.docx`。
- `audit.py`：链接可用性 + 图片合法性 + 本地图与原文 CDN SHA-256 一致性核验，输出 `audit-YYYY-MM-DD.json`。
- `spec-YYYY-MM-DD.json`：当日素材结构化数据（来源、正文、配图、命题转化、审核记录）。
- `audit-YYYY-MM-DD.json`：审核智能体 `source-auditor` 的核验记录。
- `../assets/papers/daily/images/`：配图原件（保留原文 CDN 直链于 spec 的 `source_url`）。

## 选题维度（每篇综合考量）
湖南省中考命题 / 全国高考命题 / 历年中高考真题参照 / 时政科技热点 / 湖南地方特色 / 前沿科学发现 / 跨学科（语文·历史·地理·物理·化学·体育等）/ 国内外专业期刊论文。

## 权威信息源（仅采用可溯源链接）
国内：科普中国、中国科学院、新华社、教育部、中国科学/科学通报、湖南日报等。
国外：Europe PMC（EMBL-EBI）、PubMed、DOI 永久链接、Nature/Science/Cell 系列、Frontiers、ScienceDaily 等。

## 硬性规范（审核智能体把关）
1. 每条信息源标注机构、标题、发布日期、原始 URL；链接必须 HTTP 200 且内容相符。
2. 每幅配图标注来源链接 `source_url`，本地 SHA-256 必须与原文 CDN 一致；扩展名与实际格式一致；≥400×250 且可解码。
3. 未经页面佐证的机构署名（如「新华社发」「科技日报」）不得写入；页面未标日期时如实注明。
4. 不得预填「审核通过」与审核时间；审核通过后再写入 exam-data.js 并发布。
5. 改 `exam-data.js` 必须同步把 `world.html` 中 `exam-data.js?v=` 版本号 +1（SW 缓存）。
