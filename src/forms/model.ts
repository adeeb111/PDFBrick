// A form's fields as Form Studio sees them (where each sits, what kind it is), its rules (calculations, what each
// field accepts, when it shows), and the edits Form Studio saves. Rules are kept inside the PDF under PDFBrick's own
// key, so they travel with the file; other readers ignore them. When asked, simple totals are also written as the
// standard calculation readers like Acrobat understand (SUM, AVG, MIN, MAX, PRODUCT of fields), never other code.
import { visibleBox } from '../core/page-size';
import { PDFDocument, PDFName, PDFString, PDFHexString, PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFSignature, PDFDict, PDFArray, PDFRef, rgb, type PDFField, type PDFPage } from 'pdf-lib';
import { parse, refs, parseNum, type Node } from './expr';
import { matchWhole } from './pattern';
import { radioOptions, radioValue, choiceValue } from './choices';
import { t } from '../i18n/i18n';

export type Kind = 'text' | 'multiline' | 'number' | 'date' | 'check' | 'choice' | 'radio' | 'sign';
export interface Rule {
  calc?: string; required?: boolean;
  accept?: 'any' | 'number' | 'date' | 'email' | 'phone' | 'pattern'; min?: number; max?: number; pattern?: string;
  showIf?: string; decimals?: number;
}
export type Rules = Record<string, Rule>;
/** Where one box of a field sits: its page, and in page points from the page's top left. */
export interface WidgetBox { page: number; x: number; y: number; w: number; h: number }
/** A field, placed by its first box; `more` holds its other boxes (the same field shown again, often on every page of
 *  a long form, or each button of a radio group). */
export interface FieldGeo extends WidgetBox { name: string; kind: Kind; options: string[]; value: string; readOnly: boolean; required: boolean; more?: WidgetBox[] }

const KEY = PDFName.of('PDFBrickForm');

export async function load(bytes: Uint8Array) { return PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }); }

export function readRules(doc: PDFDocument): Rules {
  const v = doc.catalog.lookup(KEY);
  const s = v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '';
  try { const r = JSON.parse(s || '{}'); return r && typeof r === 'object' ? r as Rules : {}; } catch { return {}; }
}
function writeRules(doc: PDFDocument, rules: Rules) {
  const clean = Object.fromEntries(Object.entries(rules).filter(([, r]) => r && Object.values(r).some(v => v !== undefined && v !== '' && v !== false && v !== 'any')));
  if (Object.keys(clean).length) doc.catalog.set(KEY, PDFHexString.fromText(JSON.stringify(clean))); else doc.catalog.delete(KEY);
}

const kindOf = (f: PDFField, rule?: Rule): Kind =>
  f instanceof PDFCheckBox ? 'check' : f instanceof PDFRadioGroup ? 'radio' : f instanceof PDFDropdown || f instanceof PDFOptionList ? 'choice' : f instanceof PDFSignature ? 'sign'
    : f instanceof PDFTextField ? (rule?.accept === 'number' ? 'number' : rule?.accept === 'date' ? 'date' : f.isMultiline() ? 'multiline' : 'text') : 'text';

type Widget = ReturnType<PDFField['acroField']['getWidgets']>[number];
/** The page a field's box is on, or -1. */
function widgetPage(doc: PDFDocument, w: Widget): number {
  const pages = doc.getPages(), pref = w.P()?.toString();
  const page = pref !== undefined ? pages.findIndex(p => p.ref.toString() === pref) : -1;
  if (page >= 0) return page;
  // a widget without a page reference: found by looking through the pages' annotation lists
  return pages.findIndex(p => p.node.Annots()?.asArray().some(a => (a instanceof PDFRef ? doc.context.lookup(a) : a) === w.dict));
}

/** Every field with each of its boxes, in page points from the top left of the page as it shows (its crop box,
 *  before any turning). A field is placed by its first box that is on a page. */
export function fieldsOf(doc: PDFDocument, rules = readRules(doc)): FieldGeo[] {
  const pages = doc.getPages();
  const out: FieldGeo[] = [];
  for (const f of doc.getForm().getFields()) {
    const boxes = f.acroField.getWidgets().map(w => {
      const page = widgetPage(doc, w);
      if (page < 0) return null;
      const r = w.getRectangle(), c = visibleBox(pages[page]);
      return { page, x: r.x - c.x, y: c.y + c.height - r.y - r.height, w: r.width, h: r.height };
    }).filter((b): b is WidgetBox => !!b);
    if (!boxes.length) continue;
    const [first, ...more] = boxes;
    const name = f.getName(), rule = rules[name];
    let value = '', options: string[] = [];
    if (f instanceof PDFTextField) value = f.getText() ?? '';
    else if (f instanceof PDFCheckBox) value = f.isChecked() ? 'yes' : '';
    else if (f instanceof PDFDropdown || f instanceof PDFOptionList) { value = choiceValue(f); options = f.getOptions(); }
    else if (f instanceof PDFRadioGroup) { value = radioValue(f); options = radioOptions(f); }
    out.push({ name, kind: kindOf(f, rule), ...first, ...(more.length ? { more } : {}), options, value, readOnly: f.isReadOnly(), required: f.isRequired() || !!rule?.required });
  }
  return out;
}

export interface Edits {
  add: { name: string; kind: Kind; page: number; x: number; y: number; w: number; h: number; options?: string[] }[];
  remove: string[];
  /** `rect`: where its first box goes; `more`: its other boxes, as fieldsOf gave them */
  change: { name: string; rename?: string; rect?: { x: number; y: number; w: number; h: number }; more?: WidgetBox[]; options?: string[]; readOnly?: boolean }[];
  rules: Rules;
  /** also write SUM/AVG/MIN/MAX/PRODUCT totals as standard reader calculations */
  readerTotals: boolean;
}

/** A field's box in PDF space from its place on the page as it shows (its crop box, from the top left). */
const box = (page: PDFPage, r: { x: number; y: number; w: number; h: number }) => { const c = visibleBox(page); return { x: c.x + r.x, y: c.y + c.height - r.y - r.h, width: r.w, height: r.h }; };

export async function applyEdits(bytes: Uint8Array, e: Edits): Promise<Uint8Array> {
  const doc = await load(bytes), form = doc.getForm();
  const byName = (n: string) => form.getFields().find(f => f.getName() === n);
  for (const n of e.remove) { const f = byName(n); if (f) form.removeField(f); }
  const rules: Rules = { ...e.rules };
  const renames: { f: NonNullable<ReturnType<typeof byName>>; from: string; to: string }[] = [];
  for (const c of e.change) {
    const f = byName(c.name); if (!f) continue;
    if (c.rect) {
      /* each box on its own page, in the order fieldsOf listed them (the boxes on no page are left out there too) */
      const placed = f.acroField.getWidgets().map(w => ({ w, page: widgetPage(doc, w) })).filter(x => x.page >= 0);
      [c.rect, ...(c.more ?? [])].forEach((r, i) => { const x = placed[i]; if (x) x.w.setRectangle(box(doc.getPage(x.page), r)); });
    }
    if (c.options && (f instanceof PDFDropdown || f instanceof PDFOptionList)) f.setOptions(c.options.filter(Boolean));
    if (c.readOnly !== undefined) { if (c.readOnly) f.enableReadOnly(); else f.disableReadOnly(); }
    if (c.rename && c.rename !== c.name) renames.push({ f, from: c.name, to: c.rename });
  }
  /* renames all at once, so two names swapped (A to B, B to A) or a chain (A to B, B to C) go through; a name kept by
     a field that is not renamed away, or wanted by two, is not taken */
  const leaving = new Set(renames.map(r => r.from));
  const ok = renames.filter(r => (!byName(r.to) || leaving.has(r.to)) && renames.filter(x => x.to === r.to).length === 1);
  const kept = ok.map(r => rules[r.from]);
  ok.forEach((r, i) => { r.f.acroField.setPartialName(`\u0001rename${i}`); delete rules[r.from]; });
  ok.forEach((r, i) => { r.f.acroField.setPartialName(r.to); if (kept[i]) rules[r.to] = kept[i]; });
  for (const a of e.add) {
    if (a.page < 0 || a.page >= doc.getPageCount() || a.w < 4 || a.h < 4 || byName(a.name)) continue;
    const page = doc.getPage(a.page), r = box(page, a), border = { borderColor: rgb(0.36, 0.38, 0.44), borderWidth: 1 };
    if (a.kind === 'check') form.createCheckBox(a.name).addToPage(page, { ...r, ...border });
    else if (a.kind === 'choice') { const d = form.createDropdown(a.name); d.setOptions((a.options ?? []).filter(Boolean)); d.addToPage(page, { ...r, ...border }); }
    else { const t = form.createTextField(a.name); if (a.kind === 'multiline') t.enableMultiline(); t.addToPage(page, { ...r, borderWidth: 0.6, borderColor: rgb(0.7, 0.72, 0.76) }); t.setFontSize(a.kind === 'multiline' ? 10 : Math.max(6, Math.min(12, a.h * 0.62))); }
  }
  // required: the PDF's own flag too, so other readers ask for it
  for (const f of form.getFields()) { const r = rules[f.getName()]; if (r?.required) f.enableRequired(); else if (r && !r.required) f.disableRequired(); }
  // a calculated field is worked out, not typed
  for (const [n, r] of Object.entries(rules)) if (r.calc) byName(n)?.enableReadOnly();
  writeRules(doc, rules);
  readerScripts(doc, rules, e.readerTotals);
  return doc.save();
}

/** SUM(A, B, C) or A + B + C, and the same with AVG, MIN, MAX, PRODUCT: the totals other readers can work out
 *  themselves. Anything else stays a PDFBrick rule (worked out when the form is filled in PDFBrick). */
export function simpleTotal(src: string): { fn: 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'PRD'; fields: string[] } | null {
  // read with the formula reader itself, so only a whole formula that is one such total counts, and names with
  // commas, brackets or + in them stay whole
  let n: Node;
  try { n = parse(src); } catch { return null; }
  const plus = (x: Node): string[] | null => {
    if (x.t === 'ref') return [x.name];
    if (x.t !== 'bin' || x.op !== '+') return null;
    const a = plus(x.a), b = plus(x.b);
    return a && b ? [...a, ...b] : null;
  };
  if (n.t === 'call' && ['SUM', 'AVG', 'AVERAGE', 'MIN', 'MAX', 'PRODUCT'].includes(n.fn)) {
    const fields = n.args.map(a => a.t === 'ref' ? a.name : null);
    if (!fields.length || fields.some(x => x === null)) return null;
    return { fn: n.fn === 'AVERAGE' ? 'AVG' : n.fn === 'PRODUCT' ? 'PRD' : n.fn as 'SUM', fields: fields as string[] };
  }
  const sum = n.t === 'bin' ? plus(n) : null;
  return sum ? { fn: 'SUM', fields: sum } : null;
}

function readerScripts(doc: PDFDocument, rules: Rules, on: boolean) {
  const form = doc.getForm(), acro = form.acroForm.dict, ctx = doc.context;
  const order: PDFRef[] = [], names = form.getFields().map(f => f.getName());
  // other readers look fields up by their exact names; PDFBrick ignores case, so [price] is written as Price
  const exact = (n: string) => names.includes(n) ? n : names.find(x => x.toLowerCase() === n.toLowerCase());
  for (const f of form.getFields()) {
    const d = f.acroField.dict, r = rules[f.getName()], total = on && r?.calc ? simpleTotal(r.calc) : null;
    const fields = total?.fields.map(exact);
    const t = total && fields?.every(Boolean) ? { fn: total.fn, fields: fields as string[] } : null;
    const aa = d.lookup(PDFName.of('AA'));
    // only the calculation PDFBrick wrote before is replaced; a form's own scripts are left as they are
    if (aa instanceof PDFDict && aa.get(PDFName.of('C')) && (aa.lookup(PDFName.of('C')) as PDFDict | undefined)?.get(PDFName.of('PDFBrick'))) aa.delete(PDFName.of('C'));
    if (!t) continue;
    const js = `AFSimple_Calculate("${t.fn}", new Array(${t.fields.map(n => JSON.stringify(n)).join(', ')}));`;
    // a hex string needs no escaping: a ( or ) in a field name cannot end it early and change the action. Plain
    // letters are written as they are; other scripts as UTF-16, as the standard has for text
    const ascii = /^[\x20-\x7e]*$/.test(js);
    const JS = ascii ? PDFHexString.of([...js].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')) : PDFHexString.fromText(js);
    const action = ctx.obj({ S: 'JavaScript', JS, PDFBrick: true });
    const holder = aa instanceof PDFDict ? aa : ctx.obj({});
    holder.set(PDFName.of('C'), action);
    d.set(PDFName.of('AA'), holder);
    order.push(f.acroField.ref);
  }
  /* the order the form itself works its totals out in stays; PDFBrick's own totals come after it, and go when not wanted */
  const was = acro.lookup(PDFName.of('CO')), mine = new Set(order.map(String));
  const kept = was instanceof PDFArray ? was.asArray().filter(x => { if (mine.has(String(x))) return false; const d = x instanceof PDFRef ? ctx.lookup(x) : x, aa = d instanceof PDFDict ? d.lookup(PDFName.of('AA')) : undefined; return aa instanceof PDFDict && !!aa.get(PDFName.of('C')); }) : [];
  if (kept.length + order.length) acro.set(PDFName.of('CO'), ctx.obj([...kept, ...order])); else acro.delete(PDFName.of('CO'));
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthOf = (s: string) => s.length >= 3 ? MONTHS.findIndex(m => m.startsWith(s.toLowerCase())) + 1 : 0;
const realDay = (y: number, m: number, d: number) => {
  const year = y < 100 ? 2000 + y : y;
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(year, m, 0)).getUTCDate();
};
/** A real date as people write one: 2026-11-30, 30/11/2026 or 11/30/2026 (either order, as long as one is a real
 *  day), 30 Nov 2026, November 30, 2026. Not 2026-02-31, 99/99/9999 or a lone number. */
export function isDate(v: string): boolean {
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
  if (m) return realDay(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(v);
  if (m) return realDay(+m[3], +m[2], +m[1]) || realDay(+m[3], +m[1], +m[2]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s.-]+([a-z]+)\.?[\s,.-]+(\d{4})$/i.exec(v);
  if (m) return realDay(+m[3], monthOf(m[2]), +m[1]);
  m = /^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(v);
  if (m) return realDay(+m[3], monthOf(m[1]), +m[2]);
  return false;
}

/** What is wrong with an answer, or null. */
export function check(rule: Rule | undefined, value: string): string | null {
  const v = value.trim();
  if (!rule) return null;
  if (!v) return rule.required ? t('Needs an answer.') : null;
  switch (rule.accept) {
    case 'number': {
      const n = parseNum(v);
      if (n === null) return t('Must be a number.');
      if (rule.min !== undefined && n < rule.min) return t('At least {n}.', { n: rule.min });
      if (rule.max !== undefined && n > rule.max) return t('At most {n}.', { n: rule.max });
      return null;
    }
    case 'date': return isDate(v) ? null : t('Must be a date, like 2026-11-30.');
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : t('Must be an email address.');
    case 'phone': return /^[+()\p{Nd}\s.-]{7,}$/u.test(v) && (v.match(/\p{Nd}/gu)?.length ?? 0) >= 5 ? null : t('Must be a phone number.');
    /* matched without the browser's matcher, which some patterns from a file can keep busy for minutes */
    case 'pattern': return matchWhole(rule.pattern ?? '.*', v) === false ? t('Does not match the expected form.') : null;
  }
  if (rule.max !== undefined && v.length > rule.max) return t('At most {n} characters.', { n: rule.max });
  return null;
}

/** Whether an answer was let through without its pattern being checked: the pattern cannot be read (\1, (?=…)) or
 *  is too big to check against an answer this long. The answer is kept; filling says so. */
export const unchecked = (rule: Rule | undefined, value: string) => rule?.accept === 'pattern' && !!value.trim() && matchWhole(rule.pattern ?? '.*', value.trim()) === null;

/** Checks a rule's formulas and pattern can be read; the message for the first that cannot. */
export function formulaProblem(r: Rule, names: string[]): string | null {
  /* (a pattern that cannot be read would let any answer through, without a word) */
  if (r.accept === 'pattern' && r.pattern && matchWhole(r.pattern, '') === null) return t('Pattern: it cannot be read, or uses something PDFBrick does not check (like \\1 or (?=…)).');
  for (const [what, src] of [['calc', r.calc], ['show', r.showIf]] as const) {
    if (!src?.trim()) continue;
    try {
      const unknown = [...refs(parse(src))].filter(n => !names.some(x => x.toLowerCase() === n.toLowerCase()));
      if (unknown.length) return what === 'calc' ? t('Calculation: no field called {names}.', { names: unknown.join(', ') }) : t('Show when: no field called {names}.', { names: unknown.join(', ') });
    } catch (e) { return what === 'calc' ? t('Calculation: {why}', { why: (e as Error).message }) : t('Show when: {why}', { why: (e as Error).message }); }
  }
  return null;
}
