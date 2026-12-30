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
    "They already have text. Untick \"Skip pages that already have text\" to read them anyway."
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
    "A JPEG goes into the PDF exactly as it is, not compressed again. A PNG does too. Other kinds (iPhone HEIC, WebP, TIFF, camera RAW and more) are opened first and stored as JPEG; an animated picture gives its first frame."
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
    "Everything runs on your computer or phone, iPhone HEIC photos too."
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
    "Too large",
    "A photo of more than 120 million pixels is not opened."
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
  "q": "Who draws the PDF: Office or PDFBrick?",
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
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Cut outside links → Office or PDFBrick draws it → Open it here\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Cut outside</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">links</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Office or</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFBrick draws it</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">it here</text></svg>",
  "note": "Office first, when it is on the PC. Without it, PDFBrick lays out Word, PowerPoint and Excel itself.",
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
    "Without Office",
    "With no Office or LibreOffice on the PC, and in the web and phone apps, PDFBrick lays out .docx, .pptx, .xlsx and .csv files itself, with the same engines as Write, Slides and Sheets. It says so, since the layout can differ a little. Older formats (.doc, .ppt, .xls, OpenDocument, RTF) still need Office or LibreOffice."
   ],
   [
    "On your device",
    "Office, LibreOffice and PDFBrick all run offline; nothing is uploaded."
   ]
  ],
  "run": [
   [
    "bg",
    "Office works in the background, offline. Without it, PDFBrick lays the file out."
   ],
   [
    "file",
    "The PDF opens in a new tab. Your file is not changed."
   ]
  ],
  "fail": [
   [
    "\"Was not converted\"",
    "The file is damaged, has a password, or is older than Office 97. Open it in Office and save it again."
   ],
   [
    "Looks a little different",
    "PDFBrick laid it out. Office or LibreOffice gives an exact match."
   ]
  ],
  "code": [
   "src/tools/convert/office-to-pdf.ts",
   "src/office/own-pdf.ts"
  ]
 },
 "extract-pages": {
  "q": "How do you take a few pages out without spoiling them?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"your file → a new file\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M102 16 H120.72 L126 21.28 V47.2 H102 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M120.72 16 V21.28 H126\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M107 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"114.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M132 16 H150.72 L156 21.28 V47.2 H132 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M150.72 16 V21.28 H156\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M137 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"144.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><path d=\"M164 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><text x=\"84.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">your file</text><text x=\"241.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a new file</text></svg>",
    "The pages are copied whole into a new file."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick pages → Copy them → Open the new file\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Copy</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open the</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">new file</text></svg>",
  "note": "Your file keeps every page.",
  "more": [
   [
    "Copied, not redrawn",
    "Each page you pick is copied into a new file with its fonts and pictures, so text stays text and quality is exact."
   ],
   [
    "Your file is untouched",
    "The new file opens in its own tab; the one you started from keeps all its pages."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "bg",
    "Quick: pages are copied, not redrawn."
   ]
  ],
  "fail": [
   [
    "\"Page does not exist\"",
    "Check the page numbers in the Pages box."
   ]
  ],
  "code": [
   "src/tools/organize/extract-pages.ts"
  ]
 },
 "reverse": {
  "q": "Why would you flip the order of every page?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"scanned last page first → right order\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M102 16 H120.72 L126 21.28 V47.2 H102 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M120.72 16 V21.28 H126\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M107 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"114.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M134 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M274 16 H292.72 L298 21.28 V47.2 H274 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M292.72 16 V21.28 H298\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M279 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"286.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M304 16 H322.72 L328 21.28 V47.2 H304 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M322.72 16 V21.28 H328\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M309 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M309 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M309 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"316.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><text x=\"69.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">scanned last page first</text><text x=\"271.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">right order</text></svg>",
    "The last page becomes the first."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the order → Turn it around → Done\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">order</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Turn it</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">around</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Done</text></svg>",
  "note": "Handy when a stack was scanned upside down.",
  "more": [
   [
    "Only the order changes",
    "Pages are not redrawn: the list of pages is turned around. Bookmarks still open their own pages."
   ]
  ],
  "run": [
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
    "\"One page\"",
    "A single page has no order to reverse."
   ]
  ],
  "code": [
   "src/tools/organize/reverse.ts",
   "src/core/ops.ts"
  ]
 },
 "organize": {
  "q": "How do you rearrange pages by hand?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"drag a page → new order\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M102 16 H120.72 L126 21.28 V47.2 H102 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M120.72 16 V21.28 H126\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M107 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"114.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M134 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M274 16 H292.72 L298 21.28 V47.2 H274 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M292.72 16 V21.28 H298\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M279 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"286.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M304 16 H322.72 L328 21.28 V47.2 H304 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M322.72 16 V21.28 H328\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M309 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M309 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M309 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"316.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><text x=\"69.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">drag a page</text><text x=\"271.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">new order</text></svg>",
    "Drag thumbnails; select several with Ctrl or Shift."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"See thumbnails → Drag to reorder → Rotate or remove\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">See</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">thumbnails</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Drag to</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reorder</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Rotate or</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">remove</text></svg>",
  "more": [
   [
    "Thumbnails",
    "PDFium draws a small picture of every page. Drag them into the order you want; Ctrl or Shift picks several to rotate or remove together."
   ],
   [
    "Nothing is redrawn",
    "Only the order of the page list changes, so quality stays exact."
   ]
  ],
  "run": [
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
    "\"Must use every page once\"",
    "The new order lost or doubled a page. Undo and drag again."
   ]
  ],
  "code": [
   "src/tools/organize/organize.ts",
   "src/core/ops.ts"
  ]
 },
 "remove-blank": {
  "q": "How does a tool know a page is blank?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"under 0.3% ink, no text → blank ones gone\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M45 20 L63 43.2 M63 20 L45 43.2\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M102 16 H120.72 L126 21.28 V47.2 H102 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M120.72 16 V21.28 H126\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M107 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M105 20 L123 43.2 M123 20 L105 43.2\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><text x=\"114.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M132 16 H150.72 L156 21.28 V47.2 H132 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M150.72 16 V21.28 H156\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M137 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"144.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><path d=\"M164 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M274 16 H292.72 L298 21.28 V47.2 H274 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M292.72 16 V21.28 H298\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M279 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"286.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><text x=\"84.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">under 0.3% ink, no text</text><text x=\"256.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">blank ones gone</text></svg>",
    "Almost no ink and no text: blank."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium draws pages → Count the ink → Any text? Keep it → Remove the rest\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">draws pages</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Count</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the ink</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Any text?</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Keep it</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Remove</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the rest</text></svg>",
  "note": "A title page has little ink, but its text keeps it.",
  "more": [
   [
    "Counting ink",
    "PDFium draws each page small and PDFBrick counts how many dots are dark. Under your setting (0.3% by default) the page may be blank."
   ],
   [
    "Text keeps a page",
    "A page with any text is kept, even with very little ink, so a chapter title or a signature page is never lost."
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
    "\"Every page looks blank\"",
    "Nothing was removed. Lower the ink setting."
   ],
   [
    "A blank page stayed",
    "Scanner noise counts as ink. Keep \"Ignore light scanner noise\" ticked, or raise the setting."
   ]
  ],
  "code": [
   "src/tools/organize/remove-blank.ts"
  ]
 },
 "n-up": {
  "q": "How do several pages fit on one sheet of paper?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 144\" role=\"img\" aria-label=\": 1, 2, 3, 4\" font-family=\"inherit\"><rect x=\"30\" y=\"12\" width=\"150\" height=\"106\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\"/><rect x=\"34\" y=\"16\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"67.5\" y=\"42.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><rect x=\"109\" y=\"16\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"142.5\" y=\"42.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><rect x=\"34\" y=\"69\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"67.5\" y=\"95.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><rect x=\"109\" y=\"69\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"142.5\" y=\"95.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">4</text></svg>",
    "Each page shrinks to fit its cell."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick 2 to 16 → Shrink each page → Place in a grid → New file\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">2 to 16</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Shrink</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">each page</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Place in</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a grid</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">New</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">file</text></svg>",
  "note": "Links still work, even across sheets.",
  "more": [
   [
    "Placed, not printed",
    "Each page is shrunk and placed in its cell as it shows on screen, so text stays sharp text."
   ],
   [
    "Order",
    "Across then down, or down then across, with an optional thin border round each page."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "bg",
    "Each page is placed as it shows: turned, cropped, with form answers."
   ]
  ],
  "fail": [
   [
    "Text too small",
    "Fewer pages per sheet, or larger paper such as A3."
   ]
  ],
  "code": [
   "src/tools/organize/n-up.ts",
   "src/core/place.ts"
  ]
 },
 "split-bookmarks": {
  "q": "Can a PDF split itself into chapters?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"bookmarks mark the starts → one file per chapter\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M102 16 H120.72 L126 21.28 V47.2 H102 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M120.72 16 V21.28 H126\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M107 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"114.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M132 16 H150.72 L156 21.28 V47.2 H132 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M150.72 16 V21.28 H156\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M137 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"144.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><path d=\"M164 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1-2</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3-5</text><path d=\"M230 16 v10 l3 -2.5 l3 2.5 v-10 z\" fill=\"var(--accent,#A6321F)\"/><text x=\"84.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">bookmarks mark the starts</text><text x=\"241.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">one file per chapter</text></svg>",
    "Each bookmark starts a new file."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read bookmarks → Pick a level → Cut at each one → Save one zip\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">bookmarks</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick a</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">level</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Cut at</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">each one</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">one zip</text></svg>",
  "note": "Each part keeps its own bookmarks.",
  "more": [
   [
    "Chapters from bookmarks",
    "Top-level bookmarks usually mark chapters; choose a deeper level for sections. Each part runs from one bookmark to the next."
   ],
   [
    "Bookmarks come too",
    "The bookmarks inside each part point at its own pages."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"No bookmarks\"",
    "Add some with Edit bookmarks, or use Split PDF."
   ],
   [
    "Some bookmarks skipped",
    "They open a link or an action, not a page."
   ]
  ],
  "code": [
   "src/tools/organize/split-bookmarks.ts"
  ]
 },
 "print-files": {
  "q": "How do you print many PDFs in one go?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"3 PDFs → Print Studio → one job\" font-family=\"inherit\"><path d=\"M28 8 H67.0 L78 19.0 V72 H28 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M67.0 8 V19.0 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M23 11 H62.0 L73 22.0 V75 H23 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M62.0 11 V22.0 H73\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">3 PDFs</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"50\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Print Studio</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M300 8 H339.0 L350 19.0 V72 H300 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M339.0 8 V19.0 H350\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M295 11 H334.0 L345 22.0 V75 H295 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M334.0 11 V22.0 H345\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">one job</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">in the order picked</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">one set of settings</text></svg>",
    "One job, one set of settings, one check."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick files → Join in order → Print Studio\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">files</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Join in</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">order</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Print</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Studio</text></svg>",
  "more": [
   [
    "One job",
    "The PDFs go to Print Studio together, so one set of settings and one estimate cover them all. A file that does not open is named and left out."
   ]
  ],
  "run": [
   [
    "bg",
    "The files are joined into one print job, in the order picked."
   ]
  ],
  "fail": [
   [
    "A file left out",
    "It could not be read as a PDF. Try Repair PDF on it."
   ],
   [
    "\"Print Studio is already open\"",
    "Close it first, then print these files."
   ]
  ],
  "code": [
   "src/tools/organize/print-files.ts"
  ]
 },
 "booklet": {
  "q": "How do you print pages so they fold into a booklet?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 144\" role=\"img\" aria-label=\"sheet 1, front: 8, 1\" font-family=\"inherit\"><rect x=\"30\" y=\"12\" width=\"150\" height=\"106\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\"/><rect x=\"34\" y=\"16\" width=\"67\" height=\"98\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"67.5\" y=\"69.0\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">8</text><rect x=\"109\" y=\"16\" width=\"67\" height=\"98\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"142.5\" y=\"69.0\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"105.0\" y=\"134\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">sheet 1, front</text><text x=\"204\" y=\"44\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Folding order</text><text x=\"204\" y=\"61\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">The outer sheet holds the</text><text x=\"204\" y=\"78\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">first and last pages; print</text><text x=\"204\" y=\"95\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">both sides, fold in half.</text></svg>",
    "Pages go in folding order, two per side."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pages in fold order → Two per side → Print both sides → Fold in the middle\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pages in</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fold order</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Two per</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">side</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Print both</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">sides</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Fold in</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the middle</text></svg>",
  "note": "Flip on the short edge when printing.",
  "more": [
   [
    "Folding order",
    "A booklet is sheets folded in the middle. The outer sheet carries the first and last pages, the next sheet the second and second-to-last, and so on; PDFBrick places every page where the fold puts it."
   ],
   [
    "Paper",
    "A4, Letter, Legal, or A3 to make A4 pages. Form answers are printed in; bookmarks open the side a page went to."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "Pages in the wrong order",
    "Print on both sides, flipping on the short edge."
   ]
  ],
  "code": [
   "src/tools/organize/booklet.ts",
   "src/core/pages-more.ts"
  ]
 },
 "scale-pages": {
  "q": "How do mixed page sizes print on one paper size?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"mixed sizes → all A4\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">Letter</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">A5</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">Legal</text><path d=\"M104 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">A4</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">A4</text><path d=\"M274 16 H292.72 L298 21.28 V47.2 H274 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M292.72 16 V21.28 H298\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M279 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"286.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">A4</text><text x=\"54.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">mixed sizes</text><text x=\"256.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">all A4</text></svg>",
    "Every page scaled to fit, centred."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick the paper → Scale each page → Centre it\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">paper</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Scale each</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Centre</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">it</text></svg>",
  "note": "Turned to match each page.",
  "more": [
   [
    "Kept in proportion",
    "Each page is scaled to the paper you pick, never stretched, and centred, with the margin you set. Landscape pages get landscape paper."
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
    "White bands",
    "A page of another shape keeps its proportions; the rest is margin."
   ]
  ],
  "code": [
   "src/tools/organize/scale-pages.ts",
   "src/core/pages-more.ts"
  ]
 },
 "add-blank": {
  "q": "Why add empty pages?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"single-sided → a blank after each\" font-family=\"inherit\"><path d=\"M12 16 H26.82 L31 20.18 V40.7 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M26.82 16 V20.18 H31\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"21.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M37 16 H51.82 L56 20.18 V40.7 H37 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M51.82 16 V20.18 H56\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M42 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M42 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M42 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"46.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M62 16 H76.82 L81 20.18 V40.7 H62 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M76.82 16 V20.18 H81\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M67 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M67 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M67 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"71.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M89 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H228.82 L233 20.18 V40.7 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M228.82 16 V20.18 H233\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"223.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M239 16 H253.82 L258 20.18 V40.7 H239 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M253.82 16 V20.18 H258\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"248.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\"></text><path d=\"M264 16 H278.82 L283 20.18 V40.7 H264 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M278.82 16 V20.18 H283\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M269 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M269 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M269 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"273.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M289 16 H303.82 L308 20.18 V40.7 H289 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M303.82 16 V20.18 H308\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"298.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\"></text><path d=\"M314 16 H328.82 L333 20.18 V40.7 H314 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M328.82 16 V20.18 H333\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M319 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M319 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M319 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"323.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M339 16 H353.82 L358 20.18 V40.7 H339 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M353.82 16 V20.18 H358\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"348.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\"></text><text x=\"46.5\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">single-sided</text><text x=\"286.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a blank after each</text></svg>",
    "Print single-sided pages on both sides."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick where → Add blanks → Done\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">where</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">blanks</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Done</text></svg>",
  "note": "At the start, the end, or after every page.",
  "more": [
   [
    "Where they go",
    "One at the start, one at the end, or one after every page, so a two-sided printer leaves each back empty."
   ]
  ],
  "run": [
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
    "Blank is the wrong size",
    "Each blank matches the page beside it."
   ]
  ],
  "code": [
   "src/tools/organize/add-blank.ts",
   "src/core/pages-more.ts"
  ]
 },
 "collate": {
  "q": "How do two scans of one stack become one file?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"fronts, then backs → in page order\" font-family=\"inherit\"><path d=\"M12 16 H26.82 L31 20.18 V40.7 H12 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M26.82 16 V20.18 H31\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M17 25 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h5.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"21.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M37 16 H51.82 L56 20.18 V40.7 H37 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M51.82 16 V20.18 H56\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M42 25 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M42 31 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M42 37 h5.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"46.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M62 16 H76.82 L81 20.18 V40.7 H62 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M76.82 16 V20.18 H81\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M67 25 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M67 31 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M67 37 h5.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"71.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><path d=\"M87 16 H101.82 L106 20.18 V40.7 H87 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M101.82 16 V20.18 H106\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M92 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M92 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M92 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"96.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">6</text><path d=\"M112 16 H126.82 L131 20.18 V40.7 H112 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M126.82 16 V20.18 H131\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M117 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M117 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M117 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"121.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M137 16 H151.82 L156 20.18 V40.7 H137 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M151.82 16 V20.18 H156\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M142 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M142 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M142 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"146.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M164 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H228.82 L233 20.18 V40.7 H214 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M228.82 16 V20.18 H233\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M219 25 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h5.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"223.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M239 16 H253.82 L258 20.18 V40.7 H239 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M253.82 16 V20.18 H258\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M244 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M244 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M244 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"248.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M264 16 H278.82 L283 20.18 V40.7 H264 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M278.82 16 V20.18 H283\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M269 25 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M269 31 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M269 37 h5.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"273.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M289 16 H303.82 L308 20.18 V40.7 H289 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M303.82 16 V20.18 H308\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M294 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M294 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M294 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"298.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><path d=\"M314 16 H328.82 L333 20.18 V40.7 H314 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M328.82 16 V20.18 H333\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M319 25 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M319 31 h9.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M319 37 h5.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"323.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">5</text><path d=\"M339 16 H353.82 L358 20.18 V40.7 H339 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M353.82 16 V20.18 H358\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M344 25 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M344 31 h9.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M344 37 h5.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"348.5\" y=\"53.7\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">6</text><text x=\"84.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fronts, then backs</text><text x=\"286.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">in page order</text></svg>",
    "Fronts and backs are interleaved."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick fronts → Pick backs → Interleave → New file\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fronts</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">backs</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Interleave</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">New</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">file</text></svg>",
  "note": "Backs scanned last page first? Ticked by default.",
  "more": [
   [
    "One stack, two scans",
    "A scanner without two-sided scanning reads all the fronts, then all the backs. PDFBrick puts them back in page order: front 1, back 1, front 2, back 2."
   ],
   [
    "Turned-over stack",
    "Turning the stack over makes the backs come last page first; that is the default and is undone for you."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"The same file twice\"",
    "Pick the fronts scan, then the backs scan."
   ],
   [
    "Pages out of order",
    "Untick \"scanned last page first\" if the backs went in first page first."
   ]
  ],
  "code": [
   "src/tools/organize/collate.ts",
   "src/core/pages-more.ts"
  ]
 },
 "divide-pages": {
  "q": "How does one scanned spread become two pages?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"book spreads → one page each\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1|2</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3|4</text><path d=\"M74 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M274 16 H292.72 L298 21.28 V47.2 H274 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M292.72 16 V21.28 H298\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M279 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"286.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M304 16 H322.72 L328 21.28 V47.2 H304 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M322.72 16 V21.28 H328\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M309 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M309 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M309 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"316.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">4</text><text x=\"39.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">book spreads</text><text x=\"271.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">one page each</text></svg>",
    "Each page is cut into halves or quarters."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick the cut → Cut each page → Done\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">cut</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Cut each</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Done</text></svg>",
  "more": [
   [
    "Halves or quarters",
    "Left and right (book spreads), top and bottom, or four quarters. Each piece becomes its own page, in reading order."
   ],
   [
    "Nothing redrawn",
    "Each piece shows part of the original page, so text stays text."
   ]
  ],
  "run": [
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
    "Cut in the wrong place",
    "The cut is in the exact middle. Crop first if the spread is off-centre."
   ]
  ],
  "code": [
   "src/tools/organize/divide-pages.ts",
   "src/core/pages-more.ts"
  ]
 },
 "one-page": {
  "q": "Can a whole PDF become one long page?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 178\" role=\"img\" aria-label=\"one long page: 1, 2, 3\" font-family=\"inherit\"><rect x=\"30\" y=\"12\" width=\"150\" height=\"140\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\"/><rect x=\"34\" y=\"16\" width=\"142\" height=\"39\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"105.0\" y=\"39.33333333333333\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><rect x=\"34\" y=\"63\" width=\"142\" height=\"39\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"105.0\" y=\"86.0\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><rect x=\"34\" y=\"109\" width=\"142\" height=\"39\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"0\"/><text x=\"105.0\" y=\"132.66666666666666\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"105.0\" y=\"168\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">one long page</text><text x=\"204\" y=\"44\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Up to 508 cm</text><text x=\"204\" y=\"61\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">The longest a PDF page can</text><text x=\"204\" y=\"78\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">be; more pages are made</text><text x=\"204\" y=\"95\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">smaller to fit.</text></svg>",
    "Every page one under the other."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Stack the pages → Fit 508 cm → New file\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Stack the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Fit 508 cm</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">New</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">file</text></svg>",
  "note": "Good for web pages saved as PDF, read by scrolling.",
  "more": [
   [
    "The 508 cm limit",
    "The PDF format allows a page up to 200 inches (508 cm). Beyond that, PDFBrick scales the pages down and tells you the percentage."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "Pages came out small",
    "A PDF page can be at most 508 cm long, so many pages are shrunk to fit. The message says by how much."
   ]
  ],
  "code": [
   "src/tools/organize/one-page.ts",
   "src/core/pages-more.ts"
  ]
 },
 "remove-duplicates": {
  "q": "How does a tool spot a page scanned twice?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"same text, same look → repeat removed\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M75 20 L93 43.2 M93 20 L75 43.2\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.8\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M102 16 H120.72 L126 21.28 V47.2 H102 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M120.72 16 V21.28 H126\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M107 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"114.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M134 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M274 16 H292.72 L298 21.28 V47.2 H274 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M292.72 16 V21.28 H298\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M279 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M279 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"286.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><text x=\"69.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">same text, same look</text><text x=\"256.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">repeat removed</text></svg>",
    "A page matching an earlier one in text and look goes."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Fingerprint each page → Find repeats → Remove them\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Fingerprint</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">each page</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">repeats</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Remove</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text></svg>",
  "note": "The first copy always stays.",
  "more": [
   [
    "A fingerprint per page",
    "Each page gets a fingerprint: its text, and a tiny 16 × 16 grey picture of it. A later page whose text and picture both match an earlier one is a repeat and is removed."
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
    "\"No repeated pages\"",
    "Two scans of one page differ slightly; only near-identical pages count."
   ]
  ],
  "code": [
   "src/tools/organize/remove-duplicates.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "poster": {
  "q": "How does one page print across several sheets?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 144\" role=\"img\" aria-label=\"one page, 2 × 2 sheets: 1, 2, 3, 4\" font-family=\"inherit\"><rect x=\"30\" y=\"12\" width=\"150\" height=\"106\" rx=\"3\" fill=\"var(--surface,#fff)\" stroke=\"var(--muted,#636366)\" stroke-width=\"1\"/><rect x=\"34\" y=\"16\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"3 2\"/><text x=\"67.5\" y=\"42.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><rect x=\"109\" y=\"16\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"3 2\"/><text x=\"142.5\" y=\"42.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><rect x=\"34\" y=\"69\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"3 2\"/><text x=\"67.5\" y=\"95.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><rect x=\"109\" y=\"69\" width=\"67\" height=\"45\" rx=\"2\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\".8\" stroke-dasharray=\"3 2\"/><text x=\"142.5\" y=\"95.5\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"105.0\" y=\"134\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">one page, 2 × 2 sheets</text><text x=\"204\" y=\"44\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"600\">Overlap to tape</text><text x=\"204\" y=\"61\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Sheets overlap a little so</text><text x=\"204\" y=\"78\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">you trim one edge and tape</text><text x=\"204\" y=\"95\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">them together.</text></svg>",
    "One page enlarged across a grid of sheets."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick a page → Sheets across → Enlarge &amp; slice → Trim &amp; tape\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick a</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Sheets</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">across</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Enlarge &amp;</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">slice</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Trim &amp;</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">tape</text></svg>",
  "note": "At most 400 sheets.",
  "more": [
   [
    "Enlarged and sliced",
    "The page is enlarged so its width spans the sheets across you choose; as many rows go down as its height needs. Neighbouring sheets overlap a little for taping."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"At most 400 sheets\"",
    "Use fewer sheets across: a tall page needs many sheets down."
   ]
  ],
  "code": [
   "src/tools/organize/poster.ts",
   "src/core/pages-more.ts"
  ]
 },
 "annotate": {
  "q": "What is the difference between a comment and the page?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 176\" role=\"img\" aria-label=\"note, \" font-family=\"inherit\"><path d=\"M40 10 H138 L150 22 V150 H40 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M138 10 V22 H150\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M56 44 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 53 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 62 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 71 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 80 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 89 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 98 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 107 h46.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"102\" y=\"14\" width=\"36\" height=\"18\" rx=\"3\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" transform=\"rotate(-6 120.0 23)\"/><text x=\"120.0\" y=\"27\" font-size=\"9\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\" transform=\"rotate(-6 120.0 23)\">note</text><text x=\"95.0\" y=\"80.0\" font-size=\"8\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"600\"></text><text x=\"176\" y=\"44\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Comments sit on top</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">highlight, pen, notes,</text><text x=\"176\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">stamps and text</text><text x=\"176\" y=\"98\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">keep editable or flatten</text></svg>",
    "Marks sit on top of the page until you flatten them."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick a tool → Mark the page → Keep or flatten\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick a</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">tool</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Mark the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Keep or</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">flatten</text></svg>",
  "note": "Keys: H highlight, D pen, N note, S stamp, T text.",
  "more": [
   [
    "On top, or part of the page",
    "A comment sits on top of the page and can be moved or deleted. Flattening draws it into the page, so every reader shows it the same way."
   ]
  ],
  "run": [
   [
    "file",
    "Marks stay editable in PDFBrick, or flatten them into the page."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "Marks disappeared elsewhere",
    "Flatten them: some readers hide comments that are not part of the page."
   ]
  ],
  "code": [
   "src/tools/edit/annotate.ts"
  ]
 },
 "make-fillable": {
  "q": "How does a printed form become fillable?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Found in the text: Name: ________ text field; Date: ________ text field; ☐ Yes  ☐ No tick boxes\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Found in the text</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Name: ________</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">text field</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Date: ________</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">text field</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">☐ Yes  ☐ No</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">tick boxes</text></svg>",
    "Blank lines become fields; boxes become tick boxes."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Find ____ and ☐ → Add fields\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find ____</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">and ☐</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fields</text></svg>",
  "note": "Form Studio can move, add and give rules to fields.",
  "more": [
   [
    "Reading the form",
    "PDFium reads the text and where it sits. Runs of underscores become text fields, and ☐ or [ ] become tick boxes."
   ],
   [
    "Then fill it",
    "Fill in a form types into them, or Form Studio adjusts them."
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
    "\"No blank lines found\"",
    "A scanned form has no text yet: run Make searchable (OCR) first."
   ]
  ],
  "code": [
   "src/tools/edit/make-fillable.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "stamp": {
  "q": "What does a rubber stamp in a PDF look like inside?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 176\" role=\"img\" aria-label=\"APPROVED, 2026-12-02\" font-family=\"inherit\"><path d=\"M40 10 H138 L150 22 V150 H40 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M138 10 V22 H150\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M56 44 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 53 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 62 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 71 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 80 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 89 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 98 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 107 h46.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"78\" y=\"14\" width=\"60\" height=\"18\" rx=\"3\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" transform=\"rotate(-6 108.0 23)\"/><text x=\"108.0\" y=\"27\" font-size=\"9\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\" transform=\"rotate(-6 108.0 23)\">APPROVED</text><text x=\"138\" y=\"140\" font-size=\"8\" fill=\"var(--accent,#A6321F)\" text-anchor=\"end\" font-weight=\"600\">2026-12-02</text><text x=\"176\" y=\"44\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Drawn into the page</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">a word, the date,</text><text x=\"176\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">a name or reference</text></svg>",
    "The stamp is drawn into the page itself."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick the word → Add date or name → Pick the spot → Stamp the pages\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">word</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add date</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or name</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">spot</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Stamp</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the pages</text></svg>",
  "note": "Approved, Paid, Draft, or your own words.",
  "more": [
   [
    "Part of the page",
    "The stamp is drawn into the page, in its colour, so every reader shows it and it cannot be dragged off. Undo removes it."
   ]
  ],
  "run": [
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
    "\"Write the words first\"",
    "Choose a stamp, or type your own words."
   ]
  ],
  "code": [
   "src/tools/edit/stamp.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "header-footer": {
  "q": "How do running headers get onto every page?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 176\" role=\"img\" aria-label=\"Report, 2026-12-02, report.pdf, Page 2 of 9\" font-family=\"inherit\"><path d=\"M40 10 H138 L150 22 V150 H40 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M138 10 V22 H150\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M56 44 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 53 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 62 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 71 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 80 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 89 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 98 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 107 h46.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"52\" y=\"26\" font-size=\"8\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Report</text><text x=\"138\" y=\"26\" font-size=\"8\" fill=\"var(--accent,#A6321F)\" text-anchor=\"end\" font-weight=\"600\">2026-12-02</text><text x=\"52\" y=\"140\" font-size=\"8\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">report.pdf</text><text x=\"138\" y=\"140\" font-size=\"8\" fill=\"var(--accent,#A6321F)\" text-anchor=\"end\" font-weight=\"600\">Page 2 of 9</text><text x=\"176\" y=\"44\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Six places</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">left, centre, right,</text><text x=\"176\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">top and bottom; {page},</text><text x=\"176\" y=\"98\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">{pages}, {date}, {file}</text></svg>",
    "Text in up to six places, filled in per page."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Type the text → Fill in {page}… → Write on each page\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Type the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">text</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Fill in</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">{page}…</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write on</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">each page</text></svg>",
  "note": "Any language works.",
  "more": [
   [
    "Filled in per page",
    "{page}, {pages}, {date} and {file} become the page number, the page count, today's date and the file name on each page."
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
    "\"Type at least one\"",
    "All six boxes were empty."
   ],
   [
    "Covers the text",
    "Raise the distance from the edge, or use smaller text."
   ]
  ],
  "code": [
   "src/tools/edit/header-footer.ts"
  ]
 },
 "page-labels": {
  "q": "Why does a PDF reader show \"iv\" instead of \"4\"?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 96\" role=\"img\" aria-label=\"front, then main section → or with a prefix\" font-family=\"inherit\"><path d=\"M12 16 H30.72 L36 21.28 V47.2 H12 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M30.72 16 V21.28 H36\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M17 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M17 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"24.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">i</text><path d=\"M42 16 H60.72 L66 21.28 V47.2 H42 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M60.72 16 V21.28 H66\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M47 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M47 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"54.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">ii</text><path d=\"M72 16 H90.72 L96 21.28 V47.2 H72 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M90.72 16 V21.28 H96\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M77 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M77 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"84.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">1</text><path d=\"M102 16 H120.72 L126 21.28 V47.2 H102 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M120.72 16 V21.28 H126\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M107 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M107 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"114.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">2</text><path d=\"M132 16 H150.72 L156 21.28 V47.2 H132 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M150.72 16 V21.28 H156\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M137 25 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 31 h14.0\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M137 37 h8.4\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"144.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">3</text><path d=\"M164 32 L204 32 M198.7 34.9 L204 32 L198.7 29.1\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M214 16 H232.72 L238 21.28 V47.2 H214 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M232.72 16 V21.28 H238\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M219 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M219 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"226.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">A-1</text><path d=\"M244 16 H262.72 L268 21.28 V47.2 H244 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M262.72 16 V21.28 H268\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M249 25 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 31 h14.0\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M249 37 h8.4\" stroke=\"var(--muted,#636366)\" stroke-width=\"2\" stroke-linecap=\"round\"/><text x=\"256.0\" y=\"60.2\" font-size=\"10\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">A-2</text><text x=\"84.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">front, then main section</text><text x=\"241.0\" y=\"86\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or with a prefix</text></svg>",
    "Labels are the page numbers readers show."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Front section → Main section → Write the labels\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Front</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">section</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Main</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">section</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write the</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">labels</text></svg>",
  "note": "Nothing is printed on the pages.",
  "more": [
   [
    "Labels, not ink",
    "Page labels are names readers show for pages, such as i, ii, iii for the front matter and 1, 2, 3 after it. Nothing is drawn on the page."
   ]
  ],
  "run": [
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
    "Numbers still show 1, 2, 3",
    "Some readers ignore labels. Add page numbers to print them on the page."
   ]
  ],
  "code": [
   "src/tools/edit/page-labels.ts",
   "src/core/pages-more.ts"
  ]
 },
 "toc": {
  "q": "How can a tool write a contents page by itself?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Headings found: 1  Introduction page 2;    1.1  Scope page 3; 2  Results page 7\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Headings found</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">1  Introduction</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">page 2</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">   1.1  Scope</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">page 3</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">2  Results</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">page 7</text></svg>",
    "Headings are lines in larger text than the body."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Find big lines → Write contents → Link each line\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find big</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">lines</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">contents</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Link each</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">line</text></svg>",
  "note": "Click an entry to go to its page.",
  "more": [
   [
    "Headings by size",
    "Lines in text clearly larger than the body are headings; the largest are main headings. Up to three levels."
   ],
   [
    "Linked",
    "The contents page goes at the start, and each line opens its page. Running it again replaces the old contents."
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
    "\"No headings found\"",
    "All text is one size, or it is a scan: run OCR first."
   ]
  ],
  "code": [
   "src/tools/edit/toc.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "auto-crop": {
  "q": "Can a tool find where the printing ends?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 176\" role=\"img\" aria-label=\"\" font-family=\"inherit\"><path d=\"M40 10 H138 L150 22 V150 H40 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M138 10 V22 H150\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M56 44 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 53 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 62 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 71 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 80 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 89 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 98 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 107 h46.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"176\" y=\"44\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Ink sets the box</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">PDFium draws each page;</text><text x=\"176\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">the crop goes round</text><text x=\"176\" y=\"98\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">the ink, plus room</text></svg>",
    "The crop box goes round the ink, plus a little room."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium draws page → Find the ink → Crop round it\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">draws page</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">ink</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Crop</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">round it</text></svg>",
  "note": "Margins are hidden, not deleted.",
  "more": [
   [
    "Hidden, not deleted",
    "Only the crop box changes, so Undo or Crop PDF gives the margins back. To remove content for good, use Redact."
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
    "\"No white margins\"",
    "The printing already reaches the edges."
   ]
  ],
  "code": [
   "src/tools/edit/auto-crop.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "bookmarks": {
  "q": "What is a bookmark inside a PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Bookmarks: Introduction page 1;   Background page 2; Method page 4\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Bookmarks</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Introduction</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">page 1</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">  Background</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">page 2</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Method</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">page 4</text></svg>",
    "A title and the page it opens, nested."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Edit titles → Set the pages → Nest them → Save\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Edit</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">titles</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Set the</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Nest</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text></svg>",
  "note": "Or make them from headings.",
  "more": [
   [
    "From headings",
    "PDFBrick can suggest bookmarks from the largest text on each page; your hand-made ones are never replaced without asking."
   ]
  ],
  "run": [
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
    "\"No headings found\"",
    "Text is all one size; add bookmarks by hand."
   ],
   [
    "Asked before saving",
    "Some bookmarks open other files or actions and cannot be kept."
   ]
  ],
  "code": [
   "src/tools/edit/bookmarks.ts"
  ]
 },
 "metadata": {
  "q": "What does a PDF say about itself?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 134\" role=\"img\" aria-label=\"Properties: Title Annual report; Author Finance team; Keywords budget, 2026; Created with Word\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Properties</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Title</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Annual report</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Author</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Finance team</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Keywords</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">budget, 2026</text><rect x=\"14\" y=\"102\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"117\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Created with</text><text x=\"336\" y=\"117\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Word</text></svg>",
    "Search engines and file lists read these."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the properties → Edit them → Save\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">properties</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Edit</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text></svg>",
  "note": "Secure Export can remove them all.",
  "more": [
   [
    "Hidden but read",
    "Title, author, subject, keywords and the programs that made the file are stored inside it. Readers and search engines use them."
   ]
  ],
  "run": [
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
    "Old name still shows",
    "Some viewers show the file name, not the title."
   ]
  ],
  "code": [
   "src/tools/edit/metadata.ts"
  ]
 },
 "bates": {
  "q": "How do legal files get numbers across every page?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 176\" role=\"img\" aria-label=\"ABC000042\" font-family=\"inherit\"><path d=\"M40 10 H138 L150 22 V150 H40 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M138 10 V22 H150\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M56 44 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 53 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 62 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 71 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 80 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 89 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 98 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 107 h46.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><text x=\"138\" y=\"140\" font-size=\"8\" fill=\"var(--accent,#A6321F)\" text-anchor=\"end\" font-weight=\"600\">ABC000042</text><text x=\"176\" y=\"44\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Across every file</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">one sequence through</text><text x=\"176\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">all open files,</text><text x=\"176\" y=\"98\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">in tab order</text></svg>",
    "One number per page, running across files."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Prefix &amp; digits → Number every page → Next file continues\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Prefix &amp;</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">digits</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Number</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">every page</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Next file</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">continues</text></svg>",
  "note": "All or nothing: no gaps.",
  "more": [
   [
    "One set",
    "Numbers run through every ticked file in tab order, like a legal production set: prefix, zero-padded number, suffix."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "check",
    "All or nothing: if one file fails, every file is put back."
   ],
   [
    "undo",
    "Undo (Ctrl+Z) takes it back."
   ]
  ],
  "fail": [
   [
    "\"Stopped and was taken back\"",
    "One file could not be numbered, so none were. Its reason is in the message."
   ]
  ],
  "code": [
   "src/tools/edit/bates.ts"
  ]
 },
 "qr": {
  "q": "How small can a QR code be and still scan?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 176\" role=\"img\" aria-label=\"\" font-family=\"inherit\"><path d=\"M40 10 H138 L150 22 V150 H40 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M138 10 V22 H150\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M56 44 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 53 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 62 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 71 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 80 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 89 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 98 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 107 h46.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"114\" y=\"114\" width=\"24\" height=\"24\" fill=\"#fff\" stroke=\"var(--muted,#636366)\" stroke-width=\".6\"/><rect x=\"116\" y=\"116\" width=\"6\" height=\"6\" fill=\"#16181D\"/><rect x=\"132\" y=\"116\" width=\"6\" height=\"6\" fill=\"#16181D\"/><rect x=\"116\" y=\"132\" width=\"6\" height=\"6\" fill=\"#16181D\"/><rect x=\"125\" y=\"118\" width=\"2.5\" height=\"2.5\" fill=\"#16181D\"/><rect x=\"127\" y=\"125\" width=\"2.5\" height=\"2.5\" fill=\"#16181D\"/><rect x=\"131\" y=\"128\" width=\"2.5\" height=\"2.5\" fill=\"#16181D\"/><rect x=\"124\" y=\"131\" width=\"2.5\" height=\"2.5\" fill=\"#16181D\"/><rect x=\"133\" y=\"133\" width=\"2.5\" height=\"2.5\" fill=\"#16181D\"/><rect x=\"126\" y=\"134\" width=\"2.5\" height=\"2.5\" fill=\"#16181D\"/><text x=\"176\" y=\"44\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Sized to scan</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">dots under about 0.3 mm</text><text x=\"176\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">are too fine for phone</text><text x=\"176\" y=\"98\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">cameras: it grows</text></svg>",
    "Made large enough for a phone to read."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Link or text → Make the code → Place it\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Link or</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">text</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Make the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">code</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Place</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">it</text></svg>",
  "note": "A long link makes a bigger code.",
  "more": [
   [
    "Readable on purpose",
    "Each dot needs about 0.3 mm for a phone camera, plus a white border round the code. A long text needs more dots, so the code grows and the message says by how much."
   ]
  ],
  "run": [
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
    "\"Too long for a QR code\"",
    "About 2,300 bytes fit. Use a shorter link."
   ],
   [
    "Bigger than asked",
    "Its dots would be too small to scan otherwise."
   ]
  ],
  "code": [
   "src/tools/edit/qr.ts"
  ]
 },
 "add-picture": {
  "q": "What happens to a logo placed on a PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 176\" role=\"img\" aria-label=\"\" font-family=\"inherit\"><path d=\"M40 10 H138 L150 22 V150 H40 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M138 10 V22 H150\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M56 44 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 53 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 62 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 71 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 80 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 89 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 98 h78.0\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M56 107 h46.8\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"108\" y=\"4\" width=\"30\" height=\"22\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M111 23 L118.5 13.9 L124.5 19.4 L129.6 15.0 L135 23 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"131.4\" cy=\"10.16\" r=\"2.0\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><text x=\"176\" y=\"44\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Drawn into the page</text><text x=\"176\" y=\"62\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">PNG or JPEG, sized as</text><text x=\"176\" y=\"80\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">a share of the page,</text><text x=\"176\" y=\"98\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">see-through if you like</text></svg>",
    "The picture is drawn into the chosen pages."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick the picture → Spot &amp; size → Add to pages\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">picture</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Spot &amp;</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">size</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add to</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pages</text></svg>",
  "more": [
   [
    "Part of the page",
    "The picture is drawn into each page you pick, at a width you set as a share of the page, at a corner or the centre."
   ]
  ],
  "run": [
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
    "\"Not a PNG or JPEG\"",
    "Save the picture as PNG or JPEG first."
   ]
  ],
  "code": [
   "src/tools/edit/add-picture.ts",
   "src/core/pages-more.ts"
  ]
 },
 "overlay": {
  "q": "How does a letterhead get behind every page?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"letter → behind or on top → result\" font-family=\"inherit\"><path d=\"M28 8 H67.0 L78 19.0 V72 H28 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M67.0 8 V19.0 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M23 11 H62.0 L73 22.0 V75 H23 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M62.0 11 V22.0 H73\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">letter</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">behind or</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">on top</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M300 8 H339.0 L350 19.0 V72 H300 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M339.0 8 V19.0 H350\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M295 11 H334.0 L345 22.0 V75 H295 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M334.0 11 V22.0 H345\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">result</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">your pages</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">letterhead or stamp</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">each page</text></svg>",
    "Another PDF behind or on top of your pages."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick the other PDF → Behind or on top → Page by page\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">other PDF</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Behind or</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">on top</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Page by</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text></svg>",
  "note": "Its first page on every page, or page by page.",
  "more": [
   [
    "Behind or on top",
    "Behind suits a letterhead or form background; on top suits a stamp. Opacity lets the page show through."
   ]
  ],
  "run": [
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
    "Some pages left as they were",
    "The overlay has fewer pages than your file."
   ]
  ],
  "code": [
   "src/tools/edit/overlay.ts",
   "src/core/pages-more.ts"
  ]
 },
 "flatten-forms": {
  "q": "What does \"flatten\" mean for a form?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"gone: editable fields; kept: answers stay, printed as text\" font-family=\"inherit\"><text x=\"22\" y=\"24\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">editable fields</text><path d=\"M18 20 h98\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><circle cx=\"200\" cy=\"20\" r=\"6\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M197.3 20 l1.8 1.8 l3.6 -3.9\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"212\" y=\"24\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">answers stay</text><circle cx=\"200\" cy=\"40\" r=\"6\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M197.3 40 l1.8 1.8 l3.6 -3.9\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"212\" y=\"44\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">printed as text</text><text x=\"22\" y=\"64\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">gone</text><text x=\"196\" y=\"64\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">kept</text></svg>",
    "Answers become part of the page; nobody can change them."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the fields → Draw the answers in → Remove the fields\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fields</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Draw the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">answers in</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Remove</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the fields</text></svg>",
  "more": [
   [
    "Fixed answers",
    "Each field's answer is drawn into the page and the field removed, so the form looks the same everywhere and cannot be edited."
   ]
  ],
  "run": [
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
    "\"No form fields\"",
    "There is nothing to flatten."
   ]
  ],
  "code": [
   "src/tools/edit/flatten-forms.ts",
   "src/core/pages-more.ts"
  ]
 },
 "remove-annotations": {
  "q": "Can every comment be cleared at once?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 114\" role=\"img\" aria-label=\"removed: comments, highlights, drawn marks, stamps; stay: form fields, links (if kept)\" font-family=\"inherit\"><text x=\"22\" y=\"24\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">comments</text><path d=\"M18 20 h56\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"22\" y=\"44\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">highlights</text><path d=\"M18 40 h68\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"22\" y=\"64\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">drawn marks</text><path d=\"M18 60 h74\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"22\" y=\"84\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">stamps</text><path d=\"M18 80 h44\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><circle cx=\"200\" cy=\"20\" r=\"6\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M197.3 20 l1.8 1.8 l3.6 -3.9\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"212\" y=\"24\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">form fields</text><circle cx=\"200\" cy=\"40\" r=\"6\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M197.3 40 l1.8 1.8 l3.6 -3.9\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"212\" y=\"44\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">links (if kept)</text><text x=\"22\" y=\"104\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">removed</text><text x=\"196\" y=\"104\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">stay</text></svg>",
    "Marks on top of the page go; the page stays."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Count the marks → Remove them → Done\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Count</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the marks</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Remove</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Done</text></svg>",
  "more": [
   [
    "What goes",
    "Comments, highlights, stamps, drawn marks and their pop-ups. Form fields stay; links stay unless you untick Keep links."
   ]
  ],
  "run": [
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
    "\"No comments or marks\"",
    "There was nothing on top of the pages."
   ]
  ],
  "code": [
   "src/tools/edit/remove-annotations.ts",
   "src/core/pages-more.ts"
  ]
 },
 "pdf-to-ppt": {
  "q": "Can PDF pages become editable slides?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"PDF → PDFium reads text + pictures → PPTX\" font-family=\"inherit\"><path d=\"M28 8 H67.0 L78 19.0 V72 H28 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M67.0 8 V19.0 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M23 11 H62.0 L73 22.0 V75 H23 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M62.0 11 V22.0 H73\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">PDFium reads</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">text + pictures</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M300 8 H339.0 L350 19.0 V72 H300 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M339.0 8 V19.0 H350\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M295 11 H334.0 L345 22.0 V75 H295 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M334.0 11 V22.0 H345\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">PPTX</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">editable slides</text></svg>",
    "Each page becomes a slide, text still editable."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads page → Text &amp; pictures → One slide a page → Write .pptx\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads page</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Text &amp;</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pictures</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One slide</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a page</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">.pptx</text></svg>",
  "note": "Three looks, as in PDF to Word.",
  "more": [
   [
    "Three results",
    "Looks like the PDF (the page as a background, text editable on top), editable text on plain slides, or each page as a picture."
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
    "Slides with no text",
    "The PDF is a scan: run OCR first."
   ],
   [
    "Text moved",
    "Choose \"Looks like the PDF\"."
   ]
  ],
  "code": [
   "src/tools/convert/pdf-to-ppt.ts",
   "src/rebuild/run.ts",
   "src/rebuild/pptx.ts"
  ]
 },
 "paper-to-data": {
  "q": "How does a photo of a receipt become a spreadsheet?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"receipt → read on this computer → sheet\" font-family=\"inherit\"><rect x=\"22\" y=\"22\" width=\"50\" height=\"40\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M25 59 L39.5 40.0 L49.5 50.0 L58.0 42.0 L69 59 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"61.0\" cy=\"33.2\" r=\"3.6\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">read on</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">this computer</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">sheet</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">photo or scan</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">unsure cells amber</text></svg>",
    "Unsure values are marked amber to check."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the page → Find rows → Mark unsure values → Open Sheets\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find rows</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Mark unsure</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">values</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Sheets</text></svg>",
  "note": "Receipt items are added up beside the printed total.",
  "more": [
   [
    "Honest about doubt",
    "Values the reader was unsure of are filled amber and listed on a \"Check these\" sheet with the reason. Words it was under 10% sure of are left out."
   ]
  ],
  "run": [
   [
    "bar",
    "A bar shows progress, with Stop."
   ],
   [
    "check",
    "Unsure values can be checked one by one beside the scan."
   ]
  ],
  "fail": [
   [
    "\"No text was found\"",
    "A sharper scan or photo helps."
   ],
   [
    "Many amber cells",
    "The reading was unsure: check them against the paper."
   ]
  ],
  "code": [
   "src/tools/convert/paper-to-data.ts"
  ]
 },
 "pdf-to-markdown": {
  "q": "Why turn a PDF into Markdown?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"PDF → headings, lists, tables found → .md\" font-family=\"inherit\"><path d=\"M28 8 H67.0 L78 19.0 V72 H28 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M67.0 8 V19.0 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M23 11 H62.0 L73 22.0 V75 H23 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M62.0 11 V22.0 H73\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">headings, lists,</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">tables found</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">.md</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">notes, wikis, AI</text></svg>",
    "Clean text with its structure, for notes and AI tools."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Find structure → Write .md or .txt\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">structure</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">.md or .txt</text></svg>",
  "more": [
   [
    "Structure kept",
    "Headings, lists and tables come out as Markdown, which notes apps, wikis and AI tools read well. Or choose plain text."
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
    "\"No text\"",
    "It is a scan: run Make searchable (OCR) first."
   ]
  ],
  "code": [
   "src/tools/convert/pdf-to-markdown.ts",
   "src/rebuild/markdown.ts"
  ]
 },
 "to-markdown": {
  "q": "Why turn files into Markdown?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"files → headings, lists, tables found → .md\" font-family=\"inherit\"><path d=\"M28 8 H67.0 L78 19.0 V72 H28 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M67.0 8 V19.0 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M23 11 H62.0 L73 22.0 V75 H23 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M62.0 11 V22.0 H73\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">files</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">headings, lists,</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">tables found</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">.md</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Word, Excel, PDF</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">scans are read too</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">notes, wikis, AI</text></svg>",
    "One clean text an AI tool reads well, from almost any file."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read each file → Find structure → Write .md\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read each</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">file</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">structure</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">.md</text></svg>",
  "more": [
   [
    "Any file, any size",
    "Documents, sheets, slides, data, maps, packet captures, code, logs, books, mail and ZIPs, also a ZIP in a ZIP. A file with no text in it, such as a program or a 3D model, says so. A very long text shows only its beginning; Save and Copy give all of it."
   ],
   [
    "What is kept",
    "Headings, lists, tables, links and notes. Fonts, colours and page layout go."
   ],
   [
    "Short videos",
    "A still for each scene, under its time, with the words on the screen read. Choose its subtitles (.srt or .vtt, same name) with it, and what is said goes under each scene; sound itself is not turned into words. The first hour is looked at."
   ],
   [
    "Pictures",
    "Leave them out, or keep them in a folder beside the text: as they are, smaller, in 16 greys or in black and white. Each choice shows its size. A chart a PDF draws with lines is not a picture, so it is not among them."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"No words were found\"",
    "The file holds no text, or a scan too faint to read."
   ],
   [
    "A video cannot be played",
    "This device lacks its kind (some iPhone videos). Save it as MP4 (H.264) first."
   ]
  ],
  "code": [
   "src/tools/convert/to-markdown.ts",
   "src/formats/to-markdown.ts",
   "src/formats/md-pictures.ts",
   "src/formats/video.ts"
  ]
 },
 "text-to-pdf": {
  "q": "How does a text file become a tidy PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\".md → headings, lists, code kept → PDF\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">.md</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">headings, lists,</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">code kept</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">or .txt</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">editable first</text></svg>",
    "Markdown opens as a document; plain text as neat pages."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the file → Markdown? A document → Text? Mono pages\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">file</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Markdown?</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">A document</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Text?</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Mono pages</text></svg>",
  "note": "Notepad's \"Unicode\" files read right too.",
  "more": [
   [
    "Two kinds",
    "Markdown becomes a Write document (headings, lists, tables, code). Plain text (notes, logs, configs) becomes tidy monospaced pages."
   ]
  ],
  "run": [
   [
    "file",
    "Markdown opens as a document you can still edit; save to make the PDF."
   ]
  ],
  "fail": [
   [
    "Odd characters",
    "The file's encoding was unusual; UTF-8, UTF-16 and Windows-1252 are read."
   ]
  ],
  "code": [
   "src/tools/convert/text-to-pdf.ts"
  ]
 },
 "dark-copy": {
  "q": "How does a PDF become light text on dark pages?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"PDF → invert every colour → dark\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">invert every</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">colour</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">dark</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">white paper</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">&quot;difference&quot; layer</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">text still searchable</text></svg>",
    "Every colour is inverted; text stays text."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Paint paper white → Invert colours → New tab\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Paint paper</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">white</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Invert</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">colours</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">New</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">tab</text></svg>",
  "note": "Photos come out as negatives.",
  "more": [
   [
    "Inverted, not redrawn",
    "A white layer in \"difference\" mode over each page turns white to black and black to white. Text can still be searched and copied."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "Photos look odd",
    "They are inverted too: this copy is for reading text."
   ]
  ],
  "code": [
   "src/tools/convert/dark-copy.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "html-to-pdf": {
  "q": "How does a saved web page become a PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"HTML → Word or LibreOffice → PDF\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">HTML</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">Word or</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">LibreOffice</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">on your PC</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">opens here</text></svg>",
    "Your Office program draws it, offline."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Make it self-contained → Office makes the PDF → Open it\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Make it</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">self-contained</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Office makes</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the PDF</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">it</text></svg>",
  "note": "Windows app only.",
  "more": [
   [
    "Nothing fetched",
    "The page is made self-contained first, so converting reaches out to no website, no local network and no other files."
   ]
  ],
  "run": [
   [
    "bg",
    "Office or LibreOffice works in the background, offline."
   ],
   [
    "file",
    "Pictures and links to other sites are not fetched."
   ]
  ],
  "fail": [
   [
    "\"Was not converted\"",
    "Microsoft Office or LibreOffice must be installed."
   ]
  ],
  "code": [
   "src/tools/convert/html-to-pdf.ts",
   "src/tools/convert/office-to-pdf.ts"
  ]
 },
 "pdfa": {
  "q": "What makes a PDF fit to keep for decades?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 134\" role=\"img\" aria-label=\"PDF/A-2b copy: Fonts embedded checked; Colour profile (sRGB) added; Properties as XMP written; Encryption not allowed\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">PDF/A-2b copy</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Fonts embedded</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">checked</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Colour profile (sRGB)</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">added</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Properties as XMP</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">written</text><rect x=\"14\" y=\"102\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"117\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Encryption</text><text x=\"336\" y=\"117\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">not allowed</text></svg>",
    "Everything needed to show it is inside the file."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Check fonts → Add colour profile → Write XMP → Check the copy\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fonts</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add colour</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">profile</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">XMP</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check the</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">copy</text></svg>",
  "note": "A copy that fails its checks is not called PDF/A.",
  "more": [
   [
    "Self-contained",
    "PDF/A forbids anything a future reader might lack: fonts must be inside, colours need a profile, and no encryption."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "check",
    "The copy is checked, and the result shown as a list."
   ]
  ],
  "fail": [
   [
    "\"Encrypted\"",
    "Remove the password first, then make the PDF/A."
   ],
   [
    "A check failed",
    "Often a font that is not embedded; the list names it."
   ]
  ],
  "code": [
   "src/tools/convert/pdfa.ts"
  ]
 },
 "grayscale": {
  "q": "How do you make a black-and-white copy for printing?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"colour → take the colour away → gray\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">colour</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">take the</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">colour away</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">gray</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">text stays text</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">about the same size</text></svg>",
    "Grayscale keeps text sharp; picture copy flattens pages."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick the kind → Gray or pictures → New tab\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">kind</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Gray or</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pictures</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">New</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">tab</text></svg>",
  "note": "Bookmarks and page labels still fit.",
  "more": [
   [
    "Two copies",
    "Grayscale keeps text, lines and size and only removes colour. The picture copy flattens each page into a picture, in colour, at 100, 150 or 300 dpi."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ]
  ],
  "fail": [
   [
    "\"Page is too large\"",
    "Choose a lower picture quality."
   ]
  ],
  "code": [
   "src/tools/optimize/grayscale.ts"
  ]
 },
 "repair": {
  "q": "Can a broken PDF be fixed?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"broken → PDFium reads leniently → fixed\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">broken</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">PDFium reads</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">leniently</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">fixed</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">damaged index</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">rebuilds the table</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">clean copy</text></svg>",
    "A clean copy with a rebuilt index of its parts."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read it leniently → Rebuild the index → Write a clean copy\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read it</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">leniently</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Rebuild the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">index</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Write a</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">clean copy</text></svg>",
  "more": [
   [
    "The index",
    "A PDF ends with a table saying where each part is. Damage there makes readers fail; PDFium finds the parts anyway and writes a new table."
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
    "\"Could not be repaired\"",
    "Too much of the file is missing."
   ],
   [
    "Saved, not opened",
    "Readers open it, but PDFBrick cannot edit it."
   ]
  ],
  "code": [
   "src/tools/optimize/repair.ts"
  ]
 },
 "clean-scans": {
  "q": "How does a grey, crooked scan become clean?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"scan → straighten, whiten paper → clean\" font-family=\"inherit\"><rect x=\"22\" y=\"22\" width=\"50\" height=\"40\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M25 59 L39.5 40.0 L49.5 50.0 L58.0 42.0 L69 59 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"61.0\" cy=\"33.2\" r=\"3.6\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">straighten,</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">whiten paper</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">clean</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">crooked, grey</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">sharp ink</text></svg>",
    "Straightened, paper whitened, ink deepened."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Straighten → Whiten paper → Deepen ink → Page as picture\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Straighten</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Whiten</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">paper</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Deepen</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">ink</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Page as</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">picture</text></svg>",
  "note": "Pages with text are left alone unless you say.",
  "more": [
   [
    "Paper, not colour",
    "The paper's brightness around each point is measured and divided out, so shadows go and colour stays colour. Optional black and white."
   ]
  ],
  "run": [
   [
    "bar",
    "Page by page, said as it goes."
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
    "\"Every chosen page has text\"",
    "Untick the box about text to clean them anyway."
   ]
  ],
  "code": [
   "src/tools/optimize/clean-scans.ts"
  ]
 },
 "tables-to-excel": {
  "q": "How does a table in a PDF become cells?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Lined-up text: Item  ·  Qty  ·  Price one row; Paper  ·  4  ·  12.00 one row; Ink  ·  2  ·  38.50 one row\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Lined-up text</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Item  ·  Qty  ·  Price</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">one row</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Paper  ·  4  ·  12.00</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">one row</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Ink  ·  2  ·  38.50</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">one row</text></svg>",
    "Text lined up in columns becomes cells."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Find columns → Rows &amp; cells → .xlsx or CSV\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">columns</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Rows &amp;</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">cells</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">.xlsx</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or CSV</text></svg>",
  "note": "The same as PDF to Excel.",
  "more": [
   [
    "Same engine",
    "This is PDF to Excel under another name: text that starts at the same places line after line is a table."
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
    "It is a scan: run OCR first."
   ]
  ],
  "code": [
   "src/tools/optimize/tables-to-excel.ts",
   "src/rebuild/run.ts"
  ]
 },
 "chart-data": {
  "q": "Can a drawn chart give its numbers back?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Bar height, read as a number: North 12; South 18; West 25\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Bar height, read as a number</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">North</text><rect x=\"170\" y=\"37\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"37\" width=\"48\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">12</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">South</text><rect x=\"170\" y=\"61\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"61\" width=\"72\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">18</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">West</text><rect x=\"170\" y=\"85\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"85\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">25</text></svg>",
    "Each bar is measured against the axis."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Find bars and lines → Read the axis → Measure each one → Table or CSV\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find bars</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">and lines</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">axis</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Measure</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">each one</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Table</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or CSV</text></svg>",
  "note": "Values are estimates. Check the ones that matter.",
  "more": [
   [
    "Measured, not guessed",
    "A chart in a PDF is often drawn as boxes and lines. PDFBrick measures them and compares them with the numbers written on the axis."
   ],
   [
    "How close it gets",
    "The table says how far off a value may be. Without numbers on the axis, each value is its share of the tallest bar."
   ]
  ],
  "run": [
   [
    "file",
    "Only reads the page in view. Your file stays as it is."
   ]
  ],
  "fail": [
   [
    "\"No bar or line chart\"",
    "The chart is a picture, such as a scan. Only drawn charts can be read."
   ],
   [
    "\"Stacked chart\"",
    "Stacked bars, log scales and two charts on one page are not read."
   ]
  ],
  "code": [
   "src/tools/optimize/chart-data.ts",
   "src/inspect/chart-data.ts"
  ]
 },
 "extract-images": {
  "q": "Are the pictures in a PDF the originals?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"PDF → find each picture → JPG\" font-family=\"inherit\"><path d=\"M28 8 H67.0 L78 19.0 V72 H28 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M67.0 8 V19.0 H78\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M23 11 H62.0 L73 22.0 V75 H23 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M62.0 11 V22.0 H73\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">find each</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">picture</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">JPG</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">its own pixels</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">JPEG or PNG</text></svg>",
    "Each picture saved at its own resolution."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Find pictures → Read their pixels → Save in a zip\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pictures</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read their</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pixels</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save in</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a zip</text></svg>",
  "note": "Cut-out logos keep their see-through parts.",
  "more": [
   [
    "The real pictures",
    "Pictures are saved as stored in the file, not as screenshots of pages: a JPEG exactly as it is, others as PNG with their transparency."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "check",
    "Sizes are checked against the data, so a broken file cannot freeze it."
   ]
  ],
  "fail": [
   [
    "Some skipped",
    "Unusual picture formats; PDF to images saves whole pages instead."
   ]
  ],
  "code": [
   "src/tools/optimize/extract-images.ts"
  ]
 },
 "extract-attachments": {
  "q": "Can a PDF carry other files?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"PDF → files inside → files\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"50\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">files inside</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M300 8 H339.0 L350 19.0 V72 H300 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M339.0 8 V19.0 H350\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M295 11 H334.0 L345 22.0 V75 H295 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M334.0 11 V22.0 H345\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">files</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">with attachments</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">saved in a zip</text></svg>",
    "Files carried inside the PDF, saved out."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Find attachments → Save them\" font-family=\"inherit\"><circle cx=\"90.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"90.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"90.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find</text><text x=\"90.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">attachments</text><path d=\"M110.0 22 L250.0 22 M244.7 24.9 L250.0 22 L244.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"270.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"270.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"270.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text><text x=\"270.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text></svg>",
  "note": "Open files from unknown senders with care.",
  "more": [
   [
    "Inside the file",
    "A PDF can carry other files, such as the spreadsheet behind a report. They are saved out exactly as stored."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"No attachments\"",
    "This PDF carries no files."
   ]
  ],
  "code": [
   "src/tools/optimize/extract-attachments.ts"
  ]
 },
 "add-attachments": {
  "q": "Why attach files inside a PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"report → files carried inside → PDF\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">report</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">files carried</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">inside</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">PDF</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">+ spreadsheet</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">one file to send</text></svg>",
    "The source files travel with the PDF."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Pick files → Attach them\" font-family=\"inherit\"><circle cx=\"90.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"90.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"90.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick</text><text x=\"90.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">files</text><path d=\"M110.0 22 L250.0 22 M244.7 24.9 L250.0 22 L244.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"270.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"270.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"270.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Attach</text><text x=\"270.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">them</text></svg>",
  "note": "Extract attachments takes them out.",
  "more": [
   [
    "One file",
    "Attach the spreadsheet or source behind a report so it travels with it."
   ]
  ],
  "run": [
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
    "File too big",
    "Attachments add their full size to the PDF."
   ]
  ],
  "code": [
   "src/tools/optimize/add-attachments.ts",
   "src/core/pages-more.ts"
  ]
 },
 "word-count": {
  "q": "How long does this PDF take to read?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Counted: Words 12,480; Pages 36; Reading time 54 min\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Counted</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Words</text><rect x=\"170\" y=\"37\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"37\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">12,480</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Pages</text><rect x=\"170\" y=\"61\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"61\" width=\"30\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">36</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Reading time</text><rect x=\"170\" y=\"85\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"85\" width=\"50\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">54 min</text></svg>",
    "Words, characters, pages, and reading time."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"PDFium reads text → Count → Show\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">PDFium</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">reads text</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Count</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Show</text></svg>",
  "note": "Reading time at 230 words a minute.",
  "more": [
   [
    "Per page too",
    "The words on each page are listed, so empty or scanned pages show up."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ]
  ],
  "fail": [
   [
    "Zero words",
    "The page may be a scan, a picture or blank. Check it visually; use OCR when there is text inside an image."
   ]
  ],
  "code": [
   "src/tools/optimize/word-count.ts",
   "src/core/pages-tools.ts"
  ]
 },
 "page-sizes": {
  "q": "Are all the pages in a PDF the same size?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Sizes: Pages 1–12 A4, portrait; Page 13 A3, landscape; Pages 14–20 Letter\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Sizes</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Pages 1–12</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">A4, portrait</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Page 13</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">A3, landscape</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Pages 14–20</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Letter</text></svg>",
    "Each size named, with the pages that have it."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read each page → Name the size → Show\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read each</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">page</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Name the</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">size</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Show</text></svg>",
  "note": "Fit pages to paper evens them out.",
  "more": [
   [
    "Before printing",
    "A mixed file prints oddly. Fit pages to paper scales every page to one size."
   ]
  ],
  "run": [
   [
    "bg",
    "Quick: sizes are read, not drawn."
   ]
  ],
  "fail": [
   [
    "\"Custom\"",
    "Not a standard paper size; the measurement is shown."
   ]
  ],
  "code": [
   "src/tools/optimize/page-sizes.ts",
   "src/core/pages-more.ts"
  ]
 },
 "list-links": {
  "q": "Where does every link in this PDF go?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Links: page 2 https://example.org; page 5 mailto:help@…; page 9 written in text\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Links</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">page 2</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">https://example.org</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">page 5</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">mailto:help@…</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">page 9</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">written in text</text></svg>",
    "Clickable links and addresses written in text."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Find link areas → Find typed addresses → List in order\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find link</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">areas</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find typed</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">addresses</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">List in</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">order</text></svg>",
  "note": "Save the list as CSV.",
  "more": [
   [
    "Both kinds",
    "Clickable link areas and web addresses written in the text, in page order, so you can check where each goes before clicking."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ]
  ],
  "fail": [
   [
    "\"Nothing found\"",
    "No links and no web addresses in the text."
   ]
  ],
  "code": [
   "src/tools/optimize/list-links.ts"
  ]
 },
 "sign-cert": {
  "q": "What does a digital signature prove?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Digital signature: Signed by certificate holder; Signed bytes locked by a hash; Earlier signatures stay valid\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Digital signature</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Signed by</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">certificate holder</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Signed bytes</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">locked by a hash</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Earlier signatures</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">stay valid</text></svg>",
    "It proves the signed part has not changed since."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Your .p12 or .pfx → Hash the file → Sign the hash → Add as an update\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Your .p12</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">or .pfx</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Hash the</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">file</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Sign the</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">hash</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add as an</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">update</text></svg>",
  "note": "Certificate and password never leave this computer.",
  "more": [
   [
    "Proof, not a picture",
    "A digital signature locks a fingerprint (hash) of the signed bytes with your certificate. Change one byte and the check fails."
   ],
   [
    "Incremental",
    "It is appended to the file, so what was there before stays exactly as it was."
   ]
  ],
  "run": [
   [
    "file",
    "Added as an update: earlier signatures stay byte for byte."
   ],
   [
    "check",
    "Drawings being edited are saved in first, so they are signed too."
   ]
  ],
  "fail": [
   [
    "\"Not valid today\"",
    "The certificate has expired or starts later."
   ],
   [
    "\"Not signed\"",
    "Wrong certificate password, or not a .p12/.pfx file."
   ]
  ],
  "code": [
   "src/tools/protect/sign-cert.ts",
   "src/secure/sign-pdf.ts"
  ]
 },
 "check-signatures": {
  "q": "Is this signed PDF still as it was signed?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Checked here: Signature 1 intact; Changed after? no; Trusted signer? your call\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Checked here</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Signature 1</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">intact</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Changed after?</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">no</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Trusted signer?</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">your call</text></svg>",
    "Intact means unchanged and from that certificate."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Find each signature → Check its bytes → Check its certificate → Say what it means\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Find each</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">signature</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check its</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">bytes</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check its</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">certificate</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Say what</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">it means</text></svg>",
  "more": [
   [
    "What \"intact\" means",
    "The signed bytes are unchanged and the signature belongs to that certificate. It does not say the signer is trusted: PDFBrick keeps no list of authorities."
   ]
  ],
  "run": [
   [
    "bg",
    "Checked on this computer, offline."
   ]
  ],
  "fail": [
   [
    "\"No digital signatures\"",
    "A drawn signature is a picture, not a digital signature."
   ]
  ],
  "code": [
   "src/tools/protect/check-signatures.ts",
   "src/secure/sign-pdf.ts"
  ]
 },
 "accessibility": {
  "q": "Can a screen reader read this PDF?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 134\" role=\"img\" aria-label=\"What assistive tools need: Real text passed; Title needs attention; Tagged structure failed; Pictures described check yourself\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">What assistive tools need</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Real text</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">passed</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Title</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">needs attention</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Tagged structure</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">failed</text><rect x=\"14\" y=\"102\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"117\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Pictures described</text><text x=\"336\" y=\"117\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">check yourself</text></svg>",
    "Each gap with what to do about it."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the text → Check what readers need → Say what to do\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">text</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check what</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">readers need</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Say what</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">to do</text></svg>",
  "more": [
   [
    "For screen readers",
    "Real text, a title and language, tags that give the reading order, descriptions for pictures, and named form fields."
   ]
  ],
  "run": [
   [
    "bg",
    "PDFium works in a background worker, so the window stays usable."
   ]
  ],
  "fail": [
   [
    "Many items \"check yourself\"",
    "Some things need a person: is the reading order right, are pictures described."
   ]
  ],
  "code": [
   "src/tools/protect/accessibility.ts",
   "src/inspect/a11y.ts"
  ]
 },
 "secure-export": {
  "q": "What hides in a PDF before you share it?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 134\" role=\"img\" aria-label=\"removed: author, dates, history, scripts and actions, attached files, hidden layers, invisible text; kept: what you see\" font-family=\"inherit\"><text x=\"22\" y=\"24\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">author, dates, history</text><path d=\"M18 20 h140\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"22\" y=\"44\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">scripts and actions</text><path d=\"M18 40 h122\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"22\" y=\"64\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">attached files</text><path d=\"M18 60 h92\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"22\" y=\"84\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">hidden layers</text><path d=\"M18 80 h86\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><text x=\"22\" y=\"104\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">invisible text</text><path d=\"M18 100 h92\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.6\"/><circle cx=\"200\" cy=\"20\" r=\"6\" fill=\"var(--good,#2E7D4F)\"/><path d=\"M197.3 20 l1.8 1.8 l3.6 -3.9\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"212\" y=\"24\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"400\">what you see</text><text x=\"22\" y=\"124\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">removed</text><text x=\"196\" y=\"124\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"start\" font-weight=\"500\">kept</text></svg>",
    "A clean copy, checked again before you get it."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Choose what to remove → Make a clean copy → Detective checks it\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Choose what</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">to remove</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Make a</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">clean copy</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Detective</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">checks it</text></svg>",
  "note": "The file open here is not changed.",
  "more": [
   [
    "Old versions too",
    "Earlier versions saved inside the file and unused parts are always removed, so deleted text cannot be dug out."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "check",
    "The copy is checked again; anything still there is listed."
   ]
  ],
  "fail": [
   [
    "\"Still in the copy\"",
    "You chose not to remove those parts."
   ],
   [
    "OCR text gone",
    "Invisible text includes the search layer of scans; untick it to keep search."
   ]
  ],
  "code": [
   "src/tools/protect/secure-export.ts",
   "src/secure/clean.ts"
  ]
 },
 "factory": {
  "q": "How do you make 200 letters from one template?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"{{name}} → one copy per row → 200\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">{{name}}</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">one copy</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">per row</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M300 8 H339.0 L350 19.0 V72 H300 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M339.0 8 V19.0 H350\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M295 11 H334.0 L345 22.0 V75 H295 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M334.0 11 V22.0 H345\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">200</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">template</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">spreadsheet rows</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">PDFs</text></svg>",
    "Placeholders filled from each row."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Template with {{…}} → Spreadsheet → Check rows → One PDF per row\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Template</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">with {{…}}</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Spreadsheet</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">rows</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One PDF</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">per row</text></svg>",
  "note": "Column names are the placeholders.",
  "more": [
   [
    "Mail merge",
    "Each {{placeholder}} is replaced by that row's value: letters, invoices, certificates, labels. One PDF per row, or one with every row."
   ]
  ],
  "run": [
   [
    "check",
    "Rows with an empty cell are found before anything is made."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "Rows with empty cells",
    "Make them anyway, or leave them out."
   ],
   [
    "Placeholder not filled",
    "Its name must match a column name exactly."
   ]
  ],
  "code": [
   "src/tools/automate/factory.ts"
  ]
 },
 "form-studio": {
  "q": "How is a fillable form built?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Fields and rules: Name text, needed; Qty × Price worked out; VAT number shows if business\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Fields and rules</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Name</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">text, needed</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Qty × Price</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">worked out</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">VAT number</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">shows if business</text></svg>",
    "Fields, what they accept, and when they show."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Place fields → Set rules → Suggest from the page → Save\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Place</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fields</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Set</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">rules</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Suggest from</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the page</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text></svg>",
  "note": "Answers in or out as JSON, CSV or XFDF.",
  "more": [
   [
    "Rules",
    "What a field accepts, whether it is needed, how it is worked out (Qty * Price), and when it shows."
   ]
  ],
  "run": [
   [
    "check",
    "Works on a copy. Your file changes only if the result opens cleanly."
   ],
   [
    "undo",
    "Saving is one change: Undo takes it all back."
   ]
  ],
  "fail": [
   [
    "A rule does not work",
    "Field names in formulas must match exactly."
   ]
  ],
  "code": [
   "src/tools/forms/studio.ts",
   "src/forms/studio.ts"
  ]
 },
 "fill-many": {
  "q": "How do you fill one form 100 times?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"form → one copy per row → 100\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">form</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">one copy</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">per row</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M300 8 H339.0 L350 19.0 V72 H300 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M339.0 8 V19.0 H350\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M295 11 H334.0 L345 22.0 V75 H295 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M334.0 11 V22.0 H345\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">100</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">+ spreadsheet</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">columns = fields</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">filled PDFs</text></svg>",
    "Each row fills a copy; answers checked first."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Form + sheet → Work out &amp; check → One PDF per row → Lock answers?\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Form +</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">sheet</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Work out</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">&amp; check</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One PDF</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">per row</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Lock</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">answers?</text></svg>",
  "note": "Column names are the field names.",
  "more": [
   [
    "Locked or open",
    "Answers can be flattened so nobody changes them, and each file named by a column."
   ]
  ],
  "run": [
   [
    "check",
    "Rows with an answer that does not fit are listed first."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "Rows listed",
    "An answer does not fit its field (a number, an email)."
   ],
   [
    "Field left empty",
    "Its column name must match the field name."
   ]
  ],
  "code": [
   "src/tools/forms/fill-many.ts"
  ]
 },
 "form-data": {
  "q": "How do answers move between a form and a file?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"form → name = answer → answers\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">form</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">name =</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">answer</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">answers</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">PDF fields</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">out, or back in</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">JSON, CSV, XFDF, FDF</text></svg>",
    "Each answer goes by its field's name."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the fields → Save answers → Or pick a file → Matching fields filled\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fields</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">answers</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Or pick</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a file</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Matching</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fields filled</text></svg>",
  "note": "Answers that match no field are counted.",
  "more": [
   [
    "Four kinds of file",
    "JSON for programs, CSV for a spreadsheet, XFDF and FDF for other PDF programs."
   ],
   [
    "XFA forms",
    "A static one is filled like any form. A dynamic one can only be filled in Adobe Acrobat and Reader; the answers it holds can still be saved."
   ]
  ],
  "run": [
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ],
   [
    "undo",
    "Putting answers in is one change: Undo takes it back."
   ]
  ],
  "fail": [
   [
    "No answers match",
    "The file's names must be the form's field names; some of them are shown."
   ],
   [
    "Not filled",
    "The field is locked, or cannot take that answer."
   ]
  ],
  "code": [
   "src/tools/forms/form-data.ts",
   "src/forms/data.ts",
   "src/forms/xfa.ts"
  ]
 },
 "compare-forms": {
  "q": "Where do several filled forms disagree?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"Field by field: Total 3 of 5 agree; Date 5 of 5 agree; Signed 4 of 5 agree\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Field by field</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Total</text><rect x=\"170\" y=\"37\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"37\" width=\"60\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">3 of 5 agree</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Date</text><rect x=\"170\" y=\"61\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"61\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">5 of 5 agree</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Signed</text><rect x=\"170\" y=\"85\" width=\"100\" height=\"8\" rx=\"4\" fill=\"var(--line,#E5E5EA)\"/><rect x=\"170\" y=\"85\" width=\"80\" height=\"8\" rx=\"4\" fill=\"var(--accent,#A6321F)\"/><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">4 of 5 agree</text></svg>",
    "Disagreements first, with how many agree."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read each form → Line up fields → Differences first\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read each</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">form</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Line up</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">fields</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Differences</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">first</text></svg>",
  "note": "Save the table as CSV.",
  "more": [
   [
    "At a glance",
    "Copies of one form side by side; fields that differ come first, with a bar showing how many copies agree."
   ]
  ],
  "run": [
   [
    "bg",
    "Reads the answers; no file is changed."
   ]
  ],
  "fail": [
   [
    "Fields do not line up",
    "The copies must be the same form."
   ]
  ],
  "code": [
   "src/tools/forms/compare.ts"
  ]
 },
 "workflow": {
  "q": "How do you run the same steps on 100 files?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"A saved chain: 1  Compress Recommended; 2  Add page numbers bottom centre; 3  Add password asked once\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">A saved chain</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">1  Compress</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Recommended</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">2  Add page numbers</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">bottom centre</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">3  Add password</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">asked once</text></svg>",
    "Build the chain once, run it on any number of files."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Add steps → Save the chain → Run on files → Or watch a folder\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Add</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">steps</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save the</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">chain</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Run on</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">files</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Or watch</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">a folder</text></svg>",
  "more": [
   [
    "Reusable",
    "A chain of the same tools you use by hand, saved and run on many files, or on every PDF put in a watched folder."
   ]
  ],
  "run": [
   [
    "bar",
    "Files one after another, each through every step."
   ]
  ],
  "fail": [
   [
    "A step failed on a file",
    "That file is named with the reason; the others go on."
   ]
  ],
  "code": [
   "src/tools/automate/workflow.ts",
   "src/workflow/studio.ts"
  ]
 },
 "screenshots": {
  "q": "How do screenshots become a how-to guide?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"screens → mark up, black out → guide\" font-family=\"inherit\"><rect x=\"22\" y=\"22\" width=\"50\" height=\"40\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M25 59 L39.5 40.0 L49.5 50.0 L58.0 42.0 L69 59 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"61.0\" cy=\"33.2\" r=\"3.6\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">mark up,</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">black out</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">guide</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">take or paste</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">boxes, arrows, steps</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">numbered document</text></svg>",
    "Mark up, hide what is private, number the steps."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Take or paste → Mark up → Black out private → Make a guide\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Take or</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">paste</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Mark up</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Black out</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">private</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Make a</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">guide</text></svg>",
  "note": "Nothing leaves this computer.",
  "more": [
   [
    "From screens to steps",
    "Take the screen, a window or a tab, or paste. Add boxes, arrows and numbered steps, black out what is private, read text with OCR, then make a numbered how-to."
   ]
  ],
  "run": [
   [
    "bg",
    "Taken and edited on this computer."
   ]
  ],
  "fail": [
   [
    "Capture refused",
    "Windows + Shift + S, then Ctrl+V here."
   ]
  ],
  "code": [
   "src/tools/capture/screenshots.ts",
   "src/capture/studio.ts"
  ]
 },
 "photo-map": {
  "q": "How does a photo know where it was taken?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"photo → GPS saved in the photo → map\" font-family=\"inherit\"><rect x=\"22\" y=\"22\" width=\"50\" height=\"40\" rx=\"3\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><path d=\"M25 59 L39.5 40.0 L49.5 50.0 L58.0 42.0 L69 59 Z\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><circle cx=\"61.0\" cy=\"33.2\" r=\"3.6\" fill=\"var(--accent,#A6321F)\" opacity=\".55\"/><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">GPS saved</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">in the photo</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">map</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">JPEG, HEIC, RAW</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">joined in order</text></svg>",
    "The phone saved the place; PDFBrick draws it."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read the GPS → Place each photo → Join in order taken\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read the</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">GPS</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Place each</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">photo</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Join in</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">order taken</text></svg>",
  "note": "Nothing goes online.",
  "more": [
   [
    "Saved in the photo",
    "Phones store GPS coordinates inside each photo. PDFBrick reads them and draws each photo at its place, joined in the order taken."
   ]
  ],
  "run": [
   [
    "bg",
    "Photos are only read, never changed or uploaded."
   ]
  ],
  "fail": [
   [
    "Some had no place",
    "Location was off when they were taken."
   ]
  ],
  "code": [
   "src/tools/convert/photo-map.ts"
  ]
 },
 "photo-details": {
  "q": "What does a photo say about itself?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 134\" role=\"img\" aria-label=\"Read from one photo: Camera phone camera; Lens 25 mm, f/1.7; Taken 2026-11-03 14:12; Place 45.3, -75.9\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">Read from one photo</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Camera</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">phone camera</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Lens</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">25 mm, f/1.7</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Taken</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">2026-11-03 14:12</text><rect x=\"14\" y=\"102\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"117\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">Place</text><text x=\"336\" y=\"117\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">45.3, -75.9</text></svg>",
    "Camera, settings, time and place, as rows."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Read each photo → One row each → Open in Sheets\" font-family=\"inherit\"><circle cx=\"60.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"60.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"60.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Read each</text><text x=\"60.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">photo</text><path d=\"M80.0 22 L160.0 22 M154.7 24.9 L160.0 22 L154.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"180.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"180.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"180.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">One row</text><text x=\"180.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">each</text><path d=\"M200.0 22 L280.0 22 M274.7 24.9 L280.0 22 L274.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"300.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"300.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"300.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open in</text><text x=\"300.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Sheets</text></svg>",
  "note": "Up to 500 photos at a time.",
  "more": [
   [
    "Hidden details",
    "Cameras save the model, lens, exposure, time and often the place inside each photo. Images to PDF leaves these out of PDFs."
   ]
  ],
  "run": [
   [
    "bg",
    "Photos are only read, never changed."
   ],
   [
    "check",
    "Their text is kept as text, never run as a formula."
   ]
  ],
  "fail": [
   [
    "Empty rows",
    "Those photos had no details saved."
   ]
  ],
  "code": [
   "src/tools/convert/photo-details.ts"
  ]
 },
 "web-studio": {
  "q": "How do you change a web page without breaking its code?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"page → only what you changed → page\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">page</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">only what</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">you changed</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">page</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">your .html</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">by sight or as code</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">same file, small change</text></svg>",
    "Untouched parts are written back exactly as they were."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Open or pick a template → Edit by sight or code → Check phone and tablet → Save\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open or</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">pick a template</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Edit by</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">sight or code</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Check phone</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">and tablet</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Save</text></svg>",
  "note": "Scripts in the page never run here.",
  "more": [
   [
    "Only what changed",
    "Every part of the page you did not touch is copied back from the file as it was: its spacing, comments and quotes. A style you set on one element goes into its own style attribute."
   ],
   [
    "Nothing runs",
    "Scripts, frames and event handlers are kept out of the editor and put back on save. Nothing is fetched from the internet."
   ]
  ],
  "run": [
   [
    "check",
    "Scripts, frames and handlers stay out of the editor and are put back as they were."
   ],
   [
    "undo",
    "Undo takes back each change while the page is open."
   ]
  ],
  "fail": [
   [
    "\"Could not be opened\"",
    "A page made of frames has no body to edit."
   ],
   [
    "A picture is blank",
    "Pictures from the internet are not loaded. Add it with Picture."
   ]
  ],
  "code": [
   "src/web/studio.ts",
   "src/web/source.ts",
   "src/tools/edit/web-studio.ts"
  ]
 },
 "collect": {
  "q": "How do the values in many files become one table?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 110\" role=\"img\" aria-label=\"One row a file: inv-101.pdf Acme · 52.50; inv-102.pdf Brick Co · 300.00; quote.docx Delta · 1,240.00\" font-family=\"inherit\"><text x=\"20\" y=\"18\" font-size=\"12\" fill=\"var(--accent,#A6321F)\" text-anchor=\"start\" font-weight=\"600\">One row a file</text><rect x=\"14\" y=\"30\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"45\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">inv-101.pdf</text><text x=\"336\" y=\"45\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Acme · 52.50</text><rect x=\"14\" y=\"54\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--surface,#fff)\"/><text x=\"24\" y=\"69\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">inv-102.pdf</text><text x=\"336\" y=\"69\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Brick Co · 300.00</text><rect x=\"14\" y=\"78\" width=\"332\" height=\"22\" rx=\"4\" fill=\"var(--track,#EBEBF0)\"/><text x=\"24\" y=\"93\" font-size=\"11\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">quote.docx</text><text x=\"336\" y=\"93\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"end\" font-weight=\"600\">Delta · 1,240.00</text></svg>",
    "One row a file; each value keeps where it came from."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Open the files → Pick the columns → Fill gaps with AI? → Sheet or document\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Open the</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">files</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Pick the</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">columns</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Fill gaps</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">with AI?</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Sheet or</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">document</text></svg>",
  "note": "Label spellings are matched: Invoice No. and invoice #.",
  "more": [
   [
    "What is found",
    "\"Label: value\" lines, tables of labels and values, form fields, totals, and lists of line items, where one file gives a row for each line."
   ],
   [
    "AI only when asked",
    "A value from the AI is kept only when the file says it word for word, and it is marked so you can check it."
   ]
  ],
  "run": [
   [
    "bg",
    "Read on this computer. AI is asked only when you choose, and shows what it sends."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "A file shows no values",
    "A scan has no text: make it searchable (OCR) first."
   ],
   [
    "A column is empty",
    "That file names it differently: add the name it uses."
   ]
  ],
  "code": [
   "src/workspaces/collect.ts",
   "src/inspect/collect.ts",
   "src/tools/automate/collect.ts"
  ]
 },
 "cert-lock": {
  "q": "How can a file open for certain people without a password?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"your PDF → their public certificates → locked\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">your PDF</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">their public</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">certificates</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">locked</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">open here</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">one key for each</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">only they open it</text></svg>",
    "Each person opens it with their own certificate."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Choose their certificates → Choose what is allowed → Lock it here → Send the copy\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Choose their</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">certificates</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Choose what</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">is allowed</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Lock it</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">here</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Send</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the copy</text></svg>",
  "note": "Add your own certificate too, or you cannot open the copy yourself.",
  "more": [
   [
    "What to ask people for",
    "Their public certificate: a .cer, .crt, .pem, .der, .p7b or .p7c file. It is safe to send by e-mail. The private one never leaves them. If PDFBrick says a certificate is made for signing only, some PDF readers may not open the copy with it."
   ],
   [
    "How it is locked",
    "AES-256, with the key to the document locked once for each person. This is a standard kind of lock that other PDF readers know too."
   ],
   [
    "What it cannot do",
    "A copy cannot be taken back later. For that, use Protect for people."
   ]
  ],
  "run": [
   [
    "bg",
    "The document is locked on this computer."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "A certificate is refused",
    "It has expired, is not valid yet, or its key is not RSA. The message says which. Ask for one that is valid today."
   ],
   [
    "Someone cannot open it",
    "They need the private certificate file (.p12 or .pfx) that belongs to the one you chose."
   ]
  ],
  "code": [
   "src/tools/protect/cert-lock.ts",
   "src/secure/cert-lock.ts",
   "src/secure/cert-unlock.ts"
  ]
 },
 "protect-people": {
  "q": "How can a PDF open for some people and not for others?",
  "figs": [
   [
    "<svg class=\"how-fig\" viewBox=\"0 0 360 108\" role=\"img\" aria-label=\"your PDF → the server has the key → opened\" font-family=\"inherit\"><path d=\"M18 14 H57.0 L68 25.0 V78 H18 Z\" fill=\"var(--surface,#fff)\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M57.0 14 V25.0 H68\" fill=\"none\" stroke=\"var(--line,#E5E5EA)\" stroke-width=\"1\"/><text x=\"43\" y=\"52\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"700\">your PDF</text><path d=\"M78 46 L100 46 M94.7 48.9 L100 46 L94.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"108\" y=\"22\" width=\"144\" height=\"48\" rx=\"8\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\"/><text x=\"180\" y=\"42\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">the server</text><text x=\"180\" y=\"58\" font-size=\"11\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"600\">has the key</text><path d=\"M260 46 L282 46 M276.7 48.9 L282 46 L276.7 43.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M290 14 H329.0 L340 25.0 V78 H290 Z\" fill=\"var(--accent-tint,#F6E9E4)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\" stroke-linejoin=\"round\"/><path d=\"M329.0 14 V25.0 H340\" fill=\"none\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1\"/><text x=\"315\" y=\"52\" font-size=\"11\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">opened</text><text x=\"14\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"start\" font-weight=\"400\">locked with its own key</text><text x=\"180\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"middle\" font-weight=\"400\">asked each time</text><text x=\"346\" y=\"98\" font-size=\"10.5\" fill=\"var(--muted,#636366)\" text-anchor=\"end\" font-weight=\"400\">for people you chose</text></svg>",
    "The file travels locked; the key stays on your server."
   ]
  ],
  "steps": "<svg class=\"how-fig\" viewBox=\"0 0 360 74\" role=\"img\" aria-label=\"Choose people → Lock it here → Send the copy → Take access away later\" font-family=\"inherit\"><circle cx=\"45.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"45.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">1</text><text x=\"45.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Choose</text><text x=\"45.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">people</text><path d=\"M65.0 22 L115.0 22 M109.7 24.9 L115.0 22 L109.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"135.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"135.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">2</text><text x=\"135.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Lock it</text><text x=\"135.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">here</text><path d=\"M155.0 22 L205.0 22 M199.7 24.9 L205.0 22 L199.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"225.0\" cy=\"22\" r=\"15\" fill=\"var(--surface,#fff)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"225.0\" y=\"27\" font-size=\"13\" fill=\"var(--accent,#A6321F)\" text-anchor=\"middle\" font-weight=\"700\">3</text><text x=\"225.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Send</text><text x=\"225.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">the copy</text><path d=\"M245.0 22 L295.0 22 M289.7 24.9 L295.0 22 L289.7 19.1\" fill=\"none\" stroke=\"var(--muted,#636366)\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"315.0\" cy=\"22\" r=\"15\" fill=\"var(--accent,#A6321F)\" stroke=\"var(--accent,#A6321F)\" stroke-width=\"1.5\"/><text x=\"315.0\" y=\"27\" font-size=\"13\" fill=\"var(--on-accent,#fff)\" text-anchor=\"middle\" font-weight=\"700\">4</text><text x=\"315.0\" y=\"55\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">Take access</text><text x=\"315.0\" y=\"69\" font-size=\"12\" fill=\"var(--text,#1D1D1F)\" text-anchor=\"middle\" font-weight=\"500\">away later</text></svg>",
  "note": "It opens in PDFBrick, or in a browser on your server's page. For other PDF readers, use Add password.",
  "more": [
   [
    "What the server gets",
    "Its title, its key and the names of the people. The document itself stays on your computer and in the copies you send."
   ],
   [
    "Taking access away",
    "It counts within about 5 minutes for a copy that is open online. For a person reading without the server it counts when the offline time you allowed ends."
   ],
   [
    "What it cannot do",
    "Nothing can take back what a person has already printed, copied or photographed. If the server and its backup are lost, nobody can open the document again."
   ]
  ],
  "run": [
   [
    "bg",
    "The document is encrypted on this computer and never sent to the server."
   ],
   [
    "file",
    "Makes a new file. The one open stays as it is."
   ]
  ],
  "fail": [
   [
    "\"The server does not answer\"",
    "Check the address and the connection. Nothing is saved until the server has the key."
   ],
   [
    "Someone cannot open it",
    "They need an account on your server, and access that has not ended."
   ]
  ],
  "code": [
   "src/tools/protect/rights.ts",
   "src/rights/client.ts",
   "src/rights/format.ts",
   "src/rights/licence.ts"
  ]
 }
};
