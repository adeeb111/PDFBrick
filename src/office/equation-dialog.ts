/* The equation editor: LaTeX typed (or built with the buttons), shown as it will be in the document while typing, and
   whether it is a numbered equation on its own line. Returns what Write puts in: the equation's HTML with its Word
   structure and its LaTeX. */
import { esc } from '../app/dom';
import { t } from '../i18n/i18n';
import { latexToOmml, ommlElement } from './latex-math';
import { mathHtml, storeOmml } from './omml';

const PALETTE: [string, string][] = [['x²', '^{2}'], ['xᵢ', '_{i}'], ['a⁄b', '\\frac{a}{b}'], ['√', '\\sqrt{x}'], ['∑', '\\sum_{i=1}^{n}'], ['∫', '\\int_{a}^{b}'], ['α', '\\alpha'], ['β', '\\beta'], ['π', '\\pi'], ['≤', '\\le'], ['≥', '\\ge'], ['≠', '\\ne'], ['×', '\\times'], ['→', '\\to'], ['∞', '\\infty'], ['( )', '\\left( x \\right)'], ['[ ]', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}']];

export interface Made { html: string; tex: string; numbered: boolean }
/** The equation's span: what Write shows, the Word structure (kept while it is shown unchanged), and the LaTeX. */
export function equationSpan(tex: string, style: string): string | null {
  const xml = latexToOmml(tex), el = xml ? ommlElement(xml) : null;
  if (!xml || !el) return null;
  return `<span data-eq="${storeOmml(xml)}" data-tex="${esc(tex)}" style="${style}">${mathHtml(el)}</span>`;
}

export function equationDialog(start = '', numbered = false, style = ''): Promise<Made | null> {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog eqdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Equation'))}">
      <h2>${esc(t('Equation'))}</h2>
      <div class="eqprev" aria-live="polite"></div>
      <textarea class="eqsrc" rows="3" spellcheck="false" aria-label="${esc(t('Equation in LaTeX'))}" placeholder="t_{e2e} = \\frac{L}{R} + \\sum_k d_k"></textarea>
      <div class="eqpal" role="group" aria-label="${esc(t('Insert'))}">${PALETTE.map(([l, v]) => `<button type="button" class="press" data-tex="${esc(v)}">${esc(l)}</button>`).join('')}</div>
      <label class="eqnum"><input type="checkbox"${numbered ? ' checked' : ''}> ${esc(t('Number it, on a line of its own'))}</label>
      <p class="hint">${esc(t('LaTeX, or the buttons. Word gets it as an equation it can change.'))}</p>
      <div class="dialog-actions"><button class="secondary press" data-x>${esc(t('Cancel'))}</button><button class="primary press" data-ok>${esc(start ? t('Change') : t('Insert'))}</button></div></div>`;
    document.body.append(wrap);
    const src = wrap.querySelector<HTMLTextAreaElement>('.eqsrc')!, prev = wrap.querySelector<HTMLElement>('.eqprev')!, num = wrap.querySelector<HTMLInputElement>('.eqnum input')!;
    src.value = start;
    const draw = () => { const span = equationSpan(src.value.trim(), style); prev.innerHTML = span ?? `<span class="hint">${esc(t('Type an equation'))}</span>`; };
    const done = (v: Made | null) => { wrap.remove(); resolve(v); };
    src.addEventListener('input', draw);
    wrap.querySelector('.eqpal')!.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tex]'); if (!b) return;
      const v = b.dataset.tex!, a = src.selectionStart, z = src.selectionEnd;
      src.setRangeText(v, a, z, 'end'); src.focus(); draw();
    });
    wrap.querySelector('[data-x]')!.addEventListener('click', () => done(null));
    wrap.querySelector('[data-ok]')!.addEventListener('click', () => { const tex = src.value.trim(), html = equationSpan(tex, style); if (html) done({ html, tex, numbered: num.checked }); else src.focus(); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (wrap.querySelector('[data-ok]') as HTMLElement).click(); });
    draw(); src.focus();
  });
}

/** Numbered equations counted in order: (1), (2)… (a book numbers them by chapter when it is put together). */
export function numberEquations(ed: HTMLElement) { let n = 0; ed.querySelectorAll<HTMLElement>('[data-eqno]').forEach(s => { s.textContent = `(${++n})`; }); }
