/* Inspect ▸ Preflight: is the open PDF ready for print, for archiving or for screens. One line a check, the pages it
   is about, and the tool that fixes it where PDFBrick has one. */
import { state, controller } from '../app/state';
import { esc, download } from '../app/dom';
import { t, tn, currentLang } from '../i18n/i18n';
import type { Check, Level, Profile } from '../inspect/preflight';

let profile: Profile = 'print';
const ICON: Record<Level, string> = { ok: '<path d="m5 12 5 5 9-10"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>', warn: '<path d="M12 4 2 20h20zM12 10v4M12 17v.5"/>', fail: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>' };
const CLS: Record<Level, string> = { ok: 'ok', info: 'info', warn: 'note', fail: 'warn' };

export async function mountPreflight(body: HTMLElement, still: () => boolean) {
  if (!state.activeDoc) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Preflight'))}</h1><p>${esc(t('Open a PDF to check it is ready for print, archiving or screens.'))}</p></div></div>`; return; }
  const d = controller.get(state.activeDoc), rev = controller.current(d.id);
  body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('Checking…'))}</p>`;
  let r: Awaited<ReturnType<typeof import('../inspect/preflight').preflight>>;
  try { r = await (await import('../inspect/preflight')).preflight(rev.bytes, profile); }
  catch (e) { if (still()) body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The file could not be examined: {reason}', { reason: (e as Error).message }))}</p>`; return; }
  if (!still()) return;
  const pages = (c: Check) => (c.pages.length && c.pages.length < r.pages ? tn(c.pages.length, 'Page {pages}', 'Pages {pages}', { pages: c.pages.slice(0, 8).join(', ') + (c.pages.length > 8 ? '…' : '') }) : c.pages.length ? t('Every page') : '');
  /* each check: its title when fine, its title and what to do when not, and the tool that fixes it */
  const say = (c: Check): { title: string; what?: string; fix?: [string, string] } => {
    const bad = c.level !== 'ok';
    switch (c.id) {
      case 'fonts': return bad ? { title: tn(c.n ?? 1, '{n} font is not in the file', '{n} fonts are not in the file'), what: [r.fonts.slice(0, 4).join(', '), t('Make the PDF again with fonts embedded.')].filter(Boolean).join(' · ') } : { title: t('All fonts are in the file') };
      case 'lowres': return bad ? { title: tn(c.n ?? 1, '{n} picture is too coarse for print', '{n} pictures are too coarse for print'), what: t('Lowest: {dpi} dpi. Print needs about 300.', { dpi: c.worst ?? 0 }) } : { title: t('Pictures are sharp enough') };
      case 'lowscreen': return bad ? { title: tn(c.n ?? 1, '{n} picture looks blurry on screen', '{n} pictures look blurry on screen'), what: t('Lowest: {dpi} dpi. Screens need about 100 to 150.', { dpi: c.worst ?? 0 }) } : { title: t('Pictures are sharp enough') };
      case 'partly': return { title: t('Some page content was too large to check in full') };
      case 'unread': return { title: t('The pages could not be checked'), what: t('The file is encrypted. Open it in PDFBrick and save a copy without the password, then check that.') };
      case 'highres': return { title: tn(c.n ?? 1, '{n} picture is far sharper than a screen needs', '{n} pictures are far sharper than a screen needs'), fix: ['size', t('See what makes it big')] };
      case 'rgb': return bad ? { title: t('Colours are RGB'), what: t('The printer converts them to ink, and bright colours can shift.') } : { title: t('Colours are print colours') };
      case 'spot': return { title: t('Spot colours are used'), what: t('Fine for a press that prints them; others mix them from ink.') };
      case 'thin': return bad ? { title: t('Lines thinner than 0.25 pt'), what: t('They can vanish in print.') } : { title: t('No lines too thin to print') };
      case 'transparency': return { title: t('Transparency is used'), what: t('Modern printers handle it; very old ones may not.') };
      case 'trim': return bad ? { title: t('No trim box'), what: t('Printers that cut to size need it; others do not.') } : { title: t('Trim box set') };
      case 'bleed': return { title: t('No bleed box'), what: t('Needed when colour or a picture runs to the edge of the page.') };
      case 'sizes': return { title: tn(c.n ?? 2, 'Pages of {n} size', 'Pages of {n} sizes'), what: t('Check the printer is set for this.') };
      case 'intent': return bad ? { title: t('No colour profile'), what: t('PDF/A needs one.'), fix: ['pdfa', t('Make a PDF/A copy')] } : { title: t('Colour profile set') };
      case 'pdfaid': return bad ? { title: t('Not marked as PDF/A'), fix: ['pdfa', t('Make a PDF/A copy')] } : { title: t('Marked as PDF/A') };
      case 'xfa': return { title: t('Has an XFA form'), what: t('PDF/A does not allow it.') };
      case 'lzw': return bad ? { title: t('Uses LZW compression'), what: t('PDF/A does not allow it.') } : { title: t('Compression allowed in PDF/A') };
      case 'attachments': return { title: t('Has attached files'), what: t('PDF/A allows only attached PDF/A files.'), fix: ['secure-export', t('Secure Export')] };
      case 'encrypted': return { title: t('Has a password or restrictions'), what: profile === 'archive' ? t('PDF/A does not allow it.') : t('Some printers refuse it.') };
      case 'scripts': return { title: t('Contains JavaScript'), fix: ['secure-export', t('Secure Export')] };
      case 'appearance': return { title: t('Comments or fields without a look of their own'), what: t('They may not print or show the same everywhere.'), fix: ['flatten-forms', t('Flatten forms')] };
    }
    return { title: c.id };
  };
  const worst = r.checks[0]?.level ?? 'ok', fails = r.checks.filter(c => c.level === 'fail').length, warns = r.checks.filter(c => c.level === 'warn').length;
  const head = worst === 'fail' ? tn(fails, '{n} problem to fix first', '{n} problems to fix first') : warns ? tn(warns, '{n} thing to look at', '{n} things to look at') : t('Ready');
  const PROFILES: [Profile, string][] = [['print', t('Print')], ['archive', t('Archive (PDF/A)')], ['screen', t('Screen')]];
  body.innerHTML = `<div class="dreport pfview">
    <div class="seg" role="radiogroup" aria-label="${esc(t('Check for'))}">${PROFILES.map(([p, l]) => `<button role="radio" aria-checked="${p === profile}" data-p="${p}">${esc(l)}</button>`).join('')}</div>
    <header class="verdict ${CLS[worst]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[worst]}</svg><div><h1>${esc(head)}</h1><p>${esc(d.name)}</p></div><button class="secondary press" data-save>${esc(t('Save report'))}</button></header>
    <section class="dsec">${r.checks.map(c => { const s = say(c), pg = pages(c); return `<div class="finding ${CLS[c.level]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[c.level]}</svg><div><b>${esc(s.title)}</b>${pg ? ` <span class="pill">${esc(pg)}</span>` : ''}${s.what && c.level !== 'ok' ? `<p>${esc(s.what)}</p>` : ''}</div>${s.fix && c.level !== 'ok' ? `<button class="secondary press" data-fix="${s.fix[0]}">${esc(s.fix[1])}</button>` : ''}</div>`; }).join('')}</section><p class="hint">${esc(t('A quick check, not a PDF/A or PDF/X certification.'))}</p></div>`;
  body.querySelector('.seg')!.addEventListener('click', e => { const p = (e.target as HTMLElement).closest<HTMLElement>('[data-p]')?.dataset.p as Profile | undefined; if (p && p !== profile) { profile = p; void mountPreflight(body, still); } });
  body.querySelector('.dsec')!.addEventListener('click', async e => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('[data-fix]')?.dataset.fix; if (!f) return;
    if (f === 'size') { document.querySelector<HTMLElement>('[data-tab="size"]')?.click(); return; }
    await (await import('../app/actions')).runTool(f);
  });
  body.querySelector('[data-save]')!.addEventListener('click', () => {
    const lines = [t('Preflight report: {name}', { name: d.name }), `${PROFILES.find(p => p[0] === profile)![1]} · ${new Date().toLocaleString(currentLang())}`, head, '',
      ...r.checks.map(c => { const s = say(c), pg = pages(c); return `[${c.level.toUpperCase()}] ${s.title}${pg ? ` (${pg})` : ''}${s.what && c.level !== 'ok' ? `\n    ${s.what}` : ''}`; }), '', t('A quick check, not a PDF/A or PDF/X certification.')];
    download(`${d.name.replace(/\.pdf$/i, '')}-preflight.txt`, new TextEncoder().encode(lines.join('\n')), 'text/plain');
  });
}
