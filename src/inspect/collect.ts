// Collect: the values a project's files hold, gathered into one table. Read by rules, without AI: "Label: value" in
// the text, two-column tables of labels and values, form fields, total rows, and lists (a table with column names
// over rows). Every value keeps where it came from. Plain code: given each file's text, tables and fields; no page.
import { readNumber } from './amount';
import { TOTAL } from './consistency';

/** One file as read: its paragraphs and tables (with the page each is on: 0 for a workbook or a Write document), and
 *  its form fields. */
export interface CollectSource {
  id: string; name: string;
  paras: { text: string; page: number }[];
  /** list: a sheet's or CSV's table, read as rows under column names when its first row names them */
  tables: { rows: string[][]; page: number; where?: string; list?: boolean }[];
  fields?: { name: string; value: string }[];
  /** a sheet had more rows or columns than are read */ cut?: boolean;
}
/** A value found: under which label, and where (page, table, field). */
/** A value found: `others` are different values the same file gives for the same label later on (two totals, two
 *  invoices in one PDF), kept so the table can say the value needs checking instead of choosing one quietly. */
export interface Found { label: string; key: string; value: string; where: string; others?: string[] }
/** A list: a table of rows under column names (line items, a register, a CSV). */
export interface List { head: string[]; keys: string[]; rows: string[][]; where: string }
export interface Harvest { id: string; name: string; pairs: Found[]; lists: List[] }

/* words that mean "total" (not a subtotal) in the languages PDFBrick speaks: one column whatever a file calls it
   (French invoices end on "Total TTC", the total with tax) */
const TOTALS = /^(?:grand total|total(?: amount| due| payable| ttc)?|amount due|total général|montant total|montant ttc|importe total|suma total|المجموع|الإجمالي|المبلغ الإجمالي|মোট|সর্বমোট|合计|总计|总额)$/u;

/** A label as compared across files: "Invoice No.", "invoice #", "Inv. number" and "Invoice number" are one; so are
 *  "P.O. number" and "PO #", and "Grand total", "المجموع" and "合计" (the total). */
export function keyOf(label: string): string {
  let k = label.slice(0, 80).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/[:：.]+$/, '').replace(/\[\d+\]/g, '')
    /* initials written with dots: p.o. → po */
    .replace(/\b((?:\p{L}\.){2,})/gu, m => m.replace(/\./g, ''))
    .replace(/^inv\.?(?= )/, 'invoice')
    .replace(/(^|\s)(?:#|no\.?|num\.?|nr\.?|nº|n°|নং|رقم)(?=\s|$)/gu, '$1number')
    .replace(/#/g, ' number ')
    .replace(/[^\p{L}\p{M}\p{N}%]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (TOTALS.test(k)) k = 'total';
  return k;
}

const LABEL = '[\\p{L}][\\p{L}\\p{N}\\p{M} .&/#\'’()-]{0,38}?';
/* "Label: value" from where the line (or the last value) left off: several on a line ("Invoice no: 12  Date: 3 May
   2026"), a value running to the next label or the end */
const PAIR = new RegExp(`\\s*(${LABEL})\\s*[:：]\\s*(\\S.*?)(?=\\s{2,}${LABEL}\\s*[:：]|\\s+\\p{Lu}[\\p{Ll}\\p{N}.#'’-]*(?:\\s[\\p{Ll}\\p{N}.#'’-]+){0,3}\\s*[:：]\\s|\\s+\\|\\s+|\\t|$)`, 'uy');
/* a label is a name for a value, not the start of a sentence ("The reason is: …", "Dear Sir: …", "Note: …") */
const NOT_FIRST = /^(?:the|a|an|this|that|these|those|i|we|you|he|she|it|they|my|our|your|his|her|their|please|dear|note|notes|warning|caution|important|step|version|re|fw|fwd|mr|mrs|ms|dr|q|a|ps|p\.s)\b/i;
const NOT_IN = /\b(?:is|are|was|were|be|been|said|says|says|following|because|which|who|will|would|should|can|could|has|have|had|do|does|did)\b/i;
const isText = (s: string) => !!s.trim() && readNumber(s) === null;

/** The "Label: value" pairs in a paragraph. */
export function pairsIn(text: string): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  /* (a long run of text is split where it has gaps or separators first; what is still long is a passage, not pairs) */
  for (const line of text.split(/\n|\s{3,}|\t|\s\|\s|;\s/)) {
    if (line.length > 400) continue;
    /* (text that is no pair, "page 2 of 9, Total: 1,240", is passed over a word at a time; a label found after it
       starts with a capital, as a label in the middle of a line does, so words in a sentence are not taken for one) */
    let at = 0, passed = false;
    while (at < line.length) {
      PAIR.lastIndex = at;
      const m = PAIR.exec(line);
      if (!m || (passed && !/^\s*\p{Lu}/u.test(m[0]))) { const sp = line.slice(at + 1).search(/\s/); if (sp < 0) break; at += 1 + sp; passed = true; continue; }
      at = Math.max(at + 1, PAIR.lastIndex); passed = false;
      const label = m[1].trim(), value = m[2].trim().replace(/[;,]$/, '');
      /* a time (at 10:30), an address (https://), a drive (C:\), a sentence: none of them pairs */
      if (/(?:^|\s)\d{1,2}$/.test(label) && /^\d{2}\b/.test(value)) continue;
      if (/^[\\/]/.test(value) || /^(https?|ftp|mailto|file)$/i.test(label) || label.length < 2) continue;
      if (NOT_FIRST.test(label) || NOT_IN.test(label) || label.split(/\s+/).length > 5) continue;
      if (!value || value.length > 120 || value.split(/\s+/).length > 12) continue;
      out.push({ label, value });
    }
  }
  return out;
}

/* a column name that is an amount: what a list of items has over its numbers */
const AMOUNT_HEAD = /amount|cost|price|qty|quantity|total|value|sum|hours|rate|fee|\p{Sc}|montant|prix|precio|importe|cantidad|المبلغ|السعر|الكمية|পরিমাণ|দাম|金额|数量|价格|单价/iu;

/** What a table is: a list (names over rows), labels and values side by side, or neither. */
function tableKind(rows: string[][], sheet = false): 'list' | 'pairs' | 'grid' | null {
  const body = rows.filter(r => r.some(c => c.trim()));
  if (!body.length) return null;
  const cols = Math.max(...body.map(r => r.length));
  const head = body[0];
  const headed = head.filter(c => c.trim()).length >= Math.min(2, cols) && head.every(c => !c.trim() || isText(c));
  const label = (c: string | undefined) => !!c && isText(c) && c.trim().length <= 40;
  if (cols === 2 && !(sheet && headed && body.length >= 2)) {
    /* two columns: a list when the first row names them, the second an amount ("Item | Cost"), with numbers below it;
       otherwise a label beside each value ("Vendor | Acme", "Total | 1,240") */
    const below = body.slice(1).map(r => r[1] ?? '').filter(c => c.trim());
    if (headed && body.length >= 2 && AMOUNT_HEAD.test(head[1] ?? '') && below.length && below.filter(c => !isText(c)).length / below.length >= 0.8) return 'list';
    /* (years or numbers down the side, named in the first row: "Year | Country") */
    const side = body.slice(1).map(r => r[0] ?? '').filter(c => c.trim());
    if (headed && side.length >= 2 && side.filter(c => !isText(c)).length / side.length >= 0.8) return 'list';
    return body.every(r => label(r[0])) ? 'pairs' : null;
  }
  /* four or six columns of label, value, label, value (an invoice's heading box) */
  if (!sheet && cols % 2 === 0 && cols <= 6 && body.length <= 8 && body.every(r => r.every((c, i) => i % 2 || !c.trim() || label(c))) && !(headed && body.slice(1).some(r => r.some((c, i) => i % 2 === 0 && c.trim() && !isText(c))))) {
    if (body.some(r => r.some((c, i) => i % 2 === 1 && !isText(c) && c.trim())) || !headed) return 'grid';
  }
  return headed && body.length >= 2 ? 'list' : null;
}

/** Two writings of one value: the same amount ("1,240.00" and "1240"), else the same text. */
function same(a: string, b: string) {
  const x = readNumber(a), y = readNumber(b);
  /* (100 and 100% are not the same value) */
  if (x && y) return x.value === y.value && fits(currencyOf(a), currencyOf(b)) && (x.unit === '%') === (y.unit === '%');
  return a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
}

/* currency signs by the code they stand for; "$" stays "$" (dollars of which country is not said) */
const SIGNS: Record<string, string> = { '€': 'EUR', '£': 'GBP', '¥': 'JPY', '৳': 'BDT', '₹': 'INR', '₨': 'PKR', '₩': 'KRW', '₺': 'TRY', '₽': 'RUB', '₪': 'ILS', '₦': 'NGN', '₱': 'PHP', '฿': 'THB', '₫': 'VND' };
/** The currency an amount is written in (EUR, GBP, "$", CAD…), or null when it names none. */
export function currencyOf(v: string): string | null {
  if (readNumber(v) === null) return null;
  const code = /(?:^|[^A-Z])([A-Z]{3})(?![A-Z])/.exec(v)?.[1]; if (code) return code;
  /* rupees and taka in letters: Rs (whose rupees is not said) and Tk (the taka) */
  const unit = readNumber(v)?.unit; if (unit === 'Rs') return 'Rs'; if (unit === 'Tk') return 'BDT';
  /* dollars that say whose: US$, CA$ or C$, A$… */
  const whose = /(?:^|[^A-Z])([A-Z]{1,2})\$/.exec(v)?.[1]; if (whose && DOLLARS[whose]) return DOLLARS[whose];
  const sign = /\p{Sc}/u.exec(v)?.[0]; if (!sign) return null;
  return SIGNS[sign] ?? sign;
}
const DOLLARS: Record<string, string> = { US: 'USD', CA: 'CAD', C: 'CAD', AU: 'AUD', A: 'AUD', NZ: 'NZD', HK: 'HKD', S: 'SGD', SG: 'SGD', MX: 'MXN', R: 'BRL' };
/* the currencies a sign that does not say whose can be: "$" any dollar (and BRL's R$), "Rs" any rupee */
const BARE: Record<string, Set<string>> = { $: new Set(['USD', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD', 'MXN', 'BRL']), Rs: new Set(['INR', 'PKR', 'LKR', 'NPR']) };
/** Whether two currencies can be the same: a bare "$" fits any dollar, a bare "Rs" any rupee, whose ever it is. */
export const fits = (a: string | null, b: string | null) => a === b || (!!a && !!b && (!!BARE[a]?.has(b) || !!BARE[b]?.has(a)));

/** Everything a file holds that can go into the table. */
export function harvest(src: CollectSource): Harvest {
  const pairs: Found[] = [], lists: List[] = [];
  const add = (label: string, value: string, where: string) => {
    const key = keyOf(label); if (!key || !value.trim()) return;
    /* the first time a label is given is its value (a later "Total" in another table is the same total again); a
       later different value is kept beside it, to be checked */
    const had = pairs.find(p => p.key === key);
    if (had) { if (!same(had.value, value) && !had.others?.some(o => same(o, value))) (had.others ??= []).push(value.trim()); return; }
    pairs.push({ label: label.trim().replace(/[:：]\s*$/, ''), key, value: value.trim(), where });
  };
  const at = (page: number) => (page ? `p. ${page}` : '');
  for (const f of src.fields ?? []) add(f.name.split('.').pop()!.replace(/\[\d+\]/g, '').replace(/[_]+/g, ' '), f.value, 'field');
  for (const p of src.paras) for (const x of pairsIn(p.text)) add(x.label, x.value, at(p.page));
  for (const tb of src.tables) {
    const where = tb.where ?? at(tb.page);
    const kind = tableKind(tb.rows, tb.list);
    if (kind === 'pairs') { for (const r of tb.rows) if (r[0]?.trim()) add(r[0], r.slice(1).find(c => c.trim()) ?? '', where); continue; }
    if (kind === 'grid') { for (const r of tb.rows) for (let i = 0; i + 1 < r.length; i += 2) if (r[i]?.trim()) add(r[i], r[i + 1] ?? '', where); continue; }
    if (kind !== 'list') continue;
    const body = tb.rows.filter(r => r.some(c => c.trim()));
    /* (a column with no name is left out: it could not be matched with another file's) */
    const head = body[0].map(c => c.trim()), rows: string[][] = [];
    for (const r of body.slice(1)) {
      /* a total row is the file's total, not a line of the list */
      const label = r.find(c => c.trim()) ?? '';
      if (TOTAL.test(label) && readNumber(label) === null) { const v = [...r].reverse().find(c => readNumber(c) !== null); if (v) add(label, v, where); continue; }
      rows.push(head.map((_, i) => (r[i] ?? '').trim()));
    }
    if (rows.length) lists.push({ head, keys: head.map(h => (h ? keyOf(h) : '')), rows, where });
  }
  /* a numbered run of the same label ("Paragraph 1:", "Paragraph 2:" … in a long text) is text, not values; and a file
     gives at most 80 */
  const stem = (l: string) => /^(.*\D)\s*\d+$/.exec(l)?.[1].trim().toLowerCase();
  const runs = new Map<string, number>();
  for (const p of pairs) { const s = stem(p.label); if (s) runs.set(s, (runs.get(s) ?? 0) + 1); }
  const kept = pairs.filter(p => (runs.get(stem(p.label) ?? '') ?? 0) < 3).slice(0, 80);
  return { id: src.id, name: src.name, pairs: kept, lists };
}

/** A column the person can choose: its label as most files write it, and how many files have it. */
export interface Column { key: string; label: string; files: number; list: boolean }
export function columns(all: Harvest[]): Column[] {
  const by = new Map<string, { labels: Map<string, number>; files: Set<string>; list: boolean }>();
  const note = (key: string, label: string, file: string, list: boolean) => {
    const c = by.get(key) ?? { labels: new Map(), files: new Set(), list: false };
    c.labels.set(label, (c.labels.get(label) ?? 0) + 1); c.files.add(file); c.list ||= list; by.set(key, c);
  };
  for (const h of all) {
    for (const p of h.pairs) note(p.key, p.label, h.id, false);
    for (const l of h.lists) l.keys.forEach((k, i) => { if (k) note(k, l.head[i], h.id, true); });
  }
  return [...by.entries()].map(([key, c]) => ({ key, label: [...c.labels.entries()].sort((a, b) => b[1] - a[1])[0][0], files: c.files.size, list: c.list }))
    .sort((a, b) => b.files - a.files || Number(a.list) - Number(b.list) || a.label.localeCompare(b.label));
}

/** One row of the table: its values by column key, where each came from, and the file. */
/** Why a value should be checked: the file gives other values for it, or it is in another currency than the rest
 *  of its column. */
export interface Doubt { others?: string[]; currency?: { own: string; most: string } }
export interface Row { file: string; name: string; values: Map<string, string>; where: Map<string, string>; doubts: Map<string, Doubt> }
/** The table: one row a file; a file with a list in the chosen columns gives a row for each line of it (with the
 *  file's own values beside each; of every such list, when it has several). */
export function table(all: Harvest[], chosen: string[]): Row[] {
  const out: Row[] = [];
  for (const h of all) {
    const own = new Map<string, string>(), where = new Map<string, string>(), doubts = new Map<string, Doubt>();
    for (const p of h.pairs) if (chosen.includes(p.key)) { own.set(p.key, p.value); where.set(p.key, p.where); if (p.others?.length) doubts.set(p.key, { others: p.others }); }
    const lists = h.lists.filter(l => l.keys.some(k => chosen.includes(k) && !own.has(k)));
    if (!lists.length) { out.push({ file: h.id, name: h.name, values: own, where, doubts }); continue; }
    for (const list of lists) for (const r of list.rows) {
      const values = new Map(own), w = new Map(where);
      list.keys.forEach((k, i) => { if (chosen.includes(k) && !values.has(k) && r[i]) { values.set(k, r[i]); w.set(k, list.where); } });
      out.push({ file: h.id, name: h.name, values, where: w, doubts: new Map([...doubts].map(([k, d]) => [k, { ...d }])) });
    }
  }
  /* a column of amounts in more than one currency: those not in the column's usual one are marked (they would not
     add up with the rest) */
  for (const k of chosen) {
    const cur = out.map(r => { const v = r.values.get(k); return v ? currencyOf(v) : null; });
    const count = new Map<string, number>(); for (const c of cur) if (c) count.set(c, (count.get(c) ?? 0) + 1);
    if (count.size < 2) continue;
    const by = [...count].sort((a, b) => b[1] - a[1]), most = by[0][0];
    /* (a bare "$" beside US$ or CAD is not another currency, nor "Rs" beside INR; with "$" the most, the dollars that
       say whose are held to the one most of them name, and so are rupees) */
    const named = by.find(([c]) => !!BARE[most]?.has(c))?.[0];
    out.forEach((r, i) => {
      const c = cur[i], held = !!(c && BARE[most]?.has(c) && named), odd = c && (!fits(c, most) || (held && c !== named));
      if (c && odd) r.doubts.set(k, { ...r.doubts.get(k), currency: { own: c, most: held ? named! : most } });
    });
  }
  return out;
}

/** Page furniture that sits beside a number without being a value: "Page 2", a page header's number. */
const FURNITURE = /^(?:page|p\.|pg\.?|seite|página|pág\.?|صفحة|পৃষ্ঠা|页|第)$/iu;

/** Lines of a page made of exactly a label and an amount, as "Label: amount". A plain small whole number counts only
 *  beside an amount word (a contents page's "Introduction 1", a header's "Annual Report 2026" are not values); the
 *  top and bottom of the page (headers, footers) are left out when the page height is known; a label's own colon and
 *  numbering ("1. Subtotal:") are dropped; a right-to-left line (amount on the left) is read the other way round. */
export function sideBySide(blocks: { kind: string; x?: number; y?: number; h?: number; spans?: { text: string }[] }[], pageH?: number): string[] {
  const textOf = (b: { spans: { text: string }[] }) => b.spans.map(s => s.text).join('').trim();
  const paras = (blocks.filter(b => b.kind === 'para' && b.spans && b.y !== undefined && b.x !== undefined && b.h !== undefined) as { x: number; y: number; h: number; spans: { text: string }[] }[])
    /* (one wrapped paragraph is not one line) */
    .filter(b => !textOf(b).includes('\n'))
    .filter(b => !pageH || (b.y > pageH * 0.07 && b.y + b.h < pageH * 0.93))
    .sort((p, q) => p.y - q.y);
  const out: string[] = [];
  /* lines: pieces whose middles are level (a band, so a slightly lower third piece still joins the line) */
  const lines: (typeof paras)[] = [];
  for (const b of paras) {
    const last = lines[lines.length - 1], mid = b.y + b.h / 2;
    if (last && last.some(o => Math.abs(o.y + o.h / 2 - mid) < Math.min(o.h, b.h) * 0.5)) last.push(b); else lines.push([b]);
  }
  for (const line of lines) {
    if (line.length !== 2) continue;
    const [p, q] = [...line].sort((m, n) => m.x - n.x);
    /* a tall block beside a short one is a paragraph next to a number, not a line */
    if (Math.max(p.h, q.h) > Math.min(p.h, q.h) * 2.2) continue;
    let l = textOf(p), r = textOf(q);
    if (readNumber(l) !== null && readNumber(r) === null) [l, r] = [r, l];
    l = l.replace(/^(?:\d{1,2}[.)]|\(?[a-z]\)|[•·\-–])\s+/iu, '').replace(/\s*[:：]$/, '').trim();
    if (!l || /[:：]/.test(l) || l.split(/\s+/).length > 5 || readNumber(l) !== null || readNumber(r) === null || FURNITURE.test(l)) continue;
    /* a bare small whole number (no sign, separator, decimals, currency or %) only beside an amount word or a number's name (invoice no. 1042) */
    if (/^[\d০-৯٠-٩]{1,4}$/u.test(r) && !(AMOUNT_HEAD.test(l) || TOTALS.test(l.toLowerCase()) || TOTAL.test(l) || /(?:^|[\s_])(?:number|id)$/.test(keyOf(l)))) continue;
    out.push(`${l}: ${r}`);
  }
  return out;
}

