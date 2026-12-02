// Photos on a map (Adeeb 2026-11-29, from a Grok idea; the packet link was left out): the GPS saved in each photo —
// JPEG, camera RAW, HEIC — places a small copy of it on a drawing, in true proportions, with a thin line through them
// in the order they were taken. There is no background map: that would need the internet.
import { uid, type DPage } from '../draw/model';
import type { Clip } from '../draw/features';
import { measure, extentNote } from './parse';
import { t, tn } from '../i18n/i18n';

/** taken: the time to show (the camera's own clock, or the GPS time); utc: the same moment in milliseconds (UTC), for
 *  putting photos in order. */
export interface PhotoSpot { name: string; lat: number; lon: number; taken?: string; utc?: number; alt?: string; thumb?: string; tw?: number; th?: number }

/** "43.123456, -75.654321" (exif.ts Place) as numbers, or null. */
export function placeOf(s: string | undefined): [number, number] | null {
  const m = /^\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s ?? '');
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  // 0, 0 is where a phone writes "no fix"; nothing anyone photographs is there
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return [lat, lon];
}

const W = 600, H = 300, T = 54;   /* map area and the longest side of a picture */

export function photoMapClip(title: string, spots: PhotoSpot[], missing: string[]): { clip: Clip; note: string } {
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  // the photos with a time in the order taken, then those without one in the order they were picked (a time missing
  // from one photo never puts the others out of order); only the timed ones are joined by the line
  // the order is by one clock (UTC, when the photo says its time zone or has a GPS time): photos from two time zones,
  // compared by their local times as text, were joined in the wrong order
  const clock = (q: PhotoSpot) => q.utc ?? Date.parse(`${q.taken!.replace(' ', 'T')}Z`);
  const timed = spots.filter(q => q.taken).sort((a, b) => clock(a) - clock(b) || a.taken!.localeCompare(b.taken!)), untimed = spots.filter(q => !q.taken);
  // across the date line (179.9° E and 179.9° W are 0.2° apart): longitudes counted 0–360 when that spans less
  const span = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
  const east = span(spots.map(q => ((q.lon % 360) + 360) % 360)) < span(spots.map(q => q.lon));
  const s = [...timed, ...untimed].map(q => (east ? { ...q, lon: ((q.lon % 360) + 360) % 360 } : q));
  let lo1 = Infinity, lo2 = -Infinity, la1 = Infinity, la2 = -Infinity;
  for (const q of s) { lo1 = Math.min(lo1, q.lon); lo2 = Math.max(lo2, q.lon); la1 = Math.min(la1, q.lat); la2 = Math.max(la2, q.lat); }
  const k = Math.cos(((la1 + la2) / 2) * Math.PI / 180);
  const w = Math.max((lo2 - lo1) * k, 1e-6), h = Math.max(la2 - la1, 1e-6), sc = Math.min(W / w, H / h);
  // one place (or all at the same spot): it sits in the middle
  const xy = (q: PhotoSpot): [number, number] => (lo2 - lo1 < 1e-7 && la2 - la1 < 1e-7 ? [0, 0] : [((q.lon - lo1) * k - w / 2) * sc, (h / 2 - (q.lat - la1)) * sc]);
  const pts = s.map(xy);
  // the path, in the order taken
  if (timed.length > 1) p.ink.push({ id: uid('K:'), col: '#8A919C', kind: 'pen', pts: pts.slice(0, timed.length).map(([x, y]) => [x, y, 1.2] as [number, number, number]) });
  // each picture next to its place, moved aside (with a leader line) when it would cover one already there
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const hits = (r: { x: number; y: number; w: number; h: number }) => placed.some(o => r.x < o.x + o.w + 4 && o.x < r.x + r.w + 4 && r.y - 12 < o.y + o.h + 4 && o.y - 12 < r.y + r.h + 4);
  const sameDay = new Set(s.map(q => q.taken?.slice(0, 10)).filter(Boolean)).size <= 1;
  s.forEach((q, i) => {
    const [x, y] = pts[i];
    p.boxes.push({ id: uid('DB:'), text: '', shape: 'circle', x, y, w: 6, h: 6, color: '#16181D', fill: '#16181D' });
    const r = q.tw && q.th ? Math.min(T / q.tw, T / q.th) : 1, pw = q.tw ? q.tw * r : T, ph = q.th ? q.th * r : T * 0.75;
    let spot = { x: x - pw / 2, y: y - ph - 8, w: pw, h: ph };
    for (let ring = 1; hits(spot) && ring < 7; ring++) {
      let found = false;
      for (let a = 0; a < 8 && !found; a++) {
        const ang = (a / 8) * Math.PI * 2 - Math.PI / 2, d = ring * (T * 0.9);
        const c = { x: x + Math.cos(ang) * d - pw / 2, y: y + Math.sin(ang) * d - ph / 2, w: pw, h: ph };
        if (!hits(c)) { spot = c; found = true; }
      }
    }
    placed.push(spot);
    const cx = spot.x + pw / 2, cy = spot.y + ph / 2;
    if (Math.hypot(cx - x, cy - (y - ph / 2 - 8)) > 2) p.ink.push({ id: uid('K:'), col: '#B5BAC2', kind: 'pen', pts: [[x, y, 0.8], [cx, cy, 0.8]] });
    if (q.thumb) p.pics.push({ id: uid('DP:'), x: spot.x, y: spot.y, w: pw, h: ph, src: q.thumb });
    else p.boxes.push({ id: uid('DB:'), text: '', shape: 'box', icon: 'camera', x: cx, y: cy, w: pw, h: ph, color: '#5B6270' });
    const when = q.taken ? (sameDay ? q.taken.slice(11, 16) : `${q.taken.slice(5, 10)} ${q.taken.slice(11, 16)}`) : '';
    p.texts.push({ id: uid('DT:'), text: `${timed.length > 1 && i < timed.length ? `${i + 1} · ` : ''}${when || q.name.slice(0, 18)}`, x: spot.x, y: spot.y - 4, size: 7, color: '#5B6270' });
  });
  const km = timed.length > 1 ? measure(s.slice(0, timed.length).map(q => [q.lon, q.lat] as [number, number])).km : 0;
  const size = extentNote(lo1, lo2, la1, la2);
  const days = [...new Set(s.map(q => q.taken?.slice(0, 10)).filter(Boolean))].sort();
  p.texts.push({ id: uid('DT:'), text: title, x: -W / 2, y: -H / 2 - 86, size: 13, color: '#16181D', b: true });
  p.texts.push({ id: uid('DT:'), text: [tn(s.length, '{n} photo', '{n} photos'), days.length ? (days.length === 1 ? days[0] : t('{from} to {to}', { from: days[0] ?? '', to: days[days.length - 1] ?? '' })) : '', km ? t('{km} km from first to last', { km: km < 10 ? km.toFixed(2) : km.toFixed(1) }) : '', size ? t('north is up, {size}', { size }) : t('north is up')].filter(Boolean).join(' · '), x: -W / 2, y: -H / 2 - 70, size: 8, color: '#5B6270' });
  if (missing.length) p.texts.push({ id: uid('DT:'), text: missing.length > 6 ? t('No place saved in: {names} and {n} more', { names: missing.slice(0, 6).join(', '), n: missing.length - 6 }) : t('No place saved in: {names}', { names: missing.join(', ') }), x: -W / 2, y: H / 2 + 40, size: 8, color: '#5B6270' });
  return { clip: { kind: 'pdfbrick-drawing', page: p }, note: missing.length ? tn(s.length, '{n} photo placed; {missing} had no place saved in them.', '{n} photos placed; {missing} had no place saved in them.', { missing: missing.length }) : tn(s.length, '{n} photo placed.', '{n} photos placed.') };
}
