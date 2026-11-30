import { describe, it, expect } from 'vitest';
import { readDxf } from '../src/formats/dxf';

const g = (pairs: [number, string | number][]) => pairs.map(([c, v]) => `${c}\n${v}`).join('\n');
describe('DXF counts', () => {
  it('counts a block placed twice as two inserts, not its lines twice', () => {
    const dxf = g([[0, 'SECTION'], [2, 'BLOCKS'], [0, 'BLOCK'], [2, 'RACK'], [10, 0], [20, 0],
      [0, 'LINE'], [8, '0'], [10, 0], [20, 0], [11, 10], [21, 0], [0, 'LINE'], [8, '0'], [10, 0], [20, 0], [11, 0], [21, 10], [0, 'ENDBLK'], [0, 'ENDSEC'],
      [0, 'SECTION'], [2, 'ENTITIES'], [0, 'INSERT'], [8, '0'], [2, 'RACK'], [10, 0], [20, 0], [0, 'INSERT'], [8, '0'], [2, 'RACK'], [10, 50], [20, 0],
      [0, 'LINE'], [8, '0'], [10, 0], [20, 20], [11, 30], [21, 20], [0, 'ENDSEC'], [0, 'EOF']]);
    const d = readDxf(dxf);
    expect(d.counts.INSERT).toBe(2);
    expect(d.counts.LINE).toBe(1);
  });
});
