// The shop's side of a print counter, without its screen: who is connected, their files made into PDFs, the orders, and
// the printer. Files are only in memory, and nothing prints before the shop says it was paid.
import { Pair, inMemory, type Code } from '../pair/link';
import { Door, type ShopKeys } from './door';
import { Orders, LIMITS, asked, priceOf, today, type Day, type Order, type ShopSettings } from './orders';
import type { NativePrinter } from '../print/native';

/** What the desk needs from the PC (the tests give their own). */
export interface Machine {
  toPdf(name: string, bytes: Uint8Array): Promise<{ pdf: Uint8Array; pages: number } | 'kind' | 'locked' | 'damaged'>; /* (throws when the PC, not the file, is why) */
  print(o: Order, printer: string, tell: (printed: number) => void): Promise<void>;
}
interface Visitor { pair: Pair; file: { name: string; pdf: Uint8Array; pages: number } | null; orders: Set<Order>; busy: boolean; /** bytes of a file being made into a PDF */ coming: number; since: number }
const AT_ONCE = 20, IDLE_MS = 30 * 60_000;

export class Desk {
  orders: Orders; open = false; elsewhere = false; private door: Door; private visitors = new Set<Visitor>(); private work: Promise<void> = Promise.resolve(); private printing: Promise<void> = Promise.resolve(); private tick: ReturnType<typeof setInterval>;
  constructor(shop: ShopKeys, public settings: ShopSettings, public printers: NativePrinter[], private pc: Machine, day: Day | null, private on: { change: () => void; order?: () => void; day: (d: Day) => void }) {
    this.orders = new Orders(today(day, Date.now()));
    this.door = new Door(shop, { open: (is, elsewhere) => { this.open = is; this.elsewhere = !!elsewhere; on.change(); }, phone: c => this.welcome(c) });
    this.tick = setInterval(() => { for (const o of this.orders.sweep(Date.now())) this.tell(o, o.state === 'done' ? 'gone' : 'removed'); for (const v of this.visitors) if (Date.now() - v.since > IDLE_MS && ![...v.orders].some(o => this.orders.list.includes(o))) v.pair.stop(); this.on.change(); }, 60_000);
  }
  start() { void this.door.start(); }
  printerFor(colour: boolean) { return (colour ? this.settings.printerColour : this.settings.printerBw) || this.settings.printerBw || this.settings.printerColour; }
  private canBoth() { const p = this.printers.find(x => x.name === this.printerFor(false)); return !!p?.duplex; }

  private welcome(code: Code) {
    if (this.visitors.size >= AT_ONCE) return;
    const v: Visitor = { file: null, orders: new Set(), busy: false, coming: 0, since: Date.now(), pair: null as unknown as Pair }, s = this.settings;
    v.pair = new Pair(code, 'pc', {
      open: true, max: LIMITS.bytes, sink: inMemory,
      state: x => { if (x === 'on') v.pair.note({ k: 'shop', name: s.name.slice(0, 80), money: s.money.slice(0, 8), bw: s.bw, colour: s.colour, both: this.canBoth(), pay: !!s.pay }); else if (x === 'off' || x === 'failed') this.visitors.delete(v); },
      file: f => { v.since = Date.now(); if (f.blob) this.take(v, f.name, f.blob); }, word: d => this.heard(v, d),
    });
    this.visitors.add(v); void v.pair.start();
    /* (a note was handed in and nobody came to the room) */
    setTimeout(() => { if (v.pair.state !== 'on') { v.pair.stop(); this.visitors.delete(v); } }, 60_000);
  }
  /** Bytes in memory: the orders' files, and those of customers who have not ordered yet. */
  private get held() { let n = this.orders.held; for (const v of this.visitors) n += v.coming + (v.file?.pdf.length ?? 0); return n; }
  /** One file after another is made into a PDF, so many customers at once do not stop the PC. */
  private take(v: Visitor, name: string, blob: Blob) {
    if (v.busy) return; v.file = null;
    if (this.held + blob.size > LIMITS.all) { v.pair.note({ k: 'bad', why: 'full' }); return; }
    v.busy = true; v.coming = blob.size;
    /* (whatever goes wrong, the phone is told: it waits for the count) */
    this.work = this.work.then(async () => {
      const r = await this.pc.toPdf(name, new Uint8Array(await blob.arrayBuffer())).catch(() => 'shop' as const);
      if (typeof r === 'string') v.pair.note({ k: 'bad', why: r }); else if (r.pages > LIMITS.pages) v.pair.note({ k: 'bad', why: 'long' });
      else if (this.held - v.coming + r.pdf.length > LIMITS.all) v.pair.note({ k: 'bad', why: 'full' });
      else { v.file = { name, ...r }; v.pair.note({ k: 'file', pages: r.pages }); }
    }).catch(() => { v.file = null; try { v.pair.note({ k: 'bad', why: 'shop' }); } catch { /* it has gone */ } }).finally(() => { v.busy = false; v.coming = 0; });
  }
  private heard(v: Visitor, d: unknown) {
    const m = (d ?? {}) as { k?: string; no?: number }; v.since = Date.now();
    if (m.k === 'order' && v.file) {
      const f = v.file, a = asked(d, this.settings, this.canBoth()), o = this.orders.add({ name: f.name, pages: f.pages, pdf: f.pdf, ...a, price: priceOf(this.settings, f.pages, a.copies, a.colour) }, Date.now());
      if (!o) { v.pair.note({ k: 'bad', why: 'full' }); return; }
      v.file = null; v.orders.add(o); this.on.day(this.orders.day); v.pair.note({ k: 'took', no: o.no, price: o.price, ahead: this.orders.ahead(o) });
      if (this.settings.pay) void fetchPicture(this.settings.pay).then(p => v.pair.send(p)).catch(() => {});
      this.on.change(); this.on.order?.();
    } else if (m.k === 'cancel') { const o = [...v.orders].find(x => x.no === m.no && x.state === 'waiting'); if (o) this.remove(o); }
  }
  /** What became of an order, to the phone it came from (when that is still there); the others move up. */
  private tell(o: Order, s: string) { for (const v of this.visitors) { if (v.orders.has(o)) v.pair.note({ k: 'at', no: o.no, s }); for (const x of v.orders) if (x !== o && x.state === 'waiting') v.pair.note({ k: 'at', no: x.no, s: 'waiting', ahead: this.orders.ahead(x) }); } }
  remove(o: Order) { this.orders.remove(o); this.tell(o, 'removed'); this.on.change(); }
  /** Paid (or printed once more): it goes to the printer after the ones before it. */
  paid(o: Order) {
    if (!o.pdf || o.state === 'queued' || o.state === 'printing') return;
    this.orders.pay(o, Date.now()); this.on.day(this.orders.day); this.tell(o, 'printing'); this.on.change();
    this.printing = this.printing.then(async () => {
      if (!o.pdf || !this.orders.list.includes(o)) return; o.state = 'printing'; this.on.change();
      try { await this.pc.print(o, this.printerFor(o.colour), n => { o.printed = n; this.on.change(); }); o.state = 'done'; o.at = Date.now(); this.tell(o, 'done'); }
      catch (e) { o.state = 'failed'; o.at = Date.now(); o.why = (e as Error).message || String(e); this.tell(o, 'wait'); }
      this.on.change();
    });
  }
  stop() { clearInterval(this.tick); this.door.stop(); for (const v of this.visitors) v.pair.stop(); this.visitors.clear(); this.orders.list.forEach(o => { o.pdf = null; }); this.orders.list = []; }
}
const fetchPicture = async (data: string) => { const [head, body] = data.split(','), type = /^data:(image\/[\w+.-]+)/.exec(head)?.[1] ?? 'image/png', s = atob(body), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new File([b], 'pay', { type }); };
