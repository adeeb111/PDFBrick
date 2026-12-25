// Introduces a phone and a PC to each other for "To my PC" (src/pair/link.ts). Each room is two sockets for at most ten
// minutes: what one says is handed to the other. What they say is encrypted with a key that is only in the QR code, so
// this service can neither read nor change it, and no file ever comes here. Nothing is stored or logged.
import { DurableObject } from 'cloudflare:workers';

const FROM = new Set(['https://pdfbrick.com', 'http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost']);
const MINUTES = 10, MAX = 24_000, SAID = 80;

export default {
  async fetch(req, env) {
    const room = /^\/r\/([\w-]{22})$/.exec(new URL(req.url).pathname)?.[1], from = req.headers.get('Origin') ?? '';
    if (!room || req.headers.get('Upgrade') !== 'websocket') return new Response('PDFBrick', { status: 404 });
    if (!FROM.has(from) && !(env.DEV && /^http:\/\/localhost:\d+$/.test(from))) return new Response('', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
  },
};

export class Room extends DurableObject {
  async fetch() {
    const here = this.ctx.getWebSockets();
    if (here.length >= 2) return new Response('', { status: 409 });
    const [theirs, ours] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ours); ours.serializeAttachment(0);
    if (!here.length) await this.ctx.storage.setAlarm(Date.now() + MINUTES * 60_000);
    else for (const s of [...here, ours]) s.send('both');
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
