// Readers for HAR network logs, GraphML and GEXF graphs, OPML outlines, GEDCOM family trees and CAMT.053 bank
// statements. All of them take text and give back plain data, with no page, so they run in the reader worker.
import { parseXml, find, kids, all, text, type El } from './xmlite';

// ---------------------------------------------------------------- HAR
export interface HarEntry { n: number; start: number; method: string; status: number; type: string; host: string; path: string; size: number; total: number; blocked: number; dns: number; connect: number; tls: number; send: number; wait: number; receive: number; ip: string; proto: string }
export interface Har { entries: HarEntry[]; total: number; pages: string[]; creator: string; dropped: string[] }
export const HAR_MAX = 20_000;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function readHar(src: string): Har {
  let j: { log?: { entries?: unknown[]; pages?: { title?: string }[]; creator?: { name?: string; version?: string } } };
  try { j = JSON.parse(src); } catch { throw new Error('it is not valid JSON (a HAR file is JSON)'); }
  const log = j?.log;
  if (!log || !Array.isArray(log.entries)) throw new Error('it has no log of requests in it');
  const raw = log.entries as Record<string, any>[];
  const t0 = Math.min(...raw.slice(0, HAR_MAX).map(e => Date.parse(e?.startedDateTime)).filter(Number.isFinite));
  const entries: HarEntry[] = [];
  const dropped = new Set<string>();
  for (const e of raw.slice(0, HAR_MAX)) {
    if (!e || typeof e !== 'object') continue;
    let u: URL | null = null; try { u = new URL(String(e.request?.url ?? '')); } catch { /* keep the raw text */ }
    const t = e.timings ?? {};
    if (e.request?.headers?.length || e.response?.headers?.length) dropped.add('headers (cookies and sign-in tokens are never copied)');
    if (e.response?.content?.text) dropped.add('response bodies');
    if (e.request?.postData) dropped.add('request bodies (form data)');
    entries.push({
      n: entries.length + 1, start: Number.isFinite(t0) ? Math.max(0, Date.parse(e.startedDateTime) - t0) || 0 : 0,
      method: String(e.request?.method ?? '').slice(0, 10), status: Number(e.response?.status) || 0,
      type: String(e.response?.content?.mimeType ?? '').split(';')[0].slice(0, 60),
      host: u?.host ?? '', path: u ? `${u.pathname}${u.search ? '?…' : ''}`.slice(0, 300) : String(e.request?.url ?? '').slice(0, 300),
      size: num(e.response?.bodySize) || num(e.response?.content?.size), total: num(e.time),
      blocked: num(t.blocked), dns: num(t.dns), connect: num(t.connect), tls: num(t.ssl), send: num(t.send), wait: num(t.wait), receive: num(t.receive),
      ip: String(e.serverIPAddress ?? '').slice(0, 45), proto: String(e.response?.httpVersion ?? '').slice(0, 12),
    });
  }
  // query strings can carry tokens: only "?…" is kept, never the values
  if (raw.some(e => String(e?.request?.url ?? '').includes('?'))) dropped.add('query strings of addresses (they can hold tokens)');
  return { entries, total: raw.length, pages: (log.pages ?? []).map(p => String(p?.title ?? '')).filter(Boolean).slice(0, 20), creator: [log.creator?.name, log.creator?.version].filter(Boolean).join(' '), dropped: [...dropped] };
}
export function harRows(h: Har): string[][] {
  const r1 = (n: number) => (n ? String(Math.round(n * 10) / 10) : '');
  return [['#', 'Start ms', 'Method', 'Status', 'Type', 'Host', 'Path', 'Size KB', 'Total ms', 'Blocked', 'DNS', 'Connect', 'TLS', 'Send', 'Wait (TTFB)', 'Receive', 'Server IP', 'Protocol'],
    ...h.entries.map(e => [String(e.n), r1(e.start) || '0', e.method, e.status ? String(e.status) : '', e.type, e.host, e.path, e.size ? (e.size / 1024).toFixed(1) : '', r1(e.total), r1(e.blocked), r1(e.dns), r1(e.connect), r1(e.tls), r1(e.send), r1(e.wait), r1(e.receive), e.ip, e.proto])];
}

// ---------------------------------------------------------------- GraphML and GEXF
export interface Graph { nodes: { id: string; label: string; x?: number; y?: number; group?: string }[]; edges: { a: string; b: string; label: string }[]; directed: boolean; kind: string }
export const GRAPH_MAX = 3000;

export function readGraph(src: string): Graph {
  const doc = parseXml(src), top = doc.kids[0];
  if (!top || !/^(graphml|gexf)$/i.test(top.name)) throw new Error('it is not a GraphML or GEXF graph');
  return top.name.toLowerCase() === 'gexf' ? gexf(top) : graphml(top);
}
function graphml(top: El): Graph {
  const keys = new Map(kids(top, 'key').map(k => [k.attrs.id, (k.attrs['attr.name'] ?? k.attrs.id ?? '').toLowerCase()]));
  const g = all(top, 'graph')[0]; if (!g) throw new Error('no graph in it');
  const data = (e: El) => { const d: Record<string, string> = {}; for (const k of kids(e, 'data')) d[keys.get(k.attrs.key) ?? k.attrs.key] = text(k) || text(find(k, 'ShapeNode/NodeLabel')) || all(k, 'NodeLabel').map(x => text(x)).join(' '); return d; };
  const nodes = all(g, 'node', [], GRAPH_MAX + 1).map(n => {
    const d = data(n), geo = all(n, 'Geometry')[0];
    return { id: n.attrs.id, label: d.label || d.name || d.title || n.attrs.id, group: d.group || d.type || d.kind, x: geo ? Number(geo.attrs.x) : undefined, y: geo ? Number(geo.attrs.y) : undefined };
  }).filter(n => n.id);
  const edges = all(g, 'edge', [], GRAPH_MAX * 4).map(e => ({ a: e.attrs.source, b: e.attrs.target, label: (() => { const d = data(e); return d.label || d.name || d.weight || ''; })() })).filter(e => e.a && e.b);
  return { nodes, edges, directed: g.attrs.edgedefault !== 'undirected', kind: 'GraphML' };
}
function gexf(top: El): Graph {
  const g = find(top, 'graph'); if (!g) throw new Error('no graph in it');
  const attrs = new Map(all(g, 'attribute').map(a => [a.attrs.id, (a.attrs.title ?? '').toLowerCase()]));
  const nodes = all(g, 'node', [], GRAPH_MAX + 1).map(n => {
    const pos = find(n, 'position'), vals = all(n, 'attvalue');
    const group = vals.find(v => /group|type|class|kind/.test(attrs.get(v.attrs.for) ?? ''))?.attrs.value;
    return { id: n.attrs.id, label: n.attrs.label || n.attrs.id, group, x: pos ? Number(pos.attrs.x) : undefined, y: pos ? -Number(pos.attrs.y) : undefined };
  }).filter(n => n.id);
  const edges = all(g, 'edge', [], GRAPH_MAX * 4).map(e => ({ a: e.attrs.source, b: e.attrs.target, label: e.attrs.label ?? '' })).filter(e => e.a && e.b);
  return { nodes, edges, directed: g.attrs.defaultedgetype !== 'undirected', kind: 'GEXF' };
}

// ---------------------------------------------------------------- OPML
export interface Outline { text: string; note: string; url: string; kids: Outline[] }
export function readOpml(src: string): { title: string; items: Outline[]; count: number } {
  const doc = parseXml(src), top = doc.kids.find(k => k.name.toLowerCase() === 'opml');
  if (!top) throw new Error('it is not an OPML outline');
  let count = 0;
  const walk = (e: El, depth: number): Outline[] => (depth > 40 ? [] : kids(e, 'outline').map(o => { count++; return { text: (o.attrs.text || o.attrs.title || '').slice(0, 2000), note: (o.attrs._note || o.attrs.note || '').slice(0, 10000), url: o.attrs.htmlUrl || o.attrs.xmlUrl || o.attrs.url || '', kids: walk(o, depth + 1) }; }));
  const items = walk(find(top, 'body') ?? top, 0);
  if (!count) throw new Error('the outline is empty');
  return { title: text(top, 'head/title') || 'Outline', items, count };
}

// ---------------------------------------------------------------- GEDCOM
export interface Person { id: string; name: string; sex: string; born: string; place: string; died: string; famc: string[]; fams: string[] }
export interface Family { id: string; husb: string; wife: string; kids: string[]; married: string }
export function readGedcom(src: string): { people: Person[]; families: Family[]; source: string } {
  const people = new Map<string, Person>(), families = new Map<string, Family>();
  let cur: Person | Family | null = null, l1 = '', source = '';
  const lines = src.replace(/^﻿/, '').split(/\r\n?|\n/);
  if (!/^\s*0\s+HEAD/i.test(lines[0] ?? '')) throw new Error('it is not a GEDCOM file (it should start with 0 HEAD)');
  for (const line of lines) {
    const m = /^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?:\s(.*))?$/.exec(line); if (!m) continue;
    const lvl = Number(m[1]), xref = m[2], tag = m[3].toUpperCase(), val = (m[4] ?? '').trim();
    if (lvl === 0) {
      cur = null; l1 = '';
      if (tag === 'INDI' && xref) { cur = { id: xref, name: '', sex: '', born: '', place: '', died: '', famc: [], fams: [] }; people.set(xref, cur); }
      else if (tag === 'FAM' && xref) { cur = { id: xref, husb: '', wife: '', kids: [], married: '' }; families.set(xref, cur); }
      if (people.size > 100_000) throw new Error('it has more than 100,000 people, too many to open here');
      continue;
    }
    if (lvl === 1) l1 = tag;
    if (lvl === 1 && tag === 'SOUR' && !cur) source = val;
    if (!cur) continue;
    if ('sex' in cur) {
      if (lvl === 1 && tag === 'NAME' && !cur.name) cur.name = val.replace(/\//g, '').replace(/\s+/g, ' ').trim();
      else if (lvl === 1 && tag === 'SEX') cur.sex = val;
      else if (lvl === 1 && tag === 'FAMC') cur.famc.push(val);
      else if (lvl === 1 && tag === 'FAMS') cur.fams.push(val);
      else if (lvl === 2 && tag === 'DATE' && l1 === 'BIRT') cur.born = val;
      else if (lvl === 2 && tag === 'PLAC' && l1 === 'BIRT') cur.place = val;
      else if (lvl === 2 && tag === 'DATE' && l1 === 'DEAT') cur.died = val;
      else if (lvl === 1 && tag === 'DEAT' && val === 'Y' && !cur.died) cur.died = 'yes';
    } else {
      if (lvl === 1 && tag === 'HUSB') cur.husb = val;
      else if (lvl === 1 && tag === 'WIFE') cur.wife = val;
      else if (lvl === 1 && tag === 'CHIL') cur.kids.push(val);
      else if (lvl === 2 && tag === 'DATE' && l1 === 'MARR') cur.married = val;
    }
  }
  if (!people.size) throw new Error('no people in it');
  return { people: [...people.values()], families: [...families.values()], source };
}
export function gedcomRows(g: ReturnType<typeof readGedcom>): { people: string[][]; families: string[][] } {
  const name = new Map(g.people.map(p => [p.id, p.name || p.id]));
  const fam = new Map(g.families.map(f => [f.id, f]));
  const people = [['ID', 'Name', 'Sex', 'Born', 'Birthplace', 'Died', 'Father', 'Mother', 'Spouses'], ...g.people.map(p => {
    const f = fam.get(p.famc[0] ?? '');
    const spouses = p.fams.map(id => fam.get(id)).map(x => (x ? (x.husb === p.id ? x.wife : x.husb) : '')).filter(Boolean).map(id => name.get(id) ?? id);
    return [p.id.replace(/@/g, ''), p.name, p.sex, p.born, p.place, p.died, f?.husb ? name.get(f.husb) ?? '' : '', f?.wife ? name.get(f.wife) ?? '' : '', spouses.join('; ')];
  })];
  const families = [['Family', 'Partner 1', 'Partner 2', 'Married', 'Children'], ...g.families.map(f => [f.id.replace(/@/g, ''), name.get(f.husb) ?? '', name.get(f.wife) ?? '', f.married, f.kids.map(k => name.get(k) ?? k).join('; ')])];
  return { people, families };
}

// ---------------------------------------------------------------- CAMT.053
export interface Camt { rows: string[][]; currency: string; account: string; opening: number | null; closing: number | null; booked: number; pending: number; statements: number; from: string; to: string }
export function readCamt(src: string): Camt {
  const doc = parseXml(src), top = doc.kids[0];
  const stmts = top ? all(top, 'Stmt') : [];
  if (!top || top.name !== 'Document' || !stmts.length) throw new Error(top && all(top, 'Rpt').length ? 'it is a CAMT.052 intraday report, not a statement; only CAMT.053 statements are read' : 'it is not a CAMT.053 bank statement');
  const rows = [['Date', 'Description', 'Amount', 'Value date', 'Counterparty', 'Reference']];
  let currency = '', opening: number | null = null, closing: number | null = null, booked = 0, pending = 0, from = '', to = '';
  const iban = text(stmts[0], 'Acct/Id/IBAN') || text(stmts[0], 'Acct/Id/Othr/Id');
  const signed = (e: El | undefined) => { const a = Number(text(e, 'Amt')); return Number.isFinite(a) ? (text(e, 'CdtDbtInd') === 'DBIT' ? -a : a) : NaN; };
  for (const s of stmts) {
    currency ||= text(s, 'Acct/Ccy') || (find(s, 'Ntry/Amt')?.attrs.Ccy ?? '');
    for (const b of kids(s, 'Bal')) {
      const code = text(b, 'Tp/CdOrPrtry/Cd'), v = signed(b);
      if ((code === 'OPBD' || code === 'PRCD') && opening === null && Number.isFinite(v)) { opening = v; from = text(b, 'Dt/Dt') || text(b, 'Dt/DtTm').slice(0, 10); }
      if (code === 'CLBD' && Number.isFinite(v)) { closing = v; to = text(b, 'Dt/Dt') || text(b, 'Dt/DtTm').slice(0, 10); }
    }
    for (const n of kids(s, 'Ntry')) {
      const sts = text(n, 'Sts/Cd') || text(n, 'Sts');
      if (sts && sts !== 'BOOK') { pending++; continue; }
      const v = signed(n); if (!Number.isFinite(v)) continue;
      const tx = find(n, 'NtryDtls/TxDtls');
      const party = text(tx, 'RltdPties/Cdtr/Nm') || text(tx, 'RltdPties/Cdtr/Pty/Nm') || text(tx, 'RltdPties/Dbtr/Nm') || text(tx, 'RltdPties/Dbtr/Pty/Nm');
      const what = [text(tx, 'RmtInf/Ustrd'), text(n, 'AddtlNtryInf')].filter(Boolean).join(' · ') || party || text(n, 'BkTxCd/Prtry/Cd');
      rows.push([text(n, 'BookgDt/Dt') || text(n, 'BookgDt/DtTm').slice(0, 10), what.slice(0, 500), String(Math.round(v * 100) / 100), text(n, 'ValDt/Dt'), party, text(n, 'AcctSvcrRef') || text(tx, 'Refs/EndToEndId')]);
      booked++;
      if (booked > 200_000) throw new Error('it has more than 200,000 entries, too many to open here');
    }
  }
  // the account number is shown by its last four characters only
  return { rows, currency, account: iban ? `…${iban.replace(/\s/g, '').slice(-4)}` : '', opening, closing, booked, pending, statements: stmts.length, from, to };
}
