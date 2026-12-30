// check FILE… --pages 3 --contains Invoice --fonts-embedded … (Adeeb 2026-11-30): what a document must be before it
// goes out, checked like a software test. Each condition passes or fails with a reason; a failure makes the exit
// code 1, so a script or a workflow can stop there. Used by the Terminal (check) and by pdfbrick.exe check.
import { partOf } from '../app/hidden-part';
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRef, PDFStream, PDFString, PDFHexString, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList, PDFSignature } from 'pdf-lib';
import { hasFontFile, STANDARD, bare } from '../inspect/font-doctor';
import type { Renderer } from '../engine/pdfium';

export interface CheckResult { check: string; ok: boolean; detail: string }
export const CHECKS = ['--pages N', '--min-pages N', '--max-pages N', '--contains TEXT (again for more)', '--fonts-embedded', '--no-metadata', '--no-javascript', '--signed', '--fields-filled', '--max-size 5MB'];

/** The conditions as typed: --contains may come more than once, the others once. Throws on a mistake: a check given
 *  twice, or one that needs a value with none (the next flag is never taken as the value: --contains=--x is). */
export function readConditions(args: string[]): { files: string[]; want: Map<string, string[]>; json: boolean } {
  const want = new Map<string, string[]>(), files: string[] = [], valued = ['pages', 'min-pages', 'max-pages', 'contains', 'max-size'], alone = ['fonts-embedded', 'no-metadata', 'no-javascript', 'signed', 'fields-filled'];
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(args[i]);
    if (!m) { files.push(args[i]); continue; }
    const [, k, inline] = m;
    if ((k === 'json' || alone.includes(k)) && inline !== undefined && inline !== 'true') throw new Error(`--${k} takes no value: leave it out when it is not wanted`);
    if (k === 'json') { json = true; continue; }
    if (alone.includes(k)) { want.set(k, []); continue; }
    if (!valued.includes(k)) throw new Error(`--${k} is not a check (the checks: ${CHECKS.join(', ')})`);
    if (inline === undefined && (args[i + 1] === undefined || /^--[a-z]/.test(args[i + 1]))) throw new Error(`--${k} needs a value`);
    const v = inline ?? args[++i];
    if (k === 'contains' && !v.trim()) throw new Error('--contains needs some text to look for');
    if (k !== 'contains' && want.has(k)) throw new Error(`--${k} is given twice; say it once`);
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
export async function checkPdf(bytes: Uint8Array, want: Map<string, string[]>, renderer: Renderer, /** the file without its locks, to read (its size is the file's own) */ plain = bytes, /** words the AI app that asks does not see: a part of one is not found */ hidden: string[] = [], /** why its words may not be given out, when its author does not allow it: whether some are in it is not said either */ noWords = ''): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  const add = (check: string, ok: boolean, detail: string) => out.push({ check, ok, detail });
  /* What stands in a locked file (its fonts, scripts, properties, fields) is encrypted, and much of it cannot even be
     found: nothing found there is not "none", so such a check fails and says why. */
  const sealed = (check: string) => { if (doc.isEncrypted) add(check, false, 'could not be looked at: the file is locked with a password'); return doc.isEncrypted; };
  const doc = await PDFDocument.load(plain, { updateMetadata: false, ignoreEncryption: true });
  const pages = doc.getPageCount();
  /* "1 page", never "1 pages" */
  const pg = (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`;
  if (want.has('pages')) { const n = num('pages', want.get('pages')![0]); add(`exactly ${pg(n)}`, pages === n, pg(pages)); }
  if (want.has('min-pages')) { const n = num('min-pages', want.get('min-pages')![0]); add(`at least ${pg(n)}`, pages >= n, pg(pages)); }
  if (want.has('max-pages')) { const n = num('max-pages', want.get('max-pages')![0]); add(`at most ${pg(n)}`, pages <= n, pg(pages)); }
  if (want.has('max-size')) { const n = bytesOf(want.get('max-size')![0]); add(`no larger than ${size(n)}`, bytes.length <= n, size(bytes.length)); }
  if (want.has('contains') && noWords) for (const w of want.get('contains')!) add(`contains "${w}"`, false, `could not be looked at: ${noWords}`);
  else if (want.has('contains')) {
    /* the runs, and the page's text as the engine joins it: letters placed one by one (kerned) are a run each, so a word
       on the page came out as "S E C O N D" and was said to be missing (\0 keeps a match from spanning the two) */
    let unread = '';
    const text: string[] = await renderer.withDoc(plain, async (e, d) => {
      const t: string[] = [];
      for (const [i, p] of d.pages.entries()) t.push(`${(await e.getPageTextRuns(d, p).toPromise()).runs.map(r => r.text).join(' ')}\0${await e.extractText(d, [i]).toPromise()}`);
      return t;
    }).catch(e => { unread = doc.isEncrypted ? 'the file is locked with a password' : e instanceof Error ? e.message : String(e); return []; });
    /* what stamps, notes and text boxes say is seen on the page too, though it is not in the page's own text */
    if (!doc.isEncrypted) doc.getPages().forEach((p, i) => {
      if (text[i] === undefined) return;
      const list = p.node.Annots();
      for (let k = 0; k < (list?.size() ?? 0); k++) {
        const a = list!.lookup(k);
        if (!(a instanceof PDFDict) || !/^\/(FreeText|Stamp|Text)$/.test(String(a.get(PDFName.of('Subtype'))))) continue;
        const s = a.lookup(PDFName.of('Contents'));
        if (s instanceof PDFString || s instanceof PDFHexString) text[i] = `${s.decodeText()}\0${text[i]}`;
      }
    });
    /* (upper and lower case alike, Turkish's dotted and dotless i too) */
    const fold = (s: string) => s.replace(/\s+/g, ' ').toLowerCase().replace(/i\u0307|\u0131/g, 'i');
    const flat = text.map(fold);
    const part = partOf(hidden), has = (t: string, w: string) => { let i = t.indexOf(w); while (i >= 0 && part(t, i, w.length)) i = t.indexOf(w, i + 1); return i >= 0; };
    /* (what is filled in in the form is no page text either) */
    const answers = doc.isEncrypted ? '' : fold(await (await import('../core/pages-tools')).formAnswers(doc));
    for (const w of want.get('contains')!) {
      const words = fold(w), at = flat.findIndex(t => has(t, words));
      /* (words that start at one page's end and go on at the next one's top) */
      const over = at >= 0 ? -1 : flat.findIndex((t, i) => i + 1 < flat.length && has(`${t.split('\0').pop()!.trimEnd()} ${flat[i + 1].split('\0').pop()!.trimStart()}`, words));
      const filled = at < 0 && over < 0 && has(answers, words);
      add(`contains "${w}"`, at >= 0 || over >= 0 || filled, at >= 0 ? `on page ${at + 1}` : over >= 0 ? `over pages ${over + 1} and ${over + 2}` : filled ? 'filled in in the form' : unread ? `the text could not be read (${unread})` : 'not found in the text (a scan needs Make searchable first)');
    }
  }
  if (want.has('fonts-embedded') && !sealed('all fonts embedded')) {
    // only fonts the pages use: what is reached from them (their resources, inherited ones too, forms drawn on them,
    // their annotations' looks), so a font left over from an earlier save, used by nothing, does not fail the check
    const missing = new Set<string>(), seen = new Set<unknown>(), todo: unknown[] = doc.getPages().map(p => p.node);
    /* a field with no look of its own yet is drawn by the reader, with the form's font that its settings name */
    const acro = doc.catalog.lookup(PDFName.of('AcroForm'));
    if (acro instanceof PDFDict) {
      const dr = acro.lookup(PDFName.of('DR')), fonts = dr instanceof PDFDict ? dr.lookup(PDFName.of('Font')) : undefined, redraw = String(acro.lookup(PDFName.of('NeedAppearances'))) === 'true';
      try {
        if (fonts instanceof PDFDict) for (const f of doc.getForm().getFields()) {
          if (!(f instanceof PDFTextField || f instanceof PDFDropdown || f instanceof PDFOptionList) || !(redraw || f.acroField.getWidgets().some(w => !w.dict.get(PDFName.of('AP'))))) continue;
          const name = /\/(\S+)\s+[\d.]+\s+Tf/.exec(f.acroField.getDefaultAppearance() ?? '')?.[1];
          if (name && fonts.get(PDFName.of(name))) todo.push(fonts.get(PDFName.of(name)));
        }
      } catch { /* a form that cannot be read has no fields to draw */ }
    }
    while (todo.length) {
      let o = todo.pop();
      if (o instanceof PDFRef) { if (seen.has(o)) continue; seen.add(o); o = doc.context.lookup(o); }
      if (o instanceof PDFStream) o = o.dict;
      if (o instanceof PDFDict) {
        if (seen.has(o)) continue; seen.add(o);
        if (o.get(PDFName.of('Type')) === PDFName.of('FontDescriptor') && !hasFontFile(o)) missing.add(String(o.get(PDFName.of('FontName')) ?? '?').replace(/^\//, '').replace(/^[A-Z]{6}\+/, ''));
        /* (a font that describes no file at all: only the 14 every reader has can do without) */
        if (o.get(PDFName.of('Type')) === PDFName.of('Font') && /^\/(Type1|MMType1|TrueType|CIDFontType[02])$/.test(String(o.get(PDFName.of('Subtype')))) ) { const f = bare(String(o.lookup(PDFName.of('BaseFont')) ?? '')), fd = o.lookup(PDFName.of('FontDescriptor')); if (fd instanceof PDFDict ? !fd.has(PDFName.of('Type')) && !hasFontFile(fd) : !STANDARD.test(f)) missing.add(f); }
        for (const [, v] of o.entries()) todo.push(v);
      } else if (o instanceof PDFArray) todo.push(...o.asArray());
    }
    add('all fonts embedded', !missing.size, missing.size ? `not in the file: ${[...missing].slice(0, 5).join(', ')}${missing.size > 5 ? ` and ${missing.size - 5} more` : ''}` : 'every font that needs its file has it');
  }
  if (want.has('no-javascript') && !sealed('no JavaScript')) {
    // scripts are often written inside another object (the catalog's OpenAction, a link's action), so every object
    // is looked into, its dictionaries and arrays too (references are not followed: each object is visited once)
    let js = 0;
    const look = (o: unknown, depth: number): void => {
      if (depth > 200) return;
      if (o instanceof PDFStream) o = o.dict;
      if (o instanceof PDFDict) {
        if (o.get(PDFName.of('S')) === PDFName.of('JavaScript') || o.has(PDFName.of('JS')) || o.has(PDFName.of('OnInstantiate'))) js++;
        else { const u = o.lookup(PDFName.of('URI')); if ((u instanceof PDFString || u instanceof PDFHexString) && /^\s*javascript:/i.test(u.decodeText())) js++; }
        for (const [, v] of o.entries()) look(v, depth + 1);
      } else if (o instanceof PDFArray) for (const v of o.asArray()) look(v, depth + 1);
    };
    for (const [, o] of doc.context.enumerateIndirectObjects()) look(o, 0);
    /* an XFA form's scripts are in its XML */
    const acro = doc.catalog.lookup(PDFName.of('AcroForm'));
    if (acro instanceof PDFDict && acro.get(PDFName.of('XFA')) && !doc.isEncrypted) {
      const { xfaParts } = await import('../forms/xfa');
      for (const x of xfaParts(doc).values()) js += x.match(/<(?:[\w.-]+:)?script\b/gi)?.length ?? 0;
    }
    add('no JavaScript', !js, js ? `${js} script${js === 1 ? '' : 's'} in the file` : 'none');
  }
  if (want.has('no-metadata') && !sealed('no personal details in the properties')) {
    // everything Secure Export's "Document properties" removes: the title and the programs can name a person or a
    // project as well as the author can, and XMP metadata repeats them
    const found = [['Title', doc.getTitle()], ['Author', doc.getAuthor()], ['Subject', doc.getSubject()], ['Keywords', doc.getKeywords()], ['Creator', doc.getCreator()], ['Producer', doc.getProducer()]].filter(([, v]) => v && String(v).trim()).map(([k]) => k);
    if (doc.catalog.get(PDFName.of('Metadata'))) found.push('XMP metadata');
    found.push(...(await import('../secure/clean')).otherDetails(doc));
    add('no personal details in the properties', !found.length, found.length ? `${found.join(', ')} filled in (Secure Export removes them)` : 'title, author, subject, keywords, programs and XMP are empty, and no picture, part or comment says who, where or when');
  }
  if (want.has('fields-filled') && !sealed('every field filled')) {
    // a checkbox counts as empty only when it must be ticked (required): unticked is an answer otherwise. A form that
    // cannot be read fails the check: it was not shown to be filled
    const empty: string[] = []; let broken = '';
    try {
      const acro = doc.catalog.lookup(PDFName.of('AcroForm')), xfa = acro instanceof PDFDict && acro.has(PDFName.of('XFA')), fields = doc.getForm().getFields();
      if (xfa && !fields.length) broken = 'its fields are in XFA only';
      for (const f of fields) {
        const blank = f instanceof PDFTextField ? !(f.getText() ?? '').trim() : f instanceof PDFDropdown ? !f.getSelected().length : f instanceof PDFRadioGroup ? !f.getSelected() : f instanceof PDFCheckBox ? f.isRequired() && !f.isChecked() : f instanceof PDFOptionList ? !f.getSelected().length : f instanceof PDFSignature ? !f.acroField.dict.lookup(PDFName.of('V')) : false;
        if (blank) empty.push(f.getName());
      }
    } catch (e) { broken = e instanceof Error ? e.message : String(e); }
    add('every field filled', !empty.length && !broken, broken ? `the form could not be read (${broken})` : empty.length ? `empty: ${empty.slice(0, 6).join(', ')}${empty.length > 6 ? ` and ${empty.length - 6} more` : ''}` : 'no empty field');
  }
  if (want.has('signed')) {
    const [{ checkSignatures }, { judge }] = await Promise.all([import('../secure/sign-pdf'), import('../secure/sig-words')]);
    let sigs: Awaited<ReturnType<typeof checkSignatures>> = [], broken = '';
    try { sigs = await checkSignatures(bytes); } catch (e) { broken = e instanceof Error ? e.message : String(e); }
    // valid as the signature window judges it, nothing changed after it was signed, and the certificate fits: a broken
    // hash, a signature that is no part of the document or a certificate out of its dates is not a valid one
    const why = (s: (typeof sigs)[number]) => {
      const at = s.signingTime ?? new Date(), c = s.signer;
      if (!s.digestOk || !s.signatureOk) return 'not valid';
      if (s.changedAfter) return 'the file changed after signing';
      if (s.weak) return `its hash (${s.weak}) is broken`;
      if (s.attached === false) return 'not part of the document';
      if (c && (at < c.notBefore || at > c.notAfter)) return s.signingTime ? 'the certificate was not valid when signed' : 'the certificate is not valid now, and no signing time is given';
      if (s.issuedByIncluded === false) return 'the certificate does not match its issuer';
      return judge(s).verdict === 'bad' ? 'not valid' : '';
    };
    const bad = sigs.map(why).filter(Boolean), self = sigs.filter(s => s.selfSigned).length;
    add('signed, every signature valid', !broken && sigs.length > 0 && !bad.length, broken ? `the signatures could not be read (${broken})` : !sigs.length ? 'no signature' : bad.length ? `${bad.length} of ${sigs.length} not valid: ${[...new Set(bad)].join('; ')}` : `${sigs.length} valid${self ? ` (${self} self-signed: who signed is not vouched for)` : ''}`);
  }
  return out;
}

/** The report as lines: PASS or FAIL for each, then the count. */
export function report(name: string, r: CheckResult[]): string {
  const ok = r.filter(x => x.ok).length;
  return `${name}\n${r.map(x => `  ${x.ok ? 'PASS' : 'FAIL'}  ${x.check}: ${x.detail}`).join('\n')}\n  ${ok} of ${r.length} passed\n`;
}
