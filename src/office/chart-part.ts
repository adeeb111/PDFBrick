// A chart as PowerPoint (and Word) keep their own: a DrawingML chart part with the numbers written into it, so the
// chart can be restyled there. Made from the same data Sheets' chart engine draws.
import type { ChartData, ChartType } from './chart';

const x = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart', A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

/** A chart kept with a picture of it (data-chart on the <img>): its kind, title and numbers, checked. */
export interface ChartSpec { type: ChartType; title: string; data: ChartData }
export function readSpec(json: string | undefined): ChartSpec | null {
  if (!json || json.length > 400_000) return null;
  let o: unknown; try { o = JSON.parse(json); } catch { return null; }
  const s = o as Partial<ChartSpec>;
  /* (only text and numbers are taken as text: an object written where a name goes is no name) */
  const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
  if (!s || typeof s !== 'object' || !['bar', 'hbar', 'stacked', 'line', 'area', 'pie', 'scatter'].includes(s.type as string) || !s.data || !Array.isArray(s.data.labels) || !Array.isArray(s.data.series)) return null;
  const labels = s.data.labels.slice(0, 2000).map(v => str(v).slice(0, 200));
  const series = s.data.series.slice(0, 60).filter(q => q && typeof q === 'object' && Array.isArray(q.values)).map(q => ({ name: str(q.name).slice(0, 200), values: q.values.slice(0, 2000).map(v => (typeof v === 'number' && Number.isFinite(v) ? v : null)) }));
  if (!series.length) return null;
  return { type: s.type as ChartType, title: str(s.title).slice(0, 200), data: { labels, series } };
}

/** The chart part's XML. */
export function chartPart(s: ChartSpec): string {
  const n = s.data.labels.length;
  const cat = `<c:cat><c:strLit><c:ptCount val="${n}"/>${s.data.labels.map((l, i) => `<c:pt idx="${i}"><c:v>${x(l)}</c:v></c:pt>`).join('')}</c:strLit></c:cat>`;
  const vals = (v: (number | null)[], tag = 'val') => `<c:${tag}><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${v.length}"/>${v.map((q, i) => (q === null ? '' : `<c:pt idx="${i}"><c:v>${q}</c:v></c:pt>`)).join('')}</c:numLit></c:${tag}>`;
  const scatter = s.type === 'scatter';
  /* a scatter chart's x: its first series when there are more, else the names when they are numbers, else 1, 2, 3 (as
     Sheets draws it) */
  const xs = scatter ? (s.data.series.length > 1 ? s.data.series[0].values : s.data.labels.every(l => l.trim() !== '' && Number.isFinite(Number(l))) ? s.data.labels.map(Number) : s.data.labels.map((_, i) => i + 1)) : [];
  const series = scatter && s.data.series.length > 1 ? s.data.series.slice(1) : s.data.series;
  const ser = series.map((q, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${x(q.name || `Series ${i + 1}`)}</c:v></c:tx>${s.type === 'line' ? '<c:marker><c:symbol val="none"/></c:marker>' : ''}${scatter ? `${vals(xs, 'xVal')}${vals(q.values, 'yVal')}<c:smooth val="0"/>` : `${cat}${vals(q.values)}`}</c:ser>`).join('');
  const axes = `<c:axId val="11"/><c:axId val="12"/>`;
  const plot = s.type === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`
    : s.type === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${axes}</c:lineChart>`
      : s.type === 'area' ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}${axes}</c:areaChart>`
        : scatter ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${axes}</c:scatterChart>`
          : `<c:barChart><c:barDir val="${s.type === 'hbar' ? 'bar' : 'col'}"/><c:grouping val="${s.type === 'stacked' ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${s.type === 'stacked' ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>`;
  const flip = s.type === 'hbar';
  const ax = s.type === 'pie' ? '' : `${scatter ? '<c:valAx>' : '<c:catAx>'}<c:axId val="11"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${flip ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="12"/>${scatter ? '<c:crossBetween val="midCat"/></c:valAx>' : '</c:catAx>'}<c:valAx><c:axId val="12"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${flip ? 'b' : 'l'}"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="11"/><c:crossBetween val="between"/></c:valAx>`;
  const title = s.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${x(s.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${plot}${ax}</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
}
