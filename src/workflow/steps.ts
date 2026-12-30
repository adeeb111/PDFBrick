// Workflow Studio steps: each turns PDF bytes into PDF bytes with saved settings, no questions asked.
import { PDFDocument, degrees } from 'pdf-lib';
import { langFields, langOf, langName } from '../tools/optimize/ocr-langs';
import type { Renderer } from '../engine/pdfium';
import { fromText, type Field } from '../app/form';
import { compress, levels } from '../tools/optimize/compress';
import { turns, watermarkPlaces, signPlaces, blankPlaces, bookletPapers, paperSizes } from '../tools/choices';
import { secureClean, CLEAN_DEFAULTS } from '../secure/clean';
import { makePdfa } from '../tools/convert/pdfa';
import { applyWatermark } from '../tools/edit/watermark';
import { applyPageNumbers, positions } from '../tools/edit/page-numbers';
import { recognise, poorly, addTextLayer } from '../tools/optimize/ocr';
import { PdfPermissionFlag as P } from '@embedpdf/models';
import { t, tn, currentLang } from '../i18n/i18n';
import { PATTERNS } from '../secure/patterns';
import { visibleBox } from '../core/page-size';

export interface StepCtx { renderer: Renderer; name: string; log(s: string): void; flowId?: string; /** asked between pages: throws when the run was stopped */ check?(): void }

/**
 * Passwords for the Add password step, kept only in memory until PDFBrick closes: never written to this computer's
 * settings with the workflow. After a restart the workflow asks again when it is run by hand; a watched folder leaves
 * its files where they are until it has been given.
 */
export const sessionPasswords = new Map<string, string>();
/** The Add password brick's box is always empty (the password is never shown): these say when one is already typed
 *  for this workflow, and let it be forgotten. */
export const pwFields = (flowId: string): Field[] => sessionPasswords.get(flowId)
  ? [{ k: 'note', text: 'A password is typed for this workflow until PDFBrick closes: leave the box empty to keep it.' }, { k: 'check', id: '_forget', label: 'Forget that password', value: false }]
  : [];
/** The certificate a Sign with certificate step signs with. As a password it is kept only in memory until PDFBrick closes. */
export interface Signer { name: string; p12: Uint8Array; pass: string }
export const sessionSigners = new Map<string, Signer>();
export const signFields = (flowId: string, file = ''): Field[] => [
  { k: 'files', id: '_p12', label: 'Your certificate file (.p12 or .pfx)', value: file, accept: '.p12,.pfx,application/x-pkcs12', shown: file ? t('{n} chosen', { n: 1 }) : sessionSigners.get(flowId)?.name ?? '' },
  { k: 'text', id: '_pass', label: 'Certificate password', value: '', password: true },
  { k: 'note', text: 'The certificate and its password are kept only until PDFBrick closes, never saved with the workflow.' },
];
/** Keeps the certificate just chosen, when its password opens it. Throws in plain words when not. */
export async function takeSigner(flowId: string, v: Record<string, unknown>) {
  const file = typeof v._p12 === 'string' ? fromText(v._p12)[0] : undefined, had = sessionSigners.get(flowId), p12 = file ?? (v._pass ? had?.p12 : undefined);
  if (!p12) return;
  const who = (await import('../secure/certs')).readIdentity(p12, String(v._pass ?? ''));
  sessionSigners.set(flowId, { name: who.info.subject, p12, pass: String(v._pass ?? '') });
}
/** What a workflow still needs from the person since PDFBrick started, or null. */
export function lacking(f: Workflow): string | null {
  if (f.steps.some(s => s.step === 'protect') && !sessionPasswords.get(f.id)) return t('the Add password step needs its password: run this workflow by hand once since PDFBrick started, and type it');
  if (f.steps.some(s => s.step === 'sign-cert') && !sessionSigners.get(f.id)) return t('the Sign with certificate step needs your certificate: run this workflow by hand once since PDFBrick started, and choose it');
  return null;
}
/** Steps whose secret is never saved, so they cannot run from a file. */
export const SECRET = new Set(['protect', 'sign-cert']);
/** A new password replaces the one typed before; Forget, with the box empty, drops it. */
export function takePw(flowId: string, v: Record<string, unknown>) {
  if (typeof v.pw === 'string' && v.pw) sessionPasswords.set(flowId, v.pw);
  else if (v._forget) sessionPasswords.delete(flowId);
}

export interface StepDef {
  id: string; label: string; summary: (p: Params) => string;
  fields: (p: Params) => Field[]; defaults: Params;
  /** One file in, one file out. `merge` is the exception: it is handled by the runner. */
  run?: (bytes: Uint8Array, p: Params, c: StepCtx) => Promise<Uint8Array>;
}
export type Params = Record<string, string | number | boolean>;

/** An error as the person reads it, not the library's own words for programmers. */
export function plainWhy(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  /* (PDFium's own words for a file it could not open: code 4 is the password, 3 not a PDF it can read) */
  const pdfium = /"code":(\d+),"message":"FPDF_Load/.exec(m)?.[1];
  if (pdfium === '4' || /is encrypted|encrypted document/i.test(m)) return t('needs a password: remove it in PDFBrick first');
  if (pdfium === '3' || /No PDF header|Failed to parse|Invalid PDF|Expected instance of PDF|Pages? tree|missing catalog|FormatErrorCode|invalid zip|unexpected EOF|invalid (block|length|distance)/i.test(m)) return t('the file is damaged, or not what its name says');
  if (/Invalid array length|Array buffer allocation|out of memory|Invalid typed array length/i.test(m)) return t('too large for the memory of this PC');
  if (e instanceof TypeError || e instanceof RangeError || /Cannot read prop|is not a function|undefined/i.test(m)) return t('something in the file PDFBrick did not expect ({detail})', { detail: m.slice(0, 200) });
  return m;
}
/** Why a step stopped: a file that needs a password says so and what to do. */
export function stepWhy(e: unknown, label: string): string {
  const m = plainWhy(e);
  if (m === t('needs a password: remove it in PDFBrick first') || (/needs a password|password is (wrong|incorrect)/i.test(m) && !/Add password step/.test(m))) return t('needs a password to open: open it in PDFBrick, remove the password, then run the workflow again');
  return t('stopped at "{step}": {why}', { step: label, why: m });
}
/** A file's name with why it stopped: "two.pdf needs a password…", "two.pdf: stopped at…". */
export const said = (name: string, why: string) => (why === t('needs a password to open: open it in PDFBrick, remove the password, then run the workflow again')
  ? t('{name} needs a password to open: open it in PDFBrick, remove the password, then run the workflow again', { name }) : t('{name}: {why}', { name, why }));
/** The merged file's name as a file can have it (as the command line tidies names): "Q3/Q4 report" gives
 *  "Q3 - Q4 report", so a watched folder does not refuse every result. */
export const mergeName = (p: Params) => String(p.name || 'Combined').replace(/[\x00-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, '').replace(/\s*[\\/:*?"<>|]+\s*/g, ' - ').replace(/^[\s.-]+/, '').replace(/[\s.]+$/, '').trim().slice(0, 120) || 'Combined';

/** Make searchable: the pages read (a scan on its side too), and those that read badly said in the log. */
async function searchable(b: Uint8Array, p: Params, c: StepCtx): Promise<Uint8Array> {
  const found = await recognise(c.renderer, b, langOf(p), null, true, (_i, k, n) => { c.check?.(); c.log(t('{name}: reading page {page} of {count}', { name: c.name, page: k + 1, count: n })); }, 30, undefined, true), badly = poorly(found);
  if (badly) c.log(t('{name}: {why}', { name: c.name, why: badly }));
  return addTextLayer(b, found);
}

let redacting = 0;
const linesOf = (v: unknown) => [...new Set(String(v ?? '').split(/\r?\n/).map(x => x.trim()).filter(Boolean))];

export const STEPS: StepDef[] = [
  { id: 'ocr', label: 'Make searchable (OCR)', defaults: { lang: 'eng' }, summary: p => t('Read text ({lang})', { lang: langName(langOf(p)) }),
    fields: p => langFields([p.lang, p.lang2].filter(Boolean).join('+') || 'eng'),
    run: (b, p, c) => searchable(b, p, c) },
  { id: 'rotate', label: 'Rotate pages', defaults: { by: 90, which: 'all' }, summary: p => (p.which === 'landscape' ? t('Turn landscape pages {deg}°', { deg: String(p.by) }) : p.which === 'portrait' ? t('Turn portrait pages {deg}°', { deg: String(p.by) }) : t('Turn all pages {deg}°', { deg: String(p.by) })),
    fields: p => [{ k: 'select', id: 'by', label: 'Turn by', value: String(p.by), options: turns() }, { k: 'select', id: 'which', label: 'Pages', value: String(p.which), options: [['all', 'All pages'], ['landscape', 'Only landscape pages'], ['portrait', 'Only portrait pages']] }],
    run: async (b, p) => { const d = await PDFDocument.load(b, { updateMetadata: false }); for (const pg of d.getPages()) { const { width, height } = visibleBox(pg), land = (pg.getRotation().angle % 180 ? height > width : width > height); if (p.which === 'all' || (p.which === 'landscape') === land) pg.setRotation(degrees((pg.getRotation().angle + Number(p.by)) % 360)); } return d.save(); } },
  { id: 'watermark', label: 'Watermark', defaults: { text: 'CONFIDENTIAL', size: 60, color: '#E5484D', opacity: 25, layout: 'diagonal', kind: 'text' }, summary: p => t('Watermark “{text}”', { text: String(p.text) }),
    fields: p => [{ k: 'text', id: 'text', label: 'Text', value: String(p.text) }, { k: 'number', id: 'size', label: 'Size', value: Number(p.size), min: 6, max: 300, unit: 'pt' }, { k: 'color', id: 'color', label: 'Colour', value: String(p.color) }, { k: 'range', id: 'opacity', label: 'Opacity', value: Number(p.opacity), min: 5, max: 100, unit: '%' }, { k: 'select', id: 'layout', label: 'Placement', value: String(p.layout), options: watermarkPlaces() }],
    run: (b, p) => applyWatermark(b, { ...p, kind: 'text' }, null) },
  { id: 'numbers', label: 'Page numbers', defaults: { fmt: 'Page {n} of {total}', pos: 'bc', start: 1, size: 10, margin: 28, color: '#16181D' }, summary: p => t('Number pages “{format}”', { format: String(p.fmt) }),
    fields: p => [{ k: 'text', id: 'fmt', label: 'Format ({n}, {total})', value: String(p.fmt) }, { k: 'select', id: 'pos', label: 'Position', value: String(p.pos), options: positions() }, { k: 'number', id: 'start', label: 'First number', value: Number(p.start), min: 0, step: 1 }, { k: 'number', id: 'size', label: 'Size', value: Number(p.size), min: 5, max: 72, unit: 'pt' }],
    run: (b, p) => applyPageNumbers(b, p, null, String(p.fmt)) },
  { id: 'metadata', label: 'Set properties', defaults: { title: '{name}', author: '', subject: '' }, summary: p => (p.title && p.author && !p.subject ? t('Title “{title}”, author “{author}”', { title: String(p.title), author: String(p.author) }) : [p.title ? t('Title “{title}”', { title: String(p.title) }) : '', p.author ? t('Author “{author}”', { author: String(p.author) }) : '', p.subject ? t('Subject “{subject}”', { subject: String(p.subject) }) : ''].filter(Boolean).join(', ') || t('Nothing set')),
    fields: p => [{ k: 'text', id: 'title', label: 'Title ({name} = file name)', value: String(p.title) }, { k: 'text', id: 'author', label: 'Author', value: String(p.author) }, { k: 'text', id: 'subject', label: 'Subject', value: String(p.subject) }],
    run: async (b, p, c) => { const d = await PDFDocument.load(b, { updateMetadata: false }); const base = c.name.replace(/\.pdf$/i, ''), f = (s: unknown) => String(s).replace(/\{name\}/g, () => base); /* (a function: a $ in a file name is kept as it is) */ /* (an empty one is left as the file has it) */ if (p.title) d.setTitle(f(p.title)); if (p.author) d.setAuthor(f(p.author)); if (p.subject) d.setSubject(f(p.subject)); d.setModificationDate(new Date()); return d.save(); } },
  { id: 'compress', label: 'Compress', defaults: { level: 'medium' }, summary: p => t('Compress ({level})', { level: p.level === 'low' ? t('low') : p.level === 'high' ? t('high') : p.level === 'medium' ? t('medium') : String(p.level) }),
    fields: p => [{ k: 'select', id: 'level', label: 'How much', value: String(p.level), options: levels() }],
    run: async (b, p) => { const r = await compress(b, String(p.level)); return r.out.length < b.length ? r.out : b; } },
  { id: 'secure', label: 'Secure Export clean-up', defaults: { ...CLEAN_DEFAULTS }, summary: p => t('Clean for sharing ({n} kinds removed)', { n: Object.entries(p).filter(([, v]) => v === true).length }),
    fields: p => Object.entries({ metadata: t('Properties and metadata'), scripts: t('Scripts and actions'), attachments: t('Attached files'), layers: t('Hidden layers'), hiddenText: t('Invisible text'), comments: t('Comments'), forms: t('Form fields (what is filled in stays on the page)'), bookmarks: t('Bookmarks and alternate text'), pdfbrick: t('PDFBrick editing data') }).map(([id, label]) => ({ k: 'check' as const, id, label, value: !!p[id] })),
    run: async (b, p, c) => { const r = await secureClean(b, { ...CLEAN_DEFAULTS, ...p } as never, async x => { const f = await (await import('../core/pages-more')).flattenForms(x); f.left.forEach(n => c.log(`${c.name}: ${t('The answer in {name}: no font here has all its letters, so it could not be drawn on the page.', { name: n })}`)); return f.bytes; }); r.left.forEach(x => c.log(t('{name}: still in the copy: {what}', { name: c.name, what: x }))); return r.out; } },
  { id: 'pdfa', label: 'PDF/A for archiving', defaults: {}, summary: () => t('Make a PDF/A-2b copy'), fields: () => [{ k: 'note', text: 'Adds the colour profile and archive metadata.' }],
    run: async (b, _p, c) => { const r = await makePdfa(b, c.name.replace(/\.pdf$/i, '')); r.problems.forEach(x => c.log(t('{name}: PDF/A note: {note}', { name: c.name, note: x }))); return r.out; } },
  { id: 'protect', label: 'Add password', defaults: { print: true, copy: true, edit: true }, summary: p => { const no = [p.print === false ? t('no printing') : '', p.copy === false ? t('no copying') : '', p.edit === false ? t('no changes') : ''].filter(Boolean); return no.length ? t('Password protect: {limits}', { limits: no.join(', ') }) : t('Password protect'); },
    fields: p => [{ k: 'text', id: 'pw', label: 'Password to open', value: '', password: true }, { k: 'check', id: 'print', label: 'Allow printing', value: !!p.print }, { k: 'check', id: 'copy', label: 'Allow copying', value: !!p.copy }, { k: 'check', id: 'edit', label: 'Allow changes (editing, comments, forms, pages)', value: p.edit !== false }, { k: 'note', text: 'The password is kept only until PDFBrick closes, never saved with the workflow. After a restart you are asked for it again.' }],
    run: async (b, p, c) => {
      if (c.flowId === 'file') throw new Error(t('the Add password step cannot run from a workflow file: its password is never saved. Run this workflow in Workflow Studio'));
      const pw = (c.flowId && sessionPasswords.get(c.flowId)) || '';
      if (!pw) throw new Error(t('the Add password step needs its password: run this workflow by hand once since PDFBrick started, and type it'));
      p = { ...p, pw };
      /* (a flow kept from before 1.3 has no word on changes: they were allowed) */
      const edit = p.edit !== false, flags = P.ExtractForAccessibility | (p.print ? P.Print | P.PrintHighQuality : 0) | (p.copy ? P.CopyContents : 0) | (edit ? P.ModifyContents | P.ModifyAnnotations | P.FillForms | P.AssembleDocument : 0);
      /* opening with the owner password lifts every limit, so with a limit it is a random one nobody knows, as in the tool */
      const owner = p.print && p.copy && edit ? String(p.pw) : [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('');
      return c.renderer.withDoc(b, async (e, d) => { await e.setDocumentEncryption(d, String(p.pw), owner, flags).toPromise(); return new Uint8Array(await e.saveAsCopy(d).toPromise()); });
    } },
  /* (certificates are public: they are saved with the workflow, and in a workflow file) */
  { id: 'cert-lock', label: 'Lock for certificates', defaults: { certs: '', print: true, copy: true, edit: false }, summary: p => { const n = String(p.certs || '').split(' ').filter(Boolean).length; return n ? tn(n, 'Lock for {n} certificate', 'Lock for {n} certificates') : t('Lock for certificates: choose them first'); },
    fields: p => { const n = String(p.certs || '').split(' ').filter(Boolean).length; return [{ k: 'files', id: 'certs', label: 'Certificates of the people who may open it', value: String(p.certs || ''), accept: '.cer,.crt,.pem,.der,.p7b,.p7c', many: true, shown: n ? t('{n} chosen', { n }) : '' }, { k: 'check', id: 'print', label: 'Allow printing', value: !!p.print }, { k: 'check', id: 'copy', label: 'Allow copying', value: !!p.copy }, { k: 'check', id: 'edit', label: 'Allow changes (editing, comments, forms, pages)', value: !!p.edit }, { k: 'note', text: 'Only these people can open the copy, each with their own certificate. Choose your own certificate too if you want to open it.' }]; },
    run: async (b, p) => {
      let certs: Uint8Array[] = []; try { certs = fromText(String(p.certs || '')); } catch { /* not what this step saved: none */ }
      if (!certs.length) throw new Error(t('choose the certificates in the settings of this step first'));
      const { lockForCertificates, recipientOf } = await import('../secure/cert-lock');
      certs.forEach(c => recipientOf(c));
      const flags = P.ExtractForAccessibility | (p.print ? P.Print | P.PrintHighQuality : 0) | (p.copy ? P.CopyContents : 0) | (p.edit ? P.ModifyContents | P.ModifyAnnotations | P.FillForms | P.AssembleDocument : 0);
      return lockForCertificates(b, certs, p.print && p.copy && p.edit ? -1 : flags);
    } },
  { id: 'sign-cert', label: 'Sign with certificate', defaults: { reason: '', location: '', show: 'bottom-right' }, summary: () => t('Sign with your certificate'),
    fields: p => [{ k: 'text', id: 'reason', label: 'Reason (optional)', value: String(p.reason) }, { k: 'text', id: 'location', label: 'Place (optional)', value: String(p.location) }, { k: 'select', id: 'show', label: 'Show it on the page', value: String(p.show), options: signPlaces() }],
    run: async (b, p, c) => {
      const s = c.flowId ? sessionSigners.get(c.flowId) : undefined;
      if (!s) throw new Error(t('the Sign with certificate step needs your certificate: run this workflow by hand once since PDFBrick started, and choose it'));
      const [{ readIdentity }, { signPdf }] = await Promise.all([import('../secure/certs'), import('../secure/sign-pdf')]), who = readIdentity(s.p12, s.pass), now = new Date(), day = (d: Date) => d.toLocaleDateString(currentLang());
      if (now < who.info.notBefore || now > who.info.notAfter) throw new Error(t('the certificate for {who} is valid {from} to {to}, not today', { who: who.info.subject, from: day(who.info.notBefore), to: day(who.info.notAfter) }));
      return signPdf(b, who, { reason: String(p.reason).trim(), location: String(p.location).trim(), visible: p.show as 'none', when: now });
    } },
  { id: 'redact', label: 'Redact', defaults: { words: '', pattern: '', strongest: false, attachments: false, unread: false }, summary: p => { const n = linesOf(p.words).length; return n ? tn(n, 'Take out {n} text for good', 'Take out {n} texts for good') : p.pattern ? t('Take out details for good') : t('Redact: say what to take out first'); },
    fields: p => [{ k: 'area', id: 'words', label: 'Words to remove, one on each line', value: String(p.words), rows: 4, raw: false }, { k: 'select', id: 'pattern', label: 'What to find', value: String(p.pattern), options: PATTERNS.map(([k, l]) => [k, l]) }, { k: 'check', id: 'strongest', label: 'Strongest (marked pages become pictures)', value: !!p.strongest }, { k: 'check', id: 'attachments', label: 'Remove attached files too', value: !!p.attachments }, { k: 'check', id: 'unread', label: 'Go on when a page could not be read (a scan)', value: !!p.unread }, { k: 'note', text: 'The words are saved with the workflow. A file that cannot be redacted in full is not done.' }],
    run: async (b, p, c) => {
      const words = linesOf(p.words), pat = String(p.pattern);
      if (!words.length && !pat) throw new Error(t('say what to take out in the settings of this step first'));
      const { redactWords } = await import('../tools/protect/redact-run'), pageCount = (await PDFDocument.load(b, { updateMetadata: false })).getPageCount();
      const key = `redact-step-${++redacting}`;
      const r = await redactWords(c.renderer, key, { id: 1, bytes: b, pageCount }, words, pat, { strongest: !!p.strongest, attachments: !!p.attachments }, async () => !!p.unread);
      if (!r) throw new Error(t('a page could not be read as text, so the words may be there unseen: add Make searchable (OCR) above, or allow it in the settings of this step'));
      if (r.out) { r.notes.forEach(([x]) => c.log(t('{name}: {why}', { name: c.name, why: x }))); return r.out; }
      if (r.nothing) { c.log(t('{name}: {why}', { name: c.name, why: r.why! })); return b; }
      throw new Error(r.why);
    } },
  // ---- more of the toolbox, each with its settings kept in the workflow
  { id: 'stamp', label: 'Stamp', defaults: { word: 'Approved', spot: 'tr', sub: '', all: false }, summary: p => (p.all ? t('Stamp “{word}” on every page', { word: String(p.word) }) : t('Stamp “{word}” on the first page', { word: String(p.word) })),
    fields: p => [{ k: 'select', id: 'word', label: 'Stamp', value: String(p.word), options: ['Approved', 'Paid', 'Received', 'Draft', 'Copy', 'Confidential', 'Rejected', 'Void'].map(w => [w, w]) }, { k: 'select', id: 'spot', label: 'Where', value: String(p.spot), options: [['tr', 'Top right'], ['tl', 'Top left'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['c', 'Centre']] }, { k: 'text', id: 'sub', label: 'Line under it ({date} = today)', value: String(p.sub) }, { k: 'check', id: 'all', label: 'On every page', value: !!p.all }],
    run: async (b, p) => {
      const { stamp, STAMPS } = await import('../core/pages-tools');
      const n = (await PDFDocument.load(b, { updateMetadata: false })).getPageCount();
      const sub = String(p.sub || '').replace(/\{date\}/g, () => new Date().toLocaleDateString(currentLang()));
      return stamp(b, { word: String(p.word), color: STAMPS[String(p.word)] ?? '#5B6270', pages: p.all ? [...Array(n).keys()] : [0], spot: String(p.spot) as 'tr', ...(sub ? { sub } : {}) });
    } },
  { id: 'flatten', label: 'Flatten form fields', defaults: {}, summary: () => t('Fix filled-in fields into the pages'), fields: () => [{ k: 'note', text: 'Filled values stay visible but can no longer be changed.' }],
    run: async b => (await (await import('../core/pages-more')).flattenForms(b)).bytes },
  { id: 'nocomments', label: 'Remove comments', defaults: { links: true }, summary: p => (p.links ? t('Remove comments and markup, keep links') : t('Remove comments and markup')), fields: p => [{ k: 'check', id: 'links', label: 'Keep links', value: !!p.links }],
    run: async (b, p) => (await (await import('../core/pages-more')).removeAnnotations(b, !!p.links)).bytes },
  { id: 'paper', label: 'Fit to paper size', defaults: { paper: 'a4', margin: 0 }, summary: p => t('Fit every page to {paper}', { paper: String(p.paper).toUpperCase() }),
    fields: p => [{ k: 'select', id: 'paper', label: 'Paper', value: String(p.paper), options: paperSizes() }, { k: 'number', id: 'margin', label: 'Margin', value: Number(p.margin), min: 0, max: 72, unit: 'pt' }],
    run: async (b, p) => (await import('../core/pages-more')).scaleTo(b, String(p.paper), Number(p.margin) || 0) },
  { id: 'blank', label: 'Add blank pages', defaults: { where: 'end' }, summary: p => (p.where === 'start' ? t('Add a blank page at the start') : p.where === 'end' ? t('Add a blank page at the end') : t('Add a blank page after each page')),
    fields: p => [{ k: 'select', id: 'where', label: 'Where', value: String(p.where), options: blankPlaces() }],
    run: async (b, p) => (await import('../core/pages-more')).addBlank(b, String(p.where) as 'end') },
  { id: 'booklet', label: 'Booklet', defaults: { paper: 'a4' }, summary: p => t('Booklet on {paper} (fold in half)', { paper: String(p.paper).toUpperCase() }),
    fields: p => [{ k: 'select', id: 'paper', label: 'Paper', value: String(p.paper), options: bookletPapers() }],
    run: async (b, p) => (await import('../core/pages-more')).booklet(b, String(p.paper)) },
  { id: 'reverse', label: 'Reverse page order', defaults: {}, summary: () => t('Last page first'), fields: () => [],
    run: async b => { const { reverse } = await import('../core/ops'); return reverse((await PDFDocument.load(b, { updateMetadata: false })).getPageCount()).run(b); } },
  { id: 'dark', label: 'Dark reading copy', defaults: {}, summary: () => t('Light text on dark pages'), fields: () => [{ k: 'note', text: 'Photos come out as negatives.' }],
    run: async b => (await import('../core/pages-tools')).darkCopy(b) },
  { id: 'pages', label: 'Keep pages', defaults: { which: '1' }, summary: p => t('Keep pages {pages}', { pages: String(p.which) }),
    fields: p => [{ k: 'text', id: 'which', label: 'Pages (1-3, 5, last)', value: String(p.which) }],
    run: async (b, p) => {
      const d = await PDFDocument.load(b, { updateMetadata: false }), n = d.getPageCount(), keep = pageList(String(p.which), n);
      if (!keep.length) throw new Error(t('none of the pages “{pages}” is in this file ({n} pages)', { pages: String(p.which), n }));
      /* as Extract pages does it: the form fields, bookmarks and page labels of these pages stay, the others' go */
      return (await import('../core/ops')).extractFrom(d, keep);
    } },
  { id: 'merge', label: 'Merge all into one file', defaults: { name: 'Combined', marks: true }, summary: p => (p.marks ? t('Merge into “{name}.pdf”, a bookmark per file', { name: String(p.name) }) : t('Merge into “{name}.pdf”', { name: String(p.name) })), fields: p => [{ k: 'text', id: 'name', label: 'File name', value: String(p.name) }, { k: 'check', id: 'marks', label: 'A bookmark for each file', value: !!p.marks }] },
];

/** One brick in a workflow: a step with its settings, and (bricks engine) what it works on. A folded brick is a step
 *  with `module` and the exact `version` it was built with. */
export interface WorkStep {
  step: string; params: Params;
  only?: import('../bricks/types').Kind[]; first?: number; required?: boolean; mustPass?: boolean;
  module?: string; version?: string;
}
/** "1-3, 5, last" as page indexes (0-based, in order, each once) within a file of n pages. */
export function pageList(spec: string, n: number): number[] {
  const out: number[] = [], seen = new Set<number>();
  const num = (x: string) => (/^last$/i.test(x.trim()) ? n : Number(x.trim()));
  for (const part of spec.split(/[,;]/)) {
    if (!part.trim()) continue;
    const [a, b, more] = part.split(/[-\u2013]/), from = num(a), to = b === undefined ? from : num(b);
    if (!a.trim() || b?.trim() === '' || more !== undefined || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1) throw new Error(t('“{part}” is not a page or a range of pages: write them as 1-3, 5, last', { part: part.trim() }));
    /* a range written backwards (5-2) gives its pages backwards */
    for (let step = from <= to ? 1 : -1, k = step > 0 ? from : Math.min(n, from); step > 0 ? k <= Math.min(n, to) : k >= to; k += step) if (k <= n && !seen.has(k)) { seen.add(k); out.push(k - 1); }
  }
  return out;
}

export interface Workflow { id: string; name: string; steps: WorkStep[]; /** if any file fails, nothing is written */ allOrNothing?: boolean;
  /** made by the agent: what was asked, and the flow it proposed (what the person changed after teaches it) */ asked?: string; proposed?: WorkStep[] }

/** The ready-made workflows, named in the language chosen when they are offered (the name is then the person's own). */
export const examples = (): Workflow[] => [
  { id: 'ex-share', name: t('Share safely'), steps: [{ step: 'topdf', params: {} }, { step: 'secure', params: { ...CLEAN_DEFAULTS } }, { step: 'compress', params: { level: 'medium' } }] },
  { id: 'ex-archive', name: t('Archive scans'), steps: [{ step: 'topdf', params: {} }, { step: 'ocr', params: { lang: 'eng' } }, { step: 'compress', params: { level: 'low' } }, { step: 'pdfa', params: {} }] },
  { id: 'ex-bookmarks', name: t('Merge with bookmarks'), steps: [{ step: 'merge', params: { name: 'Combined', marks: true } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults } }] },
  { id: 'ex-configs', name: t('Configs into one PDF'), steps: [{ step: 'merge', params: { name: 'Configs', marks: true } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults, fmt: '{n} / {total}' } }] },
  { id: 'ex-photos', name: t('Photos into one small PDF'), steps: [{ step: 'merge', params: { name: 'Photos', marks: false } }, { step: 'compress', params: { level: 'high' } }] },
  { id: 'ex-confidential', name: t('Stamp confidential'), steps: [{ step: 'topdf', params: {} }, { step: 'watermark', params: { ...STEPS.find(s => s.id === 'watermark')!.defaults } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults } }] },
  // Adeeb's four (plan, step 1), with the bricks there are today; classify, find personal data and notify come later
  { id: 'ex-scans', name: t('Incoming scans to archive'), steps: [{ step: 'topdf', params: {} }, { step: 'ocr', params: { lang: 'eng' } }, { step: 'compress', params: { level: 'low' } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults } }] },
  { id: 'ex-contracts', name: t('Contracts: a clean copy for legal'), steps: [{ step: 'topdf', params: {} }, { step: 'secure', params: { ...CLEAN_DEFAULTS } }, { step: 'watermark', params: { ...STEPS.find(s => s.id === 'watermark')!.defaults } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults } }] },
  { id: 'ex-invoices', name: t('Invoices: first pages, properties, smaller'), steps: [{ step: 'topdf', params: {} }, { step: 'pages', params: { which: '1-2' } }, { step: 'metadata', params: { title: '{name}', author: '', subject: 'Invoice' } }, { step: 'compress', params: { level: 'medium' } }] },
  { id: 'ex-bulk', name: t('Bulk: one PDF, watermarked, with a password'), steps: [{ step: 'combine', params: { into: 'pdf', name: 'Bundle', order: 'name', marks: true, shrink: true, keep: false } }, { step: 'watermark', params: { ...STEPS.find(s => s.id === 'watermark')!.defaults } }, { step: 'protect', params: { print: true, copy: true } }] },
  { id: 'ex-webpage', name: t('Any files into one web page'), steps: [{ step: 'combine', params: { into: 'web', name: 'Report', order: 'kind', marks: false, shrink: true, keep: false } }] },
];
