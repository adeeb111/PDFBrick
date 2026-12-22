// Answers of radio buttons and lists, read and written so they survive a save and a bring-back:
// - radio buttons that share an export value ("Yes" on two buttons) are told apart as "Yes" and "Yes (2)", so the
//   answer keeps which button was chosen;
// - a list where several items can be chosen keeps all of them, one per line.
import { PDFArray, PDFHexString, PDFName, PDFString, type PDFOptionList, type PDFRadioGroup, type PDFDropdown } from 'pdf-lib';

/** The radio buttons' answers, one per button in order, made unique where buttons share one. */
export function radioOptions(f: PDFRadioGroup): string[] {
  const opts = f.getOptions(), seen = new Map<string, number>(), taken = new Set(opts);
  /* (a made-up name never takes one a real button already has: Yes, Yes, Yes (2) are Yes, Yes (3), Yes (2)) */
  return opts.map(o => {
    let n = (seen.get(o) ?? 0) + 1; seen.set(o, n); if (n === 1) return o;
    while (taken.has(`${o} (${n})`)) n++;
    seen.set(o, n); taken.add(`${o} (${n})`); return `${o} (${n})`;
  });
}

/** Which button is chosen, as one of radioOptions; empty when none is. */
export function radioValue(f: PDFRadioGroup): string {
  const v = f.acroField.getValue();
  if (v === PDFName.of('Off')) return '';
  const opts = radioOptions(f), on = f.acroField.getOnValues(), widgets = f.acroField.getWidgets();
  // the button whose own state is on tells duplicates apart; the field's value alone may name either
  const shown = widgets.findIndex((w, i) => on[i] === v && w.getAppearanceState() === v);
  const i = shown >= 0 ? shown : on.indexOf(v);
  return i >= 0 && i < opts.length ? opts[i] : f.getSelected() ?? '';
}

/** Chooses the button for an answer from radioOptions (or a plain export value, which picks its first button).
 *  Returns false when the answer is none of the buttons. */
export function setRadio(f: PDFRadioGroup, value: string): boolean {
  const opts = radioOptions(f), on = f.acroField.getOnValues();
  let i = opts.indexOf(value);
  if (i < 0) i = f.getOptions().indexOf(value);
  if (i < 0 || !on[i]) return false;
  f.acroField.setValue(on[i]);
  return true;
}

type List = PDFDropdown | PDFOptionList;
/** The list's items: what each shows, and the code the form keeps for it (the same words where it has none). */
const itemsOf = (f: List) => f.acroField.getOptions().map(o => ({ label: (o.display || o.value).decodeText(), code: o.value.decodeText() }));
/** An answer as the list shows it: the words of a code, else as it is. */
const labelOf = (items: { label: string; code: string }[], v: string) => items.find(o => o.code === v)?.label ?? v;
/** Changes a list's kept answer between its codes (what the file keeps, and whoever reads its data takes) and the words
 *  shown for them (what is drawn, and all that pdf-lib knows). Nothing to do in a list without codes. */
export function keepAs(f: List, how: 'codes' | 'words') {
  const items = itemsOf(f); if (items.every(o => o.label === o.code)) return;
  const d = f.acroField.dict, v = d.lookup(PDFName.of('V'));
  const to = (x: unknown) => { const s = x instanceof PDFString || x instanceof PDFHexString ? x.decodeText() : null; return s === null ? null : PDFHexString.fromText(how === 'words' ? labelOf(items, s) : items.some(o => o.code === s) && !items.some(o => o.label === s) ? s : items.find(o => o.label === s)?.code ?? s); };
  if (v instanceof PDFArray) d.set(PDFName.of('V'), d.context.obj(v.asArray().map((_, i) => to(v.lookup(i))).filter(x => x !== null)));
  else { const n = to(v); if (n) d.set(PDFName.of('V'), n); }
}

const multi = (f: List) => f.isMultiselect();

/** A list's answer: the chosen item, or every chosen item one per line where several can be chosen. */
export function choiceValue(f: List): string {
  const items = itemsOf(f), sel = f.getSelected().map(v => labelOf(items, v));
  return multi(f) ? sel.join('\n') : sel[0] ?? '';
}

/** The items an answer chooses: the answer itself when it is one item, otherwise (in a list where several can be
 *  chosen) each of its lines. Null when the answer is not made of the list's items. */
export function choiceItems(f: List, value: string): string[] | null {
  /* (an item's code is as good an answer as its words) */
  const items = itemsOf(f), opts = f.getOptions(), word = (v: string) => (opts.includes(v) ? v : labelOf(items, v));
  if (opts.includes(word(value))) return [word(value)];
  if (!multi(f)) return null;
  const parts = value.split(/\r?\n/).filter(Boolean).map(word);
  return parts.length && parts.every(p => opts.includes(p)) ? parts : null;
}
