// A print counter's orders: prices, numbers, what is waiting. No screen, no network (desk.ts and the two screens use it).
export interface ShopSettings {
  name: string; /** the language of the poster and the customers' page */ lang: string; money: string;
  /** a page's price; no colour price: only black and white */ bw: number; colour: number | null;
  printerBw: string; printerColour: string; wifi: string; wifiKey: string; /** a picture of how to pay (the shop's own payment QR), as a data address */ pay: string; sound: boolean;
}
export const EMPTY: ShopSettings = { name: '', lang: 'en', money: '$', bw: 0, colour: null, printerBw: '', printerColour: '', wifi: '', wifiKey: '', pay: '', sound: false };
export type OrderState = 'waiting' | 'queued' | 'printing' | 'done' | 'failed';
export interface Order { no: number; name: string; pages: number; copies: number; colour: boolean; both: boolean; price: number; state: OrderState; at: number; pdf: Uint8Array | null; why?: string; /** pages printed so far, when the printer says */ printed?: number; paid?: boolean }
export interface Day { day: string; next: number; orders: number; income: number }

/** At most this many copies and pages in one order, orders waiting, and files held (they are in memory). */
export const LIMITS = { copies: 99, pages: 500, waiting: 60, bytes: 100 * 1024 * 1024, all: 600 * 1024 * 1024 };
/** An order nobody paid, or that did not print and nobody printed again, is thrown away after this; a printed one is kept
 *  a little, for a paper jam. */
export const UNPAID_MS = 3 * 3600_000, PRINTED_MS = 10 * 60_000;

const cents = (n: number) => Math.round(n * 100) / 100;
export const priceOf = (s: Pick<ShopSettings, 'bw' | 'colour'>, pages: number, copies: number, colour: boolean) => cents(pages * copies * (colour && s.colour !== null ? s.colour : s.bw));
/** An amount as the shop writes it: ৳72, $1.50, 40 kr. */
export const amount = (money: string, n: number) => { const x = Number.isInteger(n) ? String(n) : n.toFixed(2); return /^[A-Za-z]{2,}$/.test(money) ? `${x} ${money}` : `${money}${x}`; };
/** What a phone asked for, made safe: whole copies in range, colour only where the shop has it. */
export function asked(d: unknown, s: Pick<ShopSettings, 'colour'>, canBoth: boolean): { copies: number; colour: boolean; both: boolean } {
  const o = (d ?? {}) as Record<string, unknown>, n = Math.floor(Number(o.copies));
  return { copies: Number.isFinite(n) ? Math.min(LIMITS.copies, Math.max(1, n)) : 1, colour: o.colour === true && s.colour !== null, both: o.both === true && canBoth };
}
export const dayOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Today's counts; a new day begins at 1. */
export const today = (d: Day | null, now: number): Day => (d && d.day === dayOf(now) && Number.isInteger(d.next) ? d : { day: dayOf(now), next: 1, orders: 0, income: 0 });

export class Orders {
  list: Order[] = [];
  constructor(public day: Day) {}
  get waiting() { return this.list.filter(o => o.state === 'waiting'); }
  get held() { return this.list.reduce((n, o) => n + (o.pdf?.length ?? 0), 0); }
  add(o: Pick<Order, 'name' | 'pages' | 'copies' | 'colour' | 'both' | 'price' | 'pdf'>, now: number): Order | null {
    if (this.waiting.length >= LIMITS.waiting || this.held + (o.pdf?.length ?? 0) > LIMITS.all) return null;
    this.day = today(this.day, now); const made: Order = { ...o, no: this.day.next, state: 'waiting', at: now }; this.day = { ...this.day, next: this.day.next + 1 }; this.list.push(made); return made;
  }
  /** Orders before this one that still have to be printed. */
  ahead(o: Order) { const i = this.list.indexOf(o); return this.list.filter((x, k) => k < i && (x.state === 'waiting' || x.state === 'queued' || x.state === 'printing')).length; }
  /** Paid: counted once, however often it is printed again. */
  pay(o: Order, now: number) { if (!o.paid) { o.paid = true; this.day = today(this.day, now); this.day = { ...this.day, orders: this.day.orders + 1, income: cents(this.day.income + o.price) }; } o.state = 'queued'; delete o.why; delete o.printed; }
  remove(o: Order) { o.pdf = null; this.list = this.list.filter(x => x !== o); }
  /** Throws away what has waited too long; the ones it took out. */
  sweep(now: number): Order[] {
    const old = this.list.filter(o => ((o.state === 'waiting' || o.state === 'failed') && now - o.at > UNPAID_MS) || (o.state === 'done' && now - o.at > PRINTED_MS)); old.forEach(o => this.remove(o)); return old;
  }
}
