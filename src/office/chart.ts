// Charts for Sheets: bar, line and pie, drawn as SVG from a range of cells. The same picture
// shows on the sheet, goes into the PDF and becomes a brick for documents and slides.
import { locale, t, tn } from '../i18n/i18n';
import { parseSafeXml } from '../formats/zip';

const byLocal = (el: Document | Element, n: string) => [...el.getElementsByTagName('*')].filter(e => e.localName === n);

export type ChartType = 'bar' | 'hbar' | 'stacked' | 'line' | 'area' | 'scatter' | 'pie' | 'histogram';
/** A kind of chart's name, as offered. */
export const chartName = (k: ChartType) => ({ bar: t('Column'), hbar: t('Bar'), stacked: t('Stacked column'), line: t('Line'), area: t('Area'), scatter: t('Scatter'), pie: t('Pie'), histogram: t('Histogram') })[k];
/** Every kind of chart, in the order they are offered. */
export const CHART_TYPES: ChartType[] = ['bar', 'hbar', 'stacked', 'line', 'area', 'scatter', 'pie', 'histogram'];
/** A blank cell is null: a line has a gap there and a bar is left out, never a made-up zero. */
export interface ChartData { labels: string[]; series: { name: string; values: (number | null)[] }[]; /** written after each axis number (%) */ unit?: string }
export interface Chart { id: string; type: ChartType; title: string; range: { r: number; c: number; r2: number; c2: number }; x: number; y: number; w: number; h: number; opts?: ChartOpts }

export const PALETTE = ['#A6321F', '#3F6E95', '#3B7A57', '#B7791F', '#6B5CA5', '#5B6270'];

/**
 * Reads a block of cells: when the first row is text it names the series, when the first
 * column is text it labels the points. Everything else is read as numbers (blank = no point).
 */
export function chartData(cells: string[][], num: (s: string) => number | null): ChartData {
  /* (empty rows at the end are no categories: a chart can cover room its block grows into) */
  let end = cells.length; while (end > 1 && cells[end - 1].every(v => !v.trim())) end--;
  cells = cells.slice(0, end);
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
  const width = cells.reduce((m, r) => Math.max(m, r.length), 0);
  for (let c = c0; c < width; c++) series.push({ name: headRow ? cells[0][c] || t('Series {n}', { n: c - c0 + 1 }) : t('Series {n}', { n: c - c0 + 1 }), values: body.map(r => num(r[c] ?? '')) });
  return { labels, series };
}

/** A tidy step for an axis: 1, 2 or 5 times a power of ten. */
export function niceStep(max: number, ticks = 5): number {
  if (!(max > 0)) return 1;
  /* tiny values (down to subnormal ones) would make the power of ten 0 */
  if (max < 1e-290) return 1e-290;
  const raw = max / ticks, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** The tick values from lo to hi. Counted, not added up, so a step too small to change a large number (1e16 + 0.5) cannot loop for ever. */
export function ticks(lo: number, hi: number, step: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= 60; i++) {
    const v = lo + i * step;
    if (!(v <= hi + step / 2)) break;
    if (out.length && v === out[out.length - 1]) continue;
    out.push(v);
  }
  return out.length ? out : [lo];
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
const least = (l: number[]) => l.reduce((m, v) => (v < m ? v : m), Infinity), most = (l: number[]) => l.reduce((m, v) => (v > m ? v : m), -Infinity);
const legendRows = (n: number, W: number) => Math.ceil(n / Math.max(1, Math.floor((W - 20) / 96)));
const FONT = 'font-family="Inter, Segoe UI, Noto Sans, sans-serif"';

/** How a chart looks beyond its kind: axis titles, where its key goes, values on the points, a trend line and how its
 *  numbers read. */
export interface ChartOpts { xTitle?: string; yTitle?: string; legend?: 'bottom' | 'top' | 'right' | 'none'; labels?: boolean; trend?: boolean; fmt?: 'general' | 'number' | 'percent' | 'currency'; /** read from an Office file: its bars, lines or areas on top of one another, or as shares of 100% */ stack?: 'sum' | 'share' }

/** A number as the chart's format shows it. */
function fmtAs(n: number, step: number, f: ChartOpts['fmt']): string {
  if (f === 'percent') return `${+(n * 100).toFixed(Math.min(6, Math.max(0, -Math.floor(Math.log10(step * 100)) + 1)))}%`;
  if (f === 'currency') return `${n < 0 ? '-' : ''}$${fmt(Math.abs(n), step)}`;
  if (f === 'number' && Math.abs(n) < 1e3) return n.toLocaleString(locale(), { maximumFractionDigits: 2 });
  return fmt(n, step);
}

/** Many numbers in bins of equal width (Scott's rule, as Excel's histogram): one series of counts. */
export function histogram(d: ChartData): ChartData {
  const all = d.series.flatMap(s => s.values).filter((v): v is number => v !== null);
  if (!all.length) return { labels: [], series: [] };
  const lo = least(all), hi = most(all), n = all.length;
  const mean = all.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  let k = hi > lo && sd > 0 ? Math.ceil((hi - lo) / (3.49 * sd / Math.cbrt(n))) : 1;
  k = Math.max(1, Math.min(50, k));
  const w = (hi - lo) / k || 1, counts = new Array<number>(k).fill(0);
  for (const v of all) counts[Math.min(k - 1, Math.floor((v - lo) / w))]++;
  const step = niceStep(w * k);
  const labels = counts.map((_, i) => `${fmt(lo + i * w, step / 10)}–${fmt(lo + (i + 1) * w, step / 10)}`);
  return { labels, series: [{ name: t('Count'), values: counts }] };
}

/** A straight line through points by least squares: its value at x, or null when it cannot be drawn. */
export function trendOf(xs: number[], ys: (number | null)[]): ((x: number) => number) | null {
  const p = xs.map((x, i) => [x, ys[i]] as const).filter((q): q is readonly [number, number] => q[1] !== null);
  if (p.length < 2) return null;
  const mx = p.reduce((a, q) => a + q[0], 0) / p.length, my = p.reduce((a, q) => a + q[1], 0) / p.length;
  const sxx = p.reduce((a, q) => a + (q[0] - mx) ** 2, 0); if (!sxx) return null;
  const b = p.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / sxx;
  return x => my + b * (x - mx);
}

export function chartSvg(type: ChartType, d: ChartData, title: string, W: number, H: number, o: ChartOpts = {}): string {
  // numbers near the largest there are drawn at a size whose sums stay finite (no axis can tell them apart anyway)
  if (d.series.some(s => s.values.some(v => v !== null && Math.abs(v) > 1e300))) d = { ...d, series: d.series.map(s => ({ ...s, values: s.values.map(v => (v === null ? v : Math.max(-1e300, Math.min(1e300, v)))) })) };
  if (type === 'histogram') d = histogram(d);
  /* an Office chart stacked in a kind Sheets has no stacked form of: shares of each category's total, and lines and
     areas each on top of the one before */
  if (o.stack === 'share') {
    const all = d.labels.map((_, i) => d.series.reduce((a, s) => a + Math.abs(s.values[i] ?? 0), 0));
    d = { ...d, series: d.series.map(s => ({ ...s, values: s.values.map((v, i) => (v === null ? v : all[i] ? v / all[i] : 0)) })) }; o = { ...o, fmt: 'percent', labels: false };
  }
  const piled = !!o.stack && (type === 'line' || type === 'area');
  if (piled) { const sum = d.labels.map(() => 0); d = { ...d, series: d.series.map(s => ({ ...s, values: sum.map((_, i) => (sum[i] += s.values[i] ?? 0)) })) }; }
  /* a scatter plots numbers against numbers: the labels when they are numbers, otherwise the first series */
  let xs: number[] | null = null;
  if (type === 'scatter') {
    // (two or more series: the first is the x values, as Excel takes a block of numbers; one: its labels when they are
    // numbers, else 1, 2, 3)
    const lab = d.labels.map(l => Number(String(l).replace(/[,\s]/g, '')));
    if (d.series.length >= 2) { xs = d.series[0].values.map(v => v ?? NaN); d = { ...d, series: d.series.slice(1) }; }
    else if (d.labels.length && lab.every(Number.isFinite)) xs = lab;
    else xs = d.labels.map((_, i) => i + 1);
  }
  const names = type === 'pie' ? d.labels : d.series.map(s => s.name);
  const showKey = o.legend ? o.legend !== 'none' : d.series.length > 1 || type === 'pie';
  const where = showKey ? o.legend && o.legend !== 'none' ? o.legend : 'bottom' : 'none';
  const keyW = where === 'right' ? Math.min(150, Math.max(70, W * 0.28)) : 0;
  const keyH = where === 'bottom' || where === 'top' ? 8 + 14 * legendRows(names.length, W) : 0;
  const top = (title ? 34 : 14) + (where === 'top' ? keyH : 0);
  const head = title ? `<text x="${(W - keyW) / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="#1C1E22">${esc(title)}</text>` : '';
  const key = where === 'none' ? '' : where === 'right' ? legendRight(names, W, keyW, top, H) : legend(names, W, where === 'top' ? (title ? 34 : 14) + keyH - 4 : H);
  let body = '';
  if (type === 'scatter' && xs && !xs.some(Number.isFinite)) d = { ...d, series: [] };
  if (!d.series.length || !d.labels.length) body = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5B6270">${esc(t('Select numbers to chart'))}</text>`;
  else if (type === 'pie') {
    // a pie shows one series of parts of a whole: what it cannot show is said on the chart, never dropped quietly
    const raw = d.series[0].values, vals = raw.map(v => (v !== null && v > 0 ? v : 0)), total = vals.reduce((a, b) => a + b, 0) || 1;
    const neg = d.labels.filter((_, i) => (raw[i] ?? 0) < 0), notes: string[] = [];
    if (d.series.length > 1) notes.push(tn(d.series.length - 1, 'Only {name} is shown; a pie draws one series ({n} more not drawn).', 'Only {name} is shown; a pie draws one series ({n} more not drawn).', { name: d.series[0].name }));
    if (!vals.some(v => v > 0)) notes.push(t('No value above zero, so there are no slices to draw.'));
    if (neg.length) notes.push(t('Negative values cannot be slices and are left out: {names}.', { names: neg.slice(0, 3).join(', ') + (neg.length > 3 ? '…' : '') }));
    const noteH = notes.length * 13, legendH = where === 'bottom' ? keyH : 0, PW = W - keyW;
    const cx = PW / 2, cy = top + noteH + (H - top - noteH - legendH) / 2, r = Math.max(10, Math.min(PW, H - top - noteH - legendH) / 2 - 8);
    body += notes.map((n, i) => `<text x="${PW / 2}" y="${top + 10 + i * 13}" text-anchor="middle" font-size="10" fill="#8A4B0F">${esc(n)}</text>`).join('');
    let a = -Math.PI / 2;
    body += vals.map((v, i) => {
      const da = (v / total) * Math.PI * 2, a2 = a + da;
      const p = (ang: number) => `${(cx + r * Math.cos(ang)).toFixed(1)} ${(cy + r * Math.sin(ang)).toFixed(1)}`;
      const path = da >= Math.PI * 2 - 1e-6 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${PALETTE[i % PALETTE.length]}"/>`
        : `<path d="M${cx} ${cy} L${p(a)} A${r} ${r} 0 ${da > Math.PI ? 1 : 0} 1 ${p(a2)} Z" fill="${PALETTE[i % PALETTE.length]}" stroke="#fff" stroke-width="1.5"/>`;
      const mid = a + da / 2, pct = Math.round((v / total) * 100);
      const shown = o.labels ? fmtAs(v, 1, o.fmt) : `${pct}%`;
      const lab = pct >= 6 ? `<text x="${(cx + r * 0.62 * Math.cos(mid)).toFixed(1)}" y="${(cy + r * 0.62 * Math.sin(mid) + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">${esc(shown)}</text>` : '';
      a = a2; return path + lab;
    }).join('');
  } else {
    const flip = type === 'hbar', stacked = type === 'stacked' || (flip && !!o.stack), n = d.labels.length;
    const longest = d.labels.reduce((m, l) => Math.max(m, Math.min(16, String(l).length)), 0);
    const L = (flip ? Math.min(W * 0.35, 12 + longest * 6) : 44) + (o.yTitle ? 16 : 0), R = 12 + keyW;
    const B = 26 + (where === 'bottom' ? keyH : 0) + (o.xTitle ? 16 : 0), T = top + 6 + (o.labels ? 8 : 0);
    const pw = Math.max(10, W - L - R), ph = Math.max(10, H - T - B);
    /* the value range: stacked bars by their totals above and below zero */
    let max = 0, min = 0;
    if (stacked) for (let i = 0; i < n; i++) { let up = 0, dn = 0; for (const s of d.series) { const v = s.values[i]; if (v !== null && v !== undefined) { if (v > 0) up += v; else dn += v; } } max = Math.max(max, up); min = Math.min(min, dn); }
    else for (const s of d.series) for (const v of s.values) if (v !== null) { if (v > max) max = v; if (v < min) min = v; }
    if (type === 'scatter') for (const s of d.series) for (const v of s.values) if (v !== null && v < min) min = v;

    const step = niceStep(max - min || 1), lo = Math.floor(min / step) * step;
    // the axis always spans at least one step: a series whose values are all the same still draws. A series all below
    // zero ends at 0, with no empty band above it
    let hi = Math.ceil(max / step) * step;
    if (!(hi > lo)) hi = lo + step;
    /* the value axis runs up the chart, or across it for horizontal bars */
    const vPos = (v: number) => (flip ? L + ((v - lo) / (hi - lo)) * pw : T + ph - ((v - lo) / (hi - lo)) * ph);
    for (const v of ticks(lo, hi, step)) {
      const p = vPos(v).toFixed(1), txt = `${fmtAs(v, step, o.fmt)}${esc(d.unit ?? '')}`;
      body += flip ? `<line x1="${p}" x2="${p}" y1="${T}" y2="${T + ph}" stroke="#E3E6EB"/><text x="${p}" y="${T + ph + 14}" text-anchor="middle" font-size="10" fill="#5B6270">${txt}</text>`
        : `<line x1="${L}" x2="${L + pw}" y1="${p}" y2="${p}" stroke="#E3E6EB"/><text x="${L - 6}" y="${(Number(p) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#5B6270">${txt}</text>`;
    }
    const color = (si: number) => PALETTE[si % PALETTE.length];
    const label = (x: number, y: number, v: number, anchor = 'middle') => (o.labels ? `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-size="9" fill="#3F4652">${esc(fmtAs(v, step / 10, o.fmt))}</text>` : '');
    if (type === 'scatter') {
      /* the x axis is a number axis too */
      const X = xs!.filter(Number.isFinite), xlo0 = least(X), xhi0 = most(X), xstep = niceStep(xhi0 - xlo0 || 1), xlo = Math.floor(xlo0 / xstep) * xstep;
      let xhi = Math.ceil(xhi0 / xstep) * xstep; if (!(xhi > xlo)) xhi = xlo + xstep;
      const xPos = (v: number) => L + ((v - xlo) / (xhi - xlo)) * pw;
      for (const v of ticks(xlo, xhi, xstep)) body += `<text x="${xPos(v).toFixed(1)}" y="${T + ph + 16}" text-anchor="middle" font-size="10" fill="#5B6270">${fmt(v, xstep)}</text>`;
      d.series.forEach((s, si) => {
        s.values.forEach((v, i) => { const x = xs![i]; if (v === null || !Number.isFinite(x)) return; body += `<circle cx="${xPos(x).toFixed(1)}" cy="${vPos(v).toFixed(1)}" r="3.2" fill="${color(si)}"/>${label(xPos(x), vPos(v) - 6, v)}`; });
        const f = o.trend ? trendOf(xs!, s.values.map((v, i) => (Number.isFinite(xs![i]) ? v : null))) : null;
        if (f) body += `<line x1="${xPos(xlo0).toFixed(1)}" y1="${vPos(f(xlo0)).toFixed(1)}" x2="${xPos(xhi0).toFixed(1)}" y2="${vPos(f(xhi0)).toFixed(1)}" stroke="${color(si)}" stroke-width="1.4" stroke-dasharray="5 4"/>`;
      });
    } else {
      const slot = (flip ? ph : pw) / n, every = Math.ceil(n / Math.max(1, Math.floor((flip ? ph / 14 : pw / 56))));
      /* horizontal bars list their first category at the bottom, as Excel draws them */
      const at = (i: number) => (flip ? n - 1 - i : i), mid = (i: number) => (flip ? T + slot * (at(i) + 0.5) : L + slot * (i + 0.5));
      d.labels.forEach((l, i) => {
        if (i % every) return;
        const s = esc(l.length > (flip ? 16 : 12) ? `${l.slice(0, flip ? 15 : 11)}…` : l);
        body += flip ? `<text x="${L - 6}" y="${(mid(i) + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#5B6270">${s}</text>` : `<text x="${mid(i).toFixed(1)}" y="${T + ph + 16}" text-anchor="middle" font-size="10" fill="#5B6270">${s}</text>`;
      });
      const bar = (i: number, a: number, b: number, lane: number, lanes: number, si: number, gap: number) => {
        const w = (slot * (1 - gap)) / lanes, start = (flip ? T : L) + slot * at(i) + (slot * gap) / 2 + w * lane;
        const p0 = vPos(Math.min(a, b)), p1 = vPos(Math.max(a, b));
        return flip ? `<rect x="${p0.toFixed(1)}" y="${start.toFixed(1)}" width="${Math.max(0.5, p1 - p0).toFixed(1)}" height="${Math.max(1, w - 1).toFixed(1)}" rx="1.5" fill="${color(si)}"/>`
          : `<rect x="${start.toFixed(1)}" y="${p1.toFixed(1)}" width="${Math.max(1, w - 1).toFixed(1)}" height="${Math.max(0.5, p0 - p1).toFixed(1)}" rx="${type === 'histogram' ? 0 : 1.5}" fill="${color(si)}"/>`;
      };
      if (type === 'bar' || type === 'hbar' || type === 'histogram') {
        const k = d.series.length, gap = type === 'histogram' ? 0.02 : 0.28;
        d.series.forEach((s, si) => s.values.forEach((v, i) => {
          if (v === null) return;
          body += bar(i, 0, v, si, k, si, gap);
          const w = (slot * (1 - gap)) / k, c = (flip ? T : L) + slot * at(i) + (slot * gap) / 2 + w * (si + 0.5);
          body += flip ? label(vPos(v) + (v >= 0 ? 4 : -4), c + 3, v, v >= 0 ? 'start' : 'end') : label(c, vPos(v) + (v >= 0 ? -3 : 11), v);
        }));
      } else if (stacked) {
        for (let i = 0; i < n; i++) {
          let up = 0, dn = 0;
          d.series.forEach((s, si) => { const v = s.values[i]; if (v === null || v === undefined || !v) return; const a = v > 0 ? up : dn, b = a + v; if (v > 0) up = b; else dn = b; body += bar(i, a, b, 0, 1, si, 0.28); });
          if (o.labels && (up || dn)) body += flip ? label(vPos(up) + 4, mid(i) + 3, up + dn, 'start') : label(mid(i), vPos(up) - 3, up + dn);
        }
      } else {
        d.series.forEach((s, si) => {
          // a blank cell breaks the line into pieces
          const pts: string[] = [], runs: [number, number][][] = [[]];
          s.values.forEach((v, i) => { if (v === null) { if (runs[runs.length - 1].length) runs.push([]); return; } pts.push(`${mid(i).toFixed(1)},${vPos(v).toFixed(1)}`); runs[runs.length - 1].push([mid(i), vPos(v)]); });
          for (const run of runs) {
            const under = piled && si ? d.series[si - 1].values : null;
            if (under && type === 'area' && run.length > 1) body += `<polygon points="${[...run.map(q => `${q[0].toFixed(1)},${q[1].toFixed(1)}`), ...under.map((v, i) => `${mid(i).toFixed(1)},${vPos(v ?? 0).toFixed(1)}`).reverse()].join(' ')}" fill="${color(si)}" fill-opacity="0.28"/>`;
            else if (type === 'area' && run.length > 1) body += `<polygon points="${run[0][0].toFixed(1)},${vPos(Math.max(lo, Math.min(0, hi))).toFixed(1)} ${run.map(q => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')} ${run[run.length - 1][0].toFixed(1)},${vPos(Math.max(lo, Math.min(0, hi))).toFixed(1)}" fill="${color(si)}" fill-opacity="0.28"/>`;
            if (run.length > 1) body += `<polyline points="${run.map(q => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')}" fill="none" stroke="${color(si)}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
          }
          if ((type === 'line' && n <= 40) || runs.some(r => r.length === 1)) body += pts.map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="2.6" fill="${color(si)}"/>`).join('');
          s.values.forEach((v, i) => { if (v !== null) body += label(mid(i), vPos(v) - 6, v); });
        });
      }
      /* a trend line per series, along the categories (not for stacked bars, as in Excel) */
      if (o.trend && !stacked) d.series.forEach((s, si) => {
        const f = trendOf(s.values.map((_, i) => i), s.values); if (!f) return;
        const a = f(0), b = f(n - 1);
        body += flip ? `<line x1="${vPos(a).toFixed(1)}" y1="${mid(0).toFixed(1)}" x2="${vPos(b).toFixed(1)}" y2="${mid(n - 1).toFixed(1)}" stroke="${color(si)}" stroke-width="1.4" stroke-dasharray="5 4"/>`
          : `<line x1="${mid(0).toFixed(1)}" y1="${vPos(a).toFixed(1)}" x2="${mid(n - 1).toFixed(1)}" y2="${vPos(b).toFixed(1)}" stroke="${color(si)}" stroke-width="1.4" stroke-dasharray="5 4"/>`;
      });
    }
    /* the zero line */
    if (lo <= 0 && hi >= 0) body += flip ? `<line x1="${vPos(0).toFixed(1)}" x2="${vPos(0).toFixed(1)}" y1="${T}" y2="${T + ph}" stroke="#9AA1AD"/>` : `<line x1="${L}" x2="${L + pw}" y1="${vPos(0).toFixed(1)}" y2="${vPos(0).toFixed(1)}" stroke="#9AA1AD"/>`;
    if (o.xTitle) body += `<text x="${(L + pw / 2).toFixed(1)}" y="${T + ph + 32}" text-anchor="middle" font-size="11" fill="#3F4652">${esc(o.xTitle)}</text>`;
    if (o.yTitle) body += `<text transform="translate(12 ${(T + ph / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="11" fill="#3F4652">${esc(o.yTitle)}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONT}><rect width="${W}" height="${H}" fill="#fff"/>${head}${body}${d.series.length && d.labels.length ? key : ''}</svg>`;
}

/** The key as a column at the right of the chart: rows packed closer when the names do not fit the height, and when
 *  they still do not, the last row says how many more there are (so no series goes missing without a word). */
function legendRight(names: string[], W: number, keyW: number, top: number, H: number): string {
  const room = H - top - 8, step = Math.max(11, Math.min(15, Math.floor(room / Math.max(1, names.length))));
  const fit = Math.max(1, Math.floor(room / step)), all = names.length <= fit;
  const shown = all ? names : names.slice(0, Math.max(0, fit - 1)), rows = all ? names.length : shown.length + 1;
  const y0 = top + Math.max(0, (H - top - rows * step) / 2), fs = step < 13 ? 9 : 10, x = W - keyW;
  const key = shown.map((n, i) => `<rect x="${(x + 6).toFixed(1)}" y="${(y0 + i * step).toFixed(1)}" width="9" height="9" rx="2" fill="${PALETTE[i % PALETTE.length]}"/><text x="${(x + 19).toFixed(1)}" y="${(y0 + i * step + 8).toFixed(1)}" font-size="${fs}" fill="#3F4652">${esc(n.length > 18 ? `${n.slice(0, 17)}…` : n)}</text>`).join('');
  return all ? key : `${key}<text x="${(x + 6).toFixed(1)}" y="${(y0 + shown.length * step + 8).toFixed(1)}" font-size="${fs}" fill="#5B6270">${esc(t('+{n} more', { n: names.length - shown.length }))}</text>`;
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

/** A chart kept with a picture of it: its kind, title, numbers and look. `was`: the kind it has in the Office file when
 *  that is not one of these kinds (a ring and a radar are written as themselves; `other` cannot be). */
export interface ChartSpec { type: ChartType; title: string; data: ChartData; opts?: ChartOpts; was?: 'doughnut' | 'radar' | 'other'; /** made from only the first part of the cells asked for */ cut?: boolean }

/** An Office chart (a PowerPoint slide's or an Excel sheet's chart part) drawn by this chart engine: bar, line or pie, from the categories and
 *  numbers saved in it. Null when it holds nothing to draw. */
export function chartFromXml(src: string, W: number, H: number, cellsOf?: (ref: string, names?: boolean) => string[] | undefined): string | null {
  const c = chartSpecFromXml(src, cellsOf);
  return c ? chartSvg(c.type, c.data, c.title, Math.max(80, W), Math.max(60, H), c.opts) : null;
}

/** The cells a chart's formulas name, each once. */
export const chartRefs = (src: string): string[] => [...new Set([...src.matchAll(/<(?:\w+:)?f>([^<]*)<\//g)].map(m => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(?:apos|#39);/g, "'").replace(/&amp;/g, '&')))];
const oneLine = (f: string) => { const m = /\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(f.trim()); return !!m && (!m[3] || m[1] === m[3] || m[2] === m[4]); };
/** An Office chart's kind, title, numbers and look (null when it holds nothing to draw). */
export function chartSpecFromXml(src: string, cellsOf?: (ref: string, names?: boolean) => string[] | undefined): ChartSpec | null {
  let d: Document; try { d = parseSafeXml(src); } catch { return null; }
  const plot = byLocal(d, 'plotArea')[0]; if (!plot) return null;
  const kids = (e: Element | undefined, n: string) => (e ? [...e.children].filter(c => c.localName === n) : []);
  /* (a column chart with a line over it is two charts in one plot: the series of both are read) */
  const kindEls = [...plot.children].filter(e => /Chart$/.test(e.localName)), kindEl = kindEls[0]; if (!kindEl) return null;
  const kn = kindEl.localName, grouping = byLocal(kindEl, 'grouping')[0]?.getAttribute('val'), dir = byLocal(kindEl, 'barDir')[0]?.getAttribute('val');
  const type: ChartType = /^(pie|doughnut|pie3D|ofPie)Chart$/.test(kn) ? 'pie' : /^area(3D)?Chart$/.test(kn) ? 'area' : /^(scatter|bubble)Chart$/.test(kn) ? 'scatter' : /^(line|line3D|radar|stock)Chart$/.test(kn) ? 'line'
    : dir === 'bar' ? 'hbar' : /stacked/i.test(grouping ?? '') ? 'stacked' : 'bar';
  const stack: ChartOpts['stack'] = kindEls.length > 1 || type === 'pie' || type === 'scatter' ? undefined : grouping === 'percentStacked' ? 'share' : grouping === 'stacked' && type !== 'stacked' ? 'sum' : undefined;
  const was: ChartSpec['was'] = kindEls.length > 1 || stack ? 'other' : kn === 'doughnutChart' ? 'doughnut' : kn === 'radarChart' ? 'radar' : /^(pie|line|scatter)Chart$/.test(kn) || (kn === 'areaChart' && !/stacked/i.test(grouping ?? '')) || (kn === 'barChart' && !(dir === 'bar' && /stacked/i.test(grouping ?? '')) && grouping !== 'percentStacked') ? undefined : 'other';
  /* (in a workbook a chart follows its cells: the values kept in it are those of the last save, or none at all as some
     programs save them) */
  const pts = (e: Element | undefined, names = false) => { const out: string[] = []; if (!e) return out;
    const f = cellsOf ? byLocal(e, 'f')[0]?.textContent : undefined, n = byLocal(e, 'pt').length;
    /* (one row or column of cells: categories in several levels stay as the file has them) */
    if (f) { const now = cellsOf!(f, names); if (now && (!n || oneLine(f))) { if (n) while (now.length && now[now.length - 1] === '') now.pop(); return now.slice(0, 10000); } if (!n) return out; }
    /* an index past what a chart can show (a damaged or hostile file) is left out, never an array that size */
    for (const p of byLocal(e, 'pt')) { const i = Number(p.getAttribute('idx') ?? out.length); if (Number.isInteger(i) && i >= 0 && i < 10000) out[i] = byLocal(p, 'v')[0]?.textContent ?? ''; }
    /* (dates are kept as day numbers, 46023, with the format they show in) */
    const code = names && kids(e, 'numRef').length ? (byLocal(e, 'formatCode')[0]?.textContent ?? '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '') : '';
    const day0 = Date.UTC(1899, 11, 30) + (/^(1|true)$/.test(byLocal(d, 'date1904')[0]?.getAttribute('val') ?? '') ? 1462 * 864e5 : 0);
    return /[dy]/i.test(code) ? out.map(v => { const n = Number(v); return v !== '' && n >= 1 && n < 2_950_000 ? new Date(day0 + Math.floor(n) * 864e5).toISOString().slice(0, 10) : v; }) : out; };
  const toNum = (v: string | undefined) => (v === '' || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
  const sers = kindEls.flatMap(k => byLocal(k, 'ser'));
  const catOf = (sr: Element) => (kids(sr, 'cat')[0] ? pts(kids(sr, 'cat')[0], true) : pts(kids(sr, 'xVal')[0]));
  /* (the categories are the first series' that has any) */
  let labels: string[] = []; for (const sr of sers) { labels = catOf(sr); if (labels.length) break; }
  const nameOf = (sr: Element, i: number) => { const tx = kids(sr, 'tx')[0]; const f = tx && cellsOf ? byLocal(tx, 'f')[0]?.textContent : undefined; return (f && cellsOf!(f)?.[0]) || (tx && byLocal(tx, 'v')[0]?.textContent) || `Series ${i + 1}`; };
  let series = sers.map((sr, i) => ({ name: nameOf(sr, i), values: Array.from(pts(kids(sr, 'val')[0] ?? kids(sr, 'yVal')[0]), toNum) }));
  if (!series.some(x => x.values.some(v => v !== null))) return null;
  if (type === 'scatter' && series.length > 1) {
    /* several series against x: the x values are the first series here (as Sheets keeps a scatter). Series with x
       values of their own follow one another, each with blanks where the others' points are */
    const xOf = series.map((q, i) => { const c = catOf(sers[i]), v = Array.from(c, toNum); return v.some(n => n !== null) ? Array.from(q.values, (_, k) => v[k] ?? null) : q.values.map((_, k) => k + 1); });
    const longest = xOf.reduce((a, b) => (b.length > a.length ? b : a), xOf[0]);
    if (xOf.every(v => v.every((n, k) => n === longest[k]))) series = [{ name: 'X', values: longest }, ...series];
    else {
      const total = xOf.reduce((a, v) => a + v.length, 0); let at = 0;
      const spread = series.map(q => { const v: (number | null)[] = new Array(total).fill(null); q.values.forEach((n, k) => { v[at + k] = n; }); at += q.values.length; return { name: q.name, values: v }; });
      series = [{ name: 'X', values: xOf.flat() }, ...spread];
    }
    labels = [];
  }
  const n = Math.max(labels.length, ...series.map(x => x.values.length));
  const textOf = (e: Element | undefined) => (e ? byLocal(e, 't').map(q => q.textContent ?? '').join('') : '');
  /* (the chart's own title, never an axis's) */
  const title = textOf(kids(byLocal(d, 'chart')[0], 'title')[0]);
  const opts: ChartOpts = {}, axes = [...plot.children].filter(e => /Ax$/.test(e.localName));
  for (const ax of axes) {
    const text = textOf(kids(ax, 'title')[0]); if (!text) continue;
    const side = kids(ax, 'axPos')[0]?.getAttribute('val');
    if ((side === 'b' || side === 't') && !opts.xTitle) opts.xTitle = text.slice(0, 200); else if ((side === 'l' || side === 'r') && !opts.yTitle) opts.yTitle = text.slice(0, 200);
  }
  const key = byLocal(d, 'legend')[0], at = key ? kids(key, 'legendPos')[0]?.getAttribute('val') ?? 'r' : '';
  opts.legend = !key ? 'none' : at === 'b' ? 'bottom' : at === 't' ? 'top' : 'right';
  if (kindEls.some(k => byLocal(k, 'showVal').some(e => /^(1|true)$/.test(e.getAttribute('val') ?? '')))) opts.labels = true;
  if (stack) opts.stack = stack; else if (byLocal(kindEl, 'trendline').length) opts.trend = true;
  const code = kids(axes.filter(e => e.localName === 'valAx').at(-1), 'numFmt')[0]?.getAttribute('formatCode') ?? '';
  if (code.includes('%')) opts.fmt = 'percent'; else if (code.includes('$') && !/\[\$(?!\$)/.test(code)) opts.fmt = 'currency'; else if (/0\.0/.test(code)) opts.fmt = 'number';
  return { type, title, data: { labels: Array.from({ length: n }, (_, i) => labels[i] ?? String(i + 1)), series: series.map(x => ({ ...x, values: Array.from({ length: n }, (_, i) => x.values[i] ?? null) })) }, opts, ...(was ? { was } : {}) };
}
