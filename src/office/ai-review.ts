// An Office file an AI app changed (change_office), as it is opened: each change with what was there and what is there now,
// ticked to stay. Those not ticked are taken back by making the file again from the original without them (changes.ts), so
// it works alike in Word, Excel and PowerPoint. Word's marked changes are decided in the document itself, as in Word.
import { esc, toast } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import { isTauri, readPaths } from '../app/native';
import type { Change, Done } from './changes';

type Review = { from: string; at: number; changes: Change[]; done: Done[]; can: boolean };
type File = { name: string; bytes: Uint8Array; path?: string; stamp?: string };
const invoke = async <T>(cmd: string, args: Record<string, unknown> | Uint8Array, headers?: Record<string, string>) => { const { invoke } = await import('@tauri-apps/api/core'); return headers ? invoke<T>(cmd, args as Uint8Array, { headers }) : invoke<T>(cmd, args as Record<string, unknown>); };
const WHAT: Record<string, () => string> = {
  replace_text: () => t('Words replaced'), set_text: () => t('Text changed'), insert: () => t('Added'), delete: () => t('Deleted'), set: () => t('Cell changed'), set_range: () => t('Cells filled'), clear: () => t('Cells emptied'),
  format: () => t('Format changed'), add_sheet: () => t('Sheet added'), place: () => t('Moved'), delete_item: () => t('Deleted'), set_notes: () => t('Notes changed'), add_slide: () => t('Slide added'), delete_slide: () => t('Slide deleted'),
};
const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** The file as the person wants it: as it is, or made again with only the changes they keep. */
export async function reviewFirst<F extends File>(f: F): Promise<F> {
  if (!isTauri() || !f.path) return f;
  const path = f.path, r = await invoke<Review | null>('review_get', { path }).catch(() => null);
  if (!r?.done.length) return f;
  const keep = await show(f.name, r); if (!keep) return f;
  const done = (b: Uint8Array) => invoke<void>('review_done', b, { 'x-path': encodeURIComponent(path) });
  try {
    if (keep.size === r.changes.length) { await done(new Uint8Array()); return f; }
    let was = new Uint8Array(await invoke<ArrayBuffer>('review_original', { path }));
    /* (an older .doc, .xls or .ppt was read as today's kind before it was changed: cli-office.ts) */
    const old = await import('./old-office'); if (old.isOld(nameOf(r.from), was)) was = new Uint8Array((await old.fromOld(nameOf(r.from), was)).bytes);
    const bytes = keep.size ? (await (await import('./changes')).changeOffice({ name: f.name, bytes: was }, r.changes.filter((_, i) => keep.has(i)))).bytes! : was;
    await done(bytes);
    const now = (await readPaths([path]))[0]; toast(tn(r.changes.length - keep.size, '{n} change was taken back.', '{n} changes were taken back.'));
    return now ? { ...f, bytes: now.bytes, stamp: now.stamp } : f;
  } catch (e) {
    /* (a change that needs one that was left out: a value on a sheet that is not added) */
    toast(t('Nothing was taken back: {why}', { why: String((e as Error)?.message ?? e) }), 'bad'); return f;
  }
}

/** The list; the numbers of the changes to keep, or null to decide another time. */
export function show(name: string, r: Review): Promise<Set<number> | null> {
  return new Promise(resolve => {
    const wrap = document.createElement('div'); wrap.className = 'dialog-wrap'; const n = r.changes.length;
    wrap.innerHTML = `<form class="dialog wide aireview" role="dialog" aria-modal="true" aria-label="${esc(t('Changes by AI'))}"><h2>${esc(t('Changes by AI'))}</h2>
      <p class="hint">${esc(tn(n, '{n} change in {name}, made from {from}.', '{n} changes in {name}, made from {from}.', { name, from: nameOf(r.from) }))}${r.can ? '' : ` ${esc(t('The original has changed or is gone, so they can only be looked at.'))}`}</p>
      <ul class="airlist">${r.changes.map((c, i) => { const rows = c.do === 'set_range' && Array.isArray(c.rows) ? (c.rows as unknown[][]).slice(0, 8).map(x => x.map(v => String(v ?? '')).join('  ')).join('\n') + (c.rows.length > 8 ? '\n…' : '') : '', of = r.done.filter(d => d.change === i + 1).map(d => (rows ? { ...d, after: rows } : d)), d = of[0] ?? { do: c.do, where: '' }; return `<li><label><input type="checkbox" data-n="${i}" checked${r.can ? '' : ' disabled'}><span class="airwhat"><b>${esc(WHAT[d.do]?.() ?? d.do)}</b> <small>${esc(d.where)}</small></span></label>${of.filter(x => x.before || x.after).map(x => `<p class="airdiff" dir="auto">${x.before ? `<del>${esc(x.before)}</del> ` : ''}${x.after ? `<ins>${esc(x.after)}</ins>` : ''}</p>`).join('')}</li>`; }).join('')}</ul>
      <div class="row"><button type="button" class="secondary press" data-later>${esc(t('Decide later'))}</button>${r.can ? `<button type="button" class="secondary press" data-none>${esc(t('Back to the original'))}</button>` : ''}<button class="primary press" data-keep></button></div></form>`;
    const boxes = () => [...wrap.querySelectorAll<HTMLInputElement>('[data-n]')], kept = () => new Set(boxes().filter(b => b.checked).map(b => Number(b.dataset.n))), b = wrap.querySelector<HTMLButtonElement>('[data-keep]')!;
    const say = () => { const k = kept().size; b.textContent = k === n ? t('Keep all') : tn(k, 'Keep {n} change', 'Keep {n} changes'); b.disabled = !k; };
    const before = document.activeElement as HTMLElement | null;
    const end = (v: Set<number> | null) => { wrap.remove(); before?.focus?.(); resolve(v); };
    wrap.addEventListener('change', say); wrap.querySelector('form')!.addEventListener('submit', e => { e.preventDefault(); end(kept()); });
    wrap.querySelector('[data-later]')!.addEventListener('click', () => end(null)); wrap.querySelector('[data-none]')?.addEventListener('click', () => end(new Set()));
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(null); } });
    say(); document.body.append(wrap); b.focus();
  });
}
