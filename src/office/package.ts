// Saving a Word or Excel file back without losing what PDFBrick does not edit. An Office file is a zip of parts; the
// writers (docx-io.ts, sheet-io.ts) make a whole new file from what PDFBrick understood. Here that new file is laid
// into the original package instead: only the parts PDFBrick edits are replaced, and every other part (comments,
// headers and footers, footnotes, charts, tables, macros, custom XML…) goes back byte for byte, with the
// relationships and content types kept consistent. In Excel, a cell that was not changed keeps its exact original
// XML, so its borders, number formats and rich text stay as Excel wrote them.
import { strFromU8, strToU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';
import { zip } from '../rebuild/ooxml';
import { readXlsx, key, type Sheet } from './sheet-io';

type Parts = Record<string, Uint8Array>;
const txt = (p: Parts, n: string) => (p[n] ? strFromU8(p[n]) : '');
const set = (p: Parts, n: string, s: string) => { p[n] = strToU8(s); };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** The relationships of a part, in order. */
type Rel = { id: string; type: string; target: string; mode?: string; xml: string };
function rels(xml: string): Rel[] {
  return [...xml.matchAll(/<Relationship\b[^>]*\/>/g)].map(m => ({ id: attr(m[0], 'Id') ?? '', type: attr(m[0], 'Type') ?? '', target: attr(m[0], 'Target') ?? '', mode: attr(m[0], 'TargetMode'), xml: m[0] }));
}
const relsXml = (list: Rel[]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(r => r.xml).join('')}</Relationships>`;
const relXml = (id: string, type: string, target: string, mode?: string) => `<Relationship Id="${esc(id)}" Type="${esc(type)}" Target="${esc(target)}"${mode ? ` TargetMode="${esc(mode)}"` : ''}/>`;
const ofType = (r: Rel, end: string) => r.type.endsWith(`/${end}`);
/** A part's name from a relationship target, relative to the folder of the part that holds the relationship. */
function resolve(from: string, target: string) {
  if (target.startsWith('/')) return target.slice(1);
  const out = from.split('/').slice(0, -1);
  for (const s of target.split('/')) { if (s === '..') out.pop(); else if (s !== '.') out.push(s); }
  return out.join('/');
}
const relsOf = (part: string) => { const i = part.lastIndexOf('/'); return `${part.slice(0, i + 1)}_rels/${part.slice(i + 1)}.rels`; };

/** Content types: an Override for each listed part, a Default for each listed extension. */
function addTypes(ct: string, overrides: [string, string][], defaults: [string, string][]) {
  for (const [ext, type] of defaults) if (!new RegExp(`<Default\\b[^>]*Extension="${ext}"`, 'i').test(ct)) ct = ct.replace(/<Types\b[^>]*>/, m => `${m}<Default Extension="${ext}" ContentType="${type}"/>`);
  for (const [part, type] of overrides) if (!ct.includes(`PartName="/${part}"`)) ct = ct.replace('</Types>', `<Override PartName="/${part}" ContentType="${type}"/></Types>`);
  return ct;
}
const dropType = (ct: string, part: string) => ct.replace(new RegExp(`<Override\\b[^>]*PartName="/${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>`), '');
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };

/** Every part of a package as it is stored, so nothing is decompressed and changed by accident. */
function pack(parts: Parts): Uint8Array {
  const order = ['[Content_Types].xml', ...Object.keys(parts).filter(n => n !== '[Content_Types].xml')];
  return zip(Object.fromEntries(order.filter(n => parts[n]).map(n => [n, parts[n]])));
}

// ================================================================ Word
/** The new Word file (from htmlToDocx) laid into the original one: its body, list numbering, new styles and pictures
 *  go in; headers, footers, footnotes, comments, settings, the theme and every other part stay. */
export function mergeDocx(original: Uint8Array, fresh: Uint8Array): Uint8Array {
  const O = safeUnzip(original), F = safeUnzip(fresh);
  const main = rels(txt(O, '_rels/.rels')).find(r => ofType(r, 'officeDocument'))?.target.replace(/^\//, '') ?? 'word/document.xml';
  if (!O[main] || !F['word/document.xml']) return fresh;
  const out: Parts = { ...O };
  const relPart = relsOf(main), oRels = rels(txt(O, relPart)), fRels = rels(txt(F, 'word/_rels/document.xml.rels'));
  let body = txt(F, 'word/document.xml'), ct = txt(O, '[Content_Types].xml');
  const keep = [...oRels], newTypes: [string, string][] = [], newDefaults: [string, string][] = [];
  let n = 0;
  const fresh_id = () => { let id: string; do id = `rIdPB${++n}`; while (keep.some(r => r.id === id)); return id; };
  const rename = new Map<string, string>();
  const oHas = (end: string) => oRels.find(r => ofType(r, end));
  for (const r of fRels) {
    if (ofType(r, 'styles') || ofType(r, 'numbering')) continue;
    // the new file's page-number footer is used only when the original has no headers or footers of its own
    if (ofType(r, 'footer') && (oHas('footer') || oHas('header'))) continue;
    const id = fresh_id(); rename.set(r.id, id);
    if (r.mode === 'External') { keep.push({ ...r, id, xml: relXml(id, r.type, r.target, r.mode) }); continue; }
    const src = resolve('word/document.xml', r.target);
    let target = r.target, part = resolve(main, target);
    if (out[part]) { const dot = target.lastIndexOf('.'); target = `${target.slice(0, dot)}-pb${n}${target.slice(dot)}`; part = resolve(main, target); }
    out[part] = F[src];
    const ext = part.split('.').pop()!.toLowerCase();
    if (IMAGE_TYPES[ext]) newDefaults.push([ext, IMAGE_TYPES[ext]]);
    if (ofType(r, 'footer')) newTypes.push([part, 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml']);
    keep.push({ ...r, id, target, xml: relXml(id, r.type, target, r.mode) });
  }
  body = body.replace(/\b(r:(?:id|embed|link|pict))="([^"]+)"/g, (m, a, id) => (rename.has(id) ? `${a}="${rename.get(id)}"` : m));

  // styles: the original's stay as they are (its headers and footnotes use them); styles only the new body uses are added
  const oStylesRel = oHas('styles'), fStyles = txt(F, 'word/styles.xml');
  if (oStylesRel) {
    const part = resolve(main, oStylesRel.target), have = txt(O, part);
    const ids = new Set([...have.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"/g)].map(m => m[1]));
    const add = [...fStyles.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[\s\S]*?<\/w:style>/g)].filter(m => !ids.has(m[1])).map(m => m[0]).join('');
    if (add) set(out, part, have.replace('</w:styles>', `${add}</w:styles>`));
  } else if (fStyles) {
    out['word/styles.xml'] = F['word/styles.xml'];
    const id = fresh_id(); keep.push({ id, type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', target: 'styles.xml', xml: relXml(id, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', 'styles.xml') });
    newTypes.push(['word/styles.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml']);
  }

  // list numbering: the new body's lists are added after the original's, with numbers of their own
  const fNum = txt(F, 'word/numbering.xml'), oNumRel = oHas('numbering');
  if (fNum && /<w:num\b/.test(body.includes('w:numId') ? fNum : '')) {
    if (oNumRel) {
      const part = resolve(main, oNumRel.target); let have = txt(O, part);
      const maxOf = (s: string, re: RegExp) => Math.max(0, ...[...s.matchAll(re)].map(m => Number(m[1])));
      const aOff = maxOf(have, /w:abstractNumId="(\d+)"/g) + 1, nOff = maxOf(have, /<w:num\b[^>]*w:numId="(\d+)"/g);
      const abs = [...fNum.matchAll(/<w:abstractNum\b[\s\S]*?<\/w:abstractNum>/g)].map(m => m[0].replace(/w:abstractNumId="(\d+)"/, (_, i) => `w:abstractNumId="${Number(i) + aOff}"`)).join('');
      const nums = [...fNum.matchAll(/<w:num\b[\s\S]*?<\/w:num>/g)].map(m => m[0].replace(/w:numId="(\d+)"/, (_, i) => `w:numId="${Number(i) + nOff}"`).replace(/<w:abstractNumId w:val="(\d+)"/, (_, i) => `<w:abstractNumId w:val="${Number(i) + aOff}"`)).join('');
      // the schema wants every abstractNum before the first num
      const firstNum = have.search(/<w:num\b/);
      have = firstNum < 0 ? have.replace('</w:numbering>', `${abs}${nums}</w:numbering>`) : `${have.slice(0, firstNum)}${abs}${have.slice(firstNum).replace('</w:numbering>', `${nums}</w:numbering>`)}`;
      set(out, part, have);
      body = body.replace(/(<w:numId w:val=")(\d+)(")/g, (_, a, i, b) => `${a}${Number(i) + nOff}${b}`);
    } else {
      out['word/numbering.xml'] = F['word/numbering.xml'];
      const id = fresh_id(); keep.push({ id, type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering', target: 'numbering.xml', xml: relXml(id, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering', 'numbering.xml') });
      newTypes.push(['word/numbering.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml']);
    }
  }

  // the last section: page size and margins as edited, with the original's headers, footers and first-page setting
  const oDoc = txt(O, main), oSect = /<w:sectPr\b[\s\S]*?<\/w:sectPr>\s*<\/w:body>/.exec(oDoc)?.[0] ?? '';
  const refs = [...oSect.matchAll(/<w:(?:header|footer)Reference\b[^>]*\/>/g)].map(m => m[0]).join('');
  if (refs) {
    body = body.replace(/(<w:sectPr\b[^>]*>)([\s\S]*?)(<\/w:sectPr>\s*<\/w:body>)/, (_, open, inner, close) => {
      let i = inner.replace(/<w:(?:header|footer)Reference\b[^>]*\/>/g, '');
      if (/<w:titlePg\b/.test(oSect) && !/<w:titlePg\b/.test(i)) i = /<w:docGrid\b/.test(i) ? i.replace(/<w:docGrid\b/, '<w:titlePg/><w:docGrid') : `${i}<w:titlePg/>`;
      return `${open}${refs}${i}${close}`;
    });
  }
  // the original's document element keeps its namespace declarations (for parts of the body that need them)
  const oRoot = /<w:document\b[^>]*>/.exec(oDoc)?.[0];
  if (oRoot) body = body.replace(/<w:document\b[^>]*>/, oRoot);
  set(out, main, body);
  set(out, relPart, relsXml(keep));
  set(out, '[Content_Types].xml', addTypes(ct, newTypes, newDefaults));
  return pack(out);
}

// ================================================================ Excel
/** Keys sorted, so two styles that mean the same compare equal however they were made. */
const stable = (v: unknown): string => (v && typeof v === 'object' ? `{${Object.keys(v as object).sort().map(k => `${k}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v) ?? '');
const sameMap = <V>(a: Map<string | number, V> | undefined, b: Map<string | number, V> | undefined) => {
  const A = a ?? new Map(), B = b ?? new Map();
  if (A.size !== B.size) return false;
  for (const [k, v] of A) if (stable(v) !== stable(B.get(k))) return false;
  return true;
};

/** Cells of a sheet's XML by reference, with their rows' opening tags. */
function cellsOf(sheet: string) {
  const data = /<sheetData\b[^>]*\/>|<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(sheet);
  const rows = new Map<number, string>(), cells = new Map<string, { xml: string; row: number; col: number }>();
  for (const r of (data?.[1] ?? '').matchAll(/<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g)) {
    const rn = Number(attr(r[0], 'r'));
    rows.set(rn, `<row${r[1].replace(/\sspans="[^"]*"/, '')}>`);
    for (const c of (r[3] ?? '').matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)) {
      const ref = attr(c[0], 'r') ?? '';
      const m = /^([A-Z]+)(\d+)$/.exec(ref); if (!m) continue;
      const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      cells.set(`${Number(m[2]) - 1},${col}`, { xml: c[0], row: Number(m[2]), col });
    }
  }
  return { rows, cells, block: data?.[0] ?? '' };
}

/** The new workbook's styles added after the original's: returns the styles part and the new index of each of the
 *  new file's cell formats. */
function mergeStyles(oStyles: string, fStyles: string): { xml: string; xf: number[] } {
  const items = (s: string, box: string, item: string) => {
    const m = new RegExp(`<${box}\\b[^>]*?(?:/>|>([\\s\\S]*?)</${box}>)`).exec(s);
    return { whole: m?.[0], list: m?.[1] ? [...m[1].matchAll(new RegExp(`<${item}\\b[^>]*?(?:/>|>[\\s\\S]*?</${item}>)`, 'g'))].map(x => x[0]) : [] };
  };
  let xml = oStyles;
  const offsets: Record<string, number> = {};
  for (const [box, item] of [['fonts', 'font'], ['fills', 'fill'], ['borders', 'border']] as const) {
    const o = items(xml, box, item), f = items(fStyles, box, item);
    offsets[box] = o.list.length;
    if (!f.list.length) continue;
    const all = [...o.list, ...f.list];
    const made = `<${box} count="${all.length}">${all.join('')}</${box}>`;
    xml = o.whole ? xml.replace(o.whole, made) : xml.replace(/<cellStyleXfs\b|<cellXfs\b/, m => `${made}${m}`);
  }
  // number formats of its own (164 and up) get numbers the original does not use
  const oF = items(xml, 'numFmts', 'numFmt'), fF = items(fStyles, 'numFmts', 'numFmt');
  const used = Math.max(163, ...oF.list.map(e => Number(attr(e, 'numFmtId')))), fmtMap = new Map<number, number>();
  const addF = fF.list.map((e, i) => { const old = Number(attr(e, 'numFmtId')), now = used + 1 + i; fmtMap.set(old, now); return e.replace(/numFmtId="\d+"/, `numFmtId="${now}"`); });
  if (addF.length) {
    const made = `<numFmts count="${oF.list.length + addF.length}">${[...oF.list, ...addF].join('')}</numFmts>`;
    xml = oF.whole ? xml.replace(oF.whole, made) : xml.replace(/<styleSheet\b[^>]*>/, m => `${m}${made}`);
  }
  const oX = items(xml, 'cellXfs', 'xf'), fX = items(fStyles, 'cellXfs', 'xf');
  const moved = fX.list.map(e => e
    .replace(/fontId="(\d+)"/, (_, i) => `fontId="${Number(i) + offsets.fonts}"`)
    .replace(/fillId="(\d+)"/, (_, i) => `fillId="${Number(i) + offsets.fills}"`)
    .replace(/borderId="(\d+)"/, (_, i) => `borderId="${Number(i) + offsets.borders}"`)
    .replace(/numFmtId="(\d+)"/, (_, i) => `numFmtId="${fmtMap.get(Number(i)) ?? i}"`)
    .replace(/xfId="\d+"/, 'xfId="0"'));
  const made = `<cellXfs count="${oX.list.length + moved.length}">${[...oX.list, ...moved].join('')}</cellXfs>`;
  xml = oX.whole ? xml.replace(oX.whole, made) : xml.replace('</styleSheet>', `${made}</styleSheet>`);
  return { xml, xf: moved.map((_, i) => oX.list.length + i) };
}

const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
const SHEET_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';

/** The workbook as edited (`book`, written as `fresh` by writeXlsx) laid into its original file. Cells not changed
 *  keep their original XML; changed and new cells come from the new file; sheets added, renamed or removed in
 *  PDFBrick are added, renamed or removed. Returns the original bytes when nothing changed. */
export function mergeXlsx(original: Uint8Array, fresh: Uint8Array, book: Sheet[]): Uint8Array {
  const O = safeUnzip(original), F = safeUnzip(fresh);
  if (!O['xl/workbook.xml'] || !F['xl/workbook.xml']) return fresh;
  const was = readXlsx(original);
  const out: Parts = { ...O };
  let ct = txt(O, '[Content_Types].xml'), wb = txt(O, 'xl/workbook.xml');
  const wbRelPart = 'xl/_rels/workbook.xml.rels', oRels = rels(txt(O, wbRelPart));
  const entry = (w: string) => [...w.matchAll(/<sheet\b[^>]*\/>/g)].map(m => ({ xml: m[0], name: (attr(m[0], 'name') ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"), rid: attr(m[0], 'r:id') ?? '', id: Number(attr(m[0], 'sheetId')) }));
  const oSheets = entry(wb), fSheets = entry(txt(F, 'xl/workbook.xml')), fRels = rels(txt(F, wbRelPart));
  const partOf = (list: Rel[], rid: string) => resolve('xl/workbook.xml', list.find(r => r.id === rid)?.target ?? '');
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  // nothing changed at all: the original file exactly
  const unchanged = book.length === was.length && book.every((s, i) => s.name === was[i].name && !s.moves?.length && sameMap(s.cells, was[i].cells) && sameMap(s.styles, was[i].styles) && sameMap(s.colW as Map<number, unknown>, was[i].colW as Map<number, unknown>) && stable(s.split) === stable(was[i].split) && !!s.freeze === !!was[i].freeze && !!s.hidden === !!was[i].hidden && stable(s.hiddenRows ?? []) === stable(was[i].hiddenRows ?? []) && stable(s.hiddenCols ?? []) === stable(was[i].hiddenCols ?? []) && stable(s.names ?? {}) === stable(was[i].names ?? {}));
  if (unchanged) return original;

  const styles = O['xl/styles.xml'] ? mergeStyles(txt(O, 'xl/styles.xml'), txt(F, 'xl/styles.xml')) : null;
  if (styles) set(out, 'xl/styles.xml', styles.xml);
  else { out['xl/styles.xml'] = F['xl/styles.xml']; }
  const restyle = (c: string) => (styles ? c.replace(/\ss="(\d+)"/, (_, i) => ` s="${styles.xf[Number(i)] ?? 0}"`) : c);

  const keptRels = [...oRels], order: string[] = [];
  let nextId = Math.max(0, ...oSheets.map(s => s.id)), k = 0;
  const usedO = new Set<number>(), position = new Map<number, number>();
  book.forEach((sh, i) => {
    const f = fSheets[i]; if (!f) return;
    const fPart = partOf(fRels, f.rid), fXml = txt(F, fPart);
    // the original sheet this one came from: by name, else (renamed) at the same place when the counts match
    let oi = oSheets.findIndex((o, j) => !usedO.has(j) && same(o.name, f.name));
    if (oi < 0 && book.length === oSheets.length && !usedO.has(i)) oi = i;
    if (oi < 0) {
      // a sheet made in PDFBrick: its part as written, with its styles moved
      const part = `xl/worksheets/sheetPB${++k}.xml`, rid = `rIdPB${k}`;
      set(out, part, fXml.replace(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, restyle));
      keptRels.push({ id: rid, type: SHEET_REL, target: `worksheets/sheetPB${k}.xml`, xml: relXml(rid, SHEET_REL, `worksheets/sheetPB${k}.xml`) });
      ct = addTypes(ct, [[part, SHEET_TYPE]], []);
      order.push(`<sheet name="${esc(f.name)}" sheetId="${++nextId}" r:id="${rid}"/>`);
      return;
    }
    usedO.add(oi);
    const o = oSheets[oi], oPart = partOf(oRels, o.rid), before = was[oi];
    set(out, oPart, mergeSheet(txt(O, oPart), fXml, before, sh, restyle));
    moveAround(out, oPart, sh.moves ?? [], o.name);
    fixTables(out, oPart, sh);
    let e = o.name === f.name ? o.xml : o.xml.replace(/\sname="[^"]*"/, ` name="${esc(f.name)}"`);
    if (!!sh.hidden !== !!before.hidden) e = sh.hidden ? e.replace(/\/>$/, ' state="hidden"/>') : e.replace(/\sstate="[^"]*"/, '');
    position.set(oi, order.length);
    order.push(e);
  });
  // sheets removed in PDFBrick: their parts and what only they used go
  oSheets.forEach((o, j) => {
    if (usedO.has(j)) return;
    const part = partOf(oRels, o.rid);
    delete out[part]; delete out[relsOf(part)];
    ct = dropType(ct, part);
    const at = keptRels.findIndex(r => r.id === o.rid); if (at >= 0) keptRels.splice(at, 1);
  });
  // the workbook: its sheet list in the new order; defined names of a sheet follow it (or go with it)
  wb = wb.replace(/<sheets\b[^>]*>[\s\S]*?<\/sheets>/, `<sheets>${order.join('')}</sheets>`);
  wb = mergeNames(wb, txt(F, 'xl/workbook.xml'), oSheets.map(o => o.name), position, book, fSheets.map(f => f.name), was);
  wb = wb.replace(/<definedNames>\s*<\/definedNames>/, '');
  if (position.size !== oSheets.length || [...position].some(([a, b]) => a !== b)) wb = wb.replace(/\sactiveTab="\d+"/, '').replace(/\sfirstSheet="\d+"/, '');
  // formulas are worked out again when Excel opens it, and the old calculation chain (a list Excel checks) goes
  const calc = keptRels.findIndex(r => ofType(r, 'calcChain'));
  if (calc >= 0) { const part = resolve('xl/workbook.xml', keptRels[calc].target); delete out[part]; ct = dropType(ct, part); keptRels.splice(calc, 1); }
  if (/<calcPr\b/.test(wb)) wb = wb.replace(/<calcPr\b([^>]*?)(\/?)>/, (_, a, sl) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${sl}>`);
  else {
    const ends = ['</sheets>', '</functionGroups>', '</externalReferences>', '</definedNames>'].map(e => { const i = wb.lastIndexOf(e); return i < 0 ? -1 : i + e.length; });
    const at = Math.max(...ends);
    if (at > 0) wb = `${wb.slice(0, at)}<calcPr fullCalcOnLoad="1"/>${wb.slice(at)}`;
  }
  set(out, 'xl/workbook.xml', wb);
  set(out, wbRelPart, relsXml(keptRels));
  set(out, '[Content_Types].xml', ct);
  return pack(out);
}

/** Excel's defined names after sheets were renamed, moved, added or removed, or rows and columns moved. Names
 *  PDFBrick reads (its own model keeps them right) are written as PDFBrick has them; the ones it does not read (print
 *  areas, print titles, a filter's range: _xlnm.*) follow their sheet: renamed, moved with its rows and columns, or
 *  gone with it. Nothing changed of that kind: the original's names stay exactly. */
function mergeNames(wb: string, fresh: string, oNames: string[], position: Map<number, number>, book: Sheet[], newNames: string[], was: Sheet[]): string {
  const block = /<definedNames>[\s\S]*?<\/definedNames>/.exec(wb)?.[0];
  if (!block) return wb;
  const ident = [...position].every(([a, b]) => a === b) && position.size === oNames.length && book.length === oNames.length;
  const structural = !ident || oNames.some((n, i) => position.has(i) && newNames[position.get(i)!] !== n) || book.some(s => s.moves?.length) || book.some((s, i) => stable(s.names ?? {}) !== stable(was[i]?.names ?? {}));
  if (!structural) return wb;
  const q = (n: string) => (/^[A-Za-z_][\w.]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
  const items = (x: string) => [...x.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)].map(m => ({ attrs: m[1], name: attr(m[0], 'name') ?? '', local: attr(m[0], 'localSheetId'), text: m[2] }));
  const out: string[] = [];
  const orig = items(block);
  for (const d of orig) {
    if (!/^_xlnm\./i.test(d.name)) continue;
    let local = d.local;
    if (local !== undefined) { const p = position.get(Number(local)); if (p === undefined) continue; local = String(p); }
    // references to sheets: renamed or (removed) the name goes; rows and columns moved on the sheet move it
    let gone = false;
    const text = d.text.replace(/(?:'((?:[^']|'')+)'|([A-Za-z_][\w.]*))!(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)?/g, (m, qn: string | undefined, bare: string | undefined, ref: string | undefined) => {
      const name = (qn ?? bare ?? '').replace(/''/g, "'"), i = oNames.findIndex(n => n.toLowerCase() === name.toLowerCase());
      if (i < 0) return m;
      const p = position.get(i); if (p === undefined) { gone = true; return m; }
      const r = ref ? moveRef(ref, book[p].moves ?? []) : '';
      if (ref && !r) { gone = true; return m; }
      return `${q(newNames[p])}!${r}`;
    });
    if (gone) continue;
    out.push(`<definedName${d.attrs.replace(/\slocalSheetId="\d+"/, local !== undefined ? ` localSheetId="${local}"` : '')}>${text}</definedName>`);
  }
  for (const d of items(/<definedNames>[\s\S]*?<\/definedNames>/.exec(fresh)?.[0] ?? '')) {
    // the original's own attributes (hidden, a comment) are kept for a name that is still there
    const o = orig.find(x => x.name === d.name && (x.local === undefined ? d.local === undefined : position.get(Number(x.local)) === Number(d.local)));
    const attrs = o ? o.attrs.replace(/\slocalSheetId="\d+"/, d.local !== undefined ? ` localSheetId="${d.local}"` : '') : d.attrs;
    out.push(`<definedName${attrs}>${d.text}</definedName>`);
  }
  return wb.replace(block, out.length ? `<definedNames>${out.join('')}</definedNames>` : '');
}

// ---------------------------------------------------------------- rows and columns inserted or removed in PDFBrick
/** A row or column inserted (d 1) or removed (d -1) at `at` (0-based), in the order they were made. Kept on the sheet
 *  (Sheet.moves) so Undo takes them back with the cells. */
export type Move = { row: boolean; at: number; d: 1 | -1 };
/** Where row or column n is after the moves: -1 when it was removed (or, with `edge`, the line that took its place,
 *  for things such as a picture's corner that must stay somewhere). */
function moveLine(n: number, row: boolean, moves: Move[], edge = false): number {
  for (const m of moves) {
    if (m.row !== row) continue;
    if (m.d > 0) { if (n >= m.at) n++; } else if (n === m.at) { if (!edge) return -1; } else if (n > m.at) n--;
  }
  return n;
}
/** A span of rows or columns after the moves: it grows or shrinks with lines inserted or removed inside it; null
 *  when every line of it was removed. */
function moveSpan(lo: number, hi: number, row: boolean, moves: Move[]): [number, number] | null {
  for (const m of moves) {
    if (m.row !== row) continue;
    if (m.d > 0) { if (lo >= m.at) lo++; if (hi >= m.at) hi++; } else { const nl = lo > m.at ? lo - 1 : lo, nh = hi >= m.at ? hi - 1 : hi; if (nh < nl) return null; lo = nl; hi = nh; }
  }
  return [lo, hi];
}
const colNum = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const colName = (n: number) => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
/** A cell or range reference (A1, $A$1:$C$9) after the moves: '' when all of it was removed. Whole rows or columns
 *  (A:A, 1:1) and anything else are returned as they were. */
export function moveRef(ref: string, moves: Move[]): string {
  const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?$/.exec(ref);
  if (!m || !moves.length) return ref;
  const rows = moveSpan(Number(m[4]) - 1, Number(m[8] ?? m[4]) - 1, true, moves), cols = moveSpan(colNum(m[2]), colNum(m[6] ?? m[2]), false, moves);
  if (!rows || !cols) return '';
  const one = `${m[1]}${colName(cols[0])}${m[3]}${rows[0] + 1}`;
  return m[5] === undefined && rows[0] === rows[1] && cols[0] === cols[1] ? one : `${one}:${m[5] ?? ''}${colName(cols[1])}${m[7] ?? ''}${rows[1] + 1}`;
}
/** References to sheet `name` inside a formula (Sheet1!$B$2:$B$9, 'My sheet'!A1), moved with its rows and columns.
 *  A reference whose cells were all removed becomes #REF!, as in Excel. */
function moveFormula(f: string, name: string, moves: Move[]): string {
  if (!moves.length) return f;
  return f.replace(/(?:'((?:[^']|'')+)'|([A-Za-z_][\w.]*))!(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)/g, (m, qn: string | undefined, bare: string | undefined, ref: string) => {
    if ((qn ?? bare ?? '').replace(/''/g, "'").toLowerCase() !== name.toLowerCase()) return m;
    const n = moveRef(ref.replace(/&apos;/g, "'"), moves);
    return n ? m.slice(0, m.length - ref.length) + n : '#REF!';
  });
}
const moveSqref = (sq: string, moves: Move[]) => sq.split(/\s+/).filter(Boolean).map(r => moveRef(r, moves)).filter(Boolean).join(' ');

/** The parts of a sheet's XML outside its cells that name cells: merged cells, links, conditional formatting,
 *  validation, the selection, a filter. Items whose cells were all removed go. */
function moveSheetRanges(xml: string, moves: Move[]): string {
  if (!moves.length) return xml;
  xml = xml.replace(/<(mergeCell|hyperlink)\b[^>]*?\sref="([^"]*)"[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/g, (whole, _t, ref) => { const n = moveRef(ref, moves); return n ? whole.replace(`ref="${ref}"`, `ref="${n}"`) : ''; });
  xml = xml.replace(/<autoFilter\b([^>]*?)\sref="([^"]*)"/g, (whole, _a, ref) => { const n = moveRef(ref, moves); return n ? whole.replace(`ref="${ref}"`, `ref="${n}"`) : whole; });
  xml = xml.replace(/<(conditionalFormatting|dataValidation)\b[^>]*?\ssqref="([^"]*)"[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/g, (whole, _t, sq) => { const n = moveSqref(sq, moves); return n ? whole.replace(`sqref="${sq}"`, `sqref="${n}"`) : ''; });
  xml = xml.replace(/<selection\b[^>]*\/>/g, sel => sel.replace(/\s(activeCell|sqref)="([^"]*)"/g, (_w, a, v) => { const n = a === 'sqref' ? moveSqref(v, moves) : moveRef(v, moves); return n ? ` ${a}="${n}"` : ''; }));
  // containers left empty go, and the counts Excel reads are made right
  for (const [box, item] of [['mergeCells', 'mergeCell'], ['hyperlinks', 'hyperlink'], ['dataValidations', 'dataValidation']] as const) {
    xml = xml.replace(new RegExp(`<${box}\\b[^>]*>([\\s\\S]*?)</${box}>`), (whole, inner) => {
      const n = (inner.match(new RegExp(`<${item}\\b`, 'g')) ?? []).length;
      return n ? whole.replace(/\scount="\d+"/, ` count="${n}"`) : '';
    });
  }
  return xml;
}

/** The parts beside a sheet that name its cells or rows: tables, pictures and charts placed on it, and cell notes. */
function moveAround(out: Parts, sheetPart: string, moves: Move[], sheetName: string) {
  if (!moves.length) return;
  for (const r of rels(txt(out, relsOf(sheetPart)))) {
    if (r.mode === 'External') continue;
    const part = resolve(sheetPart, r.target); let x = txt(out, part); if (!x) continue;
    if (ofType(r, 'table')) {
      x = x.replace(/(<(?:table|autoFilter|sortState)\b[^>]*?\sref=")([^"]*)"/g, (w, a, ref) => { const n = moveRef(ref, moves); return n ? `${a}${n}"` : w; });
    } else if (ofType(r, 'drawing')) {
      // charts on it that are drawn from this sheet's cells follow them
      for (const c of rels(txt(out, relsOf(part)))) {
        if (!ofType(c, 'chart')) continue;
        const cp = resolve(part, c.target), cx = txt(out, cp);
        if (cx) set(out, cp, cx.replace(/(<c:f>)([^<]*)(<\/c:f>)/g, (_w, a, f, b) => `${a}${moveFormula(f, sheetName, moves)}${b}`));
      }
      x = x.replace(/<xdr:(from|to)>([\s\S]*?)<\/xdr:\1>/g, (_w, side, inner) => `<xdr:${side}>${inner
        .replace(/<xdr:col>(\d+)<\/xdr:col>/, (_: string, n: string) => `<xdr:col>${moveLine(Number(n), false, moves, true)}</xdr:col>`)
        .replace(/<xdr:row>(\d+)<\/xdr:row>/, (_: string, n: string) => `<xdr:row>${moveLine(Number(n), true, moves, true)}</xdr:row>`)}</xdr:${side}>`);
    } else if (ofType(r, 'comments')) {
      x = x.replace(/<comment\b[^>]*?\sref="([^"]*)"[\s\S]*?<\/comment>/g, (w, ref) => { const n = moveRef(ref, moves); return n ? w.replace(`ref="${ref}"`, `ref="${n}"`) : ''; });
    } else if (ofType(r, 'vmlDrawing')) {
      // a note's box: its cell (Row, Column) and its corners (Anchor: column, offset, row, offset, twice)
      x = x.replace(/<([\w-]+:)?shape\b[\s\S]*?<\/\1shape>/g, shape => {
        const row = /<([\w-]+:)?Row>(\d+)<\/\1Row>/.exec(shape), col = /<([\w-]+:)?Column>(\d+)<\/\1Column>/.exec(shape);
        if (!row || !col) return shape;
        const nr = moveLine(Number(row[2]), true, moves), nc = moveLine(Number(col[2]), false, moves);
        if (nr < 0 || nc < 0) return '';
        return shape.replace(row[0], `<${row[1] ?? ''}Row>${nr}</${row[1] ?? ''}Row>`).replace(col[0], `<${col[1] ?? ''}Column>${nc}</${col[1] ?? ''}Column>`)
          .replace(/(<([\w-]+:)?Anchor>)([^<]*)(<\/\2Anchor>)/, (_w, open: string, _p, a: string, close: string) => `${open}${a.split(',').map((v, i) => (i % 2 ? v : String(moveLine(Number(v.trim()), i % 4 === 2, moves, true)))).join(', ')}${close}`);
      });
    } else continue;
    set(out, part, x);
  }
}

/** One sheet: unchanged cells keep their original XML, everything else in the sheet (merged cells, conditional
 *  formatting, validation, drawings, tables, page setup) stays; changed and new cells come from the new file. */
function mergeSheet(oXml: string, fXml: string, before: Sheet, now: Sheet, restyle: (c: string) => string): string {
  const moves = now.moves ?? [];
  const O = cellsOf(oXml), F = cellsOf(fXml);
  const SHARED = /<f\b[^>]*\bt="shared"[^>]*\bsi="(\d+)"/;
  // the original's cells where they are now (after rows and columns inserted or removed), and what they held
  const was = new Map<string, string>(), wasStyle = new Map<string, unknown>(), moved = new Set<string>();
  const groups = new Map<string, string[]>(), broken = new Set<string>();
  for (const [k, c] of O.cells) {
    const r = moveLine(c.row - 1, true, moves), col = moveLine(c.col, false, moves), si = SHARED.exec(c.xml)?.[1];
    if (r < 0 || col < 0) { if (si !== undefined) broken.add(si); continue; }
    const nk = `${r},${col}`;
    if (nk !== k) { moved.add(nk); if (si !== undefined) broken.add(si); }
    was.set(nk, nk === k ? c.xml : c.xml.replace(/\sr="[A-Z]+\d+"/, ` r="${colName(col)}${r + 1}"`));
    if (si !== undefined) groups.set(si, [...(groups.get(si) ?? []), nk]);
  }
  const before2 = new Map<string, string>();
  for (const [k, v] of before.cells) { const [r, c] = k.split(',').map(Number), nr = moveLine(r, true, moves), nc = moveLine(c, false, moves); if (nr >= 0 && nc >= 0) before2.set(`${nr},${nc}`, v); }
  for (const [k, v] of before.styles) { const [r, c] = k.split(',').map(Number), nr = moveLine(r, true, moves), nc = moveLine(c, false, moves); if (nr >= 0 && nc >= 0) wasStyle.set(`${nr},${nc}`, v); }
  const siOf = (k: string) => { const x = was.get(k); return x ? SHARED.exec(x)?.[1] : undefined; };
  const pick = new Map<string, string>();
  for (const k of new Set([...was.keys(), ...F.cells.keys(), ...now.cells.keys(), ...before2.keys()])) {
    // a moved formula keeps its original text only when it still says the same (its references did not move)
    const same = (before2.get(k) ?? '') === (now.cells.get(k) ?? '') && stable(wasStyle.get(k)) === stable(now.styles.get(k));
    if (same && was.has(k)) { pick.set(k, was.get(k)!); continue; }
    if (same && !F.cells.has(k)) continue;
    const si = siOf(k); if (si !== undefined) broken.add(si);
    const f = F.cells.get(k); if (f) pick.set(k, restyle(f.xml)); else pick.delete(k);
  }
  // a shared formula is one group: if one cell of it changed or moved, every cell of it is written out in full
  for (const si of broken) for (const k of groups.get(si) ?? []) { const f = F.cells.get(k); if (f) pick.set(k, restyle(f.xml)); else pick.delete(k); }
  // rows keep their own settings (height, style), at their new numbers
  const rowOpen = new Map<number, string>();
  for (const [rn, open] of O.rows) { const nr = moveLine(rn - 1, true, moves); if (nr >= 0) rowOpen.set(nr + 1, nr + 1 === rn ? open : open.replace(/\sr="\d+"/, ` r="${nr + 1}"`)); }
  const hidChanged = stable(before.hiddenRows ?? []) !== stable(now.hiddenRows ?? []) || moves.some(m => m.row);
  const hid = new Set((now.hiddenRows ?? []).map(r => r + 1));
  const byRow = new Map<number, [number, string][]>();
  for (const [k, xml] of pick) { const [r, c] = k.split(',').map(Number); byRow.set(r + 1, [...(byRow.get(r + 1) ?? []), [c, xml]]); }
  const rowNums = [...new Set([...byRow.keys(), ...rowOpen.keys(), ...(hidChanged ? hid : [])])].sort((a, b) => a - b);
  const data = `<sheetData>${rowNums.map(r => {
    const cells = (byRow.get(r) ?? []).sort((a, b) => a[0] - b[0]).map(x => x[1]).join('');
    let open = rowOpen.get(r) ?? F.rows.get(r) ?? `<row r="${r}">`;
    if (hidChanged) open = open.replace(/\shidden="[^"]*"/, '').replace(/>$/, hid.has(r) ? ' hidden="1">' : '>');
    return cells || rowOpen.has(r) || (hidChanged && hid.has(r)) ? `${open}${cells}</row>` : '';
  }).join('')}</sheetData>`;
  let xml = O.block ? oXml.replace(O.block, data) : oXml.replace('</worksheet>', `${data}</worksheet>`);
  xml = moveSheetRanges(xml, moves);
  const dim = /<dimension\b[^>]*\/>/.exec(fXml)?.[0];
  if (dim) xml = /<dimension\b[^>]*\/>/.test(xml) ? xml.replace(/<dimension\b[^>]*\/>/, dim) : xml;
  // column widths, hidden columns and frozen panes changed in PDFBrick are taken from the new file; otherwise the
  // original's stay
  if (!sameMap(before.colW as Map<number, unknown>, now.colW as Map<number, unknown>) || stable(before.hiddenCols ?? []) !== stable(now.hiddenCols ?? []) || moves.some(m => !m.row)) {
    const cols = /<cols\b[\s\S]*?<\/cols>/.exec(fXml)?.[0] ?? '';
    xml = /<cols\b[\s\S]*?<\/cols>/.test(xml) ? xml.replace(/<cols\b[\s\S]*?<\/cols>/, cols) : xml.replace('<sheetData>', `${cols}<sheetData>`);
  }
  if (stable(before.split) !== stable(now.split) || !!before.freeze !== !!now.freeze) {
    const views = /<sheetViews\b[\s\S]*?<\/sheetViews>/.exec(fXml)?.[0];
    if (views) xml = /<sheetViews\b[\s\S]*?<\/sheetViews>/.test(xml) ? xml.replace(/<sheetViews\b[\s\S]*?<\/sheetViews>/, views) : xml;
  }
  return xml;
}

/** An Excel table names its columns after its header cells, and Excel repairs a file where they differ: a header
 *  changed in PDFBrick renames its column. */
function fixTables(out: Parts, sheetPart: string, sheet: Sheet) {
  for (const r of rels(txt(out, relsOf(sheetPart)))) {
    if (!ofType(r, 'table')) continue;
    const part = resolve(sheetPart, r.target); let t = txt(out, part); if (!t) continue;
    const ref = /\sref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/.exec(t); if (!ref) continue;
    const colOf = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const row = Number(ref[2]) - 1, c0 = colOf(ref[1]);
    let i = 0;
    t = t.replace(/<tableColumn\b([^>]*?)\sname="([^"]*)"/g, (m, a) => {
      const v = sheet.cells.get(key(row, c0 + i++));
      return v === undefined || v.startsWith('=') ? m : `<tableColumn${a} name="${esc(v)}"`;
    });
    set(out, part, t);
  }
}
