/* Citing in Write: the picker (find a source in the document or in Research, say the page, choose the collected
   passage it rests on), the citations and reference list written in the document's style and written again when the
   style or the order changes, and the card that shows the passage a citation rests on while the cursor is in it. */
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';
import type { DSource } from '../draw/model';
import { cleanRef, type Ref } from './ref';
import { STYLES, styleCtx, cite, bibliography, type StyleId, type CiteItem } from './styles';
import { citeField, readCiteField } from './cite-field';
import { namesLine, sources as librarySources, type Source } from './library';

export interface Picked { source: Ref; item: CiteItem; clip?: { id: string; text: string; page: number } }

/** The passages collected from a source while reading (by the book it came from). */
async function clipsOf(s: Pick<Source, 'fid' | 'file'>) {
  const { all } = await import('../reader/store');
  const clips = await all<{ id: string; text: string; source: { name: string; page: number; fid?: string } }>('clips');
  return clips.filter(c => (s.fid && c.source.fid === s.fid) || (!!s.file && c.source.name === s.file));
}

/** The picker, near the cursor. The document's own sources come first, then Research's. Resolves to the choice, or
 *  null when closed. Arrow keys move through the list, Enter cites, Escape closes. */
export function pickCitation(near: DOMRect | null, docSources: DSource[], style: StyleId): Promise<Picked | null> {
  return new Promise(resolve => {
    const pop = document.createElement('div');
    pop.className = 'citepick'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', t('Cite a source'));
    pop.innerHTML = `<label class="cps"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input type="search" placeholder="${esc(t('Find a source'))}" aria-label="${esc(t('Find a source'))}" autocomplete="off"></label>
      <div class="cpl" role="listbox" aria-label="${esc(t('Sources'))}"></div>
      <div class="cpat"><label>${esc(t('Page'))}<input class="cppage" inputmode="numeric" maxlength="20" aria-label="${esc(t('Page or place'))}"></label><label class="cpev">${esc(t('Passage'))}<select class="cpclip" aria-label="${esc(t('Passage it rests on'))}"><option value="">${esc(t('None'))}</option></select></label></div>
      <div class="cpfoot"><span class="cpstyle">${esc(STYLES.find(s => s.id === style)?.name ?? 'APA 7')}</span><button class="primary press cpgo">${esc(t('Cite'))}</button></div>`;
    document.body.append(pop);
    const W = Math.min(420, innerWidth - 16);
    pop.style.width = `${W}px`;
    const x = Math.max(8, Math.min((near?.left ?? innerWidth / 2 - W / 2), innerWidth - W - 8)), y = (near?.bottom ?? 120) + 6;
    pop.style.left = `${x}px`; pop.style.top = `${Math.min(y, innerHeight - 340)}px`;
    const input = pop.querySelector<HTMLInputElement>('input[type=search]')!, list = pop.querySelector<HTMLElement>('.cpl')!;
    const page = pop.querySelector<HTMLInputElement>('.cppage')!, clipSel = pop.querySelector<HTMLSelectElement>('.cpclip')!;
    let all: (Ref & { from: 'doc' | 'lib'; s?: Source })[] = [], shown: typeof all = [], at = 0;
    let clips: { id: string; text: string; page: number }[] = [];
    const docTags = new Set(docSources.map(s => s.tag));
    void librarySources().then(lib => {
      all = [...docSources.map(s => ({ ...(cleanRef(s) ?? (s as Ref)), from: 'doc' as const })), ...lib.filter(s => !docTags.has(s.tag)).map(s => ({ ...s, from: 'lib' as const, s }))];
      draw();
    });
    const draw = () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      const found = all.filter(r => words.every(w => `${r.title} ${r.author} ${r.year} ${r.container ?? ''}`.toLowerCase().includes(w)));
      shown = found.slice(0, 50);
      at = Math.min(at, Math.max(0, shown.length - 1));
      list.innerHTML = shown.length ? shown.map((r, i) => `<div class="cpr${i === at ? ' on' : ''}" role="option" aria-selected="${i === at}" data-i="${i}"><b>${esc(r.title || r.author)}</b><small>${esc([namesLine(r.author), r.year].filter(Boolean).join(' · '))}</small>${r.from === 'doc' ? `<em>${esc(t('In this document'))}</em>` : ''}</div>`).join('')
        : `<p class="hint">${esc(all.length ? t('No source matches.') : t('No sources yet. Add them in Research, or open a .bib or .ris file.'))}</p>`;
      if (found.length > shown.length) list.insertAdjacentHTML('beforeend', `<p class="hint" role="presentation">${esc(t('The first {n} of {all} are shown. Type more to find fewer.', { n: shown.length, all: found.length }))}</p>`);
      void passages();
    };
    /* each call outdates the one before: a source passed over quickly never shows its passages after the next one's */
    let asking = 0;
    const passages = async () => {
      const n = ++asking, r = shown[at], got = r?.s ? (await clipsOf(r.s)).map(c => ({ id: c.id, text: c.text, page: c.source.page })) : [];
      if (n !== asking) return;
      clips = got;
      clipSel.innerHTML = `<option value="">${esc(t('None'))}</option>${clips.map(c => `<option value="${esc(c.id)}">${esc(t('p. {n}', { n: c.page + 1 }))} · ${esc(c.text.slice(0, 60))}${c.text.length > 60 ? '…' : ''}</option>`).join('')}`;
      pop.querySelector<HTMLElement>('.cpev')!.hidden = !clips.length;
    };
    clipSel.addEventListener('change', () => { const c = clips.find(k => k.id === clipSel.value); if (c && !page.value) page.value = String(c.page + 1); });
    const done = (v: Picked | null) => { pop.remove(); document.removeEventListener('pointerdown', outside, true); resolve(v); };
    const go = () => {
      const r = shown[at]; if (!r) return;
      const { from: _f, s: _s, ...ref } = r;
      const clip = clips.find(c => c.id === clipSel.value);
      done({ source: ref, item: { tag: r.tag, ...(page.value.trim() ? { at: page.value.trim() } : {}) }, ...(clip ? { clip } : {}) });
    };
    const outside = (e: Event) => { if (!pop.contains(e.target as Node)) done(null); };
    document.addEventListener('pointerdown', outside, true);
    input.addEventListener('input', () => { at = 0; draw(); });
    list.addEventListener('click', e => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i) { at = Number(i); draw(); } });
    list.addEventListener('dblclick', go);
    pop.querySelector('.cpgo')!.addEventListener('click', go);
    pop.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'SELECT') { e.preventDefault(); go(); }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target === input) { e.preventDefault(); at = Math.max(0, Math.min(shown.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); draw(); }
    });
    input.focus();
  });
}

/** The citation's HTML for the document: a Word citation field showing the style's words. */
export function citationHtml(items: CiteItem[], docSources: DSource[], style: StyleId, clip?: string): string {
  const refs = docSources.map(s => cleanRef(s)).filter((r): r is Ref => !!r);
  const shown = cite(styleCtx(style, refs, items.map(i => i.tag)), items);
  return `<span data-cite="${esc(citeField(items))}"${clip ? ` data-ev="${esc(clip)}"` : ''}>${esc(shown)}</span>`;
}

/** Writes every citation and the reference list again in the style (IEEE numbers follow the order works are first
 *  cited in). A reference list is the run of paragraphs marked data-bib, under a heading marked data-bib="h". */
export function refreshCitations(ed: HTMLElement, docSources: DSource[], style: StyleId): number {
  const refs = docSources.map(s => cleanRef(s)).filter((r): r is Ref => !!r);
  const spans = [...ed.querySelectorAll<HTMLElement>('span[data-cite]')], order = citedOrder(ed);
  const ctx = styleCtx(style, refs, order);
  for (const s of spans) { const items = readCiteField(s.dataset.cite ?? ''); if (items.length) s.textContent = cite(ctx, items); }
  const heads = [...ed.querySelectorAll<HTMLElement>('[data-bib="h"]')];
  for (const h of heads) {
    h.textContent = STYLES.find(x => x.id === style)?.heading ?? 'References';
    let n = h.nextElementSibling; const old: Element[] = [];
    while (n && (n as HTMLElement).dataset?.bib === '1') { old.push(n); n = n.nextElementSibling; }
    const fresh = document.createElement('template'); fresh.innerHTML = bibParagraphs(ctx, order);
    old.forEach(o => o.remove()); h.after(fresh.content);
  }
  return spans.length;
}
/** The reference list's paragraphs: the cited works (all of the document's sources when none is cited yet), hanging
 *  indent for author-date styles, a number column for IEEE. */
export function bibParagraphs(ctx: ReturnType<typeof styleCtx>, cited: string[]): string {
  const list = bibliography(ctx, cited.length ? cited : undefined);
  return list.map(e => `<p data-style="normal" data-bib="1" style="margin-left:36px;text-indent:-36px">${e.html}</p>`).join('');
}
export function bibliographyHtml(docSources: DSource[], style: StyleId, cited: string[]): string {
  const refs = docSources.map(s => cleanRef(s)).filter((r): r is Ref => !!r);
  const ctx = styleCtx(style, refs, cited);
  return `<h2 data-style="h2" data-bib="h">${esc(STYLES.find(x => x.id === style)?.heading ?? 'References')}</h2>${bibParagraphs(ctx, cited)}`;
}
/** The works cited in an editor, in the order first cited. */
export function citedOrder(ed: HTMLElement): string[] {
  const order: string[] = [];
  for (const s of ed.querySelectorAll<HTMLElement>('span[data-cite]')) for (const i of readCiteField(s.dataset.cite ?? '')) if (!order.includes(i.tag)) order.push(i.tag);
  return order;
}

/* ---- the card beside a citation: the passage it rests on */
let card: HTMLDivElement | null = null, cardFor: HTMLElement | null = null;
/** Shows (or hides) the evidence card for the citation the cursor is in. */
export async function evidenceCard(span: HTMLElement | null) {
  if (span === cardFor) return;
  cardFor = span;
  if (!span?.dataset.ev) { card?.remove(); card = null; return; }
  const { all } = await import('../reader/store');
  const c = (await all<{ id: string; text: string; source: { name: string; page: number } }>('clips')).find(x => x.id === span.dataset.ev);
  if (cardFor !== span) return;
  if (!c) { card?.remove(); card = null; return; }
  card ??= Object.assign(document.createElement('div'), { className: 'evcard' });
  card.setAttribute('role', 'note');
  card.innerHTML = `<b>${esc(t('p. {n}', { n: c.source.page + 1 }))} · ${esc(c.source.name)}</b><q>${esc(c.text.length > 320 ? `${c.text.slice(0, 320)}…` : c.text)}</q><small>${esc(t('The passage this citation rests on'))}</small>`;
  document.body.append(card);
  const r = span.getBoundingClientRect(), page = span.closest('.ork-box')?.getBoundingClientRect();
  const left = page && page.right + 290 < innerWidth ? page.right + 16 : Math.max(8, Math.min(r.left, innerWidth - 290));
  const top = page && page.right + 290 < innerWidth ? r.top - 8 : r.bottom + 8;
  card.style.left = `${left}px`; card.style.top = `${Math.max(8, Math.min(top, innerHeight - 160))}px`;
}
