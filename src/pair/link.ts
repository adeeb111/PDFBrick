// Files straight between a phone and a PC. The PC shows a QR code with a room and a key; the phone reads it, the two find
// each other through a small service (services/pair) and then talk directly (WebRTC, always encrypted). The key is only in
// the code, after the #, which browsers never send: what goes through the service is locked with it, so the service
// cannot read it or put itself in between.

/** The service's address (wss://…). Empty: there is none yet, and nothing in the app offers this. */
export const PAIR: string = 'wss://pdfbrick-pair.orkoadeeb.workers.dev';
/** (while developing, another address can be tried: localStorage pdfbrick.pairdev) */
const HERE = (import.meta.env.DEV && typeof localStorage !== 'undefined' && localStorage.getItem('pdfbrick.pairdev')) || PAIR || (import.meta.env.DEV ? 'ws://localhost:8787' : '');
export const service = () => HERE;
export const pairReady = () => !!HERE && typeof RTCPeerConnection === 'function' && !!globalThis.crypto?.subtle;

const CHUNK = 64 * 1024, HIGH = 4 * 1024 * 1024, TELL = 2 * 1024 * 1024, AHEAD = 16 * 1024 * 1024;
/** How long a file may stand still, and how long its last part may take to be written down, before it is given up. */
const WORDS = 4000, ASK_MS = 90_000, STILL_MS = 60_000, KEEP_MS = 10 * 60_000;
/** The largest file taken where it is held in memory while it arrives (a browser); the Windows app writes it down instead. */
export const MAX_FILE = 500 * 1024 * 1024;

export const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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

export type PairState = 'waiting' | 'joining' | 'asking' | 'on' | 'off' | 'failed';
const hash = async (...parts: string[]) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\n'))));
/** The number both screens show before the PC's Allow. It is worked out from the certificates of this very connection, the
 *  code, and a random part from each side; the PC is bound to its own part (its hash goes first) before it sees the
 *  phone's. So someone in between would show another number on each side, and has one try in a million, not many. */
export const numberOf = async (key: string, pcCert: string, phoneCert: string, pcPart: string, phonePart: string) => { const h = await hash('pdfbrick number', key, pcCert, phoneCert, pcPart, phonePart); return String(new DataView(h.buffer).getUint32(0) % 1_000_000).padStart(6, '0').replace(/^(...)/, '$1 '); };
const certOf = (sdp?: string) => (sdp?.match(/^a=fingerprint:.+$/gim) ?? []).map(x => x.trim().toLowerCase()).sort().join();
/** What the phone calls itself, for the question on the PC: only a kind of phone, nothing about the person. */
const kindOf = () => /iPhone|iPad|Android/.exec(navigator.userAgent)?.[0] ?? '';
/** A file that arrived: the file itself, or where it was written. `alone`: it was sent by itself, not as one of several. */
export interface Got { name: string; type: string; size: number; alone: boolean; blob?: Blob; path?: string }
/** Where a file goes while it arrives. `end` answers once it is safe there. */
export interface Sink { part(b: Uint8Array): Promise<void>; end(): Promise<{ blob?: Blob; path?: string }>; drop(): void }
export interface PairEvents {
  state?: (s: PairState) => void; file?: (f: Got) => void; progress?: (done: number, of: number, sending: boolean, name: string) => void;
  /** the largest file this device takes, and where one goes; not given: MAX_FILE, in memory */
  max?: number; sink?: (name: string, size: number) => Promise<Sink>;
  /** the PC lets the phone in without asking: a shop's counter, where nothing prints before the shop says so */ open?: boolean;
  /** something short the other one said (`note`) */ word?: (d: unknown) => void;
  /** a file that did not arrive whole or could not be kept */ lost?: (name: string) => void;
}
/** Kept by the browser (which puts large ones on the disk itself): 8 MB at a time leaves the page's own memory. */
export const inMemory = async (): Promise<Sink> => { let all: Blob[] = [], now: Uint8Array[] = [], held = 0; const put = () => { if (held) all.push(new Blob(now as BlobPart[])); now = []; held = 0; }; return { async part(b) { now.push(b); held += b.length; if (held >= 8 << 20) put(); }, async end() { put(); return { blob: new Blob(all) }; }, drop() { all = []; now = []; } }; };
/** What a name may be on the other device: no folders, nothing hidden. */
export const safeName = (n: unknown) => String(n ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^[.\s]+/, '').trim().slice(0, 180) || 'file';

export class Pair {
  state: PairState = 'waiting';
  private ws: WebSocket | null = null; private pc: RTCPeerConnection | null = null; private ch: RTCDataChannel | null = null;
  private lk: Awaited<ReturnType<typeof lock>> | null = null; private early: RTCIceCandidateInit[] = []; private turn: Promise<void> = Promise.resolve();
  private late: ReturnType<typeof setTimeout> | undefined; private sending: Promise<void> = Promise.resolve();
  /** what the other one said: the largest file it takes; how much of this file it has written, that it is safe, or why not */
  private theirMax = MAX_FILE; private kept = 0; private got = false; private no = ''; private woken: (() => void) | null = null;
  private work: Promise<void> = Promise.resolve();
  /** the file arriving, and the last one announced, which may still be being written; each has the number its sender gave */
  private last: Pair['inn'] = null; private mine = 0;
  private inn: { id: number; name: string; type: string; size: number; had: number; alone: boolean; down: number; told: number; sink?: Sink; dead: boolean } | null = null;
  constructor(private code: Code, private me: 'pc' | 'phone', private on: PairEvents) {}

  /** Whether a file is arriving now. */
  get taking() { return !!this.inn; }
  /** While it asks: the number on both screens, and what kind of phone it is. */
  number = ''; phone = '';
  private part = ''; private bound = '';
  private set(s: PairState) { if (this.state === s || this.state === 'off' || this.state === 'failed') return; this.state = s; this.on.state?.(s); }
  async start() {
    this.lk = await lock(this.code.key, this.me);
    if (this.state !== 'waiting') return;
    const ws = this.ws = new WebSocket(`${HERE}/r/${this.code.room}`);
    /* (one at a time, in the order they came: opening them takes a moment each) */
    ws.onmessage = e => { const d = String(e.data); this.turn = this.turn.then(() => this.heard(d)).catch(() => { this.fail(); }); };
    ws.onclose = ws.onerror = () => { if ((this.state === 'waiting' || this.state === 'joining') && this.ch?.readyState !== 'open') this.fail(); };
    if (this.me === 'phone') this.wait(25_000);
  }
  private wait(ms: number) { clearTimeout(this.late); this.late = setTimeout(() => { if (this.state !== 'on') this.fail(); }, ms); }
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
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { if (this.state === 'on' || this.state === 'asking') this.stop(); else this.fail(); } };
    return pc;
  }
  private channel(ch: RTCDataChannel) {
    this.ch = ch; ch.binaryType = 'arraybuffer'; ch.bufferedAmountLowThreshold = HIGH / 4;
    /* (they talk directly now: the service is not needed any more) */
    ch.onopen = () => {
      this.wait(ASK_MS); this.set('joining'); this.ws?.close(); this.part = b64(crypto.getRandomValues(new Uint8Array(16)));
      if (this.me === 'pc') void hash(this.part).then(h => this.tell({ k: 'bound', h: b64(h) }));
    };
    ch.onbufferedamountlow = () => this.woken?.();
    ch.onclose = () => this.stop();
    ch.onmessage = e => {
      if (this.state === 'on') { if (!this.take(e.data)) this.stop(); return; }
      const d: unknown = e.data; if (typeof d !== 'string' || d.length > 500) { this.stop(); return; }
      this.turn = this.turn.then(async () => { if (!await this.meet(JSON.parse(d))) this.stop(); }).catch(() => this.stop());
    };
  }
  /** Before the PC's Allow: only the few words that make the number, each once and in its turn. */
  private async meet(m: { k?: string; h?: string; n?: string; dev?: string; max?: number }): Promise<boolean> {
    const text = (x: unknown, most: number) => (typeof x === 'string' && x.length <= most ? x : ''), mine = certOf(this.pc?.localDescription?.sdp), theirs = certOf(this.pc?.remoteDescription?.sdp), key = this.code.key;
    if (this.me === 'phone') {
      if (m.k === 'bound' && !this.bound && text(m.h, 60)) { this.bound = m.h!; this.tell({ k: 'part', n: this.part, dev: kindOf() }); return true; }
      if (m.k === 'show' && this.bound && !this.number && text(m.n, 40) && b64(await hash(m.n!)) === this.bound) { this.number = await numberOf(key, theirs, mine, m.n!, this.part); this.set('asking'); return true; }
      if (m.k === 'yes' && this.state === 'asking') { this.theirMax = Number(m.max) > 0 ? Number(m.max) : MAX_FILE; clearTimeout(this.late); this.tell({ k: 'hi', max: this.on.max ?? MAX_FILE }); this.set('on'); return true; }
      return false;
    }
    if (m.k !== 'part' || this.number || !text(m.n, 40)) return false;
    this.number = await numberOf(key, mine, theirs, this.part, m.n!); this.phone = ['iPhone', 'iPad', 'Android'].includes(m.dev ?? '') ? m.dev! : ''; this.tell({ k: 'show', n: this.part }); this.set('asking'); if (this.on.open) this.allow(); return true;
  }
  /** Says something short to the other one (only once files may go). */
  note(d: unknown) { if (this.state === 'on') this.tell({ k: 'w', d }); }
  /** The person at the PC saw the same number on their phone: from now on files go. */
  allow() { if (this.me !== 'pc' || this.state !== 'asking') return; clearTimeout(this.late); this.tell({ k: 'yes', max: this.on.max ?? MAX_FILE }); this.set('on'); }
  private tell(o: unknown) { if (this.ch?.readyState === 'open') this.ch.send(JSON.stringify(o)); }
  /** What arrives: a file's name and size, its bytes, its end. False when it is not what was announced. */
  private take(d: string | ArrayBuffer): boolean {
    if (typeof d !== 'string') {
      const f = this.inn; if (!f || f.had + d.byteLength > f.size) return false;
      f.had += d.byteLength; if (f.dead) return true;
      const b = new Uint8Array(d); this.then(f, async () => {
        await f.sink!.part(b); f.down += b.length; this.on.progress?.(f.down, f.size, false, f.name);
        /* (told now and then, so the other one never runs far ahead of a slow disk) */
        if (f.down - f.told >= TELL) { f.told = f.down; this.tell({ k: 'at', id: f.id, n: f.down }); }
      });
      return true;
    }
    let m: { k?: string; name?: string; type?: string; size?: number; max?: number; n?: number; why?: string; of?: number; id?: number }; try { m = JSON.parse(d); } catch { return false; }
    if (m.k === 'hi') { this.theirMax = Number(m.max) > 0 ? Number(m.max) : MAX_FILE; return true; }
    /* (a word about an earlier file, stopped since, is not about this one) */
    if ((m.k === 'at' || m.k === 'got' || m.k === 'no') && m.id !== this.mine) return true;
    if (m.k === 'w') { if (d.length <= WORDS) this.on.word?.((m as { d?: unknown }).d); return d.length <= WORDS; }
    if (m.k === 'at') { this.kept = Number(m.n) || 0; this.woken?.(); return true; }
    if (m.k === 'got') { this.got = true; this.woken?.(); return true; }
    if (m.k === 'no') { this.no = String(m.why ?? 'save').slice(0, 20); this.woken?.(); return true; }
    if (m.k === 'file') {
      const size = Number(m.size); if (this.inn || !Number.isInteger(size) || size < 0 || size > (this.on.max ?? MAX_FILE)) return false;
      const f = this.last = this.inn = { id: Number(m.id) || 0, name: safeName(m.name), type: String(m.type ?? '').slice(0, 100), size, had: 0, alone: m.of === 1, down: 0, told: 0, dead: false } as NonNullable<Pair['inn']>;
      this.then(f, async () => { f.sink = await (this.on.sink ?? inMemory)(f.name, size); }); return true;
    }
    if (m.k === 'stop') { const f = this.last; this.inn = null; if (f && f.id === m.id) this.leave(f); return true; }
    if (m.k === 'end') {
      const f = this.inn; this.inn = null; if (!f) return true; if (f.had !== f.size) return false;
      this.then(f, async () => { const kept = await f.sink!.end(); f.sink = undefined; if (this.last === f) this.last = null; this.tell({ k: 'got', id: f.id }); this.on.file?.({ name: f.name, type: f.type, size: f.size, alone: f.alone, ...kept }); }); return true;
    }
    return false;
  }
  /** One step after another; a file that cannot be kept is given up and the other one told, and the link stays. */
  private then(f: NonNullable<Pair['inn']>, step: () => Promise<void>) {
    this.work = this.work.then(async () => { if (!f.dead) await step(); }).catch(() => { this.tell({ k: 'no', id: f.id, why: 'save' }); this.leave(f); });
  }
  private leave(f: NonNullable<Pair['inn']>) { if (f.dead) return; f.dead = true; this.on.lost?.(f.name); this.work = this.work.then(() => { f.sink?.drop(); f.sink = undefined; }); }

  /** Waits until something is so; ended when the link closes, the other one says no, it is stopped, or nothing moves. */
  private async until(so: () => boolean, ms: number, stop?: AbortSignal) {
    const ch = this.ch!; let end = performance.now() + ms, was = this.kept, low = ch.bufferedAmount;
    while (!so()) {
      if (stop?.aborted) throw new Error('stopped'); if (this.no) throw new Error(this.no); if (ch.readyState !== 'open') throw new Error('closed');
      if (this.kept !== was || ch.bufferedAmount < low) { was = this.kept; end = performance.now() + ms; } low = ch.bufferedAmount;
      if (performance.now() > end) throw new Error('still');
      await new Promise<void>(ok => { const late = setTimeout(ok, 1000); this.woken = () => { clearTimeout(late); ok(); }; }); this.woken = null;
    }
  }
  /** Sends one file (of so many); done when it is safe on the other device. */
  send(f: File, of = 1, stop?: AbortSignal): Promise<void> {
    const go = async () => {
      const ch = this.ch; if (!ch || ch.readyState !== 'open') throw new Error('closed');
      if (f.size > this.theirMax) throw new Error('large'); if (stop?.aborted) throw new Error('stopped');
      this.kept = 0; this.got = false; this.no = ''; const id = ++this.mine;
      this.tell({ k: 'file', id, name: f.name, type: f.type, size: f.size, of });
      const wake = () => this.woken?.(); stop?.addEventListener('abort', wake);
      try {
        for (let at = 0; at < f.size; at += CHUNK) {
          if (stop?.aborted || this.no || ch.bufferedAmount > HIGH || at - this.kept > AHEAD) await this.until(() => !stop?.aborted && !this.no && ch.bufferedAmount <= HIGH && at - this.kept <= AHEAD, STILL_MS, stop);
          const part = await f.slice(at, at + CHUNK).arrayBuffer().catch(() => { throw new Error('read'); }); if (ch.readyState !== 'open') throw new Error('closed');
          ch.send(part); this.on.progress?.(Math.min(f.size, at + CHUNK), f.size, true, f.name);
        }
        this.tell({ k: 'end' }); await this.until(() => this.got, KEEP_MS, stop);
      } catch (e) { this.tell({ k: 'stop', id }); throw e; } finally { stop?.removeEventListener('abort', wake); }
    };
    const mine = this.sending.then(go); this.sending = mine.catch(() => {}); return mine;
  }
  private end() { clearTimeout(this.late); this.ws?.close(); this.ch?.close(); this.pc?.close(); const f = this.inn; this.inn = null; if (f) this.leave(f); this.woken?.(); }
  stop() { this.set('off'); this.end(); }
}
