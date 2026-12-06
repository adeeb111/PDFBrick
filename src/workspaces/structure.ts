/* Inspect ▸ Structure: the open PDF's objects as the file holds them, read only. A tree from the catalog down (pages,
   fonts, pictures, forms, tags), each object's dictionary with its references to follow, and a stream's filters and
   decoded content. For finding out why a file behaves as it does. */
import { state, controller } from '../app/state';
import { esc } from '../app/dom';
import { t, tn } from '../i18n/i18n';
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRef, PDFStream, PDFRawStream, PDFString, PDFHexString, PDFNumber, PDFBool, PDFNull, type PDFObject } from 'pdf-lib';
import { decodeCapped } from '../inspect/stream';
import { scanFile, type Scan } from '../inspect/structure-scan';
import { outlineTree, tagTree, pageTree, type Tree, type TreeNode } from '../inspect/structure-tree';

/* the most of a stream decoded (a small file can unpack to gigabytes), and the most of it shown */
const CAP = 4 << 20, SHOW = 20_000;
/* pages listed in the tree */
const PAGES = 200;
/* filters of pictures: not decoded, named instead */
const PICTURE: Record<string, string> = { '/DCTDecode': 'JPEG', '/JPXDecode': 'JPEG 2000', '/JBIG2Decode': 'JBIG2', '/CCITTFaxDecode': 'CCITT' };

/* text, or bytes that are not text (a key, a hash, a picture) */
const printable = (b: Uint8Array) => { const n = Math.min(b.length, 4096); let ok = 0; for (let i = 0; i < n; i++) { const c = b[i]; if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127) || c >= 160) ok++; } return !n || ok / n > 0.9; };
const hex = (b: Uint8Array, max = 64) => [...b.subarray(0, max)].map(x => x.toString(16).padStart(2, '0')).join('') + (b.length > max ? '…' : '');
const dump = (b: Uint8Array) => { const rows: string[] = []; for (let i = 0; i < Math.min(b.length, 2048); i += 16) { const r = b.subarray(i, i + 16); rows.push(`${i.toString(16).padStart(6, '0')}  ${[...r].map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(48)}  ${[...r].map(x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('')}`); } return rows.join('\n'); };

export async function mountStructure(body: HTMLElement, still: () => boolean) {
  if (!state.activeDoc) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Structure'))}</h1><p>${esc(t('Open a PDF to look at the objects it is made of.'))}</p></div></div>`; return; }
  const d = controller.get(state.activeDoc), rev = controller.current(d.id);
  let doc: PDFDocument, scan: Scan;
  try {
    doc = await PDFDocument.load(rev.bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
    scan = scanFile(rev.bytes);
  } catch (e) { body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The file could not be examined: {reason}', { reason: (e as Error).message }))}</p>`; return; }
  if (!still()) return;
  const encrypted = (await import('../app/actions')).wasEncrypted.has(d.id) || !!doc.context.trailerInfo.Encrypt;
  const ctx = doc.context, objects = ctx.enumerateIndirectObjects(), tr = ctx.trailerInfo;
  scan.packed = scan.packed.filter(p => !ctx.lookup(PDFRef.of(p.n, p.g)));
  const key = (r: PDFRef) => `${r.objectNumber} ${r.generationNumber}`;
  /* who points at each object; the trailer's own references counted apart */
  const refs = new Map<string, number>(), fromTrailer = new Set<string>();
  const walk = (o: PDFObject | undefined, depth = 0) => {
    if (!o || depth > 40) return;
    if (o instanceof PDFRef) { refs.set(key(o), (refs.get(key(o)) ?? 0) + 1); return; }
    if (o instanceof PDFDict) for (const [, v] of o.entries()) walk(v, depth + 1);
    else if (o instanceof PDFArray) for (const v of o.asArray()) walk(v, depth + 1);
    else if (o instanceof PDFStream) walk(o.dict, depth + 1);
  };
  for (const [, o] of objects) walk(o);
  for (const r of [tr.Root, tr.Info, tr.Encrypt]) if (r instanceof PDFRef) fromTrailer.add(key(r));
  /* objects no reader needs a reference to: the linearization dictionary and its hints, an encryption dictionary */
  const own = (o: PDFObject | undefined) => { const dict = o instanceof PDFStream ? o.dict : o; return dict instanceof PDFDict && (!!dict.get(PDFName.of('Linearized')) || (!!dict.get(PDFName.of('O')) && !!dict.get(PDFName.of('U')) && !!dict.get(PDFName.of('Filter')))); };
  /* in use: reached from the trailer (an object only a leftover one points at is left over too) */
  const reached = new Set<string>(), todo: PDFObject[] = [tr.Root, tr.Info, tr.Encrypt].filter((x): x is PDFObject => !!x);
  while (todo.length) {
    const o = todo.pop()!;
    if (o instanceof PDFRef) { if (reached.has(key(o))) continue; reached.add(key(o)); const v = ctx.lookup(o); if (v) todo.push(v); }
    else if (o instanceof PDFDict) todo.push(...o.values());
    else if (o instanceof PDFArray) for (const v of o.asArray()) todo.push(v);
    else if (o instanceof PDFStream) todo.push(...o.dict.values());
  }
  const unused = objects.filter(([r, o]) => !reached.has(key(r)) && !own(o) && !scan.hints.has(key(r)) && !scan.freed.has(key(r))).length;
  const catVersion = doc.catalog.get(PDFName.of('Version'))?.toString().slice(1) ?? '';
  const version = [scan.version, catVersion].filter(v => /^\d\.\d$/.test(v)).sort().pop() ?? '?';

  /* the tree: what the catalog leads to */
  const look = (o: PDFObject | undefined) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const node = (label: string, ref: PDFRef | undefined, kids = '', open = true) => `<li><button class="snode" ${ref ? `data-ref="${key(ref)}"` : 'disabled'}>${esc(label)}${ref ? ` <span dir="ltr">${ref.objectNumber} ${ref.generationNumber} R</span>` : ''}</button>${kids ? (open ? `<ul>${kids}</ul>` : `<details><summary>${esc(t('Fonts and pictures'))}</summary><ul>${kids}</ul></details>`) : ''}</li>`;
  const catRef = tr.Root instanceof PDFRef ? tr.Root : undefined, cat = doc.catalog;
  /* a part of the tree shut until asked for */
  const folded = (label: string, ref: PDFRef | undefined, kids: string) => node(label, ref, '').replace(/<\/li>$/, () => `${kids ? `<details><summary>${esc(t('Show what is in it'))}</summary><ul>${kids}</ul></details>` : ''}</li>`);
  const titled = (x: Tree): string => { const line = (n: TreeNode): string => (n.kids.length ? folded(n.label, n.ref, n.kids.map(line).join('')) : node(n.label, n.ref)); return x.nodes.map(line).join('') + (x.more ? `<li class="hint">${esc(t('… and more'))}</li>` : ''); };
  const all = doc.getPages(), many = all.length > 10;
  const pageNode = (i: number) => {
    const p = all[i]; if (!p) return '';
    const res = look(p.node.get(PDFName.of('Resources')) ?? p.node.getInheritableAttribute(PDFName.of('Resources')));
    const group = (k: string, label: string) => {
      const v = res instanceof PDFDict ? res.get(PDFName.of(k)) : undefined, dict = look(v);
      if (!(dict instanceof PDFDict)) return '';
      return node(label, v instanceof PDFRef ? v : undefined, dict.entries().map(([n, x]) => node(n.decodeText(), x instanceof PDFRef ? x : undefined)).join(''));
    };
    return node(t('Page {n}', { n: i + 1 }), p.ref, group('Font', t('Fonts')) + group('XObject', t('Pictures and forms')), !many);
  };
  /* pages as the file groups them */
  const branch = (n: TreeNode): string => (n.page !== undefined ? pageNode(n.page) : folded(n.label, n.ref, n.kids.map(branch).join('')));
  const pages = pageTree(doc, n => tn(n, 'Group of {n} page', 'Group of {n} pages'), PAGES).nodes.map(branch).join('') + (all.length > PAGES ? `<li class="hint">${esc(tn(all.length - PAGES, '… {n} more page', '… {n} more pages'))}</li>` : '');
  /* a catalog entry held in the catalog itself opens the catalog */
  const entry = (k: string, label: string, kids = '') => { const v = cat.get(PDFName.of(k)); return v ? folded(label, v instanceof PDFRef ? v : catRef, kids) : ''; };
  const tree = `<ul class="stree">${node(t('Catalog'), catRef, node(t('Pages'), cat.get(PDFName.of('Pages')) as PDFRef, pages) + entry('Outlines', t('Bookmarks'), titled(outlineTree(doc))) + entry('AcroForm', t('Form')) + entry('Metadata', t('Metadata')) + entry('StructTreeRoot', t('Tags'), titled(tagTree(doc))) + entry('Names', t('Names')) + entry('OCProperties', t('Layers')))}${tr.Info instanceof PDFRef ? node(t('Document info'), tr.Info) : ''}${scan.packed.length ? node(t('Packed objects'), undefined, scan.packed.map(p => node(p.kind === 'XRef' ? t('Cross-reference stream') : t('Object stream'), PDFRef.of(p.n, p.g))).join('')) : ''}</ul>`;
  const count = objects.length + scan.packed.length;

  body.innerHTML = `<div class="sview">
    <header class="sfacts"><span class="pill">PDF ${esc(version)}</span><span class="pill">${esc(tn(count, '{n} object', '{n} objects'))}</span><span class="pill">${esc(tn(scan.saves, 'saved {n} time', 'saved {n} times'))}</span>${scan.earlier ? `<span class="pill">${esc(tn(scan.earlier, '{n} earlier version of an object', '{n} earlier versions of objects'))}</span>` : ''}${unused ? `<span class="pill off">${esc(tn(unused, '{n} unused object', '{n} unused objects'))}</span>` : ''}${encrypted ? `<span class="pill">${esc(t('Encrypted'))}</span>` : ''}
      <label class="sgo">${esc(t('Object'))} <input data-go dir="ltr" placeholder="n g" size="7" aria-describedby="sgo-msg"></label><span id="sgo-msg" class="hint" aria-live="polite"></span></header>
    <nav class="sside">${tree}</nav><section class="sobj"><p class="hint">${esc(t('Pick an object to see what it holds.'))}</p></section></div>`;
  const view = body.querySelector<HTMLElement>('.sview')!, pane = view.querySelector<HTMLElement>('.sobj')!, msg = view.querySelector<HTMLElement>('#sgo-msg')!;
  const show = (ref: PDFRef) => {
    const o = ctx.lookup(ref), id = key(ref);
    view.querySelectorAll<HTMLElement>('.snode').forEach(n => n.setAttribute('aria-current', String(n.dataset.ref === id)));
    const val = (v: PDFObject | undefined, depth = 0): string => {
      if (v === undefined) return '';
      if (v instanceof PDFRef) return `<a href="#" data-ref="${key(v)}">${v.objectNumber} ${v.generationNumber} R</a>`;
      if (v instanceof PDFName) return esc(v.toString());
      if (v instanceof PDFString || v instanceof PDFHexString) {
        const b = v.asBytes(), s = v.decodeText();
        return printable(b) || /^﻿|^￾/.test(s) || b[0] === 0xFE ? `<span class="sstr">(${esc(s.length > 200 ? `${s.slice(0, 200)}…` : s)})</span>` : `<span class="sstr">&lt;${hex(b)}&gt;</span>`;
      }
      if (v instanceof PDFNumber || v instanceof PDFBool || v === PDFNull) return esc(v.toString());
      if (v instanceof PDFArray) { const a = v.asArray(); return `[${a.slice(0, 60).map(x => val(x, depth + 1)).join(' ')}${a.length > 60 ? ` … ${esc(tn(a.length - 60, '{n} more', '{n} more'))}` : ''}]`; }
      if (v instanceof PDFDict) {
        if (depth > 30) return '&lt;&lt; … &gt;&gt;';
        const inside = `<div class="sdict">${v.entries().map(([k, x]) => `<div><b>${esc(k.toString())}</b> ${val(x, depth + 1)}</div>`).join('')}</div>`;
        /* (deep ones are shut until asked for) */
        return depth > 3 ? `<details class="sdeep"><summary>&lt;&lt; … &gt;&gt;</summary>${inside}</details>` : `&lt;&lt;${inside}&gt;&gt;`;
      }
      return esc(String(v));
    };
    const packed = scan.packed.find(p => p.n === ref.objectNumber && p.g === ref.generationNumber);
    const pointed = `${esc(tn(refs.get(id) ?? 0, 'pointed to {n} time', 'pointed to {n} times'))}${fromTrailer.has(id) ? ` · ${esc(t('named by the trailer'))}` : ''}`;
    const notes = [scan.freed.has(id) ? t('Deleted by a later save: readers skip it.') : '', scan.replaced.has(id) ? t('Changed by a later save: an earlier version is still in the file.') : '', own(o) ? t('Used by readers directly, not through a reference.') : ''].filter(Boolean);
    let stream = '';
    if (o instanceof PDFRawStream) {
      const f = o.dict.get(PDFName.of('Filter')), filters = f instanceof PDFArray ? f.asArray().map(x => x.toString()) : f ? [f.toString()] : [];
      const pic = filters.map(x => PICTURE[x]).find(Boolean) ?? (o.dict.get(PDFName.of('Subtype'))?.toString() === '/Image' ? t('picture') : '');
      stream = `<div class="sstream"><p>${esc(t('Stream'))}: <span dir="ltr">${esc(filters.join(' ') || t('not compressed'))}</span> · ${esc(tn(o.contents.length, '{n} byte in the file', '{n} bytes in the file'))}${pic ? ` · ${esc(t('Picture: {kind}', { kind: pic }))}` : ''}</p>
        ${pic ? '' : `<details data-decode><summary>${esc(t('Show the decoded content'))}</summary><pre dir="ltr"></pre></details>`}</div>`;
    }
    const dict = o instanceof PDFStream ? o.dict : o;
    pane.innerHTML = `<h2 dir="ltr">${ref.objectNumber} ${ref.generationNumber} obj <span class="hint">${pointed}</span></h2>${notes.map(n => `<p class="snote">${esc(n)}</p>`).join('')}<div class="sval" dir="ltr">${o ? val(dict) : esc(packed ? (packed.kind === 'XRef' ? t('A cross-reference stream: where each object is. PDFBrick reads it when opening the file.') : t('This stream packs other objects; PDFBrick unpacks it when reading the file.')) : t('This object is missing from the file.'))}</div>${stream}`;
    /* decoded only when asked, and never more than CAP */
    pane.querySelector<HTMLDetailsElement>('[data-decode]')?.addEventListener('toggle', e => {
      const det = e.currentTarget as HTMLDetailsElement, pre = det.querySelector('pre')!;
      if (!det.open || pre.dataset.done) return; pre.dataset.done = '1';
      try {
        const { bytes, cut, unpredicted } = decodeCapped(o as PDFRawStream, CAP, true);
        const text = printable(bytes) ? new TextDecoder('latin1').decode(bytes.subarray(0, SHOW)) + (bytes.length > SHOW ? '\n…' : '') : dump(bytes);
        pre.textContent = `${printable(bytes) ? '' : `${t('Binary data, first bytes:')}\n`}${text}`;
        det.querySelector('summary')!.textContent = `${t('Show the decoded content')} · ${cut ? t('more than {n} MB', { n: CAP >> 20 }) : tn(bytes.length, '{n} byte', '{n} bytes')}${unpredicted ? ` · ${t('before its predictor')}` : ''}`;
      } catch (err) { pre.textContent = t('could not be decoded: {why}', { why: (err as Error).message }); pre.classList.add('off'); }
    });
  };
  const pick = (s: string | undefined) => { const m = /^(\d+) (\d+)$/.exec(s ?? ''); if (m) show(PDFRef.of(+m[1], +m[2])); };
  view.addEventListener('click', e => { const el = (e.target as HTMLElement).closest<HTMLElement>('[data-ref]'); if (!el) return; e.preventDefault(); pick(el.dataset.ref); });
  view.querySelector<HTMLInputElement>('[data-go]')!.addEventListener('change', e => {
    const m = /^\s*(\d+)(?:\s+(\d+))?(?:\s+R)?\s*$/i.exec((e.target as HTMLInputElement).value);
    msg.textContent = m ? '' : t('Type an object number, such as 12 or 12 0.');
    if (m) pick(`${m[1]} ${m[2] ?? 0}`);
  });
  if (catRef) show(catRef);
}
