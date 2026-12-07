// Live values in Web Studio: a fused value (Document Fusion) in a web page is a <span data-live> that shows the
// value its workbook has. When the page opens, each is checked against its source; if any changed, a bar says how
// many and updates them only when asked. Values ▸ puts a fused value into the page at the selected place.
import type { Editor, Component } from 'grapesjs';
import { esc, toast } from '../app/dom';
import { t, tn } from '../i18n/i18n';

const lives = (ed: Editor) => (ed.getWrapper()?.find('[data-live]') ?? []) as Component[];

/** Checks the page's live values and, when some changed, shows the bar that updates them. */
export async function checkLive(ed: Editor, bar: HTMLElement) {
  const list = lives(ed); if (!list.length) return;
  const F = await import('../app/fusion');
  const changes: { c: Component; now: string }[] = [];
  for (const c of list) {
    const now = await F.nowOf(String(c.getAttributes()['data-live'] ?? ''));
    if (now != null && now !== (c.getEl()?.textContent ?? '')) changes.push({ c, now });
  }
  if (!changes.length) return;
  bar.hidden = false;
  bar.innerHTML = `<span role="status">${esc(tn(changes.length, '{n} value in this page changed in its source.', '{n} values in this page changed in their sources.'))}</span><button class="primary press" data-lv="up">${esc(t('Update'))}</button><button class="secondary press" data-lv="no">${esc(t('Not now'))}</button>`;
  bar.onclick = e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-lv]')?.dataset.lv; if (!a) return;
    if (a === 'up') { for (const x of changes) x.c.components(esc(x.now)); toast(tn(changes.length, '{n} value updated. Ctrl+Z takes it back.', '{n} values updated. Ctrl+Z takes them back.'), 'ok'); }
    bar.hidden = true; bar.innerHTML = '';
  };
}

/** The Values menu: every fused value; the one chosen goes into the selected text (or at the end of the selected
 *  block, or of the page). */
export async function valuesMenu(ed: Editor, anchor: HTMLElement) {
  document.querySelector('.wsvalues')?.remove();
  const F = await import('../app/fusion');
  const vals = F.values();
  if (!vals.length) { toast(t('No fused values yet. Inspect ▸ Fusion fuses what Collect finds in your files.')); return; }
  const m = document.createElement('div');
  m.className = 'menu wsvalues'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', t('Values'));
  m.innerHTML = `<input type="search" aria-label="${esc(t('Find a value'))}" placeholder="${esc(t('Find a value'))}"><div class="wsvlist" role="listbox" aria-label="${esc(t('Values'))}">${vals.slice(0, 400).map((v, i) => `<button role="option" data-i="${i}"><b dir="auto">${esc(v.value)}</b><span><bdi>${esc(v.label)}</bdi> · <bdi>${esc(v.file)}</bdi></span></button>`).join('')}</div>`;
  anchor.parentElement!.append(m);
  m.style.insetInlineStart = `${anchor.offsetLeft}px`;
  const input = m.querySelector('input')!, opts = () => [...m.querySelectorAll<HTMLButtonElement>('[data-i]:not([hidden])')];
  input.oninput = () => { const q = input.value.toLowerCase(); m.querySelectorAll<HTMLButtonElement>('[data-i]').forEach(b => { b.hidden = !!q && !b.textContent!.toLowerCase().includes(q); }); };
  const done = () => { m.remove(); document.removeEventListener('pointerdown', away, true); anchor.focus(); };
  const away = (e: Event) => { if (!m.contains(e.target as Node) && e.target !== anchor) done(); };
  document.addEventListener('pointerdown', away, true);
  m.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const o = opts(), i = o.indexOf(document.activeElement as HTMLButtonElement); o[i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + o.length) % o.length]?.focus(); }
  });
  m.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (!b) return;
    const v = vals[Number(b.dataset.i)], html = F.spanOf(v.r, v.c, v.value);
    const sel = ed.getSelected(), target = sel && sel.get('type') !== 'image' && sel.get('droppable') !== false ? sel : ed.getWrapper()!;
    const isText = target.get('type') === 'text';
    target.append(isText ? ` ${html}` : `<p>${html}</p>`);
    toast(t('Value put in. It updates when its source changes, after you approve.'), 'ok');
    done();
  });
  input.focus();
}
