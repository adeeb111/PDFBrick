// Comic book archives (CBZ): a zip of page pictures, in name order. Sizes are checked before anything is unpacked, so
// a zip bomb is refused rather than filling memory.
import { unzipSync, strFromU8 } from 'fflate';
import { decodeEntities } from './parse';
import { unzipError } from './zip';
import { t } from '../i18n/i18n';

const PAGE = /\.(jpe?g|png|webp|gif|bmp)$/i, MAX_PAGES = 2000, MAX_TOTAL = 1024 * 1024 * 1024, MAX_ONE = 150 * 1024 * 1024;

export function readCbz(bytes: Uint8Array): { pages: { name: string; bytes: Uint8Array }[]; title: string; skipped: string[] } {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error(bytes[0] === 0x52 && bytes[1] === 0x61 ? t('it is a RAR archive (CBR) named .cbz; only zip comic books are read') : t('it is not a zip archive'));
  let total = 0, count = 0, seen = 0;
  const skipped = new Set<string>(), names = new Set<string>();
  let files: ReturnType<typeof unzipSync>;
  try { files = unzipSync(bytes, {
    filter: f => {
      /* (more entries than fit in the file, 46 bytes each at least: a lying directory, not walked for hours) */
      if (++seen * 46 > bytes.length) throw new Error(t('the file looks damaged or cut short'));
      const junk = /(^|\/)(__MACOSX|\.)/.test(f.name), page = PAGE.test(f.name) && !junk;
      if (!page && !/(^|\/)comicinfo\.xml$/i.test(f.name)) { if (!f.name.endsWith('/') && !junk) skipped.add(f.name.split('/').pop()!); return false; }
      if (f.originalSize > MAX_ONE) throw new Error(t('{name} would unpack to more than {mb} MB', { name: f.name, mb: 150 }));
      /* (two of one name: the later one is shown, as other programs do, and the name is told) */
      total += f.originalSize; if (names.has(f.name)) skipped.add(f.name.split('/').pop()!); else { names.add(f.name); count++; }
      if (total > MAX_TOTAL) throw new Error(t('it would unpack to more than 1 GB'));
      if (count > MAX_PAGES + 1) throw new Error(t('it has more than {n} pages', { n: MAX_PAGES }));
      return true;
    },
  }); } catch (e) { throw unzipError(e); }
  // the file named exactly ComicInfo.xml (OldComicInfo.xml is something else), the one nearest the top first
  const info = Object.entries(files).filter(([n]) => /(^|\/)comicinfo\.xml$/i.test(n)).sort(([a], [b]) => a.split('/').length - b.split('/').length)[0];
  const title = info ? decodeEntities((/<(?:\w+:)?Title>([^<]{1,200})<\/(?:\w+:)?Title>/i.exec(strFromU8(info[1]))?.[1] ?? '').trim()) : '';
  const pages = Object.entries(files).filter(([n]) => PAGE.test(n)).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([name, b]) => ({ name, bytes: b }));
  if (!pages.length) throw new Error(t('no page pictures in it'));
  if (pages.length > MAX_PAGES) throw new Error(t('it has more than {n} pages', { n: MAX_PAGES }));
  return { pages, title, skipped: [...skipped].filter(Boolean) };
}
