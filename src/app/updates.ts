// Check for updates (Settings › About): one look at PDFBrick's releases, only when the person presses it. Nothing is
// checked in the background and nothing about the person is sent. On a finished version only finished ones are looked at;
// on a beta the newer betas too. The Microsoft Store copy (an MSIX package, msix/) is updated by the Store and offers no
// Check for updates (Settings leaves it out there).

import { linuxFacts, onLinux } from '../core/system';
import { toast } from './dom';
import { t } from '../i18n/i18n';

/** The newest published release (pre-releases and drafts are left out by GitHub). */
const LATEST = 'https://api.github.com/repos/adeeb111/PDFBrick/releases/latest';
/** The newest releases, betas among them: asked for only by a beta. */
const ALL = 'https://api.github.com/repos/adeeb111/PDFBrick/releases?per_page=30';
/** Where the new version is downloaded. */
const GET = 'https://pdfbrick.com/get.html';
interface Release { tag_name?: string; draft?: boolean; assets?: { name: string }[] }

/** a newer than b, by numbers (1.10.0 is newer than 1.9.0). A test version (1.4.0-beta.2) is newer than the one before
 *  it and older than the version it becomes (1.4.0). Anything not a version is never newer. */
export function newer(a: string, b: string): boolean {
  const p = (v: string) => { const m = /^(\d+(?:\.\d+){0,3})(?:-[a-z]+\.?(\d+)?)?$/.exec(v); return m ? { n: m[1].split('.').map(Number), test: v.includes('-') ? Number(m[2] ?? 0) : Infinity } : null; };
  const x = p(a), y = p(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.n.length, y.n.length); i++) { const d = (x.n[i] ?? 0) - (y.n[i] ?? 0); if (d) return d > 0; }
  return x.test > y.test;
}
/** The file this computer downloads: a release without it is not offered yet (its Download would be a 404). On Linux the
 *  one for this processor, and of the kind that is running (an AppImage is not replaced by a .deb). */
export function isFile(name: string): boolean {
  if (!onLinux()) return name === 'PDFBrick-Setup.exe';
  const { arch = /aarch64|arm64/i.test(navigator.userAgent) ? 'arm64' : 'x64', image } = linuxFacts();
  return name === `PDFBrick-linux-${arch}.${image ? 'AppImage' : 'deb'}`;
}
/** What to offer someone on version `mine`: the newest release after it that has this computer's file, or, while none has
 *  it yet, the newest one with `ready` false. Null: there is nothing newer. */
export function newest(releases: Release[], mine: string): { version: string; ready: boolean } | null {
  const after = releases.filter(r => !r.draft).map(r => ({ version: (r.tag_name ?? '').replace(/^v/, ''), ready: !!r.assets?.some(a => isFile(a.name)) })).filter(r => newer(r.version, mine));
  const best = (l: typeof after) => l.reduce<typeof after[number] | null>((a, b) => (!a || newer(b.version, a.version) ? b : a), null);
  return best(after.filter(r => r.ready)) ?? best(after);
}
/** Where it is downloaded. The website offers finished versions, so a beta is on its own page on GitHub. */
export const getPage = (version: string) => (version.includes('-') ? `https://github.com/adeeb111/PDFBrick/releases/tag/v${version}` : onLinux() ? `${GET}#linux${linuxFacts().image ? '-appimage' : ''}` : GET);

export async function checkForUpdates() {
  toast(t('Checking for updates…'));
  const beta = __APP_VERSION__.includes('-');
  let found: ReturnType<typeof newest>;
  try {
    const r = await fetch(beta ? ALL : LATEST, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(String(r.status));
    found = newest([await r.json()].flat() as Release[], __APP_VERSION__);
  } catch {
    toast(t('Could not check for updates. Are you online?'), 'bad');
    return;
  }
  if (!found) { toast(t('PDFBrick {version} is the newest.', { version: __APP_VERSION__ })); return; }
  const { version, ready } = found;
  if (!ready) { toast(t('PDFBrick {version} is out, but its installer is not ready yet. Try again later.', { version })); return; }
  toast(t('PDFBrick {version} is available.', { version }), 'ok', { label: t('Get it'), run: () => void import('../onboard/report').then(m => m.openLink(getPage(version))) });
}
