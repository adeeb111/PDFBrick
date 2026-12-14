// Live values in Web Studio: a fused value (Document Fusion) in a web page is a <span data-live> that shows the
// value its workbook has. When the page opens, each is checked against its source; if any changed, a bar says how
// many and updates them only when asked. Values ▸ puts a fused value into the page at the selected place.
import type { Editor, Component } from 'grapesjs';
import { esc, toast } from '../app/dom';
import { t, tn } from '../i18n/i18n';

const lives = (ed: Editor) => (ed.getWrapper()?.find('[data-live]') ?? []) as Component[];

/** Checks the page's live values and, when some changed, shows the bar that updates them. One whose source cannot be
 *  found keeps what it says, and the bar says how many there are. */
export async function checkLive(ed: Editor, bar: HTMLElement) {
  const F = await import('../app/fusion');
  const look = async () => {
    const changes: { c: Component; attr: string; was: string; now: string }[] = [];
    let missing = 0;
    for (const c of lives(ed)) {
      const attr = String(c.getAttributes()['data-live'] ?? ''), was = c.getEl()?.textContent ?? '', now = await F.nowOf(attr);
      if (!now) missing++; else if (now !== was) changes.push({ c, attr, was, now });
    }
    return { changes, missing };
  };
  const { changes, missing } = await look();
  if (!changes.length && !missing) return;
  bar.hidden = false;
  const lost = missing ? tn(missing, '{n} live value has no source here: it keeps what it says.', '{n} live values have no source here: they keep what they say.') : '';
  bar.innerHTML = `<span role="status">${esc([changes.length ? tn(changes.length, '{n} value in this page changed in its source.', '{n} values in this page changed in their sources.') : '', lost].filter(Boolean).join(' '))}</span>${changes.length ? `<button class="primary press" data-lv="up">${esc(t('Update'))}</button><button class="secondary press" data-lv="no">${esc(t('Not now'))}</button>` : `<button class="secondary press" data-lv="no">${esc(t('OK'))}</button>`}`;
  bar.onclick = async e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-lv]')?.dataset.lv; if (!a) return;
    bar.hidden = true; bar.innerHTML = '';
    if (a !== 'up') return;
    /* the bar may have stood there a while: what each source says now, and only values still in the page */
    const now = (await look()).changes;
    for (const x of now) x.c.components(esc(x.now));
    toast(now.length ? tn(now.length, '{n} value updated. Ctrl+Z takes it back.', '{n} values updated. Ctrl+Z takes them back.') : t('Every value is up to date.'), 'ok');
  };
}

/** The Values menu: every fused value; the one chosen goes into the selected text (or at the end of the selected
 *  block, or of the page). */
/* closes the open Values menu with its listener (a menu only removed would leave its pointerdown behind) */
let closeValues: ((back: boolean) => void) | null = null;
export async function valuesMenu(ed: Editor, anchor: HTMLElement) {
  closeValues?.(false);
  const F = await import('../app/fusion');
  const vals = F.values();
  if (!vals.length) { toast(t('No fused values yet. Inspect ▸ Fusion fuses what Collect finds in your files.')); return; }
  const m = document.createElement('div');
  m.className = 'menu wsvalues'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', t('Values'));
  m.innerHTML = `<input type="search" aria-label="${esc(t('Find a value'))}" placeholder="${esc(t('Find a value'))}"><div class="wsvlist" role="listbox" aria-label="${esc(t('Values'))}"></div>`;
  /* the search looks at every value; the list shows the first of those it finds and says how many more there are */
  const list = m.querySelector<HTMLElement>('.wsvlist')!, MOST = 400;
  const draw = (q: string) => {
    const hit = vals.map((v, i) => ({ v, i })).filter(({ v }) => !q || `${v.value} ${v.label} ${v.file}`.toLowerCase().includes(q));
    list.innerHTML = hit.slice(0, MOST).map(({ v, i }) => `<button role="option" data-i="${i}"><b dir="auto">${esc(v.value)}</b><span><bdi>${esc(v.label)}</bdi> · <bdi>${esc(v.file)}</bdi></span></button>`).join('')
      + (hit.length > MOST ? `<p class="hint">${esc(tn(hit.length - MOST, '{n} more: type to find it', '{n} more: type to find them'))}</p>` : '');
  };
  draw('');
  anchor.parentElement!.append(m);
  m.style.insetInlineStart = `${anchor.offsetLeft}px`;
  const input = m.querySelector('input')!, opts = () => [...m.querySelectorAll<HTMLButtonElement>('[data-i]')];
  input.oninput = () => draw(input.value.trim().toLowerCase());
  const done = (back = true) => { m.remove(); if (closeValues === done) closeValues = null; document.removeEventListener('pointerdown', away, true); if (back) anchor.focus(); };
  closeValues?.(false);
  closeValues = done;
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
