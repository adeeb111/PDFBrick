// The names XMP metadata is written with. A file may call a namespace anything it likes (d:creator for dc:creator), so a
// property is looked for under every name its namespace has there, not only the usual one.
const SPACES: Record<string, string> = {
  dc: 'http://purl.org/dc/elements/1.1/', xmp: 'http://ns.adobe.com/xap/1.0/', pdf: 'http://ns.adobe.com/pdf/1.3/', xmpMM: 'http://ns.adobe.com/xap/1.0/mm/',
  pdfaid: 'http://www.aiim.org/pdfa/ns/id/', pdfuaid: 'http://www.aiim.org/pdfua/ns/id/',
};
/** What this XMP calls a namespace, as a choice for a pattern: the usual name, and any other it gives it. */
export function prefixes(xml: string, usual: string): string {
  const out = new Set([usual]), uri = SPACES[usual];
  for (const m of xml.matchAll(/\sxmlns:([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) if (uri && (m[2] ?? m[3]).trim() === uri) out.add(m[1]);
  return `(?:${[...out].map(p => p.replace(/[.\-]/g, '\\$&')).join('|')})`;
}
/** A property (dc:creator) as a pattern, under every name its namespace has in this XMP. */
export const named = (xml: string, prop: string) => { const [ns, local] = prop.split(':'); return `${prefixes(xml, ns)}:${local}`; };
