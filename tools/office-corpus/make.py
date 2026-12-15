# Makes the Office test set in tests/fixtures/office-corpus/: Word, Excel and PowerPoint files with the features
# PDFBrick must keep when it saves a file back (headers, footnotes, comments, tracked changes, sections, merged cells,
# conditional formatting, validation, tables, charts, shared formulas, macros…). Every file is made here, from
# nothing: no customer documents. Run from the repository root:  python3 tools/office-corpus/make.py
# Needs: pip install python-docx openpyxl python-pptx pillow
import io, os, re, zipfile
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.section import WD_ORIENT
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Border, Side, Alignment
from openpyxl.formatting.rule import ColorScaleRule, CellIsRule, DataBarRule
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.chart import BarChart, Reference
from openpyxl.comments import Comment
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.util import Inches as PI
from PIL import Image

OUT = os.path.join('tests', 'fixtures', 'office-corpus')
os.makedirs(OUT, exist_ok=True)
FIXED = (2026, 1, 1, 0, 0, 0)

def png(w=120, h=80, color=(166, 50, 31)):
    b = io.BytesIO(); Image.new('RGB', (w, h), color).save(b, 'PNG'); b.seek(0); return b

def patch(path, edits):
    """Rewrites parts of a saved package: edits maps a part name to a function of its text (None adds nothing).
    Entries are written in a fixed order with a fixed date, so the same script makes the same bytes."""
    with zipfile.ZipFile(path) as z: parts = {n: z.read(n) for n in z.namelist()}
    for name, fn in edits.items():
        old = parts[name].decode('utf-8') if name in parts else None
        new = fn(old)
        if new is None: parts.pop(name, None)
        else: parts[name] = new.encode('utf-8') if isinstance(new, str) else new
    write(path, parts)

def write(path, parts):
    order = ['[Content_Types].xml', '_rels/.rels'] + sorted(n for n in parts if n not in ('[Content_Types].xml', '_rels/.rels'))
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in order:
            if n in parts:
                i = zipfile.ZipInfo(n, FIXED); i.compress_type = zipfile.ZIP_DEFLATED; z.writestr(i, parts[n])

def again(path):
    """Saved once more through write(), so every file in the set has fixed dates and order."""
    patch(path, {})

def content_type(ct, part, kind):
    return ct.replace('</Types>', f'<Override PartName="/{part}" ContentType="{kind}"/></Types>')

def add_rel(rels, rid, typ, target):
    return rels.replace('</Relationships>', f'<Relationship Id="{rid}" Type="{typ}" Target="{target}"/></Relationships>')

W = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
# ================================================================ Word
def word_letter():
    d = Document()
    d.add_paragraph('Sam Lee'); d.add_paragraph('12 Main Street, Ottawa')
    d.add_paragraph('Dear Ms. Rahman,')
    d.add_paragraph('Thank you for your letter of 3 November. Please find the signed form enclosed.')
    d.add_paragraph('Yours sincerely,'); d.add_paragraph('Sam Lee')
    p = os.path.join(OUT, 'letter.docx'); d.save(p); again(p)

def word_report():
    d = Document()
    s = d.sections[0]
    s.header.paragraphs[0].text = 'Annual report 2026'
    f = s.footer.paragraphs[0]
    r = f.add_run()
    # a PAGE field in the footer
    r._r.append(r._r.makeelement('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}fldSimple', {'{http://schemas.openxmlformats.org/wordprocessingml/2006/main}instr': 'PAGE'}))
    d.add_heading('Summary', 1)
    d.add_paragraph('Sales rose in every quarter.FOOTNOTE_HERE')
    d.add_heading('Results', 1)
    t = d.add_table(rows=3, cols=3); t.style = 'Table Grid'
    for i, row in enumerate([('Quarter', 'Sales', 'Change'), ('Q1', '120', '+4%'), ('Q2', '140', '+17%')]):
        for j, v in enumerate(row): t.cell(i, j).text = v
    d.add_paragraph('Item one', style='List Bullet'); d.add_paragraph('Item two', style='List Bullet')
    p = os.path.join(OUT, 'report-headers-footnotes.docx'); d.save(p)
    WNS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    notes = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes {WNS}>'
             '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>'
             '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'
             '<w:footnote w:id="1"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> Figures are unaudited.</w:t></w:r></w:p></w:footnote></w:footnotes>')
    patch(p, {
        'word/footnotes.xml': lambda _: notes,
        'word/_rels/document.xml.rels': lambda r: add_rel(r, 'rIdFn', f'{W}/footnotes', 'footnotes.xml'),
        '[Content_Types].xml': lambda c: content_type(c, 'word/footnotes.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml'),
        'word/document.xml': lambda x: x.replace('quarter.FOOTNOTE_HERE</w:t></w:r>', 'quarter.</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r>'),
    })

def word_comments():
    d = Document()
    p1 = d.add_paragraph('The budget needs a second look before Friday.')
    d.add_paragraph('Everything else is ready.')
    d.add_comment(p1.runs, text='Which lines?', author='Sam Lee', initials='SL')
    p = os.path.join(OUT, 'comments.docx'); d.save(p); again(p)

def word_tracked():
    d = Document()
    d.add_paragraph('The meeting is on MARK.')
    p = os.path.join(OUT, 'tracked-changes.docx'); d.save(p)
    change = ('</w:t></w:r><w:del w:id="1" w:author="Sam Lee" w:date="2026-11-01T10:00:00Z"><w:r><w:delText>Monday</w:delText></w:r></w:del>'
              '<w:ins w:id="2" w:author="Sam Lee" w:date="2026-11-01T10:00:00Z"><w:r><w:t>Tuesday</w:t></w:r></w:ins><w:r><w:t>.')
    patch(p, {'word/document.xml': lambda x: x.replace('on MARK.', 'on ' + change)})

def word_sections():
    d = Document()
    d.add_paragraph('Portrait page.')
    s = d.add_section(); s.orientation = WD_ORIENT.LANDSCAPE; s.page_width, s.page_height = s.page_height, s.page_width
    d.add_paragraph('Landscape page with a wide table.')
    p = os.path.join(OUT, 'sections-landscape.docx'); d.save(p); again(p)

def word_pictures():
    d = Document()
    d.add_paragraph('A picture:'); d.add_picture(png(), width=Inches(2))
    d.add_paragraph('After the picture.')
    p = os.path.join(OUT, 'pictures.docx'); d.save(p); again(p)

# ================================================================ Excel
def thin():
    s = Side(style='thin', color='999999'); return Border(left=s, right=s, top=s, bottom=s)

def excel_budget():
    wb = Workbook(); ws = wb.active; ws.title = 'Budget'
    ws.append(['Item', 'Jan', 'Feb', 'Mar', 'Total'])
    for i, (n, a, b, c) in enumerate([('Rent', 1200, 1200, 1200), ('Food', 450, 480, 430), ('Travel', 120, 0, 300)], start=2):
        ws.append([n, a, b, c, f'=SUM(B{i}:D{i})'])
    ws.append(['Total', '=SUM(B2:B4)', '=SUM(C2:C4)', '=SUM(D2:D4)', '=SUM(E2:E4)'])
    for c in ws[1]: c.font = Font(bold=True); c.fill = PatternFill('solid', fgColor='F6E9E4'); c.border = thin()
    for row in ws.iter_rows(min_row=2, max_row=5, min_col=2, max_col=5):
        for c in row: c.number_format = '#,##0.00'; c.border = thin()
    ws.column_dimensions['A'].width = 18; ws.freeze_panes = 'B2'
    p = os.path.join(OUT, 'budget.xlsx'); wb.save(p); again(p)

def excel_merged():
    wb = Workbook(); ws = wb.active; ws.title = 'Form'
    ws['A1'] = 'Expense claim'; ws.merge_cells('A1:D1'); ws['A1'].font = Font(size=14, bold=True); ws['A1'].alignment = Alignment(horizontal='center')
    ws['A3'] = 'Name'; ws['B3'] = 'Sam Lee'; ws.merge_cells('B3:D3')
    ws['A4'] = 'Date'; ws['B4'] = '2026-11-03'
    for r in range(3, 5):
        for c in range(1, 5): ws.cell(r, c).border = thin()
    p = os.path.join(OUT, 'merged-form.xlsx'); wb.save(p); again(p)

def excel_rules():
    wb = Workbook(); ws = wb.active; ws.title = 'Scores'
    ws.append(['Name', 'Score', 'Grade'])
    for n, s, g in [('Ana', 91, 'A'), ('Ben', 74, 'B'), ('Cy', 58, 'C'), ('Di', 83, 'B')]: ws.append([n, s, g])
    ws.conditional_formatting.add('B2:B5', ColorScaleRule(start_type='min', start_color='F8696B', end_type='max', end_color='63BE7B'))
    ws.conditional_formatting.add('B2:B5', CellIsRule(operator='lessThan', formula=['60'], font=Font(bold=True, color='9C0006')))
    ws.conditional_formatting.add('B2:B5', DataBarRule(start_type='min', end_type='max', color='638EC6'))
    dv = DataValidation(type='list', formula1='"A,B,C,D"', allow_blank=True); ws.add_data_validation(dv); dv.add('C2:C5')
    dv2 = DataValidation(type='whole', operator='between', formula1='0', formula2='100'); ws.add_data_validation(dv2); dv2.add('B2:B5')
    p = os.path.join(OUT, 'conditional-validation.xlsx'); wb.save(p); again(p)

def excel_table_chart():
    wb = Workbook(); ws = wb.active; ws.title = 'Sales'
    ws.append(['Month', 'North', 'South'])
    for m, a, b in [('Jan', 10, 12), ('Feb', 14, 9), ('Mar', 18, 15)]: ws.append([m, a, b])
    tab = Table(displayName='SalesTable', ref='A1:C4'); tab.tableStyleInfo = TableStyleInfo(name='TableStyleMedium9', showRowStripes=True); ws.add_table(tab)
    ch = BarChart(); ch.title = 'Sales'; ch.add_data(Reference(ws, min_col=2, min_row=1, max_col=3, max_row=4), titles_from_data=True)
    ch.set_categories(Reference(ws, min_col=1, min_row=2, max_row=4)); ws.add_chart(ch, 'E2')
    p = os.path.join(OUT, 'table-chart.xlsx'); wb.save(p); again(p)

def excel_comments():
    wb = Workbook(); ws = wb.active; ws.title = 'Notes'
    ws['A1'] = 'Total'; ws['B1'] = 1234
    ws['B1'].comment = Comment('Checked against the bank statement.', 'Sam Lee')
    p = os.path.join(OUT, 'cell-comments.xlsx'); wb.save(p); again(p)

def excel_shared_calcchain():
    """Shared formulas (as Excel writes a filled-down column) and a calculation chain: both make Excel ask to repair
    a file when edited carelessly."""
    wb = Workbook(); ws = wb.active; ws.title = 'Data'
    ws.append(['A', 'B', 'Sum'])
    for i in range(2, 7): ws.append([i, i * 2, f'=A{i}+B{i}'])
    p = os.path.join(OUT, 'shared-formulas.xlsx'); wb.save(p)
    def shared(x):
        x = x.replace('<f>A2+B2</f>', '<f t="shared" ref="C2:C6" si="0">A2+B2</f>')
        for i in range(3, 7): x = x.replace(f'<f>A{i}+B{i}</f>', '<f t="shared" si="0"/>')
        return x
    chain = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><calcChain xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + ''.join(f'<c r="C{i}" i="1"/>' for i in range(2, 7)) + '</calcChain>'
    patch(p, {
        'xl/worksheets/sheet1.xml': shared,
        'xl/calcChain.xml': lambda _: chain,
        'xl/_rels/workbook.xml.rels': lambda r: add_rel(r, 'rIdCc', f'{W}/calcChain', 'calcChain.xml'),
        '[Content_Types].xml': lambda c: content_type(c, 'xl/calcChain.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml'),
    })

def excel_macros():
    """A macro workbook: the macros are a binary part PDFBrick keeps and never runs."""
    wb = Workbook(); ws = wb.active; ws.title = 'Sheet1'; ws['A1'] = 'Has macros'
    p = os.path.join(OUT, 'macros.xlsm'); wb.save(p)
    patch(p, {
        'xl/vbaProject.bin': lambda _: b'\xd0\xcf\x11\xe0' + b'PDFBrick test: not a real macro project' + bytes(64),
        'xl/_rels/workbook.xml.rels': lambda r: add_rel(r, 'rIdVba', 'http://schemas.microsoft.com/office/2006/relationships/vbaProject', 'vbaProject.bin'),
        '[Content_Types].xml': lambda c: content_type(c, 'xl/vbaProject.bin', 'application/vnd.ms-office.vbaProject').replace(
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'application/vnd.ms-excel.sheet.macroEnabled.main+xml'),
    })

def excel_two_sheets():
    wb = Workbook(); a = wb.active; a.title = 'Inputs'; a['A1'] = 'Rate'; a['B1'] = 0.05
    b = wb.create_sheet('Result'); b['A1'] = 'Interest on 1000'; b['B1'] = '=1000*Inputs!B1'
    p = os.path.join(OUT, 'two-sheets.xlsx'); wb.save(p); again(p)

# ================================================================ PowerPoint
def ppt_deck():
    pr = Presentation()
    s = pr.slides.add_slide(pr.slide_layouts[0]); s.shapes.title.text = 'Quarterly review'; s.placeholders[1].text = 'December 2026'
    s = pr.slides.add_slide(pr.slide_layouts[1]); s.shapes.title.text = 'Highlights'; s.placeholders[1].text = 'Sales up 17%\nTwo new customers'
    s.notes_slide.notes_text_frame.text = 'Mention the new office.'
    p = os.path.join(OUT, 'deck.pptx'); pr.save(p); again(p)

def ppt_chart():
    pr = Presentation()
    s = pr.slides.add_slide(pr.slide_layouts[5]); s.shapes.title.text = 'Sales'
    cd = CategoryChartData(); cd.categories = ['Q1', 'Q2', 'Q3']; cd.add_series('Sales', (120, 140, 160))
    s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, PI(1), PI(1.5), PI(6), PI(4), cd)
    p = os.path.join(OUT, 'chart-deck.pptx'); pr.save(p); again(p)

for f in [word_letter, word_report, word_comments, word_tracked, word_sections, word_pictures,
          excel_budget, excel_merged, excel_rules, excel_table_chart, excel_comments, excel_shared_calcchain, excel_macros, excel_two_sheets,
          ppt_deck, ppt_chart]:
    f()
print(len(os.listdir(OUT)), 'files in', OUT)
