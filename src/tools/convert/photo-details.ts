// Photo details: camera, lens, exposure, when and where each photo was taken, as rows in Sheets. Photos are only read.
import { openPicker } from '../../app/dom';
import type { ToolContext } from '../types';
import { kit } from '../../core/kit';
import { PHOTO_ACCEPT } from '../../formats/registry';
import { tn } from '../../i18n/i18n';

const COLS = ['Taken', 'Time offset', 'Camera make', 'Camera model', 'Lens', 'Exposure', 'Aperture', 'ISO', 'Focal length', 'Focal length (35 mm)', 'Flash', 'Width', 'Height', 'Place', 'Altitude', 'Software'];

export async function run(ctx: ToolContext) {
  const files = await new Promise<File[]>(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true; input.accept = PHOTO_ACCEPT;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    openPicker(input);
  });
  if (!files.length) return;
  const rows: string[][] = [['File', ...COLS]];
  let none = 0; const unread: string[] = [];
  for (const f of files.slice(0, 500)) {
    /* (one that cannot be read: an empty row says so) */
    const i = await kit.photoInfo(new Uint8Array(await f.arrayBuffer())), said = i.ok ? i.details : {}, e: Record<string, string> = i.ok && i.width ? { ...said, Width: String(i.width), Height: String(i.height) } : said;
    const bad = !i.ok || (!Object.keys(said).length && i.warnings.some(w => /damaged|cut short/.test(w)));
    if (bad) unread.push(f.name); else if (!Object.keys(said).length) none++;
    rows.push([f.name, ...COLS.map(c => e[c] ?? '')]);
  }
  // what a photo says about itself is text someone else wrote: kept as text, never run as a formula or made a link
  // (read as a CSV, a camera model "=HYPERLINK(...)" became a live link in the workbook)
  const { jsonSheet } = await import('../../office/json-table');
  const { openSheet } = await import('../../office/sheet');
  openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: 'Photo details', book: [jsonSheet(rows, 'Photo details')] });
  const listed = rows.length - 1, badNote = unread.length ? ` ${tn(unread.length, '{n} photo could not be read: {names}.', '{n} photos could not be read: {names}.', { names: unread.slice(0, 3).join(', ') + (unread.length > 3 ? '…' : '') })}` : '';
  ctx.toast((files.length > 500 ? (none ? tn(listed, '{n} photo listed (the first 500 of {all}; pick the rest in a second run); {none} had no details saved in them. Place is latitude, longitude.', '{n} photos listed (the first 500 of {all}; pick the rest in a second run); {none} had no details saved in them. Place is latitude, longitude.', { all: files.length, none }) : tn(listed, '{n} photo listed (the first 500 of {all}; pick the rest in a second run). Place is latitude, longitude.', '{n} photos listed (the first 500 of {all}; pick the rest in a second run). Place is latitude, longitude.', { all: files.length }))
    : none ? tn(listed, '{n} photo listed; {none} had no details saved in them. Place is latitude, longitude.', '{n} photos listed; {none} had no details saved in them. Place is latitude, longitude.', { none }) : tn(listed, '{n} photo listed. Place is latitude, longitude.', '{n} photos listed. Place is latitude, longitude.')) + badNote, unread.length ? 'bad' : undefined);
}
