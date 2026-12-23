// A chart as PowerPoint (and Word) keep their own: a DrawingML chart part with the numbers written into it, so the
// chart can be restyled there. Made from the same data Sheets' chart engine draws.
import { CHART_TYPES, histogram, type ChartOpts, type ChartSpec, type ChartType } from './chart';
export type { ChartSpec } from './chart';

const x = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart', A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

/** A chart kept with a picture of it (data-chart on the <img>), checked. */
export function readSpec(json: string | undefined): ChartSpec | null {
  if (!json || json.length > 4_000_000) return null;
  let raw: unknown; try { raw = JSON.parse(json); } catch { return null; }
  const s = raw as Partial<ChartSpec>;
  /* (only text and numbers are taken as text: an object written where a name goes is no name) */
  const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
  if (!s || typeof s !== 'object' || !CHART_TYPES.includes(s.type as ChartType) || !s.data || !Array.isArray(s.data.labels) || !Array.isArray(s.data.series)) return null;
  const labels = s.data.labels.slice(0, 10000).map(v => str(v).slice(0, 200));
  const series = s.data.series.slice(0, 60).filter(q => q && typeof q === 'object' && Array.isArray(q.values)).map(q => ({ name: str(q.name).slice(0, 200), values: q.values.slice(0, 10000).map(v => (typeof v === 'number' && Number.isFinite(v) ? v : null)) }));
  if (!series.length) return null;
  const o = (s.opts && typeof s.opts === 'object' ? s.opts : {}) as Record<string, unknown>, opts: ChartOpts = {};
  if (str(o.xTitle)) opts.xTitle = str(o.xTitle).slice(0, 200);
  if (str(o.yTitle)) opts.yTitle = str(o.yTitle).slice(0, 200);
  if (['bottom', 'top', 'right', 'none'].includes(o.legend as string)) opts.legend = o.legend as ChartOpts['legend'];
  if (o.labels === true) opts.labels = true;
  if (o.trend === true) opts.trend = true;
  if (['number', 'percent', 'currency'].includes(o.fmt as string)) opts.fmt = o.fmt as ChartOpts['fmt'];
  return { type: s.type as ChartType, title: str(s.title).slice(0, 200), data: { labels, series }, ...(Object.keys(opts).length ? { opts } : {}), ...(s.was === 'doughnut' || s.was === 'radar' || s.was === 'other' ? { was: s.was } : {}), ...(s.cut === true ? { cut: true } : {}) };
}

/** The chart part's XML. */
export function chartPart(spec: ChartSpec): string {
  /* a histogram goes out as its bins, a pie with the one series it can show */
  const s: ChartSpec = spec.type === 'histogram' ? { ...spec, data: histogram(spec.data) } : spec.type === 'pie' && spec.was !== 'doughnut' ? { ...spec, data: { ...spec.data, series: spec.data.series.slice(0, 1) } } : spec;
  const o = s.opts ?? {};
  const n = s.data.labels.length;
  const cat = `<c:cat><c:strLit><c:ptCount val="${n}"/>${s.data.labels.map((l, i) => `<c:pt idx="${i}"><c:v>${x(l)}</c:v></c:pt>`).join('')}</c:strLit></c:cat>`;
  const vals = (v: (number | null)[], tag = 'val') => `<c:${tag}><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${v.length}"/>${v.map((q, i) => (q === null ? '' : `<c:pt idx="${i}"><c:v>${q}</c:v></c:pt>`)).join('')}</c:numLit></c:${tag}>`;
  const scatter = s.type === 'scatter';
  /* a scatter chart's x: its first series when there are more, else the names when they are numbers, else 1, 2, 3 (as
     Sheets draws it) */
  const xs = scatter ? (s.data.series.length > 1 ? s.data.series[0].values : s.data.labels.every(l => l.trim() !== '' && Number.isFinite(Number(l))) ? s.data.labels.map(Number) : s.data.labels.map((_, i) => i + 1)) : [];
  const series = scatter && s.data.series.length > 1 ? s.data.series.slice(1) : s.data.series;
  const look = s.type === 'line' ? '<c:marker><c:symbol val="none"/></c:marker>' : scatter ? '<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr>' : '';
  const dots = o.labels ? '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>' : '';
  const trend = o.trend && s.was !== 'radar' && !['pie', 'stacked', 'histogram'].includes(s.type) ? '<c:trendline><c:trendlineType val="linear"/><c:dispRSqr val="0"/><c:dispEq val="0"/></c:trendline>' : '';
  const ser = series.map((q, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${x(q.name || `Series ${i + 1}`)}</c:v></c:tx>${look}${dots}${trend}${scatter ? `${vals(xs, 'xVal')}${vals(q.values, 'yVal')}<c:smooth val="0"/>` : `${cat}${vals(q.values)}${s.type === 'line' && s.was !== 'radar' ? '<c:smooth val="0"/>' : ''}`}</c:ser>`).join('');
  const axes = `<c:axId val="11"/><c:axId val="12"/>`;
  const plot = s.type === 'pie' && s.was === 'doughnut' ? `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="50"/></c:doughnutChart>`
    : s.type === 'line' && s.was === 'radar' ? `<c:radarChart><c:radarStyle val="marker"/><c:varyColors val="0"/>${ser}${axes}</c:radarChart>`
    : s.type === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`
    : s.type === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${axes}</c:lineChart>`
      : s.type === 'area' ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}${axes}</c:areaChart>`
        : scatter ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${axes}</c:scatterChart>`
          : `<c:barChart><c:barDir val="${s.type === 'hbar' ? 'bar' : 'col'}"/><c:grouping val="${s.type === 'stacked' ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="${s.type === 'histogram' ? 0 : 80}"/>${s.type === 'stacked' ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>`;
  const flip = s.type === 'hbar';
  const axTitle = (v?: string) => (v ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${x(v)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : '');
  const code = o.fmt === 'percent' ? '0%' : o.fmt === 'currency' ? '"$"#,##0' : o.fmt === 'number' ? '#,##0.00' : 'General';
  const key = o.legend === 'none' ? '' : `<c:legend><c:legendPos val="${o.legend === 'right' ? 'r' : o.legend === 'top' ? 't' : 'b'}"/><c:overlay val="0"/></c:legend>`;
  const ax = s.type === 'pie' ? '' : `${scatter ? '<c:valAx>' : '<c:catAx>'}<c:axId val="11"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${flip ? 'l' : 'b'}"/>${axTitle(flip ? o.yTitle : o.xTitle)}<c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="12"/>${scatter ? '<c:crossBetween val="midCat"/></c:valAx>' : '</c:catAx>'}<c:valAx><c:axId val="12"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${flip ? 'b' : 'l'}"/><c:majorGridlines/>${axTitle(flip ? o.xTitle : o.yTitle)}<c:numFmt formatCode="${x(code)}" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="11"/><c:crossBetween val="between"/></c:valAx>`;
  const title = s.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${x(s.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${plot}${ax}</c:plotArea>${key}<c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
}
