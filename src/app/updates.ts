// Check for updates (Settings › About): one look at PDFBrick's newest release, only when the person presses it. Nothing
// is checked in the background and nothing about the person is sent. The Microsoft Store copy (an MSIX package, msix/)
// is updated by the Store and offers no Check for updates (Settings leaves it out there).

import { onLinux } from '../core/system';
import { toast } from './dom';
import { t } from '../i18n/i18n';

/** The newest published release (pre-releases and drafts are left out by GitHub). */
const LATEST = 'https://api.github.com/repos/adeeb111/PDFBrick/releases/latest';
/** Where the new version is downloaded. */
const GET = 'https://pdfbrick.com/get.html';

/** a newer than b, by numbers (1.10.0 is newer than 1.9.0). A test version (1.4.0-beta.2) is newer than the one before
 *  it and older than the version it becomes (1.4.0). Anything not a version is never newer. */
export function newer(a: string, b: string): boolean {
  const p = (v: string) => { const m = /^(\d+(?:\.\d+){0,3})(?:-[a-z]+\.?(\d+)?)?$/.exec(v); return m ? { n: m[1].split('.').map(Number), test: v.includes('-') ? Number(m[2] ?? 0) : Infinity } : null; };
  const x = p(a), y = p(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.n.length, y.n.length); i++) { const d = (x.n[i] ?? 0) - (y.n[i] ?? 0); if (d) return d > 0; }
  return x.test > y.test;
}
/** The file this computer downloads: a release without it is not offered yet (its Download would be a 404). */
export const isFile = (name: string, agent = navigator.userAgent) => agent.includes('Linux') ? /^PDFBrick-linux-\w+\.deb$/.test(name) : name === 'PDFBrick-Setup.exe';

export async function checkForUpdates() {
  toast(t('Checking for updates…'));
  let latest: string, ready: boolean;
  try {
    const r = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(String(r.status));
    const rel = await r.json() as { tag_name?: string; assets?: { name: string }[] };
    /* a release whose installer is still being built is not offered yet (its Download would be a 404) */
    ready = !!rel.assets?.some(a => (onLinux() ? /\.(deb|AppImage)$/.test(a.name) : a.name === 'PDFBrick-Setup.exe'));
    latest = (rel.tag_name ?? '').replace(/^v/, '');
  } catch {
    toast(t('Could not check for updates. Are you online?'), 'bad');
    return;
  }
  if (!newer(latest, __APP_VERSION__)) { toast(t('PDFBrick {version} is the newest.', { version: __APP_VERSION__ })); return; }
  if (!ready) { toast(t('PDFBrick {version} is out, but its installer is not ready yet. Try again later.', { version: latest })); return; }
  toast(t('PDFBrick {version} is available.', { version: latest }), 'ok', { label: t('Get it'), run: () => void import('../onboard/report').then(m => m.openLink(GET)) });
}
