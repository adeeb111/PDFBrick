// PDF Detective: what is inside a PDF besides what you see. Everything is read, nothing is run.
import { onLinux } from '../core/system';
import { visibleBox } from '../core/page-size';
import { infoDate } from '../core/info-date';
import { ART_KEYS } from '../draw/pdf';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, PDFNumber, PDFRef, PDFString, PDFHexString } from 'pdf-lib';
import type { Renderer } from '../engine/pdfium';
import { scanPage } from '../core/content';
import { decodeCapped } from './stream';
import { hasFontFile } from './font-doctor';
import { everyDict, hiddenLayers } from '../secure/clean';
import { t, tn, currentLang } from '../i18n/i18n';

export type Level = 'ok' | 'note' | 'warn';
export interface Finding { level: Level; title: string; detail: string }
export interface Section { id: string; title: string; findings: Finding[]; rows?: string[][]; columns?: string[] }

const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

const MEDIA_ANNOTS = new Set(['/Sound', '/Movie', '/Screen', '/RichMedia', '/3D']);
const MEDIA_ACTIONS = new Set(['/Sound', '/Movie', '/Rendition', '/RichMediaExecute', '/GoTo3DView']);

/** The JavaScript actions in a file, each counted once: every action dictionary with /S /JavaScript or a /JS entry,
 *  whether it is an object of its own or written inside another (a link's action, an "additional actions" entry, the
 *  document-level scripts in the name tree). */
export function countScripts(doc: PDFDocument): number { return countActions(doc).js; }

/** The text of a string entry (a /URI written as plain or hex text, in PDFDocEncoding or UTF-16). */
const textOf = (o: unknown) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '');

/** Every action in the file, each counted once, inline ones too (a link's /A is usually written inside the link, not
 *  as an object of its own): scripts (a javascript:, vbscript: or data: web link runs code too), actions that open
 *  files or programs, links to files on this PC or another computer, actions that open other PDFs or load data from
 *  a file, web links and form sends; and media: sounds, movies and other media in comments of their own, and
 *  actions that play them (one counted per comment, with the actions inside it). */
export function countActions(doc: PDFDocument): { js: number; launch: number; uri: number; submit: number; fileLink: number; remote: number; media: number } {
  const seen = new Set<PDFDict>(), n = { js: 0, launch: 0, uri: 0, submit: 0, fileLink: 0, remote: 0, media: 0 };
  const mediaAnnots: PDFDict[] = [], mediaActions = new Set<PDFDict>();
  const visit = (o: unknown) => {
    if (o instanceof PDFArray) { for (let i = 0; i < o.size(); i++) visit(o.get(i)); return; }
    /* a 3D model's stream carries its script in its own dictionary */
    if (o instanceof PDFRawStream) { visit(o.dict); return; }
    if (!(o instanceof PDFDict) || seen.has(o)) return;
    seen.add(o);
    const s = o.get(PDFName.of('S'))?.toString();
    if (MEDIA_ANNOTS.has(o.get(PDFName.of('Subtype'))?.toString() ?? '')) mediaAnnots.push(o);
    if (MEDIA_ACTIONS.has(s ?? '')) mediaActions.add(o);
    if (s === '/JavaScript' || o.get(PDFName.of('JS')) || o.get(PDFName.of('OnInstantiate'))) n.js++;
    else if (s === '/Launch') n.launch++;
    else if (s === '/URI') {
      /* spaces and control characters before the scheme, and tabs and line breaks inside it, are ignored by browsers,
         so they are here too */
      const u = textOf(o.lookup(PDFName.of('URI'))).replace(/^[\s\x00-\x1f]+/, '').replace(/[\t\r\n]+/g, '').toLowerCase();
      if (/^(javascript|vbscript|data):/.test(u)) n.js++;
      else if (/^file:/.test(u) || /^[\\/]{2}/.test(u)) n.fileLink++;
      else n.uri++;
    }
    else if (s === '/GoToR' || s === '/GoToE' || s === '/ImportData') n.remote++;
    else if (s === '/SubmitForm') n.submit++;
    for (const [, v] of o.entries()) visit(v);
  };
  for (const [, o] of doc.context.enumerateIndirectObjects()) visit(o);
  // a media comment and the actions it plays itself with are one piece of media
  const own = (a: unknown, depth: number) => {
    const d = a instanceof PDFRef ? doc.context.lookup(a) : a;
    if (depth > 20) return;
    if (d instanceof PDFArray) { for (const x of d.asArray()) own(x, depth + 1); return; }
    if (!(d instanceof PDFDict)) return;
    mediaActions.delete(d);
    own(d.get(PDFName.of('Next')), depth + 1);
  };
  for (const m of mediaAnnots) {
    own(m.get(PDFName.of('A')), 0);
    const aa = m.lookup(PDFName.of('AA'));
    if (aa instanceof PDFDict) for (const [, v] of aa.entries()) own(v, 0);
  }
  n.media = mediaAnnots.length + mediaActions.size;
  return n;
}
const fmtDate = (d?: Date) => (d ? d.toLocaleString(currentLang()) : t('not recorded'));

/** A PDF name as it reads: its #xx escapes decoded ("Arial#20Bold" is "Arial Bold"; pdf-lib decodes only upper-case
 *  ones) and its bytes read as UTF-8 when they are, as a Japanese font's name is. */
function nameText(n: PDFName): string {
  const s = n.decodeText().replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  if (!/[\u0080-\u00ff]/.test(s)) return s;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, ch => ch.charCodeAt(0) & 0xff)); } catch { return s; }
}

/** A page's width as shown (its crop box, turned): the space scanPage measures pictures in. */
export const shownWidth = (p: import('pdf-lib').PDFPage) => { const b = visibleBox(p); return p.getRotation().angle % 180 ? b.height : b.width; };
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export async function investigate(bytes: Uint8Array, r: Renderer): Promise<Section[]> {
  const raw = latin1(bytes);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const ctx = doc.context, out: Section[] = [];

  // ---- overview
  // the catalog's /Version overrides the header when it is later (PDF 2.0, 7.2.2): an update to a newer version is
  // written that way, as the header cannot be changed by an appended save
  const header = /%PDF-(\d\.\d)/.exec(raw.slice(0, 1024))?.[1];
  const catalogVersion = /^\/?(\d\.\d)$/.exec(doc.catalog.get(PDFName.of('Version'))?.toString() ?? '')?.[1];
  const version = [header, catalogVersion].filter((v): v is string => !!v).sort((a, b) => Number(b) - Number(a))[0] ?? '?';
  const created = infoDate(doc, 'CreationDate'), modified = infoDate(doc, 'ModDate');
  const ov: Finding[] = [
    { level: 'ok', title: tn(doc.getPageCount(), '{n} page · {size} · PDF {version}', '{n} pages · {size} · PDF {version}', { size: kb(bytes.length), version }), detail: [doc.getTitle() && t('Title: {title}', { title: doc.getTitle()! }), doc.getAuthor() && t('Author: {author}', { author: doc.getAuthor()! })].filter(Boolean).join(' · ') || t('No title or author recorded.') },
    { level: 'ok', title: t('Made with'), detail: [doc.getCreator() && t('Creator: {creator}', { creator: doc.getCreator()! }), doc.getProducer() && t('Producer: {producer}', { producer: doc.getProducer()! })].filter(Boolean).join(' · ') || t('Not recorded.') },
    { level: created && modified && modified.getTime() - created.getTime() > 86400000 ? 'note' : 'ok', title: t('Dates'), detail: `${t('Created {created} · Last changed {modified}', { created: fmtDate(created), modified: fmtDate(modified) })}${created && modified && modified < created ? ` · ${t('The change date is before the creation date, which tools normally never write.')}` : ''}` },
  ];
  const xmp = doc.catalog.lookup(PDFName.of('Metadata'));
  if (xmp instanceof PDFRawStream) {
    /* (most makers pack it: it is read unpacked, as Preflight reads it) */
    let x = '';
    try { x = new TextDecoder().decode(decodeCapped(xmp, 32 << 20).bytes); } catch { /* not readable */ }
    const xmpProducer = /<pdf:Producer>([^<]*)</.exec(x)?.[1], xmpTool = /<xmp:CreatorTool>([^<]*)</.exec(x)?.[1];
    if (xmpProducer && doc.getProducer() && xmpProducer.trim() !== doc.getProducer()?.trim()) ov.push({ level: 'note', title: t('Two different producers recorded'), detail: t('Document info says "{info}", the XMP metadata says "{xmp}". The file was probably changed by another program after it was made.', { info: doc.getProducer()!, xmp: xmpProducer }) });
    if (xmpTool) ov.push({ level: 'ok', title: t('XMP creator tool'), detail: xmpTool });
    const hist = [...x.matchAll(/<stEvt:softwareAgent>([^<]*)</g)].map(m => m[1]);
    if (hist.length) ov.push({ level: 'note', title: tn(hist.length, 'Edit history in metadata ({n} step)', 'Edit history in metadata ({n} steps)'), detail: [...new Set(hist)].join(' → ') });
  }
  out.push({ id: 'overview', title: t('Overview'), findings: ov });

  // ---- revisions (incremental saves)
  // a save ends with startxref, its offset and %%EOF: counted together, so %%EOF inside a stream is not a save
  // a linearized ("fast web view") file has one more: its first-page section ends like a save but is part of the
  // first one
  /* (counted as Time Machine lists them) */
  let eofs = 1, followed = true;
  try { eofs = (await import('./structure-scan')).scanFile(bytes).versions.length + 1; } catch { followed = false; }
  const rev: Finding[] = [!followed ? { level: 'note', title: t('How often it was saved is not known'), detail: t('The file could not be read through, so there may be earlier versions in it.') } : { level: eofs > 1 ? 'note' : 'ok', title: eofs > 1 ? tn(eofs - 1, 'Changed {n} time after it was first saved', 'Changed {n} times after it was first saved') : t('Saved once'), detail: eofs > 1 ? t('Each save added changes after the original. Earlier versions are still inside the file and can be recovered.') : t('No later changes were appended to the file.') }];
  // each signature checked here, offline: unchanged since signing, whose certificate, who issued it
  const { checkSignatures } = await import('../secure/sign-pdf');
  const { judge } = await import('../secure/sig-words');
  for (const [i, s] of (await checkSignatures(bytes).catch(() => [])).entries()) {
    const j = judge(s);
    rev.push({ level: j.verdict === 'ok' ? 'ok' : 'warn', title: s.signer ? t('Signature {n}: {result}, signed by {signer}', { n: i + 1, result: j.result, signer: s.signer.subject }) : t('Signature {n}: {result}', { n: i + 1, result: j.result }), detail: `${j.meaning.replace(/\n/g, '. ')}. ${t('Intact does not mean trusted: make sure you know who issued the certificate.')}` });
  }
  out.push({ id: 'revisions', title: t('Versions and signatures'), findings: rev });

  // ---- active content
  const act: Finding[] = [];
  let js = 0, launch = 0, uri = 0, submit = 0, openAction = !!doc.catalog.get(PDFName.of('OpenAction')), aa = !!doc.catalog.get(PDFName.of('AA'));
  let fields = 0, xfa = false;
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    if (!(o instanceof PDFDict)) continue;
    if (o.get(PDFName.of('FT'))) fields++;
  }
  const acro = doc.catalog.lookup(PDFName.of('AcroForm'));
  if (acro instanceof PDFDict && acro.get(PDFName.of('XFA'))) xfa = true;
  // each script counted once, from the file's own objects; the reader's list of document scripts counts only when
  // those objects could not be read for them (the two lists overlap, so they are not added or compared)
  let fileLink = 0, remote = 0, media = 0;
  ({ js, launch, uri, submit, fileLink, remote, media } = countActions(doc));
  // the reader opens the file once for both questions: opening it is the slow part (seconds for a file that lists a
  // page 300,000 times)
  const fromReader = await r.withDoc(bytes, async (e, d) => ({
    scripts: js ? [] : await e.getDocumentJavaScriptActions(d).toPromise().catch(() => []),
    attachments: await e.getAttachments(d).toPromise().catch(() => []),
    opened: true,
  })).catch(() => ({ scripts: [], attachments: [], opened: false }));
  if (!js) js = fromReader.scripts.length;
  // an XFA form carries its own scripts, in its XML
  let unread = false;
  if (xfa && acro instanceof PDFDict) {
    const x = acro.lookup(PDFName.of('XFA')), parts = x instanceof PDFArray ? x.asArray().map(p => (p instanceof PDFRef ? ctx.lookup(p) : p)) : [x];
    for (const p of parts) if (p instanceof PDFRawStream) { try { js += (new TextDecoder('latin1').decode(decodeCapped(p, 32 << 20).bytes).match(/<(?:[\w.-]+:)?script\b/gi) ?? []).length; } catch { unread = true; } }
  }
  if (unread) act.push({ level: 'warn', title: t('Part of the form could not be read'), detail: t('It may hold scripts. PDFBrick never runs them. Treat this file with care.') });
  if (js || !unread) act.push({ level: js ? 'warn' : 'ok', title: js ? tn(js, 'JavaScript: {n} script', 'JavaScript: {n} scripts') : t('No JavaScript'), detail: js ? t('Scripts can run when the file opens or when you click. PDFBrick never runs them. Secure Export removes them.') : launch || media || remote || fileLink || submit ? t('No scripts, but other actions are listed below.') : t('Nothing in the file can run code.') });

  if (openAction || aa) act.push({ level: 'note', title: t('Does something when opened'), detail: t('The file asks the reader to jump somewhere or run an action as it opens.') });
  if (launch) act.push({ level: 'warn', title: tn(launch, '{n} action that open files or programs', '{n} actions that open files or programs'), detail: t('A click could try to start a program. Treat this file with care.') });
  if (remote) act.push({ level: 'warn', title: tn(remote, '{n} action that open or load other files', '{n} actions that open or load other files'), detail: t('A click could open another PDF or a file attached to one, or load data from a file, possibly on another computer on the network. Treat this file with care.') });
  if (fileLink) act.push({ level: 'warn', title: tn(fileLink, '{n} link to files on this PC or the network', '{n} links to files on this PC or the network'), detail: onLinux() ? t('Not web links: a click opens a file, or reaches another computer.') : t('Not web links: a click opens a file, or reaches another computer, which can send it your Windows sign-in.') });
  if (media) act.push({ level: 'warn', title: tn(media, '{n} sound, movie or other media that can play', '{n} sounds, movies or other media that can play'), detail: t('A click, or turning to a page, can start a media player. PDFBrick never plays media. Secure Export removes it with attached files.') });
  if (submit) act.push({ level: 'note', title: tn(submit, '{n} form submit action', '{n} form submit actions'), detail: t('Form data can be sent to a web address when you press a button.') });
  act.push({ level: 'ok', title: tn(uri, '{n} web link', '{n} web links'), detail: t('List links shows where each one goes.') });
  if (fields) act.push({ level: 'ok', title: xfa ? tn(fields, '{n} form field (XFA form)', '{n} form fields (XFA form)') : tn(fields, '{n} form field', '{n} form fields'), detail: xfa ? t('XFA forms are an older dynamic form format; most PDF readers show only part of them.') : t('Fillable form.') });
  const { attachments } = fromReader;
  if (attachments.length) act.push({ level: 'note', title: tn(attachments.length, '{n} attached file', '{n} attached files'), detail: attachments.map(a => `${a.name}${a.size ? ` (${kb(a.size)})` : ''}`).join(', ') });
  out.push({ id: 'active', title: t('Active content'), findings: act });

  // ---- hidden content
  const hid: Finding[] = [];
  let invisible = 0, white = 0, offPage = 0, ocrPages = 0, plainHidden = 0;
  const imgRows: string[][] = [];
  // a page tree can list one page object many times (a hostile file lists one 300,000 times): each is scanned once,
  // and the thread is given back now and then so a long file does not freeze the window
  const pages = doc.getPages(), scanned = new Set<object>(), missed: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (scanned.has(p.node)) continue;
    scanned.add(p.node);
    if (scanned.size % 50 === 0) await new Promise(res => setTimeout(res, 0));
    /* (a damaged page, one with no readable page box, is passed over: the rest of the file is still looked at) */
    let s: ReturnType<typeof scanPage>, wide: number;
    try { s = scanPage(doc, p); wide = shownWidth(p); } catch { missed.push(i + 1); continue; }
    if (s.invisibleText) { invisible += s.invisibleText; if (s.images.some(im => im.w > wide * 0.8)) ocrPages++; else plainHidden += s.invisibleText; }
    white += s.whiteText; offPage += s.offPage;
    for (const im of s.images) imgRows.push([String(i + 1), `${im.pxW} × ${im.pxH} px`, im.filter || 'raw', `${Math.round(im.w)} × ${Math.round(im.h)} pt`, im.pxW && im.w ? `${Math.round((im.pxW / im.w) * 72)} dpi` : '']);
  }
  // invisible text over a page-sized picture is most likely OCR; any on a page without one is said as hidden
  if (invisible) hid.push({ level: plainHidden ? 'warn' : 'ok', title: tn(invisible, '{n} invisible text block', '{n} invisible text blocks'), detail: !plainHidden ? t('Most likely an OCR text layer over scanned pages (normal for searchable scans), though it could hold other words: Find shows what it says.') : `${tn(plainHidden, '{n} is on pages that are not scans: text that is in the file but not drawn. Search finds it and copying picks it up, but you cannot see it.', '{n} are on pages that are not scans: text that is in the file but not drawn. Search finds it and copying picks it up, but you cannot see it.')}${ocrPages ? ` ${t('The rest is most likely an OCR layer over scanned pages.')}` : ''}` });
  if (white) hid.push({ level: 'note', title: tn(white, '{n} text block in white', '{n} text blocks in white'), detail: t('White text is invisible on a white page. It may be harmless (text on dark boxes) or hidden on purpose.') });
  if (offPage) hid.push({ level: 'note', title: tn(offPage, '{n} picture outside the page', '{n} pictures outside the page'), detail: t('Drawn where no reader shows them.') });
  const oc = doc.catalog.lookup(PDFName.of('OCProperties'));
  if (oc instanceof PDFDict) {
    /* (as Secure Export finds them: a file can also say that all layers start off but a few) */
    const n = hiddenLayers(oc, ctx).size;
    hid.push({ level: n ? 'warn' : 'note', title: n ? tn(n, '{n} hidden layer', '{n} hidden layers') : t('Has layers'), detail: n ? t('Some content is switched off and only shows when its layer is turned on.') : t('Content is split into layers; all are on.') });
  }
  if (ART_KEYS.some(k => doc.catalog.get(PDFName.of(k)))) hid.push({ level: 'note', title: t('Edited with PDFBrick'), detail: t('Drawings or replaced text from PDFBrick. Replaced PDF text is still in the file under its cover unless it was redacted.') });
  if (missed.length) hid.push({ level: 'warn', title: tn(missed.length, '{n} page could not be looked through', '{n} pages could not be looked through'), detail: t('There may be hidden text or pictures there. Pages: {pages}.', { pages: `${missed.slice(0, 8).join(', ')}${missed.length > 8 ? '…' : ''}` }) });
  if (!hid.length) hid.push({ level: 'ok', title: t('Nothing hidden found'), detail: t('No invisible or white text, hidden layers or off-page pictures.') });
  out.push({ id: 'hidden', title: t('Hidden content'), findings: hid });

  // ---- fonts
  const fontRows: string[][] = [];
  /* (a font can be written straight into a page's resources, with no object of its own) */
  for (const o of everyDict(ctx)) {
    if (o.get(PDFName.of('Type'))?.toString() !== '/Font') continue;
    const sub = o.get(PDFName.of('Subtype'))?.toString().slice(1) ?? '';
    if (sub === 'CIDFontType0' || sub === 'CIDFontType2') continue; /* shown through their Type0 parent */
    let fd = o.lookup(PDFName.of('FontDescriptor'));
    const desc = o.lookup(PDFName.of('DescendantFonts'));
    if (!fd && desc instanceof PDFArray) { const c = desc.lookup(0); if (c instanceof PDFDict) fd = c.lookup(PDFName.of('FontDescriptor')); }
    const emb = hasFontFile(fd);
    const base = o.lookup(PDFName.of('BaseFont')), name = base instanceof PDFName ? nameText(base) : t('(unnamed)');
    fontRows.push([name.replace(/^[A-Z]{6}\+/, ''), sub, emb ? (/^[A-Z]{6}\+/.test(name) ? t('Embedded (subset)') : t('Embedded')) : sub === 'Type3' ? t('Drawn shapes') : t('Not embedded')]);
  }
  const notEmb = fontRows.filter(f => f[2] === t('Not embedded')).length;
  out.push({ id: 'fonts', title: t('Fonts'), columns: [t('Font'), t('Type'), t('In the file')], rows: fontRows, findings: [{ level: notEmb ? 'note' : 'ok', title: tn(fontRows.length, '{n} font', '{n} fonts'), detail: notEmb ? tn(notEmb, '{n} not embedded: other computers will show a substitute font.', '{n} not embedded: other computers will show a substitute font.') : t('All fonts travel with the file.') }] });

  // ---- pictures
  const lowRes = imgRows.filter(r => r[4] && parseInt(r[4]) < 120).length;
  out.push({ id: 'images', title: t('Pictures'), columns: [t('Page'), t('Pixels'), t('Format'), t('Shown at'), t('Resolution')], rows: imgRows, findings: [{ level: lowRes ? 'note' : 'ok', title: tn(imgRows.length, '{n} picture drawn', '{n} pictures drawn'), detail: lowRes ? tn(lowRes, '{n} below 120 dpi will look soft when printed.', '{n} below 120 dpi will look soft when printed.') : t('Resolution is fine for printing.') }] });

  // ---- security
  const enc = ctx.trailerInfo.Encrypt;
  const sec: Finding[] = [];
  if (enc) {
    const ed = enc instanceof PDFRef ? ctx.lookup(enc) : enc;
    const V = ed instanceof PDFDict ? (ed.get(PDFName.of('V')) as PDFNumber | undefined)?.asNumber() : undefined;
    /* (kind 4 names its cipher in the filter its streams use) */
    const cf = ed instanceof PDFDict ? ed.lookup(PDFName.of('CF')) : undefined, stm = ed instanceof PDFDict ? ed.lookup(PDFName.of('StmF')) : undefined, main = cf instanceof PDFDict && stm instanceof PDFName ? cf.lookup(stm) : undefined;
    const cfm = main instanceof PDFDict ? main.lookup(PDFName.of('CFM'))?.toString() : undefined, old = !!V && (V < 4 || (V === 4 && cfm === '/V2'));
    sec.push({ level: !V || old ? 'warn' : fromReader.opened ? 'note' : 'ok', title: t('Encrypted ({kind})', { kind: V === 5 ? 'AES-256' : V === 4 ? (cfm === '/V2' ? 'RC4-128' : cfm === '/AESV2' ? 'AES-128' : t('AES-128 or RC4-128')) : V ? t('old RC4') : t('kind not stated') }), detail: old ? t('This old encryption is weak and easy to break.') : !V ? t('The file does not say which encryption it uses, so how strong it is cannot be told.') : fromReader.opened ? t('It opens without a password, so anyone with the file can read it. Its limits only ask readers to respect them.') : t('Readers need the password, or respect the permission limits.') });
  } else sec.push({ level: 'ok', title: t('Not encrypted'), detail: t('Anyone with the file can open it.') });
  out.push({ id: 'security', title: t('Security'), findings: sec });
  return out;
}
