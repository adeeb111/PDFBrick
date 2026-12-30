// One right-click menu for the whole app: cut, copy and paste wherever there is something to cut, copy or paste,
// plus the few commands that belong to what was clicked. Each command does what its keyboard shortcut does, so the
// editors keep handling the clipboard their own way.
import { esc, toast } from './dom';
import { state } from './state';
import { hooks } from './hooks';
import { placeItems } from './menus';
import { onLinux } from '../core/system';
import { t } from '../i18n/i18n';
import { may } from '../core/rights';
import { guardCopying, showsFile } from './copy-guard';

export interface Item { label: string; keys?: string; off?: boolean; /** a line above it */ rule?: boolean; run: () => void | Promise<void> }
let menu: HTMLElement | null = null;

const editable = (el: Element | null): HTMLElement | null => {
  const e = el?.closest<HTMLElement>('input, textarea, [contenteditable="true"], [contenteditable=""]');
  if (!e) return null;
  if (e instanceof HTMLInputElement && (e.readOnly || e.disabled || !/^(text|search|url|email|number|password|tel|)$/.test(e.type))) return null;
  if (e instanceof HTMLTextAreaElement && (e.readOnly || e.disabled)) return null;
  return e;
};
const selectedText = () => {
  const a = document.activeElement;
  if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) return a.value.slice(a.selectionStart ?? 0, a.selectionEnd ?? 0);
  return getSelection()?.toString() ?? '';
};

/** Reads the clipboard and hands it to the place that was clicked, as a real paste would. */
async function paste(target: HTMLElement | null, plain = false) {
  const dt = new DataTransfer();
  try {
    if (!plain && navigator.clipboard.read) {
      for (const item of await navigator.clipboard.read()) {
        for (const type of item.types) {
          const blob = await item.getType(type);
          if (type.startsWith('image/')) dt.items.add(new File([blob], 'pasted.png', { type }));
          else if (type === 'text/plain' || type === 'text/html') dt.setData(type, await blob.text());
        }
      }
    } else dt.setData('text/plain', await navigator.clipboard.readText());
  } catch {
    toast(t('PDFBrick was not allowed to read the clipboard here. Press Ctrl+V to paste.'), 'bad');
    return;
  }
  const at = target ?? (document.activeElement as HTMLElement | null) ?? document.body;
  at.focus?.();
  const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  // ClipboardEvent ignores clipboardData in some engines; make sure the handlers can still read it
  if (!ev.clipboardData) Object.defineProperty(ev, 'clipboardData', { value: dt });
  const handled = !at.dispatchEvent(ev);
  if (!handled && editable(at)) document.execCommand('insertText', false, dt.getData('text/plain'));
}

/** What the window clicked in adds to the menu for its own things (Sheets: its rows, columns and sheet names). */
const more = (target: HTMLElement, out: Item[]) => { target.dispatchEvent(new CustomEvent<Item[]>('pb-menu', { detail: out, bubbles: true })); };

function items(target: HTMLElement): Item[] {
  const ed = editable(target), sel = selectedText();
  const out: Item[] = [];
  /* (its author does not allow copying) */
  const shut = !!state.activeDoc && !may(state.activeDoc, 'copy') && showsFile(target);
  const copy = (label = t('Copy')) => out.push({ label, keys: 'Ctrl+C', off: shut || !sel && !drawSelection(target), run: () => { document.execCommand('copy'); } });
  if (ed) {
    out.push({ label: t('Cut'), keys: 'Ctrl+X', off: shut || !sel, run: () => { document.execCommand('cut'); } });
    copy();
    out.push({ label: t('Paste'), keys: 'Ctrl+V', run: () => paste(ed) });
    if (ed.isContentEditable) out.push({ label: t('Paste as plain text'), keys: 'Ctrl+Shift+V', run: () => paste(ed, true) });
    out.push({ label: t('Select all'), keys: 'Ctrl+A', run: () => { ed.focus(); document.execCommand('selectAll'); } });
    more(target, out);
    return out;
  }
  if (target.closest('.drawstage')) {
    const has = drawSelection(target);
    out.push({ label: t('Cut'), keys: 'Ctrl+X', off: shut || !has, run: () => { document.execCommand('cut'); } });
    out.push({ label: t('Copy'), keys: 'Ctrl+C', off: shut || !has, run: () => { document.execCommand('copy'); } });
    out.push({ label: t('Paste'), keys: 'Ctrl+V', run: () => paste(null) });
    out.push({ label: t('Delete'), keys: 'Delete', off: !has, run: () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })); } });
    more(target, out);
    return out;
  }
  const row = target.closest<HTMLElement>('.pscroll .prow');
  if (row) {
    if (row.getAttribute('aria-selected') !== 'true') row.click();
    out.push({ label: t('Copy headers'), keys: 'Ctrl+C', run: () => { document.querySelector<HTMLElement>('[data-copy]')?.click(); } });
    out.push({ label: t('Add to document'), run: () => { document.querySelector<HTMLElement>('[data-doc]')?.click(); } });
    return out;
  }
  const page = target.closest<HTMLElement>('.viewer:not(.editstage) .page');
  if (page) {
    const copies = !state.activeDoc || may(state.activeDoc, 'copy');
    if (copies) copy();
    more(target, out);
    if (copies) out.push({ label: t('Copy page text'), run: () => copyPageText(page) });
    out.push({ label: t('Select all text on this page'), off: !page.querySelector('.tlayer'), run: () => { const l = page.querySelector('.tlayer'); if (l) getSelection()?.selectAllChildren(l); } });
    if ('__TAURI_INTERNALS__' in window && state.activeDoc) {
      const id = state.activeDoc;
      out.push({ label: t('Show in folder'), off: !savedPath(id), run: async () => { const p = savedPath(id); if (p) await (await import('./native')).showInFolder(p); } });
    }
    return out;
  }
  if (target.closest('.grid')) {
    out.push({ label: t('Cut'), keys: 'Ctrl+X', run: () => { document.execCommand('cut'); } });
    out.push({ label: t('Copy'), keys: 'Ctrl+C', run: () => { document.execCommand('copy'); } });
    out.push({ label: t('Paste'), keys: 'Ctrl+V', run: () => paste(target) });
    if (target.closest('.sheetapp')) out.push({ label: t('Paste values only'), run: () => paste(target, true) });
    more(target, out);
    return out;
  }
  out.push(...placeItems(target));
  if (sel && !out.length && !target.closest('.thumb')) copy();
  more(target, out);
  return out;
}

/* where the open file is saved on this PC, once actions.ts has been loaded (it is, once a file is open) */
let savedPath: (id: string) => string | undefined = () => undefined;
void import('./actions').then(m => { savedPath = m.pathOf; });

const drawSelection = (target: HTMLElement) => state.workspace === 'draw' && !!target.closest('.drawstage') && hooks.drawSelection() > 0;

async function copyPageText(page: HTMLElement) {
  const id = state.activeDoc;
  if (!id) return;
  const text = await (await import('../text/page-text')).pageTextRead(id, Number(page.dataset.i), true, () => toast(t('This PDF stores its text wrongly; reading the lines as they show…')));
  if (!text.trim()) { toast(t('This page has no text. Scanned pages need Make searchable (OCR) first.')); return; }
  await navigator.clipboard.writeText(text);
  toast(t('Copied the text of page {n}.', { n: Number(page.dataset.i) + 1 }));
}

function close() { menu?.remove(); menu = null; }

function open(e: MouseEvent) {
  const target = e.target as HTMLElement;
  // the browser's own menu stays where people expect it: links and pictures in help pages
  if (target.closest('[data-native-menu]') || (target.closest('a[href]') && !('__TAURI_INTERNALS__' in window))) return;
  const list = items(target);
  // nothing of ours to offer: the browser's own menu shows (the desktop app keeps its window menu-free)
  if (!list.length && !('__TAURI_INTERNALS__' in window)) { close(); return; }
  e.preventDefault();
  close();
  if (!list.length) return;
  menu = document.createElement('div');
  menu.className = 'menu ctxmenu'; menu.setAttribute('role', 'menu');
  menu.innerHTML = list.map((it, i) => `${it.rule && i ? '<hr>' : ''}<button role="menuitem" data-i="${i}" ${it.off ? 'disabled' : ''}><b>${esc(it.label)}</b>${it.keys ? `<kbd>${esc(it.keys)}</kbd>` : ''}</button>`).join('');
  document.body.append(menu);
  // keyboard opening (Shift+F10, the menu key) has no pointer: open at the focused element
  const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : (() => { const r = target.getBoundingClientRect(); return { x: r.left + 12, y: r.top + 12 }; })();
  /* (its own size: while it opens it is drawn a little smaller) */
  const r = { width: menu.offsetWidth, height: menu.offsetHeight };
  menu.style.left = `${Math.max(8, Math.min(at.x, innerWidth - r.width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(at.y, innerHeight - r.height - 8))}px`;
  menu.querySelector<HTMLElement>('button:not([disabled])')?.focus({ preventScroll: true });
  // the selection is kept: focus moving to the menu must not lose what is being copied
  menu.addEventListener('mousedown', ev => ev.preventDefault());
  menu.addEventListener('click', ev => {
    const i = (ev.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
    if (i == null) return;
    close();
    target.focus?.({ preventScroll: true } as FocusOptions);
    void list[Number(i)].run();
  });
  menu.addEventListener('keydown', ev => {
    const bs = [...menu!.querySelectorAll<HTMLButtonElement>('button:not([disabled])')], k = bs.indexOf(document.activeElement as HTMLButtonElement);
    if (ev.key === 'Escape') { ev.preventDefault(); close(); target.focus?.(); }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); bs[(k + (ev.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]?.focus(); }
  });
}

/** Linux: a file copied in the file manager and pasted here. The web view says only that there was one, not which, so it
 *  cannot be opened: that is said, with the ways that work. What an editor took, and words pasted, are left alone. */
function filePasted(e: ClipboardEvent) {
  const d = e.clipboardData; if (e.defaultPrevented || !d || !(d.types.includes('text/uri-list') || d.types.includes('Files'))) return;
  if (d.files.length || d.getData('text/uri-list') || d.getData('text/plain')) return;
  e.preventDefault(); toast(t('A copied file can’t be pasted here. Drag it onto the window, or press Ctrl+O.'), 'bad');
}

export function wireContextMenu() {
  guardCopying();
  document.addEventListener('contextmenu', open);
  /* (on the window, so every editor has had it first) */
  if (onLinux()) addEventListener('paste', filePasted);
  addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target as Node)) close(); }, true);
  addEventListener('blur', close);
  addEventListener('resize', close);
  document.addEventListener('scroll', close, true);
}
