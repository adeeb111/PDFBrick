// Readers for files from other kinds of work, each turned into something PDFBrick edits: a sheet (rows), a document
// (HTML) or a drawing. Plain text formats only here (EPUB and photos have their own files); every reader takes what the
// format defines and leaves the rest out, and never reaches the network.

export type Rows = string[][];

const unfold = (t: string) => t.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
const unesc = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

// ---------------------------------------------------------------- calendars (.ics) and contacts (.vcf), RFC 5545 / 6350
interface Prop { name: string; params: Record<string, string>; value: string }
function props(block: string): Prop[] {
  return block.split('\n').filter(l => l.includes(':')).map(l => {
    const i = l.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/), head = l.slice(0, i), value = l.slice(i + 1);
    const [name, ...ps] = head.split(';');
    const params: Record<string, string> = {};
    for (const p of ps) { const [k, v = ''] = p.split('='); params[k.toUpperCase()] = v.replace(/^"|"$/g, ''); }
    return { name: name.toUpperCase().replace(/^ITEM\d+\./, ''), params, value };
  });
}
function blocks(text: string, kind: string): string[] {
  const out: string[] = [], re = new RegExp(`BEGIN:${kind}\\n([\\s\\S]*?)\\nEND:${kind}`, 'gi');
  for (const m of unfold(text).matchAll(re)) out.push(m[1]);
  return out;
}
/** 20261128T190000Z → 2026-11-28 19:00 UTC; 20261128 → 2026-11-28 (all day). The zone is said, never converted. */
export function icsDate(p: Prop | undefined): string {
  if (!p) return '';
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return p.value;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return day;
  return `${day} ${m[4]}:${m[5]}${m[7] ? ' UTC' : p.params.TZID ? ` ${p.params.TZID}` : ''}`;
}

export function icsRows(text: string): Rows {
  const rows = blocks(text, 'VEVENT').map(b => {
    const ps = props(b), get = (n: string) => ps.find(p => p.name === n);
    const org = get('ORGANIZER');
    return [icsDate(get('DTSTART')), icsDate(get('DTEND')), unesc(get('SUMMARY')?.value ?? ''), unesc(get('LOCATION')?.value ?? ''),
      org ? org.params.CN || org.value.replace(/^mailto:/i, '') : '', get('RRULE') ? 'repeats' : '', unesc(get('DESCRIPTION')?.value ?? '').slice(0, 300)];
  }).sort((a, b) => a[0].localeCompare(b[0]));
  return [['Start', 'End', 'Title', 'Location', 'Organizer', 'Repeats', 'Notes'], ...rows];
}

export function vcfRows(text: string): Rows {
  const rows = blocks(text, 'VCARD').map(b => {
    const ps = props(b), all = (n: string) => ps.filter(p => p.name === n), one = (n: string) => unesc(all(n)[0]?.value ?? '');
    const name = one('FN') || one('N').split(';').filter(Boolean).reverse().join(' ');
    const tel = all('TEL').map(p => `${p.value.replace(/^tel:/i, '')}${p.params.TYPE ? ` (${p.params.TYPE.toLowerCase()})` : ''}`).join(', ');
    const adr = all('ADR').map(p => unesc(p.value).split(';').filter(Boolean).join(', ')).join(' | ');
    return [name, one('ORG').replace(/;/g, ', '), one('TITLE'), tel, all('EMAIL').map(p => p.value).join(', '), adr, one('BDAY'), one('NOTE').slice(0, 300)];
  }).sort((a, b) => a[0].localeCompare(b[0]));
  return [['Name', 'Organization', 'Title', 'Phone', 'Email', 'Address', 'Birthday', 'Note'], ...rows];
}

// ---------------------------------------------------------------- bank exports: OFX / QFX (SGML or XML) and QIF
const ofxDate = (v: string) => { const m = /^(\d{4})(\d{2})(\d{2})/.exec(v); return m ? `${m[1]}-${m[2]}-${m[3]}` : v; };
const tag = (b: string, t: string) => { const m = new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(b); return m ? m[1].trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : ''; };

export function ofxRows(text: string): { rows: Rows; currency: string } {
  const out: Rows = [];
  for (const m of text.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)) {
    const b = m[1];
    out.push([ofxDate(tag(b, 'DTPOSTED')), tag(b, 'NAME') || tag(b, 'PAYEE'), tag(b, 'TRNAMT'), tag(b, 'TRNTYPE').toLowerCase(), tag(b, 'MEMO'), tag(b, 'CHECKNUM')]);
  }
  out.sort((a, b) => a[0].localeCompare(b[0]));
  return { rows: [['Date', 'Payee', 'Amount', 'Type', 'Memo', 'Cheque'], ...out], currency: tag(text, 'CURDEF') };
}

/** QIF dates are written many ways (12/31'26, 31/12/2026, 2026-12-31); kept as written, with '/' and ' for the year shown plainly. */
export function qifRows(text: string): Rows {
  const out: Rows = [];
  let cur: Record<string, string> = {};
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const l = raw.trimEnd();
    if (!l || l.startsWith('!')) continue;
    if (l === '^') { if (Object.keys(cur).length) out.push([(cur.D ?? '').replace("'", '/'), cur.P ?? '', (cur.T ?? cur.U ?? '').replace(/,/g, ''), cur.L ?? '', cur.M ?? '', cur.N ?? '']); cur = {}; continue; }
    const k = l[0];
    if (!(k in cur)) cur[k] = l.slice(1).trim();
  }
  return [['Date', 'Payee', 'Amount', 'Category', 'Memo', 'Number'], ...out];
}

// ---------------------------------------------------------------- references: BibTeX and RIS
export interface Ref { type: string; key: string; authors: string[]; year: string; title: string; venue: string; volume: string; pages: string; doi: string; url: string }

export function bibtex(text: string): Ref[] {
  const out: Ref[] = [];
  const re = /@(\w+)\s*\{\s*([^,\s]*)\s*,/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (/^(comment|preamble|string)$/i.test(m[1])) continue;
    // the entry runs to its matching brace
    let depth = 1, i = re.lastIndex;
    for (; i < text.length && depth; i++) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; }
    const body = text.slice(re.lastIndex, i - 1), f: Record<string, string> = {};
    const fr = /(\w+)\s*=\s*/g;
    let g: RegExpExecArray | null;
    while ((g = fr.exec(body))) {
      let j = fr.lastIndex, v = '';
      if (body[j] === '{') { let d = 0; const s = j; for (; j < body.length; j++) { if (body[j] === '{') d++; else if (body[j] === '}' && --d === 0) break; } v = body.slice(s + 1, j); j++; }
      else if (body[j] === '"') { const e = body.indexOf('"', j + 1); v = body.slice(j + 1, e < 0 ? body.length : e); j = e + 1; }
      else { const e = body.slice(j).search(/[,}]|$/); v = body.slice(j, j + e).trim(); j += e; }
      f[g[1].toLowerCase()] = v.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
      fr.lastIndex = j;
    }
    re.lastIndex = i;
    out.push({ type: m[1].toLowerCase(), key: m[2], authors: (f.author ?? f.editor ?? '').split(/\s+and\s+/i).filter(Boolean), year: f.year ?? '', title: f.title ?? '',
      venue: f.journal ?? f.booktitle ?? f.publisher ?? f.school ?? f.institution ?? '', volume: f.volume ?? '', pages: (f.pages ?? '').replace(/--/g, '–'), doi: f.doi ?? '', url: f.url ?? '' });
  }
  return out;
}

export function ris(text: string): Ref[] {
  const out: Ref[] = [];
  let r: Ref | null = null;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = /^([A-Z][A-Z0-9])  - ?(.*)$/.exec(line);
    if (!m) continue;
    const [, k, v] = m;
    if (k === 'TY') { r = { type: v.trim().toLowerCase(), key: '', authors: [], year: '', title: '', venue: '', volume: '', pages: '', doi: '', url: '' }; continue; }
    if (!r) continue;
    if (k === 'ER') { out.push(r); r = null; continue; }
    if (k === 'AU' || k === 'A1') r.authors.push(v.trim());
    else if ((k === 'PY' || k === 'Y1' || k === 'DA') && !r.year) r.year = v.trim().slice(0, 4);
    else if ((k === 'TI' || k === 'T1') && !r.title) r.title = v.trim();
    else if ((k === 'JO' || k === 'T2' || k === 'JF' || k === 'PB') && !r.venue) r.venue = v.trim();
    else if (k === 'VL') r.volume = v.trim();
    else if (k === 'SP') r.pages = v.trim() + r.pages;
    else if (k === 'EP') r.pages = `${r.pages}–${v.trim()}`;
    else if (k === 'DO') r.doi = v.trim();
    else if (k === 'UR' && !r.url) r.url = v.trim();
  }
  return out;
}

/** "Surname, Given and Other" → "Surname, G., & Other, …" in the APA way, as written in the file. */
const apaName = (a: string) => {
  const [last, first = ''] = a.includes(',') ? a.split(/,\s*/) : [a.split(' ').slice(-1)[0], a.split(' ').slice(0, -1).join(' ')];
  const ini = first.split(/[\s-]+/).filter(Boolean).map(x => `${x[0]}.`).join(' ');
  return ini ? `${last}, ${ini}` : last;
};
export function refLine(r: Ref): string {
  const names = r.authors.map(apaName), au = names.length > 1 ? `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}` : names[0] ?? '';
  return [au && `${au}`, r.year ? `(${r.year}).` : '(n.d.).', r.title && `${r.title.replace(/\.$/, '')}.`, r.venue && `${r.venue}${r.volume ? `, ${r.volume}` : ''}${r.pages ? `, ${r.pages}` : ''}.`, r.doi ? `https://doi.org/${r.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}` : r.url].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- sequences: FASTA
export function fastaRows(text: string): Rows {
  const out: Rows = [];
  let head: string | null = null, seq = '';
  const flush = () => {
    if (head === null) return;
    const s = seq.toUpperCase(), len = s.length, nuc = len > 0 && /^[ACGTUN]+$/.test(s);
    const gc = nuc ? ((s.match(/[GC]/g)?.length ?? 0) / len * 100).toFixed(1) : '';
    const [id, ...desc] = head.split(/\s+/);
    out.push([id, desc.join(' '), String(len), gc, s.slice(0, 30) + (len > 30 ? '…' : '')]);
  };
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (line.startsWith('>')) { flush(); head = line.slice(1).trim(); seq = ''; }
    else if (line.startsWith(';')) continue;
    else seq += line.replace(/\s+/g, '');
  }
  flush();
  return [['ID', 'Description', 'Length', 'GC %', 'Starts with'], ...out];
}

// ---------------------------------------------------------------- subtitles: SRT and WebVTT
export interface Cue { start: string; end: string; text: string }
export function subtitles(text: string): Cue[] {
  const out: Cue[] = [];
  const t = text.replace(/^﻿/, '').replace(/\r/g, '');
  for (const block of t.split(/\n{2,}/)) {
    const lines = block.split('\n');
    const i = lines.findIndex(l => /-->/.test(l));
    if (i < 0) continue;
    const m = /([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(lines[i]);
    if (!m) continue;
    const tidy = (s: string) => s.replace(',', '.').replace(/^(\d{2}:\d{2}\.\d+)$/, '00:$1').replace(/\.\d+$/, '');
    out.push({ start: tidy(m[1]), end: tidy(m[2]), text: lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim() });
  }
  return out;
}

// ---------------------------------------------------------------- maps: GPX, KML and GeoJSON
export interface Shape { name: string; kind: 'point' | 'line' | 'area'; pts: [number, number, number?][] }  // lon, lat, elevation

export function gpx(text: string): Shape[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const pt = (e: Element): [number, number, number?] => { const el = e.getElementsByTagName('ele')[0]; return [Number(e.getAttribute('lon')), Number(e.getAttribute('lat')), el ? Number(el.textContent) : undefined]; };
  const nm = (e: Element) => e.getElementsByTagName('name')[0]?.textContent?.trim() ?? '';
  const out: Shape[] = [];
  for (const t of Array.from(doc.getElementsByTagName('trk'))) for (const s of Array.from(t.getElementsByTagName('trkseg'))) out.push({ name: nm(t), kind: 'line', pts: Array.from(s.getElementsByTagName('trkpt')).map(pt) });
  for (const r of Array.from(doc.getElementsByTagName('rte'))) out.push({ name: nm(r), kind: 'line', pts: Array.from(r.getElementsByTagName('rtept')).map(pt) });
  for (const w of Array.from(doc.getElementsByTagName('wpt'))) out.push({ name: nm(w), kind: 'point', pts: [pt(w)] });
  return out.filter(s => s.pts.length && s.pts.every(p => isFinite(p[0]) && isFinite(p[1])));
}

export function kml(text: string): Shape[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const coords = (s: string) => s.trim().split(/\s+/).map(c => { const [lo, la, el] = c.split(',').map(Number); return [lo, la, el] as [number, number, number?]; }).filter(p => isFinite(p[0]) && isFinite(p[1]));
  const out: Shape[] = [];
  for (const pm of Array.from(doc.getElementsByTagName('Placemark'))) {
    const name = pm.getElementsByTagName('name')[0]?.textContent?.trim() ?? '';
    for (const p of Array.from(pm.getElementsByTagName('Point'))) out.push({ name, kind: 'point', pts: coords(p.getElementsByTagName('coordinates')[0]?.textContent ?? '') });
    for (const l of Array.from(pm.getElementsByTagName('LineString'))) out.push({ name, kind: 'line', pts: coords(l.getElementsByTagName('coordinates')[0]?.textContent ?? '') });
    for (const g of Array.from(pm.getElementsByTagName('Polygon'))) out.push({ name, kind: 'area', pts: coords(g.getElementsByTagName('outerBoundaryIs')[0]?.getElementsByTagName('coordinates')[0]?.textContent ?? '') });
  }
  return out.filter(s => s.pts.length);
}

export function geojson(text: string): Shape[] {
  const out: Shape[] = [];
  const add = (g: { type: string; coordinates: unknown; geometries?: unknown[] } | null, name: string) => {
    if (!g) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = g.coordinates as any;
    const p = (x: number[]): [number, number, number?] => [x[0], x[1], x[2]];
    if (g.type === 'Point') out.push({ name, kind: 'point', pts: [p(c)] });
    else if (g.type === 'MultiPoint') c.forEach((x: number[]) => out.push({ name, kind: 'point', pts: [p(x)] }));
    else if (g.type === 'LineString') out.push({ name, kind: 'line', pts: c.map(p) });
    else if (g.type === 'MultiLineString') c.forEach((l: number[][]) => out.push({ name, kind: 'line', pts: l.map(p) }));
    else if (g.type === 'Polygon') out.push({ name, kind: 'area', pts: c[0].map(p) });
    else if (g.type === 'MultiPolygon') c.forEach((pg: number[][][]) => out.push({ name, kind: 'area', pts: pg[0].map(p) }));
    else if (g.type === 'GeometryCollection') (g.geometries as typeof g[]).forEach(x => add(x, name));
  };
  const j = JSON.parse(text);
  const feats = j.type === 'FeatureCollection' ? j.features : j.type === 'Feature' ? [j] : [{ geometry: j, properties: {} }];
  for (const f of feats) add(f.geometry, String(f.properties?.name ?? f.properties?.title ?? ''));
  return out.filter(s => s.pts.length && s.pts.every(x => isFinite(x[0]) && isFinite(x[1])));
}

/** Great-circle length of a line in km (haversine), and the climb and descent when heights are given. */
export function measure(pts: [number, number, number?][]) {
  let km = 0, up = 0, down = 0;
  for (let i = 1; i < pts.length; i++) {
    const [lo1, la1, e1] = pts[i - 1], [lo2, la2, e2] = pts[i], r = Math.PI / 180;
    const a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
    km += 6371.0088 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
    if (e1 !== undefined && e2 !== undefined && isFinite(e1) && isFinite(e2)) { if (e2 > e1) up += e2 - e1; else down += e1 - e2; }
  }
  return { km, up, down };
}
