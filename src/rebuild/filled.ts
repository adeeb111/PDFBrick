// What is filled in in a page's form, as pieces of its text where the fields are: it is no page text, so a Word file or
// Markdown made from the page would hold the questions without their answers.
import { PDFCheckBox, PDFDropdown, PDFName, PDFNumber, PDFOptionList, PDFRadioGroup, PDFTextField, type PDFDocument } from 'pdf-lib';
import type { PdfTextRun } from '@embedpdf/models';
import { showsOn } from '../core/form-flatten';
import { choiceValue } from '../forms/choices';
import { shownBox } from '../engine/text-chars';

type Run = PdfTextRun & { base?: number; exact?: boolean };
type Turn = { rot: number; w: number; h: number };
const FONT = { name: 'Calibri', familyName: 'Calibri', weight: 400, italic: false, monospaced: false, embedded: false };

/** Page `i`'s answers beside the text already read from it (`runs`, whose lines they join). `over`: they are laid over a
 *  picture of the page, which has the empty boxes: only what is ticked is given, as a tick. */
export function answerRuns(pdf: PDFDocument, i: number, runs: PdfTextRun[], turn: Turn | undefined, over: boolean): PdfTextRun[] {
  const out: Run[] = [];
  if (!pdf.catalog.has(PDFName.of('AcroForm'))) return out;
  const page = pdf.getPage(i), cb = page.getCropBox(), mb = page.getMediaBox(), left = Math.max(cb.x, mb.x), top = Math.min(cb.y + cb.height, mb.y + mb.height);
  const mine = new Set((page.node.Annots()?.asArray() ?? []).map(a => pdf.context.lookup(a)));
  for (const f of pdf.getForm().getFields()) for (const w of f.acroField.getWidgets()) {
    const flags = w.dict.lookup(PDFName.of('F'));
    if (!mine.has(w.dict) || !showsOn(flags instanceof PDFNumber ? flags.asNumber() : 0, 'screen')) continue;
    let said = '', tick = false;
    try {
      if (f instanceof PDFTextField) said = f.isPassword() ? '*'.repeat((f.getText() ?? '').length) : f.getText() ?? '';
      else if (f instanceof PDFDropdown || f instanceof PDFOptionList) said = choiceValue(f).replace(/\n/g, ', ');
      else if (f instanceof PDFCheckBox || f instanceof PDFRadioGroup) { const on = w.getAppearanceState(); tick = true; said = on && on !== PDFName.of('Off') ? (over ? '\u2714' : '\u2612') : over ? '' : '\u2610'; }
    } catch { continue; }
    if (!said.trim()) continue;
    const r = w.getRectangle(), raw = { x: r.x - left, y: top - r.y - r.height, w: r.width, h: r.height }, b = turn ? shownBox(raw, turn) : raw;
    /* (the line it is on: a run whose middle is within the field's height, the nearest across) */
    const lines = said.split(/\r?\n/), across = (q: PdfTextRun) => Math.max(q.rect.origin.x - b.x - b.w, b.x - q.rect.origin.x - q.rect.size.width, 0);
    const near = lines.length > 1 || b.h > 40 || over ? undefined : (runs as Run[]).filter(q => { const m = q.rect.origin.y + q.rect.size.height / 2; return m > b.y - 2 && m < b.y + b.h + 2; }).sort((p, q) => across(p) - across(q))[0];
    const size = near?.fontSize ?? Math.max(6, Math.min(11, tick ? b.h : b.h / lines.length * 0.75));
    lines.forEach((text, k) => {
      if (!text.trim()) return;
      const many = lines.length > 1 || b.h > 40, y = near ? near.rect.origin.y : many ? b.y + 2 + k * size * 1.2 : b.y + (b.h - size) / 2, h = near?.rect.size.height ?? size;
      out.push({
        text, fontSize: size, charIndex: 0, charCount: text.length, color: near?.color ?? { red: 0, green: 0, blue: 0, alpha: 255 },
        font: { ...(near?.font ?? runs[0]?.font ?? FONT), weight: 400, italic: false, ...(tick ? { name: 'Segoe UI Symbol', familyName: 'Segoe UI Symbol' } : {}) } as PdfTextRun['font'],
        rect: { origin: { x: b.x + 1, y }, size: { width: Math.max(2, Math.min(b.w - 2, text.length * size * 0.5)), height: h } },
        base: near?.base ?? y + size * 0.8, exact: true,
      });
    });
  }
  return out;
}
