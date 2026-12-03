// Made by tools/how-it-works/build.py from short.py and long.py. Change those and run it again; edits here are lost.
// The pictures use the app's colour names (styles.css), so they follow the accent colour and dark mode.

export interface How {
  /** the question the card opens with */
  q: string;
  /** drawings (inline SVG) with a one-line caption each */
  figs: [svg: string, caption: string][];
  /** the numbered steps, drawn */
  steps: string;
  note?: string;
  /** Read more: the longer text, folded */
  more?: [heading: string, text: string][];
  /** While it runs: [icon, line]; icons are bg, bar, check, clock, undo, file and stop */
  run: [icon: string, line: string][];
  /** If it fails: [what the person sees, what it means and what to do] */
  fail: [problem: string, fix: string][];
  /** the files that do it, from the repository root */
  code: string[];
}

export const HOW: Record<string, How> = {
 "compress": {
  "q": "Why can a 40 MB PDF shrink to 4 MB?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 134\" role=\"img\" aria-label=\"Words weigh a few kilobytes; pictures are most of the file.\" font-family=\"inherit\"><path d=\"M30 14 H88 L100 26 V106 H30 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M88 14 V26 H100\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M40 30 h50.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 37 h50.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 44 h30.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"40\" y=\"56\" width=\"50\" height=\"38\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M43 91 L57.5 73.1 L67.5 82.6 L76.0 75.0 L87 91 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"79.0\" cy=\"66.64\" r=\"3.4\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><text x=\"65\" y=\"124\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">one page</text><text x=\"140\" y=\"34\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">Words</text><rect x=\"196\" y=\"24\" width=\"8\" height=\"14\" rx=\"2\" fill=\"var(--muted,#636366)\"/><text x=\"212\" y=\"35\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">a few KB</text><text x=\"140\" y=\"74\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">Pictures</text><rect x=\"196\" y=\"64\" width=\"150\" height=\"14\" rx=\"2\" fill=\"var(--accent,#A6321F)\"/><text x=\"271\" y=\"98\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">most of the file</text></svg>",
    "Words are tiny. Pictures are the weight."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 130\" role=\"img\" aria-label=\"Longest side kept: Light 4000 px, Recommended 2200 px, Strong 1300 px.\" font-family=\"inherit\"><text x=\"14\" y=\"31\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">Light</text><rect x=\"112\" y=\"18\" width=\"170\" height=\"16\" rx=\"3\" fill=\"var(--accent,#A6321F)\" opacity=\"1.00\"/><text x=\"290\" y=\"31\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">4000 px</text><text x=\"14\" y=\"71\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">Recommended</text><rect x=\"112\" y=\"58\" width=\"94\" height=\"16\" rx=\"3\" fill=\"var(--accent,#A6321F)\" opacity=\"0.78\"/><text x=\"213.5\" y=\"71\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">2200 px</text><text x=\"14\" y=\"111\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">Strong</text><rect x=\"112\" y=\"98\" width=\"55\" height=\"16\" rx=\"3\" fill=\"var(--accent,#A6321F)\" opacity=\"0.56\"/><text x=\"175.25\" y=\"111\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">1300 px</text></svg>",
    "Pictures are redrawn no bigger than this."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Find pictures → Shrink to JPEG → Keep if 10% smaller → Pack tight\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pictures</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Shrink</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">to JPEG</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Keep if</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">10% smaller</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pack</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">tight</text></svg>",
  "note": "Text and fonts are never touched: words stay sharp.",
  "more": [
   [
    "What makes a PDF big",
    "Text is cheap: a whole page of words takes a few kilobytes. Pictures are not. A scanned page or a phone photo can be 4000 pixels wide and stored far sharper than any screen or printer needs. In most heavy PDFs, the pictures are almost all of the weight."
   ],
   [
    "What happens inside",
    "PDFBrick opens the file's inner parts with pdf-lib and walks through every object in it. For each picture it reads the width, height and colours. A picture bigger than needed is redrawn at a sensible size and saved again as a JPEG. The new copy is kept only if it is at least 10% smaller; otherwise the original stays. Parts no page uses any more are removed, and what is left is packed tightly."
   ],
   [
    "What it leaves alone",
    "Text, fonts and drawings are not touched, so words stay sharp and searchable. Very small pictures, CMYK print photos (their colours would shift) and pictures with masks or transparency rules are left exactly as they were."
   ],
   [
    "The three levels",
    "Light keeps pictures up to 4000 pixels on their longest side. Recommended keeps 2200, enough for screen and print. Strong keeps 1300 for the smallest file, with softer pictures."
   ],
   [
    "On your device",
    "All of this runs inside PDFBrick on your computer or phone. The file is never uploaded, and the result shows the size before and after so you can see what was saved."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "bar",
    "Goes picture by picture, and stops between pictures if time runs out."
   ],
   [
    "clock",
    "Stops after 2 minutes so nothing hangs; your file stays as it was."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "\"Already compact\"",
    "Nothing more to save. Strong saves more by making pictures softer."
   ],
   [
    "Only a little smaller",
    "Most of the weight is text and fonts, or print (CMYK) and masked pictures, which are left alone."
   ],
   [
    "Stopped after 2 minutes",
    "A very large file: split it, then compress the parts."
   ]
  ],
  "code": [
   "src/tools/optimize/compress.ts"
  ]
 },
 "merge": {
  "q": "When two PDFs become one, what moves?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 124\" role=\"img\" aria-label=\"File B pages are copied to the end of file A, with their bookmark.\" font-family=\"inherit\"><path d=\"M18 14 H53.88 L64 24.119999999999997 V74 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M53.88 14 V24.119999999999997 H64\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M24 20 H59.88 L70 30.119999999999997 V80 H24 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M59.88 20 V30.119999999999997 H70\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M30 26 H65.88 L76 36.12 V86 H30 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M65.88 26 V36.12 H76\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"52\" y=\"100\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">File A</text><path d=\"M98 20 H133.88 L144 30.119999999999997 V80 H98 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M133.88 20 V30.119999999999997 H144\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M104 26 H139.88 L150 36.12 V86 H104 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M139.88 26 V36.12 H150\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"126\" y=\"100\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">File B</text><path d=\"M170 50 L200 50 M194.7 52.9 L200 50 L194.7 47.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 14 H249.88 L260 24.119999999999997 V74 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M249.88 14 V24.119999999999997 H260\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M234 19 H269.88 L280 29.119999999999997 V79 H234 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M269.88 19 V29.119999999999997 H280\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M254 24 H289.88 L300 34.12 V84 H254 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M289.88 24 V34.12 H300\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M274 29 H309.88 L320 39.12 V89 H274 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M309.88 29 V39.12 H320\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M294 34 H329.88 L340 44.12 V94 H294 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.88 34 V44.12 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M308 29 v16 l5 -4 l5 4 v-16 z\" fill=\"var(--accent,#A6321F)\"/><text x=\"282\" y=\"112\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One file, B at the end</text></svg>",
    "Pages are copied whole: text stays text."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read next file → Copy its pages → Bring bookmarks → Bring forms &amp; labels\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">next file</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Copy its</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Bring</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">bookmarks</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Bring forms</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">&amp; labels</text></svg>",
  "note": "Each page brings its fonts and pictures, so nothing goes missing.",
  "more": [
   [
    "A PDF is a set of pages plus a map",
    "Each page is a small description: its size, the text and pictures on it, and where they sit. Around the pages the file keeps a map of extras: bookmarks, form fields and page labels such as \"iv\" or \"A-1\"."
   ],
   [
    "What happens inside",
    "PDFBrick reads each file you add with pdf-lib and copies its pages to the end of the open file, one file after another. Copying a page also copies everything that page needs, such as its fonts and pictures, so nothing goes missing."
   ],
   [
    "The extras come too",
    "The added file's bookmarks, form fields and page labels are carried over and pointed at the new page positions, so a bookmark to page 3 of the second file still lands on the right page."
   ],
   [
    "Nothing is redrawn",
    "Pages are copied as they are, not printed again. Text stays text and quality stays exactly the same."
   ],
   [
    "On your device",
    "The files are read and joined on your computer or phone. Nothing is uploaded, and Undo takes the merge back."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "clock",
    "Stops after 2 minutes so nothing hangs; your file stays as it was."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "\"Protected\"",
    "Open that file in PDFBrick, save a copy with Save as, and merge the copy."
   ],
   [
    "\"Could not be read\"",
    "The file is damaged. Try Repair PDF on it first."
   ]
  ],
  "code": [
   "src/tools/organize/merge.ts",
   "src/core/ops.ts"
  ]
 },
 "split": {
  "q": "How does a tool know where to cut?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 76\" role=\"img\" aria-label=\"Three rules: every few pages, under a size, at blank pages.\" font-family=\"inherit\"><path d=\"M16 18 H30.04 L34 21.96 V42 H16 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.04 18 V21.96 H34\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M38 18 H52.04 L56 21.96 V42 H38 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M52.04 18 V21.96 H56\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M60 18 H74.04 L78 21.96 V42 H60 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M74.04 18 V21.96 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M82 18 H96.04 L100 21.96 V42 H82 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M96.04 18 V21.96 H100\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M58 12 v36\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-dasharray=\"3 3\"/><text x=\"54\" y=\"66\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Every few pages</text><path d=\"M150 46 a30 30 0 0 1 60 0\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"6\"/><path d=\"M150 46 a30 30 0 0 1 48 -24\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"6\"/><path d=\"M180 46 L196 26\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"180\" y=\"66\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Under a size</text><path d=\"M248 18 H262.04 L266 21.96 V42 H248 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.04 18 V21.96 H266\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M272 18 H286.04 L290 21.96 V42 H272 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M286.04 18 V21.96 H290\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\"/><path d=\"M296 18 H310.04 L314 21.96 V42 H296 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M310.04 18 V21.96 H314\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"281\" y=\"14\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">blank</text><text x=\"290\" y=\"66\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">At blank pages</text></svg>",
    "You pick the rule."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 154\" role=\"img\" aria-label=\"Under a size: halve, measure, try more or fewer pages until the largest part fits.\" font-family=\"inherit\"><rect x=\"20\" y=\"16\" width=\"320\" height=\"16\" rx=\"3\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"20\" y=\"44\" width=\"160\" height=\"12\" rx=\"3\" fill=\"var(--accent,#A6321F)\"/><circle cx=\"194.0\" cy=\"50\" r=\"7\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M190.8 50 l2.1 2.1 l4.2 -4.5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"20\" y=\"66\" width=\"240\" height=\"12\" rx=\"3\" fill=\"var(--line,#E5E5EA)\"/><circle cx=\"274.0\" cy=\"72\" r=\"7\" fill=\"var(--accent,#A6321F)\"/><path d=\"M271.2 69.2 l5.6 5.6 M276.8 69.2 l-5.6 5.6\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\"/><rect x=\"20\" y=\"88\" width=\"200\" height=\"12\" rx=\"3\" fill=\"var(--accent,#A6321F)\"/><circle cx=\"234.0\" cy=\"94\" r=\"7\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M230.8 94 l2.1 2.1 l4.2 -4.5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"20\" y=\"110\" width=\"220\" height=\"12\" rx=\"3\" fill=\"var(--line,#E5E5EA)\"/><circle cx=\"254.0\" cy=\"116\" r=\"7\" fill=\"var(--accent,#A6321F)\"/><path d=\"M251.2 113.2 l5.6 5.6 M256.8 113.2 l-5.6 5.6\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"180\" y=\"12\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">all the pages left</text><text x=\"180\" y=\"146\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Largest part that fits = one file</text></svg>",
    "Under a size: halve, measure, repeat."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick a rule → Find the cuts → Copy pages → Save one zip\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a rule</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the cuts</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Copy</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">one zip</text></svg>",
  "note": "A blank page = under 0.3% ink and no text. It is left out.",
  "more": [
   [
    "Three ways to decide",
    "You choose the rule: every few pages, into files under a size (to fit an email or upload limit), or at blank separator pages."
   ],
   [
    "Every few pages",
    "The simplest: pages are counted off in groups, and each group becomes its own file."
   ],
   [
    "Under a size",
    "PDFBrick finds the most pages that still fit by halving: it makes a trial file from half the pages left, measures it, then tries more or fewer, a few times, until it has the largest group under your limit. That group becomes a file and the search starts again from the next page. A single page larger than the limit cannot be cut further, and you are told which files are still over."
   ],
   [
    "At blank pages",
    "PDFium draws each page small and PDFBrick counts how many dots are dark. A page with almost no ink (under 0.3% of it) and no text is a separator: the cut is made there and the blank page is left out."
   ],
   [
    "On your device",
    "Every part is made on your computer or phone and saved together in one zip. Nothing is uploaded."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "bar",
    "Under a size: each try is a real file, measured, not a guess."
   ],
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ]
  ],
  "fail": [
   [
    "\"Still over the size\"",
    "One page alone is bigger than the limit. Compress PDF can shrink it."
   ],
   [
    "\"No blank separator pages\"",
    "A separator must be almost empty (under 0.3% ink) and have no text."
   ],
   [
    "\"Only one file\"",
    "The whole file is already under the size, or the page count is too high."
   ]
  ],
  "code": [
   "src/tools/organize/split.ts",
   "src/core/pages-more.ts",
   "src/tools/organize/remove-blank.ts"
  ]
 },
 "ocr": {
  "q": "How does a computer read words in a picture?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 98\" role=\"img\" aria-label=\"A scan is dots; Tesseract finds words with boxes; an invisible text layer goes over the page.\" font-family=\"inherit\"><rect x=\"26\" y=\"24\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"35\" y=\"24\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"44\" y=\"24\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"53\" y=\"24\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"62\" y=\"24\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"26\" y=\"33\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"35\" y=\"33\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"44\" y=\"33\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"53\" y=\"33\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"62\" y=\"33\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"26\" y=\"42\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"35\" y=\"42\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"44\" y=\"42\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"53\" y=\"42\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"62\" y=\"42\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"26\" y=\"51\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"35\" y=\"51\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"44\" y=\"51\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"53\" y=\"51\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"62\" y=\"51\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"26\" y=\"60\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"35\" y=\"60\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"44\" y=\"60\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"53\" y=\"60\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"62\" y=\"60\" width=\"8\" height=\"8\" rx=\"1\" fill=\"var(--text,#1D1D1F)\"/><text x=\"48\" y=\"90\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">A scan: dots</text><path d=\"M84 46 L112 46 M106.7 48.9 L112 46 L106.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"122\" y=\"28\" width=\"38\" height=\"18\" rx=\"2\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><rect x=\"164\" y=\"28\" width=\"30\" height=\"18\" rx=\"2\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><path d=\"M126 38 h30.0\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M168 38 h22.0\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"4\" stroke-linecap=\"round\"/><text x=\"158\" y=\"66\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"400\">92</text><text x=\"158\" y=\"90\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Words + boxes</text><path d=\"M206 46 L232 46 M226.7 48.9 L232 46 L226.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M250 16 H294 L306 28 V78 H250 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M294 16 V28 H306\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M260 34 h36.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M260 41 h36.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M260 48 h21.6\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"244\" y=\"10\" width=\"56\" height=\"62\" rx=\"3\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\" stroke-dasharray=\"4 3\"/><text x=\"282\" y=\"90\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Hidden text layer</text></svg>",
    "Dots → words → an invisible layer you can search."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 132\" role=\"img\" aria-label=\"Each word gets a confidence score; words under 30 are dropped.\" font-family=\"inherit\"><text x=\"20\" y=\"25\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">invoice</text><rect x=\"100\" y=\"14\" width=\"200\" height=\"14\" rx=\"3\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"100\" y=\"14\" width=\"192\" height=\"14\" rx=\"3\" fill=\"var(--accent,#A6321F)\"/><text x=\"310\" y=\"25\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">96</text><text x=\"20\" y=\"51\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">total</text><rect x=\"100\" y=\"40\" width=\"200\" height=\"14\" rx=\"3\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"100\" y=\"40\" width=\"182\" height=\"14\" rx=\"3\" fill=\"var(--accent,#A6321F)\"/><text x=\"310\" y=\"51\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">91</text><text x=\"20\" y=\"77\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">$120.00</text><rect x=\"100\" y=\"66\" width=\"200\" height=\"14\" rx=\"3\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"100\" y=\"66\" width=\"168\" height=\"14\" rx=\"3\" fill=\"var(--accent,#A6321F)\"/><text x=\"310\" y=\"77\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">84</text><text x=\"20\" y=\"103\" font-size=\"12\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"500\">8%@</text><rect x=\"100\" y=\"92\" width=\"200\" height=\"14\" rx=\"3\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"100\" y=\"92\" width=\"44\" height=\"14\" rx=\"3\" fill=\"var(--line,#E5E5EA)\"/><text x=\"310\" y=\"103\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">22</text><path d=\"M18 99 h60\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><path d=\"M160 8 v104\" stroke=\"var(--muted,#636366)\" stroke-dasharray=\"3 3\"/><text x=\"160\" y=\"124\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">below 30: dropped, never guessed</text></svg>",
    "Unsure words are left out, not guessed."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium draws page → Tesseract finds words → Drop unsure → Add hidden text\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">draws page</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Tesseract</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">finds words</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Drop</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">unsure</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add hidden</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">text</text></svg>",
  "note": "Pages that already have text are skipped.",
  "more": [
   [
    "A scan is only dots",
    "A scanned page is a picture. You see words, but the file holds only coloured dots, so search and copy find nothing."
   ],
   [
    "Step 1: PDFium draws the page",
    "PDFium, the engine that reads PDFs inside PDFBrick, draws each page as a sharp picture at 300 dots per inch. A very large page such as a poster is drawn at most 12 megapixels, so it never runs out of memory."
   ],
   [
    "Step 2: Tesseract reads it",
    "Tesseract, an open-source text reader, looks for shapes that are letters, groups them into words and lines, and gives each word a box on the page and a confidence score. Words it is not sure of (under 30 out of 100) are dropped rather than guessed."
   ],
   [
    "Step 3: an invisible layer",
    "Each word is written back onto the page as invisible text, exactly over the word in the picture. The page looks the same, but now search, copy and screen readers find the words."
   ],
   [
    "Skipping what is already done",
    "A page that already has real text (more than about 80 letters) is skipped, so text is never doubled."
   ],
   [
    "On your device",
    "Both engines run inside PDFBrick on your computer or phone. A page takes a few seconds, and nothing is uploaded."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "bar",
    "A bar shows the page it is reading, with Stop. About 2–6 seconds a page."
   ],
   [
    "stop",
    "Stop works mid-page: nothing is changed."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "\"No text was found\"",
    "Check the language chosen; a faint or tiny scan reads badly. Rescan at 300 dpi."
   ],
   [
    "Pages skipped",
    "They already have text. Untick \"Skip pages that already have any text\" to read them anyway."
   ],
   [
    "Odd letters",
    "Unsure words are dropped, but a poor scan still misreads some. A sharper scan helps most."
   ]
  ],
  "code": [
   "src/tools/optimize/ocr.ts"
  ]
 },
 "pdf-to-word": {
  "q": "A PDF has no paragraphs. How does it become Word?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 154\" role=\"img\" aria-label=\"A PDF stores text pieces at spots; PDFBrick groups them into headings, paragraphs and tables.\" font-family=\"inherit\"><path d=\"M14 10 H142 L154 22 V130 H14 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M142 10 V22 H154\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"26\" y=\"30\" font-size=\"15\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"700\">Report</text><circle cx=\"26\" cy=\"32\" r=\"1.6\" fill=\"var(--accent,#A6321F)\"/><text x=\"26\" y=\"54\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">Sales rose</text><circle cx=\"26\" cy=\"56\" r=\"1.6\" fill=\"var(--accent,#A6321F)\"/><text x=\"90\" y=\"54\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">in May</text><circle cx=\"90\" cy=\"56\" r=\"1.6\" fill=\"var(--accent,#A6321F)\"/><text x=\"26\" y=\"68\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">and June.</text><circle cx=\"26\" cy=\"70\" r=\"1.6\" fill=\"var(--accent,#A6321F)\"/><text x=\"26\" y=\"92\" font-size=\"9\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">Q1</text><circle cx=\"26\" cy=\"94\" r=\"1.6\" fill=\"var(--accent,#A6321F)\"/><text x=\"70\" y=\"92\" font-size=\"9\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">120</text><circle cx=\"70\" cy=\"94\" r=\"1.6\" fill=\"var(--accent,#A6321F)\"/><text x=\"110\" y=\"92\" font-size=\"9\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">140</text><circle cx=\"110\" cy=\"94\" r=\"1.6\" fill=\"var(--accent,#A6321F)\"/><text x=\"84\" y=\"146\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDF: pieces at spots</text><path d=\"M164 70 L192 70 M186.7 72.9 L192 70 L186.7 67.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M202 10 H334 L346 22 V130 H202 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M334 10 V22 H346\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><rect x=\"212\" y=\"18\" width=\"80\" height=\"16\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\"/><text x=\"216\" y=\"30\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Heading</text><path d=\"M214 48 h118.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M214 55 h118.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M214 62 h70.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"4\" stroke-linecap=\"round\"/><text x=\"216\" y=\"76\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Paragraph</text><rect x=\"214\" y=\"86\" width=\"38\" height=\"12\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><rect x=\"254\" y=\"86\" width=\"38\" height=\"12\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><rect x=\"294\" y=\"86\" width=\"38\" height=\"12\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><rect x=\"214\" y=\"100\" width=\"38\" height=\"12\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><rect x=\"254\" y=\"100\" width=\"38\" height=\"12\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><rect x=\"294\" y=\"100\" width=\"38\" height=\"12\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><text x=\"216\" y=\"124\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Table</text><text x=\"274\" y=\"146\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Word: real structure</text></svg>",
    "Pieces at spots → headings, paragraphs, tables."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 106\" role=\"img\" aria-label=\"Three results: editable, looks like the PDF, exact copy.\" font-family=\"inherit\"><path d=\"M44 8 H79.88 L90 18.119999999999997 V66 H44 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M79.88 8 V18.119999999999997 H90\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M51 22 h32.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><path d=\"M51 29 h32.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><path d=\"M51 36 h32.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><path d=\"M51 43 h32.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><path d=\"M51 50 h19.2\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><text x=\"67\" y=\"84\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Editable</text><text x=\"67\" y=\"98\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">text flows</text><path d=\"M160 8 H195.88 L206 18.119999999999997 V66 H160 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M195.88 8 V18.119999999999997 H206\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M167 20 h18.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><path d=\"M167 27 h10.8\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><rect x=\"188\" y=\"20\" width=\"12\" height=\"16\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\"/><path d=\"M167 46 h32.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><path d=\"M167 53 h19.2\" stroke=\"var(--muted,#636366)\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><text x=\"183\" y=\"84\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Looks like PDF</text><text x=\"183\" y=\"98\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">stays in place</text><path d=\"M276 8 H311.88 L322 18.119999999999997 V66 H276 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M311.88 8 V18.119999999999997 H322\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><rect x=\"281\" y=\"16\" width=\"34\" height=\"42\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M284 55 L292.9 34.900000000000006 L299.7 45.4 L305.48 37.0 L312 55 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"307.52\" cy=\"27.76\" r=\"3.1\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><text x=\"299\" y=\"84\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Exact copy</text><text x=\"299\" y=\"98\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">page as picture</text></svg>",
    "You choose how close to the PDF."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Order the lines → Find structure → Write .docx\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Order</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the lines</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">structure</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">.docx</text></svg>",
  "note": "Two columns are read left, then right. Scans need OCR first.",
  "more": [
   [
    "A PDF knows positions, not paragraphs",
    "Inside a PDF, text is stored as pieces placed at exact spots: \"these letters, this font, this size, here\". There are no paragraphs, headings or tables, only where things are."
   ],
   [
    "Step 1: PDFium reads the pieces",
    "PDFium hands PDFBrick every piece of text with its position, font, size, colour and any link over it."
   ],
   [
    "Step 2: rebuild the reading order",
    "Pieces on the same height become lines. If a page runs in two columns, the left column is read before the right one."
   ],
   [
    "Step 3: work out the structure",
    "Lines close together with the same style become a paragraph. Bigger or bolder lines become headings. Lines that start with bullets or letters become lists. Text lined up in columns with wide gaps becomes a table. Pictures keep their places."
   ],
   [
    "Three results",
    "Editable gives a normal Word file whose text flows. Looks like the PDF keeps everything in place but still editable. Exact copy puts each page in as a picture."
   ],
   [
    "On your device",
    "The whole rebuild runs on your computer or phone. Scanned pages have no text to read, so run Make searchable (OCR) first."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "bar",
    "A long file shows which page it is reading."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "Empty Word file",
    "The PDF is a scan with no text. Run Make searchable (OCR) first."
   ],
   [
    "Layout moved",
    "Choose \"Looks like the PDF\": everything stays in place, still editable."
   ],
   [
    "Table came out as lines",
    "Columns that do not line up read as paragraphs. Try PDF to Excel for tables."
   ]
  ],
  "code": [
   "src/tools/convert/pdf-to-word.ts",
   "src/rebuild/extract.ts",
   "src/rebuild/docx.ts"
  ]
 },
 "redact": {
  "q": "Why is a black box not enough?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 118\" role=\"img\" aria-label=\"A black box leaves the text underneath; Redact removes it from the file.\" font-family=\"inherit\"><path d=\"M20 66 l30 -24 h110 l-30 24 z\" fill=\"#FFFFFF\" stroke=\"var(--muted,#636366)\" stroke-width=\".6\"/><text x=\"90\" y=\"58\" font-size=\"11\" fill=\"#16181D\" text-anchor=\"middle\" font-weight=\"700\">SECRET</text><path d=\"M20 38 l30 -24 h110 l-30 24 z\" fill=\"#16181D\" stroke=\"var(--muted,#636366)\" stroke-width=\".6\"/><text x=\"90\" y=\"92\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Black box</text><text x=\"90\" y=\"108\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">text still under it</text><circle cx=\"160\" cy=\"92\" r=\"10\" fill=\"var(--accent,#A6321F)\"/><path d=\"M156.0 88.0 l8.0 8.0 M164.0 88.0 l-8.0 8.0\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M196 66 l30 -24 h110 l-30 24 z\" fill=\"#FFFFFF\" stroke=\"var(--muted,#636366)\" stroke-width=\".6\"/><text x=\"266\" y=\"58\" font-size=\"11\" fill=\"#16181D\" text-anchor=\"middle\" font-weight=\"700\"></text><path d=\"M196 38 l30 -24 h110 l-30 24 z\" fill=\"#16181D\" stroke=\"var(--muted,#636366)\" stroke-width=\".6\"/><text x=\"266\" y=\"92\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Redact</text><text x=\"266\" y=\"108\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">text gone from the file</text><circle cx=\"336\" cy=\"92\" r=\"10\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M331.5 92 l3.0 3.0 l6.0 -6.5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
    "A box only covers. Redact removes."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 112\" role=\"img\" aria-label=\"After redacting, PDFBrick searches the result; if marked text is found, nothing is saved.\" font-family=\"inherit\"><path d=\"M30 12 H78 L90 24 V90 H30 Z\" fill=\"#FFFFFF\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M78 12 V24 H90\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\"/><rect x=\"38\" y=\"34\" width=\"44\" height=\"10\" fill=\"#16181D\" stroke=\"var(--muted,#636366)\" stroke-width=\".6\"/><path d=\"M38 56 h44.0\" stroke=\"#D1D1D6\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M38 63 h44.0\" stroke=\"#D1D1D6\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M38 70 h26.4\" stroke=\"#D1D1D6\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"150\" cy=\"48\" r=\"18\" fill=\"none\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"2.4\"/><path d=\"M163 61 l14 14\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"150\" y=\"104\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">search again</text><path d=\"M196 40 L226 30 M221.9 34.4 L226 30 L220.1 28.9\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M196 58 L226 70 M220.0 70.7 L226 70 L222.2 65.4\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"242\" cy=\"28\" r=\"10\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M237.5 28 l3.0 3.0 l6.0 -6.5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"258\" y=\"32\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">nothing: saved</text><circle cx=\"242\" cy=\"72\" r=\"10\" fill=\"var(--accent,#A6321F)\"/><path d=\"M238.0 68.0 l8.0 8.0 M246.0 68.0 l-8.0 8.0\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"258\" y=\"76\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">found: not saved</text></svg>",
    "Checked before saving."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Mark or find → Remove text → Black out pictures → Check again\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Mark</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or find</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Remove</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">text</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Black out</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pictures</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">again</text></svg>",
  "note": "Comments, links and form fields on the mark go too.",
  "more": [
   [
    "The box is only a lid",
    "Drawing a black rectangle over words hides them from the eye, but the words are still in the file underneath. Anyone can copy them out or remove the box."
   ],
   [
    "Step 1: take the text out",
    "PDFium removes the marked text from the page itself, so it is gone from the file, not just covered."
   ],
   [
    "Step 2: clear what sits on top",
    "Comments, links and form fields on the marked area are removed with their contents."
   ],
   [
    "Step 3: black out pictures",
    "Where a mark covers a picture, those dots are made black in the picture itself and stored without loss, so nothing of the original survives under the black. A logo used on other pages keeps its original there."
   ],
   [
    "Step 4: check before saving",
    "PDFBrick reads the result again. If any marked text can still be found, the file is not changed and you are told. The Strongest option turns marked pages into pictures when you need certainty."
   ],
   [
    "On your device",
    "The search, the removal and the check all run on your computer or phone. Nothing is uploaded."
   ]
  ],
  "run": [
   [
    "check",
    "Removes, then searches the result again for what you marked."
   ],
   [
    "file",
    "Your file changes only if that search finds nothing."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "\"The check found text\"",
    "Nothing was changed. Tick Strongest: marked pages become pictures."
   ],
   [
    "A word was not found",
    "Words split over lines or hyphenated are missed by search. Drag a box over them."
   ]
  ],
  "code": [
   "src/workspaces/redact.ts",
   "src/secure/redact.ts"
  ]
 },
 "protect": {
  "q": "What does a password do to a PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 118\" role=\"img\" aria-label=\"Encryption scrambles the contents with your password (AES).\" font-family=\"inherit\"><path d=\"M22 14 H68 L80 26 V90 H22 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M68 14 V26 H80\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M32 34 h38.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M32 41 h38.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M32 48 h38.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M32 55 h22.8\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"51\" y=\"108\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">readable</text><path d=\"M90 52 L132 52 M126.7 54.9 L132 52 L126.7 49.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><g transform=\"translate(160 48) scale(1.2)\"><path d=\"M-7 -2 v-5 a7 7 0 0 1 14 0 v5\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\"/><rect x=\"-10\" y=\"-2\" width=\"20\" height=\"15\" rx=\"3\" fill=\"var(--accent,#A6321F)\"/><circle cx=\"0\" cy=\"5\" r=\"2.2\" fill=\"var(--on-accent,#fff)\"/></g><path d=\"M188 52 L230 52 M224.7 54.9 L230 52 L224.7 49.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M242 14 H288 L300 26 V90 H242 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M288 14 V26 H300\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"250\" y=\"34\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">x7#Q9f</text><text x=\"250\" y=\"48\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">k2@vL0</text><text x=\"250\" y=\"62\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">Zr8!mP</text><text x=\"250\" y=\"76\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">q4&amp;Tn</text><text x=\"271\" y=\"108\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">scrambled (AES)</text></svg>",
    "Not a lock on the door: the contents are scrambled."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 98\" role=\"img\" aria-label=\"Two passwords: one to open, one for print, copy and change permissions.\" font-family=\"inherit\"><circle cx=\"34\" cy=\"28\" r=\"8\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\"/><path d=\"M42 28 h20 m-6 0 v6 m-6 -6 v5\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\" stroke-linecap=\"round\"/><text x=\"76\" y=\"26\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Open password</text><text x=\"76\" y=\"42\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">needed to read it</text><circle cx=\"34\" cy=\"74\" r=\"8\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\"/><path d=\"M42 74 h20 m-6 0 v6 m-6 -6 v5\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\" stroke-linecap=\"round\"/><text x=\"76\" y=\"72\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Permissions</text><text x=\"76\" y=\"88\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">print · copy · change</text><rect x=\"222\" y=\"58\" width=\"30\" height=\"16\" rx=\"8\" fill=\"var(--accent,#A6321F)\"/><circle cx=\"244\" cy=\"66\" r=\"6\" fill=\"#fff\"/><text x=\"237\" y=\"90\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">print</text><rect x=\"266\" y=\"58\" width=\"30\" height=\"16\" rx=\"8\" fill=\"var(--accent,#A6321F)\"/><circle cx=\"288\" cy=\"66\" r=\"6\" fill=\"#fff\"/><text x=\"281\" y=\"90\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">copy</text><rect x=\"310\" y=\"58\" width=\"30\" height=\"16\" rx=\"8\" fill=\"var(--line,#E5E5EA)\"/><circle cx=\"318\" cy=\"66\" r=\"6\" fill=\"#fff\"/><text x=\"325\" y=\"90\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">change</text></svg>",
    "Limits set, no second password? A random one nobody knows."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Your password → PDFium encrypts → Set limits → Save a copy\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Your</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">password</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">encrypts</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Set</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">limits</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a copy</text></svg>",
  "note": "At least 6 characters. Write it down: nobody can recover it.",
  "more": [
   [
    "It scrambles the contents",
    "A protected PDF is not a normal file with a lock on the door. Its text, pictures and pages are scrambled with AES encryption. Without the password, they are unreadable data."
   ],
   [
    "Two passwords",
    "The open password is needed to read the file at all. The permissions password decides whether others may print, copy or change it. If you limit something and set no permissions password, PDFBrick makes a random one nobody knows, so the limits cannot be lifted."
   ],
   [
    "What happens inside",
    "PDFium, the engine that reads and writes PDFs inside PDFBrick, encrypts every part of the file with your password and saves it as a new copy. The file open in PDFBrick stays unlocked so you can keep working."
   ],
   [
    "Rules that keep it working",
    "Passwords must be at least 6 characters. The PDF standard reads only the first 127 bytes of a password, so a longer one is refused rather than working here and failing elsewhere."
   ],
   [
    "On your device",
    "The password never leaves your computer or phone, and PDFBrick does not keep it. Write it down: nobody can open the file without it."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "file",
    "Saves a new protected copy. The open file stays unlocked so you can keep working."
   ]
  ],
  "fail": [
   [
    "Password refused",
    "Use 6 characters or more, and no more than 127 bytes (about 42 Chinese or Bengali letters)."
   ],
   [
    "\"Encryption failed\"",
    "The file may be damaged. Try Repair PDF, then add the password again."
   ]
  ],
  "code": [
   "src/tools/protect/protect.ts"
  ]
 },
 "sign": {
  "q": "When you sign on a screen, what goes into the PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"Draw or type a signature; it is trimmed to the ink and placed on the page as a picture.\" font-family=\"inherit\"><rect x=\"16\" y=\"10\" width=\"110\" height=\"72\" rx=\"6\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-dasharray=\"4 3\"/><path d=\"M34 52 c8 -22 16 -22 18 -4 c2 14 8 14 14 -2 c4 -12 10 -10 12 2 c2 10 8 8 14 -4\" fill=\"none\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"2.4\" stroke-linecap=\"round\"/><text x=\"71\" y=\"100\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Draw or type</text><path d=\"M134 46 L158 46 M152.7 48.9 L158 46 L152.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"164\" y=\"24\" width=\"68\" height=\"40\" rx=\"3\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><path d=\"M169 54 c8 -22 16 -22 18 -4 c2 14 8 14 14 -2 c4 -12 10 -10 12 2 c2 10 8 8 14 -4\" fill=\"none\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"2.4\" stroke-linecap=\"round\"/><text x=\"198\" y=\"100\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Trim to ink</text><path d=\"M238 46 L262 46 M256.7 48.9 L262 46 L256.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M272 8 H326 L338 20 V90 H272 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M326 8 V20 H338\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M280 22 h48.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M280 29 h48.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M280 36 h28.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M282 72 c4 -11 8 -11 9 -2 c1 7 4 7 7 -1 c2 -6 5 -5 6 1 c1 5 4 4 7 -2\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><text x=\"305\" y=\"100\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">On the page</text></svg>",
    "Your signature becomes a see-through picture."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 92\" role=\"img\" aria-label=\"Sign shows who signed; Sign with certificate also proves the file was not changed.\" font-family=\"inherit\"><path d=\"M30 38 c6 -16 12 -16 13 -3 c1 10 6 10 10 -1 c3 -9 7 -7 9 1\" fill=\"none\" stroke=\"var(--text,#1D1D1F)\" stroke-width=\"2.4\" stroke-linecap=\"round\"/><text x=\"50\" y=\"66\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Sign</text><text x=\"50\" y=\"82\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">shows who signed</text><circle cx=\"250\" cy=\"32\" r=\"18\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\"/><circle cx=\"250\" cy=\"32\" r=\"10\" fill=\"var(--accent,#A6321F)\"/><path d=\"M245.5 32 l3.0 3.0 l6.0 -6.5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"250\" y=\"66\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Sign with certificate</text><text x=\"250\" y=\"82\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">proves it was not changed</text></svg>",
    "Need proof nothing changed? Use a certificate."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Draw or type → Trim to ink → Place &amp; resize → Save into the page\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Draw</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or type</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Trim</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">to ink</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Place</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">&amp; resize</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save into</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the page</text></svg>",
  "more": [
   [
    "Your signature is a picture",
    "You draw with a finger, pen or mouse, or type your name in a handwriting style. PDFBrick trims the empty space around the ink and keeps it as a picture with a see-through background."
   ],
   [
    "Placing it",
    "The signature lands on the page in view, low and centred, where you can move and resize it like any other picture."
   ],
   [
    "Saving it",
    "When you save, the picture becomes part of the page, the same way a printed signature on a scanned form is."
   ],
   [
    "What it is not",
    "This is an electronic signature: it shows who signed, like ink on paper. It does not prove the file was unchanged afterwards. For that there is Sign with certificate, which adds a digital signature that readers can check."
   ],
   [
    "On your device",
    "Your signature is drawn, kept and placed on your computer or phone. It is never uploaded."
   ]
  ],
  "run": [
   [
    "bg",
    "Nothing heavy: the signature is trimmed and placed as a picture."
   ],
   [
    "file",
    "It goes into the file when you save."
   ]
  ],
  "fail": [
   [
    "\"Sign in the box first\"",
    "Draw or type your name before placing it."
   ],
   [
    "\"Open the PDF to sign first\"",
    "Sign places the signature on the page in view, so a PDF must be open."
   ]
  ],
  "code": [
   "src/tools/edit/sign.ts",
   "src/app/sign.ts"
  ]
 },
 "page-numbers": {
  "q": "How do numbers get onto pages made without them?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 156\" role=\"img\" aria-label=\"Six spots on the page; the format Page {n} of {total} becomes Page 2 of 9.\" font-family=\"inherit\"><path d=\"M30 10 H110 L122 22 V128 H30 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M110 10 V22 H122\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M44 34 h64.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M44 41 h64.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M44 48 h64.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M44 55 h64.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M44 62 h64.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M44 69 h38.4\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"44\" cy=\"22\" r=\"4\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><circle cx=\"76\" cy=\"22\" r=\"4\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><circle cx=\"108\" cy=\"22\" r=\"4\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><circle cx=\"44\" cy=\"118\" r=\"4\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><circle cx=\"76\" cy=\"118\" r=\"6\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><circle cx=\"108\" cy=\"118\" r=\"4\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><text x=\"76\" y=\"146\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">6 spots + your margin</text><text x=\"160\" y=\"52\" font-size=\"13\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Page {n} of {total}</text><path d=\"M214 62 L214 82 M211.1 76.7 L214 82 L216.9 76.7\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"160\" y=\"104\" font-size=\"15\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"700\">Page 2 of 9</text></svg>",
    "Measured, placed, written as real text."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 94\" role=\"img\" aria-label=\"With the cover left out and numbering from 1, the total says 9.\" font-family=\"inherit\"><path d=\"M14 12 H34.28 L40 17.72 V46 H14 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M34.28 12 V17.72 H40\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"27\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"500\">—</text><path d=\"M47 12 H67.28 L73 17.72 V46 H47 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M67.28 12 V17.72 H73\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"60\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">1</text><path d=\"M80 12 H100.28 L106 17.72 V46 H80 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M100.28 12 V17.72 H106\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"93\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">2</text><path d=\"M113 12 H133.28 L139 17.72 V46 H113 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M133.28 12 V17.72 H139\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"126\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">3</text><path d=\"M146 12 H166.28 L172 17.72 V46 H146 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M166.28 12 V17.72 H172\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"159\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">4</text><path d=\"M179 12 H199.28 L205 17.72 V46 H179 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M199.28 12 V17.72 H205\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"192\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">5</text><path d=\"M212 12 H232.28 L238 17.72 V46 H212 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.28 12 V17.72 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"225\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">6</text><path d=\"M245 12 H265.28 L271 17.72 V46 H245 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M265.28 12 V17.72 H271\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"258\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">7</text><path d=\"M278 12 H298.28 L304 17.72 V46 H278 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M298.28 12 V17.72 H304\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"291\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">8</text><path d=\"M311 12 H331.28 L337 17.72 V46 H311 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M331.28 12 V17.72 H337\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"324\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">9</text><text x=\"27\" y=\"80\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">cover</text><text x=\"190\" y=\"84\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Cover left out: &quot;of 9&quot;, not &quot;of 10&quot;</text></svg>",
    "The total is worked out for you."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Measure the page → Find the spot → Write the number\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Measure</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the page</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the spot</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write the</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">number</text></svg>",
  "note": "Your own format works in any language.",
  "more": [
   [
    "A page is a list of drawing steps",
    "Each PDF page holds instructions like \"write this word here, in this font\". Adding a number means adding one more instruction to the page."
   ],
   [
    "What happens inside",
    "For each page you choose, PDFBrick measures the page and works out the spot: a corner or the centre, a set distance from the edge. It then writes the number there as real text, in the size and colour you picked."
   ],
   [
    "The total is worked out for you",
    "In \"Page 2 of 10\", the total is what the last page would be numbered. Leave the cover unnumbered and start at 1, and the total counts one less."
   ],
   [
    "Any language",
    "Your own format works too, with {n} for the number and {total} for the count, in any language or script."
   ],
   [
    "On your device",
    "pdf-lib adds the numbers on your computer or phone. Nothing is uploaded, and Undo takes them off again."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "clock",
    "Stops after 2 minutes so nothing hangs; your file stays as it was."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "Number covers text",
    "Pick another position, or more distance from the edge."
   ],
   [
    "Total looks wrong",
    "It counts from your first number to the last page. Leave the cover out and start at 1."
   ]
  ],
  "code": [
   "src/tools/edit/page-numbers.ts"
  ]
 },
 "pdf-to-images": {
  "q": "How is a PDF page turned into a picture?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 132\" role=\"img\" aria-label=\"PDFium follows the page instructions and paints them as dots.\" font-family=\"inherit\"><path d=\"M18 10 H102 L114 22 V106 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M102 10 V22 H114\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"26\" y=\"34\" font-size=\"9\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">draw &quot;Hi&quot; at 40, 60</text><text x=\"26\" y=\"54\" font-size=\"9\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">line 20,90 → 80,90</text><text x=\"26\" y=\"74\" font-size=\"9\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">image at 30, 30</text><text x=\"66\" y=\"124\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Page: instructions</text><path d=\"M124 58 L150 58 M144.7 60.9 L150 58 L144.7 55.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"137\" y=\"48\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"600\">PDFium</text><rect x=\"162\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"194\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"218\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"242\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"10\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"194\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"218\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"242\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"18\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"194\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"218\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"242\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"26\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"194\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"218\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"242\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"34\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"194\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"218\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"242\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"42\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"194\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"202\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"210\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"218\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"242\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"50\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"194\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"218\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"242\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"58\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"194\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"218\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"242\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"66\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"194\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"218\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--text,#1D1D1F)\"/><rect x=\"242\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"74\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"194\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"218\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"242\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"82\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"194\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"218\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"242\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"90\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"162\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"170\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"178\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"186\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"194\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"202\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"210\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"218\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"226\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"234\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"242\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><rect x=\"250\" y=\"98\" width=\"7\" height=\"7\" fill=\"var(--track,#EBEBF0)\"/><text x=\"210\" y=\"124\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Picture: dots</text></svg>",
    "Instructions in, dots out."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 130\" role=\"img\" aria-label=\"A Letter page: 612 × 792 dots at 72 dpi, up to 5100 × 6600 at 600 dpi.\" font-family=\"inherit\"><text x=\"16\" y=\"22\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">72 dpi</text><rect x=\"86\" y=\"10\" width=\"20\" height=\"15\" rx=\"3\" fill=\"var(--accent,#A6321F)\" opacity=\"0.45\"/><text x=\"114.4\" y=\"22\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">612 × 792</text><text x=\"16\" y=\"48\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">150 dpi</text><rect x=\"86\" y=\"36\" width=\"42\" height=\"15\" rx=\"3\" fill=\"var(--accent,#A6321F)\" opacity=\"0.63\"/><text x=\"136.5\" y=\"48\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">1275 × 1650</text><text x=\"16\" y=\"74\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">300 dpi</text><rect x=\"86\" y=\"62\" width=\"85\" height=\"15\" rx=\"3\" fill=\"var(--accent,#A6321F)\" opacity=\"0.81\"/><text x=\"179.0\" y=\"74\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">2550 × 3300</text><text x=\"16\" y=\"100\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">600 dpi</text><rect x=\"86\" y=\"88\" width=\"170\" height=\"15\" rx=\"3\" fill=\"var(--accent,#A6321F)\" opacity=\"0.99\"/><text x=\"264.0\" y=\"100\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">5100 × 6600</text><text x=\"180\" y=\"122\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">A Letter page, in dots</text></svg>",
    "More dpi: sharper, bigger file."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the page → PDFium paints → PNG, JPEG or WebP → One per page\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">paints</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PNG, JPEG</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or WebP</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One per</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text></svg>",
  "note": "PNG keeps text sharpest. JPEG is smaller for photos.",
  "more": [
   [
    "A page is instructions, a picture is dots",
    "A PDF page says what to draw and where. A picture is a grid of coloured dots. Turning one into the other is called rendering, and it is what every PDF viewer does to show you a page."
   ],
   [
    "What happens inside",
    "PDFium follows the page's instructions and paints them onto a grid of dots. The resolution sets how fine the grid is: at 150 dots per inch, a Letter page becomes 1275 × 1650 dots; at 300, four times as many."
   ],
   [
    "Choosing a format",
    "PNG keeps text perfectly sharp. JPEG makes smaller files for photos, on a white background. WebP is small and made for the web."
   ],
   [
    "Many pages",
    "Each page becomes its own picture, numbered in order, and they are saved together in one zip."
   ],
   [
    "On your device",
    "Rendering runs inside PDFBrick on your computer or phone. Nothing is uploaded."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "bar",
    "One page at a time, saved together in one zip."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"Page is too large\"",
    "That page is too big a picture at this resolution. Choose a lower dpi."
   ],
   [
    "\"Cannot make WebP\"",
    "This browser cannot. Choose PNG or JPEG."
   ],
   [
    "Zip is huge",
    "600 dpi makes very big pictures. 150 is enough for screens."
   ]
  ],
  "code": [
   "src/tools/convert/pdf-to-images.ts"
  ]
 },
 "pdf-to-excel": {
  "q": "How does a table in a PDF become cells?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 140\" role=\"img\" aria-label=\"Text that lines up in columns becomes rows and cells in a sheet.\" font-family=\"inherit\"><path d=\"M14 10 H142 L154 22 V114 H14 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M142 10 V22 H154\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"26\" y=\"34\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Item</text><text x=\"68\" y=\"34\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Qty</text><text x=\"110\" y=\"34\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Price</text><text x=\"26\" y=\"56\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">Paper</text><text x=\"68\" y=\"56\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">4</text><text x=\"110\" y=\"56\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">12.00</text><text x=\"26\" y=\"78\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">Ink</text><text x=\"68\" y=\"78\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">2</text><text x=\"110\" y=\"78\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">38.50</text><path d=\"M24 20 v74\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-dasharray=\"3 3\"/><path d=\"M66 20 v74\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-dasharray=\"3 3\"/><path d=\"M108 20 v74\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-dasharray=\"3 3\"/><text x=\"84\" y=\"130\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Columns line up</text><path d=\"M164 62 L190 62 M184.7 64.9 L190 62 L184.7 59.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"200\" y=\"22\" width=\"46\" height=\"24\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"223\" y=\"38\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Item</text><rect x=\"246\" y=\"22\" width=\"46\" height=\"24\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"269\" y=\"38\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Qty</text><rect x=\"292\" y=\"22\" width=\"46\" height=\"24\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"315\" y=\"38\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Price</text><rect x=\"200\" y=\"46\" width=\"46\" height=\"24\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"223\" y=\"62\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"400\">Paper</text><rect x=\"246\" y=\"46\" width=\"46\" height=\"24\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"269\" y=\"62\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"400\">4</text><rect x=\"292\" y=\"46\" width=\"46\" height=\"24\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"315\" y=\"62\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"400\">12.00</text><rect x=\"200\" y=\"70\" width=\"46\" height=\"24\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"223\" y=\"86\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"400\">Ink</text><rect x=\"246\" y=\"70\" width=\"46\" height=\"24\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"269\" y=\"86\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"400\">2</text><rect x=\"292\" y=\"70\" width=\"46\" height=\"24\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".7\"/><text x=\"315\" y=\"86\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"400\">38.50</text><text x=\"269\" y=\"130\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One cell each</text></svg>",
    "A PDF only has text at spots. Lined-up text is a table."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"Three ways to lay out the sheets.\" font-family=\"inherit\"><rect x=\"38\" y=\"10\" width=\"48\" height=\"40\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\"/><rect x=\"46\" y=\"16\" width=\"48\" height=\"40\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\"/><rect x=\"54\" y=\"22\" width=\"48\" height=\"40\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\"/><path d=\"M46 26 h32.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M46 33 h32.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M46 40 h19.2\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"66\" y=\"74\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One sheet per table</text><text x=\"66\" y=\"88\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">default</text><rect x=\"154\" y=\"10\" width=\"48\" height=\"40\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\"/><path d=\"M162 26 h32.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M162 33 h32.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M162 40 h19.2\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"182\" y=\"74\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">All on one sheet</text><text x=\"182\" y=\"88\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">one after another</text><rect x=\"270\" y=\"10\" width=\"48\" height=\"40\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\"/><path d=\"M278 26 h32.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M278 33 h32.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M278 40 h19.2\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"298\" y=\"74\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">All text, by line</text><text x=\"298\" y=\"88\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">when no tables</text></svg>",
    "Choose how the sheets are laid out."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Find lined-up columns → Rows &amp; cells → .xlsx or CSV\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find lined-up</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">columns</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Rows &amp;</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">cells</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">.xlsx</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or CSV</text></svg>",
  "note": "No table found? Every line of text goes in instead.",
  "more": [
   [
    "A PDF has no cells",
    "Inside a PDF, a table is just text placed at spots, sometimes with lines drawn around it. There are no rows or cells to copy out."
   ],
   [
    "Finding the table",
    "PDFium hands over every piece of text with its position. PDFBrick sorts the pieces into lines, then looks for text that starts at the same places line after line, with wide gaps between. Those repeating starts are the columns, and each line becomes a row."
   ],
   [
    "Three layouts",
    "One sheet per table, all tables on one sheet one after another, or every line of text on its own row when the PDF has no real tables."
   ],
   [
    "Excel or CSV",
    "Save an Excel workbook, or CSV files (one per sheet, zipped when there are several)."
   ],
   [
    "On your device",
    "The reading and the sheet are made on your computer or phone. A scanned PDF has no text yet: run Make searchable (OCR) first."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"No text was found\"",
    "The PDF is a scan. Run Make searchable (OCR) first."
   ],
   [
    "\"No tables were found\"",
    "Every line of text went in instead. Columns must line up to be read as a table."
   ]
  ],
  "code": [
   "src/tools/optimize/tables-to-excel.ts",
   "src/rebuild/run.ts",
   "src/rebuild/extract.ts",
   "src/rebuild/xlsx.ts"
  ]
 },
 "images-to-pdf": {
  "q": "Does turning photos into a PDF make them worse?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"JPEG and PNG go in as they are; other formats are drawn first; one picture per page.\" font-family=\"inherit\"><rect x=\"20\" y=\"18\" width=\"52\" height=\"40\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M23 55 L38.2 36.0 L48.6 46.0 L57.44 38.0 L69 55 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"60.56\" cy=\"29.200000000000003\" r=\"3.6\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><text x=\"46\" y=\"74\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">JPEG</text><text x=\"46\" y=\"88\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">goes in as it is</text><rect x=\"96\" y=\"18\" width=\"52\" height=\"40\" rx=\"3\" fill=\"var(--track,#EBEBF0)\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\"/><path d=\"M99 55 L114.2 36.0 L124.6 46.0 L133.44 38.0 L145 55 Z\" fill=\"var(--muted,#636366)\" opacity=\".55\"/><circle cx=\"136.56\" cy=\"29.200000000000003\" r=\"3.6\" fill=\"var(--muted,#636366)\" opacity=\".55\"/><text x=\"122\" y=\"74\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">WebP, GIF…</text><text x=\"122\" y=\"88\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">drawn as JPEG</text><path d=\"M160 38 L190 38 M184.7 40.9 L190 38 L184.7 35.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M204 6 H248 L260 18 V80 H204 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M248 6 V18 H260\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><rect x=\"212\" y=\"18\" width=\"40\" height=\"30\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M215 45 L226.0 31.5 L234.0 39.0 L240.8 33.0 L249 45 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"243.2\" cy=\"26.4\" r=\"2.7\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><path d=\"M272 6 H316 L328 18 V80 H272 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M316 6 V18 H328\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><rect x=\"280\" y=\"22\" width=\"40\" height=\"44\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M283 63 L294.0 41.8 L302.0 52.8 L308.8 44.0 L317 63 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"311.2\" cy=\"34.32\" r=\"3.6\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><text x=\"266\" y=\"100\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One page each</text></svg>",
    "JPEG and PNG go in untouched. No quality lost."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 92\" role=\"img\" aria-label=\"Where, when and with what a photo was taken is left out of the PDF.\" font-family=\"inherit\"><rect x=\"24\" y=\"14\" width=\"60\" height=\"46\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M27 57 L45.0 34.7 L57.0 46.199999999999996 L67.19999999999999 37.0 L81 57 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"70.80000000000001\" cy=\"26.880000000000003\" r=\"4.1\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><text x=\"150\" y=\"28\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">place</text><path d=\"M146 24 h39\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"150\" y=\"48\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">camera serial</text><path d=\"M146 44 h89\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"150\" y=\"68\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">time taken</text><path d=\"M146 64 h70\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"54\" y=\"80\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">your photo</text><text x=\"196\" y=\"80\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">left out of the PDF</text></svg>",
    "Hidden photo details stay out of the PDF."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read each picture → Turn it upright → Size the page → Write the PDF\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read each</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">picture</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Turn it</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">upright</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Size</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the page</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the PDF</text></svg>",
  "note": "Page size: each picture's own, A4 or Letter.",
  "more": [
   [
    "No quality lost",
    "A JPEG goes into the PDF exactly as it is, not compressed again. A PNG does too. Other formats (WebP, GIF, BMP and others) are drawn by your browser first and stored as JPEG; an animated picture gives its first frame."
   ],
   [
    "The right way up",
    "Phones save photos sideways and note which way is up. PDFBrick reads that note and turns each page so the photo stands upright."
   ],
   [
    "Your privacy",
    "Photos carry hidden details: where they were taken, when, and the camera's serial number. Nobody sees them in a PDF, but they would travel with every copy, so PDFBrick leaves them out."
   ],
   [
    "Page size",
    "Each page can take its picture's own shape and size (from the dots per inch the picture records), or be A4 or Letter with a margin."
   ],
   [
    "On your device",
    "Everything runs on your computer or phone. iPhone HEIC photos need exporting as JPEG first."
   ]
  ],
  "run": [
   [
    "bar",
    "Picture by picture: JPEG and PNG are copied, others drawn once."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"Could not be read\"",
    "The picture is damaged or cut short. Open and re-save it, then try again."
   ],
   [
    "iPhone photo refused",
    "HEIC photos: export them as JPEG first."
   ]
  ],
  "code": [
   "src/tools/convert/images-to-pdf.ts"
  ]
 },
 "rotate": {
  "q": "Does rotating a PDF page redraw it?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 126\" role=\"img\" aria-label=\"Rotating changes one number on the page; nothing is redrawn.\" font-family=\"inherit\"><path d=\"M30 20 H78 L90 32 V98 H30 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M78 20 V32 H90\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M40 38 h40.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 45 h40.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 52 h40.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 59 h24.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"60\" y=\"116\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the page</text><rect x=\"120\" y=\"44\" width=\"96\" height=\"30\" rx=\"6\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"168\" y=\"64\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">Rotate: 90</text><text x=\"168\" y=\"92\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">one number changes</text><path d=\"M224 58 L248 58 M242.7 60.9 L248 58 L242.7 55.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><g transform=\"translate(300 60) rotate(90)\"><path d=\"M-39 -30 H27 L39 -18 V30 H-39 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M27 -30 V-18 H39\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/></g><g transform=\"translate(300 60) rotate(90)\"><path d=\"M-24 -14 h40.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M-24 -7 h40.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M-24 0 h40.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M-24 7 h24.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/></g><text x=\"300\" y=\"116\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">shown turned</text></svg>",
    "No. One number on the page changes. Quality stays exact."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick pages → Change the turn → Done\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Change the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">turn</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Done</text></svg>",
  "note": "A page listed twice is still turned once.",
  "more": [
   [
    "A turn is one number",
    "Every PDF page carries a number that says how it is turned: 0, 90, 180 or 270 degrees. Rotate changes that number and nothing else."
   ],
   [
    "Nothing is redrawn",
    "Text stays text and pictures keep every dot, so a rotated page looks exactly as sharp as before."
   ],
   [
    "Turns add up",
    "Turning a page a quarter clockwise twice makes it upside down. A page listed twice is still turned once."
   ],
   [
    "On your device",
    "It runs on your computer or phone, and Undo turns it back."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "bg",
    "Instant: one number per page changes."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "Some pages did not turn",
    "Only the pages listed turn. Check the Pages box."
   ]
  ],
  "code": [
   "src/tools/organize/rotate.ts",
   "src/core/ops.ts"
  ]
 },
 "remove-pages": {
  "q": "When you delete a page, what else goes with it?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 98\" role=\"img\" aria-label=\"Pages 2 and 4 removed; bookmarks follow the pages that stay.\" font-family=\"inherit\"><path d=\"M18 14 H39.84 L46 20.16 V52 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M39.84 14 V20.16 H46\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"32\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M52 14 H73.84 L80 20.16 V52 H52 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M73.84 14 V20.16 H80\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M57 20 l18 26 M75 20 l-18 26\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><text x=\"66\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M86 14 H107.84 L114 20.16 V52 H86 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M107.84 14 V20.16 H114\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"100\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M120 14 H141.84 L148 20.16 V52 H120 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M141.84 14 V20.16 H148\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M125 20 l18 26 M143 20 l-18 26\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><text x=\"134\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M154 14 H175.84 L182 20.16 V52 H154 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M175.84 14 V20.16 H182\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"168\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><path d=\"M196 34 L222 34 M216.7 36.9 L222 34 L216.7 31.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M234 14 H255.84 L262 20.16 V52 H234 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M255.84 14 V20.16 H262\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"248\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M268 14 H289.84 L296 20.16 V52 H268 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M289.84 14 V20.16 H296\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"282\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M302 14 H323.84 L330 20.16 V52 H302 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M323.84 14 V20.16 H330\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"316\" y=\"66\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><path d=\"M286 14 v12 l4 -3 l4 3 v-12 z\" fill=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"88\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Bookmarks follow the pages that stay</text></svg>",
    "Bookmarks to a removed page go. The rest follow their pages."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick pages → Remove them → Tidy bookmarks → Fields on them go\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Remove</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Tidy</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">bookmarks</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Fields on</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them go</text></svg>",
  "note": "A PDF keeps at least one page.",
  "more": [
   [
    "Pages are entries in a list",
    "A PDF keeps its pages in a list. Removing pages takes them out of that list."
   ],
   [
    "What goes with them",
    "A bookmark that opened a removed page would open nothing, so it goes; every other bookmark keeps pointing at its own page. Form fields that sat on a removed page are removed with it."
   ],
   [
    "At least one page",
    "A PDF must keep one page. To get rid of the whole file, close it instead."
   ],
   [
    "On your device",
    "It runs on your computer or phone, and Ctrl+Z brings the pages back."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "clock",
    "Stops after 2 minutes so nothing hangs; your file stays as it was."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "\"At least one page\"",
    "Keep one page, or close the file instead."
   ],
   [
    "\"Could not be removed\"",
    "A form field on those pages could not be taken out, so nothing was removed."
   ]
  ],
  "code": [
   "src/tools/organize/remove-pages.ts",
   "src/core/ops.ts"
  ]
 },
 "watermark": {
  "q": "Can a watermark be peeled off?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 118\" role=\"img\" aria-label=\"Text or a logo, see-through, placed diagonally, centred or tiled.\" font-family=\"inherit\"><path d=\"M26 10 H78 L90 22 V94 H26 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M78 10 V22 H90\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M36 26 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M36 33 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M36 40 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M36 47 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M36 54 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M36 61 h26.4\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"58\" y=\"56\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" opacity=\".55\" text-anchor=\"middle\" font-weight=\"700\" transform=\"rotate(-45 58 52)\">DRAFT</text><text x=\"58\" y=\"110\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Diagonal</text><path d=\"M138 10 H190 L202 22 V94 H138 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M190 10 V22 H202\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M148 26 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M148 33 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M148 40 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M148 47 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M148 54 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M148 61 h26.4\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text opacity=\".55\" x=\"170\" y=\"56\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DRAFT</text><text x=\"170\" y=\"110\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Centre</text><path d=\"M250 10 H302 L314 22 V94 H250 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M302 10 V22 H314\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M260 26 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M260 33 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M260 40 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M260 47 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M260 54 h44.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M260 61 h26.4\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text opacity=\".45\" x=\"268\" y=\"32\" font-size=\"7\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DRAFT</text><text opacity=\".45\" x=\"296\" y=\"32\" font-size=\"7\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DRAFT</text><text opacity=\".45\" x=\"268\" y=\"56\" font-size=\"7\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DRAFT</text><text opacity=\".45\" x=\"296\" y=\"56\" font-size=\"7\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DRAFT</text><text opacity=\".45\" x=\"268\" y=\"80\" font-size=\"7\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DRAFT</text><text opacity=\".45\" x=\"296\" y=\"80\" font-size=\"7\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DRAFT</text><text x=\"282\" y=\"110\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Tiled</text></svg>",
    "It is drawn into the page itself, see-through."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Text or logo → Set opacity → Place it → Draw on each page\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Text or</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">logo</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Set</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">opacity</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Place</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">it</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Draw on</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">each page</text></svg>",
  "note": "Turned pages get it upright too.",
  "more": [
   [
    "Drawn into the page",
    "The watermark is added to each page's own drawing, see-through, the way the page's text is. It is not a comment or a sticker that a reader can hide."
   ],
   [
    "Text or a logo",
    "Type any text, in any language, or pick a PNG or JPEG logo. Set its size, colour and how see-through it is."
   ],
   [
    "Where it goes",
    "Diagonally across the middle, in the centre, tiled across the page, or along the top or bottom. Pages that are turned get it upright as you see them."
   ],
   [
    "On your device",
    "pdf-lib draws it on your computer or phone. Undo takes it away."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "clock",
    "Stops after 2 minutes so nothing hangs; your file stays as it was."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "\"Type the watermark text first\"",
    "The text box was empty."
   ],
   [
    "Hard to see",
    "Raise the opacity, or pick a darker colour."
   ]
  ],
  "code": [
   "src/tools/edit/watermark.ts"
  ]
 },
 "unlock": {
  "q": "Can a PDF password be removed without knowing it?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 128\" role=\"img\" aria-label=\"With its password, the file is decrypted into a new unlocked copy.\" font-family=\"inherit\"><path d=\"M22 14 H68 L80 26 V90 H22 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M68 14 V26 H80\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"30\" y=\"34\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">x7#Q9f</text><text x=\"30\" y=\"48\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">k2@vL0</text><text x=\"30\" y=\"62\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">Zr8!mP</text><text x=\"30\" y=\"76\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"400\">q4&amp;Tn</text><g transform=\"translate(51 96) scale(0.8)\"><path d=\"M-7 -2 v-5 a7 7 0 0 1 14 0 v5\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\"/><rect x=\"-10\" y=\"-2\" width=\"20\" height=\"15\" rx=\"3\" fill=\"var(--accent,#A6321F)\"/><circle cx=\"0\" cy=\"5\" r=\"2.2\" fill=\"var(--on-accent,#fff)\"/></g><text x=\"51\" y=\"118\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">locked</text><path d=\"M92 52 L124 52 M118.7 54.9 L124 52 L118.7 49.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"150\" cy=\"52\" r=\"8\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\"/><path d=\"M158 52 h20 m-6 0 v6 m-6 -6 v5\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2.4\" stroke-linecap=\"round\"/><text x=\"160\" y=\"82\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">your password</text><path d=\"M196 52 L228 52 M222.7 54.9 L228 52 L222.7 49.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M240 14 H286 L298 26 V90 H240 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M286 14 V26 H298\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M250 34 h38.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M250 41 h38.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M250 48 h38.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M250 55 h22.8\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"269\" y=\"118\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">unlocked copy</text></svg>",
    "No. You give the password; PDFBrick saves an unlocked copy."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick the file → Type its password → PDFium decrypts → Open the copy\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the file</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Type its</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">password</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">decrypts</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the copy</text></svg>",
  "note": "Opens but cannot print or copy? Leave the box empty.",
  "more": [
   [
    "Two kinds of lock",
    "An open password scrambles the whole file: without it, nothing can be read. A permissions lock lets anyone open the file but limits printing, copying or changes."
   ],
   [
    "You need the password",
    "PDFBrick cannot guess or break a password. You type it; PDFium uses it to unscramble the file and saves an unlocked copy, opened in a new tab."
   ],
   [
    "Permissions only",
    "If the file opens without a password but will not print or copy, leave the box empty: the copy has no limits."
   ],
   [
    "On your device",
    "The password never leaves your computer or phone, and PDFBrick does not keep it."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "file",
    "Opens an unlocked copy in a new tab. The locked file is not changed."
   ]
  ],
  "fail": [
   [
    "Password did not open it",
    "Check the password; capitals count."
   ],
   [
    "\"Could not be read as a PDF\"",
    "The file is damaged or not a PDF. Try Repair PDF."
   ]
  ],
  "code": [
   "src/tools/protect/unlock.ts"
  ]
 },
 "crop": {
  "q": "Does cropping a PDF delete what you cut?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 152\" role=\"img\" aria-label=\"Cropping sets a box that hides the edges; what is outside stays in the file.\" font-family=\"inherit\"><path d=\"M30 10 H110 L122 22 V126 H30 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M110 10 V22 H122\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M46 34 h60.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M46 41 h60.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M46 48 h60.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M46 55 h60.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M46 62 h60.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M46 69 h36.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"40\" y=\"24\" width=\"72\" height=\"80\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-dasharray=\"5 3\"/><text x=\"76\" y=\"142\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">crop box</text><path d=\"M134 66 L162 66 M156.7 68.9 L162 66 L156.7 63.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"176\" y=\"24\" width=\"72\" height=\"80\" rx=\"2\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\"/><path d=\"M186 40 h52.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M186 47 h52.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M186 54 h52.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M186 61 h52.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M186 68 h52.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M186 75 h31.2\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"212\" y=\"142\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">what is shown</text><text x=\"268\" y=\"54\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">The edges are</text><text x=\"268\" y=\"70\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">hidden, not</text><text x=\"268\" y=\"86\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">deleted.</text></svg>",
    "No: the edges are hidden, still in the file."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 120\" role=\"img\" aria-label=\"Automatic: the drawn area of each page sets the crop, plus a margin.\" font-family=\"inherit\"><path d=\"M30 10 H98 L110 22 V110 H30 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M98 10 V22 H110\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><rect x=\"44\" y=\"28\" width=\"52\" height=\"64\" fill=\"var(--accent-tint,#F6E9E4)\"/><path d=\"M48 38 h44.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M48 45 h44.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M48 52 h44.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M48 59 h44.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M48 66 h44.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M48 73 h26.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"30\" y=\"10\" width=\"80\" height=\"18\" fill=\"var(--track,#EBEBF0)\" opacity=\".9\"/><rect x=\"30\" y=\"92\" width=\"80\" height=\"18\" fill=\"var(--track,#EBEBF0)\" opacity=\".9\"/><text x=\"140\" y=\"40\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Trim white margins:</text><text x=\"140\" y=\"58\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">PDFium draws the page,</text><text x=\"140\" y=\"74\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">the ink sets the box,</text><text x=\"140\" y=\"90\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">plus the space you keep.</text></svg>",
    "Automatic finds the ink on each page."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Margins or auto → Find the ink → Set the crop box\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Margins</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or auto</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">ink</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Set the</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">crop box</text></svg>",
  "note": "To remove what is outside for good, use Redact.",
  "more": [
   [
    "A window onto the page",
    "Every PDF page has a crop box: the part of the page that is shown and printed. Cropping makes that box smaller."
   ],
   [
    "Hidden, not deleted",
    "What is outside the box stays in the file. Anyone with the right tool can show it again. To remove something for good, use Redact."
   ],
   [
    "Automatic",
    "PDFium draws each page small and PDFBrick finds where the ink is. The crop box goes round it, with the space you choose kept around the content."
   ],
   [
    "By margins",
    "Or give the top, bottom, left and right margins in millimetres. A page that would be cropped to nothing is left as it is, and named."
   ],
   [
    "On your device",
    "It runs on your computer or phone, and Undo brings the edges back."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "Nothing was cropped",
    "The pages are blank, or the margins are larger than the page."
   ],
   [
    "A page was left as it is",
    "Those margins would crop it to nothing."
   ]
  ],
  "code": [
   "src/tools/edit/crop.ts"
  ]
 },
 "fill-form": {
  "q": "Why does a fillable PDF stay fillable after you save it?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 142\" role=\"img\" aria-label=\"Form fields filled in; worked-out fields calculated; answers checked before saving.\" font-family=\"inherit\"><path d=\"M20 8 H128 L140 20 V134 H20 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M128 8 V20 H140\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"30\" y=\"34\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Name</text><rect x=\"68\" y=\"22\" width=\"62\" height=\"18\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><text x=\"72\" y=\"35\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">Sam Lee</text><text x=\"30\" y=\"60\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Hours</text><rect x=\"68\" y=\"48\" width=\"62\" height=\"18\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><text x=\"72\" y=\"61\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">7.5</text><text x=\"30\" y=\"86\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Rate</text><rect x=\"68\" y=\"74\" width=\"62\" height=\"18\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\".8\"/><text x=\"72\" y=\"87\" font-size=\"10\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">40</text><text x=\"30\" y=\"112\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Total</text><rect x=\"68\" y=\"100\" width=\"62\" height=\"18\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\"/><text x=\"72\" y=\"113\" font-size=\"10\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">300.00</text><text x=\"160\" y=\"40\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Worked out for you</text><text x=\"160\" y=\"56\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Total = Hours × Rate</text><text x=\"160\" y=\"86\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Checked before saving</text><text x=\"160\" y=\"102\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">needed, numbers, emails</text></svg>",
    "Answers go into the form fields, not on top of the page."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the fields → You answer → Work out &amp; check → Write into the form\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fields</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">You</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">answer</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Work out</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">&amp; check</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write into</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the form</text></svg>",
  "note": "Fields that apply only in some cases appear when they do.",
  "more": [
   [
    "Fields, not ink",
    "A fillable PDF has form fields: boxes the file knows by name. Your answers go into those fields, so the form stays fillable and others can read the answers."
   ],
   [
    "Worked out for you",
    "Fields with a formula, such as a total, are calculated from your answers. Fields meant only for some cases appear when they apply."
   ],
   [
    "Checked first",
    "Answers that are needed, numbers and emails are checked before saving, and anything missing is pointed out."
   ],
   [
    "Signature boxes",
    "A signature field is signed, not typed into: use Sign. A PDF with no fields at all can get them with Form Studio."
   ],
   [
    "On your device",
    "Your answers stay on your computer or phone."
   ]
  ],
  "run": [
   [
    "check",
    "Answers are checked before saving: needed ones, numbers and emails."
   ],
   [
    "file",
    "The form stays fillable after you save."
   ]
  ],
  "fail": [
   [
    "\"No fields to fill in\"",
    "Use Form Studio or Make a fillable form to add fields."
   ],
   [
    "\"Only signature fields\"",
    "Those are signed, not typed into: use Sign."
   ]
  ],
  "code": [
   "src/tools/edit/fill-form.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "compare": {
  "q": "How does a tool find what changed between two PDFs?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 122\" role=\"img\" aria-label=\"Text is compared word by word: changed words are marked.\" font-family=\"inherit\"><text x=\"18\" y=\"30\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"500\">Before</text><text x=\"74\" y=\"30\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">The fee is</text><rect x=\"147.0\" y=\"16\" width=\"27.799999999999997\" height=\"18\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\"/><text x=\"150.0\" y=\"30\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">$40</text><path d=\"M149.0 26 h22\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.4\"/><text x=\"179.8\" y=\"30\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">per month.</text><text x=\"18\" y=\"70\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"500\">After</text><text x=\"74\" y=\"70\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">The fee is</text><rect x=\"147.0\" y=\"56\" width=\"27.799999999999997\" height=\"18\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\"/><text x=\"150.0\" y=\"70\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">$45</text><text x=\"179.8\" y=\"70\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">per month.</text><text x=\"180\" y=\"112\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Word by word, not pixel by pixel</text></svg>",
    "Words, not pixels: moved text is not a change."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 124\" role=\"img\" aria-label=\"Pages are paired by their words, so an added page does not throw the rest off.\" font-family=\"inherit\"><text x=\"14\" y=\"34\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Before</text><text x=\"14\" y=\"102\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">After</text><path d=\"M54 12 H72.72 L78 17.28 V44 H54 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M72.72 12 V17.28 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M84 12 H102.72 L108 17.28 V44 H84 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M102.72 12 V17.28 H108\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M114 12 H132.72 L138 17.28 V44 H114 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M132.72 12 V17.28 H138\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M144 12 H162.72 L168 17.28 V44 H144 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M162.72 12 V17.28 H168\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M54 80 H72.72 L78 85.28 V112 H54 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M72.72 80 V85.28 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M84 80 H102.72 L108 85.28 V112 H84 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M102.72 80 V85.28 H108\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M114 80 H132.72 L138 85.28 V112 H114 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M132.72 80 V85.28 H138\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M144 80 H162.72 L168 85.28 V112 H144 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M162.72 80 V85.28 H168\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M174 80 H192.72 L198 85.28 V112 H174 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M192.72 80 V85.28 H198\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M66 46 L66 78\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\" stroke-dasharray=\"2 2\"/><path d=\"M96 46 L96 78\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\" stroke-dasharray=\"2 2\"/><path d=\"M126 46 L156 78\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\" stroke-dasharray=\"2 2\"/><path d=\"M156 46 L186 78\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\" stroke-dasharray=\"2 2\"/><text x=\"222\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">A page was added;</text><text x=\"222\" y=\"68\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">the others still</text><text x=\"222\" y=\"84\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">find their pair.</text></svg>",
    "Pages are paired, so an added page is found."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Pair the pages → Compare words → Mark the changes\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pair the</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Compare</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">words</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Mark the</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">changes</text></svg>",
  "note": "Scans have no words: run OCR on both first.",
  "more": [
   [
    "Words, not pixels",
    "PDFium reads the text of every page in both files. Comparing words means text that only moved, or changed font, is not counted as a change."
   ],
   [
    "Pairing the pages",
    "Pages are paired by how alike their words are, so a page added or removed in the middle does not make every later page look different."
   ],
   [
    "Finding the changes",
    "Within each pair, the shortest set of added and removed words is worked out (Myers' method, the one many code tools use), and those words are marked."
   ],
   [
    "Scans",
    "A scan has no words to compare. Run Make searchable (OCR) on both files first."
   ],
   [
    "On your device",
    "Both files are read on your computer or phone."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ],
   [
    "file",
    "Reads both files; neither is changed."
   ]
  ],
  "fail": [
   [
    "Every word marked changed",
    "One file is a scan with no text. Run OCR on both."
   ],
   [
    "\"Open the second PDF too\"",
    "Open both files, or compare with an earlier version from Time Machine."
   ]
  ],
  "code": [
   "src/tools/protect/compare.ts",
   "src/workspaces/inspect.ts",
   "src/inspect/diff.ts"
  ]
 },
 "office-to-pdf": {
  "q": "Why does this tool need Word or LibreOffice?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 122\" role=\"img\" aria-label=\"Your own Word or LibreOffice makes the PDF, offline, on your PC.\" font-family=\"inherit\"><path d=\"M22 14 H68 L80 26 V90 H22 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M68 14 V26 H80\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"51\" y=\"60\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">DOCX</text><text x=\"51\" y=\"112\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">your file</text><path d=\"M90 52 L116 52 M110.7 54.9 L116 52 L110.7 49.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"124\" y=\"22\" width=\"104\" height=\"60\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"176\" y=\"46\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Word or</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">LibreOffice</text><text x=\"176\" y=\"112\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">already on your PC</text><path d=\"M236 52 L262 52 M256.7 54.9 L262 52 L256.7 49.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M272 14 H318 L330 26 V90 H272 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M318 14 V26 H330\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"301\" y=\"60\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><text x=\"301\" y=\"112\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">opens here</text></svg>",
    "The program that made the file draws it best."
   ],
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 126\" role=\"img\" aria-label=\"Links to things outside the file are cut first, so converting fetches nothing.\" font-family=\"inherit\"><path d=\"M30 14 H82 L94 26 V98 H30 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M82 14 V26 H94\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M40 30 h44.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 37 h44.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M40 44 h26.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"150\" y=\"32\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">template on a server</text><path d=\"M146 28 h130\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"150\" y=\"56\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">linked picture</text><path d=\"M146 52 h93\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"150\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">linked file</text><path d=\"M146 76 h75\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"62\" y=\"116\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">before converting</text><text x=\"210\" y=\"116\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">links cut: nothing fetched</text></svg>",
    "Outside links are cut first: nothing is fetched."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Cut outside links → Office makes the PDF → Open it here\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Cut outside</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">links</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Office makes</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the PDF</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">it here</text></svg>",
  "note": "Windows app only. Word, PowerPoint, Excel, RTF and more.",
  "more": [
   [
    "The best renderer is the original",
    "Word and PowerPoint files have their own layout rules. The program that made the file draws it most faithfully, so PDFBrick asks Microsoft Office or LibreOffice on your PC to make the PDF."
   ],
   [
    "Nothing fetched",
    "Some files link to things elsewhere: a template on a server, a linked picture, a linked file. PDFBrick cuts those links first, so converting reaches out to nothing."
   ],
   [
    "Many formats",
    "Word, PowerPoint and Excel files (old and new), OpenDocument, RTF, text and CSV."
   ],
   [
    "On your PC",
    "This needs the PDFBrick Windows app and Office or LibreOffice installed. Both run offline; nothing is uploaded."
   ]
  ],
  "run": [
   [
    "bg",
    "Office or LibreOffice works in the background, offline."
   ],
   [
    "file",
    "The PDF opens in a new tab. Your file is not changed."
   ]
  ],
  "fail": [
   [
    "\"Was not converted\"",
    "Microsoft Office or LibreOffice must be installed on the PC."
   ],
   [
    "Not on the website",
    "It needs the PDFBrick Windows app, which uses Office on your PC."
   ]
  ],
  "code": [
   "src/tools/convert/office-to-pdf.ts"
  ]
 }
};
