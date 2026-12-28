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

# ================================================================ batch 2
RUN.update({
  'pdf-to-excel': [PDFIUM_BG, NEWFILE],
  'images-to-pdf': [('bar', 'Picture by picture: JPEG and PNG are copied, others drawn once.'), NEWFILE],
  'rotate': [COPY, ('bg', 'Instant: one number per page changes.'), UNDO],
  'remove-pages': [COPY, LIMIT, UNDO],
  'watermark': [COPY, LIMIT, UNDO],
  'unlock': [PDFIUM_BG, ('file', 'Opens an unlocked copy in a new tab. The locked file is not changed.')],
  'crop': [PDFIUM_BG, COPY, UNDO],
  'fill-form': [('check', 'Answers are checked before saving: needed ones, numbers and emails.'), ('file', 'The form stays fillable after you save.')],
  'compare': [PDFIUM_BG, ('file', 'Reads both files; neither is changed.')],
  'office-to-pdf': [('bg', 'Office works in the background, offline. Without it, PDFBrick lays the file out.'), ('file', 'The PDF opens in a new tab. Your file is not changed.')],
})
FAIL.update({
  'pdf-to-excel': [('"No text was found"', 'The PDF is a scan. Run Make searchable (OCR) first.'),
                   ('"No tables were found"', 'Every line of text went in instead. Columns must line up to be read as a table.')],
  'images-to-pdf': [('"Could not be read"', 'The picture is damaged or cut short. Open and re-save it, then try again.'),
                    ('Too large', 'A photo of more than 120 million pixels is not opened.')],
  'rotate': [('Some pages did not turn', 'Only the pages listed turn. Check the Pages box.')],
  'remove-pages': [('"At least one page"', 'Keep one page, or close the file instead.'),
                   ('"Could not be removed"', 'A form field on those pages could not be taken out, so nothing was removed.')],
  'watermark': [('"Type the watermark text first"', 'The text box was empty.'),
                ('Hard to see', 'Raise the opacity, or pick a darker colour.')],
  'unlock': [('Password did not open it', 'Check the password; capitals count.'),
             ('"Could not be read as a PDF"', 'The file is damaged or not a PDF. Try Repair PDF.')],
  'crop': [('Nothing was cropped', 'The pages are blank, or the margins are larger than the page.'),
           ('A page was left as it is', 'Those margins would crop it to nothing.')],
  'fill-form': [('"No fields to fill in"', 'Use Form Studio or Make a fillable form to add fields.'),
                ('"Only signature fields"', 'Those are signed, not typed into: use Sign.')],
  'compare': [('Every word marked changed', 'One file is a scan with no text. Run OCR on both.'),
              ('"Open the second PDF too"', 'Open both files, or compare with an earlier version from Time Machine.')],
  'office-to-pdf': [('"Was not converted"', 'The file is damaged, has a password, or is older than Office 97. Open it in Office and save it again.'),
                    ('Looks a little different', 'PDFBrick laid it out. Office or LibreOffice gives an exact match.')],
})
