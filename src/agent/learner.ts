// Your folders, read for Ask while PDFBrick is open, so MindBot's answers are ready. They are read once and kept on this
// PC (the index); after that they are only looked at for new or changed files once a day (or a week, as chosen in Your
// files) while the app is open, when it
// opens if the last look is older than that, or when you ask ("check my files"). Unchanged files are not read again. It
// never runs with the app closed and never wakes the computer. What MindBot learns is its own (src/mindbot/).

import { askOn } from '../ai/switch';

let started = false;

const OFFERED = 'pdfbrick.index.offered';
/** Looks for new or changed files in your folders (quietly, giving way to you), once a day or a week unless forced. */
export async function checkFiles(force = false, quiet = !force): Promise<void> {
  const F = await import('../search/folders');
  if (!force && Date.now() - F.lastChecked() < F.recheckMs()) return;
  if (!(await F.indexFolders()).folders.length) return;
  /* (gentle unless you asked: "check my files") */
  await F.refreshIndex(undefined, undefined, quiet);
}
/** The first time the app opens: Ask asks which folders it may read (Documents, Downloads and Desktop ticked, the PC's
 *  other drives not: they can be large or removable). Nothing is read until the person says which; Cancel reads none,
 *  and Your files can add folders later. Program and system folders are never read; nothing leaves this PC. */
export async function firstRun() {
  try { if (localStorage.getItem(OFFERED)) return; } catch { return; }
  const F = await import('../search/folders'), known = (await F.knownFolders()).filter(k => !k.added);
  const { toast } = await import('../app/dom'), { t } = await import('../i18n/i18n');
  const done = () => { try { localStorage.setItem(OFFERED, '1'); } catch { /* asked again next time */ } };
  if (!known.length) { done(); return; }
  const { askForm } = await import('../app/form');
  const name = (key: string) => key === 'documents' ? t('Documents') : key === 'downloads' ? t('Downloads') : key === 'desktop' ? t('Desktop') : t('Drive {name}', { name: key.slice(6) + ':' });
  const got = await askForm(t('Which folders may Ask read?'), known.map((k, i) => ({ k: 'check' as const, id: `f${i}`, label: `${name(k.key)} (${k.path})`, value: !k.key.startsWith('drive:'), raw: true })),
    t('Read these'), t('Ask reads them on this PC, a little at a time, so answers are ready. Nothing leaves this PC. You can add or remove folders later in Your files.'));
  /* (asked once: Cancel is an answer too) */
  done();
  if (!got) return;
  const keys = known.filter((_, i) => got[`f${i}`] === true).map(k => k.key);
  if (!keys.length) return;
  const added = await F.addFolders(keys);
  toast(t('Ask is reading the folders you chose, a little at a time. Nothing leaves this PC.'), 'ok', { label: t('Forget'), run: () => void forgetFiles(added) });
  void checkFiles(true, true);
}
/** Stops reading folders and forgets what was read from them (all of them, or the ones given). */
export async function forgetFiles(only?: string[]): Promise<number> {
  const F = await import('../search/folders'), list = only ?? (await F.indexFolders()).folders;
  for (const f of list) await F.removeFolder(f);
  if (!only) await F.forgetIndex();
  return list.length;
}

/** Starts the daily look at your folders when the app opens (once). */
export function startLearner() {
  if (started) return;
  /* (each round asks the AI switch first: off, or on AI apps, nothing is read; ../ai/switch.ts) */
  started = true;
  /* (a few seconds after opening, so starting the app is never slower) */
  window.setTimeout(() => {
    const on = () => askOn();
    if (on()) void checkFiles().then(() => firstRun()).catch(() => undefined);
    /* (every half hour it only asks whether a day (or a week) has passed: nothing is read until it has) */
    window.setInterval(() => { if (on()) void checkFiles().catch(() => undefined); }, 30 * 60_000);
    /* (switched back on: catch up at once) */
    addEventListener('pdfbrick:ai-switch', () => { if (on()) void checkFiles().catch(() => undefined); });
  }, 8000);
}
