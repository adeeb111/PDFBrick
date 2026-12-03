// Charts for Sheets: bar, line and pie, drawn as SVG from a range of cells. The same picture
// shows on the sheet, goes into the PDF and becomes a brick for documents and slides.
import { t, tn } from '../i18n/i18n';
import { parseSafeXml } from '../formats/zip';

const byLocal = (el: Document | Element, n: string) => [...el.getElementsByTagName('*')].filter(e => e.localName === n);

export type ChartType = 'bar' | 'line' | 'pie';
/** A blank cell is null: a line has a gap there and a bar is left out, never a made-up zero. */
export interface ChartData { labels: string[]; series: { name: string; values: (number | null)[] }[]; /** written after each axis number (%) */ unit?: string }
export interface Chart { id: string; type: ChartType; title: string; range: { r: number; c: number; r2: number; c2: number }; x: number; y: number; w: number; h: number }

export const PALETTE = ['#A6321F', '#3F6E95', '#3B7A57', '#B7791F', '#6B5CA5', '#5B6270'];

/**
 * Reads a block of cells: when the first row is text it names the series, when the first
 * column is text it labels the points. Everything else is read as numbers (blank = no point).
 */
export function chartData(cells: string[][], num: (s: string) => number | null): ChartData {
  if (!cells.length || !cells[0].length) return { labels: [], series: [] };
  const isText = (s: string) => s.trim() !== '' && num(s) === null;
  const headRow = cells[0].slice(1).some(isText) || (cells[0].length === 1 && isText(cells[0][0]));
  const labelCol = cells.slice(headRow ? 1 : 0).some(r => isText(r[0] ?? ''));
  const body = cells.slice(headRow ? 1 : 0), c0 = labelCol ? 1 : 0;
  const labels = body.map((r, i) => (labelCol ? r[0] : String(i + 1)));
  // nothing to draw when no cell holds a number
  if (!body.some(r => r.slice(c0).some(v => num(v) !== null))) return { labels: [], series: [] };
  const series = [];
  // as many series as the widest row has columns (a ragged range keeps its longer rows)
  const width = Math.max(...cells.map(r => r.length));
  for (let c = c0; c < width; c++) series.push({ name: headRow ? cells[0][c] ?? t('Series {n}', { n: c - c0 + 1 }) : t('Series {n}', { n: c - c0 + 1 }), values: body.map(r => num(r[c] ?? '')) });
  return { labels, series };
}

/** A tidy step for an axis: 1, 2 or 5 times a power of ten. */
export function niceStep(max: number, ticks = 5): number {
  if (max <= 0) return 1;
  const raw = max / ticks, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
/** An axis number with as many decimals as the step needs: steps of 0.0002 read 0.0002, 0.0004, not 0, 0, 0. */
const fmt = (n: number, step = 1) => {
  // thousands and millions keep as many decimals as the step needs (1.2k and 1.24k, never two 1.2k ticks)
  const short = (div: number, unit: string) => `${+(n / div).toFixed(Math.min(6, Math.max(1, -Math.floor(Math.log10(step / div)))))}${unit}`;
  if (Math.abs(n) >= 1e6) return short(1e6, 'M');
  if (Math.abs(n) >= 1e3) return short(1e3, 'k');
  const dp = Math.min(12, Math.max(2, -Math.floor(Math.log10(step)) + 1));
  return `${+n.toFixed(dp)}`;
};
const legendRows = (n: number, W: number) => Math.ceil(n / Math.max(1, Math.floor((W - 20) / 96)));
const FONT = 'font-family="Inter, Segoe UI, Noto Sans, sans-serif"';

export function chartSvg(type: ChartType, d: ChartData, title: string, W: number, H: number): string {
  const names = type === 'pie' ? d.labels : d.series.map(s => s.name);
  const top = title ? 34 : 14, legendH = d.series.length > 1 || type === 'pie' ? 8 + 14 * legendRows(names.length, W) : 0;
  const head = title ? `<text x="${W / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="#1C1E22">${esc(title)}</text>` : '';
  let body = '';
  if (!d.series.length || !d.labels.length) body = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5B6270">${esc(t('Select numbers to chart'))}</text>`;
  else if (type === 'pie') {
    // a pie shows one series of parts of a whole: what it cannot show is said on the chart, never dropped quietly
    const raw = d.series[0].values, vals = raw.map(v => (v !== null && v > 0 ? v : 0)), total = vals.reduce((a, b) => a + b, 0) || 1;
    const neg = d.labels.filter((_, i) => (raw[i] ?? 0) < 0), notes: string[] = [];
    if (d.series.length > 1) notes.push(tn(d.series.length - 1, 'Only {name} is shown; a pie draws one series ({n} more not drawn).', 'Only {name} is shown; a pie draws one series ({n} more not drawn).', { name: d.series[0].name }));
    if (neg.length) notes.push(t('Negative values cannot be slices and are left out: {names}.', { names: neg.slice(0, 3).join(', ') + (neg.length > 3 ? '…' : '') }));
    const noteH = notes.length * 13;
    const cx = W / 2, cy = top + noteH + (H - top - noteH - legendH) / 2, r = Math.max(10, Math.min(W, H - top - noteH - legendH) / 2 - 8);
    body += notes.map((n, i) => `<text x="${W / 2}" y="${top + 10 + i * 13}" text-anchor="middle" font-size="10" fill="#8A4B0F">${esc(n)}</text>`).join('');
    let a = -Math.PI / 2;
    body += vals.map((v, i) => {
      const da = (v / total) * Math.PI * 2, a2 = a + da;
      const p = (ang: number) => `${(cx + r * Math.cos(ang)).toFixed(1)} ${(cy + r * Math.sin(ang)).toFixed(1)}`;
      const path = da >= Math.PI * 2 - 1e-6 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${PALETTE[i % PALETTE.length]}"/>`
        : `<path d="M${cx} ${cy} L${p(a)} A${r} ${r} 0 ${da > Math.PI ? 1 : 0} 1 ${p(a2)} Z" fill="${PALETTE[i % PALETTE.length]}" stroke="#fff" stroke-width="1.5"/>`;
      const mid = a + da / 2, pct = Math.round((v / total) * 100);
      const lab = pct >= 6 ? `<text x="${(cx + r * 0.62 * Math.cos(mid)).toFixed(1)}" y="${(cy + r * 0.62 * Math.sin(mid) + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">${pct}%</text>` : '';
      a = a2; return path + lab;
    }).join('');
    body += legend(names, W, H);
  } else {
    const L = 44, R = 12, B = 26 + legendH, T = top + 6, pw = W - L - R, ph = H - T - B;
    let max = 0, min = 0;
    for (const s of d.series) for (const v of s.values) if (v !== null) { if (v > max) max = v; if (v < min) min = v; }
    const step = niceStep(max - min || 1), lo = Math.floor(min / step) * step;
    // the axis always spans at least one step: a series whose values are all the same still draws
    let hi = Math.ceil(max / step) * step || step;
    if (!(hi > lo)) hi = lo + step;
    const y = (v: number) => T + ph - ((v - lo) / (hi - lo)) * ph;
    for (let v = lo; v <= hi + step / 2; v += step) body += `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#E3E6EB"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#5B6270">${fmt(v, step)}${esc(d.unit ?? '')}</text>`;
    const n = d.labels.length, slot = pw / n, every = Math.ceil(n / Math.max(1, Math.floor(pw / 56)));
    d.labels.forEach((l, i) => { if (i % every === 0) body += `<text x="${(L + slot * (i + 0.5)).toFixed(1)}" y="${T + ph + 16}" text-anchor="middle" font-size="10" fill="#5B6270">${esc(l.length > 12 ? `${l.slice(0, 11)}…` : l)}</text>`; });
    if (type === 'bar') {
      const k = d.series.length, bw = Math.max(2, (slot * 0.72) / k);
      d.series.forEach((s, si) => s.values.forEach((v, i) => {
        if (v === null) return;
        const x = L + slot * i + slot * 0.14 + bw * si, y0 = y(Math.max(0, v)), y1 = y(Math.min(0, v));
        body += `<rect x="${x.toFixed(1)}" y="${y0.toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${Math.max(0.5, y1 - y0).toFixed(1)}" rx="1.5" fill="${PALETTE[si % PALETTE.length]}"/>`;
      }));
    } else {
      d.series.forEach((s, si) => {
        // a blank cell breaks the line into pieces
        const pts: string[] = [], runs: string[][] = [[]];
        s.values.forEach((v, i) => { if (v === null) { if (runs[runs.length - 1].length) runs.push([]); return; } const p = `${(L + slot * (i + 0.5)).toFixed(1)},${y(v).toFixed(1)}`; pts.push(p); runs[runs.length - 1].push(p); });
        for (const run of runs) if (run.length > 1) body += `<polyline points="${run.join(' ')}" fill="none" stroke="${PALETTE[si % PALETTE.length]}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
        if (n <= 40 || runs.some(r => r.length === 1)) body += pts.map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="2.6" fill="${PALETTE[si % PALETTE.length]}"/>`).join('');
      });
    }
    body += `<line x1="${L}" x2="${W - R}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="#9AA1AD"/>`;
    if (legendH) body += legend(names, W, H);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONT}><rect width="${W}" height="${H}" fill="#fff"/>${head}${body}</svg>`;
}

/** Every name gets a key, in as many rows as it takes (colours repeat after six, so the key is what tells them apart). */
function legend(names: string[], W: number, H: number): string {
  const per = Math.max(1, Math.floor((W - 20) / 96)), rows = legendRows(names.length, W);
  return names.map((n, i) => {
    const row = Math.floor(i / per), inRow = Math.min(per, names.length - row * per), w = Math.min(120, (W - 20) / inRow);
    const x = (W - w * inRow) / 2 + (i % per) * w, yb = H - 7 - (rows - 1 - row) * 14;
    return `<rect x="${x.toFixed(1)}" y="${yb - 8}" width="9" height="9" rx="2" fill="${PALETTE[i % PALETTE.length]}"/><text x="${(x + 13).toFixed(1)}" y="${yb}" font-size="10" fill="#3F4652">${esc(n.length > 14 ? `${n.slice(0, 13)}…` : n)}</text>`;
  }).join('');
}

/** The chart as a PNG data URL (for PDFs and bricks). */
export async function chartPng(svg: string, scale = 2): Promise<{ src: string; w: number; h: number }> {
  const m = /width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/.exec(svg)!, w = Number(m[1]), h = Number(m[2]);
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return { src: c.toDataURL('image/png'), w, h };
}

/** An Office chart (a PowerPoint slide's or an Excel sheet's chart part) drawn by this chart engine: bar, line or pie, from the categories and
 *  numbers saved in it. Null when it holds nothing to draw. */
export function chartFromXml(src: string, W: number, H: number, cellsOf?: (ref: string) => string[]): string | null {
  let d: Document; try { d = parseSafeXml(src); } catch { return null; }
  const plot = byLocal(d, 'plotArea')[0]; if (!plot) return null;
  const kindEl = [...plot.children].find(e => /Chart$/.test(e.localName)); if (!kindEl) return null;
  const type = /^(pie|doughnut|pie3D)Chart$/.test(kindEl.localName) ? 'pie' : /^(line|line3D|area|area3D|scatter|radar)Chart$/.test(kindEl.localName) ? 'line' : 'bar';
  /* (a chart with no values kept in it, as some programs save them, reads them from the cells its formula names) */
  const pts = (e: Element | undefined) => { const out: string[] = []; if (!e) return out;
    if (!byLocal(e, 'pt').length && cellsOf) { const f = byLocal(e, 'f')[0]?.textContent; return f ? cellsOf(f).slice(0, 10000) : out; } /* an index past what a chart can show (a damaged or hostile file) is left out, never an array that size */
    for (const p of byLocal(e, 'pt')) { const i = Number(p.getAttribute('idx') ?? out.length); if (Number.isInteger(i) && i >= 0 && i < 10000) out[i] = byLocal(p, 'v')[0]?.textContent ?? ''; } return out; };
  const sers = byLocal(kindEl, 'ser');
  const labels = pts(sers[0] ? (byLocal(sers[0], 'cat')[0] ?? byLocal(sers[0], 'xVal')[0]) : undefined);
  const nameOf = (sr: Element, i: number) => { const tx = byLocal(sr, 'tx')[0]; const v = tx ? byLocal(tx, 'v')[0]?.textContent : undefined; if (v) return v; const f = tx && cellsOf ? byLocal(tx, 'f')[0]?.textContent : undefined; return (f ? cellsOf!(f)[0] : '') || `Series ${i + 1}`; };
  const series = sers.map((sr, i) => ({ name: nameOf(sr, i), values: pts(byLocal(sr, 'val')[0] ?? byLocal(sr, 'yVal')[0]).map(v => (v === '' || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v))) }));
  if (!series.some(x => x.values.some(v => v !== null))) return null;
  const n = Math.max(labels.length, ...series.map(x => x.values.length));
  const title = byLocal(byLocal(d, 'title')[0] ?? d.createElement('x'), 't').map(e => e.textContent ?? '').join('');
  return chartSvg(type, { labels: Array.from({ length: n }, (_, i) => labels[i] ?? String(i + 1)), series: series.map(x => ({ ...x, values: Array.from({ length: n }, (_, i) => x.values[i] ?? null) })) }, title, Math.max(80, W), Math.max(60, H));
}
