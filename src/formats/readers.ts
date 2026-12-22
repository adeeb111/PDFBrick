// The readers that take untrusted bytes and give back plain data, by name: what the reader worker runs. None of them
// needs the page (no DOM), so they run away from it: a hostile or broken file cannot freeze the window or reach it.
import { readMesh } from './mesh';
import { readDicom } from './dicom';
import { readPsd } from './psd';
import { jpegsIn } from './raw';
import { readTiffExif } from './exif';
import { readSav, readDta } from './stats';
import { readMobi } from './mobi';
import { readParquet } from './parquet';
import { readDxf } from './dxf';
import { readMessage, splitMbox } from './mail';
import { readHar, readGraph, readOpml, readGedcom, readCamt } from './cheap';
import { readCbz } from './cbz';
import { readWebPage } from './webpage';
import { decodeText } from './registry';
import { readCapture } from '../packets/capture';
import * as P from './parse';
import { readTable } from '../office/delimited';

const txt = (b: Uint8Array) => decodeText(b);
/** The first bytes as plain characters, to read a header that names the file's character set. */
const head = (b: Uint8Array) => String.fromCharCode(...b.subarray(0, 4096));
/** OFX 1.x names its character set in its header (CHARSET:1252, as Windows banking programs write); an XML OFX in
 *  its declaration. That set is used; with none named, the text is read as any other. */
export function ofxText(b: Uint8Array): string {
  const h = head(b), cs = /^CHARSET:\s*(\d{3,4}|ISO-?8859-1|LATIN-?1)\s*$/im.exec(h)?.[1] ?? /<\?xml[^>]*encoding="(windows-125\d|iso-8859-1)"/i.exec(h)?.[1];
  if (!cs || b[0] === 0xff || b[0] === 0xfe) return decodeText(b);
  const label = /^\d+$/.test(cs) ? `windows-${cs}` : /^windows-/i.test(cs) ? cs : 'windows-1252';
  try { return new TextDecoder(label).decode(b); } catch { return decodeText(b); }
}
/** ANSEL (the old GEDCOM character set): letters as ASCII, a few special letters, and accents written as a byte
 *  before the letter they go on. */
const ANSEL_CHARS: Record<number, string> = { 0xa1: 'Ł', 0xa2: 'Ø', 0xa3: 'Đ', 0xa4: 'Þ', 0xa5: 'Æ', 0xa6: 'Œ', 0xa7: 'ʹ', 0xa8: '·', 0xa9: '♭', 0xaa: '®', 0xab: '±', 0xac: 'Ơ', 0xad: 'Ư', 0xae: 'ʼ', 0xb0: 'ʻ', 0xb1: 'ł', 0xb2: 'ø', 0xb3: 'đ', 0xb4: 'þ', 0xb5: 'æ', 0xb6: 'œ', 0xb7: 'ʺ', 0xb8: 'ı', 0xb9: '£', 0xba: 'ð', 0xbc: 'ơ', 0xbd: 'ư', 0xc0: '°', 0xc1: 'ℓ', 0xc2: '℗', 0xc3: '©', 0xc4: '♯', 0xc5: '¿', 0xc6: '¡', 0xc7: 'ß', 0xc8: '€' };
const ANSEL_MARKS: Record<number, number> = { 0xe0: 0x309, 0xe1: 0x300, 0xe2: 0x301, 0xe3: 0x302, 0xe4: 0x303, 0xe5: 0x304, 0xe6: 0x306, 0xe7: 0x307, 0xe8: 0x308, 0xe9: 0x30c, 0xea: 0x30a, 0xeb: 0xfe20, 0xec: 0xfe21, 0xed: 0x315, 0xee: 0x30b, 0xef: 0x310, 0xf0: 0x327, 0xf1: 0x328, 0xf2: 0x323, 0xf3: 0x324, 0xf4: 0x325, 0xf5: 0x333, 0xf6: 0x332, 0xf7: 0x326, 0xf8: 0x31c, 0xf9: 0x32e, 0xfa: 0xfe22, 0xfb: 0xfe23, 0xfe: 0x313 };
export function ansel(b: Uint8Array): string {
  let out = '', marks = '';
  for (const c of b) {
    if (ANSEL_MARKS[c]) { marks += String.fromCharCode(ANSEL_MARKS[c]); continue; }
    out += (c < 0x80 ? String.fromCharCode(c) : ANSEL_CHARS[c] ?? '�') + marks; marks = '';
  }
  return (out + marks).normalize('NFC');
}
/** GEDCOM names its character set in the header (1 CHAR ANSEL, ANSI, UTF-8, UNICODE): that set is used. */
export function gedcomText(b: Uint8Array): string {
  const cs = /^\s*1\s+CHAR\s+(\S+)/im.exec(head(b))?.[1]?.toUpperCase();
  if (b[0] === 0xff || b[0] === 0xfe || (b[0] === 0xef && b[1] === 0xbb)) return decodeText(b);
  if (cs === 'ANSEL') return ansel(b);
  if (cs === 'ANSI' || cs === 'WINDOWS-1252') return new TextDecoder('windows-1252').decode(b);
  return decodeText(b);
}

export const READERS = {
  mesh: (b: Uint8Array, name: string) => readMesh(name, b),
  dicom: (b: Uint8Array) => readDicom(b),
  psd: (b: Uint8Array) => readPsd(b),
  raw: (b: Uint8Array) => ({ jpegs: jpegsIn(b), exif: readTiffExif(b) }),
  stats: (b: Uint8Array, name: string) => (/\.z?sav$/i.test(name) ? readSav(b) : readDta(b)),
  mobi: (b: Uint8Array) => readMobi(b),
  parquet: (b: Uint8Array) => readParquet(b),
  dxf: (b: Uint8Array) => readDxf(new TextDecoder().decode(b).replace(/^﻿/, '')),
  eml: (b: Uint8Array) => readMessage(b),
  webpage: (b: Uint8Array) => readWebPage(b),
  har: (b: Uint8Array) => readHar(txt(b)),
  graph: (b: Uint8Array) => readGraph(txt(b)),
  opml: (b: Uint8Array) => readOpml(txt(b)),
  gedcom: (b: Uint8Array) => readGedcom(gedcomText(b)),
  camt: (b: Uint8Array) => readCamt(txt(b)),
  cbz: (b: Uint8Array) => readCbz(b),
  capture: (b: Uint8Array, name: string) => readCapture(name, b),
  // the plain text formats: a 30 MB calendar or table takes seconds to read, and must not freeze the window meanwhile
  table: (b: Uint8Array, name: string) => readTable(b, name),
  json: async (b: Uint8Array) => { const J = await import('../office/json-table'); const rows = J.jsonRows(txt(b)); return { rows, notes: [...J.jsonNotes], text: [...J.jsonText] }; },
  ics: (b: Uint8Array) => { const rows = P.icsRows(txt(P.unfoldBytes(b))); return { rows, cut: P.cutShort }; },
  vcf: (b: Uint8Array) => { const rows = P.vcfRows(txt(P.unfoldBytes(b))); return { rows, cut: P.cutShort }; },
  ofx: (b: Uint8Array) => P.ofxRows(ofxText(b)),
  qif: (b: Uint8Array) => P.qifRows(txt(b)),
  refs: (b: Uint8Array, name: string) => { const refs = /\.bib$/i.test(name) ? P.bibtex(txt(b)) : P.ris(txt(b)); return { refs, cut: P.cutRefs }; },
  fasta: (b: Uint8Array) => P.fastaRows(txt(b)),
  subtitles: (b: Uint8Array) => P.subtitles(txt(b)),
  geojson: (b: Uint8Array) => { const shapes = P.geojson(txt(b)); return { shapes, bad: P.badPoints, badShapes: P.badShapes }; },
  mbox: async (b: Uint8Array) => {
    const { messages, total } = splitMbox(b), list = [];
    for (const raw of messages) { try { list.push(await readMessage(raw)); } catch { /* a damaged message is counted as missing */ } }
    return { list, total };
  },
};
export type ReaderId = keyof typeof READERS;
export type ReaderOut<K extends ReaderId> = Awaited<ReturnType<(typeof READERS)[K]>>;
