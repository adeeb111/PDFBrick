// TopoDraw page model, ported from Topogram's TopoDraw (data model in the TopoDraw feature spec).
// The JSON shape matches TopoDraw's ED.dg page so drawings can move between the two apps.
// Units are PDF points of the displayed page, origin top left.

export type Shape = 'box' | 'circle' | 'router' | 'server' | 'switch' | 'cloud' | 'stamp';
export interface Port { u: number; v: number }           // spot on a box edge, -1..1 across and down

export interface DBox {
  id: string; text: string; shape: Shape;
  x: number; y: number; w: number; h: number;              // centre and size
  color?: string; fill?: string; fs?: number;
  b?: boolean; i?: boolean;
  props?: Record<string, string>;                          // object fields: interfaces, addresses, part numbers…
  lock?: boolean; layer?: 'drawing' | 'notes';
  /** Clicking the box goes to this page (1-based): in Present, and as a link in the saved PDF. */
  go?: number;
  /** A device icon (glyphs.ts) drawn in place of the box, its name under it. */
  icon?: string;
  origin?: Origin;
}
/** Where a piece came from when it was copied in (a chart from a spreadsheet, packets from a capture, a table read from
 *  a photo): shown in Inspect ▸ Sources so a number in a report can always be traced back. Not a link: see LiveRef. */
export interface Origin { file: string; where?: string; at: number }
/** A Live Brick: this item shows a project workbook's cell or chart and updates with it. */
export interface LiveRef { book: string; sheet: string; /** the sheet's lasting id (a rename keeps it); older items have only the name */ sheetId?: string; range: { r: number; c: number; r2: number; c2: number }; chart?: { type: 'bar' | 'line' | 'pie'; title: string; w: number; h: number } }
export interface DText { id: string; text: string; x: number; y: number; size?: number; color?: string; b?: boolean; mono?: boolean; layer?: 'drawing' | 'notes'; live?: LiveRef; origin?: Origin }
export interface DNote { id: string; text: string; x: number; y: number }
export interface DLink {
  id: string; a: string; b: string; label?: string; color?: string; width?: number;
  dash?: '' | 'dash' | 'dot'; arrow?: '' | 'to' | 'from' | 'both'; curve?: '' | 'elbow';
  em?: number;                                             // right-angle middle shift
  ja?: Port; jb?: Port;
  radio?: boolean;                                         // a wireless (radio) link: drawn as waves, not a cable
  lt?: string;                                             // a TopoDraw link type (linktypes.ts): its colour, dash, weight
}
export interface DInk {
  id: string; col: string; kind: 'pen' | 'marker' | 'hl' | 'arrow';
  straight?: boolean;                                      // drawn point to point, not smoothed (CAD lines, area sides)
  pts: [number, number, number][];                         // x, y, width
  lock?: boolean; layer?: 'drawing' | 'notes';
}
/** A table (TopoDraw "Add > Table" or a paste from Excel). Top-left placed; widths per column. */
export interface DTable { id: string; x: number; y: number; cols: number[]; rows: string[][]; header: boolean; fs?: number; lock?: boolean; layer?: 'drawing' | 'notes'; origin?: Origin }
/** A picture (pasted screenshot or imported image / icon). `src` is a PNG or JPEG data URI. */
export interface DPic { id: string; x: number; y: number; w: number; h: number; src: string; lock?: boolean; layer?: 'drawing' | 'notes'; live?: LiveRef; origin?: Origin }
/** A Word-style text box (Edit workspace). `html` is sanitized rich text; 1 CSS px = 1 pt. */
export interface DFrame { id: string; x: number; y: number; w: number; h: number; html: string; border?: string; fill?: string; lock?: boolean; layer?: 'drawing' | 'notes';
  /** A Word-style document body: flows over as many pages as it needs (page 0 holds it; margin in pt). */
  flow?: { margin: number; numbers?: boolean; paper?: 'a4' | 'letter'; /** page colour (core/page-color.ts) */ bg?: string } }
/** A cover that hides original page content under replaced text (not a redaction: the text stays in the file). */
export interface DCover { id: string; x: number; y: number; w: number; h: number; fill: string }
/** A drawing page; `title` names it as a sheet (Overview, Packet path…). */
export interface DPage { title?: string; legend?: { x: number; y: number }; boxes: DBox[]; texts: DText[]; notes: DNote[]; links: DLink[]; ink: DInk[]; tables: DTable[]; pics: DPic[]; frames: DFrame[]; covers: DCover[] }

export const emptyPage = (): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] });

let seq = 0;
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

/** Light validation of JSON read from a file, so a damaged drawing cannot break the editor. */
export function sanitizePage(raw: unknown): DPage {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const arr = <T>(k: string, ok: (x: Record<string, unknown>) => boolean) =>
    (Array.isArray(r[k]) ? (r[k] as unknown[]) : []).filter((x): x is T => !!x && typeof x === 'object' && ok(x as Record<string, unknown>)) as T[];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const str = (v: unknown) => typeof v === 'string';
  const boxes = arr<DBox>('boxes', x => str(x.id) && num(x.x) && num(x.y) && num(x.w) && num(x.h));
  const ids = new Set(boxes.map(b => b.id));
  return {
    ...(typeof r.title === 'string' && r.title.trim() ? { title: r.title.slice(0, 60) } : {}),
    ...(r.legend && typeof r.legend === 'object' && num((r.legend as { x: unknown }).x) && num((r.legend as { y: unknown }).y) ? { legend: { x: (r.legend as { x: number }).x, y: (r.legend as { y: number }).y } } : {}),
    boxes: boxes.map(b => cleanOrigin({ ...b, text: String(b.text ?? ''), shape: (b.shape || 'box') as Shape })),
    texts: arr<DText>('texts', x => str(x.id) && num(x.x) && num(x.y)).map(t => cleanOrigin({ ...t, text: String(t.text ?? '') })),
    notes: arr<DNote>('notes', x => str(x.id) && num(x.x) && num(x.y)).map(n => ({ ...n, text: String(n.text ?? '') })),
    links: arr<DLink>('links', x => str(x.id) && ids.has(x.a as string) && ids.has(x.b as string)).map(l => (l.lt === undefined || (typeof l.lt === 'string' && /^[a-z0-9]{1,8}$/.test(l.lt)) ? l : { ...l, lt: undefined })),
    tables: arr<DTable>('tables', x => str(x.id) && num(x.x) && num(x.y) && Array.isArray(x.rows) && Array.isArray(x.cols)).map(t => cleanOrigin({ ...t, rows: t.rows.map(r => (Array.isArray(r) ? r : []).map(c => String(c ?? ''))), cols: t.cols.map(w => (Number.isFinite(w) ? Number(w) : 80)), header: !!t.header })),
    pics: arr<DPic>('pics', x => str(x.id) && num(x.x) && num(x.y) && num(x.w) && num(x.h) && typeof x.src === 'string' && /^data:image\/(png|jpeg);base64,/.test(x.src as string)).map(cleanOrigin),
    frames: arr<DFrame>('frames', x => str(x.id) && num(x.x) && num(x.y) && num(x.w) && typeof x.html === 'string').map(f => ({ ...f, h: Number.isFinite(f.h) ? f.h : 20 })),
    covers: arr<DCover>('covers', x => str(x.id) && num(x.x) && num(x.y) && num(x.w) && num(x.h)).map(c => ({ ...c, fill: /^#[0-9a-f]{6}$/i.test(c.fill) ? c.fill : '#FFFFFF' })),
    ink: arr<DInk>('ink', x => str(x.id) && Array.isArray(x.pts)).map(k => ({ ...k, pts: k.pts.filter(p => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite)).map(p => [p[0], p[1], p[2] ?? 2] as [number, number, number]) })),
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
