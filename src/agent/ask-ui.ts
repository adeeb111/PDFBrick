// The ask bar at the top of Workflow Studio: say what should happen, with or without files, and the agent makes the
// flow. A grey hint shows how the request might go on (Tab or → takes it). What it understood is shown back as small
// labels, misspellings and their corrections too, with any question it has; nothing runs until Run is pressed.
import { esc } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import { hint, propose, chosenModel } from './agent';
import type { WorkStep } from '../workflow/steps';
import type { Kind } from '../bricks/types';

export interface AskHost {
  pick(): Promise<{ name: string; bytes: Uint8Array }[]>;
  /** The flow the agent made: a new workflow, or the asked one changed by a follow-up. */
  adopt(o: { name: string; steps: WorkStep[]; asked: string; followUp: boolean; files: { name: string; bytes: Uint8Array }[] }): void;
  /** The steps of the selected workflow if the agent made it (for a follow-up). */
  last(): WorkStep[] | undefined;
}

const KIND_SAY: Record<string, (n: number) => string> = { pdf: n => tn(n, '{n} PDF', '{n} PDFs'), image: n => tn(n, '{n} picture', '{n} pictures'), word: n => tn(n, '{n} document', '{n} documents'), sheet: n => tn(n, '{n} workbook', '{n} workbooks'), slides: n => tn(n, '{n} deck', '{n} decks'), text: n => tn(n, '{n} text file', '{n} text files'), html: n => tn(n, '{n} web page', '{n} web pages'), other: n => tn(n, '{n} other file', '{n} other files') };

export function askBar(host: AskHost): HTMLElement {
  const el = document.createElement('section');
  el.className = 'askbar';
  el.setAttribute('aria-label', t('Ask PDFBrick'));
  el.innerHTML = `<div class="askline">
      <div class="askbox"><div class="ghost" aria-hidden="true"><span class="typed"></span><span class="rest"></span></div>
        <input data-ask autocomplete="off" spellcheck="false" placeholder="${esc(t('Say what should happen to your files…'))}" aria-label="${esc(t('What should happen to your files'))}"></div>
      <button class="secondary press" data-askfiles>${esc(t('Files…'))}</button>
      <button class="primary press" data-askgo>${esc(t('Make the flow'))}</button></div>
    <div class="askmeta"><span data-askwhat></span><span class="askkey">${esc(t('Tab takes the grey hint'))}</span></div>
    <div class="askout" aria-live="polite"></div>`;
  const input = el.querySelector<HTMLInputElement>('[data-ask]')!, typed = el.querySelector<HTMLElement>('.typed')!, rest = el.querySelector<HTMLElement>('.rest')!;
  const what = el.querySelector<HTMLElement>('[data-askwhat]')!, out = el.querySelector<HTMLElement>('.askout')!;
  let files: { name: string; bytes: Uint8Array }[] = [], kinds: Partial<Record<Kind, number>> = {};

  const ghost = () => { const h = hint(input.value); typed.textContent = input.value; rest.textContent = h; el.classList.toggle('hinted', !!h); };
  input.addEventListener('input', ghost);
  input.addEventListener('keydown', e => {
    const h = rest.textContent ?? '';
    const atEnd = input.selectionStart === input.value.length;
    if (h && atEnd && (e.key === 'Tab' || e.key === 'ArrowRight')) { e.preventDefault(); input.value += h; ghost(); return; }
    if (e.key === 'Enter') { e.preventDefault(); void go(); }
  });
  input.addEventListener('scroll', () => { (el.querySelector('.ghost') as HTMLElement).scrollLeft = input.scrollLeft; });

  el.querySelector('[data-askfiles]')!.addEventListener('click', async () => {
    files = await host.pick();
    const { kindOf } = await import('../bricks/kinds');
    kinds = {};
    for (const f of files) { const k = kindOf(f.name, f.bytes.subarray(0, 8)); kinds[k] = (kinds[k] ?? 0) + 1; }
    what.textContent = files.length ? Object.entries(kinds).map(([k, n]) => (KIND_SAY[k] ?? KIND_SAY.other)(n!)).join(', ') : '';
    input.focus();
  });

  async function go() {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    const go = el.querySelector<HTMLButtonElement>('[data-askgo]')!;
    go.disabled = true;
    try {
      /* (the same models as the chat's Ask: the one chosen in Settings, on this PC or connected, which shows what it
         sends in its Send window first: H1-27) */
      const chosen = await chosenModel().catch(() => null);
      const p = await propose(text, { kinds: files.length ? kinds : undefined, last: host.last() }, { model: !!chosen });
      const from = p.from === 'memory' ? t('Like a flow you ran before') : p.from === 'model' ? (chosen?.leaves ? t('Written by {name}, checked brick by brick', { name: chosen.name }) : t('Written by the model on this PC, checked brick by brick')) : t('Read by PDFBrick on this computer');
      out.innerHTML = `<p class="askfrom">${esc(from)}</p>
        ${p.heard.length ? `<div class="askheard">${p.heard.map(h => `<span><i>${esc(h.said)}</i> → ${esc(t(h.brick))}</span>`).join('')}</div>` : ''}
        ${p.fixed.length ? `<p class="askfixed">${esc(t('Read as: {words}', { words: p.fixed.map(f => `${f.said} → ${f.word}`).join(', ') }))}</p>` : ''}
        ${p.notes.map(n => `<p class="hint">${esc(n)}</p>`).join('')}
        ${p.questions.map(q => `<p class="askq">${esc(q)}</p>`).join('')}`;
      if (p.steps.length) host.adopt({ name: p.name, steps: p.steps, asked: text, followUp: p.followUp, files });
    } finally { go.disabled = false; }
  }
  el.querySelector('[data-askgo]')!.addEventListener('click', () => void go());
  return el;
}
