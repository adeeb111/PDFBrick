// Routes, places and areas (GPX, KML, GeoJSON) as a drawing: the shapes in their true proportions (no background map -
// that would need the internet), each named, with distance and climb worked out from the coordinates.
import { uid, type DPage } from '../draw/model';
import type { Clip } from '../draw/features';
import { measure, type Shape } from './parse';

const COLOURS = ['#1F5FD6', '#E5484D', '#1E8E5A', '#B7791F', '#6B47D6', '#0F7B74'];

export function mapClip(title: string, shapes: Shape[]): { clip: Clip; note: string } {
  const all = shapes.flatMap(s => s.pts);
  const lo1 = Math.min(...all.map(p => p[0])), lo2 = Math.max(...all.map(p => p[0])), la1 = Math.min(...all.map(p => p[1])), la2 = Math.max(...all.map(p => p[1]));
  const k = Math.cos(((la1 + la2) / 2) * Math.PI / 180);           // a degree of longitude is shorter away from the equator
  const w = Math.max((lo2 - lo1) * k, 1e-9), h = Math.max(la2 - la1, 1e-9), W = 600, H = 360, s = Math.min(W / w, H / h);
  const xy = (p: [number, number, number?]): [number, number] => [((p[0] - lo1) * k - w / 2) * s, (h / 2 - (p[1] - la1)) * s];
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  const lines: string[] = [];
  let ci = 0;
  for (const sh of shapes.slice(0, 400)) {
    if (sh.kind === 'point') {
      const [x, y] = xy(sh.pts[0]);
      p.boxes.push({ id: uid('DB:'), text: '', shape: 'circle', x, y, w: 7, h: 7, color: '#16181D', fill: '#16181D' });
      if (sh.name) p.texts.push({ id: uid('DT:'), text: sh.name.slice(0, 40), x: x + 6, y: y - 4, size: 8, color: '#16181D' });
      continue;
    }
    const col = COLOURS[ci++ % COLOURS.length];
    // long tracks are thinned to about 1500 points: the shape stays, the drawing stays quick
    const step = Math.max(1, Math.ceil(sh.pts.length / 1500));
    const pts = sh.pts.filter((_, i) => i % step === 0 || i === sh.pts.length - 1).map(q => [...xy(q), 1.6] as [number, number, number]);
    if (sh.kind === 'area' && pts.length) pts.push(pts[0]);
    p.ink.push({ id: uid('K:'), col, kind: 'pen', pts });
    if (sh.kind === 'line') {
      const m = measure(sh.pts);
      lines.push(`${sh.name || `Route ${lines.length + 1}`}: ${m.km < 10 ? m.km.toFixed(2) : m.km.toFixed(1)} km${m.up || m.down ? `, climb ${Math.round(m.up)} m, descent ${Math.round(m.down)} m` : ''}`);
    }
  }
  const acrossKm = measure([[lo1, (la1 + la2) / 2], [lo2, (la1 + la2) / 2]]).km;
  p.texts.push({ id: uid('DT:'), text: title, x: -W / 2, y: -H / 2 - 34, size: 13, color: '#16181D', b: true });
  p.texts.push({ id: uid('DT:'), text: `North is up · about ${acrossKm < 10 ? acrossKm.toFixed(1) : Math.round(acrossKm)} km across`, x: -W / 2, y: -H / 2 - 18, size: 8, color: '#5B6270' });
  lines.slice(0, 8).forEach((l, i) => p.texts.push({ id: uid('DT:'), text: l, x: -W / 2, y: H / 2 + 22 + i * 13, size: 9, color: '#16181D' }));
  const pts = shapes.filter(x => x.kind === 'point').length, ln = shapes.filter(x => x.kind === 'line').length, ar = shapes.filter(x => x.kind === 'area').length;
  return { clip: { kind: 'pdfbrick-drawing', page: p }, note: `Drawn: ${[ln && `${ln} route${ln === 1 ? '' : 's'}`, ar && `${ar} area${ar === 1 ? '' : 's'}`, pts && `${pts} place${pts === 1 ? '' : 's'}`].filter(Boolean).join(', ')}. There is no background map, so it works offline.` };
}
