// @vitest-environment happy-dom
/* Windows drawings (WMF, EMF), bitmaps and the charts of old Office files. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync, strFromU8, unzipSync, zlibSync } from 'fflate';
import { blipFile, dibToBmp, metafileSvg } from '../src/office/metafile';
import { fromOld } from '../src/office/old-office';
import { brokenPart } from '../src/office/check-package';
import { chartSpecFromXml } from '../src/office/chart';

const u16 = (...n: number[]) => n.flatMap(x => [x & 255, (x >> 8) & 255]), u32 = (...n: number[]) => n.flatMap(x => [x & 255, (x >> 8) & 255, (x >> 16) & 255, (x >>> 24) & 255]);
const wrec = (f: number, ...w: number[]) => [...u32(3 + w.length), ...u16(f, ...w)];
const WMF = new Uint8Array([...u16(1, 9, 0x300), ...u32(0), ...u16(8), ...u32(0), ...u16(0), ...wrec(0x20b, 0, 0), ...wrec(0x20c, 100, 200), ...wrec(0x2fc, 0, 0x00ff, 0, 0), ...wrec(0x12d, 0), ...wrec(0x41b, 60, 110, 10, 20), ...wrec(0x0a32, 30, 40, 2, 0, 0x6968, 9, 5), ...wrec(0)]);
const erec = (t: number, ...b: number[]) => [...u32(t, 8 + b.length), ...b];
const EMF = new Uint8Array([...erec(1, ...u32(0, 0, 99, 49, 0, 0, 2646, 1323, 0x464d4520, 0x10000, 0, 0), ...u16(3, 0), ...u32(0, 0, 0, 1000, 500, 265, 132)), ...erec(39, ...u32(1, 0, 0xff0000, 0)), ...erec(37, ...u32(1)), ...erec(42, ...u32(10, 10, 60, 40)), ...erec(14, ...u32(0, 0, 20))]);

describe('Windows drawings', () => {
  it('a WMF: its shapes in its own window, colours, and each letter at its place', () => { const s = metafileSvg(WMF)!; expect(s).toContain('viewBox="0 0 200 100"'); expect(s).toContain('M20 10L110 10L110 60L20 60Z'); expect(s).toContain('fill="#ff0000"'); expect(s).toMatch(/<text x="40 49"[^>]*>hi<\/text>/); });
  it('an EMF: an ellipse filled in blue', () => { const s = metafileSvg(EMF)!; expect(s).toMatch(/<path d="M60 25C.*Z" fill="#0000ff"/); expect(new DOMParser().parseFromString(s, 'image/svg+xml').documentElement.tagName.toLowerCase()).toBe('svg'); });
  it('one that is cut short, empty or not one at all is not shown, and never hangs', () => { for (const b of [WMF, EMF]) for (let k = 0; k < b.length; k += 7) metafileSvg(b.slice(0, k)); expect(metafileSvg(new Uint8Array(100))).toBeNull(); expect(metafileSvg(new Uint8Array(0))).toBeNull(); });
  it('text in one cannot add markup of its own', () => { const b = WMF.slice(); const k = b.indexOf(0x68, 40); b[k] = 0x3c; b[k + 1] = 0x26; expect(metafileSvg(b)).toContain('&lt;&amp;</text>'); });
  it('a packed picture of an old file comes out as a file Office opens', () => { const z = zlibSync(WMF), f = blipFile(0xf01b, 0x216, new Uint8Array([...new Uint8Array(16), ...u32(WMF.length, 0, 0, 200, 100, 1905000, 952500, z.length), 0, 0xfe, ...z]))!; expect(f.ext).toBe('wmf'); expect([...f.b.slice(0, 4)]).toEqual([0xd7, 0xcd, 0xc6, 0x9a]); expect(metafileSvg(f.b)).toContain('width="200" height="100"'); });
  it('a bitmap gets its file header back', () => { const bmp = dibToBmp(new Uint8Array([...u32(40, 1, 1), ...u16(1, 24), ...u32(0, 4, 0, 0, 0, 0), 1, 2, 3, 0]))!; expect(String.fromCharCode(bmp[0], bmp[1])).toBe('BM'); expect(bmp[10]).toBe(54); expect(bmp.length).toBe(58); });
});
describe('an old Excel file with charts and a picture', () => {
  it('has them as real charts that follow the cells, and the picture', async () => {
    const n = await fromOld('c.xls', gunzipSync(new Uint8Array(readFileSync('tests/fixtures/old-office/charts.xls.gz')))), z = unzipSync(n.bytes); expect(brokenPart(n.bytes, 'xlsx')).toBeNull(); expect(n.left).toEqual([]);
    const charts = Object.keys(z).filter(k => k.startsWith('xl/charts/')).map(k => strFromU8(z[k])), CELLS: Record<string, string[]> = { 'Sales!$A$2:$A$4': ['Jan', 'Feb', 'Mar'], 'Sales!$B$2:$B$4': ['10', '12', '9'], 'Sales!$C$2:$C$4': ['4', '6', '8'], 'Sales!$B$1': ['North'], 'Sales!$C$1': ['South'] }, bar = chartSpecFromXml(charts[0], r => CELLS[r])!, pie = chartSpecFromXml(charts[1], r => CELLS[r])!;
    expect(bar.type).toBe('bar'); expect(bar.title).toBe('Sales by month'); expect(bar.opts?.yTitle).toBe('Units'); expect(bar.data.labels).toEqual(['Jan', 'Feb', 'Mar']); expect(bar.data.series).toEqual([{ name: 'North', values: [10, 12, 9] }, { name: 'South', values: [4, 6, 8] }]); expect(charts[0]).toContain('<c:f>Sales!$B$2:$B$4</c:f>'); expect(pie.type).toBe('pie');
    expect(Object.keys(z).filter(k => k.startsWith('xl/media/'))).toHaveLength(1); expect(strFromU8(z['xl/drawings/drawing1.xml']).match(/twoCellAnchor>/g)).toHaveLength(6);
  });
});
