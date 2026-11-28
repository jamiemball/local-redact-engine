# Builds the golden-file fixtures for the format readers. All people, firms and numbers are invented.
# The .docx is written as raw XML so it can carry footnotes, comments, a deleted tracked change and an image;
# the others use the usual libraries. Run: .venv/bin/python app/test/fixtures/make-fixtures.py
import io, os, zipfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter
D = os.path.dirname(os.path.abspath(__file__))
PNG = io.BytesIO(); Image.new('RGB', (4, 4), 'red').save(PNG, 'PNG'); PNG = PNG.getvalue()
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
def p(text, style=None): return f'<w:p>{f"<w:pPr><w:pStyle w:val=\"{style}\"/></w:pPr>" if style else ""}<w:r><w:t xml:space="preserve">{text}</w:t></w:r></w:p>'
def cell(t): return f'<w:tc><w:p><w:r><w:t>{t}</w:t></w:r></w:p></w:tc>'
document = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document {W}><w:body>
{p("Disciplinary hearing outcome", "Heading1")}
<w:p><w:r><w:t xml:space="preserve">Dear Ms Harriet Okonjo, the panel met on 4 March.</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r></w:p>
<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>Your manager Dominic Ashworth attended.</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r><w:del w:id="9" w:author="X"><w:r><w:delText>DELETED-SECRET-TEXT</w:delText></w:r></w:del><w:ins w:id="10" w:author="X"><w:r><w:t xml:space="preserve"> The outcome is a written warning.</w:t></w:r></w:ins></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Bring your union representative.</w:t></w:r></w:p>
<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:docPr id="1" name="Photo of Harriet Okonjo" descr="ALT-TEXT-SHOULD-NOT-APPEAR"/></wp:inline></w:drawing></w:r></w:p>
<w:tbl><w:tr>{cell("Employee Name")}{cell("NI number")}</w:tr><w:tr>{cell("Harriet Okonjo")}{cell("QQ 12 34 56 C")}</w:tr></w:tbl>
<w:p><w:r><w:t xml:space="preserve">Field: </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>HYPERLINK "http://field-code.example"</w:instrText></w:r><w:r><w:t>link text</w:t></w:r></w:p>
</w:body></w:document>'''
header = f'<w:hdr {W}>{p("Calloway &amp; Pike LLP - Confidential")}</w:hdr>'
footer = f'<w:ftr {W}>{p("Call 020 7946 0321")}</w:ftr>'
footnotes = f'''<w:footnotes {W}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>
<w:footnote w:id="1">{p("Contact harriet.okonjo@example.co.uk for the minutes.")}</w:footnote></w:footnotes>'''
comments = f'<w:comments {W}><w:comment w:id="0" w:author="Reviewer">{p("COMMENT-SHOULD-NOT-APPEAR")}</w:comment></w:comments>'
types = '''<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'''
rels = '''<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'''
with zipfile.ZipFile(f'{D}/memo.docx', 'w', zipfile.ZIP_DEFLATED) as z:
    for n, c in [('[Content_Types].xml', types), ('_rels/.rels', rels), ('word/document.xml', document), ('word/header1.xml', header), ('word/footer1.xml', footer),
                 ('word/footnotes.xml', footnotes), ('word/comments.xml', comments), ('docProps/core.xml', '<cp:coreProperties xmlns:cp="x"><dc:creator xmlns:dc="y">AUTHOR-SHOULD-NOT-APPEAR</dc:creator></cp:coreProperties>')]:
        z.writestr(n, c)
    z.writestr('word/media/image1.png', PNG)

import openpyxl
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Staff'
ws.append(['Employee Name', 'NI Number', 'Start date', 'Notes'])
ws.append(['Priya Raman', 'AB 12 34 56 C', '2024-01-08', 'Hybrid'])
ws.append(['Tomasz Wiśniewski', 'CE 98 76 54 A', '2023-06-19', 'Hidden row follows'])
ws.append(['Hidden Rowperson', 'JG 11 22 33 B', '2022-02-01', '']); ws.row_dimensions[4].hidden = True
ws['E1'] = 'Total'; ws['E2'] = '=1+1'
h = wb.create_sheet('Payroll'); h.sheet_state = 'hidden'
h.append(['Account', 'Sort code']); h.append(['41234567', '20-45-67'])
wb.save(f'{D}/staff.xlsx')

from pptx import Presentation
from pptx.util import Inches
pr = Presentation(); s = pr.slides.add_slide(pr.slide_layouts[1])
s.shapes.title.text = 'Project Kestrel: board update'; s.placeholders[1].text = 'Acquisition of Halcyon Robotics Ltd\nLead: Maeve Sullivan'
s.notes_slide.notes_text_frame.text = 'Do not share: Maeve prefers 07700 900123.'
s2 = pr.slides.add_slide(pr.slide_layouts[5]); s2.shapes.title.text = 'Team'
t = s2.shapes.add_table(2, 2, Inches(1), Inches(2), Inches(6), Inches(1)).table
t.cell(0, 0).text = 'Name'; t.cell(0, 1).text = 'Email'; t.cell(1, 0).text = 'Jonas Becker'; t.cell(1, 1).text = 'jonas.becker@halcyon-robotics.com'
s2.shapes.add_picture(io.BytesIO(PNG), Inches(1), Inches(4))
pr.save(f'{D}/board.pptx')

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
c = canvas.Canvas(f'{D}/letter.pdf', pagesize=A4); c.setAuthor('AUTHOR-SHOULD-NOT-APPEAR')
y = 780
for line in ['Brookfield Lettings', 'Tenant reference for Mr Oluwaseun Adeyemi', 'Current address: 22 Larch Close, Leeds LS6 2QW', 'NI number: JT 41 52 63 D', 'He paid rent on time throughout his tenancy.']:
    c.drawString(72, y, line); y -= 20
c.showPage(); c.drawString(72, 780, 'Page two: contact lettings@brookfield-lettings.co.uk'); c.save()

def scan(lines, path, dpi=150, blur=0.0):
    w, h = int(8.27 * dpi), int(11.69 * dpi)
    im = Image.new('L', (w, h), 255); d = ImageDraw.Draw(im)
    try: font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', int(dpi * 0.16))
    except OSError: font = ImageFont.load_default()
    y = int(dpi)
    for l in lines: d.text((int(dpi), y), l, fill=0, font=font); y += int(dpi * 0.3)
    if blur: im = im.filter(ImageFilter.GaussianBlur(blur))
    if path.endswith('.png'): im.save(path)
    else: im.convert('RGB').save(path, 'PDF', resolution=dpi)
LETTER = ['Northgate Medical Practice', 'Patient: Eleanor Whitcombe', 'NHS number: 943 476 5919', 'Date of birth: 14/02/1979',
          'Eleanor attended with chest pain and was referred', 'to cardiology. Contact: 0161 496 0820.']
scan(LETTER, f'{D}/scan.pdf'); scan(LETTER, f'{D}/scan.png')
scan(LETTER, f'{D}/poor-scan.pdf', dpi=70, blur=1.6)
open(f'{D}/clients.csv', 'w').write('Client name,Account number,Postcode\nMarta Kowalczyk,00412345,M20 6RT\n"Hughes, Gareth",00098765,CF10 1EP\n')
open(f'{D}/notes.md', 'w').write('# Call notes\n\nSpoke to **Fiona Gallagher** at Arden Vale Capital.\n\n```\napi_key = "sk-live-4f9a8b7c6d5e4f3a2b1c"\n```\n')
print('fixtures written to', D)
