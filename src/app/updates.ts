// Check for updates (Settings › About): one look at PDFBrick's newest release, only when the person presses it. Nothing
// is checked in the background and nothing about the person is sent. The Microsoft Store does not update apps that
// came as an installer, so this is how a Store copy learns of a new version too. Every copy, the Store's included, is
// sent to pdfbrick.com to download it: the installer there updates a Store copy in place.

import { toast } from './dom';
import { t } from '../i18n/i18n';

/** The newest published release (pre-releases and drafts are left out by GitHub). */
const LATEST = 'https://api.github.com/repos/adeeb111/PDFBrick/releases/latest';
/** Where the new version is downloaded. */
const GET = 'https://pdfbrick.com/get.html';

/** a newer than b, by numbers (1.10.0 is newer than 1.9.0); anything not a version is never newer */
export function newer(a: string, b: string): boolean {
  const p = (v: string) => /^\d+(\.\d+){0,3}$/.test(v) ? v.split('.').map(Number) : null;
  const x = p(a), y = p(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d > 0; }
  return false;
}

export async function checkForUpdates() {
  toast(t('Checking for updates…'));
  let latest: string, ready: boolean;
  try {
    const r = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(String(r.status));
    const rel = await r.json() as { tag_name?: string; assets?: { name: string }[] };
    /* a release whose installer is still being built is not offered yet (its Download would be a 404) */
    ready = !!rel.assets?.some(a => a.name === 'PDFBrick-Setup.exe');
    latest = (rel.tag_name ?? '').replace(/^v/, '');
  } catch {
    toast(t('Could not check for updates. Are you online?'), 'bad');
    return;
  }
  if (!newer(latest, __APP_VERSION__)) { toast(t('PDFBrick {version} is the newest.', { version: __APP_VERSION__ })); return; }
  if (!ready) { toast(t('PDFBrick {version} is out, but its installer is not ready yet. Try again later.', { version: latest })); return; }
  toast(t('PDFBrick {version} is available.', { version: latest }), 'ok', { label: t('Get it'), run: () => void import('../onboard/report').then(m => m.openLink(GET)) });
}
