// Inspect ▸ Fonts (Font Doctor): each font of the open PDF, whether its words copy as shown, and what PDFBrick does
// when they do not. Short: one line a font, a bar for its letters, the details a click away.
import { state, controller, renderer } from '../app/state';
import { esc, download } from '../app/dom';
import { fontsOf, tally, health, shares, invisible, NAMELESS, type Health, type Counts } from '../inspect/font-doctor';
import { t, tn, currentLang } from '../i18n/i18n';

/* how many pages are looked at (a long file is judged by its first pages) */
const PAGES = 20;
const ICON: Record<Health | 'note', string> = {
  ok: '<path d="m5 12 5 5 9-10"/>',
  fixed: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  order: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  empty: '<circle cx="12" cy="12" r="9"/>',
  note: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16v.5"/>',
};
const LEVEL: Record<Health, string> = { ok: 'ok', fixed: 'note', eye: 'warn', order: 'warn', empty: 'note' };

export async function mountFontDoctor(body: HTMLElement, still: () => boolean, all = false) {
  if (!state.activeDoc) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Font Doctor'))}</h1><p>${esc(t('Open a PDF to see whether its words copy as they look, font by font.'))}</p></div></div>`; return; }
  const d = controller.get(state.activeDoc), rev = controller.current(d.id);
  body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('Reading the fonts…'))}</p>`;
  const C = await import('../engine/text-chars');
  const key = `${d.id}@${rev.id}#doctor`, counts = new Map<string, Counts>();
  const n = all ? rev.pageCount : Math.min(rev.pageCount, PAGES);
  let fonts: Awaited<ReturnType<typeof fontsOf>>;
  try {
    fonts = await fontsOf(rev.bytes);
    for (let i = 0; i < n; i++) {
      if (!still()) return;
      if (n > PAGES && i % 10 === 0) body.querySelector('.hint')!.textContent = t('Reading the fonts… page {page} of {n}', { page: i + 1, n });
      /* (a page that cannot be read does not take the other pages' answers with it) */
      try { const p = await C.pageLetters(key, rev.bytes, i); if (p) tally(counts, p.read, p.fonts, p.fixed); } catch { /* left out */ }
    }
  } catch (e) { if (still()) body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The file could not be examined: {reason}', { reason: (e as Error).message }))}</p>`; return; }
  finally { C.closeChars(key); }
  if (!still()) return;
  void renderer;
  const label = (name: string) => (name === NAMELESS ? t('Font with no name') : name);
  const rows = [...new Set([...fonts.keys(), ...counts.keys()])].map(name => {
    const c = counts.get(name) ?? { letters: 0, fixed: 0, unsure: 0, order: 0 }, f = fonts.get(name);
    return { name, c, f, h: health(c) };
  }).sort((a, b) => b.c.letters - a.c.letters);
  const used = rows.filter(r => r.c.letters);
  const worst: Health = !used.length ? 'empty' : used.some(r => r.h === 'eye') ? 'eye' : used.some(r => r.h === 'order') ? 'order' : used.some(r => r.h === 'fixed') ? 'fixed' : 'ok';
  /* not in the file and not one every reader has (the standard 14, an invisible text layer) */
  /* (a font used only past the pages looked at counts too, as it does in Preflight) */
  const missing = rows.filter(r => (r.c.letters || n < rev.pageCount) && r.f && !r.f.embedded && !r.f.standard && !invisible(r.name)).length;
  const say: Record<Health, string> = {
    ok: t('Words copy as they look.'),
    fixed: t('The file names some letters wrongly. PDFBrick reads them from the font itself.'),
    eye: t('Some shapes cannot be named. PDFBrick reads those lines from the page picture when you edit them.'),
    order: t('Letters are stored in drawing order, so copied words come out jumbled. PDFBrick reads those lines from the page picture when you edit them.'),
    empty: t('Not used on the pages looked at.'),
  };
  /* (shapes without a name and letters in drawing order: both are said) */
  const words = (r: typeof rows[number]) => (r.h === 'eye' && r.c.order ? `${say.eye} ${say.order}` : say[r.h]);
  const head = worst === 'empty' ? t('No text on the pages looked at: they are pictures or drawings. OCR makes pictures of text searchable.') : say[worst];
  const extra = [missing ? tn(missing, '{n} font is not in the file: other computers show a stand-in.', '{n} fonts are not in the file: other computers show a stand-in.') : '', rev.pageCount > n ? tn(n, 'The first {n} page looked at.', 'The first {n} pages looked at.') : ''].filter(Boolean);
  const bar = (r: typeof rows[number]) => {
    const s = shares(r.c);
    return `<div class="fdbar" role="img" aria-label="${esc(t('{ok} of {n} letters copy right', { ok: s.good, n: s.all }))}"><i class="fok" style="width:${(s.good / s.all) * 100}%"></i><i class="ffix" style="width:${(s.fix / s.all) * 100}%"></i><i class="fbad" style="width:${(s.bad / s.all) * 100}%"></i></div>`;
  };
  const chip = (on: boolean, yes: string, no: string) => `<span class="pill${on ? '' : ' off'}">${esc(on ? yes : no)}</span>`;
  const chips = (r: typeof rows[number]) => r.f ? `${chip(r.f.embedded || r.f.standard, r.f.standard ? t('Standard font') : t('In the file'), t('Not in the file'))} ${chip(r.f.table, t('Letter table'), t('No letter table'))}${r.f.subset ? ` ${chip(true, t('Subset'), '')}` : ''}` : '';
  body.innerHTML = `<div class="dreport">
    <header class="verdict ${LEVEL[worst]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[worst]}</svg><div><h1>${esc(d.name)}</h1>
      <p>${esc([head, ...extra].join(' '))}</p></div>
      ${rev.pageCount > n ? `<button class="secondary press" data-all>${esc(tn(rev.pageCount, 'Check all {n} page', 'Check all {n} pages'))}</button>` : ''}<button class="secondary press" data-save>${esc(t('Save report'))}</button></header>
    ${rows.length ? `<section class="dsec fdoc">${rows.map(r => `<div class="finding ${LEVEL[r.h]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[r.h]}</svg><div>
      <b>${esc(label(r.name))}</b> ${chips(r)}
      ${r.c.letters ? bar(r) : ''}<p>${esc(words(r))}</p></div></div>`).join('')}</section>` : ''}
    ${used.length ? `<p class="hint fkey"><i class="fok"></i>${esc(t('copies right'))} <i class="ffix"></i>${esc(t('named by PDFBrick'))} <i class="fbad"></i>${esc(t('unsure'))}</p>` : ''}</div>`;
  body.querySelector('[data-all]')?.addEventListener('click', () => { void mountFontDoctor(body, still, true); });
  body.querySelector('[data-save]')!.addEventListener('click', () => {
    const txt = [t('Font Doctor report: {name}', { name: d.name }), t('Made by PDFBrick on {when}', { when: new Date().toLocaleString(currentLang()) }), head, ...extra, '',
      ...rows.map(r => { const s = shares(r.c); return `${label(r.name)}\n    ${r.f ? [r.f.kind, r.f.standard ? t('Standard font') : r.f.embedded ? t('In the file') : t('Not in the file'), r.f.table ? t('Letter table') : t('No letter table'), ...(r.f.subset ? [t('Subset')] : [])].join(', ') : ''}\n    ${r.c.letters ? t('{n} letters: {fix} named by PDFBrick, {bad} unsure', { n: s.all, fix: s.fix, bad: s.bad }) : ''}\n    ${say[r.h]}`; })].join('\n');
    download(`${d.name.replace(/\.pdf$/i, '')}-fonts.txt`, new TextEncoder().encode(txt), 'text/plain');
  });
}
