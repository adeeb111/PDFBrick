// File Passport: for every file opened from another format, one lasting record of what it was, what PDFBrick made of
// it, what came in and what was left out or cut short. Toasts fade; this stays (Inspect ▸ Imports) for the session,
// and can be copied as plain text into a ticket or a mail. The original file is never written to.

import { t, tn, currentLang } from '../i18n/i18n';
import { holdOpenedLines, letGo, type Hold } from '../app/toast-hold';

/* each import's held lines, by its passport */
const holds = new WeakMap<object, Hold>();
const showNow = (lines: string[]) => void import('../app/dom').then(({ toast }) => { for (const m of lines) toast(m); });

export interface Passport {
  id: string; file: string; kind: string; size: number; at: number;
  /** where it went: a Write document, a sheet, a drawing, or a viewer only */
  into: string;
  facts: [string, string][];
  imported: string[];
  left: string[];
  notes: string[];
  bytes?: Uint8Array;
  failed?: string;
}

const list: Passport[] = [];
const MAX = 60;

let made = 0;
export function newPassport(f: { name: string; bytes: Uint8Array }, kind: string): Passport {
  const p: Passport = { id: `P${Date.now().toString(36)}-${++made}`, file: f.name, kind, size: f.bytes.length, at: Date.now(), into: '', facts: [], imported: [], left: [], notes: [], bytes: f.bytes };
  holds.set(p, holdOpenedLines(showNow));
  return p;
}

export function keepPassport(p: Passport) {
  list.unshift(p);
  // the bytes are kept only for the newest few, and no more than 64 MB in all (to fingerprint on request), so
  // memory stays small; a passport whose bytes were let go can still say everything else
  let kept = 0;
  list.forEach((x, i) => { const n = x.bytes?.length ?? 0; if (i >= 8 || kept + n > 64 * 1024 * 1024) delete x.bytes; else kept += n; });
  list.splice(MAX);
  document.dispatchEvent(new CustomEvent('pdfbrick-passport'));
  const said = letGo(holds.get(p)); holds.delete(p);
  if (!p.failed && p.into) void note(p, said);
  /* (a file that did not open: what was said while reading it is shown as it was) */
  else if (said.length) showNow(said);
}

/** After an import, one short line saying what the file became, with a way to its passport. */
async function note(p: Passport, said: string[] = []) {
  const [{ toast }, { showImports }] = await Promise.all([import('../app/dom'), import('../workspaces/inspect')]);
  /* the reader's own words when it said what opened (they say more: "3 events opened in Sheets"), else the plain line */
  const opened = said.length ? said.join(' ') : t('{name} opened as {what}.', { name: p.file, what: p.into.replace(/^(A|The) /, w => w.toLowerCase()) });
  toast(p.left.length ? `${opened} ${t('Some parts were left out ({n}).', { n: p.left.length })}` : opened, 'ok', { label: t('See what came in'), run: () => showImports(p.id) });
}

export const passports = () => list as readonly Passport[];

const kb = (n: number) => (n < 1024 ? tn(n, '{n} byte', '{n} bytes') : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** The passport as plain text, for a ticket or a mail. */
export function passportText(p: Passport, sha?: string, limits: string[] = []): string {
  const lines = [`${p.file}`, t('Kind: {kind}', { kind: p.kind }), t('Size: {size}', { size: kb(p.size) }), ...(sha ? [`SHA-256: ${sha}`] : []), t('Opened: {when}', { when: new Date(p.at).toLocaleString(currentLang()) })];
  if (p.failed) lines.push(t('Could not be opened: {why}', { why: p.failed }));
  else lines.push(t('Opened as: {what}', { what: p.into }), t('Original: not changed (what you save is a new file)'));
  for (const [k, v] of p.facts) lines.push(`${k}: ${v}`);
  if (p.imported.length) lines.push('', t('Came in:'), ...p.imported.map(x => `- ${x}`));
  if (p.left.length) lines.push('', t('Left out or cut short:'), ...p.left.map(x => `- ${x}`));
  if (p.notes.length) lines.push('', t('Notes:'), ...p.notes.map(x => `- ${x}`));
  if (limits.length) lines.push('', t('Known limits for this kind of file:'), ...limits.map(x => `- ${x}`));
  return lines.join('\n');
}

export { kb as sizeText };
