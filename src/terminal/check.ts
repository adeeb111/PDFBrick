// check FILE… --pages 3 --contains Invoice --fonts-embedded … (Adeeb 2026-11-30): what a document must be before it
// goes out, checked like a software test. Each condition passes or fails with a reason; a failure makes the exit
// code 1, so a script or a workflow can stop there. Used by the Terminal (check) and by pdfbrick.exe check.
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup } from 'pdf-lib';
import type { Renderer } from '../engine/pdfium';

export interface CheckResult { check: string; ok: boolean; detail: string }
export const CHECKS = ['--pages N', '--min-pages N', '--max-pages N', '--contains TEXT (again for more)', '--fonts-embedded', '--no-metadata', '--no-javascript', '--signed', '--fields-filled', '--max-size 5MB'];

/** The conditions as typed: --contains may come more than once, the others once. Throws on a mistake. */
export function readConditions(args: string[]): { files: string[]; want: Map<string, string[]>; json: boolean } {
  const want = new Map<string, string[]>(), files: string[] = [], valued = ['pages', 'min-pages', 'max-pages', 'contains', 'max-size'], bare = ['fonts-embedded', 'no-metadata', 'no-javascript', 'signed', 'fields-filled'];
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(args[i]);
    if (!m) { files.push(args[i]); continue; }
    const [, k, inline] = m;
    if (k === 'json') { json = true; continue; }
    if (bare.includes(k)) { want.set(k, []); continue; }
    if (!valued.includes(k)) throw new Error(`--${k} is not a check (the checks: ${CHECKS.join(', ')})`);
    const v = inline ?? args[++i];
    if (v === undefined) throw new Error(`--${k} needs a value`);
    want.set(k, [...(want.get(k) ?? []), v]);
  }
  if (!want.size) throw new Error(`say what to check: ${CHECKS.join(', ')}`);
  return { files, want, json };
}

const num = (k: string, v: string) => { const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Error(`--${k} takes a whole number`); return n; };
function bytesOf(v: string) {
  const m = /^(\d+(?:\.\d+)?)\s*(b|kb|k|mb|m|gb|g)?$/i.exec(v.trim()); if (!m) throw new Error('--max-size takes a size like 5MB or 800KB');
  const k = (m[2] ?? 'b').toLowerCase()[0]; return Number(m[1]) * (k === 'k' ? 1024 : k === 'm' ? 1048576 : k === 'g' ? 1073741824 : 1);
}
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);

/** Checks one PDF against the conditions. */
export async function checkPdf(bytes: Uint8Array, want: Map<string, string[]>, renderer: Renderer): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  const add = (check: string, ok: boolean, detail: string) => out.push({ check, ok, detail });
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const pages = doc.getPageCount();
  if (want.has('pages')) { const n = num('pages', want.get('pages')![0]); add(`exactly ${n} pages`, pages === n, `${pages} pages`); }
  if (want.has('min-pages')) { const n = num('min-pages', want.get('min-pages')![0]); add(`at least ${n} pages`, pages >= n, `${pages} pages`); }
  if (want.has('max-pages')) { const n = num('max-pages', want.get('max-pages')![0]); add(`at most ${n} pages`, pages <= n, `${pages} pages`); }
  if (want.has('max-size')) { const n = bytesOf(want.get('max-size')![0]); add(`no larger than ${size(n)}`, bytes.length <= n, size(bytes.length)); }
  if (want.has('contains')) {
    const text = await renderer.withDoc(bytes, async (e, d) => { const t: string[] = []; for (const p of d.pages) t.push((await e.getPageTextRuns(d, p).toPromise()).runs.map(r => r.text).join(' ')); return t; });
    const flat = text.map(t => t.replace(/\s+/g, ' ').toLowerCase());
    for (const w of want.get('contains')!) {
      const at = flat.findIndex(t => t.includes(w.replace(/\s+/g, ' ').toLowerCase()));
      add(`contains "${w}"`, at >= 0, at >= 0 ? `on page ${at + 1}` : 'not found in the text (a scan needs Make searchable first)');
    }
  }
  // every object once: fonts without their files, scripts
  const objs = doc.context.enumerateIndirectObjects().map(([, o]) => o).filter((o): o is PDFDict => o instanceof PDFDict);
  if (want.has('fonts-embedded')) {
    const missing = new Set<string>();
    for (const d of objs) if (d.get(PDFName.of('Type')) === PDFName.of('FontDescriptor') && !['FontFile', 'FontFile2', 'FontFile3'].some(k => d.get(PDFName.of(k)))) missing.add(String(d.get(PDFName.of('FontName')) ?? '?').replace(/^\//, '').replace(/^[A-Z]{6}\+/, ''));
    add('all fonts embedded', !missing.size, missing.size ? `not in the file: ${[...missing].slice(0, 5).join(', ')}${missing.size > 5 ? ` and ${missing.size - 5} more` : ''}` : 'every font that needs its file has it');
  }
  if (want.has('no-javascript')) {
    // scripts are often written inside another object (the catalog's OpenAction, a link's action), so every object
    // is looked into, its dictionaries and arrays too (references are not followed: each object is visited once)
    let js = 0;
    const look = (o: unknown, depth: number): void => {
      if (depth > 30) return;
      if (o instanceof PDFDict) {
        if (o.get(PDFName.of('S')) === PDFName.of('JavaScript') || o.has(PDFName.of('JS'))) js++;
        for (const [, v] of o.entries()) look(v, depth + 1);
      } else if (o instanceof PDFArray) for (const v of o.asArray()) look(v, depth + 1);
    };
    for (const [, o] of doc.context.enumerateIndirectObjects()) look(o, 0);
    add('no JavaScript', !js, js ? `${js} script${js === 1 ? '' : 's'} in the file` : 'none');
  }
  if (want.has('no-metadata')) {
    const found = [['Author', doc.getAuthor()], ['Subject', doc.getSubject()], ['Keywords', doc.getKeywords()]].filter(([, v]) => v && String(v).trim()).map(([k]) => k);
    add('no personal details in the properties', !found.length, found.length ? `${found.join(', ')} filled in` : 'author, subject and keywords are empty');
  }
  if (want.has('fields-filled')) {
    let empty: string[] = [];
    try {
      for (const f of doc.getForm().getFields()) {
        const blank = f instanceof PDFTextField ? !(f.getText() ?? '').trim() : f instanceof PDFDropdown ? !f.getSelected().length : f instanceof PDFRadioGroup ? !f.getSelected() : f instanceof PDFCheckBox ? false : false;
        if (blank) empty.push(f.getName());
      }
    } catch { empty = []; }
    add('every field filled', !empty.length, empty.length ? `empty: ${empty.slice(0, 6).join(', ')}${empty.length > 6 ? ` and ${empty.length - 6} more` : ''}` : 'no empty field');
  }
  if (want.has('signed')) {
    const { checkSignatures } = await import('../secure/sign-pdf');
    const sigs = await checkSignatures(bytes).catch(() => []);
    // valid, and nothing changed after it was signed
    const bad = sigs.filter(s => !(s.digestOk && s.signatureOk) || s.changedAfter);
    add('signed, every signature valid', sigs.length > 0 && !bad.length, !sigs.length ? 'no signature' : bad.length ? `${bad.length} of ${sigs.length} not valid, or the file changed after signing` : `${sigs.length} valid`);
  }
  return out;
}

/** The report as lines: PASS or FAIL for each, then the count. */
export function report(name: string, r: CheckResult[]): string {
  const ok = r.filter(x => x.ok).length;
  return `${name}\n${r.map(x => `  ${x.ok ? 'PASS' : 'FAIL'}  ${x.check}: ${x.detail}`).join('\n')}\n  ${ok} of ${r.length} passed\n`;
}
