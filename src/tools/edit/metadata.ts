import { infoDate } from '../../core/info-date';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, currentLang } from '../../i18n/i18n';
import { named } from '../../core/xmp-names';

const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The XMP properties that say the same as each document property, and how a value is written in them. */
const XMP: Record<string, [string, 'alt' | 'seq' | 'bag' | 'text'][]> = {
  title: [['dc:title', 'alt']], author: [['dc:creator', 'seq']], subject: [['dc:description', 'alt']],
  keywords: [['pdf:Keywords', 'text'], ['dc:subject', 'bag']], creator: [['xmp:CreatorTool', 'text']], producer: [['pdf:Producer', 'text']],
};

/** The XMP metadata with the properties changed: each one written in it (as an element or an attribute) is given the
 *  new value, or taken out when the value is now empty. A property it does not have is not added. */
export function xmpWith(xml: string, changed: Record<string, string>): string {
  for (const [key, value] of Object.entries(changed)) for (const [prop, kind] of XMP[key] ?? []) {
    const items = kind === 'bag' ? value.split(',').map(s => s.trim()).filter(Boolean) : [value];
    const inner = kind === 'text' ? xmlText(value)
      : kind === 'alt' ? `<rdf:Alt><rdf:li xml:lang="x-default">${xmlText(value)}</rdf:li></rdf:Alt>`
        : `<rdf:${kind === 'seq' ? 'Seq' : 'Bag'}>${items.map(i => `<rdf:li>${xmlText(i)}</rdf:li>`).join('')}</rdf:${kind === 'seq' ? 'Seq' : 'Bag'}>`;
    const p = named(xml, prop), as = (all: string) => /([\w.-]+:[\w.-]+)/.exec(all)![1];
    /* (the new text is given by a function, so a $ typed in a value is written as it is, not read as $& or $1) */
    xml = xml.replace(new RegExp(`<${p}(?=[\\s/>])[^>]*?/>|<${p}(?=[\\s>])[^>]*>[\\s\\S]*?</${p}\\s*>`, 'g'), all => (value.trim() ? `<${as(all)}>${inner}</${as(all)}>` : ''));
    /* (written as an attribute of its description: <rdf:Description pdf:Producer="…">) */
    xml = xml.replace(new RegExp(`\\s${p}\\s*=\\s*("[^"]*"|'[^']*')`, 'g'), all => (kind === 'text' && value.trim() ? ` ${as(all)}="${xmlText(value)}"` : ''));
  }
  return xml;
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const d = await PDFDocument.load(ctx.controller.current(id).bytes, { updateMetadata: false });
  const v = await ctx.form('Edit metadata', [
    { k: 'text', id: 'title', label: 'Title', value: d.getTitle() ?? '' },
    { k: 'text', id: 'author', label: 'Author', value: d.getAuthor() ?? '' },
    { k: 'text', id: 'subject', label: 'Subject', value: d.getSubject() ?? '' },
    { k: 'text', id: 'keywords', label: 'Keywords (comma separated)', value: d.getKeywords() ?? '' },
    { k: 'text', id: 'creator', label: 'Created with', value: d.getCreator() ?? '' },
    { k: 'text', id: 'producer', label: 'Producer', value: d.getProducer() ?? '' },
    { k: 'note', text: t('Created {created} · Changed {changed}', { created: infoDate(d, 'CreationDate')?.toLocaleString(currentLang()) ?? t('unknown'), changed: infoDate(d, 'ModDate')?.toLocaleString(currentLang()) ?? t('unknown') }) },
  ], 'Save metadata');
  if (!v) return;
  const was: Record<string, string> = { title: d.getTitle() ?? '', author: d.getAuthor() ?? '', subject: d.getSubject() ?? '', keywords: d.getKeywords() ?? '', creator: d.getCreator() ?? '', producer: d.getProducer() ?? '' };
  let unread = false;
  await ctx.controller.apply(id, {
    kind: 'metadata', label: t('Changed metadata'),
    run: bytes => withProperties(bytes, Object.fromEntries(Object.keys(was).map(k => [k, String(v[k])])), was, () => { unread = true; }),
  });
  if (unread) ctx.toast(t('Metadata saved, but the file has a second copy of it (XMP) that cannot be read here, so the old values may still be in it.'), 'bad');
  else ctx.toast(t('Metadata saved.'));
}

/** The file with its document properties set, and the same properties changed in its XMP metadata, which keeps its
 *  own copy of them: a name cleared from the properties would otherwise stay in the file (and show in readers that
 *  read the XMP). `unread` is told when that copy could not be read, and so was left as it is. */
export async function withProperties(bytes: Uint8Array, v: Record<string, string>, was: Record<string, string>, unread?: () => void): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  doc.setTitle(v.title); doc.setAuthor(v.author); doc.setSubject(v.subject);
  /* (as one text: a list is written with spaces between, and "tax return, 2025" lost its commas) */
  doc.setKeywords([v.keywords.split(',').map(s => s.trim()).filter(Boolean).join(', ')]);
  doc.setCreator(v.creator); doc.setProducer(v.producer); doc.setModificationDate(new Date());
  const changed = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== was[k]));
  const ref = doc.catalog.get(PDFName.of('Metadata')), xmp = ref ? doc.context.lookup(ref) : undefined;
  if (Object.keys(changed).length && xmp instanceof PDFRawStream) {
    let xml: string | null = null;
    try { xml = new TextDecoder().decode(decodePDFRawStream(xmp).decode()); } catch { /* not readable: left as it is, and said */ }
    if (xml === null || !/xmpmeta|RDF/.test(xml)) unread?.();
    const next = xml === null ? null : xmpWith(xml, changed);
    if (next !== null && next !== xml) {
      /* (written unfiltered, as PDF/A asks of metadata) */
      const s = doc.context.stream(new TextEncoder().encode(next), {});
      for (const [k, x] of xmp.dict.entries()) if (!['/Filter', '/DecodeParms', '/Length'].includes(k.toString())) s.dict.set(k, x);
      /* (in the same object: one left unused would still be written into the file, with the old values) */
      if (ref instanceof PDFRef) doc.context.assign(ref, s); else doc.catalog.set(PDFName.of('Metadata'), doc.context.register(s));
    }
  }
  return doc.save();
}
