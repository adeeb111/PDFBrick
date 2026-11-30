// Photo details: camera, lens, exposure, when and where each photo was taken, as rows in Sheets. Photos are only read.
import type { ToolContext } from '../types';
import { readExif } from '../../formats/exif';

const COLS = ['Taken', 'Camera make', 'Camera model', 'Lens', 'Exposure', 'Aperture', 'ISO', 'Focal length', 'Focal length (35 mm)', 'Flash', 'Width', 'Height', 'Place', 'Altitude', 'Software'];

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
  const { toDelimited } = await import('../../office/sheet-io');
  const { newSpreadsheet } = await import('../../office/newfile');
  await newSpreadsheet({ name: 'Photo details.csv', bytes: new TextEncoder().encode(toDelimited(rows)) });
  ctx.toast(`${rows.length - 1} photo${rows.length === 2 ? '' : 's'} listed${files.length > 500 ? ` (the first 500 of ${files.length}; pick the rest in a second run)` : ''}${none ? `; ${none} had no details saved in them` : ''}. Place is latitude, longitude.`);
}
