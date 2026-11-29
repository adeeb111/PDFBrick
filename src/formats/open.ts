// Files from other kinds of work, each opened as something PDFBrick edits. Every kind belongs to a pack; opening such a
// file turns its pack on (the toast says how to turn it off), since opening it says what work it is.
import { esc, toast } from '../app/dom';
import type { Prefs } from '../ui/settings';
import * as P from './parse';

type Pack = 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia';
const KINDS: { re: RegExp; pack: Pack; open: (f: { name: string; bytes: Uint8Array }, base: string) => Promise<void> }[] = [
  { re: /\.ics$/i, pack: 'packOffice', open: async (f, b) => sheet(`${b} calendar`, P.icsRows(txt(f)), 'events') },
  { re: /\.vcf$/i, pack: 'packOffice', open: async (f, b) => sheet(`${b} contacts`, P.vcfRows(txt(f)), 'contacts') },
  { re: /\.epub$/i, pack: 'packOffice', open: openEpub },
  { re: /\.(ofx|qfx)$/i, pack: 'packFinance', open: async (f, b) => { const { rows, currency } = P.ofxRows(txt(f)); await money(b, rows, currency); } },
  { re: /\.qif$/i, pack: 'packFinance', open: async (f, b) => money(b, P.qifRows(txt(f)), '') },
  { re: /\.(gpx|kml|geojson)$/i, pack: 'packMaps', open: openMap },
  { re: /\.(bib|ris)$/i, pack: 'packResearch', open: openRefs },
  { re: /\.(fasta|fa|fna|faa|ffn)$/i, pack: 'packResearch', open: async (f, b) => sheet(`${b} sequences`, P.fastaRows(txt(f)), 'sequences') },
  { re: /\.(srt|vtt)$/i, pack: 'packMedia', open: openSubtitles },
];
export const SPECIAL = new RegExp(`\\.(ics|vcf|epub|ofx|qfx|qif|gpx|kml|geojson|bib|ris|fasta|fa|fna|faa|ffn|srt|vtt)$`, 'i');
export const PACK_NAMES: Record<Pack, string> = { packOffice: 'Office and everyday', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research and science', packMedia: 'Media' };

const txt = (f: { bytes: Uint8Array }) => new TextDecoder().decode(f.bytes).replace(/^﻿/, '');

export async function openSpecial(f: { name: string; bytes: Uint8Array }) {
  const k = KINDS.find(x => x.re.test(f.name));
  if (!k) return;
  await turnOn(k.pack);
  try { await k.open(f, f.name.replace(/\.[^.]+$/, '')); }
  catch (e) { toast(`${f.name} could not be read: ${(e as Error).message}`, 'bad'); }
}

/** Turns a pack on the first time one of its files is opened, and says so once. */
export async function turnOn(pack: keyof Prefs) {
  const { state } = await import('../app/state');
  if ((state.prefs as unknown as Record<string, string>)[pack] === 'on') return;
  const { applyPrefs, savePrefs } = await import('../ui/settings');
  state.prefs = { ...state.prefs, [pack]: 'on' };
  applyPrefs(state.prefs); savePrefs(state.prefs);
  const name = (PACK_NAMES as Record<string, string>)[pack] ?? 'the';
  setTimeout(() => toast(`Turned on the ${name} pack for this kind of file. Settings ▸ Packs turns it off.`), 600);
}

async function sheet(name: string, rows: P.Rows, what: string, count = rows.length - 1) {
  if (rows.length < 2) throw new Error(`no ${what} in it`);
  const { toDelimited } = await import('../office/sheet-io');
  const { newSpreadsheet } = await import('../office/newfile');
  await newSpreadsheet({ name: `${name}.csv`, bytes: new TextEncoder().encode(toDelimited(rows)) });
  toast(`${count} ${what} opened in Sheets.`);
}

async function money(base: string, rows: P.Rows, currency: string) {
  if (rows.length < 2) throw new Error('no transactions in it');
  // the money in and out, as formulas so they stay right when rows are changed
  const n = rows.length, col = 'C', count = n - 1;
  rows.push([], ['Money in', '', `=SUMIF(${col}2:${col}${n},">0")`], ['Money out', '', `=SUMIF(${col}2:${col}${n},"<0")`], ['Net', '', `=SUM(${col}2:${col}${n})`]);
  if (currency) rows.push(['Currency', '', currency]);
  await sheet(`${base} transactions`, rows, 'transactions', count);
}

async function doc(name: string, html: string, note: string) {
  const { newDocument } = await import('../office/newfile');
  await newDocument(undefined, html, `${name}.pdf`);
  toast(note);
}
const h = (tag: 'h1' | 'h2', text: string) => `<${tag} data-style="${tag}">${esc(text)}</${tag}>`;

async function openEpub(f: { name: string; bytes: Uint8Array }, base: string) {
  const { epubToHtml } = await import('./epub');
  const { styleHtml } = await import('../office/markdown');
  const b = epubToHtml(f.bytes);
  if (!b.html) throw new Error('no chapters with text');
  await doc(base, await styleHtml(`<h1>${esc(b.title)}</h1>${b.html}`), `${b.title}: ${b.chapters} chapter${b.chapters === 1 ? '' : 's'} opened as a document${b.cut ? ' (the first part; the book is very long)' : ''}. Pictures are left out.`);
}

async function openRefs(f: { name: string; bytes: Uint8Array }, base: string) {
  const refs = /\.bib$/i.test(f.name) ? P.bibtex(txt(f)) : P.ris(txt(f));
  if (!refs.length) throw new Error('no references in it');
  refs.sort((a, b) => P.refLine(a).localeCompare(P.refLine(b)));
  const { styleHtml } = await import('../office/markdown');
  await doc(`${base} references`, await styleHtml(`${h('h1', 'References')}${refs.map(r => `<p style="padding-left:24px;text-indent:-24px">${esc(P.refLine(r))}</p>`).join('')}`),
    `${refs.length} references listed in APA style, sorted by author. Edit any of them like normal text.`);
}

async function openSubtitles(f: { name: string; bytes: Uint8Array }, base: string) {
  const cues = P.subtitles(txt(f));
  if (!cues.length) throw new Error('no subtitles in it');
  const { styleHtml } = await import('../office/markdown');
  const rows = cues.map(c => `<tr><td style="white-space:nowrap;color:#5B6270">${esc(c.start)}</td><td>${esc(c.text)}</td></tr>`).join('');
  await doc(`${base} transcript`, await styleHtml(`${h('h1', `${base} transcript`)}<table><tr><th>Time</th><th>Said</th></tr>${rows}</table>`),
    `${cues.length} lines of subtitles opened as a transcript.`);
}

async function openMap(f: { name: string; bytes: Uint8Array }, base: string) {
  const t = txt(f), shapes = /\.gpx$/i.test(f.name) ? P.gpx(t) : /\.kml$/i.test(f.name) ? P.kml(t) : P.geojson(t);
  if (!shapes.length) throw new Error('no places, routes or areas in it');
  const { mapClip } = await import('./map');
  const { newBlankDrawing, placeClip } = await import('../workspaces/draw');
  await newBlankDrawing();
  const { clip, note } = mapClip(base, shapes);
  await placeClip(clip, note);
}
