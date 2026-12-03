# While it runs / If it fails: what the device does during the work and what a failure most likely means. Every line
# is from the tool's code: its time limit, progress, the check before saving, and its own error messages.
# Icons: bg (background worker), bar (progress), check (checked before saving), clock (time limit), undo, file (a new
# file; the open one stays as it is), stop.

# shared lines
COPY = ('check', 'Works on a copy. Your file changes only if the result opens cleanly.')
LIMIT = ('clock', 'Stops after 2 minutes so nothing hangs; your file stays as it was.')
UNDO = ('undo', 'Undo (Ctrl+Z) takes it back.')
NEWFILE = ('file', 'Makes a new file. The one open stays as it is.')
PDFIUM_BG = ('bg', 'PDFium works in a background worker, so the window stays usable.')

RUN = {
  'compress': [COPY, ('bar', 'Goes picture by picture, and stops between pictures if time runs out.'), LIMIT, UNDO],
  'merge': [COPY, LIMIT, UNDO],
  'split': [NEWFILE, ('bar', 'Under a size: each try is a real file, measured, not a guess.'), PDFIUM_BG],
  'ocr': [PDFIUM_BG, ('bar', 'A bar shows the page it is reading, with Stop. About 2–6 seconds a page.'), ('stop', 'Stop works mid-page: nothing is changed.'), UNDO],
  'pdf-to-word': [PDFIUM_BG, ('bar', 'A long file shows which page it is reading.'), NEWFILE],
  'redact': [('check', 'Removes, then searches the result again for what you marked.'), ('file', 'Your file changes only if that search finds nothing.'), UNDO],
  'protect': [PDFIUM_BG, ('file', 'Saves a new protected copy. The open file stays unlocked so you can keep working.')],
  'sign': [('bg', 'Nothing heavy: the signature is trimmed and placed as a picture.'), ('file', 'It goes into the file when you save.')],
  'page-numbers': [COPY, LIMIT, UNDO],
  'pdf-to-images': [PDFIUM_BG, ('bar', 'One page at a time, saved together in one zip.'), NEWFILE],
}

FAIL = {
  'compress': [('"Already compact"', 'Nothing more to save. Strong saves more by making pictures softer.'),
               ('Only a little smaller', 'Most of the weight is text and fonts, or print (CMYK) and masked pictures, which are left alone.'),
               ('Stopped after 2 minutes', 'A very large file: split it, then compress the parts.')],
  'merge': [('"Protected"', 'Open that file in PDFBrick, save a copy with Save as, and merge the copy.'),
            ('"Could not be read"', 'The file is damaged. Try Repair PDF on it first.')],
  'split': [('"Still over the size"', 'One page alone is bigger than the limit. Compress PDF can shrink it.'),
            ('"No blank separator pages"', 'A separator must be almost empty (under 0.3% ink) and have no text.'),
            ('"Only one file"', 'The whole file is already under the size, or the page count is too high.')],
  'ocr': [('"No text was found"', 'Check the language chosen; a faint or tiny scan reads badly. Rescan at 300 dpi.'),
          ('Pages skipped', 'They already have text. Untick "Skip pages that already have any text" to read them anyway.'),
          ('Odd letters', 'Unsure words are dropped, but a poor scan still misreads some. A sharper scan helps most.')],
  'pdf-to-word': [('Empty Word file', 'The PDF is a scan with no text. Run Make searchable (OCR) first.'),
                  ('Layout moved', 'Choose "Looks like the PDF": everything stays in place, still editable.'),
                  ('Table came out as lines', 'Columns that do not line up read as paragraphs. Try PDF to Excel for tables.')],
  'redact': [('"The check found text"', 'Nothing was changed. Tick Strongest: marked pages become pictures.'),
             ('A word was not found', 'Words split over lines or hyphenated are missed by search. Drag a box over them.')],
  'protect': [('Password refused', 'Use 6 characters or more, and no more than 127 bytes (about 42 Chinese or Bengali letters).'),
              ('"Encryption failed"', 'The file may be damaged. Try Repair PDF, then add the password again.')],
  'sign': [('"Sign in the box first"', 'Draw or type your name before placing it.'),
           ('"Open the PDF to sign first"', 'Sign places the signature on the page in view, so a PDF must be open.')],
  'page-numbers': [('Number covers text', 'Pick another position, or more distance from the edge.'),
                   ('Total looks wrong', 'It counts from your first number to the last page. Leave the cover out and start at 1.')],
  'pdf-to-images': [('"Page is too large"', 'That page is too big a picture at this resolution. Choose a lower dpi.'),
                    ('"Cannot make WebP"', 'This browser cannot. Choose PNG or JPEG.'),
                    ('Zip is huge', '600 dpi makes very big pictures. 150 is enough for screens.')],
}
