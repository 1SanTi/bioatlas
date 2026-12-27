#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生命经纬 · 每日命题素材 Word 生成器（纯标准库，无第三方依赖）
用法: python3 build_daily.py spec-YYYY-MM-DD.json
输出: ../assets/papers/daily/YYYY-MM-DD.docx

v2 修订（2026-12-26）：
1. 修复图片嵌入：<w:drawing> 必须包在 <w:r> 运行块内，否则 Word/WPS 与站内
   docx 预览器（shelf.js 只遍历 w:p 下的 w:r）都会忽略图片——这是"文档没有图片"的根因。
2. 修复 pPr / rPr 子元素顺序，符合 OOXML schema；超链接 rId 与图片 rId 统一由分配器生成，杜绝冲突。
3. 支持更丰富的命题字段：导语、关键词、材料框、解析、评分标准、难度、命题蓝图、
   历年真题参照表、跨学科拓展表、章节内表格等。
"""
import json, os, sys, zipfile, html, subprocess, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = os.path.join(ROOT, 'assets', 'papers', 'daily')
os.makedirs(OUTDIR, exist_ok=True)

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'


def esc(s):
    return html.escape(str(s or ''), quote=True)


def t_run(text, bold=False, size=None, color=None, italic=False):
    # rPr 子元素顺序：b, i, color, sz, szCs
    rpr = []
    if bold:
        rpr.append('<w:b/><w:bCs/>')
    if italic:
        rpr.append('<w:i/><w:iCs/>')
    if color:
        rpr.append('<w:color w:val="%s"/>' % color)
    if size:
        rpr.append('<w:sz w:val="%d"/><w:szCs w:val="%d"/>' % (size * 2, size * 2))
    rpr = '<w:rPr>%s</w:rPr>' % ''.join(rpr) if rpr else ''
    return '<w:r>%s<w:t xml:space="preserve">%s</w:t></w:r>' % (rpr, esc(text))


def para(runs, style=None, align=None, space_after=120, indent=None, shading=None,
         first_line=None, keep_next=False, border_left=None):
    # pPr 子元素顺序：pStyle, keepNext, pBdr, shd, spacing, ind, jc
    ppr = []
    if style:
        ppr.append('<w:pStyle w:val="%s"/>' % style)
    if keep_next:
        ppr.append('<w:keepNext/>')
    if border_left:
        ppr.append('<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="%s"/></w:pBdr>' % border_left)
    if shading:
        ppr.append('<w:shd w:val="clear" w:color="auto" w:fill="%s"/>' % shading)
    ppr.append('<w:spacing w:after="%d" w:line="320" w:lineRule="auto"/>' % space_after)
    ind = []
    if indent:
        ind.append('w:left="%d"' % indent)
    if first_line:
        ind.append('w:firstLine="%d"' % first_line)
    if ind:
        ppr.append('<w:ind %s/>' % ' '.join(ind))
    if align:
        ppr.append('<w:jc w:val="%s"/>' % align)
    return '<w:p><w:pPr>%s</w:pPr>%s</w:p>' % (''.join(ppr), ''.join(runs))


def hyperlink(url, text, rmap, alloc):
    rid = rmap.get(url)
    if not rid:
        rid = alloc()
        rmap[url] = rid
    return '<w:hyperlink r:id="%s">%s</w:hyperlink>' % (rid, t_run(text, color='0F7A37', size=9))


def table(rows, widths=None, rmap=None, alloc=None, header=True, font_size=9):
    if widths is None:
        widths = [int(9000 / max(1, len(rows[0])))] * len(rows[0])
    out = ['<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>'
           '<w:tblBorders><w:top w:val="single" w:sz="6" w:color="C6E4D1"/>'
           '<w:bottom w:val="single" w:sz="6" w:color="C6E4D1"/>'
           '<w:left w:val="single" w:sz="4" w:color="D9E9DF"/>'
           '<w:right w:val="single" w:sz="4" w:color="D9E9DF"/>'
           '<w:insideH w:val="single" w:sz="4" w:color="D9E9DF"/>'
           '<w:insideV w:val="single" w:sz="4" w:color="D9E9DF"/></w:tblBorders>'
           '<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="110" w:type="dxa"/>'
           '<w:bottom w:w="80" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr>']
    out.append('<w:tblGrid>%s</w:tblGrid>' % ''.join('<w:gridCol w:w="%d"/>' % w for w in widths))
    for ri, row in enumerate(rows):
        cells = []
        for ci, cell in enumerate(row):
            is_h = header and ri == 0
            shd = '<w:shd w:val="clear" w:fill="E8F5EC"/>' if is_h else ''
            lines = str(cell).split('\n')
            runs = []
            for li, ln in enumerate(lines):
                if li:
                    runs.append('<w:br/>')
                if rmap is not None and alloc is not None and (ln.startswith('http://') or ln.startswith('https://')):
                    m = re.search(r'EXT_ID:(\d+)', ln)
                    if m:
                        disp = 'Europe PMC · PMID ' + m.group(1)
                    else:
                        disp = ln[:72] + ('…' if len(ln) > 72 else '')
                    runs.append(hyperlink(ln, disp, rmap, alloc))
                else:
                    runs.append(t_run(ln, bold=is_h, size=font_size, color='1D5B3B' if is_h else None))
            cells.append('<w:tc><w:tcPr><w:tcW w:w="%d" w:type="dxa"/>%s</w:tcPr>'
                         '<w:p><w:pPr><w:spacing w:after="0" w:line="260" w:lineRule="auto"/></w:pPr>%s</w:p></w:tc>'
                         % (widths[ci] if ci < len(widths) else widths[-1], shd, ''.join(runs)))
        trpr = '<w:trPr><w:tblHeader/></w:trPr>' if (header and ri == 0) else ''
        out.append('<w:tr>%s%s</w:tr>' % (trpr, ''.join(cells)))
    out.append('</w:tbl>')
    return ''.join(out)


def image_block(local_path, rid, doc_id, caption, width_cm=14.5):
    ident = subprocess.run(['magick', 'identify', '-format', '%w %h', local_path],
                           capture_output=True, text=True)
    w, h = [int(x) for x in ident.stdout.strip().split()]
    cx = int(width_cm * 360000)
    cy = int(cx * h / w)
    drawing = (
      '<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
      '<wp:extent cx="%d" cy="%d"/><wp:docPr id="%d" name="图片 %d" descr="%s"/>'
      '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="%s" noChangeAspect="1"/></wp:cNvGraphicFramePr>'
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
      '<pic:pic><pic:nvPicPr><pic:cNvPr id="%d" name="image%d"/><pic:cNvPicPr/></pic:nvPicPr>'
      '<pic:blipFill><a:blip r:embed="%s"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%d" cy="%d"/></a:xfrm>'
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
      '</a:graphicData></a:graphic></wp:inline></w:drawing>'
    ) % (cx, cy, doc_id, doc_id, esc(caption[:120]), A, doc_id, doc_id, rid, cx, cy)
    # 关键修复：w:drawing 必须位于 w:r 内
    return [para(['<w:r>%s</w:r>' % drawing], align='center', space_after=40, keep_next=True),
            para([t_run('图 ' + caption, size=9, color='6F6A5D')], align='center', space_after=180)]


def bullet(text, bold_prefix=None):
    runs = [t_run('•  ', bold=True, color='16A34A')]
    if bold_prefix:
        runs.append(t_run(bold_prefix, bold=True, size=10.5))
    runs.append(t_run(text, size=10.5))
    return para(runs, space_after=80, indent=220)


def material_box(text):
    return para([t_run('【材料】', bold=True, size=10, color='0F7A37'), t_run(text, size=10)],
                space_after=90, shading='F1F8F3', border_left='16A34A', indent=120)


def stem_blocks(text):
    """Split question stem into paragraphs and Markdown pipe tables."""
    blocks = []
    lines = str(text).split('\n')
    buf = []

    def flush():
        if buf:
            blocks.append(('p', '\n'.join(buf)))
            del buf[:]

    i = 0
    while i < len(lines):
        ln = lines[i].strip()
        if ln.startswith('|') and ln.endswith('|') and len(ln) > 1:
            flush()
            rows = []
            while i < len(lines):
                raw = lines[i].strip()
                if not (raw.startswith('|') and raw.endswith('|') and len(raw) > 1):
                    break
                cells = [c.strip() for c in raw.strip('|').split('|')]
                if all(set(c) <= set('-: ') for c in cells) and any('-' in c for c in cells):
                    i += 1
                    continue
                rows.append(cells)
                i += 1
            if rows:
                blocks.append(('table', rows))
        else:
            buf.append(lines[i])
            i += 1
    flush()
    return blocks


def build(spec):
    date = spec['date']
    rmap = {}       # url -> rid (hyperlinks)
    imap = {}       # local file -> rid (images)
    used_rids = {'rId1'}
    rels = ['<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>']

    def alloc_rid():
        i = 2
        while ('rId%d' % i) in used_rids:
            i += 1
        rid = 'rId%d' % i
        used_rids.add(rid)
        return rid

    doc_id = [100]
    def next_doc_id():
        doc_id[0] += 1
        return doc_id[0]

    body = []
    # 封面标题
    body.append(para([t_run('生命经纬 · 每日命题素材', bold=True, size=11, color='0F7A37')], space_after=80))
    body.append(para([t_run(spec['title'], bold=True, size=22, color='101C14')], space_after=80))
    body.append(para([t_run(spec['subtitle'], size=11, color='5C7667')], space_after=180))
    body.append(table([
        ['日期', date, '编研', '生命经纬命题素材智能体'],
        ['命题导向', spec['orientation'], '适用学段', spec['stage']],
        ['课标对接', spec['curriculum'], '素材维度', spec['dimensions']],
        ['审核状态', spec.get('audit', '待审核'), '文件编号', spec.get('code', '0401-01')],
    ], [1400, 3100, 1400, 3100], header=False))
    body.append(para([t_run('')], space_after=60))

    # 导语与关键词
    if spec.get('lead'):
        body.append(para([t_run('【导语】', bold=True, size=10.5, color='0F7A37'), t_run(spec['lead'], size=10.5)],
                         space_after=80, shading='F1F8F3', border_left='16A34A', indent=120))
    if spec.get('keywords'):
        body.append(para([t_run('关键词：', bold=True, size=10, color='1D5B3B'),
                          t_run(' / '.join(spec['keywords']), size=10, color='3F5C4B')], space_after=140))

    body.append(para([t_run('一、素材来源与权威溯源', bold=True, size=14, color='0F7A37')], style='Heading1', space_after=100))
    body.append(para([t_run('以下所有信息源均已记录原始链接、发布机构与检索日期；文末附审核智能体的链接可用性、图片合规性核验结果。', size=10, color='5C7667')], space_after=100))
    rows = [['序号', '权威机构 / 期刊', '标题', '发布日期', '原始链接']]
    for i, s in enumerate(spec['sources'], 1):
        rows.append([str(i), s['org'], s['title'], s.get('date', '—'), s['url']])
    body.append(table(rows, [550, 1900, 2700, 1200, 2650], rmap, alloc_rid))

    body.append(para([t_run('二、核心素材解读与配图', bold=True, size=14, color='0F7A37')], style='Heading1', space_after=100))
    for sec in spec['sections']:
        body.append(para([t_run(sec['heading'], bold=True, size=12, color='1D5B3B')], style='Heading2', space_after=80))
        for p in sec.get('paragraphs', []):
            if isinstance(p, dict):
                body.append(material_box(p.get('text', '')))
            else:
                body.append(para([t_run(p, size=10.5)], space_after=90))
        for img in sec.get('images', []):
            path = os.path.join(ROOT, img['file'])
            if not os.path.exists(path):
                raise FileNotFoundError(path)
            if path not in imap:
                rid = alloc_rid()
                imap[path] = rid
                rels.append('<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/%s"/>' % (rid, os.path.basename(path)))
            body.extend(image_block(path, imap[path], next_doc_id(), img['caption'], img.get('width_cm', 14.0)))
        for tb in sec.get('tables', []):
            if tb.get('title'):
                body.append(para([t_run(tb['title'], bold=True, size=10, color='1D5B3B')], space_after=50))
            body.append(table(tb['rows'], tb.get('widths'), rmap, alloc_rid, header=tb.get('header', True), font_size=tb.get('font_size', 9)))
            body.append(para([t_run('')], space_after=60))
        for b in sec.get('bullets', []):
            if isinstance(b, dict):
                body.append(bullet(b['text'], b.get('bold')))
            else:
                body.append(bullet(b))

    body.append(para([t_run('三、命题转化示例（含参考答案、解析与评分标准）', bold=True, size=14, color='0F7A37')], style='Heading1', space_after=100))
    for qi, q in enumerate(spec['questions'], 1):
        meta = []
        if q.get('difficulty'):
            meta.append('难度：' + q['difficulty'])
        if q.get('score'):
            meta.append('建议分值：' + q['score'])
        head = '第 %d 题｜%s｜%s' % (qi, q['type'], q['target'])
        body.append(para([t_run(head, bold=True, size=11.5, color='1D5B3B')], style='Heading2', space_after=60))
        if meta:
            body.append(para([t_run('　'.join(meta), size=9, color='7A8F82')], space_after=50))
        if q.get('material'):
            body.append(material_box(q['material']))
        if q.get('stem'):
            for kind, val in stem_blocks(q['stem']):
                if kind == 'p':
                    body.append(para([t_run(val, size=10.5)], space_after=70))
                else:
                    ncol = len(val[0])
                    if ncol == 7:
                        ws = [900, 900, 1800, 1100, 1000, 1000, 2300]
                    elif ncol == 3:
                        ws = [2600, 3200, 3200]
                    else:
                        ws = None
                    body.append(table(val, ws, rmap, alloc_rid, font_size=9))
                    body.append(para([t_run('')], space_after=40))
        for opt in q.get('options', []):
            body.append(para([t_run('    ' + opt, size=10)], space_after=35))
        if q.get('questions'):
            for sub in q['questions']:
                body.append(para([t_run('    ' + sub, size=10)], space_after=40))
        body.append(para([t_run('参考答案：', bold=True, size=10, color='0F7A37'), t_run(q['answer'], size=10)], space_after=55))
        if q.get('analysis'):
            body.append(para([t_run('解析：', bold=True, size=10, color='0F7A37'), t_run(q['analysis'], size=10)], space_after=55))
        if q.get('scoring'):
            body.append(para([t_run('评分标准：', bold=True, size=10, color='0F7A37'), t_run(q['scoring'], size=10)], space_after=55))
        body.append(para([t_run('命题意图与课标对接：', bold=True, size=10, color='0F7A37'), t_run(q['design'], size=10)], space_after=150))

    if spec.get('blueprint'):
        bp = spec['blueprint']
        body.append(para([t_run('四、命题蓝图与多维细目表', bold=True, size=14, color='0F7A37')], style='Heading1', space_after=100))
        if bp.get('note'):
            body.append(para([t_run(bp['note'], size=10, color='5C7667')], space_after=80))
        body.append(table(bp['rows'], bp.get('widths'), rmap, alloc_rid))
        body.append(para([t_run('')], space_after=60))

    ext_title = '五、历年中高考参照与跨学科拓展' if spec.get('blueprint') else '四、历年中高考参照与跨学科拓展'
    body.append(para([t_run(ext_title, bold=True, size=14, color='0F7A37')], style='Heading1', space_after=100))
    for tb in spec.get('past_refs', []):
        if tb.get('title'):
            body.append(para([t_run(tb['title'], bold=True, size=11, color='1D5B3B')], style='Heading2', space_after=60))
        body.append(table(tb['rows'], tb.get('widths'), rmap, alloc_rid))
        body.append(para([t_run('')], space_after=60))
    for tb in spec.get('cross_discipline', []):
        if tb.get('title'):
            body.append(para([t_run(tb['title'], bold=True, size=11, color='1D5B3B')], style='Heading2', space_after=60))
        body.append(table(tb['rows'], tb.get('widths'), rmap, alloc_rid))
        body.append(para([t_run('')], space_after=60))
    for p in spec.get('extension', []):
        if isinstance(p, dict):
            body.append(bullet(p['text'], p.get('bold')))
        else:
            body.append(para([t_run(p, size=10.5)], space_after=90))

    audit_title = '六、审核记录' if spec.get('blueprint') else '五、审核记录'
    body.append(para([t_run(audit_title, bold=True, size=14, color='0F7A37')], style='Heading1', space_after=100))
    arows = [['审核项', '结果', '说明']]
    for r in spec.get('audit_rows', []):
        arows.append(r)
    body.append(table(arows, [1800, 1000, 6200]))
    body.append(para([t_run('审核智能体：source-auditor ｜ 审核记录见文末与 audit-%s.json ｜ 本文档仅供教学命题研究使用，引用内容版权归原作者与发布机构所有。' % date, size=9, color='8AA296')], space_after=60, align='center'))

    for url, rid in rmap.items():
        rels.append('<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="%s" TargetMode="External"/>' % (rid, esc(url)))

    content_types = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="jpeg" ContentType="image/jpeg"/>'
      '<Default Extension="png" ContentType="image/png"/>'
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
      '</Types>']
    root_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
      '</Relationships>')
    styles = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<w:styles xmlns:w="%s">'
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>'
      '<w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="PingFang SC" w:hAnsi="Calibri"/><w:sz w:val="21"/></w:rPr></w:style>'
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/>'
      '<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr></w:style>'
      '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/>'
      '<w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr></w:style>'
      '</w:styles>') % W
    doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<w:document xmlns:w="%s" xmlns:r="%s" xmlns:wp="%s" xmlns:a="%s" xmlns:pic="%s">'
      '<w:body>%s<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/>'
      '</w:sectPr></w:body></w:document>') % (W, R, WP, A, PIC, ''.join(body))
    relxml = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">%s</Relationships>') % ''.join(rels)

    out = os.path.join(OUTDIR, date + '.docx')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', ''.join(content_types))
        z.writestr('_rels/.rels', root_rels)
        z.writestr('word/document.xml', doc)
        z.writestr('word/styles.xml', styles)
        z.writestr('word/_rels/document.xml.rels', relxml)
        for path, rid in imap.items():
            z.write(path, 'word/media/' + os.path.basename(path))
    print('WROTE', out, os.path.getsize(out), 'images=', len(imap), 'links=', len(rmap))
    return out


if __name__ == '__main__':
    spec = json.load(open(sys.argv[1], encoding='utf-8'))
    build(spec)
