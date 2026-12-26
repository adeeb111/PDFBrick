// The kinds of file that are neither a document nor plain text (a database, a map, a capture, a bank statement, a
// drawing) as Markdown: tables and lists of what is in them, from the readers PDFBrick opens them with.
import { t, tn } from '../i18n/i18n';
import { runReader } from './run-reader';
import type { In } from './to-markdown';
import type { DPage } from '../draw/model';

export const DATA = ['ofx', 'qfx', 'qif', 'camt', 'camt053', 'gpx', 'kml', 'geojson', 'bib', 'ris', 'fasta', 'fa', 'fna', 'faa', 'ffn', 'parquet', 'sav', 'zsav', 'dta', 'sqlite', 'sqlite3', 'db3', 'har', 'graphml', 'gexf', 'opml', 'ged', 'vsdx', 'dxf', 'pcap', 'pcapng', 'cap'];
/** Pictures: read for their words, and kept when they have few. */
export const PICTURES = ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'avif', 'ico', 'heic', 'heif', 'svg', 'psd', 'psb', 'cr2', 'cr3', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'dng', 'orf', 'rw2', 'raf', 'pef', 'srw', '3fr', 'iiq', 'erf', 'kdc', 'mrw', 'x3f'];
/** With no text and no picture in them that could be read. */
const NEVER: Record<string, () => string> = { stl: () => t('a 3D model'), obj: () => t('a 3D model'), glb: () => t('a 3D model'), dcm: () => t('a medical image'), dicom: () => t('a medical image') };
export const neverText = (ext: string) => NEVER[ext]?.();

const line = (s: string) => s.replace(/\s+/g, ' ').replace(/</g, '&lt;').trim();
const part = (name: string, md: string) => `## ${line(name).replace(/([\\*_`[\]])/g, '\\$1')}\n\n${md || `*${t('Empty')}*\n`}`;
const words = (p: DPage) => [...p.boxes.map(b => ({ x: b.x - b.w / 2, y: b.y - b.h / 2, s: b.text ?? '' })), ...p.texts.map(x => ({ x: x.x, y: x.y, s: x.text }))].filter(x => x.s.trim()).sort((a, b) => Math.round(a.y / 12) - Math.round(b.y / 12) || a.x - b.x).map(x => `- ${line(x.s)}\n`).join('');

export async function dataMarkdown(f: In, ext: string, table: (rows: string[][]) => string, notes: string[]): Promise<string> {
  const read = <K extends Parameters<typeof runReader>[0]>(k: K) => runReader(k, f.bytes, f.name);
  switch (ext) {
    case 'ofx': case 'qfx': return table((await read('ofx')).rows);
    case 'qif': return table(await read('qif'));
    case 'camt': case 'camt053': return table((await read('camt')).rows);
    case 'fasta': case 'fa': case 'fna': case 'faa': case 'ffn': return table(await read('fasta'));
    case 'parquet': { const p = await read('parquet'); if (p.total > p.rows.length - 1) notes.push(t('{sheet} has {rows} rows: the first {n} are here.', { sheet: f.name, rows: p.total, n: p.rows.length - 1 })); return table(p.rows); }
    case 'sav': case 'zsav': case 'dta': return table((await read('stats')).rows);
    case 'gpx': case 'kml': case 'geojson': {
      const P = await import('./parse'), { decodeText } = await import('./registry'), shapes = ext === 'geojson' ? (await read('geojson')).shapes : (ext === 'gpx' ? P.gpx : P.kml)(decodeText(f.bytes));
      return table([[t('Name'), t('Kind'), t('Points'), t('Latitude'), t('Longitude')], ...shapes.map(s => [s.name, { point: t('Place'), line: t('Route'), area: t('Area') }[s.kind], String(s.pts.length), String(s.pts[0]?.[1] ?? ''), String(s.pts[0]?.[0] ?? '')])]);
    }
    case 'bib': case 'ris': { const { refs } = await read('refs'); return refs.map(r => `- ${line([r.authors.join('; '), r.year && `(${r.year})`, r.title && `**${r.title}**`, r.venue, r.volume, r.pages, r.doi && `doi:${r.doi}`, !r.doi && r.url].filter(Boolean).join(' '))}\n`).join(''); }
    case 'opml': { const o = await read('opml'); type O = (typeof o.items)[number]; const list = (xs: O[], pad = ''): string => xs.map(x => `${pad}- ${line(x.text || x.url)}${x.url && x.text ? ` <${x.url.replace(/[<>\s]/g, '')}>` : ''}${x.note ? `: ${line(x.note)}` : ''}\n${list(x.kids, `${pad}  `)}`).join(''); return `${o.title ? `# ${line(o.title)}\n\n` : ''}${list(o.items)}`; }
    case 'ged': { const g = (await import('./cheap')).gedcomRows(await read('gedcom')); return `${part(t('People'), table(g.people))}\n${part(t('Families'), table(g.families))}`; }
    case 'graphml': case 'gexf': { const g = await read('graph'), name = new Map(g.nodes.map(n => [n.id, n.label || n.id])); if ((g.totalNodes ?? 0) > g.nodes.length || (g.totalEdges ?? 0) > g.edges.length) notes.push(t('It is large: only its first {n} nodes are here.', { n: g.nodes.length })); return `${part(t('Nodes'), g.nodes.map(n => `- ${line(name.get(n.id)!)}\n`).join(''))}\n${part(t('Edges'), g.edges.map(e => `- ${line(name.get(e.a) ?? e.a)} ${e.directed ?? g.directed ? '→' : '–'} ${line(name.get(e.b) ?? e.b)}${e.label ? `: ${line(e.label)}` : ''}\n`).join(''))}`; }
    case 'har': { const h = await read('har'); if (h.total > h.entries.length) notes.push(t('{sheet} has {rows} rows: the first {n} are here.', { sheet: f.name, rows: h.total, n: h.entries.length })); return table([[t('Method'), t('Status'), t('Address'), t('Type'), t('Bytes'), 'ms'], ...h.entries.map(e => [e.method, String(e.status || ''), `${e.host}${e.path}`, e.type, e.size < 0 ? '' : String(e.size), String(Math.round(e.total))])]); }
    case 'pcap': case 'pcapng': case 'cap': {
      const c = await read('capture'); if (c.damaged) notes.push(line(c.damaged)); if (c.capped) notes.push(t('{sheet} has {rows} rows: the first {n} are here.', { sheet: f.name, rows: `> ${c.rows.length}`, n: c.rows.length }));
      return table([['No.', t('Time'), t('Source'), t('Destination'), t('Protocol'), t('Length'), t('Layers')], ...c.rows.map(r => [String(r.n), r.t === null ? '' : r.t.toFixed(6), r.src, r.dst, r.proto, String(r.orig), r.layers.join(' › ')])]);
    }
    case 'vsdx': return (await import('../draw/visio')).readVsdx(f.bytes).map((p, i) => part(p.name || t('Page {n}', { n: i + 1 }), words(p.page))).join('\n');
    case 'dxf': return words((await read('dxf')).page);
    default: { /* a SQLite database */
      const left: string[] = [], b = await (await import('../database/sqlite')).fromSqlite(f.bytes, f.name, undefined, left); if (left.length) notes.push(t('Left out: {what}', { what: left.join(', ') }));
      return b.tables.map(x => part(x.name, table([x.fields.map(c => c.name), ...x.rows.map(r => x.fields.map(c => { const v = r.v[c.id]; return v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v); }))]))).join('\n');
    }
  }
}

/** A picture as one the picture readers know: a Photoshop file's flat picture, a RAW photo's own preview, a drawing drawn. */
export async function plainPicture(f: In, ext: string): Promise<{ file: In; said?: string }> {
  const name = f.name.replace(/\.[^.]+$/, '.png'), png = (c: HTMLCanvasElement) => new Promise<In>((ok, no) => c.toBlob(async b => (b ? ok({ name, bytes: new Uint8Array(await b.arrayBuffer()) }) : no(new Error(t('the picture is damaged or cut short')))), 'image/png'));
  if (ext === 'psd' || ext === 'psb') {
    const p = await runReader('psd', f.bytes, f.name); if (!p.rgba) throw new Error(t(p.why || 'the picture is damaged or cut short'));
    const c = document.createElement('canvas'); c.width = p.w; c.height = p.h; c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.rgba), p.w, p.h), 0, 0); return { file: await png(c) };
  }
  if (ext === 'svg') {
    const { decodeText } = await import('./registry'), text = decodeText(f.bytes), d = new DOMParser().parseFromString(text, 'image/svg+xml'), said = [...d.querySelectorAll('text')].map(e => line(e.textContent ?? '')).filter(Boolean).map(s => `- ${s}\n`).join('');
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), img = new Image();
    try {
      img.src = url; await img.decode(); const k = Math.min(4, 1600 / Math.max(1, img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round((img.naturalWidth || 800) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 600) * k));
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return { file: await png(c), said };
    } catch { throw new Error(t('the picture is damaged or cut short')); } finally { URL.revokeObjectURL(url); }
  }
  if (!/^(png|jpe?g|jfif|webp|gif|bmp|avif|ico|hei[cf])$/.test(ext)) {
    const { jpegs } = await runReader('raw', f.bytes, f.name); if (!jpegs[0]) throw new Error(t('there is no preview picture in this RAW photo'));
    return { file: { name: name.replace(/png$/, 'jpg'), bytes: f.bytes.slice(jpegs[0].at, jpegs[0].at + jpegs[0].len) } };
  }
  return { file: f };
}
/** OpenDocument slides: a heading for each, and its words in their order. */
export async function odpMarkdown(bytes: Uint8Array): Promise<string> {
  const { safeUnzip, parseSafeXml } = await import('./zip'), xml = safeUnzip(bytes, { want: n => n === 'content.xml' })['content.xml']; if (!xml) throw new Error(t('the file looks damaged or cut short'));
  return [...parseSafeXml(new TextDecoder().decode(xml)).getElementsByTagName('draw:page')].map((p, i) => {
    const said = (e: Element) => [...e.getElementsByTagName('text:p')].map(x => line(x.textContent ?? '')).filter(Boolean), aside = [...p.getElementsByTagName('presentation:notes')].flatMap(said), all = said(p), own = all.slice(0, all.length - aside.length);
    return `## ${t('Slide {n}', { n: i + 1 })}\n\n${own.map(x => `- ${x}\n`).join('')}${aside.length ? `\n> **${t('Speaker notes')}:** ${aside.join(' ')}\n` : ''}`;
  }).join('\n');
}
/** Is it text, whatever its name says (README, Makefile, .properties)? */
export function isText(s: string): boolean {
  const head = s.slice(0, 100_000); if (!head || head.includes('\0')) return !head;
  let odd = 0; for (const c of head) { const n = c.codePointAt(0)!; if (n === 0xfffd || (n < 32 && n !== 9 && n !== 10 && n !== 13 && n !== 12 && n !== 27)) odd++; }
  return odd <= head.length * 0.01;
}
export const leftSaid = (names: string[]) => tn(names.length, '{n} file in the ZIP has no text PDFBrick can read: {names}', '{n} files in the ZIP have no text PDFBrick can read: {names}', { names: names.slice(0, 8).map(n => n.split('/').pop()).join(', ') + (names.length > 8 ? '…' : '') });
