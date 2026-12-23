// TopoDraw page model, ported from Topogram's TopoDraw (data model in the TopoDraw feature spec).
// The JSON shape matches TopoDraw's ED.dg page so drawings can move between the two apps.
// Units are PDF points of the displayed page, origin top left.
import { sanitizeHtml } from '../text/sanitize';
import { cleanRef } from '../research/ref';

/** diamond: a decision; slant: input or output (a parallelogram), as flowcharts use them. */
export type Shape = 'box' | 'circle' | 'router' | 'server' | 'switch' | 'cloud' | 'stamp' | 'diamond' | 'slant';
export interface Port { u: number; v: number }           /* spot on a box edge, -1..1 across and down */

export interface DBox {
  id: string; text: string; shape: Shape;
  x: number; y: number; w: number; h: number;              /* centre and size */
  color?: string; fill?: string; fs?: number;
  b?: boolean; i?: boolean;
  props?: Record<string, string>;                          /* object fields: interfaces, addresses, part numbers… */
  lock?: boolean; hide?: boolean; layer?: 'drawing' | 'notes';
  /** Clicking the box goes to this page (1-based): in Present, and as a link in the saved PDF. */
  go?: number;
  /** A device icon (glyphs.ts) drawn in place of the box, its name under it. */
  icon?: string;
  /** How solid the shape is, 0 (clear) to 1; none means fully solid. Its outline and fill fade, its words stay solid. */
  op?: number;
  origin?: Origin;
}
/** Where a piece came from when it was copied in (a chart from a spreadsheet, packets from a capture, a table read from
 *  a photo): shown in Inspect ▸ Sources so a number in a report can always be traced back. Not a link: see LiveRef. */
export interface Origin { file: string; where?: string; at: number }
/** A Live Brick: this item shows a project workbook's cell or chart and updates with it. */
export interface LiveRef { book: string; sheet: string; /** the sheet's lasting id (a rename keeps it); older items have only the name */ sheetId?: string; range: { r: number; c: number; r2: number; c2: number }; chart?: { type: import('../viz/data').Kind; title: string; w: number; h: number; /** the columns each field reads (Visualization Studio); none: Sheets' own reading of the block */ fields?: import('../viz/data').Fields; vopts?: { log?: boolean; labels?: boolean }; opts?: { xTitle?: string; yTitle?: string; legend?: 'bottom' | 'top' | 'right' | 'none'; labels?: boolean; trend?: boolean; fmt?: 'general' | 'number' | 'percent' | 'currency' } } }
export interface DText { id: string; hide?: boolean; lock?: boolean; text: string; x: number; y: number; size?: number; color?: string; b?: boolean; mono?: boolean; layer?: 'drawing' | 'notes'; live?: LiveRef; origin?: Origin;
  /** How solid the words are, 0 (clear) to 1; none means fully solid. */
  op?: number }
export interface DNote { id: string; text: string; x: number; y: number; hide?: boolean; lock?: boolean }
export interface DLink {
  id: string; a: string; b: string; label?: string; color?: string; width?: number; hide?: boolean;
  /** a protocol run between the two (TopoDraw's key O): its key, the end that alone runs it, and whether it is down */
  proto?: string; pend?: 'a' | 'b'; pdown?: boolean;
  dash?: '' | 'dash' | 'dot'; arrow?: '' | 'to' | 'from' | 'both'; curve?: '' | 'elbow';
  em?: number;                                             /* right-angle middle shift */
  ja?: Port; jb?: Port;
  radio?: boolean;                                         /* a wireless (radio) link: drawn as waves, not a cable */
  lt?: string;                                             /* a TopoDraw link type (linktypes.ts): its colour, dash, weight */
  /** How solid the line is, 0 (clear) to 1; none means fully solid. Its words stay solid, as a box's do. */
  op?: number;
}
export interface DInk {
  id: string; col: string; kind: 'pen' | 'marker' | 'hl' | 'arrow';
  flat?: boolean;                                          /* its ends cut square (words highlighted while reading) */
  straight?: boolean;                                      /* drawn point to point, not smoothed (CAD lines, area sides) */
  dash?: 'dash' | 'dot';
  fill?: string;                                           /* a closed outline filled (a triangle from Visio) */
  pts: [number, number, number][];                         /* x, y, width */
  /** A filled outline's holes: closed outlines cut out of its fill (a ring, the inside of an O), as pts are. */
  holes?: [number, number, number][][];
  lock?: boolean; hide?: boolean; layer?: 'drawing' | 'notes';
  /** How solid the stroke and its fill are, 0 (clear) to 1; none means fully solid. */
  op?: number;
}
/** Every point of a stroke moved by `f`: its outline and the holes cut out of its fill alike. */
export function mapInk(k: DInk, f: (q: [number, number, number]) => [number, number, number]) {
  k.pts = k.pts.map(f);
  if (k.holes) k.holes = k.holes.map(h => h.map(f));
}
/** A table (TopoDraw "Add > Table" or a paste from Excel). Top-left placed; widths per column. */
export interface DTable { id: string; x: number; y: number; cols: number[]; rows: string[][]; header: boolean; fs?: number; lock?: boolean; hide?: boolean; layer?: 'drawing' | 'notes'; origin?: Origin }
/** A picture (pasted screenshot or imported image / icon). `src` is a PNG or JPEG data URI. */
export interface DPic { id: string; x: number; y: number; w: number; h: number; src: string; lock?: boolean; hide?: boolean; layer?: 'drawing' | 'notes'; live?: LiveRef; origin?: Origin; /** the video or sound it stands for: its part in the PowerPoint file (played in Present) */ media?: string; /** clicking the picture opens this web or mail address, or goes to #page=N (PowerPoint's link on a picture): a link in the saved PDF too */ href?: string }
/** A Word-style text box (Edit workspace). `html` is sanitized rich text; 1 CSS px = 1 pt. */
export interface DFrame { id: string; x: number; y: number; w: number; h: number; html: string; /** a PowerPoint placeholder it stands for (title, body:1…), kept when saved back */ ph?: string; /** where in the PowerPoint file it was read from: a text of the master or a layout (part#shape id; editing it edits
   *  the master), a chart (its chart part), or a SmartArt shape whose words can be changed (its drawing part#model id) */ src?: string; /** that master text or chart was changed here (saved into the master; the chart written again) */ mEdit?: boolean; border?: string; fill?: string; lock?: boolean; hide?: boolean; layer?: 'drawing' | 'notes';
  /** A Word-style document body: flows over as many pages as it needs (page 0 holds it; margin in pt). */
  flow?: { margin: number; /** the top, right and bottom margins when they differ from the left one (pt) */ sides?: [number, number, number]; numbers?: boolean; paper?: 'a4' | 'letter'; /** the paper turned on its side */ landscape?: boolean; /** page colour (core/page-color.ts) */ bg?: string;
    /** headers and footers (a Word file's, or typed here) */ hf?: HFSet;
    /** footnotes and endnotes: their text, by the id their mark in the text carries (<sup data-fn="id">) */ notes?: DNoteText[];
    /** edits are recorded as tracked changes (Word's Track Changes) */ track?: boolean;
    /** spelling: not checked (false), and the language it is checked in (fr, en…; the app's own when not set) */ spell?: boolean; lang?: string;
    /** the first section's page numbers: where they start and how they are written */ pageStart?: number; pageFmt?: PageFmt;
    /** the works the document cites (Word's sources), each by its tag */ sources?: DSource[];
    /** how its citations and reference list are written (APA when not set) */ citeStyle?: 'apa' | 'ieee' | 'mla' | 'chicago' | 'harvard';
    /** paragraph styles made here or read from a Word file, by id (the paragraphs carry data-pstyle="id") */ styles?: DStyle[];
    /** later sections' own settings, by the id their first paragraph carries (<p data-sect="…" data-sid="id">) */ sects?: Record<string, DSect>;
    /** comments: their text and who wrote them; the words they are on carry <span data-c="id"> */ comments?: DComment[] } }
/** A work the document cites: its tag (the citation fields name it), authors (Smith, Ann; Lee, Bo), title, year and
 *  publisher. */
export interface DSource { tag: string; author: string; title: string; year: string; publisher?: string;
  /** the rest of a full reference (research/ref.ts: kind, journal, volume, pages, DOI…), kept when there is one */
  kind?: string; container?: string; volume?: string; issue?: string; pages?: string; editor?: string; edition?: string; place?: string;
  doi?: string; url?: string; isbn?: string; issn?: string; accessed?: string; number?: string; date?: string }
/** A paragraph style of the document's own: its name and how its text looks (CSS: font, size, colour, weight,
 *  alignment, spacing). */
export interface DStyle { id: string; name: string; css: string }
/** How page numbers are written: 1 2 3, i ii iii, I II III, a b c, A B C. */
export type PageFmt = 'decimal' | 'lowerRoman' | 'upperRoman' | 'lowerLetter' | 'upperLetter';
export const PAGE_FMTS: PageFmt[] = ['decimal', 'lowerRoman', 'upperRoman', 'lowerLetter', 'upperLetter'];
/** A section's own settings (Word's section): its margins (left, top, right, bottom, pt), its own headers and footers
 *  (none: the section before's go on), and its page numbers starting again at `start`, written as `fmt`.
 *  hfOff: its own headers, put away while it goes on with those of the section before. */
export interface DSect { margins?: [number, number, number, number]; hf?: HFSet; hfOff?: HFSet; start?: number; fmt?: PageFmt }
/** A comment on the text (or a reply to one, `parent`), as Word keeps them; `done`: resolved. */
export interface DComment { id: string; author: string; date?: string; html: string; parent?: string; done?: boolean }
/** A footnote's or endnote's text (rich text). */
export interface DNoteText { id: string; html: string; end?: boolean; /** its id in the Word file it was read from, while unchanged */ orig?: string }
/** A header's or footer's text as rich text, with fields for the page number (<span data-field="page">) and the number
 *  of pages (data-field="pages"). `part`: the Word file part it was read from, written back as it was until it is
 *  changed here (office/package.ts).
 *  `from`: the part its words were changed from, so what floats in it goes back where Word had it. */
export interface HFPart { html: string; part?: string; from?: string }
/** A document's headers and footers: the usual ones, and those of the first page (titlePg) and of even pages (evenOdd).
 *  top, bottom: their distance from the page's edge, in points. */
export interface HFSet { titlePg?: boolean; evenOdd?: boolean; top?: number; bottom?: number; header?: HFPart; footer?: HFPart; firstHeader?: HFPart; firstFooter?: HFPart; evenHeader?: HFPart; evenFooter?: HFPart; /** the first page's own, put away while that page has none */ off?: { header?: HFPart; footer?: HFPart } }
export const HF_KEYS = ['header', 'footer', 'firstHeader', 'firstFooter', 'evenHeader', 'evenFooter'] as const;
/** A cover that hides original page content under replaced text (not a redaction: the text stays in the file). */
export interface DCover { id: string; x: number; y: number; w: number; h: number; fill: string; /** the page's own letters under it are taken out when saved (a replaced line) */ erase?: boolean }
/** A drawing page; `title` names it as a sheet (Overview, Packet path…). */
export interface DPage { /** the slide's background is its own (picked for it alone, or set so in its file): a new design leaves it */ ownBg?: boolean; /** a slide left out when presenting (PowerPoint's Hide slide) */ hidden?: boolean; /** the PowerPoint charts on the slide read as charts that can be changed here (their parts in the file) */ charts?: string[]; /** a section of the deck starts here, with this name */ section?: string; /** the deck's design (on its first slide): fonts and colours, and its footer */ theme?: { name: string; head: string; body: string; text: string; accent: string; bg: string; footer?: string; numbers?: boolean; /** the footer's date: 'auto' (today's) or its words */ date?: string; /** no footer on the title slide, on hidden slides */ noTitle?: boolean; noHidden?: boolean }; /** the language the slide's spelling is checked in, or 'off' */ spell?: string; /** the PowerPoint slide (its part in the file it was read from) this page was made from */ slide?: string; /** how long the page was shown when the talk was rehearsed, in seconds */ secs?: number; /** how Present brings the page in */ transition?: Transition; /** what Present shows click by click: the items each click brings in or takes away */ builds?: Build[]; /** the transition or the builds were changed here (else a PowerPoint slide keeps its own) */ trEdit?: boolean; buildEdit?: boolean; /** the id each item's shape has on the PowerPoint slide it was read from (its animations go by it) */ spids?: Record<string, number>; /** the place each item's shape has in the drawing order of the PowerPoint slide it was read from */ zs?: Record<string, number>; /** items moved and picked together (PowerPoint's groups); sp: the group's own id in the file */ groups?: { items: string[]; sp?: number }[]; title?: string; legend?: { x: number; y: number }; boxes: DBox[]; texts: DText[]; notes: DNote[]; links: DLink[]; ink: DInk[]; tables: DTable[]; pics: DPic[]; frames: DFrame[]; covers: DCover[] }

export type TransitionKind = 'fade' | 'push' | 'wipe' | 'cover' | 'split' | 'zoom' | 'cut';
export interface Transition { kind: TransitionKind; dir?: 'l' | 'r' | 'u' | 'd'; ms?: number }
export interface Build { ids: string[]; /** the items this click takes away */ out?: string[]; effect: 'appear' | 'fade' | 'fly' | 'zoom'; dir?: 'l' | 'r' | 'u' | 'd' }
export const emptyPage = (): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] });

let seq = 0;
/** The text frame a written page flows its text in (Word-like documents), if it has one. */
export const flowFrame = (p: DPage | undefined): DFrame | undefined => p?.frames.find(f => f.flow);
export const uid = (prefix: 'DB:' | 'DT:' | 'DN:' | 'DL:' | 'K:' | 'TB:' | 'DP:' | 'TF:' | 'CV:') => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface BB { left: number; right: number; top: number; bottom: number }
export const bbOf = (b: DBox): BB => ({ left: b.x - b.w / 2, right: b.x + b.w / 2, top: b.y - b.h / 2, bottom: b.y + b.h / 2 });

export function isEmpty(p: DPage) {
  return !p.boxes.length && !p.texts.length && !p.notes.length && !p.links.length && !p.ink.length && !p.tables?.length && !p.pics?.length && !p.frames?.length && !p.covers?.length;
}

const cleanOrigin = <T extends { origin?: Origin }>(x: T): T => {
  const o = x.origin as unknown as Record<string, unknown> | undefined;
  if (o === undefined) return x;
  const ok = o && typeof o.file === 'string' && Number.isFinite(o.at);
  return { ...x, origin: ok ? { file: (o.file as string).slice(0, 200), ...(typeof o.where === 'string' ? { where: o.where.slice(0, 200) } : {}), at: Number(o.at) } : undefined };
};

const HEX = /^#[0-9a-f]{6}$/i;
/** A colour from a file: only #rrggbb gets through (anything else could break out of an SVG attribute). */
const colour = <T>(x: T, ...keys: string[]): T => { const o = { ...x } as Record<string, unknown>; for (const k of keys) if (o[k] !== undefined && !(typeof o[k] === 'string' && HEX.test(o[k] as string))) delete o[k]; return o as T; };
const clamp = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
/** An opacity kept from 0 to 1 (two decimals); fully solid or not a number is left out, so older files read the same. */
export const cleanOp = (v: unknown): number | undefined => { const c = clamp(v, 0, 1); return c === undefined ? undefined : Math.round(c * 100) / 100 >= 1 ? undefined : Math.round(c * 100) / 100; };
/** The Opacity field's percent (0 to 100) as an opacity; empty or unreadable is solid. */
export const opFromPercent = (s: string): number | undefined => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : cleanOp(Number(s) / 100));
const withOp = <T extends { op?: number }>(x: T): T => { const { op, ...rest } = x; const c = cleanOp(op); return (c === undefined ? rest : { ...rest, op: c }) as T; };
/** Sets (or, with none, clears) the opacity of the boxes, lines, words and strokes among ids: the Opacity field. */
export function setOpacity(p: DPage, ids: Set<string>, op: number | undefined): void {
  for (const x of [...p.boxes, ...p.links, ...p.texts, ...p.ink] as { id: string; op?: number }[]) if (ids.has(x.id)) { if (op === undefined) delete x.op; else x.op = op; }
}
/** The most of each kind of item one page may hold: a file asking for more is cut, not drawn until the app freezes. */
export const PAGE_MAX_ITEMS = 20000, INK_MAX_POINTS = 20000;
/* a stroke's points as kept: numbers only, at most INK_MAX_POINTS */
const inkPts = (pts: unknown[]) => (pts as unknown[][]).slice(0, INK_MAX_POINTS).filter(p => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite)).map(p => [p[0], p[1], Math.min(200, Math.max(0.1, (p[2] as number | undefined) ?? 2))] as [number, number, number]);
/** Rich text from a file goes through the same cleaner as pasted text; without a DOM (tests) the dangerous parts are cut. */
function cleanFrameHtml(html: string): string {
  if (typeof DOMParser !== 'undefined') return sanitizeHtml(html, true); /* links kept (never followed in the app) */
  return html.replace(/<(script|style|iframe|object|embed|svg|math|template)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<(script|iframe|object|embed|svg|math)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/javascript:/gi, '');
}

/** How far a right-angle link's middle may be moved from its natural place, in points (a page is about 600 to 1200). */
export const LINK_MAX_SHIFT = 1500;

/** A Word-style body's settings from a file: a margin that leaves room on the page, a known paper, a #rrggbb colour. */
function cleanFlow(f: unknown): DFrame['flow'] {
  if (!f || typeof f !== 'object') return undefined;
  const o = f as Record<string, unknown>;
  return {
    margin: clamp(o.margin, 0, 200) ?? 72,
    ...(Array.isArray(o.sides) && o.sides.length === 3 && o.sides.every(v => typeof v === 'number' && v >= 0 && v <= 300) ? { sides: o.sides as [number, number, number] } : {}),
    ...(typeof o.numbers === 'boolean' ? { numbers: o.numbers } : {}),
    ...(o.paper === 'a4' || o.paper === 'letter' ? { paper: o.paper } : {}),
    ...(typeof o.landscape === 'boolean' ? { landscape: o.landscape } : {}),
    ...(typeof o.bg === 'string' && HEX.test(o.bg) ? { bg: o.bg } : {}),
    ...(cleanHf(o.hf) ? { hf: cleanHf(o.hf) } : {}),
    ...(o.track === true ? { track: true } : {}),
    ...(o.spell === false ? { spell: false } : {}),
    ...(typeof o.lang === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(o.lang) ? { lang: o.lang } : {}),
    ...(Number.isInteger(o.pageStart) && (o.pageStart as number) >= 0 && (o.pageStart as number) <= 9999 ? { pageStart: o.pageStart as number } : {}),
    ...(PAGE_FMTS.includes(o.pageFmt as PageFmt) ? { pageFmt: o.pageFmt as PageFmt } : {}),
    ...(cleanSects(o.sects) ? { sects: cleanSects(o.sects) } : {}),
    ...(Array.isArray(o.styles) ? { styles: cleanStyles(o.styles) } : {}),
    ...(Array.isArray(o.sources) ? { sources: (o.sources as unknown[]).slice(0, 2000).map(x => cleanRef(x)).filter((x): x is NonNullable<ReturnType<typeof cleanRef>> => !!x).map(({ abstract: _a, keywords: _k, note: _n, lang: _l, ...x }) => x) } : {}),
    ...(['apa', 'ieee', 'mla', 'chicago', 'harvard'].includes(o.citeStyle as string) ? { citeStyle: o.citeStyle as 'apa' } : {}),
    ...(Array.isArray(o.comments) ? { comments: (o.comments as unknown[]).slice(0, 5000).filter((c): c is DComment => !!c && typeof c === 'object' && typeof (c as DComment).id === 'string' && /^[\w-]{1,40}$/.test((c as DComment).id) && typeof (c as DComment).html === 'string' && (c as DComment).html.length < 100_000).map(c => ({ id: c.id, author: String(c.author ?? '').slice(0, 80), html: cleanFrameHtml(c.html), ...(typeof c.date === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z?$/.test(c.date) ? { date: c.date } : {}), ...(typeof c.parent === 'string' && /^[\w-]{1,40}$/.test(c.parent) ? { parent: c.parent } : {}), ...(c.done === true ? { done: true } : {}) })) } : {}),
    ...(Array.isArray(o.notes) ? { notes: (o.notes as unknown[]).slice(0, 5000).filter((n): n is DNoteText => !!n && typeof n === 'object' && typeof (n as DNoteText).id === 'string' && /^[fe]?[\w-]{1,40}$/.test((n as DNoteText).id) && typeof (n as DNoteText).html === 'string' && (n as DNoteText).html.length < 200_000).map(n => ({ id: n.id, html: cleanFrameHtml(n.html), ...(n.end ? { end: true } : {}), ...(typeof n.orig === 'string' && /^\d{1,9}$/.test(n.orig) ? { orig: n.orig } : {}) })) } : {}),
  };
}
/** Paragraph styles from a file: known ids, short names, their look kept to the text properties a style has. */
export function cleanStyles(v: unknown[]): DStyle[] {
  const seen = new Set<string>();
  return v.slice(0, 200).filter((x): x is DStyle => !!x && typeof x === 'object' && typeof (x as DStyle).id === 'string' && /^[\w-]{1,80}$/.test((x as DStyle).id) && typeof (x as DStyle).name === 'string' && typeof (x as DStyle).css === 'string')
    .filter(x => !seen.has(x.id) && !!seen.add(x.id))
    .map(x => ({ id: x.id, name: x.name.replace(/[\u0000-\u001f<>]/g, '').slice(0, 60) || x.id, css: styleCss(x.css) }));
}
/** A style's look: only the properties a paragraph style holds, each a plain value. */
export function styleCss(css: string): string {
  const keep = ['font-family', 'font-size', 'color', 'font-weight', 'font-style', 'text-align', 'margin-top', 'margin-bottom', 'line-height', 'text-decoration-line'];
  return css.split(';').map(d => { const i = d.indexOf(':'); return i < 0 ? null : [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()] as [string, string]; })
    .filter((d): d is [string, string] => !!d && keep.includes(d[0]) && d[1].length < 80 && /^[\w\s#.,'"%()-]+$/.test(d[1]) && !/url|expression|javascript/i.test(d[1]))
    .map(([k, v]) => `${k}:${v}`).join(';');
}
/** Sections' own settings from a file: known ids, margins that leave room, cleaned headers, sensible numbers. */
function cleanSects(v: unknown): Record<string, DSect> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, DSect> = {};
  for (const [id, x] of Object.entries(v as Record<string, unknown>).slice(0, 500)) {
    if (!/^[\w-]{1,40}$/.test(id) || !x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>, d: DSect = {};
    if (Array.isArray(o.margins) && o.margins.length === 4 && o.margins.every(n => typeof n === 'number' && n >= 0 && n <= 300) && (o.margins[0] as number) + (o.margins[2] as number) <= 500 && (o.margins[1] as number) + (o.margins[3] as number) <= 500) d.margins = o.margins as [number, number, number, number];
    const hf = cleanHf(o.hf), away = cleanHf(o.hfOff); if (hf) d.hf = hf; if (away) d.hfOff = away;
    if (Number.isInteger(o.start) && (o.start as number) >= 0 && (o.start as number) <= 9999) d.start = o.start as number;
    if (PAGE_FMTS.includes(o.fmt as PageFmt)) d.fmt = o.fmt as PageFmt;
    out[id] = d;
  }
  return Object.keys(out).length ? out : undefined;
}
/** Headers and footers from a file: rich text cleaned and capped, a known part name, distances that fit a page. */
function cleanHf(v: unknown): HFSet | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>, out: HFSet = {};
  const name = (x: unknown): x is string => typeof x === 'string' && /^word\/[\w.-]{1,64}\.xml$/.test(x);
  const part = (v2: unknown): HFPart | undefined => {
    const p = v2 as { html?: unknown; part?: unknown; from?: unknown } | undefined;
    if (!p || typeof p !== 'object' || typeof p.html !== 'string' || p.html.length > 400_000) return undefined;
    return { html: cleanFrameHtml(p.html), ...(name(p.part) ? { part: p.part } : {}), ...(name(p.from) ? { from: p.from } : {}) };
  };
  for (const k of HF_KEYS) { const p = part(o[k]); if (p) out[k] = p; }
  const off = (o.off && typeof o.off === 'object' ? o.off : {}) as Record<string, unknown>, oh = part(off.header), of = part(off.footer);
  if (oh || of) out.off = { ...(oh ? { header: oh } : {}), ...(of ? { footer: of } : {}) };
  if (o.titlePg === true) out.titlePg = true;
  if (o.evenOdd === true) out.evenOdd = true;
  const top = clamp(o.top, 0, 300), bottom = clamp(o.bottom, 0, 300);
  if (top !== undefined) out.top = top; if (bottom !== undefined) out.bottom = bottom;
  return out.off || HF_KEYS.some(k => out[k]) ? out : undefined;
}

/** Light validation of JSON read from a file, so a damaged or crafted drawing cannot break the editor or run anything:
 *  rich text is cleaned, colours must be #rrggbb, sizes are kept positive and sane, and lists are capped. */
/* (a picture's link, as read from a file: only a web or mail address, or a page of this file, never script) */
const PIC_HREF = /^(?:https?:\/\/[^\s"<>]{1,2000}|mailto:[^\s"<>]{1,2000}|#page=\d{1,6})$/i;

export function sanitizePage(raw: unknown): DPage {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const arr = <T>(k: string, ok: (x: Record<string, unknown>) => boolean) =>
    (Array.isArray(r[k]) ? (r[k] as unknown[]).slice(0, PAGE_MAX_ITEMS) : []).filter((x): x is T => !!x && typeof x === 'object' && ok(x as Record<string, unknown>)) as T[];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const str = (v: unknown) => typeof v === 'string';
  const pos = (v: unknown) => num(v) && (v as number) > 0;
  const size = <T extends { fs?: number; size?: number }>(x: T): T => ({ ...x, ...(x.fs !== undefined ? { fs: clamp(x.fs, 4, 400) } : {}), ...(x.size !== undefined ? { size: clamp(x.size, 4, 400) } : {}) });
  const port = (q: unknown) => { const o = q as { u?: unknown; v?: unknown } | undefined; return o && num(o.u) && num(o.v) ? { u: clamp(o.u, -1, 1)!, v: clamp(o.v, -1, 1)! } : undefined; };
  const boxes = arr<DBox>('boxes', x => str(x.id) && num(x.x) && num(x.y) && pos(x.w) && pos(x.h));
  const ids = new Set(boxes.map(b => b.id));
  return {
    ...(typeof r.title === 'string' && r.title.trim() ? { title: r.title.slice(0, 60) } : {}),
    ...(r.hidden === true ? { hidden: true } : {}),
    ...(r.ownBg === true ? { ownBg: true } : {}),
    ...(() => { const th = r.theme as Record<string, unknown> | undefined; const font = (v: unknown) => typeof v === 'string' && /^[\p{L}\p{N}_ .-]{1,40}$/u.test(v); return th && typeof th === 'object' && font(th.head) && font(th.body) && [th.text, th.accent, th.bg].every(c => typeof c === 'string' && HEX.test(c)) ? { theme: { name: String(th.name ?? '').replace(/[<>]/g, '').slice(0, 40), head: th.head as string, body: th.body as string, text: th.text as string, accent: th.accent as string, bg: th.bg as string, ...(typeof th.footer === 'string' ? { footer: th.footer.slice(0, 200) } : {}), ...(th.numbers === true ? { numbers: true } : {}), ...(typeof th.date === 'string' && th.date ? { date: th.date.slice(0, 60) } : {}), ...(th.noTitle === true ? { noTitle: true } : {}), ...(th.noHidden === true ? { noHidden: true } : {}) } } : {}; })(),
    ...(Array.isArray(r.charts) ? { charts: (r.charts as unknown[]).filter((c): c is string => typeof c === 'string' && /^ppt\/charts\/[\w.-]{1,60}\.xml$/.test(c)).slice(0, 200) } : {}),
    ...(typeof r.section === 'string' && r.section.trim() ? { section: r.section.replace(/[\u0000-\u001f<>]/g, '').slice(0, 60) } : {}),
    ...(() => { const tr = r.transition as Record<string, unknown> | undefined; return tr && typeof tr === 'object' && ['fade', 'push', 'wipe', 'cover', 'split', 'zoom', 'cut'].includes(tr.kind as string) ? { transition: { kind: tr.kind as TransitionKind, ...(['l', 'r', 'u', 'd'].includes(tr.dir as string) ? { dir: tr.dir as 'l' } : {}), ...(num(tr.ms) ? { ms: clamp(tr.ms, 0, 5000) } : {}) } } : {}; })(),
    ...(Array.isArray(r.builds) ? { builds: (r.builds as Record<string, unknown>[]).slice(0, 200).filter(b => b && Array.isArray(b.ids) && ['appear', 'fade', 'fly', 'zoom'].includes(b.effect as string)).map(b => ({ ids: (b.ids as unknown[]).filter((i): i is string => typeof i === 'string').slice(0, 200).map(i => i.slice(0, 80)), ...(Array.isArray(b.out) && b.out.length ? { out: (b.out as unknown[]).filter((i): i is string => typeof i === 'string').slice(0, 200).map(i => i.slice(0, 80)) } : {}), effect: b.effect as 'fade', ...(['l', 'r', 'u', 'd'].includes(b.dir as string) ? { dir: b.dir as 'l' } : {}) })) } : {}),
    ...(r.trEdit === true ? { trEdit: true } : {}), ...(r.buildEdit === true ? { buildEdit: true } : {}),
    ...(r.spids && typeof r.spids === 'object' && !Array.isArray(r.spids) ? { spids: Object.fromEntries(Object.entries(r.spids).slice(0, PAGE_MAX_ITEMS).filter(([k, v]) => k.length <= 80 && Number.isInteger(v) && v > 0 && v < 2 ** 31)) } : {}),
    ...(r.zs && typeof r.zs === 'object' && !Array.isArray(r.zs) ? { zs: Object.fromEntries(Object.entries(r.zs).slice(0, PAGE_MAX_ITEMS).filter(([k, v]) => k.length <= 80 && Number.isInteger(v) && v > 0 && v < 2 ** 31)) } : {}),
    ...(typeof r.spell === 'string' && /^(off|[a-z]{2})$/.test(r.spell) ? { spell: r.spell } : {}),
    ...(Array.isArray(r.groups) ? { groups: (r.groups as Record<string, unknown>[]).slice(0, 500).filter(g => g && Array.isArray(g.items)).map(g => ({ items: (g.items as unknown[]).filter((i): i is string => typeof i === 'string').slice(0, 500).map(i => i.slice(0, 80)), ...(Number.isInteger(g.sp) && (g.sp as number) > 0 && (g.sp as number) < 2 ** 31 ? { sp: g.sp as number } : {}) })).filter(g => g.items.length > 1) } : {}),
    ...(typeof r.slide === 'string' && /^ppt\/slides\/[\w.-]{1,80}\.xml$/.test(r.slide) ? { slide: r.slide } : {}),
    ...(typeof r.secs === 'number' && Number.isFinite(r.secs) && r.secs > 0 && r.secs < 86400 ? { secs: Math.round(r.secs) } : {}),
    ...(r.legend && typeof r.legend === 'object' && num((r.legend as { x: unknown }).x) && num((r.legend as { y: unknown }).y) ? { legend: { x: (r.legend as { x: number }).x, y: (r.legend as { y: number }).y } } : {}),
    // a page jump is a whole page number (1.5 would point at no page and break putting the drawing into the PDF)
    // fill 'none' (a see-through shape) is kept as well as a colour
    boxes: boxes.map(b => withOp(cleanOrigin(size({ ...colour({ ...b, text: String(b.text ?? ''), shape: (b.shape || 'box') as Shape, go: Number.isInteger(b.go) && b.go! >= 1 ? b.go : undefined }, 'color', 'fill'), ...(b.fill === 'none' ? { fill: 'none' } : {}) })))),
    texts: arr<DText>('texts', x => str(x.id) && num(x.x) && num(x.y)).map(t => withOp(cleanOrigin(size(colour({ ...t, text: String(t.text ?? '') }, 'color'))))),
    notes: arr<DNote>('notes', x => str(x.id) && num(x.x) && num(x.y)).map(n => ({ ...n, text: String(n.text ?? '') })),
    links: arr<DLink>('links', x => str(x.id) && ids.has(x.a as string) && ids.has(x.b as string)).map(l => (l.proto !== undefined || l.pend !== undefined || l.pdown !== undefined ? { ...l, proto: typeof l.proto === 'string' && /^[a-z-]{2,10}$/.test(l.proto) ? l.proto : undefined, pend: l.pend === 'a' || l.pend === 'b' ? l.pend : undefined, pdown: l.pdown === true ? true : undefined } : l)).map(l => colour({ ...l, lt: l.lt === undefined || (typeof l.lt === 'string' && /^[a-z0-9]{1,8}$/.test(l.lt)) ? l.lt : undefined, ja: port(l.ja), jb: port(l.jb), ...(l.width !== undefined ? { width: clamp(l.width, 0.25, 40) } : {}), ...(l.em !== undefined ? { em: clamp(l.em, -LINK_MAX_SHIFT, LINK_MAX_SHIFT) } : {}) }, 'color')).map(withOp),
    // every row as wide as the column list, so no cell is drawn outside the table
    tables: arr<DTable>('tables', x => str(x.id) && num(x.x) && num(x.y) && Array.isArray(x.rows) && Array.isArray(x.cols) && (x.cols as unknown[]).length > 0).map(t => {
      const cols = t.cols.slice(0, TABLE_MAX_COLS).map(w => (Number.isFinite(w) && w > 0 ? Number(w) : 80));
      return cleanOrigin(size({ ...t, cols, rows: t.rows.slice(0, TABLE_MAX_ROWS).map(r => { const row = (Array.isArray(r) ? r : []).slice(0, cols.length).map(c => String(c ?? '')); while (row.length < cols.length) row.push(''); return row; }), header: !!t.header }));
    }),
    pics: arr<DPic>('pics', x => str(x.id) && num(x.x) && num(x.y) && pos(x.w) && pos(x.h) && typeof x.src === 'string' && /^data:image\/(png|jpeg);base64,/.test(x.src as string)).map(cleanOrigin).map(q => (q.href === undefined || (typeof q.href === 'string' && PIC_HREF.test(q.href)) ? q : (({ href: _h, ...rest }) => { void _h; return rest; })(q))).map(q => { if (q.media === undefined || (typeof q.media === 'string' && /^ppt\/media\/[\w.-]{1,80}$/.test(q.media))) return q; const { media: _m, ...rest } = q; void _m; return rest; }),
    frames: arr<DFrame>('frames', x => str(x.id) && num(x.x) && num(x.y) && pos(x.w) && typeof x.html === 'string').map(f => colour({ ...f, html: cleanFrameHtml(f.html), h: Number.isFinite(f.h) && f.h > 0 ? f.h : 20, flow: cleanFlow(f.flow), ph: typeof f.ph === 'string' && /^[a-zA-Z]{1,20}(:\d{1,10})?$/.test(f.ph) ? f.ph : undefined, src: typeof f.src === 'string' && (/^ppt\/slide(Masters|Layouts)\/[\w.-]{1,60}\.xml#\d{1,10}$/.test(f.src) || /^ppt\/charts\/[\w.-]{1,60}\.xml$/.test(f.src)) ? f.src : undefined, mEdit: f.mEdit === true ? true : undefined }, 'fill', 'border')),
    covers: arr<DCover>('covers', x => str(x.id) && num(x.x) && num(x.y) && pos(x.w) && pos(x.h)).map(c => ({ ...c, fill: HEX.test(c.fill) ? c.fill : '#FFFFFF' })),
    ink: arr<DInk>('ink', x => str(x.id) && Array.isArray(x.pts)).map(k => withOp(colour({ ...k, dash: k.dash === 'dash' || k.dash === 'dot' ? k.dash : undefined, col: typeof k.col === 'string' && HEX.test(k.col) ? k.col : '#16181D', pts: inkPts(k.pts), holes: k.fill && Array.isArray(k.holes) ? k.holes.filter(Array.isArray).slice(0, 2000).map(inkPts).filter(h => h.length > 2) : undefined }, 'fill'))),
  };
}

/** Every page read from older files gets the newer lists too. */
export const normalizePage = (p: Partial<DPage>): DPage => ({ ...emptyPage(), ...p });

/** Table grid limits (TopoDraw 2.9.2 DR292: 200 rows x 30 columns, with a message for what is cut). */
export const TABLE_MAX_ROWS = 200, TABLE_MAX_COLS = 30;

/** Quote-aware TSV parse (Excel copies cells with tabs; a cell with a tab or newline is quoted). */
export function parseTsv(text: string): { rows: string[][]; cut: string } {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const t = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"' && cell === '') q = true;
    else if (c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); rows.push(row);
  const width = Math.max(...rows.map(r => r.length));
  let cut = '';
  if (rows.length > TABLE_MAX_ROWS || width > TABLE_MAX_COLS) cut = `Only the first ${Math.min(rows.length, TABLE_MAX_ROWS)} rows and ${Math.min(width, TABLE_MAX_COLS)} columns were kept (the paste had ${rows.length} x ${width}).`;
  const W = Math.min(width, TABLE_MAX_COLS);
  return { rows: rows.slice(0, TABLE_MAX_ROWS).map(r => [...r.slice(0, W), ...Array(Math.max(0, W - r.length)).fill('')]), cut };
}
