// Excel's data validation in Sheets (1.1 Part 4e): a list of choices (shown as a drop-down on the cell), whole or
// decimal numbers, dates and times in a range, a text length, or a formula. Read from the file, checked when a cell
// is typed in, made from the Data menu, and written back.
import type { El } from '../formats/xmlite';
import { kids } from '../formats/xmlite';
import { literal, same15, Err, type Val } from './formula';
import { x } from '../rebuild/ooxml';
import { boxesOf } from './sheet-cf';

/** 'none' allows anything: it is there for the note shown when the cell is selected */
export type VType = 'list' | 'whole' | 'decimal' | 'date' | 'time' | 'textLength' | 'custom' | 'none';
export type VOp = 'between' | 'notBetween' | 'equal' | 'notEqual' | 'greaterThan' | 'lessThan' | 'greaterThanOrEqual' | 'lessThanOrEqual';
export interface Valid {
  /** the cells it is on: one or more ranges, space apart */
  ref: string;
  type: VType;
  op?: VOp;
  /** Excel's formula1 and formula2 (a list is "a,b,c" in quotes, or a range such as $A$1:$A$9) */
  f?: string[];
  /** empty is allowed (Excel's allowBlank) */
  blank?: boolean;
  /** what happens when a wrong value is typed: refused (stop), asked about (warning) or only said (information) */
  style?: 'stop' | 'warning' | 'information';
  /** the message then (none: Excel's own) */
  error?: string; errorTitle?: string;
  /** the note shown when the cell is selected */
  prompt?: string; promptTitle?: string;
  /** a list without its drop-down (Excel's showDropDown="1", which hides it) */
  noDropdown?: boolean;
  /** Excel shows the error message (showErrorMessage); without it any value goes in */
  check?: boolean;
}
const TYPES = new Set<VType>(['list', 'whole', 'decimal', 'date', 'time', 'textLength', 'custom', 'none']);
const OPS = new Set<VOp>(['between', 'notBetween', 'equal', 'notEqual', 'greaterThan', 'lessThan', 'greaterThanOrEqual', 'lessThanOrEqual']);
const SQREF = /^[A-Z]{1,3}\d{1,7}(:[A-Z]{1,3}\d{1,7})?( [A-Z]{1,3}\d{1,7}(:[A-Z]{1,3}\d{1,7})?)*$/;
const on = (v?: string) => /^(1|true)$/.test(v ?? '');

/** A sheet's validations as the file has them (the kinds and parts above; "any value" with no note is no rule). */
export function readValid(sheet: El, fromFile: (f: string) => string = f => f): Valid[] {
  const box = kids(sheet, 'dataValidations')[0];
  return kids(box, 'dataValidation').map(d => {
    const ref = (d.attrs.sqref ?? '').trim().replace(/\$/g, ''), type = (d.attrs.type ?? 'none') as VType;
    if (!SQREF.test(ref) || !TYPES.has(type)) return null;
    const v: Valid = { ref, type };
    const op = d.attrs.operator as VOp; if (op && OPS.has(op)) v.op = op;
    const f = ['formula1', 'formula2'].map(n => kids(d, n)[0]?.text.trim() ?? '').filter(Boolean).map(fromFile); if (f.length) v.f = f.slice(0, 2).map(s => s.slice(0, 1000));
    if (on(d.attrs.allowBlank)) v.blank = true;
    if (d.attrs.errorStyle === 'warning' || d.attrs.errorStyle === 'information') v.style = d.attrs.errorStyle;
    // Excel checks typed values only when it shows its error message (off unless the file says so)
    v.check = on(d.attrs.showErrorMessage);
    if (d.attrs.error) v.error = d.attrs.error.slice(0, 255); if (d.attrs.errorTitle) v.errorTitle = d.attrs.errorTitle.slice(0, 32);
    if (on(d.attrs.showInputMessage) && d.attrs.prompt) { v.prompt = d.attrs.prompt.slice(0, 255); if (d.attrs.promptTitle) v.promptTitle = d.attrs.promptTitle.slice(0, 32); }
    if (on(d.attrs.showDropDown)) v.noDropdown = true;
    return type === 'none' && !v.prompt ? null : v;
  }).filter((v): v is Valid => !!v).slice(0, 2000);
}

/** The validations as Excel writes them. */
export function validXml(list: Valid[], toFile: (f: string) => string = f => f): string {
  if (!list.length) return '';
  return `<dataValidations count="${list.length}">${list.map(v => {
    const a = [`type="${v.type}"`, ...(v.style ? [`errorStyle="${v.style}"`] : []), ...(v.op && v.type !== 'list' && v.type !== 'custom' ? [`operator="${v.op}"`] : []), ...(v.blank ? ['allowBlank="1"'] : []), ...(v.noDropdown ? ['showDropDown="1"'] : []),
      ...(v.prompt ? ['showInputMessage="1"'] : []), ...(v.check !== false ? ['showErrorMessage="1"'] : []), ...(v.errorTitle ? [`errorTitle="${x(v.errorTitle)}"`] : []), ...(v.error ? [`error="${x(v.error)}"`] : []),
      ...(v.promptTitle ? [`promptTitle="${x(v.promptTitle)}"`] : []), ...(v.prompt ? [`prompt="${x(v.prompt)}"`] : []), `sqref="${v.ref}"`].join(' ');
    return `<dataValidation ${a}>${(v.f ?? []).map((f, i) => `<formula${i + 1}>${x(toFile(f))}</formula${i + 1}>`).join('')}</dataValidation>`;
  }).join('')}</dataValidations>`;
}

/** The rule on a cell (the last one listed wins, as in Excel). */
export function validAt(list: Valid[] | undefined, r: number, c: number): Valid | undefined {
  if (!list) return undefined;
  for (let i = list.length - 1; i >= 0; i--) if (boxesOf(list[i].ref).some(b => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2)) return list[i];
  return undefined;
}

/** A list's choices: written in the rule ("Yes,No") or the values of the cells it names. */
export function choices(v: Valid, range: (f: string) => Val[]): string[] {
  return listVals(v, range).map(String);
}
/** The same, each as its value: a cell's number or date as a number. */
function listVals(v: Valid, range: (f: string) => Val[]): Val[] {
  const f = v.f?.[0] ?? '';
  const quoted = /^"((?:[^"]|"")*)"$/.exec(f);
  if (quoted) return quoted[1].replace(/""/g, '"').split(',').map(s => s.trim()).filter(Boolean).slice(0, 1000);
  return range(f).filter(x => !(x === null || x === undefined || x === '' || x instanceof Err)).slice(0, 1000);
}

/** Whether a typed value is allowed. `value`: a rule's formula worked out at the cell; `range`: a list's cells. */
export function allowed(v: Valid, raw: string, value: (f: string) => Val, range: (f: string) => Val[]): boolean {
  if (v.type === 'none') return true;
  /* (as in Excel, where a cell emptied with Delete is not checked, only one emptied while typing; an empty text has a length, 0) */
  if (raw === '' && (v.blank || v.type !== 'textLength')) return !!v.blank || v.type === 'custom';
  if (raw.startsWith('=')) return true;
  /* (a number or a date is compared by its value, as in Excel: 1.50 is 1.5, and 2024-03-15 is the date in a cell) */
  if (v.type === 'list') {
    const typed = raw.trim(), n = literal(typed);
    return listVals(v, range).some(x => { const m = typeof x === 'number' ? x : literal(String(x)); return typeof n === 'number' && typeof m === 'number' ? same15(n, m) : String(x).toLowerCase() === typed.toLowerCase(); });
  }
  if (v.type === 'custom') { const r = value(v.f?.[0] ?? 'TRUE'); return r === true || (typeof r === 'number' && r !== 0); }
  const lit = literal(raw);
  let n: number;
  if (v.type === 'textLength') n = raw.length;
  else {
    if (typeof lit !== 'number') return false;
    n = lit;
    if (v.type === 'whole' && !Number.isInteger(n)) return false;
  }
  const num = (f?: string) => { if (f === undefined) return NaN; const r = value(f); return typeof r === 'number' ? r : typeof r === 'string' && typeof literal(r) === 'number' ? (literal(r) as number) : NaN; };
  const a = num(v.f?.[0]), b = num(v.f?.[1]);
  switch (v.op ?? 'between') {
    case 'between': return n >= Math.min(a, b) && n <= Math.max(a, b);
    case 'notBetween': return n < Math.min(a, b) || n > Math.max(a, b);
    case 'equal': return n === a; case 'notEqual': return n !== a;
    case 'greaterThan': return n > a; case 'lessThan': return n < a;
    case 'greaterThanOrEqual': return n >= a; case 'lessThanOrEqual': return n <= a;
  }
  return true;
}

/** A rule from a project file, every field checked (null when it is not one). */
export function cleanValid(raw: unknown): Valid | null {
  const r = raw as Record<string, unknown>;
  if (!r || typeof r !== 'object' || typeof r.ref !== 'string' || !SQREF.test(r.ref) || !TYPES.has(r.type as VType)) return null;
  const v: Valid = { ref: r.ref, type: r.type as VType };
  if (OPS.has(r.op as VOp)) v.op = r.op as VOp;
  if (Array.isArray(r.f)) { const f = r.f.filter((s): s is string => typeof s === 'string').slice(0, 2).map(s => s.slice(0, 1000)); if (f.length) v.f = f; }
  if (r.blank === true) v.blank = true; if (r.noDropdown === true) v.noDropdown = true; if (r.check === true) v.check = true; else if (r.check === false) v.check = false;
  if (r.style === 'stop' || r.style === 'warning' || r.style === 'information') v.style = r.style;
  for (const k of ['error', 'prompt'] as const) if (typeof r[k] === 'string') v[k] = (r[k] as string).slice(0, 255);
  for (const k of ['errorTitle', 'promptTitle'] as const) if (typeof r[k] === 'string') v[k] = (r[k] as string).slice(0, 32);
  return v;
}
