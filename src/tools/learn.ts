// "Learn how this tool works": what each tool does to a file, step by step, the method by name, where it runs, and
// the code that does it. Short lines with real depth: the point is trust, so every line here must be true of the
// code it names. When a tool changes, its entry changes with it (tests/learn.test.ts checks the code paths exist).
// Tools without an entry still get a page: what they do, where they run, and their code.

export interface Learn {
  /** The steps, in order: icon name (ui/rows.ts), a 1–2 word label for the picture, and one or two short lines. */
  steps: [icon: string, short: string, line: string][];
  /** The method by name: algorithms, formats and libraries, one short line each. */
  method: string[];
  /** What to expect, and when it will not help. */
  expect: string;
  /** The files that do it, from the repository root. */
  code: string[];
  /** The Windows app only (needs a program on the PC). */
  desktop?: boolean;
}

export const LEARN: Record<string, Learn> = {
  merge: {
    steps: [
      ['open', 'Your PDFs', 'Each PDF is read into this browser’s memory. Nothing is sent anywhere.'],
      ['merge', 'Copy pages', 'Every page is copied into one new file with its fonts, pictures and links, in the order you chose.'],
      ['save', 'New PDF', 'The new file is written and handed to you.'],
    ],
    method: [
      'pdf-lib’s copyPages: pages are copied as they are, not drawn again.',
      'Nothing is re-compressed, so text and pictures keep their exact quality.',
    ],
    expect: 'The new file is about the size of the parts added together.',
    code: ['src/core/ops.ts', 'src/tools/organize/merge.ts'],
  },
  split: {
    steps: [
      ['open', 'Your PDF', 'The file is read into this browser’s memory.'],
      ['cut', 'Find cuts', 'Every few pages, under a size, or at blank separator pages: you choose.'],
      ['pages', 'Copy pages', 'Each part gets its own pages copied into a new PDF.'],
      ['zip', 'One zip', 'The parts come back together in one zip file.'],
    ],
    method: [
      'Under a size: the most pages that fit is found by halving (binary search), trying a real file each time.',
      'Blank separators: each page is drawn small; less than 0.3% dark dots means blank.',
      'Pages are copied with pdf-lib, not drawn again, so nothing loses quality.',
    ],
    expect: 'The parts together are a little larger than the original, because each carries its own fonts.',
    code: ['src/tools/organize/split.ts', 'src/core/pages-more.ts', 'src/core/ops.ts'],
  },
  compress: {
    steps: [
      ['open', 'Your PDF', 'The file is read into this browser’s memory.'],
      ['picture', 'Find pictures', 'Every picture bigger than 200 × 200 dots is looked at. Text and drawings are not touched.'],
      ['shrink', 'Scale down', 'Pictures wider than needed are scaled: longest side 2200 dots (Recommended), 4000 (Light) or 1300 (Strong).'],
      ['chip', 'Re-encode', 'Each is saved again as JPEG at 72% quality (85% Light, 55% Strong).'],
      ['check', 'Keep if smaller', 'A new picture is kept only if it is at least 10% smaller. Unused parts of the file are removed.'],
      ['save', 'Smaller PDF', 'The file is written packed (object streams) and handed to you.'],
    ],
    method: [
      'JPEG is lossy: the picture is cut into 8 × 8 blocks, each turned into patterns of detail (the discrete cosine transform), and the finest detail, which the eye barely sees, is rounded away.',
      'The browser’s own JPEG encoder does it (canvas convertToBlob), on your device.',
      'CMYK and masked pictures are left alone, so colours and cut-outs never shift.',
      'Text, fonts and vector drawings stay exact: only pictures change.',
    ],
    expect: 'Scans and photo-heavy files shrink a lot. A file of plain text barely changes: there is nothing lossy to remove.',
    code: ['src/tools/optimize/compress.ts', 'src/core/gc.ts'],
  },
  'pdf-to-word': {
    steps: [
      ['open', 'Your PDF', 'The file is read into this browser’s memory.'],
      ['text', 'Read text', 'PDFium reads every word with its place, size and font.'],
      ['fields', 'Rebuild', 'Words become lines and paragraphs, aligned text becomes tables, pictures keep their place.'],
      ['doc', 'Word file', 'A .docx is written: a zip of XML, the format Word itself uses.'],
    ],
    method: [
      'A PDF has no paragraphs, only words placed on a page. They are grouped back from their positions.',
      'Three results: editable flowing text, a look-alike with everything in place, or an exact copy.',
      'Built by PDFBrick’s own Word writer, without Word or any service.',
    ],
    expect: 'Text files convert well. A scan has no text to read: run Make searchable (OCR) first.',
    code: ['src/rebuild/run.ts', 'src/rebuild/extract.ts', 'src/rebuild/docx.ts'],
  },
  'office-to-pdf': {
    steps: [
      ['open', 'Your file', 'A Word, PowerPoint, Excel or web page file on your PC.'],
      ['shield', 'Made safe', 'A web page first loses scripts and outside links, so nothing is fetched while converting.'],
      ['office', 'It is drawn', 'Office (or LibreOffice) on your PC makes the PDF; without them, PDFBrick lays out Word, PowerPoint and Excel itself.'],
      ['pdf', 'Your PDF', 'The PDF opens in PDFBrick.'],
    ],
    method: [
      'Office (or LibreOffice when Office is not there) does the conversion, so the layout matches what you see in it.',
      'It is started hidden, with its macros switched off, and closed afterwards.',
      'Without them (and in the web and phone apps), PDFBrick lays out .docx, .pptx, .xlsx and .csv with Write, Slides and Sheets, and says so.',
    ],
    expect: 'With Office, the PDF looks like the file does in Office. Laid out by PDFBrick, it can differ a little. Old .doc, .ppt and .xls files need Office.',
    code: ['src/tools/convert/office-to-pdf.ts', 'src-tauri/src/office.rs', 'src/office/own-pdf.ts'],
  },
  'images-to-pdf': {
    steps: [
      ['picture', 'Your pictures', 'Each picture is read in this browser.'],
      ['check', 'As they are', 'PNG and JPEG go into the PDF unchanged, byte for byte.'],
      ['chip', 'Others', 'Other kinds are drawn once and saved as JPEG at 92% quality.'],
      ['pdf', 'One PDF', 'Each picture becomes a page: fitted, A4 or Letter.'],
    ],
    method: [
      'PNG and JPEG are embedded without re-compressing, so no quality is lost.',
      'The size a picture was made at (its dpi, from the file header) sets its real size on the page.',
    ],
    expect: 'The PDF is about the size of the pictures together.',
    code: ['src/tools/convert/images-to-pdf.ts'],
  },
  'pdf-to-images': {
    steps: [
      ['open', 'Your PDF', 'The file is read into this browser’s memory.'],
      ['picture', 'Draw pages', 'PDFium draws each page at the resolution you pick, 72 to 600 dpi.'],
      ['chip', 'Encode', 'Each page is saved as PNG, JPEG (90%) or WebP.'],
      ['zip', 'One zip', 'The pictures come back together in one zip file.'],
    ],
    method: [
      'PDFium is an open-source PDF engine, built here for the browser (WebAssembly).',
      'PNG is lossless, so text stays sharp. JPEG and WebP are smaller and suit photos.',
    ],
    expect: '150 dpi suits screens, 300 dpi suits printing. A very large page at 600 dpi may be too big for the browser.',
    code: ['src/tools/convert/pdf-to-images.ts'],
  },
  sign: {
    steps: [
      ['pen', 'Draw or type', 'Draw with a finger, pen or mouse, or type your name.'],
      ['shrink', 'Trim', 'The signature is cut to its ink, on a see-through background.'],
      ['draw', 'Place it', 'It lands on the page in view, where you move and size it.'],
      ['save', 'Save', 'It becomes part of the page when you save.'],
    ],
    method: [
      'The signature is a picture (PNG), like signing a printed copy.',
      'Your last signature is kept in this browser only, so you can reuse it. Clear it in Settings.',
      'For a signature that proves who signed, use Sign with a certificate.',
    ],
    expect: 'Fine for everyday forms and letters. Some official papers need a certificate signature.',
    code: ['src/app/sign.ts', 'src/tools/edit/sign.ts'],
  },
  'fill-form': {
    steps: [
      ['fields', 'Find fields', 'Every fillable field in the PDF is listed in one place.'],
      ['text', 'Your answers', 'You type, pick and tick. Totals are worked out and checked as you go.'],
      ['check', 'Check', 'Answers that do not fit (a number, an email, a needed answer) are pointed out.'],
      ['save', 'Saved in', 'Your answers are written into the form, which stays fillable.'],
    ],
    method: [
      'The PDF’s own form (AcroForm) is filled with pdf-lib, not a picture laid on top.',
      'Rules added in Form Studio (sums, checks, fields shown only when needed) are followed.',
    ],
    expect: 'Works with forms that have real fields. A scanned form has none: use Edit or sign to write on it.',
    code: ['src/tools/edit/fill-form.ts', 'src/core/pages-tools.ts', 'src/forms/model.ts'],
  },
  organize: {
    steps: [
      ['pages', 'See pages', 'Every page is drawn small by PDFium.'],
      ['draw', 'Arrange', 'Drag to reorder, turn or remove pages.'],
      ['save', 'Apply', 'The pages are put back in the new order.'],
    ],
    method: [
      'Pages are moved, not drawn again: pdf-lib removes them and adds them back in order.',
      'Turning sets the page’s rotation, so nothing loses quality.',
    ],
    expect: 'Instant, even for long files. Undo puts the old order back.',
    code: ['src/workspaces/home.ts', 'src/core/ops.ts'],
  },
  rotate: {
    steps: [
      ['pages', 'Pick pages', 'The selected pages, or the page in view.'],
      ['rotate', 'Turn', 'A quarter turn either way, or a half turn.'],
      ['save', 'Done', 'Each page’s rotation setting is changed.'],
    ],
    method: [
      'A PDF page has a rotation setting; only that number changes (pdf-lib setRotation).',
      'The content itself is not drawn again, so nothing loses quality.',
    ],
    expect: 'Instant, and the file size does not change.',
    code: ['src/core/ops.ts', 'src/tools/organize/rotate.ts'],
  },
  ocr: {
    steps: [
      ['open', 'Your scan', 'Pages that already have text are skipped.'],
      ['picture', 'Draw page', 'Each page is drawn at 300 dpi (at most 12 megapixels for very large pages).'],
      ['chip', 'Read', 'Tesseract finds each word and where it sits.'],
      ['text', 'Invisible text', 'The words are laid on the page as invisible text, exactly over the picture.'],
      ['search', 'Searchable', 'The page looks the same, but you can now search and copy it.'],
    ],
    method: [
      'Tesseract is an open-source reader that uses a neural network (LSTM), running here as WebAssembly.',
      'The Windows app carries its language files, so it works with no internet. PDFBrick Web downloads a language the first time it is used, then keeps it.',
      'The text uses PDF’s invisible text mode, sized to each word, so selection matches the picture.',
    ],
    expect: 'Clean, straight scans read best. Handwriting and very small print may come out wrong.',
    code: ['src/tools/optimize/ocr.ts', 'src/tools/_text.ts'],
  },
  protect: {
    steps: [
      ['lock', 'Your password', 'You choose a password to open the file (at least 6 characters).'],
      ['fields', 'Permissions', 'Choose whether printing, copying and changes are allowed.'],
      ['chip', 'Encrypt', 'PDFium encrypts the file with AES.'],
      ['save', 'Protected copy', 'A protected copy is saved. The open file stays unlocked.'],
    ],
    method: [
      'AES encryption: without the password, the contents are unreadable data.',
      'Permissions are honoured by PDF readers, but they are a request: the open password is what really protects.',
      'Nobody, PDFBrick included, can open the file without the password. Write it down.',
    ],
    expect: 'Opens in any PDF reader that asks for the password.',
    code: ['src/tools/protect/protect.ts'],
  },
  unlock: {
    steps: [
      ['lock', 'Your file', 'A PDF that asks for a password.'],
      ['text', 'Your password', 'You type the password you were given.'],
      ['unlock', 'Remove lock', 'PDFium opens it and removes the encryption.'],
      ['save', 'Unlocked copy', 'An unlocked copy opens. The original stays as it was.'],
    ],
    method: [
      'It needs the real password: PDFBrick does not guess or break passwords.',
      'The unlocked copy is saved by PDFium without encryption.',
    ],
    expect: 'Works when you know the password. Without it, the file cannot be opened.',
    code: ['src/tools/protect/unlock.ts'],
  },
  redact: {
    steps: [
      ['search', 'Mark', 'Drag over areas, or find words and patterns such as emails and phone numbers.'],
      ['text', 'Remove text', 'The text under each mark is taken out of the page by PDFium, not just covered.'],
      ['blackout', 'Black out', 'Pictures under a mark are blacked out in their own dots; notes over it are removed.'],
      ['check', 'Read back', 'The result is read again to prove nothing under the marks can be found or copied.'],
    ],
    method: [
      'A black box alone hides nothing: the text stays underneath and can be copied. This removes it.',
      'If a picture cannot be edited, that page becomes a picture, so nothing survives under the marks.',
      'The check reads the new file the way anyone else would, before it replaces yours.',
    ],
    expect: 'You see a pass or fail report. Keep your original if you may need the hidden parts again.',
    code: ['src/secure/redact.ts', 'src/workspaces/redact.ts'],
  },
  'form-data': {
    steps: [
      ['open', 'Open the form', 'Its fields and what is filled in them are read on your device.'],
      ['save', 'Answers out', 'Saved as JSON, CSV, XFDF or FDF, each answer under its field’s name.'],
      ['fillForm', 'Or answers in', 'Pick such a file: each answer goes into the field with the same name.'],
      ['check', 'See the count', 'You are told how many fields were filled, and which could not take their answer.'],
    ],
    method: [
      'CSV opens in a spreadsheet; XFDF and FDF are the formats other PDF programs use.',
      'A static XFA form is filled like any form. A dynamic one can only have its answers saved.',
    ],
    expect: 'Names must match: an answer whose name is not a field of the form is left out and counted.',
    code: ['src/tools/forms/form-data.ts', 'src/forms/data.ts', 'src/forms/xfa.ts'],
  },
};

export const SOURCE = 'https://github.com/adeeb111/PDFBrick/blob/main/';
