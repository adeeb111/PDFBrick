// Parquet (columns of data from analytics tools) into rows for Sheets: the first rows, with the columns' names.
// Snappy is read by hyparquet itself; gzip by fflate and zstd by fzstd, both already offline here.
import { parquetMetadata, parquetSchema, parquetReadObjects } from 'hyparquet';

export const MAX_ROWS = 20000;
export interface ParquetRows { rows: string[][]; total: number; columns: number }

const cell = (v: unknown): string => {
  if (v == null) return '';
  if (v instanceof Date) return Number.isNaN(+v) ? '' : v.toISOString().replace(/T00:00:00\.000Z$/, '').replace(/\.000Z$/, 'Z');
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array) return `${v.length} bytes`;
  if (typeof v === 'object') { try { return JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)); } catch { return String(v); } }
  return String(v);
};

export async function readParquet(bytes: Uint8Array): Promise<ParquetRows> {
  const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  if (bytes.length < 12 || new TextDecoder().decode(bytes.subarray(bytes.length - 4)) !== 'PAR1') throw new Error('not a Parquet file');
  const metadata = parquetMetadata(file), total = Number(metadata.num_rows);
  const names = parquetSchema(metadata).children.map(c => c.element.name);
  const { gunzipSync } = await import('fflate');
  const { decompress } = await import('fzstd');
  const compressors = {
    GZIP: (input: Uint8Array) => gunzipSync(input),
    ZSTD: (input: Uint8Array) => decompress(input),
  };
  const objs = await parquetReadObjects({ file, metadata, rowEnd: Math.min(total, MAX_ROWS), compressors: compressors as never }) as Record<string, unknown>[];
  return { rows: [names, ...objs.map(o => names.map(n => cell(o[n])))], total, columns: names.length };
}
