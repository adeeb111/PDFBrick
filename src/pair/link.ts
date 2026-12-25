// Files straight between a phone and a PC. The PC shows a QR code with a room and a key; the phone reads it, the two find
// each other through a small service (services/pair) and then talk directly (WebRTC, always encrypted). The key is only in
// the code, after the #, which browsers never send: what goes through the service is locked with it, so the service
// cannot read it or put itself in between.

/** The service's address (wss://…). Empty: there is none yet, and nothing in the app offers this. */
export const PAIR: string = '';
const HERE = PAIR || (import.meta.env.DEV ? 'ws://localhost:8787' : '');
export const pairReady = () => !!HERE && typeof RTCPeerConnection === 'function' && !!globalThis.crypto?.subtle;

const CHUNK = 64 * 1024, HIGH = 4 * 1024 * 1024;
/** The largest file taken: it is held in memory while it arrives. */
export const MAX_FILE = 500 * 1024 * 1024;

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export interface Code { room: string; key: string }
export const newCode = (): Code => ({ room: b64(crypto.getRandomValues(new Uint8Array(16))), key: b64(crypto.getRandomValues(new Uint8Array(32))) });
export const codeLink = (c: Code, app: string) => `${app}#pair=${c.room}.${c.key}`;
/** The room and key in a link (only of this app's own address when a whole link is given). */
export function readCode(s: string, app: string): Code | null {
  const at = s.indexOf('#'); if (at > 0 && s.slice(0, at) !== app) return null;
  const m = /^#pair=([\w-]{22})\.([\w-]{43})$/.exec(s.slice(Math.max(0, at)));
  return m ? { room: m[1], key: m[2] } : null;
}

/** Locks and opens what the two say through the service. Who says it is part of the lock, so nothing can be sent back to
 *  the one who said it. */
export async function lock(key: string, me: 'pc' | 'phone') {
  const k = await crypto.subtle.importKey('raw', un64(key), 'AES-GCM', false, ['encrypt', 'decrypt']), who = (w: string) => new TextEncoder().encode(w), other = me === 'pc' ? 'phone' : 'pc';
  return {
    async shut(o: unknown) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: who(me) }, k, new TextEncoder().encode(JSON.stringify(o)))), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12); return b64(all); },
    async open(s: string): Promise<unknown> { const all = un64(s); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: who(other) }, k, all.subarray(12)))); },
  };
}

export type PairState = 'waiting' | 'joining' | 'on' | 'off' | 'failed';
export interface Got { name: string; type: string; bytes: Uint8Array }
export interface PairEvents { state?: (s: PairState) => void; file?: (f: Got) => void; progress?: (done: number, of: number, sending: boolean, name: string) => void }
/** What a name may be on the other device: no folders, nothing hidden. */
export const safeName = (n: unknown) => String(n ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^[.\s]+/, '').trim().slice(0, 180) || 'file';

export class Pair {
  state: PairState = 'waiting';
  private ws: WebSocket | null = null; private pc: RTCPeerConnection | null = null; private ch: RTCDataChannel | null = null;
  private lk: Awaited<ReturnType<typeof lock>> | null = null; private early: RTCIceCandidateInit[] = []; private turn: Promise<void> = Promise.resolve();
  private late = 0; private sending: Promise<void> = Promise.resolve(); private acks: (() => void)[] = [];
  private inn: { name: string; type: string; size: number; had: number; parts: ArrayBuffer[] } | null = null;
  constructor(private code: Code, private me: 'pc' | 'phone', private on: PairEvents) {}

  private set(s: PairState) { if (this.state === s || this.state === 'off' || this.state === 'failed') return; this.state = s; this.on.state?.(s); }
  async start() {
    this.lk = await lock(this.code.key, this.me);
    if (this.state !== 'waiting') return;
    const ws = this.ws = new WebSocket(`${HERE}/r/${this.code.room}`);
    /* (one at a time, in the order they came: opening them takes a moment each) */
    ws.onmessage = e => { const d = String(e.data); this.turn = this.turn.then(() => this.heard(d)).catch(() => { this.fail(); }); };
    ws.onclose = ws.onerror = () => { if (this.state === 'waiting' || this.state === 'joining') this.fail(); };
    if (this.me === 'phone') this.wait(25_000);
  }
  private wait(ms: number) { clearTimeout(this.late); this.late = window.setTimeout(() => { if (this.state !== 'on') this.fail(); }, ms); }
  private fail() { if (this.state === 'on') return; this.set('failed'); this.end(); }
  private async say(o: unknown) { const x = await this.lk!.shut(o); if (this.ws?.readyState === 1) this.ws.send(x); }

  private async heard(d: string) {
    /* (the other one leaves the service as soon as the two talk directly, which can be a moment before it shows here) */
    if (d === 'gone') return;
    if (d === 'both') {
      this.set('joining'); this.wait(25_000);
      if (this.me === 'pc') { const pc = this.peer(); this.channel(pc.createDataChannel('files')); await pc.setLocalDescription(); await this.say({ sdp: pc.localDescription }); }
      return;
    }
    const m = await this.lk!.open(d) as { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit }, pc = this.pc ?? this.peer();
    if (m.sdp) {
      await pc.setRemoteDescription(m.sdp);
      for (const c of this.early.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      if (m.sdp.type === 'offer') { await pc.setLocalDescription(); await this.say({ sdp: pc.localDescription }); }
    } else if (m.ice) { if (pc.remoteDescription) await pc.addIceCandidate(m.ice).catch(() => {}); else this.early.push(m.ice); }
  }
  private peer() {
    const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
    pc.onicecandidate = e => { if (e.candidate) void this.say({ ice: e.candidate.toJSON() }); };
    pc.ondatachannel = e => this.channel(e.channel);
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { if (this.state === 'on') this.stop(); else this.fail(); } };
    return pc;
  }
  private channel(ch: RTCDataChannel) {
    this.ch = ch; ch.binaryType = 'arraybuffer'; ch.bufferedAmountLowThreshold = HIGH / 4;
    /* (they talk directly now: the service is not needed any more) */
    ch.onopen = () => { clearTimeout(this.late); this.set('on'); this.ws?.close(); };
    ch.onclose = () => this.stop();
    ch.onmessage = e => { if (!this.take(e.data)) this.stop(); };
  }
  /** What arrives: a file's name and size, its bytes, its end. False when it is not what was announced. */
  private take(d: string | ArrayBuffer): boolean {
    if (typeof d !== 'string') {
      const f = this.inn; if (!f || f.had + d.byteLength > f.size) return false;
      f.parts.push(d); f.had += d.byteLength; this.on.progress?.(f.had, f.size, false, f.name); return true;
    }
    let m: { k?: string; name?: string; type?: string; size?: number }; try { m = JSON.parse(d); } catch { return false; }
    if (m.k === 'got') { this.acks.shift()?.(); return true; }
    if (m.k === 'file') {
      const size = Number(m.size); if (this.inn || !Number.isInteger(size) || size < 0 || size > MAX_FILE) return false;
      this.inn = { name: safeName(m.name), type: String(m.type ?? '').slice(0, 100), size, had: 0, parts: [] }; return true;
    }
    if (m.k === 'end') {
      const f = this.inn; if (!f || f.had !== f.size) return false;
      this.inn = null; const bytes = new Uint8Array(f.size); let at = 0; for (const p of f.parts) { bytes.set(new Uint8Array(p), at); at += p.byteLength; }
      this.ch!.send(JSON.stringify({ k: 'got' })); this.on.file?.({ name: f.name, type: f.type, bytes }); return true;
    }
    return false;
  }
  /** Sends one file; done when the other device has all of it. */
  send(f: File): Promise<void> {
    const go = async () => {
      const ch = this.ch; if (!ch || ch.readyState !== 'open') throw new Error('closed');
      if (f.size > MAX_FILE) throw new Error('large');
      ch.send(JSON.stringify({ k: 'file', name: f.name, type: f.type, size: f.size }));
      for (let at = 0; at < f.size; at += CHUNK) {
        if (ch.bufferedAmount > HIGH) await new Promise<void>((ok, no) => { ch.addEventListener('bufferedamountlow', () => ok(), { once: true }); ch.addEventListener('close', () => no(new Error('closed')), { once: true }); });
        const part = await f.slice(at, at + CHUNK).arrayBuffer(); if (ch.readyState !== 'open') throw new Error('closed');
        ch.send(part); this.on.progress?.(Math.min(f.size, at + CHUNK), f.size, true, f.name);
      }
      const got = new Promise<void>((ok, no) => { this.acks.push(ok); ch.addEventListener('close', () => no(new Error('closed')), { once: true }); });
      ch.send(JSON.stringify({ k: 'end' })); await got;
    };
    const mine = this.sending.then(go); this.sending = mine.catch(() => {}); return mine;
  }
  private end() { clearTimeout(this.late); this.ws?.close(); this.ch?.close(); this.pc?.close(); this.inn = null; }
  stop() { this.set('off'); this.end(); }
}
