# The 10 pilot articles: plain words, checked against each tool's code (src/tools/...).
A = []
def art(id, title, question, sections, steps, sources):
    A.append(dict(id=id, title=title, question=question, sections=sections, steps=steps, sources=sources))

art('compress', 'Compress PDF', 'Why can a 40 MB PDF shrink to 4 MB without losing a word?',
 [('What makes a PDF big', 'Text is cheap: a whole page of words takes a few kilobytes. Pictures are not. A scanned page or a phone photo can be 4000 pixels wide and stored far sharper than any screen or printer needs. In most heavy PDFs, the pictures are almost all of the weight.'),
  ('What happens inside', 'PDFBrick opens the file\'s inner parts with pdf-lib and walks through every object in it. For each picture it reads the width, height and colours. A picture bigger than needed is redrawn at a sensible size and saved again as a JPEG. The new copy is kept only if it is at least 10% smaller; otherwise the original stays. Parts no page uses any more are removed, and what is left is packed tightly.'),
  ('What it leaves alone', 'Text, fonts and drawings are not touched, so words stay sharp and searchable. Very small pictures, CMYK print photos (their colours would shift) and pictures with masks or transparency rules are left exactly as they were.'),
  ('The three levels', 'Light keeps pictures up to 4000 pixels on their longest side. Recommended keeps 2200, enough for screen and print. Strong keeps 1300 for the smallest file, with softer pictures.'),
  ('On your device', 'All of this runs inside PDFBrick on your computer or phone. The file is never uploaded, and the result shows the size before and after so you can see what was saved.')],
 [('Read', 'Every object in the file'), ('Find pictures', 'Size, colours, format'), ('Redraw', 'Smaller, as JPEG'), ('Keep if smaller', 'Else keep original'), ('Pack', 'Drop unused parts')],
 ['src/tools/optimize/compress.ts'])

art('merge', 'Merge PDF', 'When two PDFs become one, what actually moves?',
 [('A PDF is a set of pages plus a map', 'Each page is a small description: its size, the text and pictures on it, and where they sit. Around the pages the file keeps a map of extras: bookmarks, form fields and page labels such as "iv" or "A-1".'),
  ('What happens inside', 'PDFBrick reads each file you add with pdf-lib and copies its pages to the end of the open file, one file after another. Copying a page also copies everything that page needs, such as its fonts and pictures, so nothing goes missing.'),
  ('The extras come too', 'The added file\'s bookmarks, form fields and page labels are carried over and pointed at the new page positions, so a bookmark to page 3 of the second file still lands on the right page.'),
  ('Nothing is redrawn', 'Pages are copied as they are, not printed again. Text stays text and quality stays exactly the same.'),
  ('On your device', 'The files are read and joined on your computer or phone. Nothing is uploaded, and Undo takes the merge back.')],
 [('Open file', 'Pages 1 to n'), ('Read the next file', 'Pages, fonts, pictures'), ('Copy pages to the end', 'With what they need'), ('Carry extras', 'Bookmarks, fields, labels')],
 ['src/tools/organize/merge.ts', 'src/core/ops.ts'])

art('split', 'Split PDF', 'How does a tool know where to cut a PDF?',
 [('Three ways to decide', 'You choose the rule: every few pages, into files under a size (to fit an email or upload limit), or at blank separator pages.'),
  ('Every few pages', 'The simplest: pages are counted off in groups, and each group becomes its own file.'),
  ('Under a size', 'PDFBrick finds the most pages that still fit by halving: it makes a trial file from half the pages left, measures it, then tries more or fewer, a few times, until it has the largest group under your limit. That group becomes a file and the search starts again from the next page. A single page larger than the limit cannot be cut further, and you are told which files are still over.'),
  ('At blank pages', 'PDFium draws each page small and PDFBrick counts how many dots are dark. A page with almost no ink (under 0.3% of it) and no text is a separator: the cut is made there and the blank page is left out.'),
  ('On your device', 'Every part is made on your computer or phone and saved together in one zip. Nothing is uploaded.')],
 [('Choose a rule', 'Count, size or blank pages'), ('Find the cuts', 'Count, halve and measure, or look'), ('Copy pages to new files', 'part1, part2…'), ('Save', 'One zip')],
 ['src/tools/organize/split.ts', 'src/tools/organize/remove-blank.ts'])

art('ocr', 'Make searchable (OCR)', 'How can a computer read words in a photo of a page?',
 [('A scan is only dots', 'A scanned page is a picture. You see words, but the file holds only coloured dots, so search and copy find nothing.'),
  ('Step 1: PDFium draws the page', 'PDFium, the engine that reads PDFs inside PDFBrick, draws each page as a sharp picture at 300 dots per inch. A very large page such as a poster is drawn at most 12 megapixels, so it never runs out of memory.'),
  ('Step 2: Tesseract reads it', 'Tesseract, an open-source text reader, looks for shapes that are letters, groups them into words and lines, and gives each word a box on the page and a confidence score. Words it is not sure of (under 30 out of 100) are dropped rather than guessed.'),
  ('Step 3: an invisible layer', 'Each word is written back onto the page as invisible text, exactly over the word in the picture. The page looks the same, but now search, copy and screen readers find the words.'),
  ('Skipping what is already done', 'A page that already has real text (more than about 80 letters) is skipped, so text is never doubled.'),
  ('On your device', 'Both engines run inside PDFBrick on your computer or phone. A page takes a few seconds, and nothing is uploaded.')],
 [('Draw the page', 'PDFium, 300 dpi'), ('Find letters', 'Tesseract: words + boxes'), ('Drop unsure words', 'Confidence under 30'), ('Add invisible text', 'Exactly over each word')],
 ['src/tools/optimize/ocr.ts'])

art('pdf-to-word', 'PDF to Word', 'A PDF has no paragraphs. So how does it become a Word file?',
 [('A PDF knows positions, not paragraphs', 'Inside a PDF, text is stored as pieces placed at exact spots: "these letters, this font, this size, here". There are no paragraphs, headings or tables, only where things are.'),
  ('Step 1: PDFium reads the pieces', 'PDFium hands PDFBrick every piece of text with its position, font, size, colour and any link over it.'),
  ('Step 2: rebuild the reading order', 'Pieces on the same height become lines. If a page runs in two columns, the left column is read before the right one.'),
  ('Step 3: work out the structure', 'Lines close together with the same style become a paragraph. Bigger or bolder lines become headings. Lines that start with bullets or letters become lists. Text lined up in columns with wide gaps becomes a table. Pictures keep their places.'),
  ('Three results', 'Editable gives a normal Word file whose text flows. Looks like the PDF keeps everything in place but still editable. Exact copy puts each page in as a picture.'),
  ('On your device', 'The whole rebuild runs on your computer or phone. Scanned pages have no text to read, so run Make searchable (OCR) first.')],
 [('Read text pieces', 'PDFium: text, place, font'), ('Make lines', 'Reading order, columns'), ('Find structure', 'Paragraphs, headings, tables'), ('Write .docx', 'Editable Word file')],
 ['src/tools/convert/pdf-to-word.ts', 'src/rebuild/extract.ts', 'src/rebuild/docx.ts'])

art('redact', 'Redact', 'Why is a black box over text not enough?',
 [('The box is only a lid', 'Drawing a black rectangle over words hides them from the eye, but the words are still in the file underneath. Anyone can copy them out or remove the box.'),
  ('Step 1: take the text out', 'PDFium removes the marked text from the page itself, so it is gone from the file, not just covered.'),
  ('Step 2: clear what sits on top', 'Comments, links and form fields on the marked area are removed with their contents.'),
  ('Step 3: black out pictures', 'Where a mark covers a picture, those dots are made black in the picture itself and stored without loss, so nothing of the original survives under the black. A logo used on other pages keeps its original there.'),
  ('Step 4: check before saving', 'PDFBrick reads the result again. If any marked text can still be found, the file is not changed and you are told. The Strongest option turns marked pages into pictures when you need certainty.'),
  ('On your device', 'The search, the removal and the check all run on your computer or phone. Nothing is uploaded.')],
 [('Mark', 'Drag, or find words'), ('Remove text', 'PDFium, from the page'), ('Clear pictures + extras', 'Comments, fields, dots'), ('Check again', 'Found text? Not saved')],
 ['src/workspaces/redact.ts', 'src/secure/redact.ts'])

art('protect', 'Add password', 'What does a PDF password actually do to the file?',
 [('It scrambles the contents', 'A protected PDF is not a normal file with a lock on the door. Its text, pictures and pages are scrambled with AES encryption. Without the password, they are unreadable data.'),
  ('Two passwords', 'The open password is needed to read the file at all. The permissions password decides whether others may print, copy or change it. If you limit something and set no permissions password, PDFBrick makes a random one nobody knows, so the limits cannot be lifted.'),
  ('What happens inside', 'PDFium, the engine that reads and writes PDFs inside PDFBrick, encrypts every part of the file with your password and saves it as a new copy. The file open in PDFBrick stays unlocked so you can keep working.'),
  ('Rules that keep it working', 'Passwords must be at least 6 characters. The PDF standard reads only the first 127 bytes of a password, so a longer one is refused rather than working here and failing elsewhere.'),
  ('On your device', 'The password never leaves your computer or phone, and PDFBrick does not keep it. Write it down: nobody can open the file without it.')],
 [('Your password', 'Open + permissions'), ('Encrypt', 'PDFium, AES'), ('Set permissions', 'Print, copy, change'), ('Save a copy', 'Original stays open')],
 ['src/tools/protect/protect.ts'])

art('sign', 'Sign', 'When you sign a PDF on a screen, what goes into the file?',
 [('Your signature is a picture', 'You draw with a finger, pen or mouse, or type your name in a handwriting style. PDFBrick trims the empty space around the ink and keeps it as a picture with a see-through background.'),
  ('Placing it', 'The signature lands on the page in view, low and centred, where you can move and resize it like any other picture.'),
  ('Saving it', 'When you save, the picture becomes part of the page, the same way a printed signature on a scanned form is.'),
  ('What it is not', 'This is an electronic signature: it shows who signed, like ink on paper. It does not prove the file was unchanged afterwards. For that there is Sign with certificate, which adds a digital signature that readers can check.'),
  ('On your device', 'Your signature is drawn, kept and placed on your computer or phone. It is never uploaded.')],
 [('Draw or type', 'Finger, pen, mouse'), ('Trim to the ink', 'See-through picture'), ('Place on the page', 'Move and resize'), ('Save', 'Part of the page')],
 ['src/tools/edit/sign.ts', 'src/app/sign.ts'])

art('page-numbers', 'Add page numbers', 'How does a tool add numbers to pages that were never made for them?',
 [('A page is a list of drawing steps', 'Each PDF page holds instructions like "write this word here, in this font". Adding a number means adding one more instruction to the page.'),
  ('What happens inside', 'For each page you choose, PDFBrick measures the page and works out the spot: a corner or the centre, a set distance from the edge. It then writes the number there as real text, in the size and colour you picked.'),
  ('The total is worked out for you', 'In "Page 2 of 10", the total is what the last page would be numbered. Leave the cover unnumbered and start at 1, and the total counts one less.'),
  ('Any language', 'Your own format works too, with {n} for the number and {total} for the count, in any language or script.'),
  ('On your device', 'pdf-lib adds the numbers on your computer or phone. Nothing is uploaded, and Undo takes them off again.')],
 [('Measure the page', 'Width, height'), ('Work out the spot', 'Corner or centre + margin'), ('Write the number', 'Real text, your format')],
 ['src/tools/edit/page-numbers.ts'])

art('pdf-to-images', 'PDF to images', 'How is a PDF page turned into a picture?',
 [('A page is instructions, a picture is dots', 'A PDF page says what to draw and where. A picture is a grid of coloured dots. Turning one into the other is called rendering, and it is what every PDF viewer does to show you a page.'),
  ('What happens inside', 'PDFium follows the page\'s instructions and paints them onto a grid of dots. The resolution sets how fine the grid is: at 150 dots per inch, a Letter page becomes 1275 × 1650 dots; at 300, four times as many.'),
  ('Choosing a format', 'PNG keeps text perfectly sharp. JPEG makes smaller files for photos, on a white background. WebP is small and made for the web.'),
  ('Many pages', 'Each page becomes its own picture, numbered in order, and they are saved together in one zip.'),
  ('On your device', 'Rendering runs inside PDFBrick on your computer or phone. Nothing is uploaded.')],
 [('Read the page', 'Its drawing instructions'), ('Paint the dots', 'PDFium, at your dpi'), ('Encode', 'PNG, JPEG or WebP'), ('Save', 'One picture a page')],
 ['src/tools/convert/pdf-to-images.ts'])
