// Universal Compare: any file PDFBrick opens, written out as plain lines in a fixed order, so two versions of it can be
// compared line by line like configs. A sheet becomes one line per cell, a drawing one line per box and link, a
// bank statement one line per entry; binary formats become their readable content (fields, layers, rows), never bytes.
import type { DPage } from '../draw/model';
import { t, tn, currentLang } from '../i18n/i18n';

export const MAX = 60_000;
const short = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** A file as lines, and what was left out of them (said in Compare and its report, never silently). */
export interface Canon { lines: string[]; cut: string[] }

// Hidden values (a DICOM patient's name) are compared by a token: the same value gives the same token within this
// session, so a change still shows, but the token says nothing about the value and means nothing after a restart.
let secret: CryptoKey | null = null;
async function token(v: string) {
  secret ??= await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', secret, new TextEncoder().encode(v)));
  // 64 bits: two different values sharing a token (and hiding a change) is not a real risk even in a large set
  return [...sig.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** A drawing page as lines: boxes by name, links by the names they join, free text and tables, sorted. Positions are
 *  left out unless asked for (moving a box is not a change in what the drawing says, but sometimes it matters). */
export function drawingLines(p: DPage, label = '', positions = false): string[] {
  // a box by its whole text: two ports both starting "Port" are told apart by the lines under it
  const name = new Map(p.boxes.map(b => [b.id, (b.text || b.icon || b.shape).replace(/\n/g, ' / ')]));
  const at = (b: { x: number; y: number; w: number; h: number }) => (positions ? ` at ${Math.round(b.x)},${Math.round(b.y)} size ${Math.round(b.w)}×${Math.round(b.h)}` : '');
  const out = [
    ...p.boxes.map(b => `${label}box ${JSON.stringify(b.text.replace(/\n/g, ' / '))}${b.icon ? ` (${b.icon})` : b.shape !== 'box' ? ` (${b.shape})` : ''}${Object.entries(b.props ?? {}).filter(([, v]) => v).map(([k, v]) => ` ${k}=${v}`).join('')}${at(b)}`),
    // the arrowheads say which way it points: reversing them is a change
    ...p.links.map(l => `${label}link ${JSON.stringify(name.get(l.a) ?? '?')} ${l.arrow === 'to' ? '→' : l.arrow === 'from' ? '←' : l.arrow === 'both' ? '↔' : '–'} ${JSON.stringify(name.get(l.b) ?? '?')}${l.lt ? ` [${l.lt}]` : ''}${l.label ? ` "${l.label}"` : ''}`),
    ...p.texts.map(t => `${label}text ${JSON.stringify(t.text.replace(/\n/g, ' / '))}`),
    // each table by its number, each cell quoted: a row moved to another table, or "A | B" in one cell against A and
    // B in two, reads differently
    ...p.tables.flatMap((t, ti) => t.rows.map((r, i) => `${label}table ${ti + 1} row ${i + 1}: ${r.map(c => JSON.stringify(c)).join(' | ')}`)),
    ...p.notes.map(n => `${label}note ${JSON.stringify(n.text)}`),
  ];
  return out.sort();
}

/** The lines Compare uses for a file whose own text is not lines (a binary or structured format), or null when the
 *  file is plain text or a PDF/Office file the caller already handles. */
/** A 3D model's lines: its triangles and how far it reaches on each axis (none for a model with no points). */
export function meshLines(m: { pos: ArrayLike<number>; tri: ArrayLike<number> }): string[] {
  if (!m.pos.length) return [`triangles ${m.tri.length / 3}`, 'no vertices'];
  const xs = (k: number) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); hi = Math.max(hi, m.pos[i]); } return `${lo.toFixed(3)} to ${hi.toFixed(3)}`; };
  return [`triangles ${m.tri.length / 3}`, `x ${xs(0)}`, `y ${xs(1)}`, `z ${xs(2)}`];
}
/** One web request of a HAR file (its size left out when the file never recorded it). */
export const harLine = (e: { method: string; host: string; path: string; status: number; type: string; size: number }) => `${e.method} ${e.host}${e.path} → ${e.status || 'failed'} ${e.type}${e.size >= 0 ? ` ${(e.size / 1024).toFixed(1)} KB` : ''}`;

export async function canonicalLines(name: string, bytes: Uint8Array, positions = false): Promise<string[] | null> {
  return (await canonical(name, bytes, positions))?.lines ?? null;
}

/** canonicalLines, with what had to be cut short. */
export async function canonical(name: string, bytes: Uint8Array, positions = false): Promise<Canon | null> {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const cut: string[] = [];
  let longCells = 0;
  const lines = await linesFor(ext, name, bytes, (v, n) => { if (v.length > (n ?? 300)) longCells++; return short(v, n); }, positions);
  if (!lines) return null;
  if (longCells) cut.push(tn(longCells, '{name}: {n} long value is compared by the first 300 characters only', '{name}: {n} long values are compared by the first 300 characters only', { name }));
  if (lines.length > MAX) cut.push(t('{name}: only the first {max} of {all} lines are compared', { name, max: MAX.toLocaleString(currentLang()), all: lines.length.toLocaleString(currentLang()) }));
  return { lines: lines.slice(0, MAX), cut };
}

async function linesFor(ext: string, name: string, b: Uint8Array, short: (s: string, n?: number) => string, positions: boolean): Promise<string[] | null> {
  const { runReader } = await import('../formats/run-reader');
  if (['xlsx', 'xlsm'].includes(ext)) {
    const { readXlsx, unkey } = await import('../office/sheet-io');
    const { colName } = await import('../office/formula');
    return readXlsx(b).flatMap(s => [...s.cells].filter(([, v]) => v !== '')
      .map(([k, v]) => { const [r, c] = unkey(k); return { r, c, line: `${s.name}!${colName(c)}${r + 1} = ${short(v.replace(/^'/, ''))}` }; })
      .sort((x, y) => x.r - y.r || x.c - y.c).map(x => x.line));
  }
  if (ext === 'vsdx') {
    const { readVsdx } = await import('../draw/visio');
    return readVsdx(b).flatMap(p => drawingLines(p.page, `${p.name}: `, positions));
  }
  if (ext === 'dcm' || ext === 'dicom') {
    const d = await runReader('dicom', b, name);
    // patient fields are compared by whether they changed (a token), never written out
    const out: string[] = [];
    for (const t of d.tags) out.push(`${t.tag} ${t.name}: ${t.patient ? `(patient detail, hidden; token ${await token(t.value)})` : short(t.value)}`);
    return out;
  }
  if (ext === 'psd' || ext === 'psb') {
    const p = await runReader('psd', b, name);
    return [`size ${p.w} × ${p.h}`, `colour ${p.mode}, ${p.depth} bits`, ...p.layers.map((l, i) => `layer ${i + 1}: ${l}`)];
  }
  if (['sav', 'zsav', 'dta'].includes(ext)) {
    const d = await runReader('stats', b, name);
    return [...d.vars.map(v => `variable ${v.name}: ${v.label} (${v.type})${v.values ? ` ${v.values}` : ''}`), ...d.rows.map(r => r.join(' | '))];
  }
  if (ext === 'parquet') return (await runReader('parquet', b, name)).rows.map(r => r.join(' | '));
  if (['mobi', 'azw', 'azw3', 'prc'].includes(ext)) {
    const m = await runReader('mobi', b, name);
    const t = new DOMParser().parseFromString(m.html, 'text/html').body;
    return [`title ${m.title}`, ...[...t.querySelectorAll('h1,h2,h3,p,li')].map(e => e.textContent?.trim() ?? '').filter(Boolean)];
  }
  if (ext === 'cbz') {
    const c = await runReader('cbz', b, name);
    const { sha } = await import('./hash');
    const out = [`title ${c.title}`];
    for (const p of c.pages) out.push(`page ${p.name}: ${p.bytes.length} bytes, sha256 ${(await sha('SHA-256', p.bytes)).slice(0, 16)}`);
    return out;
  }
  if (['stl', 'obj', 'glb'].includes(ext)) {
    return meshLines(await runReader('mesh', b, name));
  }
  if (ext === 'har') return (await runReader('har', b, name)).entries.map(harLine);
  if (['graphml', 'gexf'].includes(ext)) {
    const g = await runReader('graph', b, name), label = new Map(g.nodes.map(n => [n.id, n.label]));
    return [...g.nodes.map(n => `node ${JSON.stringify(n.label)}${n.group ? ` (${n.group})` : ''}`), ...g.edges.map(e => `edge ${JSON.stringify(label.get(e.a) ?? e.a)} – ${JSON.stringify(label.get(e.b) ?? e.b)}${e.label ? ` "${e.label}"` : ''}`)].sort();
  }
  if (ext === 'ged') {
    const g = await runReader('gedcom', b, name);
    const { gedcomRows } = await import('../formats/cheap');
    const r = gedcomRows(g);
    return [...r.people.slice(1).map(x => `person ${x.slice(1).join(' | ')}`), ...r.families.slice(1).map(x => `family ${x.slice(1).join(' | ')}`)].sort();
  }
  if (ext === 'camt' || ext === 'camt053') return (await runReader('camt', b, name)).rows.slice(1).map(r => r.join(' | '));
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ['cr2', 'cr3', 'nef', 'nrw', 'arw', 'dng', 'orf', 'rw2', 'raf', 'pef', 'srw'].includes(ext)) {
    const { sha } = await import('./hash');
    const out = [`bytes ${b.length}`, `sha256 ${await sha('SHA-256', b)}`];
    try {
      const { readExif } = await import('../formats/exif');
      const ex = ['png'].includes(ext) ? null : (ext === 'jpg' || ext === 'jpeg' ? readExif(b) : (await runReader('raw', b, name)).exif);
      if (ex) out.push(...Object.entries(ex as Record<string, unknown>).filter(([, v]) => typeof v === 'string' || typeof v === 'number').map(([k, v]) => `${k}: ${v}`));
    } catch { /* a picture without readable details is compared by its bytes */ }
    return out;
  }
  return null;
}
