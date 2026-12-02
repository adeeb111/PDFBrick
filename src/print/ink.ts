// Ink, toner and paper estimate. Coverage is measured, not guessed: each sheet of the print-ready PDF is drawn small
// and every pixel is split into the black, cyan, magenta and yellow a printer would lay down for it. Cartridges are
// rated by ISO/IEC 19752 and 24711 at about 5% coverage a page, so a page at 10% uses about two rated pages of ink.
// The cartridge prices and page yields are the user's own (from their cartridge box), kept on this computer.
import type { PrintOpts, Sheet } from '../app/print-layout';

export interface Coverage { k: number; c: number; m: number; y: number } /* fraction of the side, 0..1 */
export interface InkPrices { blackPrice: number; blackYield: number; colourPrice: number; colourYield: number; paperPrice: number; currency: string }

const KEY = 'pdfbrick.print.ink';
export const DEFAULT_PRICES: InkPrices = { blackPrice: 35, blackYield: 1000, colourPrice: 45, colourYield: 700, paperPrice: 0.02, currency: 'CAD' };

export function loadPrices(): InkPrices {
  try { return { ...DEFAULT_PRICES, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<InkPrices> }; } catch { return { ...DEFAULT_PRICES }; }
}
export function savePrices(p: InkPrices) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* not kept */ } }

/** Coverage of one sheet from its RGBA pixels. gray: printed black only, so all ink is black. */
export function coverageOf(d: Uint8ClampedArray, gray: boolean): Coverage {
  let k = 0, c = 0, m = 0, y = 0;
  const n = d.length / 4 || 1;
  for (let i = 0; i < d.length; i += 4) {
    // a transparent pixel is bare paper
    const a = d[i + 3] / 255, r = 1 - (d[i] / 255) * a - (1 - a), g = 1 - (d[i + 1] / 255) * a - (1 - a), b = 1 - (d[i + 2] / 255) * a - (1 - a);
    if (gray) { k += 0.2126 * r + 0.7152 * g + 0.0722 * b; continue; }
    // grey component replacement: the part all three colours share is printed with black, as printer drivers do
    const kk = Math.min(r, g, b);
    k += kk; c += r - kk; m += g - kk; y += b - kk;
  }
  return { k: k / n, c: c / n, m: m / n, y: y / n };
}

export interface InkEstimate { sides: number; blackPages: number; colourPages: number; blackCost: number; colourCost: number; paperCost: number; total: number; avg: Coverage }

/** What a job uses, from each sheet's measured coverage. sides: printed sides per sheet in order (with copies applied
 *  by the caller via copies). Colour ink is counted against the colour cartridge's 5% yield on its busiest channel. */
export function estimate(perSheet: Coverage[], copies: number, paperSheets: number, p: InkPrices): InkEstimate {
  const ISO = 0.05, sum: Coverage = { k: 0, c: 0, m: 0, y: 0 };
  let colourRated = 0;
  for (const s of perSheet) {
    sum.k += s.k; sum.c += s.c; sum.m += s.m; sum.y += s.y;
    // a tri-colour cartridge runs out when its fullest colour does
    colourRated += Math.max(s.c, s.m, s.y) / ISO;
  }
  const n = Math.max(1, perSheet.length), cp = Math.max(1, copies);
  const blackPages = (sum.k / ISO) * cp, colourPages = colourRated * cp;
  const blackCost = (blackPages / Math.max(1, p.blackYield)) * p.blackPrice, colourCost = (colourPages / Math.max(1, p.colourYield)) * p.colourPrice;
  const paperCost = paperSheets * p.paperPrice;
  return { sides: perSheet.length * cp, blackPages, colourPages, blackCost, colourCost, paperCost, total: blackCost + colourCost + paperCost, avg: { k: sum.k / n, c: sum.c / n, m: sum.m / n, y: sum.y / n } };
}

/** What a sheet's measured ink depends on: the sheet itself (which pages, where) and how it is drawn. Choosing other
 *  pages, copies or a printer keeps the sheets already measured. A header or footer is left out: a line of small grey
 *  text is a rounding error in ink, and typing one should not measure every sheet again. */
export function inkKey(sh: Sheet, o: PrintOpts): string {
  const { header: _h, footer: _f, paint, skip: _k, which: _w, range: _r, subset: _s, reverse: _v, area: _a, areaAll: _aa, copies: _c, duplex: _d, collate: _co, printer: _p, quality: _q, ...look } = o;
  const here = new Set(sh.cells.map(c => c.i));
  return JSON.stringify([sh, look, (paint ?? []).filter(m => here.has(m.i))]);
}
