# File writers shared by the corpus generators: a document's blocks (('h', text), ('p', text), ('t', rows)) to
# md, txt, docx, xlsx, pptx, pdf or a scanned-looking image PDF. R is the generator's random source (scans vary).
import io, textwrap
from PIL import Image, ImageDraw, ImageFont, ImageFilter

def lines_of(d):
    out = []
    for k, v in d.blocks:
        if k == 't': out += [' | '.join(r) for r in v]
        else: out += textwrap.wrap(v, 88) or ['']
        out.append('')
    return out
def write(d, fmt, path, R):
    if fmt in ('md', 'txt'):
        s = '\n\n'.join(('# ' + v if k == 'h' and fmt == 'md' else v) if k != 't' else '\n'.join('| ' + ' | '.join(r) + ' |' + ('\n|' + ' --- |' * len(r) if i == 0 else '') for i, r in enumerate(v)) for k, v in d.blocks)
        open(path, 'w').write(s)
    elif fmt == 'docx':
        import docx; doc = docx.Document()
        for k, v in d.blocks:
            if k == 'h': doc.add_heading(v, 1)
            elif k == 'p': doc.add_paragraph(v)
            else:
                t = doc.add_table(rows=len(v), cols=len(v[0]))
                for i, r in enumerate(v):
                    for j, c in enumerate(r): t.cell(i, j).text = c
        doc.save(path)
    elif fmt == 'xlsx':
        import openpyxl; wb = openpyxl.Workbook(); ws = wb.active
        for k, v in d.blocks:
            if k == 't':
                for r in v: ws.append(r)
            else: ws.append([v])
        wb.save(path)
    elif fmt == 'pptx':
        from pptx import Presentation; from pptx.util import Inches, Pt; pr = Presentation()
        for k, v in d.blocks:
            s = pr.slides.add_slide(pr.slide_layouts[5]);
            if k == 't':
                s.shapes.title.text = 'Table'; t = s.shapes.add_table(len(v), len(v[0]), Inches(0.5), Inches(1.5), Inches(9), Inches(0.4 * len(v))).table
                for i, r in enumerate(v):
                    for j, c in enumerate(r): t.cell(i, j).text = c
            else:
                s.shapes.title.text = v if k == 'h' else 'Notes'
                if k == 'p': tb = s.shapes.add_textbox(Inches(0.5), Inches(1.5), Inches(9), Inches(4)); tb.text_frame.word_wrap = True; tb.text_frame.text = v
        pr.save(path)
    elif fmt == 'pdf':
        from reportlab.lib.pagesizes import A4; from reportlab.pdfgen import canvas
        c = canvas.Canvas(path, pagesize=A4); y = 800
        for l in lines_of(d):
            c.setFont('Helvetica', 10); c.drawString(50, y, l); y -= 14
            if y < 60: c.showPage(); y = 800
        c.save()
    elif fmt == 'scan':
        dpi = R.choice([150, 150, 200]); w, h = int(8.27 * dpi), int(11.69 * dpi)
        im = Image.new('L', (w, h), 255); dr = ImageDraw.Draw(im); font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', int(dpi * 0.13)); y = int(dpi * 0.8)
        for l in lines_of(d): dr.text((int(dpi * 0.7), y), l, fill=0, font=font); y += int(dpi * 0.2)
        im = im.rotate(R.uniform(-0.6, 0.6), fillcolor=255).filter(ImageFilter.GaussianBlur(0.4))
        buf = io.BytesIO(); im.convert('RGB').save(buf, 'JPEG', quality=70); Image.open(buf).save(path, 'PDF', resolution=dpi)

