// Packets: a capture's packets as header lines (never payloads), to read, filter and copy into a document. The reading
// is topogram's capture reader (src/packets/capread.ts).
import { esc, toast, readFiles } from '../app/dom';
import { packetBoxes, boxName, boxKind } from '../packets/boxes';
import { fieldsOf, compileFilter, looksLikeFilter, readColourRules, type Fields, type ColourRule } from '../packets/dfilter';
import { row } from '../ui/rows';

import { MAX_PACKETS, wallClock, type Row, type Cap } from '../packets/capture';

const ROW_H = 26;
let cap: Cap | null = null;
// several captures opened together stay open; the bar switches between them (each keeps its filter)
const caps: Cap[] = [];
const MAX_CAPS = 8;
let shown: Row[] = [];
let picked = new Set<number>();          /* packet numbers */
let anchor = -1, focus = -1, query = '';
let view: 'lines' | 'boxes' = 'lines';
let body: HTMLElement | null = null;
// Wireshark display filters and colouring rules (dfilter.ts): fields are read once per packet, when first needed
const fieldCache = new WeakMap<Row, Fields>();
const fieldsFor = (r: Row) => { let f = fieldCache.get(r); if (!f) { f = fieldsOf(r); fieldCache.set(r, f); } return f; };
const CKEY = 'pdfbrick.colorfilters', CON = 'pdfbrick.colorfilters.on';
let colours: ColourRule[] = [], coloursOn = false;
try { const t = localStorage.getItem(CKEY); if (t) colours = readColourRules(t).rules; coloursOn = localStorage.getItem(CON) === '1' && colours.length > 0; } catch { /* none kept */ }
const colourCache = new WeakMap<Row, ColourRule | null>();
const colourOf = (r: Row) => { if (!coloursOn) return null; let c = colourCache.get(r); if (c === undefined) { const f = fieldsFor(r); c = colours.find(x => x.test(f)) ?? null; colourCache.set(r, c); } return c; };

/** Opens a capture file in Inspect ▸ Packets. */
export async function openCapture(f: { name: string; bytes: Uint8Array }) {
  const { state } = await import('../app/state');
  // the same checks as every other reader: not empty, not too big, really a capture
  const { checkContents, MAX_FILE } = await import('../formats/open');
  try {
    if (!f.bytes.length) throw new Error('the file is empty');
    if (f.bytes.length > MAX_FILE) throw new Error('it is bigger than 512 MB, too big to open here');
    checkContents(f);
  } catch (e) { toast(`${f.name} could not be read: ${(e as Error).message}.`, 'bad'); return; }
  if (state.prefs.packNetwork !== 'on') {
    // opening a capture is a clear sign of the work: the pack is turned on, and the toast says how to turn it off
    const { applyPrefs, savePrefs } = await import('../ui/settings');
    state.prefs = { ...state.prefs, packNetwork: 'on' };
    applyPrefs(state.prefs); savePrefs(state.prefs);
    toast('Turned on the Network engineering pack for packet captures. Settings ▸ Packs for your work turns it off.');
  }
  if (cap) cap.query = query;
  // read in the reader worker (time limit and Cancel, as for every other file kind), then kept like any other file
  const { runReader } = await import('../formats/run-reader');
  const { newPassport, keepPassport } = await import('../formats/passport');
  const rep = newPassport(f, 'Packet capture');
  try { cap = await runReader('capture', f.bytes, f.name); }
  catch (e) { const { friendly } = await import('../formats/open'); rep.failed = friendly(e); keepPassport(rep); toast(`${f.name} could not be read: ${friendly(e)}.`, 'bad'); return; }
  rep.into = 'Inspect ▸ Packets (header lines only, never payloads)';
  rep.facts.push(['Kind', cap.kind || 'capture'], ['Link', cap.link || '—'], ['Packets', cap.rows.length.toLocaleString()]);
  rep.imported.push(`${cap.rows.length.toLocaleString()} packet${cap.rows.length === 1 ? '' : 's'} as header lines`);
  if (cap.capped) rep.left.push(`packets after the first ${MAX_PACKETS.toLocaleString()}`);
  if (cap.damaged) rep.left.push(cap.damaged);
  rep.notes.push(...cap.notes.slice(0, 10));
  keepPassport(rep);
  caps.push(cap);
  if (caps.length > MAX_CAPS) { const gone = caps.shift()!; toast(`${gone.name} was closed: Packets keeps the last ${MAX_CAPS} captures.`); }
  picked = new Set(); anchor = focus = -1; query = '';
  if (cap.damaged && !cap.rows.length) toast(`${f.name}: ${cap.damaged}`, 'bad');
  const { openTab } = await import('./inspect');
  openTab('packets');
}


// a capture that keeps nanoseconds shows them; others show microseconds
const secs = (t: number | null) => (t === null ? '—' : t.toFixed(cap?.nano ? 9 : 6));
const line = (r: Row) => r.layers.join(' › ');
// the list leaves out Ethernet addresses so the interesting part of each line is visible; the details keep them
const brief = (r: Row) => r.layers.map(l => l.replace(/^Eth [0-9a-f:]{17} → [0-9a-f:]{17}$/, 'Eth')).join(' › ');

export function mountPackets(el: HTMLElement) {
  body = el;
  if (!cap) {
    el.innerHTML = `<div class="empty"><div class="drop pdrop"><h1>Packets</h1>
      <p>Open a packet capture (.pcap or .pcapng) to read each packet's headers: Ethernet, VLAN, MPLS, IP, TCP, UDP, tunnels and the control protocols. Payloads are never shown.</p>
      <div class="row"><button class="primary press" data-pick>Choose a capture</button></div><p class="hint">Or drop it here.</p></div></div>`;
    el.querySelector('[data-pick]')!.addEventListener('click', choose);
    el.ondragover = e => e.preventDefault();
    el.ondrop = e => { e.preventDefault(); e.stopPropagation(); void readFiles([...(e.dataTransfer?.files ?? [])]).then(([f]) => f && openCapture(f)); };
    return;
  }
  const c = cap;
  const span = c.rows.reduce((m, r) => (r.t !== null && r.t > m ? r.t : m), 0);
  el.innerHTML = `<div class="cmpbar pbar">
      ${caps.length > 1 ? `<select class="pcapsel" data-capsel aria-label="Capture" title="${caps.length} captures open">${caps.map((x, k) => `<option value="${k}"${x === c ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : `<span class="pill" title="${esc(c.name)}">${esc(c.name)}</span>`}
      <span class="hint"${c.start ? ` title="First packet at ${esc(wallClock(c.start, 0, c.nano ? 9 : 6))}"` : ''}>${c.rows.length.toLocaleString()} packet${c.rows.length === 1 ? '' : 's'}${c.capped ? ` (first ${MAX_PACKETS.toLocaleString()})` : ''} · ${c.start ? `from ${esc(wallClock(c.start, 0, 0))} · ` : ''}${span.toFixed(3)} s · ${esc(c.link || 'no interfaces')} · ${c.kind}</span>
      <span class="grow"></span>
      <label class="pfilter"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input data-q placeholder="Filter: 10.0.0.1 bgp, or ip.addr == 10.0.0.0/8 && tcp.port == 179" value="${esc(query)}" spellcheck="false" autocomplete="off" aria-label="Filter packets: words, or a Wireshark display filter"><span class="pfmode" aria-live="polite"></span></label>
      <div class="menuwrap"><button class="secondary press" data-colours aria-haspopup="menu" aria-expanded="false" title="Wireshark's colouring rules for the rows">Colours</button><div class="menu pcolmenu" role="menu" hidden></div></div>
      <button class="secondary press" data-copy disabled>Copy</button>
      <button class="secondary press" data-map title="The packets showing (after the filter) as a network: each address a box, each pair that talked a link with what they spoke">Network map</button>
      <button class="secondary press" data-flow disabled title="The selected packets as a call flow (ladder) in Draw: one line per address, one arrow per message">Call flow</button>
      <button class="secondary press" data-draw disabled title="The packet as boxes in Draw, ready to move, rename and save as a brick">Add to drawing</button>
      <button class="primary press" data-doc disabled>Add to document</button>
      <button class="iconbtn press" data-pick aria-label="Open another capture" title="Open another capture"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h6l2 2h8v10H4z"/></svg></button>
    </div>
    ${c.damaged || c.notes.length || c.drops || c.rows.some(r => r.bad) ? `<details class="pnotes"><summary>${[
      c.damaged && 'The file is damaged',
      c.notes.length && `${c.notes.length} note${c.notes.length === 1 ? '' : 's'}`,
      c.drops && `${c.drops.toLocaleString()} packets dropped while capturing`,
      c.rows.some(r => r.bad) && `${c.rows.filter(r => r.bad).length} packets break their own lengths`,
    ].filter(Boolean).join(' · ')}</summary><ul>${[c.damaged, ...c.notes].filter(Boolean).map(n => `<li>${esc(n)}</li>`).join('')}</ul></details>` : ''}
    <div class="ptable" role="grid" aria-label="Packets" aria-multiselectable="true" tabindex="0">
      <div class="prow phead" role="row"><span>No.</span><span>Time</span><span>Source</span><span>Destination</span><span>Protocol</span><span>Length</span><span>Headers</span></div>
      <div class="pscroll"><div class="pspace"></div></div>
    </div>
    <section class="pdetail" aria-label="Packet headers"><p class="hint">Click a packet to see its headers one layer per line. Shift or Ctrl selects several; Ctrl+C copies them.</p></section>`;
  const q = el.querySelector<HTMLInputElement>('[data-q]')!;
  q.oninput = () => { query = q.value; filter(); };
  el.querySelector('[data-pick]')!.addEventListener('click', choose);
  el.querySelector('[data-colours]')!.addEventListener('click', e => colourMenu(e.currentTarget as HTMLElement));
  el.querySelector<HTMLSelectElement>('[data-capsel]')?.addEventListener('change', e => {
    const next = caps[Number((e.target as HTMLSelectElement).value)]; if (!next || next === cap) return;
    cap!.query = query; cap = next; query = next.query ?? ''; picked = new Set(); anchor = focus = -1;
    mountPackets(el); el.querySelector<HTMLElement>('[data-capsel]')?.focus();
  });
  el.querySelector('[data-copy]')!.addEventListener('click', () => void copy());
  el.querySelector('[data-doc]')!.addEventListener('click', () => void toDocument());
  el.querySelector('[data-draw]')!.addEventListener('click', () => void toDrawing());
  el.querySelector('[data-flow]')!.addEventListener('click', () => void toCallFlow());
  el.querySelector('[data-map]')!.addEventListener('click', () => void toNetworkMap());
  const scroll = el.querySelector<HTMLElement>('.pscroll')!;
  scroll.onscroll = () => paint();
  scroll.onclick = e => { const r = (e.target as HTMLElement).closest<HTMLElement>('[data-n]'); if (r) pick(Number(r.dataset.n), e); };
  const grid = el.querySelector<HTMLElement>('.ptable')!;
  grid.onkeydown = e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); picked = new Set(shown.map(r => r.n)); paint(); detail(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); void copy(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const i = shown.findIndex(r => r.n === focus), j = Math.max(0, Math.min(shown.length - 1, (i < 0 ? -1 : i) + (e.key === 'ArrowDown' ? 1 : -1)));
      if (shown[j]) { pick(shown[j].n, e); const top = j * ROW_H; if (top < scroll.scrollTop) scroll.scrollTop = top; else if (top + ROW_H > scroll.scrollTop + scroll.clientHeight) scroll.scrollTop = top + ROW_H - scroll.clientHeight; }
    }
  };
  filter();
}

/** Picks a capture file to open (also Learn ▸ Read a packet capture). */
export function choose() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.pcap,.pcapng,.cap';
  input.onchange = async () => { const [f] = await readFiles([...(input.files ?? [])]); if (f) await openCapture(f); };
  input.click();
}

// each filter run has a number: a newer keystroke stops an older run that is still going
let filterRun = 0;

function filter() {
  if (!cap || !body) return;
  const c = cap, run = ++filterRun;
  const label = body.querySelector<HTMLElement>('.pfmode'), box = body.querySelector<HTMLElement>('.pfilter');
  const mode = (text: string, bad: boolean, title = '') => { if (label) { label.textContent = text; label.title = title; } box?.classList.toggle('bad', bad); box?.classList.toggle('df', !!text && !bad); };
  if (looksLikeFilter(query)) {
    // a Wireshark display filter: one it cannot read is shown in red and the list stays as it was
    const test = compileFilter(query);
    if ('error' in test) { mode(/ is not a (field|protocol) PDFBrick reads$/.test(test.error) ? `Unknown: ${test.error.split(' ')[0]}` : 'Not read', true, `Not read as a filter: ${test.error}`); return; }
    // the fields of each packet are read the first time a filter needs them: on a big capture that is done in slices
    // of about 30 ms, so the window keeps answering while it runs
    const out: Row[] = [];
    let k = 0;
    const step = () => {
      if (run !== filterRun || cap !== c || !body) return;
      const stop = performance.now() + 30;
      while (k < c.rows.length && performance.now() < stop) for (const e = Math.min(c.rows.length, k + 1000); k < e; k++) if (test(fieldsFor(c.rows[k]))) out.push(c.rows[k]);
      if (k < c.rows.length) { mode(`Filter ${Math.floor((k * 100) / c.rows.length)}%`, false, 'Reading the packets for the filter'); setTimeout(step, 0); return; }
      mode('Filter', false, 'Read as a Wireshark display filter');
      shown = out;
      body.querySelector<HTMLElement>('.pspace')!.style.height = `${shown.length * ROW_H}px`;
      paint();
    };
    step();
    return;
  } else {
    mode('', false);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    shown = words.length ? cap.rows.filter(r => { const hay = `${r.src} ${r.dst} ${r.proto} ${line(r)}`.toLowerCase(); return words.every(w => hay.includes(w)); }) : cap.rows;
  }
  body.querySelector<HTMLElement>('.pspace')!.style.height = `${shown.length * ROW_H}px`;
  paint();
}

function paint() {
  if (!body) return;
  const scroll = body.querySelector<HTMLElement>('.pscroll')!, space = body.querySelector<HTMLElement>('.pspace')!;
  const first = Math.max(0, Math.floor(scroll.scrollTop / ROW_H) - 10), last = Math.min(shown.length, first + Math.ceil(scroll.clientHeight / ROW_H) + 20);
  space.innerHTML = shown.length ? shown.slice(first, last).map((r, k) => { const c = picked.has(r.n) ? null : colourOf(r); return `<div class="prow${picked.has(r.n) ? ' on' : ''}${r.bad || /cut short|not read\)|below/.test(line(r)) ? ' warn' : ''}" role="row" aria-selected="${picked.has(r.n)}" data-n="${r.n}" style="top:${(first + k) * ROW_H}px${c ? `;background:${c.bg};color:${c.fg}` : ''}"${c ? ` title="${esc(c.name)}"` : ''}>
      <span>${r.n}</span><span>${secs(r.t)}</span><span title="${esc(r.src)}">${esc(r.src)}</span><span title="${esc(r.dst)}">${esc(r.dst)}</span><span>${esc(r.proto)}</span><span>${r.orig}</span><span title="${esc(line(r))}">${esc(brief(r))}</span></div>`; }).join('')
    : `<p class="hint pnone">No packets match “${esc(query)}”.</p>`;
  const n = picked.size;
  body.querySelector<HTMLButtonElement>('[data-copy]')!.disabled = !n;
  body.querySelector<HTMLButtonElement>('[data-draw]')!.disabled = !n;
  body.querySelector<HTMLButtonElement>('[data-flow]')!.disabled = n < 2;
  const doc = body.querySelector<HTMLButtonElement>('[data-doc]')!;
  doc.disabled = !n;
  doc.textContent = n > 1 ? `Add ${n} to document` : 'Add to document';
}

function pick(n: number, e: MouseEvent | KeyboardEvent) {
  const order = shown.map(r => r.n);
  if (e.shiftKey && anchor >= 0) {
    const a = order.indexOf(anchor), b = order.indexOf(n);
    if (!(e.ctrlKey || e.metaKey)) picked = new Set();
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) if (k >= 0) picked.add(order[k]);
  } else if (e.ctrlKey || e.metaKey) { picked.has(n) ? picked.delete(n) : picked.add(n); anchor = n; }
  else { picked = new Set([n]); anchor = n; }
  focus = n;
  paint(); detail();
}

function detail() {
  if (!cap || !body) return;
  const d = body.querySelector<HTMLElement>('.pdetail')!;
  const r = cap.rows[focus - 1];
  if (!r) return;
  d.onclick = e => { const v = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')?.dataset.v as typeof view | undefined; if (v && v !== view) { view = v; detail(); } };
  d.innerHTML = `<header><b>Packet ${r.n}</b><div class="seg pview" role="radiogroup" aria-label="Show as"><button type="button" role="radio" data-v="lines" aria-checked="${view === 'lines'}">Lines</button><button type="button" role="radio" data-v="boxes" aria-checked="${view === 'boxes'}">Boxes</button></div><span class="hint">${secs(r.t)} s${cap.start && r.t !== null ? ` (${esc(wallClock(cap.start, r.t, cap.nano ? 9 : 6))})` : ''} · ${r.len} of ${r.orig} bytes captured${r.dir ? ` · ${r.dir === 'in' ? 'received' : 'sent'}` : ''}${cap.ifaces.length > 1 ? ` · ${esc(cap.ifaces[r.ifn] ?? '')}` : ''}${picked.size > 1 ? ` · ${picked.size} selected` : ''}</span></header>
    ${view === 'boxes' ? `<pre class="pboxes">${esc(packetBoxes(r.layers))}</pre>` : `<ol>${r.layers.map((l, i) => `<li style="--i:${i}">${esc(l)}</li>`).join('')}</ol>`}${r.bad ? `<p class="pbad">This packet ${esc(r.bad)}.</p>` : ''}`;
}

/** The selected packets as text: boxes, or one line each (the layers when one packet is selected). */
export function selectedText(): string {
  if (!cap) return '';
  const rows = cap.rows.filter(r => picked.has(r.n));
  if (view === 'boxes') return rows.map(r => `Packet ${r.n}  ${secs(r.t)} s  ${r.orig} bytes\n${packetBoxes(r.layers)}`).join('\n\n');
  if (rows.length === 1) { const r = rows[0]; return [`Packet ${r.n}  ${secs(r.t)} s  ${r.orig} bytes`, ...r.layers.map((l, i) => `${'  '.repeat(i)}${l}`)].join('\n'); }
  const w = (s: string, n: number) => (s.length > n ? s : s.padEnd(n));
  return rows.map(r => `${w(String(r.n), 6)} ${w(secs(r.t), 12)} ${w(r.proto, 10)} ${brief(r)}`).join('\n');
}

async function copy() {
  const t = selectedText();
  if (!t) return;
  await navigator.clipboard.writeText(t);
  toast(picked.size > 1 ? `Copied ${picked.size} packets.` : 'Copied the packet headers.');
}

/** Puts the selected headers into a document as a code block: the one open in Edit, or a new one. */
async function toDocument() {
  const t = selectedText();
  if (!t || !cap) return;
  const { codeHtml } = await import('../text/code');
  const html = (await codeHtml(t, 'plaintext')).html;
  const { appendToDocument } = await import('./edit');
  if (appendToDocument(`<p>From ${esc(cap.name)}:</p>${html}`)) { toast('Added to the document in Edit.'); return; }
  const { newDocument } = await import('../office/newfile');
  await newDocument(undefined, `<p>From ${esc(cap.name)}:</p>${html}<p><br></p>`, `${cap.name.replace(/\.[^.]+$/, '')} packets.pdf`);
  toast('Opened a new document with the packets. Keep writing around them.');
}

const KIND_COLOUR = { link: '#5B6270', label: '#6B47D6', ip: '#1F5FD6', transport: '#1E8E5A', tunnel: '#B7791F', other: '#5B6270' } as const;

/** The selected packets (up to 6) as rows of boxes in Draw: a ready-made piece to build a slide or a document on. */
async function toDrawing() {
  if (!cap) return;
  const rows = cap.rows.filter(r => picked.has(r.n)).slice(0, 6);
  if (!rows.length) return;
  const { uid } = await import('../draw/model');
  const p = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] } as import('../draw/model').DPage;
  const H = 34, GAP = 34;
  rows.forEach((r, k) => {
    const names = r.layers.map(l => boxName(l.replace(/→/g, '->')));
    const widths = names.map(n => Math.max(46, n.length * 6.4 + 22));
    const total = widths.reduce((a, b) => a + b, 0);
    let x = -total / 2;
    const y = (k - (rows.length - 1) / 2) * (H + GAP + 16);
    p.texts.push({ id: uid('DT:'), text: `Packet ${r.n} · ${r.orig} bytes`, x: -total / 2, y: y - H / 2 - 8, size: 10, color: '#5B6270', b: true });
    names.forEach((n, i) => {
      p.boxes.push({ id: uid('DB:'), text: n, shape: 'box', x: x + widths[i] / 2, y, w: widths[i], h: H, color: KIND_COLOUR[boxKind(n)], fs: 10, origin: { file: cap!.name, where: `packet ${r.n}`, at: Date.now() } });
      x += widths[i];
    });
  });
  const { placeClip } = await import('./draw');
  await placeClip({ kind: 'pdfbrick-drawing', page: p }, rows.length < picked.size
    ? `The first ${rows.length} packets are drawn as boxes. Save them as a brick to reuse them.`
    : 'The packet is drawn as boxes, all selected. Move them, rename any box, or save them as a brick from Bricks.');
}

/** What a packet is, in a few words, for an arrow of a call flow: the signalling message when there is one. */
function arrowLabel(r: Row): string {
  const sig = r.layers.find(l => /^(S1AP|NGAP|GTPv2-C|Diameter) /.test(l));
  const nas = r.layers.find(l => /^(EMM|ESM|5GMM|5GSM|NAS) /.test(l));
  const head = sig ? sig.split(' · ')[0].replace(/ \((initiating|successful outcome|unsuccessful outcome)\)$/, (_m, k: string) => (k === 'initiating' ? '' : k === 'successful outcome' ? ' ✓' : ' ✗')) : boxName(r.layers[r.layers.length - 1] ?? r.proto);
  const inner = nas ? nas.split(' > ').map(x => x.replace(/^(EMM|ESM|5GMM|5GSM) /, '').replace(/ \(.*$/, '')).join(' + ') : '';
  return (inner ? `${head}: ${inner}` : head).slice(0, 90);
}

/** The packets showing as a network drawing (who talked to whom, over what), placed in Draw. */
async function toNetworkMap() {
  if (!cap) return;
  // the packets the list shows: with a filter that matches none, there is nothing to draw (said below)
  const rows = query.trim() ? shown : cap.rows;
  const { uid } = await import('../draw/model');
  const { captureMap } = await import('../packets/netmap');
  const m = captureMap(rows, cap.name, uid);
  if (!m.hosts) { toast('No packets with addresses to map. Clear the filter, or open a capture with IP traffic.', 'bad'); return; }
  const { placeClip } = await import('./draw');
  await placeClip({ kind: 'pdfbrick-drawing', page: m.page }, `Network map drawn: ${m.hosts} addresses, ${m.links} link${m.links === 1 ? '' : 's'}${m.left ? ` (the busiest ${m.hosts}; ${m.left} more left out: filter to see them)` : ''}. Move boxes, rename them, or save it as a brick.`);
}

/** The selected packets as a ladder: one lifeline per address (in order of first appearance), one arrow per packet. */
async function toCallFlow() {
  if (!cap) return;
  const MAX = 26;
  const rows = cap.rows.filter(r => picked.has(r.n) && r.src && r.dst).slice(0, MAX);
  if (rows.length < 2) { toast('Select two or more packets with addresses (Shift+click a range).'); return; }
  const ends: string[] = [];
  for (const r of rows) for (const a of [r.src, r.dst]) if (!ends.includes(a)) ends.push(a);
  if (ends.length > 7) { toast(`These packets involve ${ends.length} addresses; a call flow fits 7. Filter by one address first.`, 'bad'); return; }
  const { uid } = await import('../draw/model');
  const p = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] } as import('../draw/model').DPage;
  const W = 620, colW = W / Math.max(1, ends.length - 1 || 1), top = -250, rowH = 18, bottom = top + 40 + rows.length * rowH + 14;
  const x = (a: string) => -W / 2 + (ends.length === 1 ? W / 2 : ends.indexOf(a) * colW);
  for (const a of ends) {
    p.boxes.push({ id: uid('DB:'), text: a, shape: 'box', x: x(a), y: top, w: Math.min(colW - 10, Math.max(90, a.length * 6.2 + 20)), h: 28, color: '#1F5FD6', fs: 9 });
    p.ink.push({ id: uid('K:'), col: '#9AA1AD', kind: 'pen', pts: [[x(a), top + 14, 1], [x(a), bottom, 1]] });
  }
  rows.forEach((r, k) => {
    const y = top + 40 + k * rowH, a = x(r.src), b = x(r.dst);
    p.ink.push({ id: uid('K:'), col: '#16181D', kind: 'arrow', pts: [[a, y, 1.2], [b === a ? a + 30 : b, y, 1.2]] });
    p.texts.push({ id: uid('DT:'), text: `${r.n}  ${arrowLabel(r)}`, x: Math.min(a, b) + 6, y: y - 3, size: 7.5, color: '#16181D' });
  });
  p.texts.push({ id: uid('DT:'), text: `${cap.name} · packets ${rows[0].n}–${rows[rows.length - 1].n}`, x: -W / 2, y: top - 30, size: 10, color: '#5B6270', b: true });
  const { placeClip } = await import('./draw');
  await placeClip({ kind: 'pdfbrick-drawing', page: p }, picked.size > MAX
    ? `The first ${MAX} packets are drawn as a call flow (a page holds ${MAX}). Select the rest for a second page.`
    : 'Call flow drawn, all selected. Move it, edit any label, or save it as a brick.');
}

// ---------------------------------------------------------------- colouring rules
function colourMenu(btn: HTMLElement) {
  const m = btn.parentElement!.querySelector<HTMLElement>('.pcolmenu')!;
  if (!m.hidden) { m.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
  m.innerHTML = `${colours.length ? `<button role="menuitemcheckbox" aria-checked="${coloursOn}" data-c="toggle">${row('eye', coloursOn ? 'Colours on' : 'Colours off', `${colours.length} rule${colours.length === 1 ? '' : 's'} from Wireshark`)}</button>` : ''}
    <button role="menuitem" data-c="load">${row('import', 'Load Wireshark colouring rules…', 'View ▸ Colouring Rules ▸ Export')}</button>
    ${colours.length ? `<button role="menuitem" data-c="forget">${row('close', 'Forget the rules', 'Rows go back to plain')}</button>` : ''}`;
  m.hidden = false; btn.setAttribute('aria-expanded', 'true');
  const done = () => { m.hidden = true; btn.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', out, true); };
  const out = (e: Event) => { if (!btn.parentElement!.contains(e.target as Node)) done(); };
  addEventListener('pointerdown', out, true);
  m.onclick = e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c; if (!k) return;
    done();
    if (k === 'toggle') setColours(colours, !coloursOn);
    if (k === 'forget') { try { localStorage.removeItem(CKEY); } catch { /* none */ } setColours([], false); }
    if (k === 'load') {
      const input = document.createElement('input'); input.type = 'file';
      input.onchange = async () => {
        const f = input.files?.[0]; if (!f) return;
        if (f.size > 256 * 1024) { toast(`${f.name} is too big to be a colouring rules file.`, 'bad'); return; }
        const text = await f.text(), { rules, skipped } = readColourRules(text);
        if (!rules.length) { toast(`${f.name} has no colouring rules PDFBrick reads. It should be Wireshark's colorfilters file.`, 'bad'); return; }
        try { localStorage.setItem(CKEY, text); } catch { /* kept for this session only */ }
        setColours(rules, true);
        toast(`${rules.length} colouring rule${rules.length === 1 ? '' : 's'} loaded${skipped.length ? `; ${skipped.length} use filters PDFBrick does not read (${skipped.slice(0, 3).join(', ')}${skipped.length > 3 ? '…' : ''})` : ''}.`);
      };
      input.click();
    }
  };
}
function setColours(rules: ColourRule[], on: boolean) {
  colours = rules; coloursOn = on && rules.length > 0;
  try { localStorage.setItem(CON, coloursOn ? '1' : ''); } catch { /* none */ }
  for (const r of cap?.rows ?? []) colourCache.delete(r);
  paint();
}
