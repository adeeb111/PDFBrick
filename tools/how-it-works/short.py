# Ten pilot articles, pictures first. Each: a question, 2–3 drawings with a one-line caption, the steps, one closing
# line. Facts are from the code listed in `src`.
from figs import *
# a redaction mark is black in both themes, as it is on the page
MARK = '#16181D'
PAPER = '#FFFFFF'  # the page itself stays paper-white, so the black mark reads in dark mode too

A = []
def art(id, title, q, figs, step_items, src, note=None, more=None):
    A.append(dict(id=id, title=title, q=q, figs=figs, steps=step_items, src=src, note=note, more=more))

# ---------------------------------------------------------------- Compress
def compress_weight():
    b = page(30, 14, 70, 92) + lines(40, 30, 50, 3) + picture(40, 56, 50, 38)
    b += text(65, 124, 'one page', 11)
    # what weighs what
    b += text(140, 34, 'Words', 12, INK, 'start', 500) + f'<rect x="196" y="24" width="8" height="14" rx="2" fill="{INK2}"/>' + text(212, 35, 'a few KB', 11, INK2, 'start')
    b += text(140, 74, 'Pictures', 12, INK, 'start', 500) + f'<rect x="196" y="64" width="150" height="14" rx="2" fill="{BRICK}"/>'
    b += text(271, 98, 'most of the file', 11, INK2)
    return svg(134, b, 'Words weigh a few kilobytes; pictures are most of the file.')

def compress_levels():
    b = ''
    for i, (name, px, scale) in enumerate([('Light', 4000, 1), ('Recommended', 2200, .55), ('Strong', 1300, .325)]):
        y = 12 + i * 40
        b += text(14, y + 19, name, 12, INK, 'start', 500)
        b += f'<rect x="112" y="{y+6}" width="{170*scale:.0f}" height="16" rx="3" fill="{BRICK}" opacity="{1 - i*.22:.2f}"/>'
        b += text(112 + 170*scale + 8, y + 19, f'{px} px', 11, INK2, 'start')
    return svg(130, b, 'Longest side kept: Light 4000 px, Recommended 2200 px, Strong 1300 px.')

art('compress', 'Compress PDF', 'Why can a 40 MB PDF shrink to 4 MB?',
    [(compress_weight(), 'Words are tiny. Pictures are the weight.'),
     (compress_levels(), 'Pictures are redrawn no bigger than this.')],
    ['Find\npictures', 'Shrink\nto JPEG', 'Keep if\n10% smaller', 'Pack\ntight'],
    ['src/tools/optimize/compress.ts'],
    'Text and fonts are never touched: words stay sharp.')

# ---------------------------------------------------------------- Merge
def merge_stack():
    b = ''
    for k in range(3): b += page(18 + k*6, 14 + k*6, 46, 60)
    b += text(52, 100, 'File A', 12, INK, weight=500)
    for k in range(2): b += page(98 + k*6, 20 + k*6, 46, 60, TINT, BRICK)
    b += text(126, 100, 'File B', 12, INK, weight=500)
    b += arrow(170, 50, 200, 50)
    for k in range(5):
        B = k >= 3
        b += page(214 + k*20, 14 + k*5, 46, 60, TINT if B else CARD, BRICK if B else LINE)
    # a bookmark ribbon travelling with B's pages
    b += f'<path d="M{214+3*20+34} {14+15} v16 l5 -4 l5 4 v-16 z" fill="{BRICK}"/>'
    b += text(282, 112, 'One file, B at the end', 12, INK, weight=500)
    return svg(124, b, 'File B pages are copied to the end of file A, with their bookmark.')

art('merge', 'Merge PDF', 'When two PDFs become one, what moves?',
    [(merge_stack(), 'Pages are copied whole: text stays text.')],
    ['Read\nnext file', 'Copy its\npages', 'Bring\nbookmarks', 'Bring forms\n& labels'],
    ['src/tools/organize/merge.ts', 'src/core/ops.ts'],
    'Each page brings its fonts and pictures, so nothing goes missing.')

# ---------------------------------------------------------------- Split
def split_rules():
    b = ''
    # every N
    for k in range(4): b += page(16 + k*22, 18, 18, 24, TINT if k < 2 else CARD, BRICK if k < 2 else LINE)
    b += f'<path d="M58 12 v36" stroke="{BRICK}" stroke-width="1.6" stroke-dasharray="3 3"/>' + text(54, 66, 'Every few pages', 11, INK, weight=500)
    # size
    b += f'<path d="M150 46 a30 30 0 0 1 60 0" fill="none" stroke="{LINE}" stroke-width="6"/><path d="M150 46 a30 30 0 0 1 48 -24" fill="none" stroke="{BRICK}" stroke-width="6"/>'
    b += f'<path d="M180 46 L196 26" stroke="{INK}" stroke-width="2" stroke-linecap="round"/>' + text(180, 66, 'Under a size', 11, INK, weight=500)
    # blank separator
    b += page(248, 18, 18, 24, TINT, BRICK) + page(272, 18, 18, 24, CARD, INK2) + page(296, 18, 18, 24, TINT, BRICK)
    b += text(281, 14, 'blank', 10, INK2) + text(290, 66, 'At blank pages', 11, INK, weight=500)
    return svg(76, b, 'Three rules: every few pages, under a size, at blank pages.')

def split_halving():
    b = f'<rect x="20" y="16" width="320" height="16" rx="3" fill="{CHIP}"/>'
    tries = [(1/2, True), (3/4, False), (5/8, True), (11/16, False)]
    for i, (f, ok) in enumerate(tries):
        y = 44 + i * 22
        b += f'<rect x="20" y="{y}" width="{320*f:.0f}" height="12" rx="3" fill="{BRICK if ok else LINE}"/>'
        b += tick(20 + 320*f + 14, y + 6, r=7) if ok else cross(20 + 320*f + 14, y + 6, r=7)
    b += text(180, 12, 'all the pages left', 10, INK2)
    b += text(180, 146, 'Largest part that fits = one file', 12, INK, weight=500)
    return svg(154, b, 'Under a size: halve, measure, try more or fewer pages until the largest part fits.')

art('split', 'Split PDF', 'How does a tool know where to cut?',
    [(split_rules(), 'You pick the rule.'),
     (split_halving(), 'Under a size: halve, measure, repeat.')],
    ['Pick\na rule', 'Find\nthe cuts', 'Copy\npages', 'Save\none zip'],
    ['src/tools/organize/split.ts', 'src/core/pages-more.ts', 'src/tools/organize/remove-blank.ts'],
    'A blank page = under 0.3% ink and no text. It is left out.')

# ---------------------------------------------------------------- OCR
def ocr_layers():
    b = ''
    # 1 dots: the letter A as pixels
    A_ = ['..#..', '.#.#.', '#...#', '#####', '#...#']
    for r, row in enumerate(A_):
        for c, ch in enumerate(row):
            b += f'<rect x="{26+c*9}" y="{24+r*9}" width="8" height="8" rx="1" fill="{INK if ch == "#" else CHIP}"/>'
    b += text(48, 90, 'A scan: dots', 11, INK, weight=500)
    b += arrow(84, 46, 112, 46)
    # 2 word boxes
    b += f'<rect x="122" y="28" width="38" height="18" rx="2" fill="none" stroke="{BRICK}" stroke-width="1.5"/><rect x="164" y="28" width="30" height="18" rx="2" fill="none" stroke="{BRICK}" stroke-width="1.5"/>'
    b += lines(126, 38, 30, 1, color=INK, sw=4, last=1) + lines(168, 38, 22, 1, color=INK, sw=4, last=1)
    b += text(158, 66, '92', 10, BRICK) + text(158, 90, 'Words + boxes', 11, INK, weight=500)
    b += arrow(206, 46, 232, 46)
    # 3 invisible layer over page
    b += page(250, 16, 56, 62) + lines(260, 34, 36, 3, color=INK2)
    b += f'<rect x="244" y="10" width="56" height="62" rx="3" fill="none" stroke="{BRICK}" stroke-width="1.4" stroke-dasharray="4 3"/>'
    b += text(282, 90, 'Hidden text layer', 11, INK, weight=500)
    return svg(98, b, 'A scan is dots; Tesseract finds words with boxes; an invisible text layer goes over the page.')

def ocr_confidence():
    words = [('invoice', 96), ('total', 91), ('$120.00', 84), ('8%@', 22)]
    b = ''
    for i, (w, c) in enumerate(words):
        y = 14 + i * 26; drop = c < 30
        b += text(20, y + 11, w, 12, INK2 if drop else INK, 'start', 500)
        b += f'<rect x="100" y="{y}" width="200" height="14" rx="3" fill="{CHIP}"/><rect x="100" y="{y}" width="{2*c}" height="14" rx="3" fill="{LINE if drop else BRICK}"/>'
        b += text(310, y + 11, str(c), 11, INK2, 'start')
        if drop: b += f'<path d="M18 {y+7} h60" stroke="{BRICK}" stroke-width="1.6"/>'
    b += f'<path d="M160 8 v104" stroke="{INK2}" stroke-dasharray="3 3"/>' + text(160, 124, 'below 30: dropped, never guessed', 11, INK2)
    return svg(132, b, 'Each word gets a confidence score; words under 30 are dropped.')

art('ocr', 'Make searchable (OCR)', 'How does a computer read words in a picture?',
    [(ocr_layers(), 'Dots → words → an invisible layer you can search.'),
     (ocr_confidence(), 'Unsure words are left out, not guessed.')],
    ['PDFium\ndraws page', 'Tesseract\nfinds words', 'Drop\nunsure', 'Add hidden\ntext'],
    ['src/tools/optimize/ocr.ts'],
    'Pages that already have text are skipped.')

# ---------------------------------------------------------------- PDF to Word
def word_pieces():
    b = page(14, 10, 140, 120)
    pieces = [(26, 30, 'Report', 15, 700), (26, 54, 'Sales rose', 10, 400), (90, 54, 'in May', 10, 400), (26, 68, 'and June.', 10, 400),
              (26, 92, 'Q1', 9, 400), (70, 92, '120', 9, 400), (110, 92, '140', 9, 400)]
    for x, y, s, size, wt in pieces:
        b += text(x, y, s, size, INK, 'start', wt) + f'<circle cx="{x}" cy="{y+2}" r="1.6" fill="{BRICK}"/>'
    b += text(84, 146, 'PDF: pieces at spots', 11, INK, weight=500)
    b += arrow(164, 70, 192, 70)
    b += page(202, 10, 144, 120, CARD, BRICK)
    rows = [(30, 'Heading', INK, 13), (56, 'Paragraph', INK2, 11), (96, 'Table', INK2, 11)]
    b += f'<rect x="212" y="18" width="80" height="16" rx="3" fill="{TINT}"/>' + text(216, 30, 'Heading', 11, BRICK, 'start', 600)
    b += lines(214, 48, 118, 3, color=LINE, sw=4) + text(216, 76, 'Paragraph', 10, INK2, 'start')
    for r in range(2):
        for c in range(3): b += f'<rect x="{214+c*40}" y="{86+r*14}" width="38" height="12" fill="none" stroke="{INK2}" stroke-width=".8"/>'
    b += text(216, 124, 'Table', 10, INK2, 'start')
    b += text(274, 146, 'Word: real structure', 11, INK, weight=500)
    return svg(154, b, 'A PDF stores text pieces at spots; PDFBrick groups them into headings, paragraphs and tables.')

def word_modes():
    b = ''
    for i, (name, tag) in enumerate([('Editable', 'text flows'), ('Looks like PDF', 'stays in place'), ('Exact copy', 'page as picture')]):
        x = 14 + i * 116
        b += page(x + 30, 8, 46, 58)
        if i == 0: b += lines(x + 37, 22, 32, 5, color=INK2, sw=2.5)
        if i == 1: b += lines(x + 37, 20, 18, 2, color=INK2, sw=2.5) + f'<rect x="{x+58}" y="20" width="12" height="16" fill="{TINT}" stroke="{BRICK}" stroke-width=".8"/>' + lines(x + 37, 46, 32, 2, color=INK2, sw=2.5)
        if i == 2: b += picture(x + 35, 16, 34, 42)
        b += text(x + 53, 84, name, 11, INK, weight=500) + text(x + 53, 98, tag, 10, INK2)
    return svg(106, b, 'Three results: editable, looks like the PDF, exact copy.')

art('pdf-to-word', 'PDF to Word', 'A PDF has no paragraphs. How does it become Word?',
    [(word_pieces(), 'Pieces at spots → headings, paragraphs, tables.'),
     (word_modes(), 'You choose how close to the PDF.')],
    ['PDFium\nreads text', 'Order\nthe lines', 'Find\nstructure', 'Write\n.docx'],
    ['src/tools/convert/pdf-to-word.ts', 'src/rebuild/extract.ts', 'src/rebuild/docx.ts'],
    'Two columns are read left, then right. Scans need OCR first.')

# ---------------------------------------------------------------- Redact
def redact_layers():
    b = ''
    for i, (name, ok) in enumerate([('Black box', False), ('Redact', True)]):
        x = 20 + i * 176
        # layers in perspective: page, then the box on top
        b += f'<path d="M{x} {66} l30 -24 h110 l-30 24 z" fill="{PAPER}" stroke="{INK2}" stroke-width=".6"/>'
        b += text(x + 70, 58, 'SECRET' if not ok else '', 11, MARK, weight=700)
        b += f'<path d="M{x} {38} l30 -24 h110 l-30 24 z" fill="{MARK}" stroke="{INK2}" stroke-width=".6"/>'
        b += text(x + 70, 92, name, 12, INK, weight=600) + text(x + 70, 108, 'text still under it' if not ok else 'text gone from the file', 11, INK2)
        b += (tick if ok else cross)(x + 140, 92)
    return svg(118, b, 'A black box leaves the text underneath; Redact removes it from the file.')

def redact_check():
    b = page(30, 12, 60, 78, PAPER, INK2) + f'<rect x="38" y="34" width="44" height="10" fill="{MARK}" stroke="{INK2}" stroke-width=".6"/>' + lines(38, 56, 44, 3, color='#D1D1D6')
    b += f'<circle cx="150" cy="48" r="18" fill="none" stroke="{INK}" stroke-width="2.4"/><path d="M163 61 l14 14" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>'
    b += text(150, 104, 'search again', 11, INK, weight=500)
    b += arrow(196, 40, 226, 30) + arrow(196, 58, 226, 70)
    b += tick(242, 28) + text(258, 32, 'nothing: saved', 11, INK, 'start')
    b += cross(242, 72) + text(258, 76, 'found: not saved', 11, INK, 'start')
    return svg(112, b, 'After redacting, PDFBrick searches the result; if marked text is found, nothing is saved.')

art('redact', 'Redact', 'Why is a black box not enough?',
    [(redact_layers(), 'A box only covers. Redact removes.'),
     (redact_check(), 'Checked before saving.')],
    ['Mark\nor find', 'Remove\ntext', 'Black out\npictures', 'Check\nagain'],
    ['src/workspaces/redact.ts', 'src/secure/redact.ts'],
    'Comments, links and form fields on the mark go too.')

# ---------------------------------------------------------------- Add password
def protect_scramble():
    b = page(22, 14, 58, 76) + lines(32, 34, 38, 4, color=INK2)
    b += text(51, 108, 'readable', 11, INK, weight=500)
    b += arrow(90, 52, 132, 52) + lock(160, 48, 1.2) + arrow(188, 52, 230, 52)
    b += page(242, 14, 58, 76, CARD, BRICK)
    for r in range(4):
        b += text(250, 34 + r*14, ['x7#Q9f', 'k2@vL0', 'Zr8!mP', 'q4&Tn'][r], 10, BRICK, 'start')
    b += text(271, 108, 'scrambled (AES)', 11, INK, weight=500)
    return svg(118, b, 'Encryption scrambles the contents with your password (AES).')

def protect_keys():
    b = ''
    for i, (name, what) in enumerate([('Open password', 'needed to read it'), ('Permissions', 'print · copy · change')]):
        y = 12 + i * 46
        b += f'<circle cx="34" cy="{y+16}" r="8" fill="none" stroke="{BRICK}" stroke-width="2.4"/><path d="M42 {y+16} h20 m-6 0 v6 m-6 -6 v5" stroke="{BRICK}" stroke-width="2.4" stroke-linecap="round"/>'
        b += text(76, y + 14, name, 12, INK, 'start', 600) + text(76, y + 30, what, 11, INK2, 'start')
    for k, s in enumerate(['print', 'copy', 'change']):
        x = 222 + k * 44
        on = k < 2
        b += f'<rect x="{x}" y="58" width="30" height="16" rx="8" fill="{BRICK if on else LINE}"/><circle cx="{x + (22 if on else 8)}" cy="66" r="6" fill="#fff"/>' + text(x + 15, 90, s, 10, INK2)
    return svg(98, b, 'Two passwords: one to open, one for print, copy and change permissions.')

art('protect', 'Add password', 'What does a password do to a PDF?',
    [(protect_scramble(), 'Not a lock on the door: the contents are scrambled.'),
     (protect_keys(), 'Limits set, no second password? A random one nobody knows.')],
    ['Your\npassword', 'PDFium\nencrypts', 'Set\nlimits', 'Save\na copy'],
    ['src/tools/protect/protect.ts'],
    'At least 6 characters. Write it down: nobody can recover it.')

# ---------------------------------------------------------------- Sign
def sign_trim():
    squiggle = 'c8 -22 16 -22 18 -4 c2 14 8 14 14 -2 c4 -12 10 -10 12 2 c2 10 8 8 14 -4'
    b = f'<rect x="16" y="10" width="110" height="72" rx="6" fill="none" stroke="{LINE}" stroke-dasharray="4 3"/>'
    b += f'<path d="M34 52 {squiggle}" fill="none" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>' + text(71, 100, 'Draw or type', 11, INK, weight=500)
    b += arrow(134, 46, 158, 46)
    b += f'<rect x="164" y="24" width="68" height="40" rx="3" fill="none" stroke="{BRICK}" stroke-width="1.4"/>'
    b += f'<path d="M169 54 {squiggle}" fill="none" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>' + text(198, 100, 'Trim to ink', 11, INK, weight=500)
    b += arrow(238, 46, 262, 46)
    b += page(272, 8, 66, 82) + lines(280, 22, 48, 3, color=LINE)
    b += f'<path d="M282 72 c4 -11 8 -11 9 -2 c1 7 4 7 7 -1 c2 -6 5 -5 6 1 c1 5 4 4 7 -2" fill="none" stroke="{BRICK}" stroke-width="1.8" stroke-linecap="round"/>' + text(305, 100, 'On the page', 11, INK, weight=500)
    return svg(108, b, 'Draw or type a signature; it is trimmed to the ink and placed on the page as a picture.')

def sign_kinds():
    b = f'<path d="M30 38 c6 -16 12 -16 13 -3 c1 10 6 10 10 -1 c3 -9 7 -7 9 1" fill="none" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>'
    b += text(50, 66, 'Sign', 12, INK, weight=600) + text(50, 82, 'shows who signed', 11, INK2)
    b += f'<circle cx="250" cy="32" r="18" fill="none" stroke="{BRICK}" stroke-width="2.4"/>' + tick(250, 32, BRICK)
    b += text(250, 66, 'Sign with certificate', 12, INK, weight=600) + text(250, 82, 'proves it was not changed', 11, INK2)
    return svg(92, b, 'Sign shows who signed; Sign with certificate also proves the file was not changed.')

art('sign', 'Sign', 'When you sign on a screen, what goes into the PDF?',
    [(sign_trim(), 'Your signature becomes a see-through picture.'),
     (sign_kinds(), 'Need proof nothing changed? Use a certificate.')],
    ['Draw\nor type', 'Trim\nto ink', 'Place\n& resize', 'Save into\nthe page'],
    ['src/tools/edit/sign.ts', 'src/app/sign.ts'],
    None)

# ---------------------------------------------------------------- Page numbers
def numbers_spots():
    b = page(30, 10, 92, 118) + lines(44, 34, 64, 6, color=LINE)
    spots = [(44, 22), (76, 22), (108, 22), (44, 118), (76, 118), (108, 118)]
    for k, (x, y) in enumerate(spots):
        on = k == 4
        b += f'<circle cx="{x}" cy="{y}" r="{6 if on else 4}" fill="{BRICK if on else CARD}" stroke="{BRICK}" stroke-width="1.4"/>'
    b += text(76, 146, '6 spots + your margin', 11, INK, weight=500)
    # format with {n}
    b += text(160, 52, 'Page {n} of {total}', 13, INK2, 'start') + arrow(214, 62, 214, 82) + text(160, 104, 'Page 2 of 9', 15, BRICK, 'start', 700)
    return svg(156, b, 'Six spots on the page; the format Page {n} of {total} becomes Page 2 of 9.')

def numbers_total():
    b = ''
    for k in range(10):
        x = 14 + k * 33
        b += page(x, 12, 26, 34, TINT if k == 0 else CARD, BRICK if k == 0 else LINE)
        b += text(x + 13, 62, '—' if k == 0 else str(k), 11, INK2 if k == 0 else INK, weight=500)
    b += text(27, 80, 'cover', 10, INK2) + text(190, 84, 'Cover left out: "of 9", not "of 10"', 12, INK, weight=500)
    return svg(94, b, 'With the cover left out and numbering from 1, the total says 9.')

art('page-numbers', 'Add page numbers', 'How do numbers get onto pages made without them?',
    [(numbers_spots(), 'Measured, placed, written as real text.'),
     (numbers_total(), 'The total is worked out for you.')],
    ['Measure\nthe page', 'Find\nthe spot', 'Write the\nnumber'],
    ['src/tools/edit/page-numbers.ts'],
    'Your own format works in any language.')

# ---------------------------------------------------------------- PDF to images
def images_render():
    b = page(18, 10, 96, 96)
    for i, s in enumerate(['draw "Hi" at 40, 60', 'line 20,90 → 80,90', 'image at 30, 30']):
        b += text(26, 34 + i*20, s, 9, INK2, 'start')
    b += text(66, 124, 'Page: instructions', 11, INK, weight=500)
    b += arrow(124, 58, 150, 58) + text(137, 48, 'PDFium', 10, BRICK, weight=600)
    for r in range(12):
        for c in range(12):
            on = (2 <= r <= 8 and c in (3, 6)) or (r == 5 and 3 <= c <= 6) or (r in (2, 8) and c == 9) or (4 <= r <= 8 and c == 9)
            b += f'<rect x="{162+c*8}" y="{10+r*8}" width="7" height="7" fill="{INK if on else CHIP}"/>'
    b += text(210, 124, 'Picture: dots', 11, INK, weight=500)
    return svg(132, b, 'PDFium follows the page instructions and paints them as dots.')

def images_dpi():
    b = ''
    sizes = [(72, '612 × 792'), (150, '1275 × 1650'), (300, '2550 × 3300'), (600, '5100 × 6600')]
    for i, (dpi, px) in enumerate(sizes):
        y = 10 + i * 26
        b += text(16, y + 12, f'{dpi} dpi', 12, INK, 'start', 500)
        b += f'<rect x="86" y="{y}" width="{dpi/600*170:.0f}" height="15" rx="3" fill="{BRICK}" opacity="{.45 + i*.18:.2f}"/>'
        b += text(86 + dpi/600*170 + 8, y + 12, px, 11, INK2, 'start')
    b += text(180, 122, 'A Letter page, in dots', 11, INK2)
    return svg(130, b, 'A Letter page: 612 × 792 dots at 72 dpi, up to 5100 × 6600 at 600 dpi.')

art('pdf-to-images', 'PDF to images', 'How is a PDF page turned into a picture?',
    [(images_render(), 'Instructions in, dots out.'),
     (images_dpi(), 'More dpi: sharper, bigger file.')],
    ['Read the\npage', 'PDFium\npaints', 'PNG, JPEG\nor WebP', 'One per\npage'],
    ['src/tools/convert/pdf-to-images.ts'],
    'PNG keeps text sharpest. JPEG is smaller for photos.')

# ---------------------------------------------------------------- Read more (website only): the longer text, folded
import long as _long
for _a in A:
    _m = next((x for x in _long.A if x['id'] == _a['id']), None)
    if _m and not _a['more']: _a['more'] = _m['sections']
