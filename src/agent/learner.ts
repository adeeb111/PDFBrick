// Your folders, read for Ask while PDFBrick is open, so MindBot's answers are ready. They are read once and kept on this
// PC (the index); after that they are only looked at for new or changed files once a day (or a week, as chosen in Your
// files) while the app is open, when it
// opens if the last look is older than that, or when you ask ("check my files"). Unchanged files are not read again. It
// never runs with the app closed and never wakes the computer. What MindBot learns is its own (src/mindbot/).

import { askOn } from '../ai/switch';

let started = false;

/** Looks for new or changed files in your folders (quietly, giving way to you), once a day or a week unless forced. */
export async function checkFiles(force = false, quiet = !force): Promise<void> {
  const F = await import('../search/folders');
  const { folders } = await F.indexFolders();
  if (!folders.length) return;
  /* (a folder chosen since the last look, with nothing of it in the index yet, is read now: not days later) */
  const key = (p: string) => p.replace(/^\\\\\?\\/, '').replace(/[\\/]+$/, '').toLowerCase();
  const unread = async () => { const had = new Set((await F.indexed()).map(e => key(e.folder))); return folders.some(f => !had.has(key(f))); };
  if (!force && Date.now() - F.lastChecked() < F.recheckMs() && !(await unread())) return;
  /* (gentle unless you asked: "check my files") */
  await F.refreshIndex(undefined, undefined, quiet);
}
/** When the person chooses to add folders for Ask (its "Add folders…" button): which folders may Ask read. None is
 *  ticked: the person ticks the ones they want (the owner's rule: nothing reads their folders unless they ask; it once
 *  came up by itself a few seconds after the app opened, with Documents, Downloads and Desktop ticked). Cancel reads
 *  none. 'none': no known folder is left to offer, or none was ticked (the caller offers another way to choose one).
 *  Program and system folders are never read; nothing leaves this PC. */
export async function chooseFolders(): Promise<'added' | 'cancelled' | 'none'> {
  const F = await import('../search/folders'), known = (await F.knownFolders()).filter(k => !k.added);
  if (!known.length) return 'none';
  const { toast } = await import('../app/dom'), { t } = await import('../i18n/i18n');
  const { askForm } = await import('../app/form');
  const name = (key: string) => key === 'documents' ? t('Documents') : key === 'downloads' ? t('Downloads') : key === 'desktop' ? t('Desktop') : t('Drive {name}', { name: key.slice(6) + ':' });
  const got = await askForm(t('Which folders may Ask read?'), known.map((k, i) => ({ k: 'check' as const, id: `f${i}`, label: `${name(k.key)} (${k.path})`, value: false, raw: true })),
    t('Read these'), t('Ask reads them on this PC, a little at a time, so answers are ready. Nothing leaves this PC. You can add or remove folders later in Your files.'));
  if (!got) return 'cancelled';
  const keys = known.filter((_, i) => got[`f${i}`] === true).map(k => k.key);
  if (!keys.length) return 'none';
  const added = await F.addFolders(keys);
  toast(t('Ask is reading the folders you chose, a little at a time. Nothing leaves this PC.'), 'ok', { label: t('Forget'), run: () => void forgetFiles(added) });
  void checkFiles(true, true);
  return 'added';
}
/** Stops reading folders and forgets what was read from them (all of them, or the ones given). */
export async function forgetFiles(only?: string[]): Promise<number> {
  const F = await import('../search/folders'), list = only ?? (await F.indexFolders()).folders;
  for (const f of list) await F.removeFolder(f);
  if (!only) await F.forgetIndex();
  return list.length;
}

/** Starts the daily look at the folders the person added when the app opens (once). It reads no folder of its own
 *  accord and asks for none: with no folders added, it does nothing. */
export function startLearner() {
  if (started) return;
  /* (each round asks the AI switch first: off, or on AI apps, nothing is read; ../ai/switch.ts) */
  started = true;
  /* (a few seconds after opening, so starting the app is never slower) */
  window.setTimeout(() => {
    const on = () => askOn();
    if (on()) void checkFiles().catch(() => undefined);
    /* (every half hour it only asks whether a day (or a week) has passed: nothing is read until it has) */
    window.setInterval(() => { if (on()) void checkFiles().catch(() => undefined); }, 30 * 60_000);
    /* (switched back on: catch up at once) */
    addEventListener('pdfbrick:ai-switch', () => { if (on()) void checkFiles().catch(() => undefined); });
  }, 8000);
}
