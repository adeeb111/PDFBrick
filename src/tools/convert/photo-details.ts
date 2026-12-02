// Photo details: camera, lens, exposure, when and where each photo was taken, as rows in Sheets. Photos are only read.
import type { ToolContext } from '../types';
import { readExif } from '../../formats/exif';
import { tn } from '../../i18n/i18n';

const COLS = ['Taken', 'Time offset', 'Camera make', 'Camera model', 'Lens', 'Exposure', 'Aperture', 'ISO', 'Focal length', 'Focal length (35 mm)', 'Flash', 'Width', 'Height', 'Place', 'Altitude', 'Software'];

export async function run(ctx: ToolContext) {
  const files = await new Promise<File[]>(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true; input.accept = 'image/jpeg,.jpg,.jpeg';
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
  if (!files.length) return;
  const rows: string[][] = [['File', ...COLS]];
  let none = 0;
  for (const f of files.slice(0, 500)) {
    let e: Record<string, string> = {};
    try { e = readExif(new Uint8Array(await f.slice(0, 256 * 1024).arrayBuffer())); } catch { /* not a JPEG: an empty row says so */ }
    if (!Object.keys(e).length) none++;
    rows.push([f.name, ...COLS.map(c => e[c] ?? '')]);
  }
  // what a photo says about itself is text someone else wrote: kept as text, never run as a formula or made a link
  // (read as a CSV, a camera model "=HYPERLINK(...)" became a live link in the workbook)
  const { jsonSheet } = await import('../../office/json-table');
  const { openSheet } = await import('../../office/sheet');
  openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: 'Photo details', book: [jsonSheet(rows, 'Photo details')] });
  const listed = rows.length - 1;
  ctx.toast(files.length > 500 ? (none ? tn(listed, '{n} photo listed (the first 500 of {all}; pick the rest in a second run); {none} had no details saved in them. Place is latitude, longitude.', '{n} photos listed (the first 500 of {all}; pick the rest in a second run); {none} had no details saved in them. Place is latitude, longitude.', { all: files.length, none }) : tn(listed, '{n} photo listed (the first 500 of {all}; pick the rest in a second run). Place is latitude, longitude.', '{n} photos listed (the first 500 of {all}; pick the rest in a second run). Place is latitude, longitude.', { all: files.length }))
    : none ? tn(listed, '{n} photo listed; {none} had no details saved in them. Place is latitude, longitude.', '{n} photos listed; {none} had no details saved in them. Place is latitude, longitude.', { none }) : tn(listed, '{n} photo listed. Place is latitude, longitude.', '{n} photos listed. Place is latitude, longitude.'));
}
