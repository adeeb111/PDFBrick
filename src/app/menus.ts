// What a right-click offers on the parts of the app that are not a document being typed in: a file in a list, a page's
// picture, a tab, a link (contextmenu.ts draws the menu).
import { t } from '../i18n/i18n';
import { toast } from './dom';
import type { Item } from './contextmenu';

const desktop = () => '__TAURI_INTERNALS__' in window;
const press = (b: HTMLElement | null | undefined) => { b?.click(); };

export function placeItems(target: HTMLElement): Item[] {
  const recent = target.closest<HTMLElement>('.ritem[data-path]');
  if (recent) {
    const path = recent.dataset.path!;
    return [
      { label: t('Open'), run: () => press(recent) },
      ...(desktop() ? [{ label: t('Show in folder'), run: async () => (await import('./native')).showInFolder(path) }] : []),
      { label: t('Remove from this list'), rule: true, run: async () => { (await import('./native')).forgetRecent(path); recent.remove(); } },
    ];
  }
  const tab = target.closest<HTMLElement>('.filetabs [data-sheet-tab]');
  if (tab) return [{ label: t('Close'), keys: 'Ctrl+W', run: () => press(tab.querySelector<HTMLElement>('[data-close-sheet]')) }];
  /* a file in Your files: what its own buttons do */
  const file = target.closest<HTMLElement>('.yftile');
  if (file) {
    const does = (k: string, label: string, rule = false): Item[] => { const b = file.querySelector<HTMLElement>(`.yftools [data-${k}]`); return b ? [{ label, rule, run: () => press(b) }] : []; };
    /* what its … button lists (Move, History and versions…): read from that menu, opened and shut again at once */
    const dots = file.querySelector<HTMLElement>('[data-yfmore]'), rows = () => [...file.querySelectorAll<HTMLElement>('.yfmenu [role="menuitem"]')];
    if (!rows().length) press(dots);
    const rest = rows().map((b, i): Item => ({ label: b.textContent!.trim(), rule: !i, run: () => { if (!rows().length) press(dots); press(rows()[i]); } }));
    if (rest.length) press(dots);
    return [...does('yfopen', t('Open')), ...does('yfshow', t('Show in folder')), ...does('yfprev', t('Preview')), ...rest, ...does('yfdel', t('Delete'), true)];
  }
  const link = target.closest<HTMLAnchorElement>('a[href]');
  if (link && desktop()) return [
    { label: t('Open link'), run: () => press(link) },
    ...(/^(https?|mailto):/i.test(link.href) && !link.href.startsWith(location.origin) ? [{ label: t('Copy link address'), run: async () => { await navigator.clipboard.writeText(link.href); toast(t('Copied.')); } }] : []),
  ];
  const note = target.closest<HTMLElement>('.nb-list [data-page]');
  if (note) return [
    { label: t('Open'), run: () => press(note) },
    { label: t('Delete page'), rule: true, run: () => { press(note); setTimeout(() => press(document.querySelector<HTMLElement>('.noteapp [data-a="delpage"]')), 50); } },
  ];
  return [];
}
