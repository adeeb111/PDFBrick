// The print counter (src/counter): prices and orders, the poster's code, and a customer's order from phone to printer.
import { describe, it, expect, vi } from 'vitest';
import { Orders, amount, asked, priceOf, today, EMPTY, LIMITS, UNPAID_MS, PRINTED_MS, type Order } from '../src/counter/orders';
import { newShop, posterLink, readPoster } from '../src/counter/door';
import { wifiCode } from '../src/counter/poster';
import { Desk, type Machine } from '../src/counter/desk';

const DAY1 = new Date(2026, 0, 5, 10).getTime(), pdf = () => new Uint8Array(100);
const order = (o: Partial<Order> = {}) => ({ name: 'a.pdf', pages: 2, copies: 1, colour: false, both: false, price: 6, pdf: pdf(), ...o });
describe('orders', () => {
  it('prices, and amounts as a shop writes them', () => {
    expect(priceOf({ bw: 3, colour: 15 }, 12, 2, false)).toBe(72); expect(priceOf({ bw: 0.1, colour: null }, 3, 1, true)).toBe(0.3);
    expect([amount('৳', 72), amount('$', 1.5), amount('CAD', 2), amount('kr', 40)]).toEqual(['৳72', '$1.50', '2 CAD', '40 kr']);
  });
  it('what a phone asks for is made safe', () => {
    expect(asked({ copies: 1e9, colour: true, both: true }, { colour: null }, false)).toEqual({ copies: LIMITS.copies, colour: false, both: false });
    for (const copies of [0, -3, 'x', NaN, null, 1.9]) expect(asked({ copies }, { colour: 1 }, true).copies).toBe(1);
    expect(asked(undefined, { colour: 1 }, true)).toEqual({ copies: 1, colour: false, both: false });
  });
  it('numbers start again each day; paid is counted once', () => {
    const o = new Orders(today(null, DAY1)), a = o.add(order(), DAY1)!, b = o.add(order(), DAY1)!; expect([a.no, b.no, o.ahead(b)]).toEqual([1, 2, 1]);
    o.pay(a, DAY1); o.pay(a, DAY1); expect(o.day).toMatchObject({ orders: 1, income: 6 }); expect(o.add(order(), DAY1 + 86400_000)!.no).toBe(1);
  });
  it('unpaid and printed ones are thrown away in time; a flood is refused', () => {
    const o = new Orders(today(null, DAY1)), a = o.add(order(), DAY1)!, b = o.add(order(), DAY1)!; b.state = 'done';
    expect(o.sweep(DAY1 + PRINTED_MS + 1)).toEqual([b]); expect(b.pdf).toBeNull(); expect(o.sweep(DAY1 + UNPAID_MS + 1)).toEqual([a]); expect(o.list).toEqual([]);
    for (let i = 0; i < LIMITS.waiting; i++) expect(o.add(order(), DAY1)).toBeTruthy(); expect(o.add(order(), DAY1)).toBeNull();
  });
});
describe('the poster', () => {
  it('its code is read back, and holds nothing that lets someone be the shop', async () => {
    const s = await newShop(), l = posterLink(s, 'https://pdfbrick.com/app/', 'bn'); expect(readPoster(l.slice(l.indexOf('#')))).toEqual({ id: s.id, key: s.key, lang: 'bn' });
    expect(l).not.toContain(s.secret.slice(5)); expect(s.id).toHaveLength(22); for (const x of ['', '#print=a.b', `#print=${s.id}`, `#pair=${s.id}.${s.key}`]) expect(readPoster(x)).toBeNull();
  });
  it('a Wi-Fi name with odd signs still joins', () => { expect(wifiCode('Shop; "A"', 'p:1,2')).toBe('WIFI:T:WPA;S:Shop\\; \\"A\\";P:p\\:1\\,2;;'); expect(wifiCode('Free', '')).toBe('WIFI:T:nopass;S:Free;;'); });
});
describe('the desk', () => {
  type V = { pair: { note: (d: unknown) => void; send: () => Promise<void>; state: string; stop: () => void }; file: unknown; orders: Set<Order>; busy: boolean; since: number };
  const make = async (print: Machine['print']) => {
    const said: Record<string, unknown>[] = [], pc: Machine = { toPdf: async n => (n.endsWith('.exe') ? 'kind' : { pdf: pdf(), pages: n === 'long.pdf' ? 9999 : 3 }), print };
    const d = new Desk(await newShop(), { ...EMPTY, bw: 2, colour: 5, printerBw: 'B', printerColour: 'C' }, [], pc, null, { change: () => {}, day: () => {} }), v: V = { pair: { note: x => said.push(x as Record<string, unknown>), send: async () => {}, state: 'on', stop: () => {} }, file: null, orders: new Set(), busy: false, since: 0 };
    const D = d as unknown as { visitors: Set<V>; take(v: V, n: string, b: Blob): void; heard(v: V, x: unknown): void }; D.visitors.add(v);
    return { d, said, file: async (n: string) => { const k = said.length; D.take(v, n, new Blob(['x'])); await vi.waitFor(() => expect(said.length).toBeGreaterThan(k)); return said[said.length - 1]; }, says: (x: unknown) => D.heard(v, x) };
  };
  it('nothing is printed before it is paid, and then once, on the right printer', async () => {
    const jobs: string[] = [], { d, said, file, says } = await make(async (o, p) => { jobs.push(`${o.no} ${p} ${o.copies}`); });
    says({ k: 'order', copies: 2 }); expect(said).toEqual([]); expect(await file('a.pdf')).toEqual({ k: 'file', pages: 3 }); says({ k: 'order', copies: 2, colour: true, price: 0 }); expect(said.at(-1)).toEqual({ k: 'took', no: 1, price: 30, ahead: 0 });
    says({ k: 'order', copies: 1 }); expect(d.orders.list).toHaveLength(1); await new Promise(r => setTimeout(r, 30)); expect(jobs).toEqual([]);
    const o = d.orders.list[0]; d.paid(o); d.paid(o); await vi.waitFor(() => expect(o.state).toBe('done')); expect(jobs).toEqual(['1 C 2']); says({ k: 'cancel', no: 1 }); expect(d.orders.list).toHaveLength(1); d.stop();
  });
  it('a jam is shown and can be printed again without counting the money twice; files it cannot print are told', async () => {
    let jam = true; const { d, file, says } = await make(async () => { if (jam) { jam = false; throw new Error('Paper jam'); } });
    expect(await file('x.exe')).toEqual({ k: 'bad', why: 'kind' }); expect(await file('long.pdf')).toEqual({ k: 'bad', why: 'long' }); await file('a.pdf'); says({ k: 'order' });
    const o = d.orders.list[0]; d.paid(o); await vi.waitFor(() => expect(o.state).toBe('failed')); expect(o.why).toBe('Paper jam'); d.paid(o); await vi.waitFor(() => expect(o.state).toBe('done')); expect(d.orders.day.income).toBe(6); d.stop(); expect(o.pdf).toBeNull();
  });
});
