// Readers for HAR network logs, GraphML and GEXF graphs, OPML outlines, GEDCOM family trees and CAMT.053 bank
// statements. All of them take text and give back plain data, with no page, so they run in the reader worker.
import { parseXml, find, kids, all, text, type El } from './xmlite';
import { t } from '../i18n/i18n';

// ---------------------------------------------------------------- HAR
export interface HarEntry { n: number; start: number; method: string; status: number; type: string; host: string; path: string; /** bytes sent over the network; 0 is a real 0 (from the cache), -1 not known */ size: number; total: number; blocked: number; dns: number; connect: number; tls: number; send: number; wait: number; receive: number; ip: string; proto: string }
export interface Har { entries: HarEntry[]; total: number; pages: string[]; creator: string; dropped: string[] }
export const HAR_MAX = 20_000;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function readHar(src: string): Har {
  let j: { log?: { entries?: unknown[]; pages?: { title?: string }[]; creator?: { name?: string; version?: string } } };
  try { j = JSON.parse(src); } catch { throw new Error(t('it is not valid JSON (a HAR file is JSON)')); }
  const log = j?.log;
  if (!log || !Array.isArray(log.entries)) throw new Error(t('it has no log of requests in it'));
  const raw = log.entries as Record<string, any>[];
  // the earliest start of the whole log, not only of the entries shown
  let t0 = Infinity; for (const e of raw) { const t = Date.parse(e?.startedDateTime); if (t < t0) t0 = t; }
  const entries: HarEntry[] = [];
  const dropped = new Set<string>();
  for (const e of raw.slice(0, HAR_MAX)) {
    if (!e || typeof e !== 'object') continue;
    let u: URL | null = null; try { u = new URL(String(e.request?.url ?? '')); } catch { /* keep the raw text */ }
    const tm = e.timings ?? {};
    if (e.request?.headers?.length || e.response?.headers?.length) dropped.add(t('headers (cookies and sign-in tokens are never copied)'));
    if (e.response?.content?.text) dropped.add(t('response bodies'));
    if (e.request?.postData) dropped.add(t('request bodies (form data)'));
    entries.push({
      n: entries.length + 1, start: Number.isFinite(t0) ? Math.max(0, Date.parse(e.startedDateTime) - t0) || 0 : 0,
      method: String(e.request?.method ?? '').slice(0, 10), status: Number(e.response?.status) || 0,
      type: String(e.response?.content?.mimeType ?? '').split(';')[0].slice(0, 60),
      host: u?.host ?? '', path: u ? `${u.pathname}${u.search ? '?…' : ''}`.slice(0, 300) : String(e.request?.url ?? '').slice(0, 300),
      // bodySize is what came over the wire (0 when it came from the cache); content.size is the unpacked size, a
      // different thing, used only when the transfer size was not recorded (-1 or missing)
      size: typeof e.response?.bodySize === 'number' && e.response.bodySize >= 0 ? e.response.bodySize : typeof e.response?.content?.size === 'number' && e.response.content.size >= 0 ? e.response.content.size : -1, total: num(e.time),
      blocked: num(tm.blocked), dns: num(tm.dns), connect: num(tm.connect), tls: num(tm.ssl), send: num(tm.send), wait: num(tm.wait), receive: num(tm.receive),
      ip: String(e.serverIPAddress ?? '').slice(0, 45), proto: String(e.response?.httpVersion ?? '').slice(0, 12),
    });
  }
  // query strings can carry tokens: only "?…" is kept, never the values
  if (raw.some(e => String(e?.request?.url ?? '').includes('?'))) dropped.add(t('query strings of addresses (they can hold tokens)'));
  return { entries, total: raw.length, pages: (log.pages ?? []).map(p => String(p?.title ?? '')).filter(Boolean).slice(0, 20), creator: [log.creator?.name, log.creator?.version].filter(Boolean).join(' '), dropped: [...dropped] };
}
export function harRows(h: Har): string[][] {
  const r1 = (n: number) => (n ? String(Math.round(n * 10) / 10) : '');
  return [['#', 'Start ms', 'Method', 'Status', 'Type', 'Host', 'Path', 'Size KB', 'Total ms', 'Blocked', 'DNS', 'Connect', 'TLS', 'Send', 'Wait (TTFB)', 'Receive', 'Server IP', 'Protocol'],
    ...h.entries.map(e => [String(e.n), r1(e.start) || '0', e.method, e.status ? String(e.status) : '', e.type, e.host, e.path, e.size >= 0 ? (e.size / 1024).toFixed(1) : '', r1(e.total), r1(e.blocked), r1(e.dns), r1(e.connect), r1(e.tls), r1(e.send), r1(e.wait), r1(e.receive), e.ip, e.proto])];
}

// ---------------------------------------------------------------- GraphML and GEXF
export interface Graph { nodes: { id: string; label: string; x?: number; y?: number; group?: string }[]; edges: { a: string; b: string; label: string; /** set when the edge says so itself, overriding the graph's default */ directed?: boolean }[]; directed: boolean; kind: string; /** more graphs were in the file than the one shown */ more?: number;
  /** every node and edge in the file (nodes and edges hold only the first ones read) */ totalNodes?: number; totalEdges?: number;
  /** the file is cut short: the element it ends inside */ cut?: string }
export const GRAPH_MAX = 3000;

export function readGraph(src: string): Graph {
  const doc = parseXml(src), top = doc.kids[0];
  if (!top || !/^(graphml|gexf)$/i.test(top.name)) throw new Error(t('it is not a GraphML or GEXF graph'));
  const g = top.name.toLowerCase() === 'gexf' ? gexf(top) : graphml(top);
  // a file cut short opens what was read, and says where it ends (as CAMT does)
  if (doc.unclosed?.length) g.cut = doc.unclosed[doc.unclosed.length - 1];
  return g;
}
function graphml(top: El): Graph {
  const keys = new Map(kids(top, 'key').map(k => [k.attrs.id, (k.attrs['attr.name'] ?? k.attrs.id ?? '').toLowerCase()]));
  // a key's <default> is the value for every node or edge that does not give its own
  const defaults = (forWhat: string) => { const d: Record<string, string> = {}; for (const k of kids(top, 'key')) { const v = text(find(k, 'default')); if (v && (k.attrs.for ?? 'all') !== (forWhat === 'node' ? 'edge' : 'node')) d[keys.get(k.attrs.id) ?? k.attrs.id] = v; } return d; };
  const nodeDef = defaults('node'), edgeDef = defaults('edge');
  // every top-level graph is read (a file may hold several); nested graphs inside nodes come along with all()
  const graphs = kids(top, 'graph'); if (!graphs.length) throw new Error(t('no graph in it'));
  const g: El = { name: 'graph', attrs: graphs[0].attrs, kids: graphs.flatMap(x => x.kids), text: '' };
  const data = (e: El, def: Record<string, string>) => { const d: Record<string, string> = { ...def }; for (const k of kids(e, 'data')) d[keys.get(k.attrs.key) ?? k.attrs.key] = text(k) || text(find(k, 'ShapeNode/NodeLabel')) || all(k, 'NodeLabel').map(x => text(x)).join(' '); return d; };
  // several graphs in one file are drawn together. GraphML ids are meant to be unique in the whole file (edges may
  // join graphs); a graph that reuses another's ids anyway gets its own, so its nodes are not merged into the other's
  const nodes: Graph['nodes'] = [], edges: Graph['edges'] = [], seen = new Set<string>();
  let totalNodes = 0, totalEdges = 0;
  for (const one of graphs) { totalNodes += all(one, 'node', [], Infinity).length; totalEdges += all(one, 'edge', [], Infinity).length; }
  for (const [gi, one] of graphs.entries()) {
    const own = all(one, 'node').map(n => n.attrs.id).filter(Boolean);
    const pre = own.some(id => seen.has(id)) ? `${gi + 1}:` : '', mine = new Set(own);
    own.forEach(id => seen.add(id));
    /* an edge end takes this graph's prefix only when it names one of this graph's nodes: edges may join graphs */
    const end = (id: string | undefined) => (id ? (pre && mine.has(id) ? pre + id : id) : '');
    nodes.push(...all(one, 'node', [], GRAPH_MAX + 1 - nodes.length).map(n => {
      const d = data(n, nodeDef), geo = all(n, 'Geometry')[0];
      return { id: n.attrs.id ? pre + n.attrs.id : '', label: d.label || d.name || d.title || n.attrs.id, group: d.group || d.type || d.kind, x: geo ? Number(geo.attrs.x) : undefined, y: geo ? Number(geo.attrs.y) : undefined };
    }).filter(n => n.id));
    edges.push(...all(one, 'edge', [], GRAPH_MAX * 4 + 1 - edges.length).map(e => ({ a: end(e.attrs.source), b: end(e.attrs.target), label: (() => { const d = data(e, edgeDef); return d.label || d.name || d.weight || ''; })(), directed: e.attrs.directed === 'true' ? true : e.attrs.directed === 'false' ? false : undefined })).filter(e => e.a && e.b));
    if (nodes.length > GRAPH_MAX && edges.length > GRAPH_MAX * 4) break;
  }
  return { nodes, edges, directed: g.attrs.edgedefault !== 'undirected', kind: 'GraphML', more: graphs.length > 1 ? graphs.length - 1 : undefined, totalNodes, totalEdges };
}
function gexf(top: El): Graph {
  const g = find(top, 'graph'); if (!g) throw new Error(t('no graph in it'));
  const attrs = new Map(all(g, 'attribute').map(a => [a.attrs.id, (a.attrs.title ?? '').toLowerCase()]));
  const nodes = all(g, 'node', [], GRAPH_MAX + 1).map(n => {
    const pos = find(n, 'position'), vals = all(n, 'attvalue');
    const group = vals.find(v => /group|type|class|kind/.test(attrs.get(v.attrs.for) ?? ''))?.attrs.value;
    return { id: n.attrs.id, label: n.attrs.label || n.attrs.id, group, x: pos ? Number(pos.attrs.x) : undefined, y: pos ? -Number(pos.attrs.y) : undefined };
  }).filter(n => n.id);
  // an edge without a label shows its weight, as GraphML edges do
  const edges = all(g, 'edge', [], GRAPH_MAX * 4 + 1).map(e => ({ a: e.attrs.source, b: e.attrs.target, label: e.attrs.label || e.attrs.weight || '', directed: e.attrs.type === 'directed' ? true : e.attrs.type === 'undirected' ? false : undefined })).filter(e => e.a && e.b);
  return { nodes, edges, directed: g.attrs.defaultedgetype === 'directed', kind: 'GEXF', totalNodes: all(g, 'node', [], Infinity).length, totalEdges: all(g, 'edge', [], Infinity).length };
}

// ---------------------------------------------------------------- OPML
export interface Outline { text: string; note: string; url: string; /** a subscription's website, when it has one besides its feed (url) */ site?: string; kids: Outline[] }
export const OPML_DEPTH = 150;
export function readOpml(src: string): { title: string; items: Outline[]; count: number; cut: number; /** the file is cut short inside this element */ unclosed?: string } {
  const doc = parseXml(src), top = doc.kids.find(k => k.name.toLowerCase() === 'opml');
  if (!top) throw new Error(t('it is not an OPML outline'));
  let count = 0, cut = 0;
  const under = (e: El): number => kids(e, 'outline').reduce((a, o) => a + 1 + under(o), 0);
  const walk = (e: El, depth: number): Outline[] => (depth >= OPML_DEPTH ? (cut += under(e), []) : kids(e, 'outline').map(o => {
    count++;
    // a subscription's feed is what it is for: xmlUrl comes first, the website is kept beside it
    const feed = o.attrs.xmlUrl || '', site = o.attrs.htmlUrl || o.attrs.url || '';
    return { text: (o.attrs.text || o.attrs.title || '').slice(0, 2000), note: (o.attrs._note || o.attrs.note || '').slice(0, 10000), url: feed || site, ...(feed && site && site !== feed ? { site } : {}), kids: walk(o, depth + 1) };
  }));
  const items = walk(find(top, 'body') ?? top, 0);
  if (!count) throw new Error(t('the outline is empty'));
  return { title: text(top, 'head/title') || 'Outline', items, count, cut, ...(doc.unclosed?.length ? { unclosed: doc.unclosed[doc.unclosed.length - 1] } : {}) };
}

// ---------------------------------------------------------------- GEDCOM
export interface Person { id: string; name: string; sex: string; born: string; place: string; died: string; famc: string[]; fams: string[] }
export interface Family { id: string; husb: string; wife: string; kids: string[]; married: string }
export function readGedcom(src: string): { people: Person[]; families: Family[]; source: string; cut?: boolean } {
  const people = new Map<string, Person>(), families = new Map<string, Family>();
  let cur: Person | Family | null = null, l1 = '', l2 = '', source = '', named = false;
  /* two records that share one @id@ are both kept (the second is not written over the first) */
  const slot = (m: Map<string, unknown>, id: string) => (m.has(id) ? `${id}\u0000${m.size}` : id);
  const lines = src.replace(/^﻿/, '').split(/\r\n?|\n/);
  if (!/^\s*0\s+HEAD/i.test(lines.find(l => l.trim()) ?? '')) throw new Error(t('it is not a GEDCOM file (it should start with 0 HEAD)'));
  for (const line of lines) {
    const m = /^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?:\s(.*))?$/.exec(line); if (!m) continue;
    const lvl = Number(m[1]), xref = m[2], tag = m[3].toUpperCase(), val = (m[4] ?? '').trim();
    if (lvl === 0) {
      cur = null; l1 = ''; l2 = '';
      if (tag === 'INDI' && xref) { cur = { id: xref, name: '', sex: '', born: '', place: '', died: '', famc: [], fams: [] }; people.set(slot(people, xref), cur); }
      else if (tag === 'FAM' && xref) { if (families.size >= 100_000) throw new Error(t('it holds more than 100,000 families, more than this opens')); cur = { id: xref, husb: '', wife: '', kids: [], married: '' }; families.set(slot(families, xref), cur); }
      if (people.size > 100_000) throw new Error(t('it has more than 100,000 people, too many to open here'));
      continue;
    }
    if (lvl === 1) { l1 = tag; l2 = ''; if (tag === 'NAME') named = false; }
    if (lvl === 2) l2 = tag;
    if (lvl === 1 && tag === 'SOUR' && !cur) source = val;
    if (!cur) continue;
    if ('sex' in cur) {
      if (lvl === 1 && tag === 'NAME' && !cur.name) { cur.name = val.replace(/\//g, '').replace(/\s+/g, ' ').trim(); named = true; }
      // a long name goes on in CONC (joined as is) and CONT (a new line, here a space) lines under it
      else if (lvl === 2 && (tag === 'CONC' || tag === 'CONT') && l1 === 'NAME' && named) cur.name = `${cur.name}${tag === 'CONT' ? ' ' : ''}${val.replace(/\//g, '')}`.replace(/\s+/g, ' ').trim();
      else if (lvl === 1 && tag === 'SEX') cur.sex = val;
      else if (lvl === 1 && tag === 'FAMC') cur.famc.push(val);
      else if (lvl === 1 && tag === 'FAMS') cur.fams.push(val);
      else if (lvl === 2 && tag === 'DATE' && l1 === 'BIRT') cur.born = val;
      else if (lvl === 2 && tag === 'PLAC' && l1 === 'BIRT') cur.place = val;
      else if (lvl === 3 && (tag === 'CONC' || tag === 'CONT') && l1 === 'BIRT' && l2 === 'PLAC') cur.place = `${cur.place}${tag === 'CONT' ? ' ' : ''}${val}`;
      else if (lvl === 2 && tag === 'DATE' && l1 === 'DEAT') cur.died = val;
      else if (lvl === 1 && tag === 'DEAT' && val === 'Y' && !cur.died) cur.died = 'yes';
    } else {
      if (lvl === 1 && tag === 'HUSB') cur.husb = val;
      else if (lvl === 1 && tag === 'WIFE') cur.wife = val;
      else if (lvl === 1 && tag === 'CHIL') cur.kids.push(val);
      else if (lvl === 2 && tag === 'DATE' && l1 === 'MARR') cur.married = val;
    }
  }
  if (!people.size) throw new Error(t('no people in it'));
  // every GEDCOM file ends with a 0 TRLR line: without it the file is cut short, and people after the cut are missing
  const cut = !lines.some(l => /^\s*0\s+TRLR\b/i.test(l));
  return { people: [...people.values()], families: [...families.values()], source, ...(cut ? { cut } : {}) };
}
export function gedcomRows(g: ReturnType<typeof readGedcom>): { people: string[][]; families: string[][] } {
  const name = new Map(g.people.map(p => [p.id, p.name || p.id]));
  const fam = new Map(g.families.map(f => [f.id, f]));
  const people = [['ID', 'Name', 'Sex', 'Born', 'Birthplace', 'Died', 'Father', 'Mother', 'Spouses', 'Also a child in'], ...g.people.map(p => {
    const f = fam.get(p.famc[0] ?? '');
    const spouses = p.fams.map(id => fam.get(id)).map(x => (x ? (x.husb === p.id ? x.wife : x.husb) : '')).filter(Boolean).map(id => name.get(id) ?? id);
    // a second family (adoptive, step) is named, not dropped
    const others = p.famc.slice(1).map(id => fam.get(id)).filter(Boolean).map(x => `${x!.id.replace(/@/g, '')} (${[x!.husb, x!.wife].filter(Boolean).map(id => name.get(id) ?? id).join(' and ') || 'no parents named'})`);
    return [p.id.replace(/@/g, ''), p.name, p.sex, p.born, p.place, p.died, f?.husb ? name.get(f.husb) ?? '' : '', f?.wife ? name.get(f.wife) ?? '' : '', spouses.join('; '), others.join('; ')];
  })];
  const families = [['Family', 'Partner 1', 'Partner 2', 'Married', 'Children'], ...g.families.map(f => [f.id.replace(/@/g, ''), name.get(f.husb) ?? '', name.get(f.wife) ?? '', f.married, f.kids.map(k => name.get(k) ?? k).join('; ')])];
  return { people, families };
}

// ---------------------------------------------------------------- CAMT.053
export interface Camt { rows: string[][]; /** '' when the entries are in more than one currency (see currencies) */ currency: string; currencies: string[]; account: string; accounts: string[]; opening: number | null; closing: number | null; booked: number; pending: number; info: number; noAmount: number; statements: number; from: string; to: string }
export function readCamt(src: string): Camt {
  const doc = parseXml(src), top = doc.kids[0];
  // a statement cut short would look complete with whatever entries came before the cut: it is refused
  if (doc.unclosed?.length) throw new Error(t('the file is cut short (it ends inside <{tag}>), so entries may be missing', { tag: doc.unclosed[doc.unclosed.length - 1] }));
  const stmts = top ? all(top, 'Stmt') : [];
  if (!top || top.name !== 'Document' || !stmts.length) throw new Error(top && all(top, 'Rpt').length ? t('it is a CAMT.052 intraday report, not a statement; only CAMT.053 statements are read') : t('it is not a CAMT.053 bank statement'));
  let opening: number | null = null, closing: number | null = null, booked = 0, pending = 0, info = 0, noAmount = 0, from = '', to = '';
  // the account number is shown by its last four characters only
  const last4 = (s: El) => { const id = text(s, 'Acct/Id/IBAN') || text(s, 'Acct/Id/Othr/Id'); return id ? `…${id.replace(/\s/g, '').slice(-4)}` : ''; };
  const accounts = [...new Set(stmts.map(last4).filter(Boolean))];
  // the amount exactly as the bank wrote it (1.234 dinars keeps three decimals), signed; missing is not zero
  // an entry without its credit/debit mark is not guessed to be money in: it is left out and counted like a missing amount
  // the standard writes 1234.56; 1234,56 (a comma written by some banks) is read too. The sign is CdtDbtInd's job
  // and so are thousands marks some banks add: 1.234,56, 1,234.56 and 1 234,56 are all 1234.56
  const plainAmount = (s: string) => {
    const t = s.trim().replace(/[\s  ']/g, '');
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) return t.replace(/\./g, '').replace(',', '.');
    if (/^(?!0+,)\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return t.replace(/,/g, '');
    /* Indian grouping: 1,23,456.78 */
    if (/^(?!0+,)\d{1,2}(,\d{2})*,\d{3}(\.\d+)?$/.test(t)) return t.replace(/,/g, '');
    return t.replace(/^(\d+),(\d+)$/, '$1.$2');
  };
  const amount = (e: El | undefined) => { const t = plainAmount(text(e, 'Amt')), d = text(e, 'CdtDbtInd'); if (!/^\d+(\.\d+)?$/.test(t) || (d !== 'DBIT' && d !== 'CRDT')) return null; return d === 'DBIT' ? `-${t}` : t; };
  const signed = (e: El | undefined) => { const a = amount(e); return a === null ? NaN : Number(a); };
  const entries: { row: string[]; acct: string; ccy: string }[] = [];
  for (const s of stmts) {
    const acct = last4(s), sCcy = text(s, 'Acct/Ccy');
    for (const b of kids(s, 'Bal')) {
      const code = text(b, 'Tp/CdOrPrtry/Cd'), v = signed(b);
      if ((code === 'OPBD' || code === 'PRCD') && opening === null && Number.isFinite(v)) { opening = v; from = text(b, 'Dt/Dt') || text(b, 'Dt/DtTm').slice(0, 10); }
      if (code === 'CLBD' && Number.isFinite(v)) { closing = v; to = text(b, 'Dt/Dt') || text(b, 'Dt/DtTm').slice(0, 10); }
    }
    for (const n of kids(s, 'Ntry')) {
      const sts = (text(n, 'Sts/Cd') || text(n, 'Sts')).toUpperCase();
      // INFO entries are for information only (never booked); PDNG and FUTR are not booked yet
      if (sts === 'INFO') { info++; continue; }
      if (sts && sts !== 'BOOK') { pending++; continue; }
      const a = amount(n); if (a === null) { noAmount++; continue; }
      const tx = find(n, 'NtryDtls/TxDtls');
      const party = text(tx, 'RltdPties/Cdtr/Nm') || text(tx, 'RltdPties/Cdtr/Pty/Nm') || text(tx, 'RltdPties/Dbtr/Nm') || text(tx, 'RltdPties/Dbtr/Pty/Nm');
      const remit = (tx ? all(tx, 'Ustrd') : []).map(u => u.text.trim()).filter(Boolean).join(' ');
      const what = [remit, text(n, 'AddtlNtryInf')].filter(Boolean).join(' · ') || party || text(n, 'BkTxCd/Prtry/Cd');
      entries.push({ row: [text(n, 'BookgDt/Dt') || text(n, 'BookgDt/DtTm').slice(0, 10), what.slice(0, 500), a, text(n, 'ValDt/Dt') || text(n, 'ValDt/DtTm').slice(0, 10), party, text(n, 'AcctSvcrRef') || text(tx, 'Refs/EndToEndId')], acct, ccy: find(n, 'Amt')?.attrs.Ccy || sCcy });
      booked++;
      if (booked > 200_000) throw new Error(t('it has more than 200,000 entries, too many to open here'));
    }
  }
  const currencies = [...new Set(entries.map(e => e.ccy).concat(stmts.map(s => text(s, 'Acct/Ccy'))).filter(Boolean))];
  // several accounts or currencies: each row says its own, and nothing is labelled with the first one's
  const split = accounts.length > 1 || currencies.length > 1;
  const rows = [['Date', 'Description', 'Amount', 'Value date', 'Counterparty', 'Reference', ...(split ? ['Account', 'Currency'] : [])], ...entries.map(e => (split ? [...e.row, e.acct, e.ccy] : e.row))];
  return { rows, currency: currencies.length === 1 ? currencies[0] : '', currencies, account: accounts.length === 1 ? accounts[0] : accounts.join(', '), accounts, opening: accounts.length > 1 ? null : opening, closing: accounts.length > 1 ? null : closing, booked, pending, info, noAmount, statements: stmts.length, from, to };
}
