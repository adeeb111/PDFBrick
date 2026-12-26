// The way from a shop's poster to its PC. The poster's code holds the shop's address and a key; the address is made from a
// secret only the shop's PC has, so nobody else can be the shop (services/pair, Shop). A phone hands in one note, locked
// with the key: the room where it waits. From there it is the same direct link as "From my phone" (src/pair).
import { lock, newCode, b64, service, readCode, type Code } from '../pair/link';

export interface ShopKeys { secret: string; id: string; key: string }
const address = async (said: string) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(said)))).slice(0, 22);
export async function newShop(): Promise<ShopKeys> { const secret = `shop.${b64(crypto.getRandomValues(new Uint8Array(32)))}`; return { secret, id: await address(secret), key: b64(crypto.getRandomValues(new Uint8Array(32))) }; }
export const posterLink = (s: Pick<ShopKeys, 'id' | 'key'>, app: string, lang: string) => `${app}#print=${s.id}.${s.key}.${lang}`;
export function readPoster(hash: string): { id: string; key: string; lang: string } | null { const m = /^#print=([\w-]{22})\.([\w-]{43})(?:\.([a-z]{2}))?$/.exec(hash); return m ? { id: m[1], key: m[2], lang: m[3] ?? '' } : null; }

/** The shop's side: open while it is connected, coming back by itself after a break. */
export class Door {
  private ws: WebSocket | null = null; private over = false; private tries = 0; private beat: ReturnType<typeof setInterval> | undefined; private again: ReturnType<typeof setTimeout> | undefined; private heard = 0;
  constructor(private shop: ShopKeys, private on: { open: (is: boolean, elsewhere?: boolean) => void; phone: (c: Code) => void }) {}
  async start() {
    const lk = await lock(this.shop.key, 'pc'); if (this.over) return;
    const ws = this.ws = new WebSocket(`${service()}/shop/${this.shop.id}`, this.shop.secret);
    ws.onopen = () => { this.tries = 0; this.heard = Date.now(); this.on.open(true); clearInterval(this.beat); this.beat = setInterval(() => { if (Date.now() - this.heard > 75_000) { ws.close(); this.gone(ws); } else if (ws.readyState === 1) ws.send('ping'); }, 30_000); };
    ws.onmessage = async e => {
      this.heard = Date.now(); const d = String(e.data); if (d === 'pong') return;
      /* (a note that does not open is not from this poster: nothing to answer) */
      try { const n = await lk.open(d) as { room?: string; key?: string }, c = readCode(`#pair=${n.room}.${n.key}`, ''); if (c && !this.over) this.on.phone(c); } catch { /* ignored */ }
    };
    ws.onclose = e => { if (e.code === 4000) { this.stop(); this.on.open(false, true); } else this.gone(ws); };
  }
  private gone(ws: WebSocket) {
    if (this.over || ws !== this.ws) return; this.ws = null; clearInterval(this.beat); this.on.open(false);
    this.again = setTimeout(() => void this.start(), Math.min(30_000, 1000 * 2 ** this.tries++));
  }
  stop() { this.over = true; clearInterval(this.beat); clearTimeout(this.again); this.ws?.close(); this.ws = null; }
}

/** The customer's side: hands in the note, and gives the room to wait in; or why not. */
export async function knock(p: { id: string; key: string }): Promise<Code | 'closed' | 'busy' | 'offline'> {
  const lk = await lock(p.key, 'phone'), code = newCode();
  return new Promise(ok => {
    let ws: WebSocket; try { ws = new WebSocket(`${service()}/shop/${p.id}`); } catch { ok('offline'); return; }
    const end = (x: Code | 'closed' | 'busy' | 'offline') => { clearTimeout(late); ok(x); ws.close(); }, late = setTimeout(() => end('offline'), 15_000);
    ws.onmessage = async e => { const d = String(e.data); if (d === 'open') ws.send(await lk.shut(code)); else if (d === 'sent') end(code); else if (d === 'closed' || d === 'busy') end(d); };
    ws.onclose = ws.onerror = () => end('offline');
  });
}
