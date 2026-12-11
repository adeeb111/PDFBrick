// Parquet (columns of data from analytics tools) into rows for Sheets: the first rows, with the columns' names.
// Snappy is read by hyparquet itself; gzip by fflate and zstd by fzstd, both already offline here.
import { parquetMetadata, parquetSchema, parquetReadObjects, snappyUncompress } from 'hyparquet';
import { t } from '../i18n/i18n';

export const MAX_ROWS = 20000;
/** The most the rows read may unpack to, all pages together: a small file that says it holds gigabytes is refused
 *  before anything that size is made. */
export const MAX_UNPACKED = 512 * 1024 * 1024;
export interface ParquetRows { rows: string[][]; total: number; columns: number }

// a DATE column is shown as a date; a timestamp keeps its time, midnight included (the schema says which it is)
const cell = (v: unknown, dateOnly = false): string => {
  if (v == null) return '';
  if (v instanceof Date) return Number.isNaN(+v) ? '' : dateOnly ? v.toISOString().slice(0, 10) : v.toISOString().replace(/\.000Z$/, 'Z');
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array) return `${v.length} bytes`;
  if (typeof v === 'object') { try { return JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)); } catch { return String(v); } }
  return String(v);
};

/** Our own messages pass through; anything the Parquet reader throws is damage. */
const damaged = (e: unknown) => (e instanceof Error && /^(it would unpack|the file looks damaged)/.test(e.message) ? e : new Error(t('the file looks damaged or cut short')));

export async function readParquet(bytes: Uint8Array): Promise<ParquetRows> {
  const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const starts = bytes.length >= 4 && new TextDecoder().decode(bytes.subarray(0, 4)) === 'PAR1';
  if (bytes.length < 12 || new TextDecoder().decode(bytes.subarray(bytes.length - 4)) !== 'PAR1') throw new Error(starts ? t('the file is cut short (it has no end marker)') : t('not a Parquet file'));
  // the Parquet reader's own words ("thrift unhandled type: 15") mean a damaged file, and are said so
  let metadata: ReturnType<typeof parquetMetadata>, kids: ReturnType<typeof parquetSchema>['children'];
  try { metadata = parquetMetadata(file); kids = parquetSchema(metadata).children; } catch (e) { throw damaged(e); }
  const badList = () => new Error(t('the file looks damaged: its column list does not match its schema'));
  /* a schema whose columns are not each a named element with a list of children is the same damage */
  if (!Array.isArray(kids) || !kids.every(c => c && typeof c.element?.name === 'string' && Array.isArray(c.children))) throw badList();
  /* a footer that leaves out its row count: the row groups' own counts add up to it */
  const said = Number(metadata.num_rows), total = Number.isFinite(said) ? said : (metadata.row_groups ?? []).reduce((a, g) => a + (Number(g?.num_rows) || 0), 0), names = kids.map(c => c.element.name);
  // hyparquet starts reading every column chunk the row groups list, but waits only for the first chunk under each
  // top-level column: in a damaged file a chunk naming no column, or a second chunk for the same leaf, fails later
  // with nobody listening. Such a file is refused here, before any read starts.
  // a file whose row groups or their column lists are missing altogether is refused the same way
  const top = new Set(names), flat = new Set(kids.filter(c => !c.children.length).map(c => c.element.name));
  if (!Array.isArray(metadata.row_groups)) throw badList();
  for (const g of metadata.row_groups) {
    const seen = new Set<string>();
    if (!Array.isArray(g?.columns)) throw badList();
    for (const c of g.columns) {
      const path = c?.meta_data?.path_in_schema ?? [], key = Array.isArray(path) ? path.join('.') : '';
      if (!Array.isArray(path) || !path.length || !top.has(path[0]) || seen.has(key) || (flat.has(path[0]) && path.length !== 1)) throw badList();
      seen.add(key);
    }
  }
  const dateOnly = kids.map(c => { const e = c.element as { converted_type?: string; logical_type?: { type?: string } }; return e.logical_type?.type === 'DATE' || e.converted_type === 'DATE'; });
  const { gunzipSync } = await import('fflate');
  const { decompress } = await import('fzstd');
  // every packed page says how big it unpacks to: that size is checked against what is left of the limit, and the
  // page is unpacked into a buffer of exactly that size (more data than it said is cut off, never grown into)
  let left = MAX_UNPACKED;
  const room = (size: number) => {
    if (!(size >= 0) || size > left) throw new Error(t('it would unpack to more than {mb} MB for its first {n} rows, more than PDFBrick reads; open it in a data tool and save a smaller part', { mb: MAX_UNPACKED / 1024 / 1024, n: Math.min(total, MAX_ROWS).toLocaleString('en-US') }));
    left -= size;
    return new Uint8Array(size);
  };
  const compressors = {
    GZIP: (input: Uint8Array, size: number) => gunzipSync(input, { out: room(size) }),
    ZSTD: (input: Uint8Array, size: number) => decompress(input, room(size)),
    SNAPPY: (input: Uint8Array, size: number) => { const out = room(size); snappyUncompress(input, out); return out; },
  };
  let objs: Record<string, unknown>[];
  try { objs = await parquetReadObjects({ file, metadata, rowEnd: Math.min(total, MAX_ROWS), compressors: compressors as never }) as Record<string, unknown>[]; } catch (e) { throw damaged(e); }
  return { rows: [names, ...objs.map(o => names.map((n, i) => cell(o[n], dateOnly[i])))], total, columns: names.length };
}
