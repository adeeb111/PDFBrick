// A Parquet footer read without row groups, or with a row group without its column list, is refused as damaged
// (plainly), never with a raw TypeError.
import { describe, it, expect, vi } from 'vitest';

const H = vi.hoisted(() => ({ meta: {} as Record<string, unknown>, kids: [{ element: { name: 'a' }, children: [] }] as unknown }));
vi.mock('hyparquet', () => ({
  parquetMetadata: () => H.meta,
  parquetSchema: () => ({ children: H.kids }),
  parquetReadObjects: async () => [],
  snappyUncompress: () => {},
}));
import { readParquet } from '../src/formats/parquet';

const file = () => { const b = new Uint8Array(64); b.set([80, 65, 82, 49]); b.set([80, 65, 82, 49], 60); return b; };

describe('Parquet column list', () => {
  it('no row groups, a row group with no column list, or a column with no path: damaged, said plainly', async () => {
    for (const meta of [{ num_rows: 1 }, { num_rows: 1, row_groups: [{}] }, { num_rows: 1, row_groups: [null] }, { num_rows: 1, row_groups: [{ columns: [null] }] }]) {
      H.meta = meta;
      await expect(readParquet(file())).rejects.toThrow(/^the file looks damaged: its column list does not match its schema$/);
    }
  });
  it('a schema whose columns are missing or malformed: damaged, said plainly', async () => {
    H.meta = { num_rows: 0, row_groups: [{ columns: [{ meta_data: { path_in_schema: ['a'] } }] }] };
    for (const kids of [undefined, [null], [{}], [{ element: {} , children: [] }], [{ element: { name: 'a' } }]]) {
      H.kids = kids;
      await expect(readParquet(file())).rejects.toThrow(/^the file looks damaged: its column list does not match its schema$/);
    }
    H.kids = [{ element: { name: 'a' }, children: [] }];
  });
  it('a sound column list is read', async () => {
    H.meta = { num_rows: 0, row_groups: [{ columns: [{ meta_data: { path_in_schema: ['a'] } }] }] };
    await expect(readParquet(file())).resolves.toMatchObject({ columns: 1 });
  });
});
