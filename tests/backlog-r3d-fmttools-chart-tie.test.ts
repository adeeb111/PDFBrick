// Round-3 backlog, approved decision T48-4: a table column of only 1.234, 2.500 and 3.750 can be thousands or
// decimals; Table to chart breaks the tie by the app language's number style (src/text/make.ts).
import { describe, it, expect, afterEach } from 'vitest';
import { columnDots, rowsToChart } from '../src/text/make';
import { useTable } from '../src/i18n/i18n';

const rows = [['', 'Sales'], ['North', '1.234'], ['South', '2.500'], ['West', '3.750']];

afterEach(() => useTable('en', {}));

describe('a column that reads either way (T48-4)', () => {
  it('is thousands when the app writes a decimal comma (Spanish, French)', async () => {
    useTable('es', {});
    expect((await rowsToChart(rows))?.data.series[0].values).toEqual([1234, 2500, 3750]);
    useTable('fr', {});
    expect((await rowsToChart(rows))?.data.series[0].values).toEqual([1234, 2500, 3750]);
  });
  it('stays decimals when the app writes a decimal point (English)', async () => {
    useTable('en', {});
    expect((await rowsToChart(rows))?.data.series[0].values).toEqual([1.234, 2.5, 3.75]);
  });
  it('the tie only settles columns that can be read either way', () => {
    expect(columnDots([['1.234', '2.500'], ['3.5', '1.234'], ['1.25', '2.00']], true)).toEqual([true, false, false]);
    expect(columnDots([['1.234', '2.500']])).toEqual([false]);
  });
});
