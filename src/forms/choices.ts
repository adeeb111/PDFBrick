// Answers of radio buttons and lists, read and written so they survive a save and a bring-back:
// - radio buttons that share an export value ("Yes" on two buttons) are told apart as "Yes" and "Yes (2)", so the
//   answer keeps which button was chosen;
// - a list where several items can be chosen keeps all of them, one per line.
import { PDFName, type PDFOptionList, type PDFRadioGroup, type PDFDropdown } from 'pdf-lib';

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

const multi = (f: PDFDropdown | PDFOptionList) => f.isMultiselect();

/** A list's answer: the chosen item, or every chosen item one per line where several can be chosen. */
export function choiceValue(f: PDFDropdown | PDFOptionList): string {
  const sel = f.getSelected();
  return multi(f) ? sel.join('\n') : sel[0] ?? '';
}

/** The items an answer chooses: the answer itself when it is one item, otherwise (in a list where several can be
 *  chosen) each of its lines. Null when the answer is not made of the list's items. */
export function choiceItems(f: PDFDropdown | PDFOptionList, value: string): string[] | null {
  const opts = f.getOptions();
  if (opts.includes(value)) return [value];
  if (!multi(f)) return null;
  const parts = value.split(/\r?\n/).filter(Boolean);
  return parts.length && parts.every(p => opts.includes(p)) ? parts : null;
}
