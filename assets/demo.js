/* The demo of the PDFBrick Windows app (demo.html). A simulated PC with made-up files: it opens nothing on the
   visitor's device, stores nothing and sends nothing. Every result shown was taken from PDFBrick 1.3 with these same
   files; what is not in the demo says so. */
(() => {
'use strict';
/* the app's own words, icons, tools, views and Ask answers */
const D = {"ic":{"home":"i0","x":"i1","check":"i2","back":"i3","fwd":"i4","q":"i5","star":"i6","grid":"i7","list":"i8","flow":"i9","search":"i10","cite":"i11","files":"i12","heart":"i13","sback":"i3","crumb":"i4","t_pdf":"i14","t_ask":"i15","t_write":"i16","t_sheets":"i17","t_slides":"i18","t_notes":"i19","t_draw":"i20","t_scan":"i21","t_templates":"i22","t_web":"i23","t_vnotes":"i24","t_story":"i25","t_flow":"i26","t_inspect":"i27","t_data":"i28","t_more":"i29","t_studios":"i30","t_library":"i31"},"tools":[["collect","Collect values from files","Gather the values in your files (invoices, forms, quotes, lists) into one table: one row a file, or a row for each line of a list. Open it as a spreadsheet or make a document of it; AI can fill gaps if you ask.","i32","extract, invoices, data, fields, gather, spreadsheet, summary, document intelligence",0],
["factory","Document Factory","Write one letter, invoice or certificate with {{Name}} style blanks, pick a spreadsheet, and get one filled PDF per row.","i33","mail merge, letters, invoices, certificates, labels, spreadsheet, placeholders, fill",1],
["fill-many","Fill forms from a spreadsheet","Fill the open form once for every row of a spreadsheet whose column names match the field names, with totals worked out and answers checked first.","i34","batch fill, mail merge form, excel to form, csv, many forms",1],
["compare-forms","Compare filled forms","Put several filled copies of the same form side by side, field by field, with the fields that differ first; save the table as CSV.","i34","form answers, submissions, differences, responses",0],
["workflow","Workflow Studio","Chain tools into steps, such as merge then compress then add a password, and run them on many files at once.","i9","batch, automate, chain, many files, action",0],
["merge","Merge PDF","Join several PDFs into one, in the order you choose.","i35","combine, join, append",1],
["split","Split PDF","Cut one PDF into several smaller files.","i36","separate, cut",1],
["rotate","Rotate pages","Turn pages a quarter or half turn so they read the right way up.","i37","turn",1],
["remove-pages","Remove pages","Delete the pages you pick.","i38","delete",1],
["extract-pages","Extract pages","Copy the pages you pick into a new PDF. The original keeps them.","i39","copy, save pages",1],
["reverse","Reverse page order","Put the pages in the opposite order, last page first.","i40","backwards",1],
["organize","Organize pages","See every page as a thumbnail and drag them into a new order.","i41","reorder, sort, move",1],
["remove-blank","Remove blank pages","Find pages with almost no ink, such as empty scanned backs, and remove them.","i42","",1],
["n-up","Pages per sheet","Print two, four or more pages on each sheet of paper.","i43","n-up, booklet",1],
["split-bookmarks","Split by bookmarks","One file per chapter: the PDF is cut where its bookmarks start.","i44","",1],
["print-files","Print several files","Send several PDFs to Print Studio as one job: one set of settings, one Print Doctor check and one paper and ink estimate for them all.","i45","batch print, print many, print queue, print all",0],
["booklet","Booklet","Pages arranged two to a side in folding order: print on both sides, fold in the middle, and it reads like a booklet.","i46","fold, saddle stitch, print, imposition, zine",1],
["scale-pages","Fit pages to paper","Make every page one paper size, such as A4 or Letter, keeping proportions. Handy for printing a mix of sizes.","i47","resize, a4, letter, paper size, scale",1],
["add-blank","Add blank pages","Insert a blank page at the start, the end, or after every page.","i48","insert page, empty page, duplex, double sided",1],
["collate","Mix fronts and backs","Scanned all the fronts, then all the backs? Mix the two files into one, in page order.","i49","duplex, double sided scan, interleave, alternate, collate",0],
["divide-pages","Divide pages","Cut each page into halves or quarters, such as a scanned two-page book spread into two pages.","i50","split page, halves, book scan, spread, cut page",1],
["one-page","All pages on one page","Put every page one under the other on a single long page.","i51","single page, long page, combine, stack",1],
["remove-duplicates","Remove repeated pages","Find pages that repeat an earlier one, such as a page scanned twice, and remove them.","i52","duplicate, scanned twice, same page, double",1],
["poster","Poster","Print one page large across several sheets, overlapping a little to tape together.","i53","tile, large print, banner, enlarge",1],
["web-studio","Web Studio","Make or change a web page the way it looks, or as code: drag in sections, set colours and type for computer, tablet and phone. Start from a template or open your own page; saving changes only what you changed.","i54","html, css, website, web page, landing page, portfolio, menu, edit html",0],
["form-studio","Form Studio","Place form fields by dragging on the page, have Suggest fields find the blank lines a printed form already has, and give each field rules: what it accepts, whether it is needed, a total worked out from other fields, and when it shows.","i55","form, fields, fillable, calculate, validation, conditional, xfdf, acroform, make form",1],
["form-data","Form answers in and out","Save a form's answers as JSON, CSV, XFDF or FDF, or put answers from such a file into it. XFA forms too.","i34","form data, xfdf, fdf, json, csv, export answers, import answers, xfa",1],
["annotate","Annotate PDF","Highlight, comment, draw and add text boxes on the pages.","i56","highlight, comment",1],
["fill-form","Fill in a form","Type the answers into a PDF form in one list. The form stays fillable.","i34","form, fields, fillable, application, tax form, answers",1],
["make-fillable","Make a fillable form","Turn blank lines (____) into fields to type in, and empty boxes into tick boxes.","i55","form, fields, blanks, create form, checkbox, interactive",1],
["sign","Sign","Sign with your finger, a pen or the mouse, or type your name, then place it on the page.","i57","signature, draw, type name, initials, e-sign, esign",1],
["stamp","Add a stamp","Stamp Approved, Paid, Draft or your own words, with the date, in a corner or the middle.","i58","approved, paid, draft, confidential, received, rubber stamp, date",1],
["watermark","Add watermark","Stamp text such as DRAFT or CONFIDENTIAL on the pages: diagonal, centred, tiled, top or bottom.","i59","",1],
["page-numbers","Add page numbers","Add page numbers in the position and format you choose, such as Page 3 of 10.","i60","",1],
["header-footer","Header and footer","Add text at the top and bottom of pages: left, centre and right, with page numbers, date and file name filled in.","i61","header, footer, running head, date, page x of y",1],
["page-labels","Page labels","Set what viewers show as page numbers, such as i, ii, iii for the front pages, then 1, 2, 3.","i62","roman numerals, numbering, prefix, front matter",1],
["toc","Table of contents","A contents page at the start, made from the headings, where each entry jumps to its page.","i63","contents, headings, index, chapters, links",1],
["auto-crop","Trim white margins","Trim the empty white margins round each page, for reading on a small screen.","i64","auto crop, margins, whitespace, trim, e-reader",1],
["crop","Crop PDF","Trim the edges of pages to hide margins or keep one area.","i65","",1],
["bookmarks","Edit bookmarks","Add, rename and reorder the bookmarks that make a contents list.","i66","",1],
["metadata","Edit metadata","Change the title, author, subject and keywords stored in the file.","i67","title, author, properties, subject, keywords",1],
["bates","Bates numbering","Number every page of one or many files in sequence, with a prefix, for legal and audit work.","i68","",0],
["qr","Add QR code","Put a QR code with a link or text on a page, with an optional caption.","i69","",1],
["add-picture","Add picture","Put a logo, stamp or scanned signature (PNG or JPEG) on the pages you pick, in a corner or the centre.","i70","logo, stamp, image, signature picture, insert image",1],
["overlay","Overlay PDF","Put another PDF behind the pages (letterhead, form background) or on top of them (a stamp).","i71","letterhead, background, stamp, template, merge onto",1],
["flatten-forms","Flatten forms","Turn form fields into ordinary page content: the answers stay and can no longer be changed.","i72","form, fields, lock answers, fillable",1],
["remove-annotations","Remove comments","Remove comments, highlights, stamps and drawn marks. Form fields stay, and links can stay.","i73","annotations, highlights, markup, clean",1],
["screenshots","Screenshot Studio","Take screenshots (a screen, a window or a tab, after a delay if you like) or paste them, mark them up with boxes, arrows and step numbers, black out what is private, and make a numbered how-to document.","i74","screenshot, screen capture, snip, how-to, steps, tutorial, capture screen",0],
["photo-map","Photos on a map","Places each photo where it was taken, from the GPS your phone or camera saved in it (iPhone HEIC, JPEG, camera RAW and more), joined in the order taken. No background map, so nothing goes online.","i75","gps, location, where, trip, raw, heic, exif, places, travel",0],
["photo-details","Photo details","Camera, lens, exposure, and when and where each photo was taken, as rows in a sheet. Photos are only read. Part of the Media pack.","i74","exif, camera, gps, metadata, when taken, lens",0],
["office-to-pdf","Word or PowerPoint to PDF","Turn Word, PowerPoint and Excel files into PDFs. Uses Office on your PC when it is there; PDFBrick lays them out itself when it is not.","i76","",0],
["pdf-to-word","PDF to Word","Make an editable Word file from a PDF.","i77","docx",1],
["pdf-to-ppt","PDF to PowerPoint","Make a PowerPoint file from a PDF, one slide per page.","i78","pptx, slides",1],
["paper-to-data","Paper to Data","A scanned receipt, statement or printed table becomes a spreadsheet. Unsure values are marked to check.","i79","receipt, scan, ocr, statement, printed table, spreadsheet, expenses",1],
["pdf-to-excel","PDF to Excel","Make an Excel workbook from the tables in a PDF.","i80","xlsx, spreadsheet, tables",1],
["images-to-pdf","Images to PDF","Put pictures (JPG, PNG, iPhone HEIC and more) into one PDF, one picture per page.","i81","jpg, jpeg, png, photo, picture, webp, gif, bmp",0],
["pdf-to-images","PDF to images","Save each page as a PNG, JPG or WebP picture.","i82","jpg, jpeg, png, picture",1],
["pdf-to-markdown","PDF to Markdown or text","Save the text as Markdown, keeping headings, lists and tables, or as plain text.","i83","md, txt, plain text, extract text, notes, wiki",1],
["text-to-pdf","Text or Markdown to PDF","Turn text and Markdown files into PDFs. Markdown keeps its headings, lists and code.","i84","txt, md, markdown, notes, log, config, readme",0],
["dark-copy","Dark reading copy","A copy with light text on dark pages, easier on the eyes at night. Text stays searchable.","i85","night, dark mode, invert, eyes, reading",1],
["html-to-pdf","HTML to PDF","Turn a saved web page (.html) into a PDF. Windows app only.","i86","",0],
["pdfa","PDF/A for archiving","Make a PDF/A copy, the version archives and courts ask for.","i87","archive, long term, pdfa",1],
["compress","Compress PDF","Make the file smaller, to fit an email or an upload limit.","i88","smaller, reduce size, shrink, make smaller",1],
["grayscale","Grayscale or picture copy","Make a black-and-white copy for printing, or flatten everything into pictures. The copy has no selectable text; the original keeps it.","i89","black and white, gray, grey, print, monochrome, rasterize, flatten",1],
["repair","Repair PDF","Rebuild a damaged PDF that will not open properly, as a new copy.","i90","fix, broken",0],
["ocr","Make searchable (OCR)","Read the text in scanned pages so you can search, select and copy it. 37 languages, including Chinese, Hindi, Arabic and Bengali.","i91","scan, text recognition",1],
["clean-scans","Clean up scans","Straighten crooked pages, whiten the paper and remove shadows.","i92","deskew, shadow",1],
["chart-data","Chart to table","Read the numbers of a bar or line chart on the page in view, as a table to copy or save as CSV. Values are estimates from the drawing.","i93","graph, bar chart, line chart, csv, values",1],
["tables-to-excel","Tables to Excel","Find the tables on the pages and save them in an Excel workbook (one sheet per table) or as CSV files.","i94","csv, xlsx",1],
["extract-images","Extract images","Save every picture inside the PDF as its own file.","i95","",1],
["extract-attachments","Extract attachments","Save the files attached inside the PDF.","i96","",1],
["add-attachments","Add attachments","Carry other files inside the PDF, such as the spreadsheet behind a report.","i97","attach, embed file, include file",1],
["word-count","Word count","Count the words, characters and pages, and see how long it takes to read.","i98","words, characters, reading time, length, statistics",1],
["page-sizes","Page sizes","List each page's size in millimetres and inches, and its paper name.","i99","dimensions, paper size, mm, inches",1],
["list-links","List links","List every web link in the PDF, with the page it is on.","i100","url",1],
["redact","Redact","Black out text for real. The text under the marks is removed, then the file is checked.","i101","black out, hide, remove, censor",1],
["protect","Add password","Lock the PDF with a password, so only people who know it can open it.","i102","encrypt, lock",1],
["sign-cert","Sign with certificate","Sign with your certificate file (.p12 or .pfx). Earlier signatures stay valid. The password is used once and not kept.","i103","digital signature, p12, pfx, certificate, pades, e-sign",1],
["check-signatures","Check signatures","Check each digital signature: whether the file changed after signing, and who signed and issued it.","i104","verify, validate, digital signature, certificate, tampered",1],
["accessibility","Check accessibility","Check for common problems screen readers have: tags, language, title, text shown as pictures, alt text, form labels, tab order and fonts. Not a certification.","i105","screen reader, tags, alt text, pdf/ua, wcag, section 508",1],
["unlock","Remove password","Open a password-protected PDF (you need its password) and save an unlocked copy.","i106","decrypt",0],
["secure-export","Secure Export","Remove metadata, scripts, attached files, hidden layers and old versions before you send a file.","i107","sanitize, clean, metadata, share safely",1],
["compare","Compare two PDFs","Put two versions side by side and mark what changed.","i108","diff, difference, changes",0]],"groups":[["Automate",["collect","factory","fill-many","compare-forms","workflow"]],
["Organize",["merge","split","rotate","remove-pages","extract-pages","reverse","organize","remove-blank","n-up","split-bookmarks","print-files","booklet","scale-pages","add-blank","collate","divide-pages","one-page","remove-duplicates","poster"]],
["Edit",["web-studio","form-studio","form-data","annotate","fill-form","make-fillable","sign","stamp","watermark","page-numbers","header-footer","page-labels","toc","auto-crop","crop","bookmarks","metadata","bates","qr","add-picture","overlay","flatten-forms","remove-annotations"]],
["Convert",["screenshots","photo-map","photo-details","office-to-pdf","pdf-to-word","pdf-to-ppt","paper-to-data","pdf-to-excel","images-to-pdf","pdf-to-images","pdf-to-markdown","text-to-pdf","dark-copy","html-to-pdf","pdfa"]],
["Optimize and extract",["compress","grayscale","repair","ocr","clean-scans","chart-data","tables-to-excel","extract-images","extract-attachments","add-attachments","word-count","page-sizes","list-links"]],
["Protect and share",["redact","protect","sign-cert","check-signatures","accessibility","unlock","secure-export","compare"]]],"views":{"everything":{"t":"Everything view: Network engineering, Developer, Office and everyday, Finance, Maps, Research and science, Media, 3D and scans packs are on.","tabs":["home","edit","research","publish","database","draw","tools","inspect"],"tiles":["pdf","write","sheets","slides","notes","draw","scan","templates","web","vnotes","story","flow","inspect","data"],"rest":["studios","library"],"off":[]},"office":{"t":"Office work view: Office and everyday, Finance packs are on.","tabs":["home","edit","publish","database","draw","tools","inspect"],"tiles":["pdf","write","sheets","slides","notes","scan"],"rest":["templates","draw","web","vnotes","flow","story","inspect","data","studios","library"],"off":["photo-details"]},"engineer":{"t":"Network engineer view: Network engineering, Developer packs are on.","tabs":["home","draw","edit","inspect","tools"],"tiles":["pdf","draw","write","inspect","sheets","notes"],"rest":["web","vnotes","data","slides","templates","scan","flow","story","studios","library"],"off":["photo-details"]},"developer":{"t":"Developer view: Developer pack is on.","tabs":["home","edit","inspect","draw","tools"],"tiles":["pdf","write","inspect","web","data","flow"],"rest":["draw","vnotes","sheets","slides","templates","scan","story","notes","studios","library"],"off":["photo-details"]},"research":{"t":"Student and research view: Office and everyday, Maps, Research and science packs are on.","tabs":["home","edit","research","publish","database","draw","tools","inspect"],"tiles":["pdf","write","notes","slides","sheets","scan"],"rest":["templates","draw","web","vnotes","story","inspect","data","flow","studios","library"],"off":["photo-details"]},"creator":{"t":"Media and design view: Media, 3D and scans pack is on.","tabs":["home","draw","edit","tools","inspect"],"tiles":["pdf","story","draw","web","vnotes","slides"],"rest":["templates","write","scan","sheets","flow","inspect","data","notes","studios","library"],"off":[]},"everyday":{"t":"Everyday view: the core, no packs.","tabs":["home","edit","draw","tools","inspect"],"tiles":["pdf","write","sheets","slides","notes","draw"],"rest":["scan","templates","web","vnotes","story","flow","inspect","data","studios","library"],"off":["photo-details"]}},"qs":[["My file is too big to email or upload",["compress","split","extract-pages"]],
["I need to put files together, or take one apart",["merge","split","extract-pages","split-bookmarks","divide-pages","one-page"]],
["The pages are in the wrong order, sideways or not needed",["organize","rotate","reverse","remove-pages","remove-blank","remove-duplicates","add-blank","scale-pages","auto-crop"]],
["I need to add notes, stamps, page numbers or bookmarks",["annotate","stamp","watermark","page-numbers","header-footer","page-labels","bookmarks","toc","bates","qr","add-picture","overlay","crop"]],
["I have a form to fill in, or need to make one",["form-studio","fill-form","form-data","make-fillable","fill-many","compare-forms","sign","flatten-forms"]],
["I need it as Word, Excel, PowerPoint or pictures",["pdf-to-word","pdf-to-excel","tables-to-excel","pdf-to-ppt","pdf-to-images","pdf-to-markdown"]],
["I have Word, PowerPoint, pictures or a web page and need a PDF",["office-to-pdf","images-to-pdf","html-to-pdf","text-to-pdf"]],
["It is a scan or a photo of paper",["ocr","clean-scans","collate","divide-pages","paper-to-data","remove-blank"]],
["I need screenshots, or a how-to with steps",["screenshots"]],
["I need to hide or lock what is in it before I send it",["redact","secure-export","protect","flatten-forms","remove-annotations","metadata"]],
["I need to sign it, or check who signed it",["sign","sign-cert","check-signatures","stamp"]],
["It is hard to read on screen",["dark-copy","auto-crop","toc"]],
["I want to make or change a web page",["web-studio","html-to-pdf"]],
["I want to print it: on less paper, as a booklet or in black and white",["print-files","n-up","booklet","poster","grayscale","scale-pages"]]],"labels":{"pdf":"Open","ask":"Ask","write":"Write","sheets":"Sheets","slides":"Slides","notes":"Notes","draw":"Draw","scan":"Scan","templates":"Templates","web":"Website","vnotes":"Visual notes","story":"Story","flow":"Flow","inspect":"Inspect","data":"Data","more":"More","studios":"Studios","library":"Library"},"hints":{"Open":"Open a PDF, Word, Excel or other file","Ask":"Ask about your files","Write":"A blank document, saved as Word or PDF","Sheets":"A blank spreadsheet with formulas and charts","Slides":"A blank presentation, saved as PowerPoint","Notes":"Notebooks kept on this computer","Draw":"Diagrams, network maps and sketches","Scan":"Scan paper with a scanner or phone","Templates":"Ready-made letters, invoices and reports","Website":"Offline web pages and small apps","Visual notes":"Hand-drawn style cheat sheets and explainers","Story":"Pictures and text as a video or book","Flow":"Run the same steps on many files","Inspect":"See what a PDF hides","Data":"Tables of records, with charts and dashboards","Studios":"Print, forms, scans and other bigger tools","Library":"Books you read here, with your place"},"ask":{"summarize this file":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 698 ms</small><b class=\"chattitle\">Lease.pdf</b><ul class=\"chatsum\"><li><span>Between Oakline Homes and Mira Sandoval.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li><li><span>For the flat at 14 Alder Street, Ottawa 1.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li><li><span>The rent is $1,850 a month, paid on the first day.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li><li><span>Either side may end this agreement with 30 days of notice, in writing.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li><li><span>Schedule: what stays in the flat. - Fridge and stove - Washing machine - Two sets of keys - Window blinds in every room</span><button class=\"chatpage press\" data-page=\"2\">p. 2</button></li></ul><small class=\"chatmeta\">The file's own sentences</small><small class=\"chatcaveat\">Fully offline, so answers can be inaccurate. Check the source.</small></div>","summarize this page":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 49 ms</small><b class=\"chattitle\">Page 1</b><ul class=\"chatsum\"><li><span>Between Oakline Homes and Mira Sandoval.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li><li><span>For the flat at 14 Alder Street, Ottawa 1.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li><li><span>The rent is $1,850 a month, paid on the first day.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li><li><span>Either side may end this agreement with 30 days of notice, in writing.</span><button class=\"chatpage press\" data-page=\"1\">p. 1</button></li></ul><small class=\"chatmeta\">The file's own sentences</small><small class=\"chatcaveat\">Fully offline, so answers can be inaccurate. Check the source.</small></div>","what is the rent?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 262 ms</small><span class=\"evstate ev-quoted\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>Quoted from your files</span><div class=\"chattext\">The rent is $1,850 a month, paid on the first day.</div><div class=\"chatcites\"><button class=\"chatcite press\" data-page=\"1\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i11\"/></svg>Lease.pdf · Page 1</button></div><ul class=\"evchecks\" aria-label=\"Verification\"><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>Sources found in your files</li><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>The files' own words</li></ul><div class=\"chatfoot\"><small class=\"chatmeta\">Lines from your files</small><button class=\"iconbtn press chatpin\" aria-label=\"Not right\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i110\"/></svg></button><button class=\"iconbtn press chatpin\" aria-label=\"Pin this answer\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i111\"/></svg></button></div><small class=\"chatcaveat\">Fully offline, so answers can be inaccurate. Check the source.</small></div>","how do i end the agreement?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 130 ms</small><span class=\"evstate ev-inferred\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i112\"/></svg>Inferred</span><div class=\"chattext\">Either side may end this agreement with 30 days of notice, in writing.</div><div class=\"chatcites\"><button class=\"chatcite press\" data-page=\"1\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i11\"/></svg>Lease.pdf · Page 1</button></div><ul class=\"evchecks\" aria-label=\"Verification\"><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>Sources found in your files</li><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>The files' own words</li><li class=\"warn\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i113\"/></svg>The lines only say it might be so</li></ul><div class=\"chatfoot\"><small class=\"chatmeta\">Lines from your files</small><button class=\"iconbtn press chatpin\" aria-label=\"Not right\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i110\"/></svg></button><button class=\"iconbtn press chatpin\" aria-label=\"Pin this answer\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i111\"/></svg></button></div><small class=\"chatcaveat\">Fully offline, so answers can be inaccurate. Check the source.</small></div>","what is the late fee?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 96 ms</small><span class=\"evstate ev-quoted\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>Quoted from your files</span><div class=\"chattext\">A late payment adds $25.</div><div class=\"chatcites\"><button class=\"chatcite press\" data-page=\"1\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i11\"/></svg>Lease.pdf · Page 1</button></div><ul class=\"evchecks\" aria-label=\"Verification\"><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>Sources found in your files</li><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>The files' own words</li></ul><div class=\"chatfoot\"><small class=\"chatmeta\">Lines from your files</small><button class=\"iconbtn press chatpin\" aria-label=\"Not right\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i110\"/></svg></button><button class=\"iconbtn press chatpin\" aria-label=\"Pin this answer\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i111\"/></svg></button></div><small class=\"chatcaveat\">Fully offline, so answers can be inaccurate. Check the source.</small></div>","what stays in the flat?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 99 ms</small><span class=\"evstate ev-quoted\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>Quoted from your files</span><div class=\"chattext\">Schedule: what stays in the flat. - Fridge and stove - Washing machine - Two sets of keys - Window blinds in every room</div><div class=\"chatcites\"><button class=\"chatcite press\" data-page=\"2\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i11\"/></svg>Lease.pdf · Page 2</button></div><ul class=\"evchecks\" aria-label=\"Verification\"><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>Sources found in your files</li><li class=\"ok\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i109\"/></svg>The files' own words</li></ul><div class=\"chatfoot\"><small class=\"chatmeta\">Lines from your files</small><button class=\"iconbtn press chatpin\" aria-label=\"Not right\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i110\"/></svg></button><button class=\"iconbtn press chatpin\" aria-label=\"Pin this answer\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i111\"/></svg></button></div><small class=\"chatcaveat\">Fully offline, so answers can be inaccurate. Check the source.</small></div>","what is 1850 * 12?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 20 ms</small><div class=\"chattext chatcalc\"><span>1850*12</span> = <b>22200</b></div><small class=\"chatmeta\">Worked out like a Sheets formula</small></div>","how do i make a pdf smaller?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 15 ms</small>These tools fit:<div class=\"chatrows\"><button class=\"sugg-item press\" data-tool=\"compress\"><b>Compress PDF</b><br><small>Make the file smaller, to fit an email or an upload limit.</small></button></div></div>","what can you do?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 10 ms</small>Ask about your files and I answer with the file and page. Ask about a workbook (\"total amount by region\") and I work it out with Sheets' own formulas. I also know PDFBrick inside out (its features, how it works and its code), PDF and Office files, and Linux commands, and I do sums (\"15% of 4,820\"). Say what to do (\"combine the March invoices into one sheet\") and I make a flow to check and run. If I don't know, I say so.</div>","who pays for the water?":"<div class=\"msg them\"><small class=\"chatmeta\">MindBot · Worked out in 43 ms</small>I don't know that. I only know what you tell me and what's in the files you add.</div>"},"photos":["data:image/webp;base64,UklGRr4EAABXRUJQVlA4ILIEAACwWgCdASowAogBPwmAt1arryWjpNf5QeAhCWlu4XJzgl9VrEMinQBzdQy5jfLp+5cxvl0/cuY3y6fuXMb5dP3LmN8un7lzG+XT9y6Y7qibvVkCpGbKXleC29Vs0vugd6QRg9XCv3GH3FqLx3pvoAN8unfw1Bu0hKUujUajRpMQ8aDHLA8loKI9oPbrslQy4l+BVnnw5ZtP3pCzh03d1VR0NYOhhC+CbvvyYl9mjiE0cizgYWL6fz/T9y4l996GEMq0OXf7KoyUMx1EMxiO6ombpUrC7zl9mgbgdx1p9R5dlKV7zarZCSUlsCm+gA3y6eE5/8nXew0sWiDot9dz3DYTZk05E6975KEqoob5fkfLp+dRjpHnUylEikUikT/UquKT+mEMuY3y/I+XT9zN98WCz+mEMuY3y6J1MjVJvsgK4Pf4BMnuUikUikJSl0VtglCDQB7O1zt5pqhGcvAASHLQVIQgr9zxitpEbxE59bp+K2kRvETn1uTE9Cv3PGK2kRvETn1fnq0E9v/pBwp7Fx5mRqk2thmnENZOdVPZJREb4brVfKEvursWbplKIlSBivQBxQmjgpNmm7mGtkynEcIJyjSc+lSzPyAQblzxXAp2KxJaEKfhxm116zNGdHDovUTMNLCOlpRDM8cGTNHDovPLzHGk59HDovWMgMRsMxa8kEmj9RqB7JImiNmjim+w9DtbPabdGv337l28lajfHlmjh0Xnk59Dz6rh+XcqHcXAHY3aP4zNMItvE7Vv/KkzHebit32ZStgtdf1TfMInJK72s57it319I7XnuMSWfsLzX1a1WzTAE5qWUGfdBHA4Ng+IU19uVB1Ngctyyesal5g8+rI9uXMb5dQ8loLGIEMHKpKhmcyjgFn9MIa7JUMuY3y6fu+UQkTfLp+67JUX+n7lzG+XT9y5jfLp+5dMiOn9MIZcxvl0/cuY3y6fuXTHdUTfMebgFq53VE3y6ft2AAD+/QD/F/WHPNSqakQARcAAAALRsobDhFTTlsb5nUSGRqsxygNg72kO4oG9p/IyWZ2hr3txYdz4J5HGv4GGjoJKXv3PgVAYycTLn09MXfx7bm6QmXB4FtrAr4LYP+pZ/UJfYjIgupjQCYcBsLDBVhXzrrwKgxFPUg34AnuUYaAuQcJSVPSowAgOx/VSxh0Pj5kg6tz/sNTIwdqpqdiABu0Rh2YFLg6fz9eWi8/m0Hp7HbfG3uUAAAjovMe5tJY0HIECBAgQIECA9EAvEMbeVgevzCj49Ps6mGdjCsTsYVidjCsTsYVidjCsZxomNSz2VMmTJkyZMmTJkyZLr1tEP5diWyCgqf652ulDWTTZXvjRQFcO7iD9WNRSEx0igK2oIgkZChCn19dhsRIECe4CVXXuIEoXEB7teT4DbfZGIflkV0TELbvxJN6UgmJJvTlB7eyTykDiafZJofmH/Ecig0+5AVwwABPrD4qLg8orXi7jRHlrutW++Llizqgvod+hb8k3UBcVSdr4opAEoLxXxdvZXOlwg4Ll3CdaZaOY2TpmXBMAmuAI4MpXdFy/zDDaNpBF2btXJctANJSdjFnmBCzCH3uiAAz2oQAAAACDsS2x5IAAAA==","data:image/webp;base64,UklGRm4EAABXRUJQVlA4IGIEAADQTACdASowAogBPwmEuVerv6Yko3IYW/AhCWdu4XPS9l9VKkLoG49coGSEBdT29TUbYVY7uWpxLX5YkBICQEgJASAkBICQEgJBYjskwvf/xRquotXUWrqLV1unN0k+gBt6DIGnWHzJASAj8q9o74qskfwhLX5BTpxFiQEgJAR+Vc3rsrZV4Yy2RQRL++N61+WJARkI3Y9HVmMeNMsUCmmFYhsCEyMtmfhhe6PxlzIKYQmRdOiRsD3FGKYdY6x1i0MiJfmdroY1aY9XUWqpR5B6d6KlmUjR2ks7Oy19Q+lcwxhjDGGOqEs/fAwVVlpkZRZb8MYYwxhjDGGMMYYwxhi7Jxh1jrHVgPu9XJmxzAIlNmSmzJTZkpsyU2ZKbMlNmRkryIcfdtIo/xICQEgGKmDHdy9h555lEeeKbC84wxhjDCg6t4AF2/gxvncjZzGEgJQfQ6ZTlxf4EFUx8RoRpn4YuiXwyPpElygYxAZTOzgZcJZb8MYYwmMPaz0auYb9cpMtNuWcgdOfhNZ+2K4+apYkBIBc2jL6+qlJlp3MliMhGnf9r8sSAXNqwx1kbNGnKB1tSEad/2vyseIIfClKvygDaNN+UeAkFXLcGuYw0nPJ2l1+UCLMrW5syU2ZKbMlOq4ZGTOTLCWzGEgJASAbnTM7OO7zhg4ZOxcwbKXoPGdl6DxnZeg8Z2XoPGdl6DxnZeg8UVQl3UfjJRFWLt5YkBICQEgJASAkBICQEgJASAkBICQEgJASAkBICQEgJASAkBICQEgJASAkBICQEgJASAkBICQEgJASAkBICQEgJASAkBICQEgJASAkBICQEgIwAAD+/bWVXKt1BXVCuqFdV+/As4AAaWhl1uYLDkdRsF5aC23Pnz5VeJxWr2CIA2sNHSWqRKORadP6x9AC+rcqGzN5bI+3FxClr0CCo4S4J8WaYtEXQQkxt4Y0sT6MEuF/eZM4ZG0Is81iUSvBVplHKBDzH4F2OvU6C183mX0h+AaIx14ujzI2G9lBmzPntPH6xG2uI0NuqTHCwCu5LpTIMXB9S0NB4AjunZ/A1cTHTs857mmLRPc1Jv1l3h80YxxU4rtypuAAAAAAADeBvCirdOtW+e52vW8gGDAKCkqwMDouwGpT7tq8PrSHhQYEPCgwIeE/PZlzOvAGz1GChgAEmEqpCMJPVG+oyZpNt1+Z8jDP6CfX80KJBoFb2KaCR35C5IX13DL21kp5DY8PIa0Y6PcnQxCGOpxO5P4z9YaVW0WAS2FjwVNm2bEnr1NZ2EDWxC24JOQTc7BQa/6lNmHFbb7OGT6uhhXA47gOo6axumYJ8rF+ZwEA5VyVYwpv7nPQEFFocydau+FBBaOajPHz4RFl8wqT/tmdpoDc2zXj6JePjuQymg2UEkdGBRWrVvoCWwFt4s4BrfD8FbEowsbIOuC0BXZNnYJQ2pA77c2MYk+YwIiPbOXke2cvI9s5eKF5zhm2ROIAAAAAAAAAAAAAAAAAAAA=","data:image/webp;base64,UklGRlIHAABXRUJQVlA4IEYHAADwZgCdASowAogBPwmEvlYvt6cjpdGpCvAhCWdu4XBhtlvhpruqfUv2TY6+4oMGN9F8DuXMb6L4HcuY30XwO6FlkmHcuY30XwO5cxvovgdy5kmovgdy5jfRfA7lxXzA9W+5m+i+B3LmN9F8DuXMb6LszU778E/K3sJh3LmN9F8DuXMb6L4Hb+rPtvBgbQu2N9F8DuXMb6L4HcuXoKoskEJ+UpFiKxYlQy5jfRfA7lzG+i+B3PXMekaYdy5jfRfA7lzG+i+B3L12+i+B3LmN9F8DuXMb6L4HcuY30XwO5cxvovgdy5jfRfA7lzG+i+B3Liqgspovgdy5jfRfA7lzG+icPtathS7ffe8cYRhT+7uHa53qO6eU8dfkp7Gdd/DWSRkkyeS4/7JIySZPJcf9kkQYti4W0K8VAXLQM2WCFysMqsEzOoE3WMmz0sAGGf4I87YACQhJHVjBZ7M1MHrtYrLOr3QFYs8tGgYdSyQVw26082qmMXAS3p6Tm3tR4v6StZW8VnvyqVQ7AoPm7XcEXoC8G+d97X+y2ynlsiIZdSt8E+a2n+USTJ+F4+Vy7zSIKR7rdJ5iseAVmiBtx/s+ic54dnYyp5vfM+w9w1AW5vdqSoz98FoI3xjecVQ8GPn5900QR5/GVrIKXYtWLbccNma2FC+K0/yi/aP2Y/cu85pn7I8XNvErllbaSmNhjK+fRP35YQMAp17eozMPcNQNCmokEFY1EiG6pTQoIljyMS//1V2bS2C4tBBL9KI87Dhf7R+zH7l3nQtJy5vjxc22FNe+dzmGCiv+rzwYi8Avx9Gurg+S0PxLdE2vElRl53R8z2JbDq1TLGTzfiJnh/waaJ1E9wFVwpX5TVLG4tXiSwiClq2JeH7ivX+qLR1Rkyf9uWWBrWeIpLTJ7tdYgVJxCwpLLZZ9N+/qDtlRtdcmhe6Vsb43s0hdWWJJ1QCg2o3jL4wcQmPQmrTaBlx9u+7fZftOjzDp+i+TLWVfKAfg83rrGUU5cx8OHp7ZcdZm+i+B3CMaYdzN+L/SoblzHAhtjTP8mC6VDcIxPnAlQ02fu9gvgdyvfQqhgulQ3LmN9F8Dp440w7lzG+i+B3LmN9GbNswAAP77ku8wrF60hzoG511HgAAAzc3UAAAAZFoQAByXcP6Qx5po/uZikUcxxRC0MfOIVLHXE7nn/eQA6fzRR/eAAACFRRmbDVrRkyc0C/MYz8OwxGtMlz4VAAAARqIBYTyyw8XK3OHMyPCIiAAADSeRqfBr/vUCcPetiPzyLvW+n0QzdouE5SXBi579V9s6AAAASygAAAAAAAAAAAAAAAGo/7jPUoNEAAEgsS9KDZLbt7CaIBQ8/LHz0ZNWbnQvnMwvZa+/f9Ei6OjunBKK3b786ScRUJcUEcxmJkuJrISN5oKG80FDeaChvNBQ3mgobzQUN5oKG80FDeaChvNBQ3mgoWtNtLh3pE4Iw+cXdGARa0+usISV3YR2R6uCg1/qJBBEndE5iYKYCLG/P5N5doBuwBSaNVU+Z67IXWsnA/tFbFHuZ0qhtNDCtEUbt3oqmx5b8OOtRdxSK5bGmJ/AgrzCGhVJ4u8CfEh28W1ZQsS0dYUzj+RLs7VDx2D7r+di/CuE9+HAAuoZPhMNQm5OJi0NCIxq8VwUT54PS2tvSwsQGskpXPGhJQTciAgn5fz3u+JsZIfru3CKFAuF8t4REQ9Ub71qQgqAs40Zvpz6seb9ZNqxuI3d/59h5tFlzdmCx831iX507PJ8QznKE7y2d5eKxj31eN5L4hOPR2KWvxP4gUx+JQF5goSrjaagDVMviPH4xr7Y5/P5QJpGEt00CJbq24bVPI8Gn6v8vDXhrXYEvclKG44eoqKewdBaT/vsNviVaQ33unlTSF/ARDLyw0wdBvKxCoWpqkdzq+W/FuJLk1D3PnDR91F6dD3XfXsqWwVUUdA7WaDH2p3c6pH8LRMOd3Bk10NmD1DG7euRU8Rt8FmCp06YXY6lVu0tZb9QoXHgiFwJcEsgG8Y0cgIbich2AzNOTjgDAFGnlEpSLwPozchd2cEO6DXO/Tkpguu3lYkj5eoYvAwq5hyXP46KSwImW2NsX7Lja/PInKUZP3LEk035Qwknvf6fzYxj532esOD7egybN4xdfOM8TP5JULqffHAaq1cJ4vPh6VF46HitMlwBhrxAM5Js9T0FwbgcxSIf/5rxQW2dsmN+zlS8ZKvAylLn+22Bahl8Y2sxXKn99BPVbmJDj5MSeUFc8ycg+52uZtx2U3dcHPN8NDsIcaT+vo+DA614B10M1Z7GMk/4m5olUzhiJQ4dinheJ2YVfm/zlDZXcZ31zgx7N6N5SIpxxuZkjXvpXjwi/U5d5fNCVYbPZvYp6HUC8T/Y+oNbbr5S1kknFFLheXUYhUlfO+UEPP11YGAohUPMcwvFLU0BMyEJxQAAAWzIDcDtRKrhgWAAAAAAAAABY7AAAASOJlpy71607AAAAA=="],"parts":["<div class=\"rgroup\"><div class=\"rrow\"><button class=\"combo press\" data-pop=\"family\" aria-haspopup=\"listbox\" aria-label=\"Font\"><span data-v=\"family\">Font</span>{i135}</button><button class=\"combo sm press\" data-pop=\"size\" aria-haspopup=\"listbox\" aria-label=\"Font size\"><span data-v=\"size\">11</span>{i135}</button></div><div class=\"rrow\"><button class=\"rb press\" data-cmd=\"bold\" aria-label=\"Bold\"><span class=\"glyph\" style=\"font-weight:700\">B</span></button><button class=\"rb press\" data-cmd=\"italic\" aria-label=\"Italic\"><span class=\"glyph\" style=\"font-style:italic;font-family:serif\">I</span></button><button class=\"rb press\" data-cmd=\"underline\" aria-label=\"Underline\"><span class=\"glyph\" style=\"text-decoration:underline\">U</span></button><button class=\"rb press\" data-pop=\"color\" aria-label=\"Font colour\"><span class=\"glyph\" style=\"border-bottom:3px solid var(--fc,#E5484D);line-height:1\">A</span></button></div></div>","<div class=\"rgroup\"><div class=\"rrow\"><button class=\"rb press\" data-cmd=\"bullets\" aria-label=\"Bullets\">{i141}</button><button class=\"rb press\" data-cmd=\"numbering\" aria-label=\"Numbering\">{i142}</button></div><div class=\"rrow\"><button class=\"rb press\" data-cmd=\"left\" data-align=\"left\" aria-label=\"Align left\">{i143}</button><button class=\"rb press\" data-cmd=\"center\" data-align=\"center\" aria-label=\"Center\">{i144}</button><button class=\"rb press\" data-cmd=\"right\" data-align=\"right\" aria-label=\"Align right\">{i145}</button></div></div>","<div class=\"rgroup\"><div class=\"rrow big\"><button class=\"tool press\" data-pop=\"table\">{i146}Table</button><button class=\"tool press\" data-cmd=\"picture\">{i147}Picture</button></div></div>","<div class=\"rgroup\"><div class=\"rrow\"><button class=\"rb press\" data-cmd=\"undo\" aria-label=\"Undo\"><svg class=\"ico dirarrow\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i148\"/></svg></button><button class=\"rb press\" data-cmd=\"redo\" aria-label=\"Redo\"><svg class=\"ico dirarrow\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i149\"/></svg></button></div><div class=\"rrow\"><button class=\"primary press rsave\" data-cmd=\"save\">Save</button><button class=\"rb press\" data-pop=\"saveas\" aria-label=\"Save as PDF, Word, PowerPoint or Excel\">{i150}</button><button class=\"rb press\" data-cmd=\"print\" aria-label=\"Print\">{i45}</button></div></div>","<div class=\"rgroup\"><div class=\"rrow big\"><button class=\"tool press\" data-cmd=\"ins:eq\">{i158}Equation</button></div></div>","<div class=\"rgroup\"><div class=\"rrow\"><div class=\"seg mini\" role=\"radiogroup\" aria-label=\"When saving\"><button role=\"radio\" data-mode=\"editable\" aria-checked=\"true\">Editable</button><button role=\"radio\" data-mode=\"flatten\" aria-checked=\"false\">Flatten</button></div></div></div>","<div class=\"rgroup\"><div class=\"rrow big\"><button class=\"tool press\" data-cmd=\"mk:table\">{i159}To table</button><button class=\"tool press\" data-cmd=\"mk:chart\">{i160}To chart</button></div></div>","<div class=\"sgroup\"><button class=\"rb press\" data-c=\"undo\" aria-label=\"Undo\"><svg class=\"ico dirarrow\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i148\"/></svg></button><button class=\"rb press\" data-c=\"redo\" aria-label=\"Redo\"><svg class=\"ico dirarrow\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#i149\"/></svg></button><button class=\"rb press\" data-c=\"ask\" aria-label=\"Ask PDFBrick\">{i199}</button></div>","<div class=\"sgroup\"><button class=\"primary press\" data-c=\"save\">Save</button><button class=\"secondary press\" data-c=\"saveas\">Save as…</button><button class=\"secondary press\" data-c=\"close\">Close</button><button class=\"iconbtn press daynight\" data-bar=\"daynight\" aria-label=\"Switch to night\"><span class=\"dn-moon\">{i117}</span><span class=\"dn-sun\">{i118}</span></button><button class=\"iconbtn press\" data-bar=\"settings\" aria-label=\"Settings\">{i119}</button></div>"]};

/* ------------------------------------------------------------------ helpers */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const svg = (id, c = 'ico') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true"><use href="#${id}"/></svg>`;
const ic = (n, c) => svg(D.ic[n], c);
/* a template: {i12} is an icon, {g3} a group of buttons that several rows share */
const fill = h => h.replace(/\{g(\d+)\}/g, (m, n) => D.parts[n]).replace(/\{([is])(\d+)\}/g, (m, k, n) => svg('i' + n, k === 's' ? 'ico sm' : 'ico'));
const tpl = n => fill($('#t-' + n).innerHTML);
const pb = $('#pb'), win = $('#win'), agent = $('#agent'), desk = $('#desk'), sayBox = $('#dsay');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOOL = Object.fromEntries(D.tools.map(t => [t[0], { id: t[0], name: t[1], hint: t[2], icon: t[3], words: t[4], needs: !!t[5] }]));
const DIR = 'C:\\Demo\\';

/* what is not in the demo says so, and offers the app */
function notHere(what, more = '') {
  sayBox.innerHTML = `<div><p><b>${esc(what)}</b> is not in this demo. ${more ? esc(more) : 'The app has it.'}</p><a href="/get">Download</a><button type="button" aria-label="Close this message"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg></button></div>`;
  $('button', sayBox).onclick = () => { sayBox.innerHTML = ''; };
}

/* ------------------------------------------------------------------ the made-up files */
const L = (x, y, s, t) => ({ x, y, s, b: s >= 16, t });
const FILES = {
  lease: { name: 'Lease.pdf', kind: 'pdf', size: '2 kB', title: 'Rental agreement', small: { low: [27, '2 kB', '2 kB'], medium: [27, '2 kB', '2 kB'], high: [27, '2 kB', '2 kB'] }, pages: () => [
    { l: [L(72, 69, 26, 'Rental agreement'), L(72, 114, 12, 'Between Oakline Homes and Mira Sandoval'), L(72, 131, 12, 'For the flat at 14 Alder Street, Ottawa'), L(72, 159, 16, '1. Rent'), L(72, 181, 12, 'The rent is $1,850 a month, paid on the first day.'), L(72, 198, 12, 'A late payment adds $25.'), L(72, 224, 16, '2. Notice'), L(72, 246, 12, 'Either side may end this agreement with 30 days of notice,'), L(72, 263, 12, 'in writing.'), L(72, 289, 16, '3. Contact'), L(72, 311, 12, 'Tenant phone: 613-555-0142'), L(72, 328, 12, 'Tenant e-mail: mira@example.com'), L(72, 401, 11, 'Oakline Homes'), L(330, 401, 11, 'Mira Sandoval')], r: [[72, 397, 198, 1], [330, 397, 198, 1]] },
    { l: [L(72, 75, 19, 'Schedule: what stays in the flat'), L(84, 114, 12, '- Fridge and stove'), L(84, 132, 12, '- Washing machine'), L(84, 150, 12, '- Two sets of keys'), L(84, 168, 12, '- Window blinds in every room')] }] },
  invoice: { name: 'Invoice 2041.pdf', kind: 'pdf', size: '2 kB', title: '', small: { low: [28, '2 kB', '1 kB'], medium: [28, '2 kB', '1 kB'], high: [28, '2 kB', '1 kB'] }, pages: () => [
    { l: [L(72, 71, 24, 'Invoice 2041'), L(72, 106, 12, 'Oakline Homes, 14 Alder Street'), L(72, 150, 12, 'Paint and filler'), L(500, 150, 12, '$120.00'), L(72, 170, 12, 'Two new locks'), L(506, 170, 12, '$84.50'), L(72, 190, 12, 'Work, 3 hours'), L(500, 190, 12, '$165.00'), L(72, 210, 12, 'Total'), L(500, 210, 12, '$369.50')] }] },
  photos: { name: 'Inspection photos.pdf', kind: 'pdf', size: '1.5 MB', title: '', small: { low: [54, '1.5 MB', '717 kB', 3], medium: [74, '1.5 MB', '408 kB', 3], high: [93, '1.5 MB', '107 kB', 3] }, pages: () => ['Kitchen', 'Living room', 'Balcony'].map((n, i) => ({ l: [L(72, 65, 19, n)], pic: [72, 112, 468, 328, i, n] })) },
  agreement: { name: 'Agreement.docx', kind: 'docx', size: '36 KB' },
  budget: { name: 'Budget.xlsx', kind: 'xlsx', size: '9 KB' },
  moving: { name: 'Moving day.pptx', kind: 'pptx', size: '30 KB' },
};
const AGREEMENT = '<h2>Service agreement</h2><p>Oakline Homes and Brightside Cleaning agree on the following.</p><h3>Notice</h3><p>Either side may end this agreement with <del>30</del><ins>60</ins> days of notice, in writing.</p><h3>Price</h3><p>Cleaning costs $240 a month. It is paid on the first day.</p>';
const SLIDES = ['<div style="left:54px;top:168px;width:612px;text-align:center;font-size:44px">Moving day</div><div style="left:108px;top:306px;width:504px;text-align:center;font-size:32px">Oakline Homes, spring 2027</div>',
  '<div style="left:36px;top:21px;width:648px;text-align:center;font-size:44px">What is left</div><div style="left:36px;top:126px;width:648px;font-size:32px"><ul><li>Sign the lease</li><li>Hand over two sets of keys</li><li>Read the meters</li></ul></div>',
  '<div style="left:36px;top:21px;width:648px;text-align:center;font-size:44px">Who does what</div><div style="left:36px;top:126px;width:648px;font-size:32px"><ul><li>Mira: the forms</li><li>Jonas: the van</li><li>Everyone: the boxes</li></ul></div>'];
const FICON = { pdf: ['#B3261E', 'PDF'], docx: ['#2457C5', 'W'], xlsx: ['#177A4C', 'X'], pptx: ['#B54708', 'P'] };
const ficon = k => `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 2h12l7 7v21H7z" fill="#fff" stroke="#8E8E93"/><path d="M19 2v7h7" fill="none" stroke="#8E8E93"/><rect x="3" y="15" width="${k === 'pdf' ? 21 : 14}" height="11" rx="2" fill="${FICON[k][0]}"/><text x="${k === 'pdf' ? 13.5 : 10}" y="23.6" text-anchor="middle" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial, sans-serif" fill="#fff">${FICON[k][1]}</text></svg>`;

/* ------------------------------------------------------------------ state: in memory only */
const S = { night: false, view: 'everyday', first: true, docs: [], cur: null, ws: 'home', more: false, hints: false, fold: false, ask: true, askOpen: false, sort: 'kind', q: 0, list: false, find: '', favs: ['compress', 'merge'], used: [], back: [], fwd: [], over: null, chat: null };
const doc = () => S.docs.find(d => d.id === S.cur) || null;
const clone = o => JSON.parse(JSON.stringify(o));
const place = () => ({ cur: S.cur, ws: S.ws, read: doc()?.read });
function go(cur, ws, read) {
  const was = place(); S.cur = cur; S.ws = ws; const d = doc();
  if (d && read !== undefined) { d.read = read; d.sel = null; }
  const now = place();
  if (JSON.stringify(was) !== JSON.stringify(now)) { S.back.push(was); if (S.back.length > MOST) S.back.shift(); S.fwd = []; }
  render();
}
function step(from, to) {
  const p = from.pop(); if (!p) return;
  to.push(place()); S.cur = S.docs.some(d => d.id === p.cur) ? p.cur : null; S.ws = p.cur && !S.cur ? 'home' : p.ws; const d = doc(); if (d && p.read !== undefined) { d.read = p.read; d.sel = null; }
  render();
}
/* one change to a PDF: the pages before it are kept for Undo */
const MOST = 40;
function change(d, status, fn) { d.undo.push({ pages: clone(d.pages), sig: clone(d.sig), dirty: d.dirty, status: d.status, whole: d.whole }); if (d.undo.length > MOST) d.undo.shift(); d.redo = []; fn(); d.status = status || d.status; d.dirty = true; d.whole = false; }
function undo(d, a, b) {
  if (d.kind !== 'pdf') { const s = d[a].pop(); if (s === undefined) return; d[b].push(d.html); d.html = s; d.dirty = d.undo.length > 0; render(); return; }
  const s = d[a].pop(); if (!s) return;
  d[b].push({ pages: clone(d.pages), sig: clone(d.sig), dirty: d.dirty, status: d.status, whole: d.whole }); Object.assign(d, s); d.sel = null; d.at = Math.min(d.at, d.pages.length - 1); render();
}

/* ------------------------------------------------------------------ messages of the app */
let toasts;
function toast(text, act, fn) {
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `<span class="toast-text">${esc(text)}</span>${act ? `<button type="button" class="toast-act press">${esc(act)}</button>` : ''}<button type="button" class="toast-x" aria-label="Close">${ic('x')}</button>`;
  const off = () => t.remove(); $('.toast-x', t).onclick = off; if (act) $('.toast-act', t).onclick = () => { off(); fn(); };
  while (toasts.children.length > 1) toasts.firstChild.remove();
  toasts.append(t); setTimeout(off, act ? 9000 : 6000);
}
let dlgBack = null;
function dialog(cls, label, html, wire) {
  dlgBack ||= document.activeElement; closeDialog(true); toasts.replaceChildren();
  const w = document.createElement('div'); w.className = 'dialog-wrap'; w.innerHTML = `<div class="dialog ${cls}" role="dialog" aria-modal="true" aria-label="${esc(label)}">${html}</div>`;
  over.append(w); app.inert = side.inert = true; $$('[data-x]', w).forEach(b => { b.onclick = () => closeDialog(); });
  w.onkeydown = e => {
    if (e.key === 'Escape') { e.stopPropagation(); closeDialog(); }
    if (e.key === 'Tab') { const f = $$('button:not([disabled]), input, select, a', w), i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  };
  wire?.(w); ($('[data-first]', w) || $('input, select, button.primary, button', w))?.focus();
  return w;
}
function closeDialog(keep) { $('.dialog-wrap', pb)?.remove(); side.inert = false; app.inert = !!$('.redact, .sheetapp', over); if (!keep) { if (dlgBack?.isConnected) dlgBack.focus(); dlgBack = null; } }
const row = (yes, no = 'Cancel', mid = '') => `<div class="row">${mid}<span class="grow"></span><button type="button" class="secondary press" data-x>${no}</button><button type="button" class="primary press" data-yes>${yes}</button></div>`;

/* the file window of the simulated PC: only its own files */
function pick(title, kinds, many, done) {
  const list = Object.entries(FILES).filter(([, f]) => kinds.includes(f.kind));
  dialog('osdlg', title, `<h2>${esc(title)}</h2><p class="hint">C:\\Demo, on the simulated PC</p><div class="osfiles">${list.map(([id, f], i) => `<label><input type="${many ? 'checkbox' : 'radio'}" name="osf" value="${id}"${i ? '' : ' data-first'}>${ficon(f.kind)}<span>${esc(f.name)}</span><small>${f.size}</small></label>`).join('')}</div>${row('Open')}`, w => {
    const yes = $('[data-yes]', w); yes.disabled = true; w.onchange = () => { yes.disabled = !$(':checked', w); };
    const ok = () => { const ids = $$(':checked', w).map(x => x.value); if (ids.length) { closeDialog(); done(ids); } };
    yes.onclick = ok; w.addEventListener('dblclick', e => { if (e.target.closest('label')) ok(); }); w.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) ok(); });
  });
}
function open(id) {
  showWin('win'); S.first = false; closeDialog(); S.over = null; toasts.replaceChildren();
  let d = S.docs.find(x => x.id === id);
  if (d) { go(id, d.kind === 'pdf' ? 'home' : 'edit', d.kind === 'pdf' ? true : undefined); return; }
  const f = FILES[id];
  d = { id, name: f.name, kind: f.kind, dirty: false, status: 'Opened', undo: [], redo: [], at: 0, zoom: 1, tab: 'home', read: f.kind === 'pdf', side: 'pages', q: '', opt: {}, hit: 0, whole: true };
  if (f.kind === 'pdf') { d.pages = f.pages(); d.sig = []; d.title = f.title; }
  if (f.kind === 'docx') d.html = AGREEMENT;
  if (f.kind === 'pptx') d.html = SLIDES.slice();
  if (f.kind === 'xlsx') { d.cells = sheetCells(); d.at = [0, 0]; }
  S.docs.push(d); go(id, f.kind === 'pdf' ? 'home' : 'edit');
  if (f.kind === 'docx') toast('Agreement.docx opened as a Write document.');
  if (f.kind === 'xlsx') toast('Budget.xlsx opened as Sheets.');
  if (f.kind === 'pptx') toast('Presentation opened.');
}
function shut(id) {
  const d = S.docs.find(x => x.id === id); if (!d) return;
  const gone = () => { const i = S.docs.indexOf(d); S.docs.splice(i, 1); if (S.over?.d === d) S.over = null; const n = S.docs[Math.min(i, S.docs.length - 1)]; if (S.cur === id) { S.cur = null; S.ws = 'home'; if (n) { S.cur = n.id; S.ws = n.kind === 'pdf' ? 'home' : 'edit'; } } S.back = S.back.filter(p => p.cur !== id); S.fwd = S.fwd.filter(p => p.cur !== id); render(); };
  if (!d.dirty) { gone(); return; }
  dialog('', 'Unsaved changes', `<h2>${esc(d.name)} has unsaved changes.</h2><p class="hint">Save before closing?</p>${row('Save', 'Cancel', '<button type="button" class="secondary press" data-no>Don\'t save</button>')}`, w => { $('[data-no]', w).onclick = () => { closeDialog(); gone(); }; $('[data-yes]', w).onclick = () => { closeDialog(); save(d); gone(); }; });
}
function save(d = doc()) {
  if (!d) { toast('Open a PDF first, then pick the tool.'); return; }
  settle(d); d.dirty = false; toast(`Saved to ${DIR}${d.name}.`); render();
}

/* ------------------------------------------------------------------ drawing a PDF page */
const ruler = document.createElement('canvas').getContext('2d');
const wide = (t, l) => { ruler.font = `${l.b ? 700 : 400} ${l.s}px Helvetica, Arial, "Liberation Sans", sans-serif`; return ruler.measureText(t).width; };
/* where the words are: [page, line, from, to] */
function places(d, re) { const out = []; d.pages.forEach((p, pi) => p.l.forEach((l, li) => { re.lastIndex = 0; let m; while ((m = re.exec(l.t))) { if (!m[0]) { re.lastIndex++; continue; } out.push([pi, li, m.index, m.index + m[0].length]); } })); return out; }
const sigHtml = (s, on) => `<div class="sig${on ? ' on' : ''}" ${on ? 'tabindex="0" role="group" aria-label="Your signature. Arrow keys move it, plus and minus size it."' : ''} style="left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px">${s.img ? `<img alt="Signature" src="${s.img}">` : `<svg viewBox="0 0 ${s.vw} 36" preserveAspectRatio="none" role="img" aria-label="Signature: ${esc(s.t)}"><text x="2" y="26" font-size="26" textLength="${s.vw - 4}" lengthAdjust="spacingAndGlyphs" fill="#1D3C8F">${esc(s.t)}</text></svg>`}${on ? '<span class="cor"></span>' : ''}</div>`;
function pageIn(d, i, scale, mode, hits) {
  const p = d.pages[i];
  const lines = p.l.map((l, li) => {
    const st = `left:${l.x}px;top:${l.y}px;font-size:${l.s}px;font-weight:${l.b ? 700 : 400};${l.i ? 'font-style:italic;' : ''}${l.u ? 'text-decoration:underline;' : ''}`;
    if (mode === 'edit') return d.sel === li ? `<span class="ln" contenteditable="true" role="textbox" aria-label="Line of text" spellcheck="false" data-edit style="${st}">${esc(l.t)}</span>` : `<button type="button" class="ln" data-line="${li}" style="${st}">${esc(l.t)}</button>`;
    let t = '', at = 0; (hits || []).forEach((h, k) => { if (h[0] === i && h[1] === li) { t += esc(l.t.slice(at, h[2])) + `<mark${k === d.hit ? ' class="on"' : ''}>${esc(l.t.slice(h[2], h[3]))}</mark>`; at = h[3]; } });
    return `<span class="ln" style="${st}">${t}${esc(l.t.slice(at))}</span>`;
  }).join('');
  const box = (c, r) => `<i class="${c}" style="left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px"></i>`;
  return `<div class="pgin" style="transform:scale(${scale})">${p.pic ? `<img alt="Drawing of a ${p.pic[5].toLowerCase()}" src="${D.photos[p.pic[4]]}" style="left:${p.pic[0]}px;top:${p.pic[1]}px;width:${p.pic[2]}px;height:${p.pic[3]}px">` : ''}${(p.r || []).map(r => box('rule', r)).join('')}${lines}${(p.k || []).map(r => box('blk', r)).join('')}${d.sig.filter(s => s.p === i).map(s => sigHtml(s, mode === 'sign' && s === d.sig.at(-1))).join('')}</div>`;
}
const page = (d, i, mode, hits) => { const z = zoomOf(d); return `<div class="page${mode === 'edit' ? ' editpage' : ''}" data-i="${i}" style="width:${816 * z}px;height:${1056 * z}px">${pageIn(d, i, z * 4 / 3, mode, hits)}</div>`; };
const zoomOf = d => d.zoom * Math.min(1, (pb.clientWidth - 16) / 816);
const thumbs = d => `<nav class="thumbs" aria-label="Pages">${d.pages.map((p, i) => `<button class="thumb" data-i="${i}" aria-label="Page ${i + 1}" aria-current="${i === d.at}"><div class="pic" style="height:119px">${pageIn(d, i, 92 / 612).replace(/<img alt="[^"]*"/, '<img alt=""')}</div>${i + 1}</button>`).join('')}</nav>`;

/* ------------------------------------------------------------------ the window */
const over = document.createElement('div'), app = document.createElement('div'), side = document.createElement('div');
app.className = 'app';
function render(keepFocus = true) {
  const a = document.activeElement, mark = keepFocus && pb.contains(a) && !a.closest('.dialog-wrap') ? focusKey(a) : null;
  const d = doc(), edit = d && S.ws === 'edit' && (d.kind !== 'pdf' || !d.read) && d.kind !== 'xlsx';
  const v = $('.viewer', app), top = v?.scrollTop || 0, sameDoc = v?.dataset.id === (d?.id ?? '') + S.ws + d?.read;
  app.className = 'app' + (edit ? ' onerow' : ''); pb.className = 'pb' + (S.night ? ' dark' : '') + (S.askOpen ? ' asking' : ''); win.classList.toggle('night', S.night); pb.toggleAttribute('data-reading', !!(d?.kind === 'pdf' && S.ws === 'home' && d.read));
  app.innerHTML = titlebar(d) + (edit ? '' : ribbon(d)) + `<div class="wsrow"><div class="ws">${body(d, edit)}</div></div>` + status(d);
  wireLooks(d, edit);
  const nv = $('.viewer', app); if (nv) { nv.dataset.id = (d?.id ?? '') + S.ws + d?.read; if (sameDoc) nv.scrollTop = top; }
  overlay(); askPanel();
  $('#wtitle').textContent = d ? `${d.dirty ? '• ' : ''}${d.kind === 'xlsx' ? 'Budget' : d.name} - PDFBrick` : 'PDFBrick';
  if (mark) (mark === 'edit' ? $('[data-edit]', pb) : $(mark, pb))?.focus({ preventScroll: true });
}
function focusKey(a) {
  if (a.matches('[data-edit]')) return 'edit';
  for (const at of a.attributes) if (at.name.startsWith('data-') && !/first|state/.test(at.name)) { const p = a.closest('.askpanel, .redact, .sheetapp, .titlebar, .readbar'); return `${p ? '.' + p.classList[0] + ' ' : ''}[${at.name}${at.value ? `="${CSS.escape(at.value)}"` : ''}]`; }
  return a.id ? '#' + a.id : null;
}
function titlebar(d) {
  const box = document.createElement('div'); box.innerHTML = tpl('title');
  const brand = $('.brand', box), b = document.createElement('div'); b.className = 'brand'; b.innerHTML = $('svg', brand).outerHTML + 'PDFBrick'; brand.replaceWith(b);
  $('.filetabs', box).innerHTML = `<div class="filetab hometab" role="tab" data-start tabindex="0" aria-selected="${!d}" aria-label="Start screen">${ic('home')}</div>` + S.docs.map(x => `<div class="filetab" role="tab" data-doc="${x.id}" tabindex="0" aria-selected="${x === d}">${x.dirty ? '<i class="dot" role="img" aria-label="Unsaved changes"></i>' : ''}<span>${esc(x.name)}</span><button class="iconbtn" data-close-doc="${x.id}" aria-label="Close ${esc(x.name)}">${ic('x')}</button></div>`).join('');
  $('.viewchip b', box).textContent = viewName(S.view); const dn = $('[data-act=daynight]', box); dn.setAttribute('aria-label', S.night ? 'Switch to day' : 'Switch to night'); dn.classList.toggle('night', S.night);
  return box.innerHTML;
}
const viewName = v => ({ everything: 'Everything', everyday: 'Everyday', office: 'Office work', engineer: 'Network engineer', developer: 'Developer', research: 'Student and research', creator: 'Media and design' }[v]);
const TABN = { home: 'File', edit: 'Edit', research: 'Research', publish: 'Publish', database: 'Database', draw: 'Draw', tools: 'Tools', inspect: 'Inspect' };
function ribbon(d) {
  if (d?.kind === 'pdf' && S.ws === 'home' && d.read) return '';
  const box = document.createElement('div'); box.innerHTML = tpl('ribbon');
  $('.wstabs', box).innerHTML = D.views[S.view].tabs.map(t => `<button class="tab" role="tab" data-ws="${t}" aria-selected="${t === S.ws}">${TABN[t]}</button>`).join('');
  navs(box); $('.readmode', box)?.toggleAttribute('hidden', !d);
  const f = $('[data-act=foldtools]', box); if (f) f.setAttribute('aria-pressed', S.fold);
  $('.suggestbtn', box)?.toggleAttribute('hidden', !S.ask);
  return box.innerHTML;
}
function navs(box) { const b = $('[data-nav=back]', box), f = $('[data-nav=forward]', box); if (b) b.disabled = !S.back.length; if (f) f.disabled = !S.fwd.length; }
function status(d) {
  if (!d || S.ws === 'settings') return '<footer class="status"><span>No file open</span></footer>'.replace('No file open', d ? pageOf(d) : 'No file open');
  return `<footer class="status"><span>${pageOf(d)}</span><span>${Math.round((d.kind === 'pdf' ? zoomOf(d) : d.fit || 1) * 100)}%</span>${d.q && d.read ? `<span>${d.hits?.length ? `${d.hit + 1} of ${d.hits.length} hits` : 'No hits'}</span>` : ''}<div class="spacer"></div><span>${esc(d.status)}</span>${d.dirty ? '<span>Unsaved changes</span>' : `<span class="ok">${ic('check', 'ico sm')}Saved</span>`}</footer>`;
}
const pageOf = d => d.kind === 'pdf' ? `Page ${d.at + 1} of ${d.pages.length}` : d.kind === 'pptx' ? `Page ${d.at + 1} of 3` : 'Page 1 of 1';

/* ---- the middle of the window */
function body(d, edit) {
  if (S.ws === 'settings') return settings();
  if (S.ws === 'tools') return toolbox();
  if (edit) return editor(d);
  if (d && S.ws === 'draw' && d.sig?.length) return signing(d);
  if (d && S.ws === 'home') return reader(d);
  if (S.ws === 'home') return start();
  if (!d && S.ws === 'edit') return empty('Edit needs a file.', 'Open Lease.pdf, then click a line to change it.');
  return empty(`${TABN[S.ws]} is not in this demo.`, D.hints[TABN[S.ws]] ? D.hints[TABN[S.ws]] + '. The app has it.' : 'The app has it.', true);
}
const empty = (h, p, get) => `<div class="dempty"><h2>${esc(h)}</h2><p class="hint">${esc(p)}</p>${get ? '<p><a class="lnk" href="/get">Download PDFBrick</a></p>' : ''}<button class="secondary press" data-files>${ic('files')}<span>Open a file</span></button></div>`;
function start() {
  const V = D.views[S.view], tile = t => `<button class="stile press" data-tile="${t}"${t === 'pdf' ? ' aria-label="Open, Ctrl+O"' : ''}><span class="tic">${ic('t_' + t)}</span><span>${D.labels[t]}</span>${t === 'pdf' ? '<kbd>Ctrl+O</kbd>' : ''}</button>`;
  const first = V.tiles.slice(); if (S.ask) first.splice(1, 0, 'ask');
  const shown = [...first, ...(S.more ? V.rest : [])];
  return `<div class="start"><div class="startin">${S.first ? tpl('welcome') : ''}<section class="stnew" aria-labelledby="st-h"><div class="sthead"><h1 id="st-h">Start something</h1><button class="lnk sthelp" data-hints aria-expanded="${S.hints}">${ic('q')}<span>What each one does</span></button></div>
<div class="tiles" role="group" aria-label="Start something"><div class="strow">${first.map(tile).join('')}<button class="stile press" data-more aria-expanded="${S.more}"><span class="tic">${ic('t_more')}</span><span>More</span></button></div>${S.more ? `<div class="strow strest">${V.rest.map(tile).join('')}</div>` : ''}</div>
${S.hints ? `<dl class="sthints">${shown.map(t => `<div><dt>${D.labels[t]}</dt><dd>${D.hints[D.labels[t]] || ''}</dd></div>`).join('')}</dl>` : ''}</section>
<div class="stcols"><section class="stright" aria-labelledby="yf-h"><h2 id="yf-h">Your files</h2><button class="secondary press stfiles" data-files>${ic('files')}<span>Open Your files</span></button></section></div>
<footer class="stfoot dropzone"><span>Drop files anywhere to open them. Nothing leaves this computer.</span><button class="lnk tpl-link" data-learn>Learn PDFBrick</button><button class="lnk tpl-link" data-privacy>Privacy</button><button class="lnk tpl-link donate-link" data-donate>${ic('heart', 'heart')}Donate</button></footer></div></div>`;
}

/* ---- all 84 tools */
const shownTools = () => D.tools.map(t => t[0]).filter(id => !D.views[S.view].off.includes(id));
function tileOf(id) {
  const t = TOOL[id], fav = S.favs.includes(id);
  return `<div class="tile-wrap"><button class="tile press" data-tool="${id}"><span class="tic">${svg(t.icon)}</span><span>${esc(t.name)}</span></button><button type="button" class="hint-q" data-hint="${id}" aria-label="About ${esc(t.name)}">${ic('q')}</button><button class="fav" data-fav="${id}" aria-pressed="${fav}" aria-label="${fav ? 'Remove from' : 'Add to'} favourites: ${esc(t.name)}">${ic('star', 'ico star')}</button></div>`;
}
function match(q) {
  const words = q.toLowerCase().split(/\s+/).filter(w => w && !['a', 'the', 'my', 'make', 'to', 'pdf', 'i', 'want'].includes(w)); if (!words.length) words.push(q.toLowerCase());
  return shownTools().map(id => { const t = TOOL[id], n = t.name.toLowerCase(), k = (t.words || '').toLowerCase(); let s = 0; for (const w of words) { const x = n.startsWith(w) ? 4 : n.includes(w) ? 3 : k.includes(w) ? 2 : 0; if (!x) return [id, 0]; s += x; } return [id, s]; }).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
const sec = (h, ids) => ids.length ? `<section><h2 class="sec">${esc(h)}</h2><div class="grid tiles${S.list ? ' list' : ''}">${ids.map(tileOf).join('')}</div></section>` : '';
function sections() {
  const all = shownTools();
  if (S.find) { const m = match(S.find); return m.length ? sec('Tools', m) : `<p class="hint">No tool found for “${esc(S.find)}”.</p>`; }
  if (S.sort === 'question') return `<div class="tb-ask"><nav class="tb-qs" aria-label="What are you trying to do?">${D.qs.map((q, i) => `<button data-q="${i}" aria-current="${i === S.q}">${esc(q[0])}</button>`).join('')}</nav><div>${sec(D.qs[S.q][0], D.qs[S.q][1].filter(id => all.includes(id)))}</div></div>`;
  const top = sec('Favourites', S.favs.filter(id => all.includes(id))) + sec('Last used', S.used);
  if (S.sort === 'az') return top + sec('All tools, A to Z', all.slice().sort((a, b) => TOOL[a].name.localeCompare(TOOL[b].name)));
  return top + D.groups.map(([h, ids]) => sec(h, ids.filter(id => all.includes(id)))).join('');
}
const toolbox = () => `<main class="toolbox">${tpl('tbhead')}<div class="tb-sections">${sections()}</div></main>`;

/* ---- Settings: the two parts that matter here */
const settings = () => `<div class="settings">${tpl('setnav')}<main><div class="wrap">${tpl('setapp')}<h1 class="packs-h" id="set-intelligence">Intelligence</h1><div class="aiswitch" role="radiogroup" aria-label="AI" style="--n:2;--at:${S.ask ? 1 : 0}"><span class="aiknob" aria-hidden="true"></span><button role="radio" class="press" data-aiswitch="off" aria-checked="${!S.ask}">Off</button><button role="radio" class="press" data-aiswitch="ask" aria-checked="${S.ask}">Ask</button></div><p class="hint packs-hint">${S.ask ? 'Ask works offline on this PC. AI apps (MCP) are off.' : 'All AI is off: Ask, learning from your files, the Writing Assistant and AI apps (MCP).'}</p></div></main></div>`;

/* ---- reading */
function finds(d) {
  if (!d.q) { d.hits = null; return; }
  let re; try { re = new RegExp(d.opt.regex ? d.q : (d.opt.wholeWord ? '\\b' : '') + d.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (d.opt.wholeWord ? '\\b' : ''), d.opt.matchCase ? 'g' : 'gi'); } catch { d.hits = []; return; }
  d.hits = places(d, re); d.hit = Math.min(d.hit, Math.max(0, d.hits.length - 1));
}
function reader(d) {
  finds(d);
  const chip = (k, t) => `<button class="chip press" data-opt="${k}" aria-pressed="${!!d.opt[k]}">${t}</button>`;
  const near = h => { const all = d.pages[h[0]].l.map(l => l.t), t = all.slice(h[1] - 1 < 0 ? 0 : h[1] - 1, h[1]).join(' '), l = all[h[1]], n = all[h[1] + 1] || ''; return `…${esc((t + ' ' + l.slice(0, h[2])).slice(-40))}<mark>${esc(l.slice(h[2], h[3]))}</mark>${esc((l.slice(h[3]) + ' ' + n).slice(0, 40))}…`; };
  const panel = d.q ? `<aside class="panel" aria-label="Search results"><header><h2>Search results</h2><button class="iconbtn" data-closefind aria-label="Close search results">${ic('x')}</button></header><div class="chips">${chip('matchCase', 'Match case')}${chip('wholeWord', 'Whole word')}${chip('regex', 'Regex')}</div><div class="results">${d.hits.length ? `<div class="group">${esc(d.name)} <span>· ${d.hits.length} ${d.hits.length === 1 ? 'hit' : 'hits'}</span></div>` : '<p class="hint">Nothing found.</p>'}${d.hits.map((h, k) => `<button class="hit" data-k="${k}" aria-current="${k === d.hit}"><span class="where">p. ${h[0] + 1} ·</span> ${near(h)}</button>`).join('')}</div><footer>Enter next hit · Shift+Enter previous · Esc close</footer></aside>` : '';
  return `${tpl(d.read ? 'readbar' : 'filetools')}<div class="body">${d.side === 'pages' ? thumbs(d) : ''}<main class="viewer" tabindex="0" aria-label="Document">${d.pages.map((p, i) => page(d, i, 'read', d.hits)).join('')}</main>${panel}</div>`;
}
function toPage(d, i) { d.at = Math.max(0, Math.min(d.pages.length - 1, i)); const p = $(`.viewer .page[data-i="${d.at}"]`, app), v = $('.viewer', app); if (p) v.scrollTop = p.offsetTop - v.offsetTop - 12; marksNow(d); }
function marksNow(d) { $$('.thumb', app).forEach((t, i) => t.setAttribute('aria-current', i === d.at)); const n = $('[data-r=page]', app); if (n && document.activeElement !== n) n.value = d.at + 1; const s = $('.status span', app); if (s) s.textContent = pageOf(d); const w = $('.askwhere', side); if (w && d.kind === 'pdf') w.textContent = `${d.name} · page ${d.at + 1}`; }

/* ---- editing: PDF, Write and Slides share the ribbon */
const KEY = { pdf: 'ed', docx: 'wr', pptx: 'sl' };
function editor(d) {
  const tabs = document.createElement('div'); tabs.innerHTML = tpl('wtabs');
  $$('.wtab', tabs).forEach(b => { const t = b.dataset.tab, has = ['home', 'insert', 'layout', 'make'].includes(t) || (t === 'review' && d.kind === 'docx') || (t === 'textbox' && d.kind === 'pdf' && d.sel != null); if (!has) b.remove(); else { b.hidden = false; b.setAttribute('aria-selected', t === d.tab); b.tabIndex = t === d.tab ? 0 : -1; } });
  navs(tabs); $('.suggestbtn', tabs).hidden = !S.ask; $('.readmode', tabs)?.setAttribute('aria-label', 'Read'); $('.foldtools', tabs)?.setAttribute('aria-pressed', S.fold);
  let mid;
  if (d.kind === 'pdf') mid = `<main class="viewer editstage" tabindex="-1" aria-label="Page">${page(d, d.at, 'edit')}</main>`;
  if (d.kind === 'docx') { const z = d.fit = Math.min(1, (pb.clientWidth - 16) / 816); mid = `<main class="viewer editstage" tabindex="-1" aria-label="Page"><div class="page editpage docpage" style="width:${816 * z}px;height:${1056 * z}px"><div style="position:absolute;width:816px;height:1056px;transform:scale(${z});transform-origin:0 0"><div class="wdoc" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Agreement.docx" spellcheck="false" data-doc-text>${d.html}</div></div></div></main>`; }
  if (d.kind === 'pptx') { const z = d.fit = Math.max(.3, Math.min(1.12, (pb.clientWidth - (pb.clientWidth > 760 ? 170 : 16) - (S.askOpen && pb.clientWidth >= 1100 ? 400 : 0)) / 960)); mid = `<main class="viewer editstage" tabindex="-1" aria-label="Page"><div class="page editpage" style="width:${960 * z}px;height:${540 * z}px"><div class="sld" style="transform:scale(${z})">${d.html[d.at].replace(/<div /g, '<div contenteditable="true" role="textbox" aria-label="Text on the slide" spellcheck="false" ')}</div></div></main>`; }
  const n = d.kind === 'pdf' ? d.pages.length : 3;
  const nav = d.kind === 'docx' ? '' : tpl('drawnav').replace(/Page 1 of \d/, `Page ${d.at + 1} of ${n}`);
  return tabs.innerHTML + (S.fold ? '' : tpl(`${KEY[d.kind]}_${d.tab === 'textbox' ? 'home' : d.tab}`)) + `<div class="body">${nav}${mid}</div>`;
}
/* the line being edited goes back into the page */
function settle(d) { const e = $('[data-edit]', app); if (!d || d.kind !== 'pdf' || d.sel == null || !e) return; const l = d.pages[d.at].l[d.sel], t = e.textContent.replace(/\s+/g, ' ').trim(); if (l && t !== l.t) l.t = t; }
function signing(d) {
  d.at = d.sig.at(-1).p;
  return `${tpl('drawtools')}<div class="body">${tpl('drawnavs').replace(/1 of 2/, `${d.at + 1} of ${d.pages.length}`)}<main class="viewer drawstage" tabindex="0" aria-label="Drawing canvas">${page(d, d.at, 'sign')}</main>${tpl('drawpanel')}</div>`;
}

/* after each drawing: the small states the templates cannot know */
function wireLooks(d, edit) {
  if (S.ws === 'tools') { const f = $('.tb-find input', app); f.value = S.find; $$('[data-sort]', app).forEach(b => b.setAttribute('aria-checked', b.dataset.sort === S.sort)); $$('.toolbox .tb-head [data-view]', app).forEach(b => b.setAttribute('aria-checked', (b.dataset.view === 'list') === S.list)); f.oninput = () => { S.find = f.value.trim(); $('.tb-sections', app).innerHTML = sections(); }; }
  if (S.ws === 'settings') { $$('[data-key=theme]', app).forEach(b => b.setAttribute('aria-checked', b.dataset.v === (S.sys ? 'system' : S.night ? 'dark' : 'light'))); }
  if (d?.kind === 'pdf' && S.ws === 'home' && !d.read) { const v = $('.viewer', app); v.onscroll = () => { let at = 0; $$('.page', v).forEach((p, i) => { if (p.offsetTop - v.offsetTop <= v.scrollTop + v.clientHeight / 2) at = i; }); if (at !== d.at) { d.at = at; marksNow(d); } }; }
  if (d?.kind === 'pdf' && S.ws === 'home' && d.read) {
    $('.rcount', app).textContent = `of ${d.pages.length}`; const n = $('[data-r=page]', app); n.value = d.at + 1; n.onchange = () => toPage(d, (parseInt(n.value, 10) || 1) - 1); $('.rz', app).textContent = Math.round(zoomOf(d) * 100) + '%';
    $('[data-r=ask]', app)?.toggleAttribute('hidden', !S.ask); $('[data-r=hand]', app).setAttribute('aria-pressed', !!d.hand);
    const f = $('.rsearch input', app); f.value = d.q; f.oninput = () => { d.q = f.value.trim(); d.hit = 0; const c = f.selectionStart; render(false); const g = $('.rsearch input', app); g.focus(); g.setSelectionRange(c, c); showHit(d); };
    f.onkeydown = e => { if (e.key === 'Enter' && d.hits?.length) { d.hit = (d.hit + (e.shiftKey ? -1 : 1) + d.hits.length) % d.hits.length; render(false); $('.rsearch input', app).focus(); showHit(d); } if (e.key === 'Escape') { d.q = ''; render(false); $('.rsearch input', app).focus(); } };
    const v = $('.viewer', app); v.style.cursor = d.hand ? 'grab' : ''; v.onscroll = () => { const ps = $$('.page', v); let at = 0; ps.forEach((p, i) => { if (p.offsetTop - v.offsetTop <= v.scrollTop + v.clientHeight / 2) at = i; }); if (at !== d.at) { d.at = at; marksNow(d); } };
    if (d.hand) v.onpointerdown = e => { const y = e.clientY, x = e.clientX, t = v.scrollTop, l = v.scrollLeft; v.setPointerCapture(e.pointerId); v.onpointermove = m => { v.scrollTop = t - (m.clientY - y); v.scrollLeft = l - (m.clientX - x); }; v.onpointerup = () => { v.onpointermove = null; }; };
  }
  if (edit) {
    const e = $('[data-edit]', app);
    if (e) { const l = d.pages[d.at].l[d.sel]; for (const [c, k] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u']]) $(`[data-cmd=${c}]`, app)?.setAttribute('aria-pressed', !!l[k]); const z = $('[data-v=size]', app); if (z) z.textContent = l.s; const ff = $('[data-v=family]', app); if (ff) ff.textContent = 'Noto Sans'; e.onkeydown = k => { if (k.key === 'Enter' || k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); settle(d); d.sel = null; render(false); $('.viewer', app).focus(); } }; e.onpaste = p => { p.preventDefault(); document.execCommand('insertText', false, p.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); }; }
    const w = $('[data-doc-text]', app);
    if (w) { if (d.html === AGREEMENT) { const f = $('[data-v=family]', app); if (f) { f.textContent = 'Cambria'; $('[data-v=size]', app).textContent = '28'; } } typing(w, d, () => w.innerHTML, h => { d.html = h; }); }
    if (d.kind === 'pptx') { const s = $('.sld', app); typing(s, d, () => { const c = s.cloneNode(true); $$('[contenteditable]', c).forEach(x => ['contenteditable', 'role', 'aria-label', 'spellcheck'].forEach(a => x.removeAttribute(a))); return c.innerHTML; }, h => { d.html = d.html.slice(); d.html[d.at] = h; }); }
  }
  if (d && S.ws === 'draw' && d.sig?.length) dragSig(d);
}
function typing(el, d, get, set) {
  let last = 0; el.onpaste = p => { p.preventDefault(); document.execCommand('insertText', false, p.clipboardData.getData('text/plain')); };
  el.oninput = () => { if (Date.now() - last > 900) { d.undo.push(d.html); if (d.undo.length > MOST) d.undo.shift(); d.redo = []; } last = Date.now(); set(get()); if (!d.dirty) { d.dirty = true; soft(d); } };
}
/* the marks of an unsaved file, without drawing the page again under the typing */
function soft(d) { const t = $(`.filetab[data-doc="${d.id}"]`, app); if (t && !$('.dot', t)) t.insertAdjacentHTML('afterbegin', '<i class="dot" role="img" aria-label="Unsaved changes"></i>'); $('.status .ok', app)?.replaceWith(Object.assign(document.createElement('span'), { textContent: 'Unsaved changes' })); $('#wtitle').textContent = `• ${d.name} - PDFBrick`; }
function showHit(d) { const m = $('.pgin mark.on', app); if (m) { const v = $('.viewer', app), r = m.getBoundingClientRect(), b = v.getBoundingClientRect(); if (r.top < b.top || r.bottom > b.bottom) v.scrollTop += r.top - b.top - b.height / 3; } }

/* ------------------------------------------------------------------ the tools the demo has */
function useTool(id) {
  const t = TOOL[id], d = doc();
  if (t.needs && d?.kind !== 'pdf') { toast('Open a PDF first, then pick the tool.'); return; }
  if (!RUN[id]) { notHere(t.name, t.hint); return; }
  settle(d); RUN[id](d);
}
const used = id => { S.used = [id, ...S.used.filter(x => x !== id)].slice(0, 6); };
const RUN = {
  compress(d) {
    dialog('wide', 'Compress PDF', `<h2>Compress PDF</h2><label class="lbl" for="fld-level">How much</label><select id="fld-level"><option value="low">Light: pictures stay sharp</option><option value="medium" selected>Recommended: good for screen and printing</option><option value="high">Strong: smallest file, pictures get softer</option></select>${row('Compress')}`, w => {
      $('[data-yes]', w).onclick = () => {
        const lv = $('select', w).value; closeDialog();
        if (!d.whole) { notHere('Compressing a file you changed', 'The demo only has the sizes PDFBrick measured on the files as they came.'); return; }
        const [pc, a, b, n] = FILES[d.id].small[lv]; change(d, 'Compressed', () => undefined); used('compress'); render();
        $('.resultcard', pb)?.remove(); toasts.replaceChildren(); const c = document.createElement('div'); c.className = 'resultcard'; c.setAttribute('role', 'status');
        c.innerHTML = `<div class="rchead"><b>${pc}% smaller</b><button class="iconbtn press" aria-label="Close">${ic('x')}</button></div><div class="rcbar"><span>Before</span><span class="rctrack"><i class="ghost" style="width:100%"></i></span><span class="rcval">${a}</span></div><div class="rcbar"><span>After</span><span class="rctrack"><i style="width:${100 - pc}%"></i></span><span class="rcval">${b}</span></div><p>${n ? n + ' pictures re-encoded. ' : ''}Save to keep it.</p>`;
        $('button', c).onclick = () => c.remove(); pb.append(c); setTimeout(() => c.remove(), 12000);
      };
    });
  },
  merge(d) {
    pick('Merge PDF', ['pdf'], true, ids => {
      if (d.pages.length > 20) { notHere('A file of more than 20 pages', 'The demo is kept small so it stays light in your browser.'); return; }
      change(d, `Merged ${ids.length} ${ids.length === 1 ? 'file' : 'files'}`, () => ids.forEach(id => d.pages.push(...FILES[id].pages()))); used('merge'); render(); toast(`Added ${ids.length} ${ids.length === 1 ? 'file' : 'files'} at the end.`);
    });
  },
  sign(d) {
    dialog('wide signpad', 'Sign', `<h2>Sign</h2><p class="hint">Sign in the box with your finger, a pen or the mouse, or type your name.</p><input class="sig-type" placeholder="Or type your name" aria-label="Type your name to sign" maxlength="40" autocomplete="off" data-first><canvas width="1000" height="360" aria-label="Signature area"></canvas><div class="row"><button type="button" class="secondary press" data-clear>Clear</button><div class="spacer"></div><button type="button" class="secondary press" data-x>Cancel</button><button type="button" class="primary press" data-yes>Place on page</button></div>`, w => {
      const c = $('canvas', w), g = c.getContext('2d'), n = $('input', w), yes = $('[data-yes]', w); let ink = null;
      g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#1D3C8F'; c.style.touchAction = 'none';
      const see = () => { yes.disabled = !ink && !n.value.trim(); }, wipe = () => { g.clearRect(0, 0, 1000, 360); ink = null; }; see();
      n.oninput = () => { wipe(); g.font = '120px "Segoe Script", "Brush Script MT", cursive'; g.textAlign = 'center'; g.fillText(n.value, 500, 220, 940); see(); };
      const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * 1000 / r.width, (e.clientY - r.top) * 360 / r.height]; };
      c.onpointerdown = e => { if (n.value) { n.value = ''; wipe(); } c.setPointerCapture(e.pointerId); let [x, y] = at(e); ink ||= [x, y, x, y]; g.beginPath(); g.moveTo(x, y); c.onpointermove = m => { [x, y] = at(m); g.lineTo(x, y); g.stroke(); ink = [Math.min(ink[0], x), Math.min(ink[1], y), Math.max(ink[2], x), Math.max(ink[3], y)]; }; c.onpointerup = c.onpointercancel = () => { c.onpointermove = null; }; see(); };
      $('[data-clear]', w).onclick = () => { n.value = ''; wipe(); see(); };
      yes.onclick = () => {
        let s; const t = n.value.trim();
        if (t) { ruler.font = '26px "Segoe Script", "Brush Script MT", cursive'; const vw = Math.ceil(ruler.measureText(t).width) + 8; s = { t, vw, w: Math.min(vw, 260), h: 36 }; }
        else { const [x, y, x2, y2] = [Math.max(0, ink[0] - 8), Math.max(0, ink[1] - 8), Math.min(1000, ink[2] + 8), Math.min(360, ink[3] + 8)], k = document.createElement('canvas'); k.width = x2 - x; k.height = y2 - y; k.getContext('2d').drawImage(c, -x, -y); const f = Math.min(1, 200 / k.width, 90 / k.height); s = { img: k.toDataURL(), w: k.width * f, h: k.height * f }; }
        Object.assign(s, { p: d.at, x: 306 - s.w / 2, y: 330 }); change(d, d.status, () => d.sig.push(s)); closeDialog(true); dlgBack = null; go(d.id, 'draw', false); $('.sig.on', app)?.focus({ preventScroll: true });
        toast('Signature placed. Drag it where it belongs and pull a corner to size it, then save.');
      };
    });
  },
  redact(d) { S.over = { d, at: d.at, marks: [], pat: '', q: '' }; overlay(); $('.redact [data-q]', over).focus(); },
};
function dragSig(d) {
  const el = $('.sig.on', app), s = d.sig.at(-1); if (!el) return;
  const z = () => zoomOf(d) * 4 / 3, put = () => { s.x = Math.max(0, Math.min(612 - s.w, s.x)); s.y = Math.max(0, Math.min(792 - s.h, s.y)); Object.assign(el.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h + 'px' }); };
  el.onpointerdown = e => { e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId); const o = { ...s }, x = e.clientX, y = e.clientY, size = e.target.closest('.cor'); el.onpointermove = m => { const dx = (m.clientX - x) / z(), dy = (m.clientY - y) / z(); if (size) { const f = Math.max(.3, Math.min(3, (o.w + dx) / o.w)); s.w = o.w * f; s.h = o.h * f; } else { s.x = o.x + dx; s.y = o.y + dy; } put(); }; el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; }; };
  el.onkeydown = e => { const m = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (m) { s.x += m[0]; s.y += m[1]; } else if (e.key === '+' || e.key === '=') { s.w *= 1.1; s.h *= 1.1; } else if (e.key === '-') { s.w /= 1.1; s.h /= 1.1; } else return; e.preventDefault(); put(); };
  el.scrollIntoView({ block: 'center' });
}

/* ---- redact */
const PAT = { email: /[\w.+-]+@[\w-]+\.[\w.]+/g, ipv4: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, ipv6: /\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b/gi, mac: /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, phone: /\b\d{3}-\d{3}-\d{4}\b/g, card: /\b(?:\d[ -]?){13,19}\b/g, imsi: /\b\d{15}\b/g };
function boxOf(d, [p, li, a, b]) { const l = d.pages[p].l[li]; return { p, x: l.x + wide(l.t.slice(0, a), l) - 1, y: l.y - 1, w: wide(l.t.slice(a, b), l) + 2, h: l.s + 2 }; }
const same = (a, b) => a.p === b.p && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 1;
function overlay() {
  if (!over.isConnected) return;
  $('.cellin, .finput:focus', over)?.blur(); /* a cell still being typed in is kept first */
  const keep = $('.dialog-wrap', over); $$('.redact, .sheetapp', over).forEach(x => x.remove());
  const d = doc();
  if (d?.kind === 'xlsx' && S.ws !== 'settings' && S.ws !== 'tools') { over.prepend(sheet(d)); sheetReady(d); }
  const r = S.over; app.inert = !!r || !!$('.sheetapp', over); if (!r) { if (keep) over.append(keep); return; }
  const box = document.createElement('div'); box.innerHTML = tpl('redact'); const e = box.firstElementChild; over.prepend(e);
  const z = Math.min(530 / 792, (pb.clientWidth > 760 ? $('main', e).clientHeight - 48 : 480) / 792, (pb.clientWidth - 90) / 612), pg = $('.rpage', e); pg.style.cssText = `width:${612 * z}px;height:${792 * z}px;position:relative;overflow:hidden;background:#fff`;
  pg.innerHTML = pageIn(r.d, r.at, z) + `<div class="rmarks">${r.marks.map((m, i) => m.p === r.at ? `<button class="rmark" data-m="${i}" style="left:${m.x * z}px;top:${m.y * z}px;width:${m.w * z}px;height:${m.h * z}px" aria-label="Remove this mark"></button>` : '').join('')}</div>`;
  const ps = new Set(r.marks.map(m => m.p)).size, n = r.marks.length;
  $('[data-count]', e).textContent = `Page ${r.at + 1} of ${r.d.pages.length} · ${n} ${n === 1 ? 'mark' : 'marks'} on ${ps} ${ps === 1 ? 'page' : 'pages'}`;
  const sel = $('[data-pat]', e), q = $('[data-q]', e), ok = $('[data-apply]', e); sel.value = r.pat; q.value = r.q; q.hidden = !!r.pat; ok.disabled = !n;
  sel.onchange = () => { r.pat = sel.value; overlay(); $('.redact [data-pat]', over).focus(); }; q.oninput = () => { r.q = q.value; }; q.onkeydown = k => { if (k.key === 'Enter') markAll(); };
  const markAll = () => { const w = r.q.trim(); if (!r.pat && !w) { q.focus(); return; } const re = r.pat ? PAT[r.pat] : new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), f = places(r.d, re).map(h => boxOf(r.d, h)); f.forEach(m => { if (!r.marks.some(x => same(x, m))) r.marks.push(m); }); const prop = !r.pat && r.d.title.toLowerCase().includes(w.toLowerCase()); if (prop && f.length) r.prop = true; overlay(); $('.redact [data-find]', over).focus(); toast(f.length ? `Marked ${f.length} ${f.length === 1 ? 'place' : 'places'}. Check each page before you redact.${prop ? ' They are also in document properties: Redact takes them out of there too.' : ''}` : 'Nothing found on the pages.'); };
  $('[data-find]', e).onclick = markAll;
  $$('.chk input', e).forEach(c => { c.onchange = () => { c.checked = false; notHere(c.closest('label').textContent.trim().split(' (')[0]); }; });
  const leave = () => { S.over = null; overlay(); $('.viewer, .toolbox [data-tool=redact]', app)?.focus(); };
  $('[data-x]', e).onclick = leave; $('[data-nav=back]', e).onclick = leave; e.onkeydown = k => { if (k.key === 'Escape') { k.stopPropagation(); leave(); } };
  $$('main > .iconbtn', e).forEach(b => { b.onclick = () => { r.at = Math.max(0, Math.min(r.d.pages.length - 1, r.at + +b.dataset.nav)); overlay(); $(`.redact main > [data-nav="${b.dataset.nav}"]`, over).focus(); }; });
  $$('.rmark', e).forEach(b => { b.onclick = () => { r.marks.splice(+b.dataset.m, 1); overlay(); $('.redact [data-find]', over).focus(); }; });
  pg.style.touchAction = 'none';
  pg.onpointerdown = ev => { if (ev.target.closest('.rmark')) return; ev.preventDefault(); const b = pg.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, g = document.createElement('div'); g.className = 'rmark'; $('.rmarks', pg).append(g); pg.setPointerCapture(ev.pointerId); let m; pg.onpointermove = v => { const x2 = Math.max(0, Math.min(b.width, v.clientX - b.left)), y2 = Math.max(0, Math.min(b.height, v.clientY - b.top)); m = [Math.min(x, x2), Math.min(y, y2), Math.abs(x2 - x), Math.abs(y2 - y)]; g.style.cssText = `left:${m[0]}px;top:${m[1]}px;width:${m[2]}px;height:${m[3]}px`; }; pg.onpointerup = pg.onpointercancel = () => { pg.onpointermove = pg.onpointerup = null; if (m && m[2] > 4 && m[3] > 4) r.marks.push({ p: r.at, x: m[0] / z, y: m[1] / z, w: m[2] / z, h: m[3] / z }); overlay(); }; };
  ok.onclick = () => dialog('wide', 'Redact for good?', `<h2>Redact for good?</h2><p class="hint">The marked content is removed from the file, not just covered. Undo works until you close the file.</p>${row('OK')}`, w => { $('[data-yes]', w).onclick = () => { closeDialog(true); dlgBack = null; redacted(r); }; });
  if (keep) over.append(keep);
}
function redacted(r) {
  const d = r.d, rows = []; S.over = null;
  change(d, 'Redacted', () => {
    if (r.prop) { rows.push(['Outside the page text (bookmarks, comments, form fields, properties)', 'document properties', 'Gone: replaced by a black bar']); d.title = ''; }
    d.pages.forEach((p, pi) => {
      const ms = r.marks.filter(m => m.p === pi); if (!ms.length) return; let n = 0; const out = [];
      p.l.forEach(l => {
        const hit = ms.filter(m => m.y < l.y + l.s * .8 && m.y + m.h > l.y + l.s * .2); if (!hit.length) { out.push(l); return; }
        let run = null, cut = false; [...l.t].forEach((ch, i) => { const x = l.x + wide(l.t.slice(0, i), l), c = x + wide(ch, l) / 2; if (hit.some(m => c > m.x && c < m.x + m.w)) { cut = true; run = null; } else if (run) run.t += ch; else out.push(run = { ...l, x, t: ch }); });
        if (cut) n++;
      });
      p.l = out.filter(l => l.t.trim()); p.k = [...(p.k || []), ...ms.map(m => [m.x, m.y, m.w, m.h])];
      rows.push([`Page ${pi + 1}`, n ? `${n} ${n === 1 ? 'piece' : 'pieces'} of text under the marks` : 'No text under the marks', 'Gone: cannot be searched, selected or copied']);
    });
  });
  used('redact'); d.at = r.marks[0].p; render();
  dialog('report', 'Redaction check', `<h2>Redacted and checked</h2><p class="hint">PDFBrick read the new file back and found nothing left of what was removed. Save the file to keep it. Before sharing, Secure Export can also remove properties and comments.</p><table><thead><tr><th>Where</th><th>Before</th><th>Result</th></tr></thead><tbody>${rows.map(x => `<tr>${x.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><div class="row"><button type="button" class="primary press" data-x>Close</button></div>`);
}

/* ------------------------------------------------------------------ Write: tracked changes, count, looks */
function review(d, cmd) {
  const w = $('[data-doc-text]', app), all = /all$/.test(cmd), yes = /accept/.test(cmd); let list = $$('del, ins', w);
  if (!all) { const s = getSelection(), n = s.rangeCount && w.contains(s.anchorNode) ? s.anchorNode : null, near = n && (n.nodeType === 3 ? n.parentNode : n).closest('del, ins'); list = near ? [near] : []; }
  if (!list.length) { toast(all ? 'There are no changes to decide.' : 'There is no change at the cursor.'); return; }
  d.undo.push(d.html); d.redo = []; const n = list.length;
  list.forEach(e => { if ((e.tagName === 'INS') === yes) e.replaceWith(...e.childNodes); else e.remove(); });
  w.normalize(); d.html = w.innerHTML; d.dirty = true; render(); toast(`${n} ${n === 1 ? 'change' : 'changes'} decided.`);
}
const FMT = { bold: 1, italic: 1, underline: 1, strike: 1 };
function command(d, b) {
  const c = b.dataset.cmd;
  if (c === 'save') { save(d); return true; }
  if (c === 'undo' || c === 'redo') { settle(d); undo(d, c, c === 'undo' ? 'redo' : 'undo'); return true; }
  if (d.kind === 'docx' && /^rv:(accept|reject)/.test(c)) { review(d, c); return true; }
  if (d.kind === 'docx' && c === 'wordcount') { const ps = $$('[data-doc-text] > *', app).map(p => p.textContent), t = ps.join(' ').trim(); toast(`${t.split(/\s+/).length} words · ${ps.join('').replace(/\s/g, '').length} characters · ${ps.filter(p => p.trim()).length} paragraphs`); return true; }
  if (FMT[c] && d.kind === 'pdf') { if (d.sel == null) { toast('Click a line on the page first.'); return true; } if (c === 'strike') return false; settle(d); const k = { bold: 'b', italic: 'i', underline: 'u' }[c], l = d.pages[d.at].l[d.sel]; l[k] = !l[k]; d.dirty = true; render(false); caret($('[data-edit]', app)); return true; }
  if (FMT[c]) { if (!document.activeElement?.closest('.wdoc, .sld')) ($('.wdoc', app) || $('.sld > div', app)).focus(); document.execCommand(c === 'strike' ? 'strikeThrough' : c); if (c !== 'strike') b.setAttribute('aria-pressed', document.queryCommandState(c)); return true; }
  return false;
}
function caret(e) { if (!e) return; e.focus({ preventScroll: true }); const r = document.createRange(); r.selectNodeContents(e); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

/* ------------------------------------------------------------------ Sheets: a small part of it, with real sums */
const COLW = [117, ...Array(13).fill(96)], XS = COLW.reduce((a, w) => [...a, a.at(-1) + w], [46]), ROWS = 24, LET = 'ABCDEFGHIJKLMN';
const sheetCells = () => { const c = {}; [['Item', 'Jan', 'Feb', 'Mar', 'Total'], ['Rent', 1850, 1850, 1850, '=SUM(B2:D2)'], ['Repairs', 120, 0, 340, '=SUM(B3:D3)'], ['Cleaning', 240, 240, 240, '=SUM(B4:D4)'], ['Total', '=SUM(B2:B4)', '=SUM(C2:C4)', '=SUM(D2:D4)', '=SUM(E2:E4)']].forEach((r, y) => r.forEach((v, x) => { c[LET[x] + (y + 1)] = { v: String(v), b: y === 0 || y === 4 }; })); return c; };
function val(c, k, seen = []) {
  const v = c[k]?.v ?? ''; if (v[0] !== '=') return v !== '' && !isNaN(v) ? +v : v;
  if (seen.includes(k)) return '#CIRC!';
  const src = v.slice(1).toUpperCase().replace(/\s+/g, ''); let i = 0; const inner = [...seen, k], num = x => { if (typeof x === 'string' && x) throw x[0] === '#' ? x : '#VALUE!'; return +x || 0; };
  const eat = re => { const m = re.exec(src.slice(i)); if (!m || m.index) return null; i += m[0].length; return m[0]; };
  const range = r => { const [, a, b, x, y] = /([A-N])(\d+):([A-N])(\d+)/.exec(r), o = []; for (let q = LET.indexOf(a); q <= LET.indexOf(x); q++) for (let z = +b; z <= +y; z++) o.push(val(c, LET[q] + z, inner)); return o; };
  const atom = () => {
    if (eat(/^\(/)) { const x = sum(); if (!eat(/^\)/)) throw '#ERROR!'; return x; }
    if (eat(/^-/)) return -num(atom());
    const f = eat(/^(SUM|AVERAGE|MIN|MAX|COUNT)\(/); if (f) { const xs = []; do { const r = eat(/^[A-N]\d+:[A-N]\d+/); if (r) xs.push(...range(r)); else xs.push(sum()); } while (eat(/^,/)); if (!eat(/^\)/)) throw '#ERROR!'; const e = xs.find(x => typeof x === 'string' && x[0] === '#'); if (e) throw e; const ns = xs.filter(x => typeof x === 'number'); return { 'SUM(': () => ns.reduce((a, b) => a + b, 0), 'AVERAGE(': () => { if (!ns.length) throw '#DIV/0!'; return ns.reduce((a, b) => a + b, 0) / ns.length; }, 'MIN(': () => ns.length ? Math.min(...ns) : 0, 'MAX(': () => ns.length ? Math.max(...ns) : 0, 'COUNT(': () => ns.length }[f](); }
    const cell = eat(/^[A-N]\d+/); if (cell) return val(c, cell, inner);
    const n = eat(/^\d+(\.\d+)?/); if (n) return +n; throw '#NAME?';
  };
  const mul = () => { let x = atom(), o; while ((o = eat(/^[*/]/))) { const y = num(atom()); if (o === '/' && !y) throw '#DIV/0!'; x = o === '*' ? num(x) * y : num(x) / y; } return x; };
  const sum = () => { let x = mul(), o; while ((o = eat(/^[+-]/))) { const y = num(mul()); x = o === '+' ? num(x) + y : num(x) - y; } return x; };
  try { const x = sum(); if (i < src.length) throw '#NAME?'; return typeof x === 'number' ? +x.toFixed(9) : x; } catch (e) { return typeof e === 'string' ? e : '#ERROR!'; }
}
const keyAt = d => LET[d.at[0]] + (d.at[1] + 1);
function sheet(d) {
  const e = document.createElement('div'); e.className = 'sheetapp'; e.setAttribute('role', 'region'); e.setAttribute('aria-label', 'Spreadsheet');
  const [cx, cy] = d.at, cur = d.cells[keyAt(d)];
  e.innerHTML = tpl('sh_' + d.tab) + `<div class="fbar"><span class="fref">${keyAt(d)}</span><span class="fx">fx</span><textarea class="finput" rows="1" wrap="off" aria-label="Cell contents" spellcheck="false">${esc(cur?.v ?? '')}</textarea></div>
<div class="grid" tabindex="0" data-grid role="group" aria-label="Cells. Arrow keys move, typing changes a cell."><div class="gsize" style="width:${XS.at(-1)}px;height:${24 + ROWS * 24}px"></div><div class="gcols" style="top:0">${COLW.map((w, i) => `<div class="ch${i === cx ? ' on' : ''}" style="inset-inline-start:${XS[i]}px;width:${w}px">${LET[i]}</div>`).join('')}</div><div class="grows" style="inset-inline-start:0">${Array.from({ length: ROWS }, (_, y) => `<div class="rh${y === cy ? ' on' : ''}" style="top:${24 + y * 24}px">${y + 1}</div>`).join('')}</div>
<div class="gcells">${Object.entries(d.cells).map(([k, c]) => { const x = LET.indexOf(k[0]), y = +k.slice(1) - 1, v = val(d.cells, k); return `<div class="cell" style="left:${XS[x]}px;top:${24 + y * 24}px;width:${COLW[x]}px;text-align:${c.a || (typeof v === 'number' ? 'right' : 'left')};${c.b ? 'font-weight:700;' : ''}${c.i ? 'font-style:italic;' : ''}">${esc(v)}</div>`; }).join('')}</div><div class="gsel" style="inset-inline-start:${XS[cx]}px;top:${24 + cy * 24}px;width:${COLW[cx]}px;height:24px"></div></div>
<footer class="tabsbar"><div class="stabs"><button class="stab" data-sheet="0" aria-current="true">Budget</button></div><button class="iconbtn press" data-c="addsheet" aria-label="Add sheet">+</button><span class="sstat" role="status">${keyAt(d)}: ${esc(val(d.cells, keyAt(d)) || 'empty')}</span></footer>`;
  $('.sstate', e).textContent = d.dirty ? 'Unsaved changes' : ''; $('[data-c=ask]', e)?.toggleAttribute('hidden', !S.ask); navs(e); const nb = $('.navback', e); if (nb) nb.disabled = false;
  $('[data-c=b]', e)?.setAttribute('aria-pressed', !!cur?.b); $('[data-c=i]', e)?.setAttribute('aria-pressed', !!cur?.i);
  return e;
}
function sheetReady(d) {
  const e = $('.sheetapp', over), g = $('[data-grid]', e), f = $('.finput', e); if (d.scroll) [g.scrollLeft, g.scrollTop] = d.scroll;
  const again = (x, y) => { if (document.activeElement === f && f.onchange) f.blur(); /* what stands in the formula bar goes to its own cell first */ d.scroll = [g.scrollLeft, g.scrollTop]; d.at = [Math.max(0, Math.min(13, x)), Math.max(0, Math.min(ROWS - 1, y))]; if (doc() !== d) return; overlay(); if (S.ws === 'edit') { const n = $('[data-grid]', over); n.focus({ preventScroll: true }); const l = XS[d.at[0]], t = 24 + d.at[1] * 24; if (l - 46 < n.scrollLeft) n.scrollLeft = l - 46; if (l + COLW[d.at[0]] > n.scrollLeft + n.clientWidth) n.scrollLeft = l + COLW[d.at[0]] - n.clientWidth; if (t - 24 < n.scrollTop) n.scrollTop = t - 24; if (t + 24 > n.scrollTop + n.clientHeight) n.scrollTop = t + 24 - n.clientHeight; } };
  const put = (v, dx, dy) => { const k = keyAt(d), old = d.cells[k]?.v ?? ''; f.onchange = null; if (v !== old) { d.undo.push(clone(d.cells)); if (d.undo.length > MOST) d.undo.shift(); d.redo = []; if (v === '') delete d.cells[k]; else d.cells[k] = { ...d.cells[k], v }; if (!d.dirty) { d.dirty = true; } $('#wtitle').textContent = '• Budget - PDFBrick'; } again(d.at[0] + dx, d.at[1] + dy); };
  const type = v => { $('.cellin', g)?.remove(); const i = document.createElement('input'), [x, y] = d.at; i.className = 'cellin'; i.setAttribute('aria-label', `Cell ${keyAt(d)}`); i.value = v; i.style.cssText = `left:${XS[x]}px;top:${24 + y * 24}px;width:${COLW[x]}px;height:24px`; g.append(i); i.focus({ preventScroll: true }); let done = false; const end = (keep, a, b) => { if (done) return; done = true; if (keep) put(i.value.trim(), a, b); else again(x, y); }; i.oninput = () => { f.value = i.value; }; i.onkeydown = k => { k.stopPropagation(); if (k.key === 'Enter') { k.preventDefault(); end(true, 0, k.shiftKey ? -1 : 1); } if (k.key === 'Tab') { k.preventDefault(); end(true, k.shiftKey ? -1 : 1, 0); } if (k.key === 'Escape') end(false); }; i.onblur = () => { if (!done && i.isConnected) { done = true; put(i.value.trim(), 0, 0); } }; };
  const spot = v => { const r = g.getBoundingClientRect(), x = v.clientX - r.left + g.scrollLeft, y = v.clientY - r.top + g.scrollTop; return [XS.findIndex((a, i) => x >= a && x < (XS[i + 1] ?? 0)), Math.floor((y - 24) / 24)]; };
  g.onpointerdown = v => { if (v.target.closest('.cellin') || v.button) return; const i = $('.cellin', g); const [x, y] = spot(v); if (x < 0 || y < 0) return; v.preventDefault(); const twice = x === d.at[0] && y === d.at[1] && Date.now() - (d.tap || 0) < 450; d.tap = Date.now(); if (i) i.blur(); if (twice) { const n = $('.sheetapp', over); sheetType(n); } else again(x, y); };
  const sheetType = () => type(d.cells[keyAt(d)]?.v ?? '');
  g.ondblclick = () => { if (!$('.cellin', g)) sheetType(); };
  g.onkeydown = k => { if (k.target !== g) return; const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], Enter: [0, 1] }[k.key]; if (m) { k.preventDefault(); again(d.at[0] + m[0], d.at[1] + m[1]); } else if (k.key === 'F2') { k.preventDefault(); sheetType(); } else if (k.key === 'Delete' || k.key === 'Backspace') { k.preventDefault(); put('', 0, 0); } else if (k.key.length === 1 && !k.ctrlKey && !k.metaKey && !k.altKey) { k.preventDefault(); type(k.key); } };
  f.onkeydown = k => { if (k.key === 'Enter') { k.preventDefault(); f.onchange = null; put(f.value.trim(), 0, 1); } if (k.key === 'Escape') { k.stopPropagation(); f.onchange = null; again(...d.at); } };
  f.onchange = () => { f.onchange = null; if (f.isConnected) put(f.value.trim(), 0, 0); };
  const n = $('.sname', e); n.onchange = () => { n.value = 'Budget'; notHere('Renaming a sheet'); };
  $$('select, input[type=color]', e).forEach(s => { s.onchange = () => { const w = s.getAttribute('aria-label') || 'Cell colour'; if (s.tagName === 'SELECT') s.selectedIndex = 0; notHere(w); }; });
}
function sheetButton(d, b) {
  const c = b.dataset.c, k = keyAt(d);
  if (b.dataset.stabGo) { d.tab = b.dataset.stabGo; overlay(); $(`.sheetapp [data-stab-go=${d.tab}]`, over).focus(); return true; }
  if (c === 'close') { shut(d.id); return true; }
  if (c === 'ask') { toggleAsk(); return true; }
  if (c === 'undo' || c === 'redo') { const o = d[c].pop(); if (o) { d[c === 'undo' ? 'redo' : 'undo'].push(clone(d.cells)); d.cells = o; d.dirty = d.undo.length > 0; overlay(); } return true; }
  if ('b i left center right'.split(' ').includes(c)) { if (!d.cells[k]) return true; d.undo.push(clone(d.cells)); if (d.undo.length > MOST) d.undo.shift(); d.redo = []; const x = d.cells[k]; if (c === 'b' || c === 'i') x[c] = !x[c]; else x.a = c; d.dirty = true; overlay(); $(`.sheetapp [data-c=${c}]`, over)?.focus(); return true; }
  if (c === 'save' || c === 'saveas') { menuAt(b, `<div class="menu" role="menu" aria-label="Save as">${[['Excel', '.xlsx with formulas'], ['CSV', "this sheet's values"], ['PDF', 'all sheets, ready to print or share'], ['PDF, opened in PDFBrick', 'to sign, stamp or merge it'], ['Keep in project', 'starts a project; live values and charts can then update']].map(x => `<button role="menuitem"><span class="rt"><b>${x[0]}</b><span>${x[1]}</span></span></button>`).join('')}</div>`, m => { closeMenu(); notHere(`Saving a sheet as ${$('b', m).textContent}`); }); return true; }
  return false;
}

/* ------------------------------------------------------------------ Ask: real answers of the app about Lease.pdf */
const HELLO = '<div class="msg them">Hi. Ask me about your files, or tell me what to do with them.</div>', SUGG = ['Summarize this file', 'Summarize this page', 'Edit or sign', 'Black out text'];
const TRY = ['What is the rent?', 'How do I end the agreement?', 'What is the late fee?', 'What stays in the flat?', 'What is 1850 * 12?', 'Who pays for the water?'];
function toggleAsk(on = !S.askOpen) { if (!S.ask) { toast('AI is off. Turn it on in Settings, Intelligence.', 'Open Settings', () => go(S.cur, 'settings')); return; } S.askOpen = on; render(); if (on) $('[data-say]', side)?.focus(); }
function askPanel() {
  if (!S.askOpen) { side.innerHTML = ''; return; }
  const d = doc(); if (side.firstElementChild && S.chat && side.dataset.for === (d?.id ?? '')) { if (d?.kind === 'pdf') $('.askwhere', side).textContent = `${d.name} · page ${d.at + 1}`; return; }
  side.dataset.for = d?.id ?? ''; side.innerHTML = tpl('ask'); $('.askpanel', side).classList.remove('instant');
  $('.askwhere', side).textContent = d ? d.name + (d.kind === 'pdf' ? ` · page ${d.at + 1}` : '') : '';
  $('.chatlog', side).insertAdjacentHTML('afterend', `<div class="askdemo" aria-label="Questions in this demo"><small>In the app, you turn Ask on in Settings.</small>${TRY.map(q => `<button type="button" data-try>${esc(q)}</button>`).join('')}</div>`);
  S.chat ||= []; chatDraw();
  $('form', side)?.addEventListener('submit', e => e.preventDefault());
  const i = $('[data-say]', side); i.value = ''; i.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); say(i.value); } };
}
function chatDraw() {
  const l = $('.chatlog', side), d = doc();
  l.innerHTML = (S.chat.length ? S.chat.map(m => m.me ? `<div class="msg mine">${esc(m.me)}</div>` : `<div class="msg them">${m.html}</div>`).join('') : HELLO) + (d?.id === 'lease' ? `<div class="msg them sugg"><small class="chatmeta">For what you are doing</small><div class="sugglist">${SUGG.map(q => `<button class="sugg-item press" data-sugg>${q}</button>`).join('')}</div></div>` : '');
  l.setAttribute('role', 'log'); const last = $$('.msg.mine', l).at(-1); l.scrollTop = last ? last.offsetTop - l.offsetTop - 8 : 0;
}
function say(text) {
  const q = text.trim(); if (!q) return; const i = $('[data-say]', side); i.value = '';
  const key = q.toLowerCase().replace(/[?.!\s]+$/, ''), hit = Object.keys(D.ask).find(k => k.replace(/[?.!\s]+$/, '') === key), about = !/smaller|can you do|\*|sign a pdf/.test(key);
  if (!hit) { notHere('That question', 'Ask in the app answers any question about your own files. Here, use the ones above the box.'); i.value = q; return; }
  /* the answers are about Lease.pdf: it is opened first when it is not in front */
  if (about && doc()?.id !== 'lease') open('lease');
  if (about && !doc().whole) { notHere('That answer', 'Here, Ask knows Lease.pdf as it came. Close it without saving and open it again.'); return; }
  if (S.chat.length > MOST) S.chat.splice(0, 2); S.chat.push({ me: q }, { html: fill(D.ask[hit]).replace(/^<div class="msg them">|<\/div>$/g, '') }); chatDraw(); $('[data-say]', side).focus();
}
function askClick(b) {
  if (b.matches('[data-close]')) { toggleAsk(false); $('[data-r=ask], .suggestbtn', app)?.focus(); return true; }
  if (b.matches('[data-clear]')) { S.chat = []; chatDraw(); return true; }
  if (b.matches('[data-send]')) { say($('[data-say]', side).value); return true; }
  if (b.matches('[data-try]')) { say(b.textContent); return true; }
  if (b.matches('[data-tab=chat]')) return true;
  if (b.matches('[data-sugg]')) { const t = b.textContent, d = doc(); if (t === 'Edit or sign') go(d.id, 'edit', false); else if (t === 'Black out text') useTool('redact'); else say(t); return true; }
  if (b.dataset.page) { const d = S.docs.find(x => x.id === 'lease'); if (!d) return true; const q = (b.closest('li') || b.closest('.msg').querySelector('.chattext')).textContent; go('lease', 'home', true); d.q = d.pages[b.dataset.page - 1].l.map(l => l.t).find(t => q.includes(t) && t.length > 8) || ''; d.hit = 0; render(); toPage(d, b.dataset.page - 1); return true; }
  const t = b.dataset.tool || Object.keys(TOOL).find(id => b.textContent.trim().startsWith(TOOL[id].name)); if (t && TOOL[t] && b.closest('.msg')) { useTool(t); return true; }
  return false;
}

/* ------------------------------------------------------------------ menus */
let menuBtn = null;
function closeMenu(focus) { const m = $('.menu.dopen', pb); if (!m) return; m.remove(); menuBtn?.setAttribute('aria-expanded', 'false'); if (focus && menuBtn?.isConnected) menuBtn.focus(); menuBtn = null; }
function menuAt(b, html, on) {
  if (menuBtn === b) { closeMenu(true); return; } closeMenu();
  const h = document.createElement('div'); h.innerHTML = html; const m = h.firstElementChild; m.classList.add('dopen'); m.hidden = false; pb.append(m); menuBtn = b; b.setAttribute('aria-expanded', 'true');
  const r = b.getBoundingClientRect(), p = pb.getBoundingClientRect(), w = Math.min(m.offsetWidth, p.width - 12); Object.assign(m.style, { position: 'fixed', right: 'auto', insetInlineEnd: 'auto', left: Math.max(6, Math.min(r.left - p.left, p.width - w - 8)) + 'px', top: r.bottom - p.top + 4 + 'px', maxHeight: p.height - (r.bottom - p.top) - 12 + 'px', maxWidth: p.width - 12 + 'px', overflow: 'auto', zIndex: 500 });
  const it = () => $$('button', m); it()[0]?.focus();
  m.onkeydown = e => { const l = it(), i = l.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); } if (e.key === 'Escape') { e.stopPropagation(); closeMenu(true); } if (e.key === 'Tab') closeMenu(true); };
  m.onclick = e => { const x = e.target.closest('button'); if (x) { e.stopPropagation(); on(x); } };
}
function setView(v) { S.view = v; S.more = false; const w = S.first; S.first = false; if (!D.views[v].tabs.includes(S.ws) && S.ws !== 'settings') S.ws = 'home'; closeMenu(true); render(); toast(w && v !== 'everything' ? `Set up for ${viewName(v)}. Learn PDFBrick, at the bottom, shows the basics in a minute.` : D.views[v].t); }
const LANGS = ['English', 'Français', 'Español', 'العربية', 'বাংলা', '简体中文'];
const MENUS = {
  viewmenu: b => { menuAt(b, tpl('viewmenu'), x => setView(x.dataset.view)); $$('.menu.dopen [data-view]', pb).forEach(x => x.setAttribute('aria-checked', x.dataset.view === S.view)); },
  langmenu: b => menuAt(b, `<div class="menu langmenu" role="menu">${LANGS.map((l, i) => `<button role="menuitemradio" aria-checked="${!i}" data-l="${i}"><span class="rt"><b>${l}</b></span></button>`).join('')}</div>`, x => { closeMenu(true); if (x.dataset.l !== '0') notHere('Another language', 'The app has these six.'); }),
  newmenu: b => menuAt(b, tpl('newmenu'), x => { closeMenu(true); if (x.dataset.n === 'open') pickOpen(); else notHere($('b', x).textContent.replace('…', '')); }),
};
const pickOpen = () => pick('Open', ['pdf', 'docx', 'xlsx', 'pptx'], false, ids => { open(ids[0]); intoWindow(); });
/* a file just opened has the keys, as on a PC */
const intoWindow = () => ($('[data-grid]', over) || $('.viewer', app))?.focus({ preventScroll: true });

/* the search box at the top: tools by name or in other words, and the open file's text */
function omni(i) {
  const o = $('.omni', i.closest('.search')), q = i.value.trim(); i.setAttribute('aria-expanded', !!q); if (!q) { o.hidden = true; return; }
  const m = match(q).slice(0, 5), n = S.docs.filter(d => d.kind === 'pdf').length; o.hidden = false; o._at = -1;
  o.innerHTML = (m.length ? '<div class="omni-h">Tools</div>' : '') + m.map((id, k) => `<div class="omni-i" role="option" id="omni-${k}" data-run="${id}" aria-selected="false"><span>${esc(TOOL[id].name)}</span><small>${esc((TOOL[id].words || '').split(', ').slice(0, 3).join(', '))}</small></div>`).join('') + `<div class="omni-sep"></div><div class="omni-i" role="option" id="omni-${m.length}" data-text aria-selected="false"><span>Search the text of open files for “${esc(q)}”</span><small>${n ? n + ' open' : 'no files open'}</small></div>`;
  const pickIt = x => { o.hidden = true; i.value = ''; if (x.dataset.run) { useTool(x.dataset.run); return; } const d = doc()?.kind === 'pdf' ? doc() : S.docs.find(y => y.kind === 'pdf'); if (!d) { pickOpen(); return; } d.q = q; d.hit = 0; go(d.id, 'home', true); $('.rsearch input', app).focus(); };
  $$('.omni-i', o).forEach(x => { x.onpointerdown = e => { e.preventDefault(); pickIt(x); }; }); o._pick = pickIt;
}
function omniKey(e, i) { const o = $('.omni', i.closest('.search')), l = $$('.omni-i', o); if (e.key === 'Escape') { i.value = ''; o.hidden = true; i.setAttribute('aria-expanded', 'false'); return; } if (o.hidden || !l.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); o._at = (o._at + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; l.forEach((x, k) => x.setAttribute('aria-selected', k === o._at)); i.setAttribute('aria-activedescendant', l[o._at].id); } if (e.key === 'Enter') { e.preventDefault(); o._pick(l[Math.max(0, o._at)]); } }

/* ------------------------------------------------------------------ every press in the window comes here */
function setTheme(v) { S.sys = v === 'system'; S.night = v === 'dark' || (v === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); render(); }
function nameOf(b) { return (b.getAttribute('aria-label') || b.innerText || b.textContent || 'This').replace(/\s*\((Ctrl|Alt|F\d).*?\)/, '').replace(/\s+/g, ' ').trim(); }
function press(b) {
  sayBox.innerHTML = '';
  const a = b.dataset, d = doc();
  if (b.closest('.redact, .dialog-wrap, .toast, .resultcard, .menu.dopen')) return;
  if (b.closest('.askpanel')) { if (!askClick(b)) notHere(nameOf(b)); return; }
  if (b.closest('.sheetapp')) { if (a.nav === 'back') { shut('budget'); return; } if (a.sheet) return; if (a.bar === 'daynight') { S.sys = false; S.night = !S.night; render(); return; } if (a.bar === 'settings') { go(S.cur, 'settings'); return; } if (!sheetButton(d, b)) notHere(nameOf(b)); return; }
  if (a.closeDoc) { shut(a.closeDoc); return; }
  if (a.start !== undefined) { go(null, 'home'); return; }
  if (a.doc) { const x = S.docs.find(y => y.id === a.doc); settle(d); go(a.doc, x.kind === 'pdf' ? 'home' : 'edit'); return; }
  if (a.nav === 'back') { settle(d); step(S.back, S.fwd); return; } if (a.nav === 'forward') { settle(d); step(S.fwd, S.back); return; }
  if (MENUS[a.act]) { MENUS[a.act](b); return; }
  if (a.act === 'daynight') { S.sys = false; S.night = !S.night; settle(d); render(); return; }
  if (a.act === 'settings') { settle(d); go(S.cur, 'settings'); return; }
  if (a.act === 'suggest' || a.r === 'ask') { toggleAsk(); return; }
  if (a.act === 'foldtools') { if (!d || S.ws !== 'edit') return; settle(d); S.fold = !S.fold; render(); return; }
  if (a.act === 'readmode') { if (d?.kind === 'pdf') { settle(d); go(d.id, 'home', true); } else notHere('The reading view of Office files'); return; }
  if (a.act === 'open' || a.files !== undefined) { pickOpen(); return; }
  if (a.act === 'save' || a.act === 'undo' || a.act === 'redo') { if (a.act === 'save') save(d); else if (d) undo(d, a.act, a.act === 'undo' ? 'redo' : 'undo'); return; }
  if (a.ws) { settle(d); go(S.cur, d && d.kind !== 'pdf' && a.ws === 'home' ? 'edit' : a.ws, d?.kind === 'pdf' && a.ws === 'edit' ? false : undefined); return; }
  if (a.wsmore !== undefined) { menuAt(b, `<div class="menu" role="menu">${['draw', 'tools', 'inspect'].map(w => `<button role="menuitem" data-w="${w}"><span class="rt"><b>${TABN[w]}</b></span></button>`).join('')}</div>`, x => { closeMenu(); settle(d); go(S.cur, x.dataset.w); }); return; }
  if (a.tab && b.matches('.wtab')) { settle(d); d.tab = a.tab; render(); return; }
  if (a.ribbon) { if (a.ribbon !== 'plain') notHere('Details', 'It shows every button of the ribbon with its group. The app has it.'); return; }
  if (a.welcomeSkip !== undefined) { S.first = false; render(); return; }
  if (a.welcome) { setView(a.welcome); return; }
  if (a.tile) { if (a.tile === 'pdf') pickOpen(); else if (a.tile === 'ask') toggleAsk(true); else if (['write', 'sheets', 'slides'].includes(a.tile)) { const id = { write: 'agreement', sheets: 'budget', slides: 'moving' }[a.tile]; notHere(`A blank file in ${D.labels[a.tile]}`, `Here ${FILES[id].name} opens instead.`); open(id); } else notHere(D.labels[a.tile], `${D.hints[D.labels[a.tile]]}. The app has it.`); return; }
  if (a.more !== undefined) { S.more = !S.more; render(); return; } if (a.hints !== undefined) { S.hints = !S.hints; render(); return; }
  if (a.tool && b.matches('.tile')) { useTool(a.tool); return; } if (a.act?.startsWith('tool:')) { useTool(a.act.slice(5)); return; } if (a.act === 'sign') { useTool('sign'); return; }
  if (a.fav) { S.favs = S.favs.includes(a.fav) ? S.favs.filter(x => x !== a.fav) : [...S.favs, a.fav]; render(); return; }
  if (a.hint) { hint(b, TOOL[a.hint].hint); return; }
  if (a.sort) { S.sort = a.sort; S.find = ''; render(); return; } if (a.q !== undefined && b.closest('.tb-qs')) { S.q = +a.q; render(); return; }
  if (a.view && b.closest('.tb-head')) { S.list = a.view === 'list'; render(); return; }
  if (a.back !== undefined) { const p = S.back.at(-1); S.ws = p?.ws && p.ws !== 'settings' ? p.ws : S.cur ? 'home' : 'home'; if (d && d.kind !== 'pdf') S.ws = 'edit'; render(); return; }
  if (a.aiswitch) { S.ask = a.aiswitch === 'ask'; if (!S.ask) S.askOpen = false; render(); return; } if (a.key === 'theme') { setTheme(a.v); return; }
  if (a.go) { const h = $('#set-' + a.go, app); if (h) { $$('.settings nav [data-go]', app).forEach(x => x.setAttribute('aria-current', x === b)); h.scrollIntoView({ block: 'start' }); } else notHere(nameOf(b), 'The app has this part of Settings.'); return; }
  if (d?.kind === 'pdf') {
    if (a.line !== undefined) { settle(d); const l = +a.line; change(d, d.status, () => undefined); d.sel = l; d.tab = 'home'; render(false); caret($('[data-edit]', app)); toast('The line is now an editable copy. When saved, the old words are taken out of the page.'); return; }
    if (a.k !== undefined) { d.hit = +a.k; render(); showHit(d); return; } if (a.opt) { d.opt[a.opt] = !d.opt[a.opt]; d.hit = 0; render(); return; } if (a.closefind !== undefined) { d.q = ''; render(); return; }
    if (b.matches('.thumb')) { toPage(d, +a.i); return; }
    if (a.act === 'read') { go(d.id, 'home', true); return; }
    if (a.r === 'edit') { go(d.id, 'edit', false); return; }
    if (a.r === 'zin' || a.act === 'zoom-in') { d.zoom = Math.min(3, d.zoom * 1.1); render(); return; } if (a.r === 'zout' || a.act === 'zoom-out') { d.zoom = Math.max(.3, d.zoom / 1.1); render(); return; }
    if (a.r === 'zfit') { const v = $('.viewer', app); d.zoom = (v.clientHeight - 32) / 1056 / Math.min(1, (pb.clientWidth - 16) / 816); render(); toPage(d, d.at); return; }
    if (a.r === 'hand') { d.hand = !d.hand; render(); return; }
    if (a.r === 'side') { menuAt(b, tpl('sidemenu'), x => { closeMenu(true); if (x.dataset.side === 'pages' || x.dataset.side === 'none') { d.side = x.dataset.side; render(); } else notHere($('b', x).textContent); }); $$('.menu.dopen [data-side]', pb).forEach(x => x.setAttribute('aria-checked', x.dataset.side === d.side)); return; }
    if (a.r === 'view') { menuAt(b, tpl('rviewmenu'), x => { const z = x.dataset.z; if (z === 'in' || z === 'out') { d.zoom = Math.max(.3, Math.min(3, d.zoom * (z === 'in' ? 1.1 : 1 / 1.1))); } else if (z === 'fitp' || z === 'fitw') { const v = $('.viewer', app), base = Math.min(1, (pb.clientWidth - 16) / 816); d.zoom = (z === 'fitp' ? (v.clientHeight - 32) / 1056 : (v.clientWidth - 40) / 816) / base; } else if (x.getAttribute('aria-checked') === 'true') return; else { closeMenu(true); notHere(x.textContent); return; } closeMenu(true); render(); }); return; }
    if (a.r === 'print' || a.r === 'full' || a.r === 'aloud' || a.r === 'annot') { notHere(nameOf(b)); return; }
  }
  if (a.dir !== undefined) return;
  if (d && a.cmd && command(d, b)) return;
  if (d && b.closest('.drawnav')) { const n = a.nav ? +a.nav : a.act === 'prev' ? -1 : a.act === 'next' ? 1 : 0; if (n && S.ws === 'edit') { settle(d); d.sel = null; d.at = Math.max(0, Math.min((d.kind === 'pdf' ? d.pages.length : 3) - 1, d.at + n)); render(); return; } if (n) { const s = d.sig.at(-1); s.p = Math.max(0, Math.min(d.pages.length - 1, s.p + n)); render(); return; } }
  if (S.ws === 'draw' && a.tool === 'select') return;
  if (a.learn !== undefined) { notHere('Learn PDFBrick', 'It has short lessons. The app has it.'); return; }
  if (a.privacy !== undefined) { notHere('The privacy page of the app', 'In short: nothing leaves your computer.'); return; }
  notHere(nameOf(b) || 'This');
}
function hint(b, text) {
  const old = $('.hinttip', pb), mine = old?._for === b; old?.remove(); if (mine) return;
  const t = document.createElement('div'); t.className = 'hinttip'; t.setAttribute('role', 'status'); t._for = b; pb.append(t); t.textContent = text; const r = b.getBoundingClientRect(), p = pb.getBoundingClientRect(); t.style.left = Math.max(6, Math.min(r.left - p.left - t.offsetWidth / 2, p.width - t.offsetWidth - 6)) + 'px'; const up = r.top - p.top - t.offsetHeight - 6; t.style.top = (up < 6 ? r.bottom - p.top + 6 : up) + 'px';
}

/* ------------------------------------------------------------------ the simulated PC around it */
function showWin(w) { win.hidden = w !== 'win'; agent.hidden = w !== 'agent'; tasks(); if (w === 'win') requestAnimationFrame(() => fit()); }
function tasks() { $('[data-task=win]').setAttribute('aria-pressed', !win.hidden); $('[data-task=agent]').setAttribute('aria-pressed', !agent.hidden); }
let lastW = 0; const fit = () => { const w = pb.clientWidth; if (w && w !== lastW) { lastW = w; settle(doc()); render(); } };
const bar = name => $('.dbar').outerHTML.replace(/<img[^>]*>/, '').replace(' id="wtitle"', '').replace(/>[^<]*<\/span><span class="dbtns"/, `>${name}</span><span class="dbtns"`);
const JOB = [['read_office', 'agreement.docx', '8 parts read'], ['change_office', '30 days to 60 days', '1 place, as a tracked change'], ['run_tool', 'office-to-pdf', 'A PDF of it'], ['redact', '613-555-0142', 'Removed, new file checked'], ['check_pdf', '1 page, holds “60 days”, no scripts', '3 of 3 pass']];
let jobAt = 0, jobTimer = 0;
function agentDraw() {
  const end = jobAt === JOB.length, had = agent.contains(document.activeElement) && document.activeElement.dataset.job;
  agent.innerHTML = bar('Your AI app') + `<div class="agbody"><div class="agin"><h2>An AI agent uses PDFBrick</h2><p>An example. The agent runs in your own AI app and calls PDFBrick’s tools on your PC. It is off until you turn it on.</p><p class="agask">Make the notice period 60 days, then give me a PDF without the phone number.</p><ol class="agsteps" aria-live="polite">${JOB.map((s, i) => `<li${i < jobAt ? '' : ' class="wait"'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg><span><code>${s[0]}</code> ${s[1]}<small>${i < jobAt ? s[2] : 'Waiting'}</small></span></li>`).join('')}</ol>${end ? '<p>A new Word file and a new PDF. <b>agreement.docx</b> is as it was.</p>' : ''}<div class="agrow"><button type="button" class="main" data-job="run"${jobTimer ? ' disabled' : ''}>${end ? 'Run it again' : 'Run the job'}</button><button type="button" data-job="step"${jobTimer || end ? ' disabled' : ''}>One step</button><a href="/agents/">How to connect one</a></div></div></div>`;
  if (had) ($(`[data-job=${had}]:not(:disabled)`, agent) || $('[data-job=run]', agent)).focus();
}
function job(k) {
  if (k === 'step') { jobAt = Math.min(JOB.length, jobAt + 1); agentDraw(); return; }
  if (jobAt === JOB.length) jobAt = 0; if (calm) { jobAt = JOB.length; agentDraw(); return; }
  const next = () => { jobAt++; jobTimer = jobAt < JOB.length ? setTimeout(next, 700) : 0; agentDraw(); }; jobTimer = setTimeout(next, 400); agentDraw();
}
$('#dicons').innerHTML = `<button type="button" data-app="win"><img src="/assets/icon.svg" alt="">PDFBrick</button>` + Object.entries(FILES).map(([id, f]) => `<button type="button" data-file="${id}">${ficon(f.kind)}${esc(f.name)}</button>`).join('') + `<button type="button" data-app="agent"><svg viewBox="0 0 24 24" fill="none" stroke="#2457C5" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01M2 13v2M22 13v2"/></svg>AI agent job</button>`;
desk.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (!b.closest('#pb, #dsay')) sayBox.innerHTML = '';
  if (b.dataset.file) { open(b.dataset.file); intoWindow(); } else if (b.dataset.app) showWin(b.dataset.app); else if (b.dataset.job) job(b.dataset.job);
  else if (b.dataset.win) { const w = b.closest('.dwin'); if (b.dataset.win === 'max') { const on = desk.classList.toggle('max'); $$('[data-win=max]').forEach(x => x.setAttribute('aria-label', on ? 'Restore' : 'Maximize')); fit(); } else { w.hidden = true; desk.classList.remove('max'); tasks(); $(`[data-task=${w.id}]`).focus(); } }
});
$('.dtask').addEventListener('click', e => { const b = e.target.closest('[data-task]'); if (!b) return; const w = $('#' + b.dataset.task); if (w.hidden) showWin(b.dataset.task); else { w.hidden = true; tasks(); } });
const clock = () => { $('#dclock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }; clock(); setInterval(clock, 15000);

pb.append(app, side, over); toasts = document.createElement('div'); toasts.className = 'toasts'; toasts.setAttribute('role', 'status'); pb.append(toasts);
pb.addEventListener('pointerdown', e => { if (e.target.closest('.wribbon button, .stools button')) e.preventDefault(); });
pb.addEventListener('click', e => { if (!e.target.closest('.hint-q')) $('.hinttip', pb)?.remove(); if (!e.target.closest('.menu.dopen') && menuBtn && !menuBtn.contains(e.target)) closeMenu(); const b = e.target.closest('button, [role=tab]'); if (b && !b.disabled) press(b); });
pb.addEventListener('input', e => { if (e.target.id === 'q') omni(e.target); if (e.target.matches('[data-edit]')) { const d = doc(); d.dirty = true; soft(d); } });
pb.addEventListener('focusout', e => { if (e.target.id === 'q') { const o = $('.omni', e.target.closest('.search')); if (o) o.hidden = true; } });
pb.addEventListener('keydown', e => {
  if (e.target.id === 'q') { omniKey(e, e.target); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.filetab')) { e.preventDefault(); press(e.target); return; }
  if (e.target.matches('[role=tab], [role=radio]') && /^Arrow(Left|Right)$/.test(e.key)) { const l = $$('[role=tab], [role=radio]', e.target.closest('[role=tablist], [role=radiogroup]')).filter(x => !x.hidden), n = l[(l.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1) + l.length) % l.length]; e.preventDefault(); n.focus(); }
  if (e.key === 'Escape') { $('.hinttip', pb)?.remove(); if (S.askOpen && e.target.closest('.askpanel')) toggleAsk(false); }
});
document.addEventListener('selectionchange', () => { const d = doc(); if (!d || d.kind === 'pdf' || !document.activeElement?.closest('.wdoc, .sld')) return; for (const c of ['bold', 'italic', 'underline']) $(`[data-cmd=${c}]`, app)?.setAttribute('aria-pressed', document.queryCommandState(c)); });
/* the app's own keys, only while its window has the focus */
document.addEventListener('keydown', e => {
  if (!pb.contains(document.activeElement) || !(e.ctrlKey || e.metaKey) || $('.dialog-wrap', pb)) return; const k = e.key.toLowerCase(), d = doc();
  if (k === 'o') pickOpen(); else if (k === 's') save(d); else if (k === '.') toggleAsk(); else if (k === 'f') ($('.rsearch input', app) || $('#q', app))?.focus(); else if ((k === 'z' || k === 'y') && d && !e.target.matches('input, textarea')) { if (d.kind === 'xlsx') sheetButton(d, { dataset: { c: k === 'z' ? 'undo' : 'redo' } }); else { settle(d); undo(d, k === 'z' ? 'undo' : 'redo', k === 'z' ? 'redo' : 'undo'); } } else return;
  e.preventDefault();
});
new ResizeObserver(() => fit()).observe(pb);
lastW = pb.clientWidth; agentDraw(); render(false);
})();
