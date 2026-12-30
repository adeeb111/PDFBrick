// Introduces a phone and a PC to each other for "To my PC" (src/pair/link.ts). Each room is two sockets for at most ten
// minutes from the first one that came, also when they leave and come again (a phone that loads its page again may):
// what one says is handed to the other. What they say is encrypted with a key that is only in the QR code, so
// this service can neither read nor change it, and no file ever comes here. Nothing is stored or logged. A shop's print
// counter has a door of its own (Shop, below).
import { DurableObject } from 'cloudflare:workers';

const FROM = new Set(['https://pdfbrick.com', 'http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost']);
const MINUTES = 10, MAX = 24_000, SAID = 80;

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname, room = /^\/r\/([\w-]{22})$/.exec(path)?.[1], shop = /^\/shop\/([\w-]{22})$/.exec(path)?.[1], from = req.headers.get('Origin') ?? '';
    if (!(room || shop) || req.headers.get('Upgrade') !== 'websocket') return new Response('PDFBrick', { status: 404 });
    if (!FROM.has(from) && !(env.DEV && /^http:\/\/localhost:\d+$/.test(from))) return new Response('', { status: 403 });
    if (shop) {
      /* the shop's own PC shows the secret its address was made from; everyone else is a customer at the door */
      const said = req.headers.get('Sec-WebSocket-Protocol') ?? '', own = !!said && await address(said) === shop;
      if (said && !own) return new Response('', { status: 403 });
      return env.SHOPS.get(env.SHOPS.idFromName(shop)).fetch(new Request(req.url, { headers: { Upgrade: 'websocket', 'x-who': own ? 'shop' : 'customer', 'x-said': said } }));
    }
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
  },
};

export class Room extends DurableObject {
  async fetch() {
    const here = this.ctx.getWebSockets();
    if (here.length >= 2) return new Response('', { status: 409 });
    const [theirs, ours] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ours); ours.serializeAttachment(0);
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + MINUTES * 60_000);
    if (here.length) for (const s of [...here, ours]) s.send('both');
    return new Response(null, { status: 101, webSocket: theirs });
  }
  webSocketMessage(from, text) {
    const said = from.deserializeAttachment() + 1; from.serializeAttachment(said);
    if (typeof text !== 'string' || text.length > MAX || said > SAID) { from.close(1008); return; }
    for (const s of this.ctx.getWebSockets()) if (s !== from) s.send(text);
  }
  webSocketClose(gone) { for (const s of this.ctx.getWebSockets()) if (s !== gone) try { s.send('gone'); } catch { /* closing too */ } }
  async alarm() { for (const s of this.ctx.getWebSockets()) s.close(1000); await this.ctx.storage.deleteAll(); }
}

/** A shop's address: made from its secret (shop.SECRET), so only who has the secret can be the shop. */
async function address(said) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(said))); return btoa(String.fromCharCode(...h)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22); }

// A print counter's door (src/counter): the code on a shop's poster leads here. A customer's phone hands in one short
// note, locked with the poster's key: the room (above) where it waits. The shop's PC gets it and goes there. No file, no
// name and no order comes here, and nothing is stored. The shop is closed when its PC is not connected.
const NOTE = 600, AT_DOOR = 50, A_MINUTE = 60, STAY = 30_000;
export class Shop extends DurableObject {
  constructor(ctx, env) { super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }
  async fetch(req) {
    const [theirs, ours] = Object.values(new WebSocketPair()), answer = h => new Response(null, { status: 101, webSocket: theirs, headers: h });
    if (req.headers.get('x-who') === 'shop') {
      for (const s of this.ctx.getWebSockets('shop')) s.close(4000, 'opened elsewhere');
      this.ctx.acceptWebSocket(ours, ['shop']); ours.serializeAttachment({ from: 0, n: 0 }); return answer({ 'Sec-WebSocket-Protocol': req.headers.get('x-said') });
    }
    this.ctx.acceptWebSocket(ours, ['customer']); ours.serializeAttachment({ at: Date.now() });
    const no = !this.shop() ? 'closed' : this.ctx.getWebSockets('customer').length > AT_DOOR ? 'busy' : '';
    if (no) { ours.send(no); ours.close(1000); } else { ours.send('open'); if (!await this.ctx.storage.getAlarm()) await this.ctx.storage.setAlarm(Date.now() + STAY); }
    return answer();
  }
  shop() { return this.ctx.getWebSockets('shop').find(s => s.readyState === 1); }
  webSocketMessage(from, text) {
    if (this.ctx.getTags(from)[0] === 'shop') return;
    const shop = this.shop(); if (typeof text !== 'string' || text.length > NOTE) { from.close(1008); return; }
    if (!shop) { from.send('closed'); from.close(1000); return; }
    const c = shop.deserializeAttachment(), now = Date.now(), n = now - c.from > 60_000 ? { from: now, n: 1 } : { from: c.from, n: c.n + 1 };
    if (n.n > A_MINUTE) { from.send('busy'); from.close(1000); return; }
    shop.serializeAttachment(n); shop.send(text); from.send('sent'); from.close(1000);
  }
  webSocketClose() { /* nothing to tidy */ }
  /* (someone who stands at the door and says nothing is sent away) */
  async alarm() { const now = Date.now(); let left = false; for (const s of this.ctx.getWebSockets('customer')) if (now - s.deserializeAttachment().at >= STAY) s.close(1000); else left = true; if (left) await this.ctx.storage.setAlarm(now + STAY); else await this.ctx.storage.deleteAll(); }
}
