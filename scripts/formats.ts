// Writes what is made from src/formats/registry.ts and must not drift from it: the desktop app's list of files it
// opens (src-tauri/src/files.rs), the website's table of formats (site/index.html, between the formats markers), and on
// Linux the desktop entry and the file types the system may not know (src-tauri/linux/).
// npm run formats   (node strips the types; the registry has no imports)
import { readFileSync, writeFileSync } from 'node:fs';
import { FORMATS, ALL_EXTS, MENU_EXTS, BY_CONTENT } from '../src/formats/registry.ts';
import { ABOUT } from '../src/tools/about.ts';
import { toolIcons } from '../src/ui/tool-icons.ts';
import { CARD } from './site-cards.ts';
import { slugOf } from './site-slugs.ts';

export function rustList(): string {
  const rust = (l: string[]) => l.map(e => `"${e}"`).join(', ');
  return `pub const OPENS: &[&str] = &[${rust(MENU_EXTS)}];\n/// Opened from PDFBrick, but not offered in a right-click menu (Linux: the Open window lists these too).\n#[cfg_attr(not(target_os = "linux"), allow(dead_code))]\npub const NOT_IN_MENU: &[&str] = &[${rust(ALL_EXTS.filter(e => !MENU_EXTS.includes(e)))}];\n/// Opened only when the contents say what they are (never in Explorer's menu).\npub const BY_CONTENT: &[&str] = &[${rust(BY_CONTENT)}];`;
}

/** The MIME types of each extension PDFBrick is offered for on Linux, where programs are listed by type and not by
 *  extension. An older system may know a type by another name: then both are here, with a space between. */
export const MIME: Record<string, string> = {
  pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12', csv: 'text/csv', tsv: 'text/tab-separated-values',
  md: 'text/markdown', markdown: 'text/markdown', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', vsdx: 'application/vnd.ms-visio.drawing.main+xml',
  drawio: 'application/vnd.jgraph.mxfile', dio: 'application/vnd.jgraph.mxfile', excalidraw: 'application/vnd.excalidraw+json', svg: 'image/svg+xml', mmd: 'text/vnd.mermaid', mermaid: 'text/vnd.mermaid',
  webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', ico: 'image/vnd.microsoft.icon', rtf: 'application/rtf', odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  pcap: 'application/vnd.tcpdump.pcap', cap: 'application/vnd.tcpdump.pcap', pcapng: 'application/x-pcapng', brick: 'application/x-pdfbrick-project', brickweb: 'application/x-pdfbrick-website', wacz: 'application/x-wacz', warc: 'application/warc',
  ics: 'text/calendar', vcf: 'text/vcard', epub: 'application/epub+zip', mobi: 'application/x-mobipocket-ebook', prc: 'application/x-mobipocket-ebook', azw: 'application/vnd.amazon.ebook', azw3: 'application/vnd.amazon.mobi8-ebook',
  eml: 'message/rfc822', mbox: 'application/mbox', html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml', mhtml: 'application/x-mimearchive', mht: 'application/x-mimearchive', opml: 'text/x-opml+xml',
  ged: 'text/vnd.familysearch.gedcom application/x-gedcom', cbz: 'application/vnd.comicbook+zip', ofx: 'application/x-ofx', qfx: 'application/vnd.intu.qfx', qif: 'application/x-qw', camt: 'application/x-camt053+xml', camt053: 'application/x-camt053+xml',
  gpx: 'application/gpx+xml', kml: 'application/vnd.google-earth.kml+xml', geojson: 'application/geo+json', bib: 'text/x-bibtex', ris: 'application/x-research-info-systems',
  fasta: 'text/x-fasta', fa: 'text/x-fasta', fna: 'text/x-fasta', faa: 'text/x-fasta', ffn: 'text/x-fasta', sav: 'application/x-spss-sav', zsav: 'application/x-spss-sav', dta: 'application/x-stata-dta',
  srt: 'application/x-subrip', vtt: 'text/vtt', stl: 'model/stl', obj: 'model/obj', glb: 'model/gltf-binary', dxf: 'image/vnd.dxf', dcm: 'application/dicom', dicom: 'application/dicom',
  heic: 'image/heif', heif: 'image/heif', hif: 'image/heif', psd: 'image/vnd.adobe.photoshop', psb: 'image/vnd.adobe.photoshop', cr2: 'image/x-canon-cr2', cr3: 'image/x-canon-cr3', nef: 'image/x-nikon-nef', nrw: 'image/x-nikon-nrw',
  arw: 'image/x-sony-arw', srf: 'image/x-sony-srf', sr2: 'image/x-sony-sr2', dng: 'image/x-adobe-dng', orf: 'image/x-olympus-orf', rw2: 'image/x-panasonic-rw2', raf: 'image/x-fuji-raf', pef: 'image/x-pentax-pef', srw: 'image/x-samsung-srw',
  '3fr': 'image/x-hasselblad-3fr', iiq: 'image/x-phaseone-iiq', erf: 'image/x-epson-erf', kdc: 'image/x-kodak-kdc', mrw: 'image/x-minolta-mrw', x3f: 'image/x-sigma-x3f', ipynb: 'application/x-ipynb+json', parquet: 'application/vnd.apache.parquet',
  sqlite: 'application/vnd.sqlite3', sqlite3: 'application/vnd.sqlite3', db3: 'application/vnd.sqlite3', har: 'application/x-har+json', graphml: 'application/graphml+xml', gexf: 'application/gexf+xml',
};
/** The types the package adds to the system (shared-mime-info of Ubuntu 22.04 or Debian 12 has no name for these extensions), each with
 *  the general type it is a kind of, so that a text editor still opens what is text. None: the system has the type, but
 *  not this extension of it. */
const ADDS: Record<string, string | undefined> = {
  drawio: 'application/xml', dio: 'application/xml', excalidraw: 'application/json', mmd: 'text/plain', mermaid: 'text/plain', pcapng: 'application/octet-stream', brick: 'application/zip', brickweb: 'application/zip', wacz: 'application/zip', warc: 'application/octet-stream',
  azw: 'application/x-mobipocket-ebook', ofx: 'text/plain', qfx: 'text/plain', camt: 'application/xml', camt053: 'application/xml', ris: 'text/plain', fasta: 'text/plain', fa: 'text/plain', fna: 'text/plain', faa: 'text/plain', ffn: 'text/plain', dta: 'application/octet-stream',
  dicom: undefined, psb: undefined, sqlite: undefined, db3: undefined, srw: 'image/tiff', '3fr': 'image/tiff', iiq: 'image/tiff', erf: 'image/tiff', parquet: 'application/octet-stream', har: 'application/json', graphml: 'application/xml', gexf: 'application/xml',
  glb: 'application/octet-stream', obj: 'text/plain', hif: undefined, cr3: 'application/octet-stream', nrw: 'image/tiff',
};
/** The MimeType line of src-tauri/linux/pdfbrick.desktop. */
export function linuxTypes(): string {
  /* (TIFF is not in Explorer's menu; a Linux file manager offers PDFBrick for it as for other photos) */
  const offered = [...MENU_EXTS, 'tif', 'tiff'], none = offered.filter(e => !MIME[e]);
  if (none.length) throw new Error(`${none.join(', ')}: no MIME type for Linux in MIME (scripts/formats.ts)`);
  return `MimeType=${[...new Set(offered.flatMap(e => MIME[e].split(' ')))].join(';')};`;
}
/** src-tauri/linux/pdfbrick.xml: the types the package adds, installed in /usr/share/mime/packages. A file manager shows
 *  their names in the person's language (src-tauri/linux/type-names.json). */
export function linuxMimeXml(): string {
  const names = JSON.parse(readFileSync('src-tauri/linux/type-names.json', 'utf8')) as Record<string, Record<string, string>>;
  const said = (name: string) => { if (!names[name]) throw new Error(`${name}: not in src-tauri/linux/type-names.json`); return [`    <comment>${esc(name)}</comment>`, ...Object.entries(names[name]).map(([l, w]) => `    <comment xml:lang="${l}">${esc(w)}</comment>`)].join('\n'); };
  const types = new Map<string, { name: string; parent?: string; exts: string[] }>();
  for (const f of FORMATS) for (const e of f.exts) if (e in ADDS) {
    const type = MIME[e];
    if (!types.has(type)) types.set(type, { name: f.name, parent: ADDS[e], exts: [] });
    types.get(type)!.exts.push(e);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- made by npm run formats from src/formats/registry.ts; do not edit by hand -->
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
${[...types].map(([type, x]) => `  <mime-type type="${type}">
${x.parent ? `${said(x.name)}\n    <sub-class-of type="${x.parent}"/>\n` : ''}${x.exts.map(e => `    <glob pattern="*.${e}"/>`).join('\n')}
  </mime-type>`).join('\n')}
</mime-info>
`;
}

const PACK: Record<string, string> = { packNetwork: 'Network', packDev: 'Developer', packOffice: 'Office', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research', packMedia: 'Media' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function siteTable(): string {
  const odd = FORMATS.find(f => f.pack && !PACK[f.pack]);
  if (odd) throw new Error(`${odd.name}: its pack (${odd.pack}) has no name in PACK`);
  const rows = FORMATS.map(f => `<tr><td>${esc(f.name)}</td><td>${f.exts.map(e => `.${e}`).join(' ')}</td><td data-l="Opens in">${f.into}</td><td data-l="Pack">${f.pack ? PACK[f.pack] : 'Core'}</td><td>${esc(f.what)}</td></tr>`).join('\n        ');
  return `<!-- formats:start (made by npm run formats from src/formats/registry.ts; do not edit by hand) -->
      <div class="fmtwrap"><table class="fmt"><thead><tr><th>Files</th><th>Extensions</th><th>Opens in</th><th>Pack</th><th>What you get</th></tr></thead><tbody>
        ${rows}
      </tbody></table></div>
      <!-- formats:end -->`;
}

/** The website's tool wall, from the tool registry (read as text: it imports app state), with each tool's icon and
 *  its one-line description for the ?. */
export function siteTools(): string {
  const src = readFileSync('src/tools/registry.ts', 'utf8');
  // the search words too (the app's search finds tools by them, so the website's search should as well)
  const tools = [...src.matchAll(/t\(\{ id: '([^']+)', label: '([^']+)', group: '([^']+)', icon: '([^']+)'([^\n]*)/g)].map(m => ({ id: m[1], label: m[2], group: m[3], icon: m[4], words: [.../keywords: \[([^\]]*)\]/.exec(m[5])?.[1].matchAll(/'([^']*)'/g) ?? []].map(k => k[1]).join(' ') }));
  if (tools.length !== (src.match(/\bt\(\{/g) ?? []).length) throw new Error('src/tools/registry.ts: each tool is one line, t({ id, label, group, icon … }); one is written another way, and would be missing from the website');
  const attr = (x: string) => esc(x).replace(/"/g, '&quot;');
  const li = tools.map(t => `<li class="brick" data-id="${t.id}" data-g="${t.group}" data-d="${attr(ABOUT[t.id] ?? '')}"${CARD[t.id] ? ` data-s="${attr(CARD[t.id])}"` : ''} data-k="${attr(t.words)}"><a class="go" href="app/#tool=${t.id}"><svg viewBox="0 0 24 24" aria-hidden="true">${toolIcons[t.icon] ?? ''}</svg><span>${esc(t.label)}</span></a><a class="about" href="tools/${slugOf(t)}.html" aria-label="How ${attr(t.label)} works">?</a></li>`);
  return `<!-- tools:start (made by npm run formats from src/tools; do not edit by hand) -->
      <ul class="plain">
        ${li.join('\n        ')}
      </ul>
      <!-- tools:end -->`;
}

if (process.argv[1]?.endsWith('formats.ts')) {
  // the files may have Windows line endings: the BY_CONTENT line is matched either way, so it is not written twice
  const rs = 'src-tauri/src/files.rs', site = 'site/index.html';
  const LIST = /pub const OPENS: &\[&str\] = &\[[^\]]*\];(\r?\n\/\/\/ Opened from PDFBrick[^\r\n]*\r?\n#\[[^\r\n]*\r?\npub const NOT_IN_MENU: &\[&str\] = &\[[^\]]*\];)?(\r?\n\/\/\/ Opened only[^\r\n]*\r?\npub const BY_CONTENT: &\[&str\] = &\[[^\]]*\];)?/, rust = readFileSync(rs, 'utf8');
  if (!LIST.test(rust)) throw new Error(`${rs} has no OPENS list`);
  writeFileSync(rs, rust.replace(LIST, rustList()));
  const html = readFileSync(site, 'utf8');
  if (!/<!-- formats:start[\s\S]*?<!-- formats:end -->/.test(html)) throw new Error('site/index.html has no formats markers');
  if (!/<!-- tools:start[\s\S]*?<!-- tools:end -->/.test(html)) throw new Error('site/index.html has no tools markers');
  writeFileSync(site, html.replace(/<!-- formats:start[\s\S]*?<!-- formats:end -->/, siteTable()).replace(/<!-- tools:start[\s\S]*?<!-- tools:end -->/, siteTools())
    // the tool count in the heading and the page description follows the list
    .replace(/Search \d+ tools/, `Search ${(siteTools().match(/<li /g) ?? []).length} tools`)
    .replace(/\d+ tools, laid brick by brick/, `${(siteTools().match(/<li /g) ?? []).length} tools, laid brick by brick`)
    .replace(/\d+ PDF tools plus/, `${(siteTools().match(/<li /g) ?? []).length} PDF tools plus`));
  const entry = 'src-tauri/linux/pdfbrick.desktop';
  writeFileSync(entry, readFileSync(entry, 'utf8').replace(/^MimeType=.*$/m, linuxTypes()));
  writeFileSync('src-tauri/linux/pdfbrick.xml', linuxMimeXml());
  console.log(`${FORMATS.length} formats, ${ALL_EXTS.length} extensions written`);
}
