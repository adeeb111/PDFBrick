# The rest of the tools, from their code (tools listed in src/tools/registry.ts). Each card: a question, a drawing, the
# steps, While it runs, If it fails, Read more. Drawings come from tmpl.py, fed each tool's own details.
from short import art
from tmpl import strip, on_page, report, convert, removed, sheet
from runfail import RUN, FAIL, COPY, LIMIT, UNDO, NEWFILE, PDFIUM_BG

T = 'src/tools/'

def card(id, title, q, fig, cap, steps, src, note, run, fail, more):
    art(id, title, q, [(fig, cap)], steps, [T + s if not s.startswith('src/') else s for s in src], note, more)
    RUN[id] = run; FAIL[id] = fail

# ================================================================ pages
card('extract-pages', 'Extract pages', 'How do you take a few pages out without spoiling them?',
  strip(['1', '!2', '!3', '4', '5'], ['!2', '!3'], 'your file', 'a new file'), 'The pages are copied whole into a new file.',
  ['Pick\npages', 'Copy\nthem', 'Open the\nnew file'], ['organize/extract-pages.ts'], 'Your file keeps every page.',
  [NEWFILE, ('bg', 'Quick: pages are copied, not redrawn.')],
  [('"Page does not exist"', 'Check the page numbers in the Pages box.')],
  [('Copied, not redrawn', 'Each page you pick is copied into a new file with its fonts and pictures, so text stays text and quality is exact.'),
   ('Your file is untouched', 'The new file opens in its own tab; the one you started from keeps all its pages.')])

card('reverse', 'Reverse page order', 'Why would you flip the order of every page?',
  strip(['1', '2', '3', '4'], ['4', '3', '2', '1'], 'scanned last page first', 'right order'), 'The last page becomes the first.',
  ['Read the\norder', 'Turn it\naround', 'Done'], ['organize/reverse.ts', 'src/core/ops.ts'], 'Handy when a stack was scanned upside down.',
  [COPY, UNDO], [('"One page"', 'A single page has no order to reverse.')],
  [('Only the order changes', 'Pages are not redrawn: the list of pages is turned around. Bookmarks still open their own pages.')])

card('organize', 'Organize pages', 'How do you rearrange pages by hand?',
  strip(['1', '2', '!3', '4'], ['1', '!3', '2', '4'], 'drag a page', 'new order'), 'Drag thumbnails; select several with Ctrl or Shift.',
  ['See\nthumbnails', 'Drag to\nreorder', 'Rotate or\nremove'], ['organize/organize.ts', 'src/core/ops.ts'], None,
  [COPY, UNDO], [('"Must use every page once"', 'The new order lost or doubled a page. Undo and drag again.')],
  [('Thumbnails', 'PDFium draws a small picture of every page. Drag them into the order you want; Ctrl or Shift picks several to rotate or remove together.'),
   ('Nothing is redrawn', 'Only the order of the page list changes, so quality stays exact.')])

card('remove-blank', 'Remove blank pages', 'How does a tool know a page is blank?',
  strip(['1', '-2', '3', '-4', '5'], ['1', '3', '5'], 'under 0.3% ink, no text', 'blank ones gone'), 'Almost no ink and no text: blank.',
  ['PDFium\ndraws pages', 'Count\nthe ink', 'Any text?\nKeep it', 'Remove\nthe rest'], ['organize/remove-blank.ts'], 'A title page has little ink, but its text keeps it.',
  [PDFIUM_BG, COPY, UNDO],
  [('"Every page looks blank"', 'Nothing was removed. Lower the ink setting.'), ('A blank page stayed', 'Scanner noise counts as ink. Keep "Ignore light scanner noise" ticked, or raise the setting.')],
  [('Counting ink', 'PDFium draws each page small and PDFBrick counts how many dots are dark. Under your setting (0.3% by default) the page may be blank.'),
   ('Text keeps a page', 'A page with any text is kept, even with very little ink, so a chapter title or a signature page is never lost.')])

card('n-up', 'Pages per sheet', 'How do several pages fit on one sheet of paper?',
  sheet((2, 2, ['1', '2', '3', '4'])), 'Each page shrinks to fit its cell.',
  ['Pick\n2 to 16', 'Shrink\neach page', 'Place in\na grid', 'New\nfile'], ['organize/n-up.ts', 'src/core/place.ts'], 'Links still work, even across sheets.',
  [NEWFILE, ('bg', 'Each page is placed as it shows: turned, cropped, with form answers.')],
  [('Text too small', 'Fewer pages per sheet, or larger paper such as A3.')],
  [('Placed, not printed', 'Each page is shrunk and placed in its cell as it shows on screen, so text stays sharp text.'),
   ('Order', 'Across then down, or down then across, with an optional thin border round each page.')])

card('split-bookmarks', 'Split by bookmarks', 'Can a PDF split itself into chapters?',
  strip(['!1', '2', '!3', '4', '5'], ['!1-2', '!3-5'], 'bookmarks mark the starts', 'one file per chapter', bookmark_at=0), 'Each bookmark starts a new file.',
  ['Read\nbookmarks', 'Pick a\nlevel', 'Cut at\neach one', 'Save\none zip'], ['organize/split-bookmarks.ts'], 'Each part keeps its own bookmarks.',
  [NEWFILE], [('"No bookmarks"', 'Add some with Edit bookmarks, or use Split PDF.'), ('Some bookmarks skipped', 'They open a link or an action, not a page.')],
  [('Chapters from bookmarks', 'Top-level bookmarks usually mark chapters; choose a deeper level for sections. Each part runs from one bookmark to the next.'),
   ('Bookmarks come too', 'The bookmarks inside each part point at its own pages.')])

card('print-files', 'Print several files', 'How do you print many PDFs in one go?',
  convert('3 PDFs', 'Print Studio', 'one job', 'in the order picked', 'one set of settings', '', 'pages', 'pages'), 'One job, one set of settings, one check.',
  ['Pick\nfiles', 'Join in\norder', 'Print\nStudio'], ['organize/print-files.ts'], None,
  [('bg', 'The files are joined into one print job, in the order picked.')],
  [('A file left out', 'It could not be read as a PDF. Try Repair PDF on it.'), ('"Print Studio is already open"', 'Close it first, then print these files.')],
  [('One job', 'The PDFs go to Print Studio together, so one set of settings and one estimate cover them all. A file that does not open is named and left out.')])

card('booklet', 'Booklet', 'How do you print pages so they fold into a booklet?',
  sheet((2, 1, ['8', '1']), 'sheet 1, front', 'Folding order\nThe outer sheet holds the\nfirst and last pages; print\nboth sides, fold in half.'), 'Pages go in folding order, two per side.',
  ['Pages in\nfold order', 'Two per\nside', 'Print both\nsides', 'Fold in\nthe middle'], ['organize/booklet.ts', 'src/core/pages-more.ts'], 'Flip on the short edge when printing.',
  [NEWFILE], [('Pages in the wrong order', 'Print on both sides, flipping on the short edge.')],
  [('Folding order', 'A booklet is sheets folded in the middle. The outer sheet carries the first and last pages, the next sheet the second and second-to-last, and so on; PDFBrick places every page where the fold puts it.'),
   ('Paper', 'A4, Letter, Legal, or A3 to make A4 pages. Form answers are printed in; bookmarks open the side a page went to.')])

card('scale-pages', 'Fit pages to paper', 'How do mixed page sizes print on one paper size?',
  strip(['Letter', 'A5', '!Legal'], ['A4', 'A4', 'A4'], 'mixed sizes', 'all A4'), 'Every page scaled to fit, centred.',
  ['Pick the\npaper', 'Scale each\npage', 'Centre\nit'], ['organize/scale-pages.ts', 'src/core/pages-more.ts'], 'Turned to match each page.',
  [COPY, LIMIT, UNDO], [('White bands', 'A page of another shape keeps its proportions; the rest is margin.')],
  [('Kept in proportion', 'Each page is scaled to the paper you pick, never stretched, and centred, with the margin you set. Landscape pages get landscape paper.')])

card('add-blank', 'Add blank pages', 'Why add empty pages?',
  strip(['1', '2', '3'], ['1', '_', '2', '_', '3', '_'], 'single-sided', 'a blank after each'), 'Print single-sided pages on both sides.',
  ['Pick\nwhere', 'Add\nblanks', 'Done'], ['organize/add-blank.ts', 'src/core/pages-more.ts'], 'At the start, the end, or after every page.',
  [COPY, UNDO], [('Blank is the wrong size', 'Each blank matches the page beside it.')],
  [('Where they go', 'One at the start, one at the end, or one after every page, so a two-sided printer leaves each back empty.')])

card('collate', 'Mix fronts and backs', 'How do two scans of one stack become one file?',
  strip(['!1', '!3', '!5', '6', '4', '2'], ['!1', '2', '!3', '4', '!5', '6'], 'fronts, then backs', 'in page order'), 'Fronts and backs are interleaved.',
  ['Pick\nfronts', 'Pick\nbacks', 'Interleave', 'New\nfile'], ['organize/collate.ts', 'src/core/pages-more.ts'], 'Backs scanned last page first? Ticked by default.',
  [NEWFILE], [('"The same file twice"', 'Pick the fronts scan, then the backs scan.'), ('Pages out of order', 'Untick "scanned last page first" if the backs went in first page first.')],
  [('One stack, two scans', 'A scanner without two-sided scanning reads all the fronts, then all the backs. PDFBrick puts them back in page order: front 1, back 1, front 2, back 2.'),
   ('Turned-over stack', 'Turning the stack over makes the backs come last page first; that is the default and is undone for you.')])

card('divide-pages', 'Divide pages', 'How does one scanned spread become two pages?',
  strip(['!1|2', '!3|4'], ['1', '2', '3', '4'], 'book spreads', 'one page each'), 'Each page is cut into halves or quarters.',
  ['Pick the\ncut', 'Cut each\npage', 'Done'], ['organize/divide-pages.ts', 'src/core/pages-more.ts'], None,
  [COPY, UNDO], [('Cut in the wrong place', 'The cut is in the exact middle. Crop first if the spread is off-centre.')],
  [('Halves or quarters', 'Left and right (book spreads), top and bottom, or four quarters. Each piece becomes its own page, in reading order.'),
   ('Nothing redrawn', 'Each piece shows part of the original page, so text stays text.')])

card('one-page', 'All pages on one page', 'Can a whole PDF become one long page?',
  sheet((1, 3, ['1', '2', '3']), 'one long page', 'Up to 508 cm\nThe longest a PDF page can\nbe; more pages are made\nsmaller to fit.'), 'Every page one under the other.',
  ['Stack the\npages', 'Fit 508 cm', 'New\nfile'], ['organize/one-page.ts', 'src/core/pages-more.ts'], 'Good for web pages saved as PDF, read by scrolling.',
  [NEWFILE], [('Pages came out small', 'A PDF page can be at most 508 cm long, so many pages are shrunk to fit. The message says by how much.')],
  [('The 508 cm limit', 'The PDF format allows a page up to 200 inches (508 cm). Beyond that, PDFBrick scales the pages down and tells you the percentage.')])

card('remove-duplicates', 'Remove repeated pages', 'How does a tool spot a page scanned twice?',
  strip(['1', '2', '-2', '3'], ['1', '2', '3'], 'same text, same look', 'repeat removed'), 'A page matching an earlier one in text and look goes.',
  ['Fingerprint\neach page', 'Find\nrepeats', 'Remove\nthem'], ['organize/remove-duplicates.ts', 'src/core/pages-tools.ts'], 'The first copy always stays.',
  [PDFIUM_BG, COPY, UNDO], [('"No repeated pages"', 'Two scans of one page differ slightly; only near-identical pages count.')],
  [('A fingerprint per page', 'Each page gets a fingerprint: its text, and a tiny 16 × 16 grey picture of it. A later page whose text and picture both match an earlier one is a repeat and is removed.')])

card('poster', 'Poster', 'How does one page print across several sheets?',
  sheet((2, 2, ['1', '2', '3', '4']), 'one page, 2 × 2 sheets', 'Overlap to tape\nSheets overlap a little so\nyou trim one edge and tape\nthem together.', cut=True), 'One page enlarged across a grid of sheets.',
  ['Pick a\npage', 'Sheets\nacross', 'Enlarge &\nslice', 'Trim &\ntape'], ['organize/poster.ts', 'src/core/pages-more.ts'], 'At most 400 sheets.',
  [NEWFILE], [('"At most 400 sheets"', 'Use fewer sheets across: a tall page needs many sheets down.')],
  [('Enlarged and sliced', 'The page is enlarged so its width spans the sheets across you choose; as many rows go down as its height needs. Neighbouring sheets overlap a little for taping.')])

# ================================================================ on the page
card('annotate', 'Annotate PDF', 'What is the difference between a comment and the page?',
  on_page([('tr', 'note', 'box'), ('c', '', 'text')], ['Comments sit on top', 'highlight, pen, notes,', 'stamps and text', 'keep editable or flatten']), 'Marks sit on top of the page until you flatten them.',
  ['Pick a\ntool', 'Mark the\npage', 'Keep or\nflatten'], ['edit/annotate.ts'], 'Keys: H highlight, D pen, N note, S stamp, T text.',
  [('file', 'Marks stay editable in PDFBrick, or flatten them into the page.'), UNDO],
  [('Marks disappeared elsewhere', 'Flatten them: some readers hide comments that are not part of the page.')],
  [('On top, or part of the page', 'A comment sits on top of the page and can be moved or deleted. Flattening draws it into the page, so every reader shows it the same way.')])

card('make-fillable', 'Make a fillable form', 'How does a printed form become fillable?',
  report([('Name: ________', 'text field'), ('Date: ________', 'text field'), ('☐ Yes  ☐ No', 'tick boxes')], 'Found in the text'), 'Blank lines become fields; boxes become tick boxes.',
  ['PDFium\nreads text', 'Find ____\nand ☐', 'Add\nfields'], ['edit/make-fillable.ts', 'src/core/pages-tools.ts'], 'Form Studio can move, add and give rules to fields.',
  [PDFIUM_BG, COPY, UNDO], [('"No blank lines found"', 'A scanned form has no text yet: run Make searchable (OCR) first.')],
  [('Reading the form', 'PDFium reads the text and where it sits. Runs of underscores become text fields, and ☐ or [ ] become tick boxes.'),
   ('Then fill it', 'Fill in a form types into them, or Form Studio adjusts them.')])

card('stamp', 'Add a stamp', 'What does a rubber stamp in a PDF look like inside?',
  on_page([('tr', 'APPROVED', 'box'), ('br', '2026-12-02', 'text')], ['Drawn into the page', 'a word, the date,', 'a name or reference']), 'The stamp is drawn into the page itself.',
  ['Pick the\nword', 'Add date\nor name', 'Pick the\nspot', 'Stamp\nthe pages'], ['edit/stamp.ts', 'src/core/pages-tools.ts'], 'Approved, Paid, Draft, or your own words.',
  [COPY, UNDO], [('"Write the words first"', 'Choose a stamp, or type your own words.')],
  [('Part of the page', 'The stamp is drawn into the page, in its colour, so every reader shows it and it cannot be dragged off. Undo removes it.')])

card('header-footer', 'Header and footer', 'How do running headers get onto every page?',
  on_page([('tl', 'Report', 'text'), ('tr', '2026-12-02', 'text'), ('bl', 'report.pdf', 'text'), ('br', 'Page 2 of 9', 'text')], ['Six places', 'left, centre, right,', 'top and bottom; {page},', '{pages}, {date}, {file}']), 'Text in up to six places, filled in per page.',
  ['Type the\ntext', 'Fill in\n{page}…', 'Write on\neach page'], ['edit/header-footer.ts'], 'Any language works.',
  [COPY, LIMIT, UNDO], [('"Type at least one"', 'All six boxes were empty.'), ('Covers the text', 'Raise the distance from the edge, or use smaller text.')],
  [('Filled in per page', '{page}, {pages}, {date} and {file} become the page number, the page count, today\'s date and the file name on each page.')])

card('page-labels', 'Page labels', 'Why does a PDF reader show "iv" instead of "4"?',
  strip(['i', 'ii', '!1', '!2', '!3'], ['A-1', 'A-2'], 'front, then main section', 'or with a prefix'), 'Labels are the page numbers readers show.',
  ['Front\nsection', 'Main\nsection', 'Write the\nlabels'], ['edit/page-labels.ts', 'src/core/pages-more.ts'], 'Nothing is printed on the pages.',
  [COPY, UNDO], [('Numbers still show 1, 2, 3', 'Some readers ignore labels. Add page numbers to print them on the page.')],
  [('Labels, not ink', 'Page labels are names readers show for pages, such as i, ii, iii for the front matter and 1, 2, 3 after it. Nothing is drawn on the page.')])

card('toc', 'Table of contents', 'How can a tool write a contents page by itself?',
  report([('1  Introduction', 'page 2'), ('   1.1  Scope', 'page 3'), ('2  Results', 'page 7')], 'Headings found'), 'Headings are lines in larger text than the body.',
  ['PDFium\nreads text', 'Find big\nlines', 'Write\ncontents', 'Link each\nline'], ['edit/toc.ts', 'src/core/pages-tools.ts'], 'Click an entry to go to its page.',
  [PDFIUM_BG, COPY, UNDO], [('"No headings found"', 'All text is one size, or it is a scan: run OCR first.')],
  [('Headings by size', 'Lines in text clearly larger than the body are headings; the largest are main headings. Up to three levels.'),
   ('Linked', 'The contents page goes at the start, and each line opens its page. Running it again replaces the old contents.')])

card('auto-crop', 'Trim white margins', 'Can a tool find where the printing ends?',
  on_page([], ['Ink sets the box', 'PDFium draws each page;', 'the crop goes round', 'the ink, plus room']), 'The crop box goes round the ink, plus a little room.',
  ['PDFium\ndraws page', 'Find the\nink', 'Crop\nround it'], ['edit/auto-crop.ts', 'src/core/pages-tools.ts'], 'Margins are hidden, not deleted.',
  [PDFIUM_BG, COPY, UNDO], [('"No white margins"', 'The printing already reaches the edges.')],
  [('Hidden, not deleted', 'Only the crop box changes, so Undo or Crop PDF gives the margins back. To remove content for good, use Redact.')])

card('bookmarks', 'Edit bookmarks', 'What is a bookmark inside a PDF?',
  report([('Introduction', 'page 1'), ('  Background', 'page 2'), ('Method', 'page 4')], 'Bookmarks'), 'A title and the page it opens, nested.',
  ['Edit\ntitles', 'Set the\npages', 'Nest\nthem', 'Save'], ['edit/bookmarks.ts'], 'Or make them from headings.',
  [COPY, UNDO], [('"No headings found"', 'Text is all one size; add bookmarks by hand.'), ('Asked before saving', 'Some bookmarks open other files or actions and cannot be kept.')],
  [('From headings', 'PDFBrick can suggest bookmarks from the largest text on each page; your hand-made ones are never replaced without asking.')])

card('metadata', 'Edit metadata', 'What does a PDF say about itself?',
  report([('Title', 'Annual report'), ('Author', 'Finance team'), ('Keywords', 'budget, 2026'), ('Created with', 'Word')], 'Properties'), 'Search engines and file lists read these.',
  ['Read the\nproperties', 'Edit\nthem', 'Save'], ['edit/metadata.ts'], 'Secure Export can remove them all.',
  [COPY, UNDO], [('Old name still shows', 'Some viewers show the file name, not the title.')],
  [('Hidden but read', 'Title, author, subject, keywords and the programs that made the file are stored inside it. Readers and search engines use them.')])

card('bates', 'Bates numbering', 'How do legal files get numbers across every page?',
  on_page([('br', 'ABC000042', 'text')], ['Across every file', 'one sequence through', 'all open files,', 'in tab order']), 'One number per page, running across files.',
  ['Prefix &\ndigits', 'Number\nevery page', 'Next file\ncontinues'], ['edit/bates.ts'], 'All or nothing: no gaps.',
  [COPY, ('check', 'All or nothing: if one file fails, every file is put back.'), UNDO],
  [('"Stopped and was taken back"', 'One file could not be numbered, so none were. Its reason is in the message.')],
  [('One set', 'Numbers run through every ticked file in tab order, like a legal production set: prefix, zero-padded number, suffix.')])

card('qr', 'Add QR code', 'How small can a QR code be and still scan?',
  on_page([('br', '', 'qr')], ['Sized to scan', 'dots under about 0.3 mm', 'are too fine for phone', 'cameras: it grows']), 'Made large enough for a phone to read.',
  ['Link or\ntext', 'Make the\ncode', 'Place\nit'], ['edit/qr.ts'], 'A long link makes a bigger code.',
  [COPY, UNDO], [('"Too long for a QR code"', 'About 2,300 bytes fit. Use a shorter link.'), ('Bigger than asked', 'Its dots would be too small to scan otherwise.')],
  [('Readable on purpose', 'Each dot needs about 0.3 mm for a phone camera, plus a white border round the code. A long text needs more dots, so the code grows and the message says by how much.')])

card('add-picture', 'Add picture', 'What happens to a logo placed on a PDF?',
  on_page([('tr', '', 'pic')], ['Drawn into the page', 'PNG or JPEG, sized as', 'a share of the page,', 'see-through if you like']), 'The picture is drawn into the chosen pages.',
  ['Pick the\npicture', 'Spot &\nsize', 'Add to\npages'], ['edit/add-picture.ts', 'src/core/pages-more.ts'], None,
  [COPY, UNDO], [('"Not a PNG or JPEG"', 'Save the picture as PNG or JPEG first.')],
  [('Part of the page', 'The picture is drawn into each page you pick, at a width you set as a share of the page, at a corner or the centre.')])

card('overlay', 'Overlay PDF', 'How does a letterhead get behind every page?',
  convert('letter', 'behind or\non top', 'result', 'your pages', 'letterhead or stamp', 'each page', 'pages', 'pages'), 'Another PDF behind or on top of your pages.',
  ['Pick the\nother PDF', 'Behind or\non top', 'Page by\npage'], ['edit/overlay.ts', 'src/core/pages-more.ts'], 'Its first page on every page, or page by page.',
  [COPY, UNDO], [('Some pages left as they were', 'The overlay has fewer pages than your file.')],
  [('Behind or on top', 'Behind suits a letterhead or form background; on top suits a stamp. Opacity lets the page show through.')])

card('flatten-forms', 'Flatten forms', 'What does "flatten" mean for a form?',
  removed(['editable fields'], ['answers stay', 'printed as text'], 'gone', 'kept'), 'Answers become part of the page; nobody can change them.',
  ['Read the\nfields', 'Draw the\nanswers in', 'Remove\nthe fields'], ['edit/flatten-forms.ts', 'src/core/pages-more.ts'], None,
  [COPY, UNDO], [('"No form fields"', 'There is nothing to flatten.')],
  [('Fixed answers', 'Each field\'s answer is drawn into the page and the field removed, so the form looks the same everywhere and cannot be edited.')])

card('remove-annotations', 'Remove comments', 'Can every comment be cleared at once?',
  removed(['comments', 'highlights', 'drawn marks', 'stamps'], ['form fields', 'links (if kept)'], 'removed', 'stay'), 'Marks on top of the page go; the page stays.',
  ['Count\nthe marks', 'Remove\nthem', 'Done'], ['edit/remove-annotations.ts', 'src/core/pages-more.ts'], None,
  [COPY, UNDO], [('"No comments or marks"', 'There was nothing on top of the pages.')],
  [('What goes', 'Comments, highlights, stamps, drawn marks and their pop-ups. Form fields stay; links stay unless you untick Keep links.')])

# ================================================================ convert
card('pdf-to-ppt', 'PDF to PowerPoint', 'Can PDF pages become editable slides?',
  convert('PDF', 'PDFium reads\ntext + pictures', 'PPTX', '', '', 'editable slides', 'pages', 'pages'), 'Each page becomes a slide, text still editable.',
  ['PDFium\nreads page', 'Text &\npictures', 'One slide\na page', 'Write\n.pptx'], ['convert/pdf-to-ppt.ts', 'src/rebuild/run.ts', 'src/rebuild/pptx.ts'], 'Three looks, as in PDF to Word.',
  [PDFIUM_BG, ('bar', 'A long file shows which page it is reading.'), NEWFILE],
  [('Slides with no text', 'The PDF is a scan: run OCR first.'), ('Text moved', 'Choose "Looks like the PDF".')],
  [('Three results', 'Looks like the PDF (the page as a background, text editable on top), editable text on plain slides, or each page as a picture.')])

card('paper-to-data', 'Paper to Data', 'How does a photo of a receipt become a spreadsheet?',
  convert('receipt', 'read on\nthis computer', 'sheet', 'photo or scan', '', 'unsure cells amber', 'pic', 'doc'), 'Unsure values are marked amber to check.',
  ['Read the\npage', 'Find rows', 'Mark unsure\nvalues', 'Open\nSheets'], ['convert/paper-to-data.ts'], 'Receipt items are added up beside the printed total.',
  [('bar', 'A bar shows progress, with Stop.'), ('check', 'Unsure values can be checked one by one beside the scan.')],
  [('"No text was found"', 'A sharper scan or photo helps.'), ('Many amber cells', 'The reading was unsure: check them against the paper.')],
  [('Honest about doubt', 'Values the reader was unsure of are filled amber and listed on a "Check these" sheet with the reason. Words it was under 10% sure of are left out.')])

card('pdf-to-markdown', 'PDF to Markdown or text', 'Why turn a PDF into Markdown?',
  convert('PDF', 'headings, lists,\ntables found', '.md', '', '', 'notes, wikis, AI', 'pages', 'doc'), 'Clean text with its structure, for notes and AI tools.',
  ['PDFium\nreads text', 'Find\nstructure', 'Write\n.md or .txt'], ['convert/pdf-to-markdown.ts', 'src/rebuild/markdown.ts'], None,
  [PDFIUM_BG, NEWFILE], [('"No text"', 'It is a scan: run Make searchable (OCR) first.')],
  [('Structure kept', 'Headings, lists and tables come out as Markdown, which notes apps, wikis and AI tools read well. Or choose plain text.')])

card('to-markdown', 'Anything to Markdown', 'Why turn files into Markdown?',
  convert('files', 'headings, lists,\ntables found', '.md', 'Word, Excel, PDF', 'scans are read too', 'notes, wikis, AI', 'pages', 'doc'), 'One clean text an AI tool reads well, from almost any file.',
  ['Read each\nfile', 'Find\nstructure', 'Write\n.md'], ['convert/to-markdown.ts', 'src/formats/to-markdown.ts', 'src/formats/md-pictures.ts', 'src/formats/video.ts'], None,
  [NEWFILE], [('"No words were found"', 'The file holds no text, or a scan too faint to read.'),
    ('A video cannot be played', 'This device lacks its kind (some iPhone videos). Save it as MP4 (H.264) first.')],
  [('Any file, any size', 'Documents, sheets, slides, data, maps, packet captures, code, logs, books, mail and ZIPs, also a ZIP in a ZIP. A file with no text in it, such as a program or a 3D model, says so. A very long text shows only its beginning; Save and Copy give all of it.'),
   ('What is kept', 'Headings, lists, tables, links and notes. Fonts, colours and page layout go.'),
   ('Short videos', 'A still for each scene, under its time, with the words on the screen read. Choose its subtitles (.srt or .vtt, same name) with it, and what is said goes under each scene; sound itself is not turned into words. The first hour is looked at.'),
   ('Pictures', 'Leave them out, or keep them in a folder beside the text: as they are, smaller, in 16 greys or in black and white. Each choice shows its size. A chart a PDF draws with lines is not a picture, so it is not among them.')])

card('text-to-pdf', 'Text or Markdown to PDF', 'How does a text file become a tidy PDF?',
  convert('.md', 'headings, lists,\ncode kept', 'PDF', 'or .txt', '', 'editable first', 'doc', 'doc'), 'Markdown opens as a document; plain text as neat pages.',
  ['Read the\nfile', 'Markdown?\nA document', 'Text?\nMono pages'], ['convert/text-to-pdf.ts'], 'Notepad\'s "Unicode" files read right too.',
  [('file', 'Markdown opens as a document you can still edit; save to make the PDF.')],
  [('Odd characters', 'The file\'s encoding was unusual; UTF-8, UTF-16 and Windows-1252 are read.')],
  [('Two kinds', 'Markdown becomes a Write document (headings, lists, tables, code). Plain text (notes, logs, configs) becomes tidy monospaced pages.')])

card('dark-copy', 'Dark reading copy', 'How does a PDF become light text on dark pages?',
  convert('PDF', 'invert every\ncolour', 'dark', 'white paper', '"difference" layer', 'text still searchable', 'doc', 'doc'), 'Every colour is inverted; text stays text.',
  ['Paint paper\nwhite', 'Invert\ncolours', 'New\ntab'], ['convert/dark-copy.ts', 'src/core/pages-tools.ts'], 'Photos come out as negatives.',
  [NEWFILE], [('Photos look odd', 'They are inverted too: this copy is for reading text.')],
  [('Inverted, not redrawn', 'A white layer in "difference" mode over each page turns white to black and black to white. Text can still be searched and copied.')])

card('html-to-pdf', 'HTML to PDF', 'How does a saved web page become a PDF?',
  convert('HTML', 'Word or\nLibreOffice', 'PDF', '', 'on your PC', 'opens here', 'doc', 'doc'), 'Your Office program draws it, offline.',
  ['Make it\nself-contained', 'Office makes\nthe PDF', 'Open\nit'], ['convert/html-to-pdf.ts', 'convert/office-to-pdf.ts'], 'Windows app only.',
  [('bg', 'Office or LibreOffice works in the background, offline.'), ('file', 'Pictures and links to other sites are not fetched.')],
  [('"Was not converted"', 'Microsoft Office or LibreOffice must be installed.')],
  [('Nothing fetched', 'The page is made self-contained first, so converting reaches out to no website, no local network and no other files.')])

card('pdfa', 'PDF/A for archiving', 'What makes a PDF fit to keep for decades?',
  report([('Fonts embedded', 'checked'), ('Colour profile (sRGB)', 'added'), ('Properties as XMP', 'written'), ('Encryption', 'not allowed')], 'PDF/A-2b copy'), 'Everything needed to show it is inside the file.',
  ['Check\nfonts', 'Add colour\nprofile', 'Write\nXMP', 'Check the\ncopy'], ['convert/pdfa.ts'], 'A copy that fails its checks is not called PDF/A.',
  [NEWFILE, ('check', 'The copy is checked, and the result shown as a list.')],
  [('"Encrypted"', 'Remove the password first, then make the PDF/A.'), ('A check failed', 'Often a font that is not embedded; the list names it.')],
  [('Self-contained', 'PDF/A forbids anything a future reader might lack: fonts must be inside, colours need a profile, and no encryption.')])

card('grayscale', 'Grayscale or picture copy', 'How do you make a black-and-white copy for printing?',
  convert('colour', 'take the\ncolour away', 'gray', '', 'text stays text', 'about the same size', 'doc', 'doc'), 'Grayscale keeps text sharp; picture copy flattens pages.',
  ['Pick the\nkind', 'Gray or\npictures', 'New\ntab'], ['optimize/grayscale.ts'], 'Bookmarks and page labels still fit.',
  [NEWFILE, PDFIUM_BG], [('"Page is too large"', 'Choose a lower picture quality.')],
  [('Two copies', 'Grayscale keeps text, lines and size and only removes colour. The picture copy flattens each page into a picture, in colour, at 100, 150 or 300 dpi.')])

card('repair', 'Repair PDF', 'Can a broken PDF be fixed?',
  convert('broken', 'PDFium reads\nleniently', 'fixed', 'damaged index', 'rebuilds the table', 'clean copy', 'doc', 'doc'), 'A clean copy with a rebuilt index of its parts.',
  ['Read it\nleniently', 'Rebuild the\nindex', 'Write a\nclean copy'], ['optimize/repair.ts'], None,
  [PDFIUM_BG, NEWFILE], [('"Could not be repaired"', 'Too much of the file is missing.'), ('Saved, not opened', 'Readers open it, but PDFBrick cannot edit it.')],
  [('The index', 'A PDF ends with a table saying where each part is. Damage there makes readers fail; PDFium finds the parts anyway and writes a new table.')])

card('clean-scans', 'Clean up scans', 'How does a grey, crooked scan become clean?',
  convert('scan', 'straighten,\nwhiten paper', 'clean', 'crooked, grey', '', 'sharp ink', 'pic', 'doc'), 'Straightened, paper whitened, ink deepened.',
  ['Straighten', 'Whiten\npaper', 'Deepen\nink', 'Page as\npicture'], ['optimize/clean-scans.ts'], 'Pages with text are left alone unless you say.',
  [('bar', 'Page by page, said as it goes.'), COPY, UNDO],
  [('"Every chosen page has text"', 'Untick the box about text to clean them anyway.')],
  [('Paper, not colour', 'The paper\'s brightness around each point is measured and divided out, so shadows go and colour stays colour. Optional black and white.')])

card('tables-to-excel', 'Tables to Excel', 'How does a table in a PDF become cells?',
  report([('Item  ·  Qty  ·  Price', 'one row'), ('Paper  ·  4  ·  12.00', 'one row'), ('Ink  ·  2  ·  38.50', 'one row')], 'Lined-up text'), 'Text lined up in columns becomes cells.',
  ['PDFium\nreads text', 'Find\ncolumns', 'Rows &\ncells', '.xlsx\nor CSV'], ['optimize/tables-to-excel.ts', 'src/rebuild/run.ts'], 'The same as PDF to Excel.',
  [PDFIUM_BG, NEWFILE], [('"No text was found"', 'It is a scan: run OCR first.')],
  [('Same engine', 'This is PDF to Excel under another name: text that starts at the same places line after line is a table.')])

card('chart-data', 'Chart to table', 'Can a drawn chart give its numbers back?',
  report([('North', '12', 0.48), ('South', '18', 0.72), ('West', '25', 1)], 'Bar height, read as a number', bars=True), 'Each bar is measured against the axis.',
  ['Find bars\nand lines', 'Read the\naxis', 'Measure\neach one', 'Table\nor CSV'], ['optimize/chart-data.ts', 'src/inspect/chart-data.ts'], 'Values are estimates. Check the ones that matter.',
  [('file', 'Only reads the page in view. Your file stays as it is.')],
  [('"No bar or line chart"', 'The chart is a picture, such as a scan. Only drawn charts can be read.'), ('"Stacked chart"', 'Stacked bars, log scales and two charts on one page are not read.')],
  [('Measured, not guessed', 'A chart in a PDF is often drawn as boxes and lines. PDFBrick measures them and compares them with the numbers written on the axis.'),
   ('How close it gets', 'The table says how far off a value may be. Without numbers on the axis, each value is its share of the tallest bar.')])

card('extract-images', 'Extract images', 'Are the pictures in a PDF the originals?',
  convert('PDF', 'find each\npicture', 'JPG', '', 'its own pixels', 'JPEG or PNG', 'pages', 'doc'), 'Each picture saved at its own resolution.',
  ['Find\npictures', 'Read their\npixels', 'Save in\na zip'], ['optimize/extract-images.ts'], 'Cut-out logos keep their see-through parts.',
  [NEWFILE, ('check', 'Sizes are checked against the data, so a broken file cannot freeze it.')],
  [('Some skipped', 'Unusual picture formats; PDF to images saves whole pages instead.')],
  [('The real pictures', 'Pictures are saved as stored in the file, not as screenshots of pages: a JPEG exactly as it is, others as PNG with their transparency.')])

card('extract-attachments', 'Extract attachments', 'Can a PDF carry other files?',
  convert('PDF', 'files inside', 'files', 'with attachments', '', 'saved in a zip', 'doc', 'pages'), 'Files carried inside the PDF, saved out.',
  ['Find\nattachments', 'Save\nthem'], ['optimize/extract-attachments.ts'], 'Open files from unknown senders with care.',
  [NEWFILE], [('"No attachments"', 'This PDF carries no files.')],
  [('Inside the file', 'A PDF can carry other files, such as the spreadsheet behind a report. They are saved out exactly as stored.')])

card('add-attachments', 'Add attachments', 'Why attach files inside a PDF?',
  convert('report', 'files carried\ninside', 'PDF', '+ spreadsheet', '', 'one file to send', 'doc', 'doc'), 'The source files travel with the PDF.',
  ['Pick\nfiles', 'Attach\nthem'], ['optimize/add-attachments.ts', 'src/core/pages-more.ts'], 'Extract attachments takes them out.',
  [COPY, UNDO], [('File too big', 'Attachments add their full size to the PDF.')],
  [('One file', 'Attach the spreadsheet or source behind a report so it travels with it.')])

card('word-count', 'Word count', 'How long does this PDF take to read?',
  report([('Words', '12,480', 1), ('Pages', '36', .3), ('Reading time', '54 min', .5)], 'Counted', bars=True), 'Words, characters, pages, and reading time.',
  ['PDFium\nreads text', 'Count', 'Show'], ['optimize/word-count.ts', 'src/core/pages-tools.ts'], 'Reading time at 230 words a minute.',
  [PDFIUM_BG], [('Zero words', 'The page may be a scan, a picture or blank. Check it visually; use OCR when there is text inside an image.')],
  [('Per page too', 'The words on each page are listed, so empty or scanned pages show up.')])

card('page-sizes', 'Page sizes', 'Are all the pages in a PDF the same size?',
  report([('Pages 1–12', 'A4, portrait'), ('Page 13', 'A3, landscape'), ('Pages 14–20', 'Letter')], 'Sizes'), 'Each size named, with the pages that have it.',
  ['Read each\npage', 'Name the\nsize', 'Show'], ['optimize/page-sizes.ts', 'src/core/pages-more.ts'], 'Fit pages to paper evens them out.',
  [('bg', 'Quick: sizes are read, not drawn.')], [('"Custom"', 'Not a standard paper size; the measurement is shown.')],
  [('Before printing', 'A mixed file prints oddly. Fit pages to paper scales every page to one size.')])

card('list-links', 'List links', 'Where does every link in this PDF go?',
  report([('page 2', 'https://example.org'), ('page 5', 'mailto:help@…'), ('page 9', 'written in text')], 'Links'), 'Clickable links and addresses written in text.',
  ['Find link\nareas', 'Find typed\naddresses', 'List in\norder'], ['optimize/list-links.ts'], 'Save the list as CSV.',
  [PDFIUM_BG], [('"Nothing found"', 'No links and no web addresses in the text.')],
  [('Both kinds', 'Clickable link areas and web addresses written in the text, in page order, so you can check where each goes before clicking.')])

# ================================================================ protect
card('sign-cert', 'Sign with certificate', 'What does a digital signature prove?',
  report([('Signed by', 'certificate holder'), ('Signed bytes', 'locked by a hash'), ('Earlier signatures', 'stay valid')], 'Digital signature'), 'It proves the signed part has not changed since.',
  ['Your .p12\nor .pfx', 'Hash the\nfile', 'Sign the\nhash', 'Add as an\nupdate'], ['protect/sign-cert.ts', 'src/secure/sign-pdf.ts'], 'Certificate and password never leave this computer.',
  [('file', 'Added as an update: earlier signatures stay byte for byte.'), ('check', 'Drawings being edited are saved in first, so they are signed too.')],
  [('"Not valid today"', 'The certificate has expired or starts later.'), ('"Not signed"', 'Wrong certificate password, or not a .p12/.pfx file.')],
  [('Proof, not a picture', 'A digital signature locks a fingerprint (hash) of the signed bytes with your certificate. Change one byte and the check fails.'),
   ('Incremental', 'It is appended to the file, so what was there before stays exactly as it was.')])

card('check-signatures', 'Check signatures', 'Is this signed PDF still as it was signed?',
  report([('Signature 1', 'intact'), ('Changed after?', 'no'), ('Trusted signer?', 'your call')], 'Checked here'), 'Intact means unchanged and from that certificate.',
  ['Find each\nsignature', 'Check its\nbytes', 'Check its\ncertificate', 'Say what\nit means'], ['protect/check-signatures.ts', 'src/secure/sign-pdf.ts'], None,
  [('bg', 'Checked on this computer, offline.')], [('"No digital signatures"', 'A drawn signature is a picture, not a digital signature.')],
  [('What "intact" means', 'The signed bytes are unchanged and the signature belongs to that certificate. It does not say the signer is trusted: PDFBrick keeps no list of authorities.')])

card('accessibility', 'Check accessibility', 'Can a screen reader read this PDF?',
  report([('Real text', 'passed'), ('Title', 'needs attention'), ('Tagged structure', 'failed'), ('Pictures described', 'check yourself')], 'What assistive tools need'), 'Each gap with what to do about it.',
  ['Read the\ntext', 'Check what\nreaders need', 'Say what\nto do'], ['protect/accessibility.ts', 'src/inspect/a11y.ts'], None,
  [PDFIUM_BG], [('Many items "check yourself"', 'Some things need a person: is the reading order right, are pictures described.')],
  [('For screen readers', 'Real text, a title and language, tags that give the reading order, descriptions for pictures, and named form fields.')])

card('secure-export', 'Secure Export', 'What hides in a PDF before you share it?',
  removed(['author, dates, history', 'scripts and actions', 'attached files', 'hidden layers', 'invisible text'], ['what you see'], 'removed', 'kept'), 'A clean copy, checked again before you get it.',
  ['Choose what\nto remove', 'Make a\nclean copy', 'Detective\nchecks it'], ['protect/secure-export.ts', 'src/secure/clean.ts'], 'The file open here is not changed.',
  [NEWFILE, ('check', 'The copy is checked again; anything still there is listed.')],
  [('"Still in the copy"', 'You chose not to remove those parts.'), ('OCR text gone', 'Invisible text includes the search layer of scans; untick it to keep search.')],
  [('Old versions too', 'Earlier versions saved inside the file and unused parts are always removed, so deleted text cannot be dug out.')])

# ================================================================ studios and photos
card('factory', 'Document Factory', 'How do you make 200 letters from one template?',
  convert('{{name}}', 'one copy\nper row', '200', 'template', 'spreadsheet rows', 'PDFs', 'doc', 'pages'), 'Placeholders filled from each row.',
  ['Template\nwith {{…}}', 'Spreadsheet', 'Check\nrows', 'One PDF\nper row'], ['automate/factory.ts'], 'Column names are the placeholders.',
  [('check', 'Rows with an empty cell are found before anything is made.'), NEWFILE],
  [('Rows with empty cells', 'Make them anyway, or leave them out.'), ('Placeholder not filled', 'Its name must match a column name exactly.')],
  [('Mail merge', 'Each {{placeholder}} is replaced by that row\'s value: letters, invoices, certificates, labels. One PDF per row, or one with every row.')])

card('form-studio', 'Form Studio', 'How is a fillable form built?',
  report([('Name', 'text, needed'), ('Qty × Price', 'worked out'), ('VAT number', 'shows if business')], 'Fields and rules'), 'Fields, what they accept, and when they show.',
  ['Place\nfields', 'Set\nrules', 'Suggest from\nthe page', 'Save'], ['forms/studio.ts', 'src/forms/studio.ts'], 'Answers in or out as JSON, CSV or XFDF.',
  [COPY, ('undo', 'Saving is one change: Undo takes it all back.')],
  [('A rule does not work', 'Field names in formulas must match exactly.')],
  [('Rules', 'What a field accepts, whether it is needed, how it is worked out (Qty * Price), and when it shows.')])

card('fill-many', 'Fill forms from a spreadsheet', 'How do you fill one form 100 times?',
  convert('form', 'one copy\nper row', '100', '+ spreadsheet', 'columns = fields', 'filled PDFs', 'doc', 'pages'), 'Each row fills a copy; answers checked first.',
  ['Form +\nsheet', 'Work out\n& check', 'One PDF\nper row', 'Lock\nanswers?'], ['forms/fill-many.ts'], 'Column names are the field names.',
  [('check', 'Rows with an answer that does not fit are listed first.'), NEWFILE],
  [('Rows listed', 'An answer does not fit its field (a number, an email).'), ('Field left empty', 'Its column name must match the field name.')],
  [('Locked or open', 'Answers can be flattened so nobody changes them, and each file named by a column.')])

card('form-data', 'Form answers in and out', 'How do answers move between a form and a file?',
  convert('form', 'name =\nanswer', 'answers', 'PDF fields', 'out, or back in', 'JSON, CSV, XFDF, FDF', 'doc', 'doc'), 'Each answer goes by its field\'s name.',
  ['Read the\nfields', 'Save\nanswers', 'Or pick\na file', 'Matching\nfields filled'], ['forms/form-data.ts', 'src/forms/data.ts', 'src/forms/xfa.ts'], 'Answers that match no field are counted.',
  [NEWFILE, ('undo', 'Putting answers in is one change: Undo takes it back.')],
  [('No answers match', 'The file\'s names must be the form\'s field names; some of them are shown.'), ('Not filled', 'The field is locked, or cannot take that answer.')],
  [('Four kinds of file', 'JSON for programs, CSV for a spreadsheet, XFDF and FDF for other PDF programs.'),
   ('XFA forms', 'A static one is filled like any form. A dynamic one can only be filled in Adobe Acrobat and Reader; the answers it holds can still be saved.')])

card('compare-forms', 'Compare filled forms', 'Where do several filled forms disagree?',
  report([('Total', '3 of 5 agree', .6), ('Date', '5 of 5 agree', 1), ('Signed', '4 of 5 agree', .8)], 'Field by field', bars=True), 'Disagreements first, with how many agree.',
  ['Read each\nform', 'Line up\nfields', 'Differences\nfirst'], ['forms/compare.ts'], 'Save the table as CSV.',
  [('bg', 'Reads the answers; no file is changed.')], [('Fields do not line up', 'The copies must be the same form.')],
  [('At a glance', 'Copies of one form side by side; fields that differ come first, with a bar showing how many copies agree.')])

card('workflow', 'Workflow Studio', 'How do you run the same steps on 100 files?',
  report([('1  Compress', 'Recommended'), ('2  Add page numbers', 'bottom centre'), ('3  Add password', 'asked once')], 'A saved chain'), 'Build the chain once, run it on any number of files.',
  ['Add\nsteps', 'Save the\nchain', 'Run on\nfiles', 'Or watch\na folder'], ['automate/workflow.ts', 'src/workflow/studio.ts'], None,
  [('bar', 'Files one after another, each through every step.')],
  [('A step failed on a file', 'That file is named with the reason; the others go on.')],
  [('Reusable', 'A chain of the same tools you use by hand, saved and run on many files, or on every PDF put in a watched folder.')])

card('screenshots', 'Screenshot Studio', 'How do screenshots become a how-to guide?',
  convert('screens', 'mark up,\nblack out', 'guide', 'take or paste', 'boxes, arrows, steps', 'numbered document', 'pic', 'doc'), 'Mark up, hide what is private, number the steps.',
  ['Take or\npaste', 'Mark up', 'Black out\nprivate', 'Make a\nguide'], ['capture/screenshots.ts', 'src/capture/studio.ts'], 'Nothing leaves this computer.',
  [('bg', 'Taken and edited on this computer.')], [('Capture refused', 'Windows + Shift + S, then Ctrl+V here.')],
  [('From screens to steps', 'Take the screen, a window or a tab, or paste. Add boxes, arrows and numbered steps, black out what is private, read text with OCR, then make a numbered how-to.')])

card('photo-map', 'Photos on a map', 'How does a photo know where it was taken?',
  convert('photo', 'GPS saved\nin the photo', 'map', 'JPEG, HEIC, RAW', '', 'joined in order', 'pic', 'doc'), 'The phone saved the place; PDFBrick draws it.',
  ['Read the\nGPS', 'Place each\nphoto', 'Join in\norder taken'], ['convert/photo-map.ts'], 'Nothing goes online.',
  [('bg', 'Photos are only read, never changed or uploaded.')], [('Some had no place', 'Location was off when they were taken.')],
  [('Saved in the photo', 'Phones store GPS coordinates inside each photo. PDFBrick reads them and draws each photo at its place, joined in the order taken.')])

card('photo-details', 'Photo details', 'What does a photo say about itself?',
  report([('Camera', 'phone camera'), ('Lens', '25 mm, f/1.7'), ('Taken', '2026-11-03 14:12'), ('Place', '45.3, -75.9')], 'Read from one photo'), 'Camera, settings, time and place, as rows.',
  ['Read each\nphoto', 'One row\neach', 'Open in\nSheets'], ['convert/photo-details.ts'], 'Up to 500 photos at a time.',
  [('bg', 'Photos are only read, never changed.'), ('check', 'Their text is kept as text, never run as a formula.')],
  [('Empty rows', 'Those photos had no details saved.')],
  [('Hidden details', 'Cameras save the model, lens, exposure, time and often the place inside each photo. Images to PDF leaves these out of PDFs.')])

# ================================================================ web pages and values from many files
card('web-studio', 'Web Studio', 'How do you change a web page without breaking its code?',
  convert('page', 'only what\nyou changed', 'page', 'your .html', 'by sight or as code', 'same file, small change', 'doc', 'doc'), 'Untouched parts are written back exactly as they were.',
  ['Open or\npick a template', 'Edit by\nsight or code', 'Check phone\nand tablet', 'Save'], ['src/web/studio.ts', 'src/web/source.ts', 'edit/web-studio.ts'], 'Scripts in the page never run here.',
  [('check', 'Scripts, frames and handlers stay out of the editor and are put back as they were.'), ('undo', 'Undo takes back each change while the page is open.')],
  [('"Could not be opened"', 'A page made of frames has no body to edit.'), ('A picture is blank', 'Pictures from the internet are not loaded. Add it with Picture.')],
  [('Only what changed', 'Every part of the page you did not touch is copied back from the file as it was: its spacing, comments and quotes. A style you set on one element goes into its own style attribute.'),
   ('Nothing runs', 'Scripts, frames and event handlers are kept out of the editor and put back on save. Nothing is fetched from the internet.')])

card('collect', 'Collect values from files', 'How do the values in many files become one table?',
  report([('inv-101.pdf', 'Acme · 52.50'), ('inv-102.pdf', 'Brick Co · 300.00'), ('quote.docx', 'Delta · 1,240.00')], 'One row a file'),
  'One row a file; each value keeps where it came from.',
  ['Open the\nfiles', 'Pick the\ncolumns', 'Fill gaps\nwith AI?', 'Sheet or\ndocument'], ['src/workspaces/collect.ts', 'src/inspect/collect.ts', 'automate/collect.ts'], 'Label spellings are matched: Invoice No. and invoice #.',
  [('bg', 'Read on this computer. AI is asked only when you choose, and shows what it sends.'), NEWFILE],
  [('A file shows no values', 'A scan has no text: make it searchable (OCR) first.'), ('A column is empty', 'That file names it differently: add the name it uses.')],
  [('What is found', '"Label: value" lines, tables of labels and values, form fields, totals, and lists of line items, where one file gives a row for each line.'),
   ('AI only when asked', 'A value from the AI is kept only when the file says it word for word, and it is marked so you can check it.')])

# ================================================================ certificates
card('cert-lock', 'Lock for certificates', 'How can a file open for certain people without a password?',
  convert('your PDF', 'their public\ncertificates', 'locked', 'open here', 'one key for each', 'only they open it', 'doc', 'doc'), 'Each person opens it with their own certificate.',
  ['Choose their\ncertificates', 'Choose what\nis allowed', 'Lock it\nhere', 'Send\nthe copy'], ['protect/cert-lock.ts', 'src/secure/cert-lock.ts', 'src/secure/cert-unlock.ts'], 'Add your own certificate too, or you cannot open the copy yourself.',
  [('bg', 'The document is locked on this computer.'), NEWFILE],
  [('A certificate is refused', 'It has expired, is not valid yet, or its key is not RSA. The message says which. Ask for one that is valid today.'), ('Someone cannot open it', 'They need the private certificate file (.p12 or .pfx) that belongs to the one you chose.')],
  [('What to ask people for', 'Their public certificate: a .cer, .crt, .pem, .der, .p7b or .p7c file. It is safe to send by e-mail. The private one never leaves them. If PDFBrick says a certificate is made for signing only, some PDF readers may not open the copy with it.'),
   ('How it is locked', 'AES-256, with the key to the document locked once for each person. This is a standard kind of lock that other PDF readers know too.'),
   ('What it cannot do', 'A copy cannot be taken back later. For that, use Protect for people.')])

# ================================================================ a rights server
card('protect-people', 'Protect for people', 'How can a PDF open for some people and not for others?',
  convert('your PDF', 'the server\nhas the key', 'opened', 'locked with its own key', 'asked each time', 'for people you chose', 'doc', 'doc'), 'The file travels locked; the key stays on your server.',
  ['Choose\npeople', 'Lock it\nhere', 'Send\nthe copy', 'Take access\naway later'], ['protect/rights.ts', 'src/rights/client.ts', 'src/rights/format.ts', 'src/rights/licence.ts'], 'It opens in PDFBrick, or in a browser on your server\'s page. For other PDF readers, use Add password.',
  [('bg', 'The document is encrypted on this computer and never sent to the server.'), NEWFILE],
  [('"The server does not answer"', 'Check the address and the connection. Nothing is saved until the server has the key.'), ('Someone cannot open it', 'They need an account on your server, and access that has not ended.')],
  [('What the server gets', 'Its title, its key and the names of the people. The document itself stays on your computer and in the copies you send.'),
   ('Taking access away', 'It counts within about 5 minutes for a copy that is open online. For a person reading without the server it counts when the offline time you allowed ends.'),
   ('What it cannot do', 'Nothing can take back what a person has already printed, copied or photographed. If the server and its backup are lost, nobody can open the document again.')])
