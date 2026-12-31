// Settings > Intelligence > Your agent: what AI apps may do with PDFBrick, in which folders, and what they did last.
// The door itself is in the desktop app (agents.rs); this only shows it and passes on what the person changes.
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { fromDesktop } from '../app/native';

interface Door { read: boolean; make: boolean; workflows: boolean; folders: string[]; last: { at: number; client: string; tool: string; outcome: string }[] }

export function doorHtml(d: Door): string {
  const kinds: [keyof Door & string, string, string][] = [
    ['read', t('Read and check files'), t('Without asking you.')],
    ['make', t('Make new files'), t('Asks you each time. Your own files are never changed.')],
    ['workflows', t('Run your workflows'), t('Asks you each time, with Windows Hello.')],
  ];
  return `<h1 class="packs-h">${esc(t('What AI apps may do'))}</h1>
    <ul class="askfolders">${kinds.map(([k, name, how]) => `<li><label><input type="checkbox" role="switch" data-doorkind="${k}" ${d[k] ? 'checked' : ''}><span><b>${esc(name)}</b> <span class="hint">${esc(how)}</span></span></label></li>`).join('')}</ul>
    <h1 class="packs-h">${esc(t('Folders AI apps may use'))}</h1>
    <div class="kept airows">${d.folders.map(f => `<div class="pack"><div><p class="lbl" dir="ltr">${esc(f)}</p></div><button class="secondary press" data-doordrop="${esc(f)}">${esc(t('Remove'))}</button></div>`).join('') || `<p class="hint">${esc(t('None. An AI app can’t open any file.'))}</p>`}</div>
    <div class="row"><button class="secondary press" data-dooradd>${esc(t('Add a folder'))}</button></div>
    ${d.last.length ? `<h1 class="packs-h">${esc(t('What they did last'))}</h1><ul class="askfolders">${d.last.map(x => `<li><span class="hint">${esc(when(x.at))}</span> ${esc(x.client)}: <span dir="ltr">${esc(x.tool)}</span> <span class="hint">${esc(ended(x.outcome))}</span></li>`).join('')}</ul>` : ''}`;
}
const when = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
const ended = (o: string) => (/^(completed|previewed|replayed)$/.test(o) ? t('Done') : /^(cancelled|timeout|STOPPED)$/.test(o) ? t('Stopped') : /declined|denied|revoked|disabled|unavailable|withheld|paused/i.test(o) ? t('Not allowed') : t('Did not work'));

/** Draws the part in its place, and again after each change. Only this part: the rest of Settings stays as it is. */
export async function wireDoor(root: HTMLElement): Promise<void> {
  const at = root.querySelector<HTMLElement>('[data-door]'); if (!at) return;
  const { invoke } = await import('@tauri-apps/api/core');
  const draw = async (): Promise<void> => {
    try { const d = await invoke<Door | null>('agents_get'); at.innerHTML = d ? doorHtml(d) : ''; }
    catch (e) { at.innerHTML = `<p class="hint">${esc(t('AI apps can’t reach PDFBrick: {why}', { why: fromDesktop(e) }))}</p>`; }
  };
  const change = (what: Promise<unknown>) => what.catch(e => toast(fromDesktop(e), 'bad')).then(draw);
  at.addEventListener('change', e => { const b = (e.target as HTMLElement).closest<HTMLInputElement>('[data-doorkind]'); if (b) void change(invoke('agents_allow', { group: b.dataset.doorkind, on: b.checked })); });
  at.addEventListener('click', e => {
    const el = e.target as HTMLElement, drop = el.closest<HTMLElement>('[data-doordrop]');
    if (drop) void change(invoke('agents_drop_folder', { path: drop.dataset.doordrop }));
    else if (el.closest('[data-dooradd]')) void change(invoke('agents_add_folder'));
  });
  await draw();
}
