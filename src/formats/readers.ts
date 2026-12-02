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
import { decodeText } from './registry';
import { readCapture } from '../packets/capture';
import * as P from './parse';
import { readTable } from '../office/delimited';

const txt = (b: Uint8Array) => decodeText(b);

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
  har: (b: Uint8Array) => readHar(txt(b)),
  graph: (b: Uint8Array) => readGraph(txt(b)),
  opml: (b: Uint8Array) => readOpml(txt(b)),
  gedcom: (b: Uint8Array) => readGedcom(txt(b)),
  camt: (b: Uint8Array) => readCamt(txt(b)),
  cbz: (b: Uint8Array) => readCbz(b),
  capture: (b: Uint8Array, name: string) => readCapture(name, b),
  // the plain text formats: a 30 MB calendar or table takes seconds to read, and must not freeze the window meanwhile
  table: (b: Uint8Array, name: string) => readTable(b, name),
  json: async (b: Uint8Array) => { const J = await import('../office/json-table'); const rows = J.jsonRows(txt(b)); return { rows, notes: [...J.jsonNotes] }; },
  ics: (b: Uint8Array) => { const rows = P.icsRows(txt(b)); return { rows, cut: P.cutShort }; },
  vcf: (b: Uint8Array) => { const rows = P.vcfRows(txt(b)); return { rows, cut: P.cutShort }; },
  ofx: (b: Uint8Array) => P.ofxRows(txt(b)),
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
