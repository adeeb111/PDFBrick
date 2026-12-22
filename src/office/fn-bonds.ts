// Bonds, notes and depreciation as Excel works them out: PRICE, YIELD, DURATION, the COUP functions, ODDFPRICE and its
// family, VDB, AMORLINC… on plain numbers (dates are Excel's day numbers). Excel's help does not say how it counts days
// at the end of a month or finds coupon dates; the rules here follow ExcelFinancialFunctions (Luca Bolognese and
// contributors, Apache License 2.0), which was checked against Excel, and are tested with its data
// (tests/fixtures/excel/bonds.json). A wrong argument gives NaN, which the calculator shows as #NUM!.

/** A day: its year, month (from 1) and day of the month, and its number. */
interface Day { y: number; m: number; d: number; n: number }
const EPOCH = Date.UTC(1899, 11, 30), DAY = 86_400_000;
const at = (n: number): Day => { const t = new Date(EPOCH + n * DAY); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), n }; };
const make = (y: number, m: number, d: number): Day => at((Date.UTC(y, m - 1, d) - EPOCH) / DAY);
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const isLast = (a: Day) => a.d === daysIn(a.y, a.m), lastFeb = (a: Day) => a.m === 2 && isLast(a);
const leap = (y: number) => daysIn(y, 2) === 29;
/** This many months on: the same day, or the month's last when it is shorter (`end`: always the last). */
const months = (a: Day, k: number, end: boolean): Day => { const t = a.y * 12 + a.m - 1 + k, y = Math.floor(t / 12), m = t - y * 12 + 1; return make(y, m, end ? daysIn(y, m) : Math.min(a.d, daysIn(y, m))); };

/* ---- counting days. basis: 0 US 30/360, 1 actual/actual, 2 actual/360, 3 actual/365, 4 European 30/360 */
const d360 = (a: Day, d1: number, b: Day, d2: number) => (b.y - a.y) * 360 + (b.m - a.m) * 30 + d2 - d1;
function us360(a: Day, b: Day, both = false): number {
  let d1 = a.d, d2 = b.d;
  if (lastFeb(b) && (lastFeb(a) || both)) d2 = 30;
  if (d2 === 31 && (d1 >= 30 || both)) d2 = 30;
  if (d1 === 31 || lastFeb(a)) d1 = 30;
  return d360(a, d1, b, d2);
}
const between = (a: Day, b: Day, basis: number) => (basis === 0 ? us360(a, b) : basis === 4 ? d360(a, Math.min(30, a.d), b, Math.min(30, b.d)) : b.n - a.n);
/** The length of the year two days are in, or the mean length of the years they touch. */
function yearLength(a: Day, b: Day, basis: number): number {
  if (basis !== 1) return basis === 3 ? 365 : 360;
  const near = a.y === b.y || (b.y === a.y + 1 && (a.m > b.m || (a.m === b.m && a.d >= b.d)));
  if (!near) return (make(b.y + 1, 1, 1).n - make(a.y, 1, 1).n) / (b.y - a.y + 1);
  if (a.y === b.y) return leap(a.y) ? 366 : 365;
  return (leap(a.y) && a.m <= 2) || (leap(b.y) && (b.m > 2 || (b.m === 2 && b.d === 29))) ? 366 : 365;
}

/* ---- coupon dates, counted back from the maturity */
function coupons(settle: Day, mature: Day, freq: number): { prev: Day; next: Day; count: number } {
  const step = -12 / freq, end = isLast(mature);
  let prev = mature, next = mature;
  while (prev.n > settle.n) { next = prev; prev = months(prev, step, end); }
  return { prev, next, count: Math.round(((mature.y - prev.y) * 12 + mature.m - prev.m) * freq / 12) };
}
const couponLength = (c: { prev: Day; next: Day }, freq: number, basis: number) => (basis === 1 ? c.next.n - c.prev.n : (basis === 3 ? 365 : 360) / freq);

export const FREQ = (f: number) => f === 1 || f === 2 || f === 4;
const term = (s: number, m: number, f: number, b: number) => s < m && s >= 1 && FREQ(f) && b >= 0 && b <= 4;
type Coup = (settle: number, mature: number, freq: number, basis: number) => number;
const coup = (f: (s: Day, c: ReturnType<typeof coupons>, freq: number, basis: number) => number): Coup => (s, m, q, b) => (term(s, m, q, b) ? f(at(s), coupons(at(s), at(m), q), q, b) : NaN);
export const COUP: Record<string, Coup> = {
  COUPPCD: coup((_s, c) => c.prev.n), COUPNCD: coup((_s, c) => c.next.n), COUPNUM: coup((_s, c) => c.count),
  COUPDAYS: coup((_s, c, q, b) => couponLength(c, q, b)), COUPDAYBS: coup((s, c, _q, b) => between(c.prev, s, b)),
  COUPDAYSNC: coup((s, c, _q, b) => (b === 0 ? us360(c.prev, c.next, true) - us360(c.prev, s) : between(s, c.next, b))),
};

/** Where a falling function of a yield crosses 0, near a guess: Newton's steps, kept between two sides. */
function yieldOf(f: (y: number) => number, guess: number, freq: number): number {
  let lo = -freq * 0.999999, hi = Math.max(1, guess * 2, 0.1);
  for (let k = 0; f(hi) > 0; k++) { if (k > 60) return NaN; hi *= 2; }
  if (!(f(lo) > 0)) return NaN;
  let y = Math.min(hi, Math.max(lo, guess));
  for (let k = 0; k < 200; k++) {
    const v = f(y); if (v === 0) return y; if (v > 0) lo = y; else hi = y;
    const h = Math.max(1e-7, Math.abs(y) * 1e-7), slope = (f(y + h) - v) / h; let next = y - v / slope;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    if (Math.abs(next - y) < 1e-14 || hi - lo < 1e-15) return next;
    y = next;
  }
  return y;
}

function priceAt(settle: Day, mature: Day, rate: number, yld: number, redemption: number, q: number, basis: number, c = coupons(settle, mature, q)): number {
  const e = couponLength(c, q, basis), a = between(c.prev, settle, basis), part = (e - a) / e, pay = 100 * rate / q, n = c.count;
  if (n === 1) return (redemption + pay) / (1 + part * yld / q) - pay * a / e;
  const v = 1 + yld / q; let sum = 0;
  for (let k = 0; k < n; k++) sum += pay / v ** (k + part);
  return redemption / v ** (n - 1 + part) + sum - pay * a / e;
}
export function price(s: number, m: number, rate: number, yld: number, redemption: number, q: number, basis: number): number {
  return !term(s, m, q, basis) || rate < 0 || yld < 0 || redemption <= 0 ? NaN : priceAt(at(s), at(m), rate, yld, redemption, q, basis);
}
export function yieldFor(s: number, m: number, rate: number, pr: number, redemption: number, q: number, basis: number): number {
  if (!term(s, m, q, basis) || rate < 0 || pr <= 0 || redemption <= 0) return NaN;
  const S = at(s), M = at(m), c = coupons(S, M, q);
  if (c.count <= 1) { const e = couponLength(c, q, basis), a = between(c.prev, S, basis), paid = pr / 100 + a / e * rate / q; return ((redemption / 100 + rate / q) / paid - 1) * q * e / (e - a); }
  return yieldOf(y => priceAt(S, M, rate, y, redemption, q, basis, c) - pr, 0.05, q);
}
export function duration(s: number, m: number, rate: number, yld: number, q: number, basis: number, modified: boolean): number {
  if (!term(s, m, q, basis) || rate < 0 || yld < 0) return NaN;
  const S = at(s), c = coupons(S, at(m), q), e = couponLength(c, q, basis), part = (e - between(c.prev, S, basis)) / e, v = 1 + yld / q;
  let worth = 0, timed = 0;
  for (let k = 0; k < c.count; k++) { const t = k + part, p = (100 * rate / q + (k === c.count - 1 ? 100 : 0)) / v ** t; worth += p; timed += p * t; }
  return timed / worth / q / (modified ? v : 1);
}

/** Securities that pay their interest at maturity, or none: the days held and the length of the year. */
const held = (a: number, b: number, basis: number) => { const A = at(a), B = at(b); return { days: between(A, B, basis), year: yearLength(A, B, basis) }; };
const plain = (s: number, m: number, basis: number) => s < m && s >= 1 && basis >= 0 && basis <= 4;
export const received = (s: number, m: number, invested: number, discount: number, basis: number) => { if (!plain(s, m, basis) || invested <= 0 || discount <= 0) return NaN; const t = held(s, m, basis), left = 1 - discount * t.days / t.year; return left > 0 ? invested / left : NaN; };
export const yieldDisc = (s: number, m: number, pr: number, redemption: number, basis: number) => { if (!plain(s, m, basis) || pr <= 0 || redemption <= 0) return NaN; const t = held(s, m, basis); return (redemption - pr) / pr * t.year / t.days; };
export const accrIntM = (issue: number, s: number, rate: number, par: number, basis: number) => { if (!plain(issue, s, basis) || rate <= 0 || par <= 0) return NaN; const t = held(issue, s, basis); return par * rate * t.days / t.year; };
const atMaturity = (s: number, m: number, issue: number, basis: number) => { const I = at(issue), year = yearLength(I, at(s), basis), all = between(I, at(m), basis) / year, gone = between(I, at(s), basis) / year; return { all, gone, left: all - gone }; };
export function priceMat(s: number, m: number, issue: number, rate: number, yld: number, basis: number): number {
  if (!plain(s, m, basis) || issue >= s || issue < 1 || rate < 0 || yld < 0) return NaN;
  const t = atMaturity(s, m, issue, basis); return (100 + t.all * rate * 100) / (1 + t.left * yld) - t.gone * rate * 100;
}
export function yieldMat(s: number, m: number, issue: number, rate: number, pr: number, basis: number): number {
  if (!plain(s, m, basis) || issue >= s || issue < 1 || rate < 0 || pr <= 0) return NaN;
  const t = atMaturity(s, m, issue, basis), paid = pr / 100 + t.gone * rate; return ((1 + t.all * rate) / paid - 1) / t.left;
}

/* ---- a first or last period of another length than the rest */
const some = (a: Day, b: Day, basis: number) => Math.max(0, between(a, b, basis));
function oddFirst(S: Day, M: Day, I: Day, C: Day, rate: number, yld: number, redemption: number, q: number, basis: number): number {
  const step = 12 / q, now = coupons(S, C, q), e = couponLength(now, q, basis), pay = 100 * rate / q, v = 1 + yld / q, whole = some(I, C, basis);
  if (whole < e) {
    const part = some(S, C, basis) / e, n = coupons(S, M, q).count; let sum = redemption / v ** (n - 1 + part) + pay * whole / e / v ** part;
    for (let k = 2; k <= n; k++) sum += pay / v ** (k - 1 + part);
    return sum - some(I, S, basis) / e * pay;
  }
  /* a long first period: each coupon period it covers counts by its own length */
  let earned = 0, gone = 0, late = C;
  for (let k = coupons(I, C, q).count; k >= 1; k--) {
    const early = months(late, -step, false), len = basis === 1 ? some(early, late, basis) : e;
    earned += (k > 1 ? len : some(I, late, basis)) / len; gone += some(I.n > early.n ? I : early, S.n < late.n ? S : late, basis) / len; late = early;
  }
  const part = (basis === 2 || basis === 3 ? some(S, now.next, basis) : e - between(now.prev, S, basis)) / e;
  /* the whole periods from the settlement to the first coupon */
  const last = isLast(C), end = !last && C.m !== 2 && C.d > 28 && C.d < daysIn(C.y, C.m) ? isLast(S) : last, from = months(S, 0, end);
  let wait = S.n < from.n ? 1 : 0; for (let t = months(from, step, end); t.n < C.n; t = months(t, step, end)) wait++;
  const n = coupons(C, M, q).count; let sum = redemption / v ** (part + wait + n) + pay * earned / v ** (wait + part);
  for (let k = 1; k <= n; k++) sum += pay / v ** (k + wait + part);
  return sum - pay * gone;
}
function oddFirstOk(S: Day, M: Day, I: Day, C: Day, q: number, basis: number): boolean {
  if (!(M.n > C.n && C.n > S.n && S.n > I.n && I.n >= 1 && FREQ(q) && basis >= 0 && basis <= 4)) return false;
  /* the first coupon must be a coupon date of the bond (not said in Excel's help) */
  const end = isLast(M); let t = M; while (t.n > C.n) t = months(t, -12 / q, end);
  return t.n === C.n;
}
export function oddFPrice(s: number, m: number, issue: number, first: number, rate: number, yld: number, redemption: number, q: number, basis: number): number {
  const S = at(s), M = at(m), I = at(issue), C = at(first);
  return !oddFirstOk(S, M, I, C, q, basis) || rate < 0 || yld < 0 || redemption <= 0 ? NaN : oddFirst(S, M, I, C, rate, yld, redemption, q, basis);
}
export function oddFYield(s: number, m: number, issue: number, first: number, rate: number, pr: number, redemption: number, q: number, basis: number): number {
  const S = at(s), M = at(m), I = at(issue), C = at(first);
  return !oddFirstOk(S, M, I, C, q, basis) || rate < 0 || pr <= 0 || redemption <= 0 ? NaN : yieldOf(y => oddFirst(S, M, I, C, rate, y, redemption, q, basis) - pr, 0.05, q);
}
/** ODDLPRICE (`priced`) from a yield, or ODDLYIELD from a price. */
export function oddLast(s: number, m: number, last: number, rate: number, given: number, redemption: number, q: number, basis: number, priced: boolean): number {
  if (!(m > s && s > last && last >= 1 && FREQ(q) && basis >= 0 && basis <= 4) || rate < 0 || given < 0 || (!priced && given <= 0) || redemption <= 0) return NaN;
  const S = at(s), M = at(m), count = (a: Day, b: Day) => (basis === 0 ? Math.max(0, us360(a, b, true)) : some(a, b, basis));
  const n = coupons(at(last), M, q).count; let early = at(last), earned = 0, gone = 0, left = 0;
  for (let k = 1; k <= n; k++) {
    const late = months(early, 12 / q, false), len = count(early, late), own = k < n ? len : count(early, M);
    earned += own / len; gone += (late.n < S.n ? own : early.n < S.n ? some(early, S, basis) : 0) / len;
    left += some(S.n > early.n ? S : early, M.n < late.n ? M : late, basis) / len; early = late;
  }
  const pay = 100 * rate / q, end = earned * pay + redemption;
  return priced ? end / (left * given / q + 1) - gone * pay : (end - gone * pay - given) / (gone * pay + given) * q / left;
}

/* ---- depreciation */
/** What is written off by a point in an asset's life (which may be part way through a period), by a declining balance
 *  that goes over to a straight line once that writes off more (`line`). */
function writtenOff(cost: number, salvage: number, life: number, until: number, factor: number, line: boolean): number {
  const whole = Math.floor(until), part = until - whole; let gone = 0;
  const next = (k: number) => { const falling = Math.min((cost - gone) * factor / life, cost - salvage - gone), even = (cost - gone - salvage) / (life - k); return line && falling < even ? (k && k === whole && whole === Math.floor(life) ? 0 : even) : falling; };
  for (let k = 0; k < whole; k++) gone += next(k);
  return part || !whole ? gone + next(whole) * part : gone;
}
export function vdb(cost: number, salvage: number, life: number, from: number, to: number, factor: number, noSwitch: boolean): number {
  if (cost < 0 || salvage < 0 || life <= 0 || factor <= 0 || from < 0 || from > to || to > life || life > 1e6) return NaN;
  return writtenOff(cost, salvage, life, to, factor, !noSwitch) - writtenOff(cost, salvage, life, from, factor, !noSwitch);
}
/** The first, part period of the French systems, and how many periods the asset then has. */
function firstPart(cost: number, bought: Day, first: Day, salvage: number, rate: number, life: number, basis: number): [number, number] {
  const fix = (a: Day) => ((basis === 1 || basis === 3) && leap(a.y) && a.m === 2 && a.d >= 28 ? make(a.y, 2, 28) : a);
  const year = basis === 1 ? (leap(bought.y) ? 366 : 365) : basis === 3 ? 365 : 360, off = between(fix(bought), fix(first), basis) / year * rate * cost;
  return [Math.min(off || cost * rate, cost - salvage), off ? life + 1 : life];
}
const amorOk = (cost: number, bought: number, first: number, salvage: number, period: number, rate: number, basis: number) => cost > 0 && salvage >= 0 && salvage <= cost && period >= 0 && rate > 0 && bought >= 1 && bought <= first && basis >= 0 && basis <= 4 && basis !== 2;
export function amorLinc(cost: number, bought: number, first: number, salvage: number, period: number, rate: number, basis: number): number {
  if (!amorOk(cost, bought, first, salvage, period, rate, basis)) return NaN;
  const life = Math.ceil(1 / rate); if (cost === salvage || period > life) return 0;
  const [start] = firstPart(cost, at(bought), at(first), salvage, rate, life, basis); if (period === 0) return start;
  let left = cost - salvage - start, off = rate * cost;
  for (let k = 1; k <= period; k++) { off = Math.min(off, left); left = Math.max(0, left - off); }
  return off;
}
export function amorDegrc(cost: number, bought: number, first: number, salvage: number, period: number, rate: number, basis: number): number {
  const years = 1 / rate; if (!amorOk(cost, bought, first, salvage, period, rate, basis) || years <= 3 || (years >= 4 && years <= 5)) return NaN;
  const life = Math.ceil(years); if (cost === salvage || period > life) return 0;
  const round = (x: number) => Math.round(Number(x.toFixed(13))), k = life <= 4 ? 1.5 : life <= 6 ? 2 : 2.5;
  const [part, all] = firstPart(cost, at(bought), at(first), salvage, rate * k, life, basis), start = round(part); if (period === 0) return start;
  let left = cost - start, off = 0, by = rate * k;
  for (let n = 1; n <= period; n++) {
    const half = Math.abs(all - n - 1 - 2) < 1e-4;
    off = left < salvage ? 0 : half ? left * 0.5 : by * left; if (half) by = 1; left -= off;
  }
  return round(off);
}
/** The part of a year between two days, as YEARFRAC gives it. */
export const yearPart = (a: number, b: number, basis: number) => { const A = at(Math.min(a, b)), B = at(Math.max(a, b)); return between(A, B, basis) / yearLength(A, B, basis); };

/** Interest since the issue, a coupon period at a time: a whole one counts as one, a part by its days over the period's. */
export function accrInt(issue: number, first: number, settle: number, rate: number, par: number, q: number, basis: number, fromIssue: boolean): number {
  if (!plain(issue, settle, basis) || first < 1 || !FREQ(q) || rate <= 0 || par <= 0) return NaN;
  /* (told not to count from the issue, it counts from the first interest once that is past) */
  const S = at(settle), C = at(first), I = !fromIssue && settle > first ? C : at(issue), step = 12 / q, end = isLast(C);
  let prev = months(C, -step, end), next = C;
  while (next.n <= S.n) { prev = next; next = months(prev, step, end); }
  let part = between(I.n > prev.n ? I : prev, S, basis) / couponLength({ prev, next }, q, basis);
  while (prev.n > I.n) {
    const early = months(prev, -step, end);
    part += I.n <= early.n ? 1 : between(I, prev, basis) / (basis === 0 ? us360(early, prev, true) : basis === 2 ? us360(early, prev) : basis === 3 ? 365 / q : between(early, prev, basis));
    prev = early;
  }
  return par * rate / q * part;
}
/** DDB; a period under 1 is the whole first one, as in Excel. */
export function ddb(cost: number, salvage: number, life: number, period: number, factor: number): number {
  if (cost < 0 || salvage < 0 || life <= 0 || factor <= 0 || period <= 0 || period > life || life > 1e6) return NaN;
  if (period < 1) return Math.max(0, Math.min(cost * factor / life, cost - salvage));
  return Math.max(0, writtenOff(cost, salvage, life, period, factor, false) - (period >= 2 ? writtenOff(cost, salvage, life, period - 1, factor, false) : 0));
}
