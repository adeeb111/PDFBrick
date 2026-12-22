// @vitest-environment happy-dom
// The memory hunt before 1.3.0: flattening kept a copy of the file for every save whatever the undo limits, versions
// undone and changed since stayed in memory unseen, closed files stayed with the glyph reader, Draw kept a second copy
// of every version, and a part print left each page's picture to the collector.
import { it, expect, vi, afterEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { PDFDocument } from 'pdf-lib';
import { DEFAULT_LIMITS, type ControllerLimits } from '../src/core/controller';
import { rotate } from '../src/core/ops';
import { controller, renderer } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { commitDrawings } from '../src/draw/commit';
import { withoutArt } from '../src/draw/pdf';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;
const swept = async () => { for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 20)); gc(); } };
const limit = (l: Partial<ControllerLimits>) => { (controller as unknown as { limits: ControllerLimits }).limits = { ...DEFAULT_LIMITS, ...l }; };
afterEach(() => { for (const d of controller.list()) { controller.close(d.id); drawings.close(d.id); } limit({}); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function pdf(kb = 45, pages = 2) {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([300, 300]);
  let s = 7;
  await d.attach(new Uint8Array(kb * 1024).map(() => (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255), 'pad.bin', { mimeType: 'application/octet-stream' });
  return d.save({ useObjectStreams: false });
}
let n = 0;
const draw = (id: string) => drawings.change(id, 0, q => { q.boxes.push({ id: `B${++n}`, x: 20, y: 20, w: 80, h: 40, text: `box ${n}`, shape: 'rect', fill: '#ffffff', stroke: '#000000' } as never); });
const flatten = async (id: string) => { draw(id); expect(await commitDrawings(id, 'flatten', true, true)).toBe(true); };
const seen = (id: string) => JSON.stringify([...drawings.allPages(id)].flatMap(([i, p]) => p.boxes.map(b => [i, b.id])));

/** Does the steps, keeping each version's bytes. */
async function work(id: string, steps: string) {
  const log = [controller.current(id).bytes];
  for (const s of steps) { if (s === 'f') await flatten(id); else await controller.apply(id, rotate([1], 90)); log.push(controller.current(id).bytes); }
  return log;
}
/** Undoes what is offered (at most `most`), then redoes it: each press is one change. The drawings after each press. */
function walk(id: string, log: Uint8Array[], most = Infinity) {
  const drawn: string[] = [], last = log.length - 1; let k = last;
  while (last - k < most && controller.canUndo(id)) { expect(controller.undo(id)).toBe(true); expect(log.indexOf(controller.current(id).bytes)).toBe(--k); drawn.push(seen(id)); }
  const undone = last - k;
  while (controller.canRedo(id)) { expect(controller.redo(id)).toBe(true); expect(log.indexOf(controller.current(id).bytes)).toBe(++k); drawn.push(seen(id)); }
  expect(k).toBe(last);
  return { undone, drawn };
}
/** The same, and the drawings are those of the same steps in a file with no limit reached. */
async function oneByOne(id: string, log: Uint8Array[], steps: string) {
  const got = walk(id, log), first = n - [...steps].filter(s => s === 'f').length;
  limit({ maxRevisionBytes: 1e9, maxTotalBytes: 1e9 });
  const free = await controller.open('free.pdf', log[0]), before = n, all = await work(free, steps);
  const relative = (l: string[], from: number) => l.map(x => x.replace(/B(\d+)/g, (_w, d) => `B${Number(d) - from}`));
  expect(relative(got.drawn, first), steps).toEqual(relative(walk(free, all, got.undone).drawn, before));
  controller.close(free); drawings.close(free);
  return got.undone;
}

it('flattens stay within the undo limit, and every Undo still offered takes back one change', async () => {
  const bytes = await pdf(), one = bytes.byteLength;
  for (const steps of ['f'.repeat(14), 'fffffffffr', 'frfrfrfrfrfr', 'fffrrrfffrrf', 'fffrrrffrrrr']) {
    limit({ maxRevisionBytes: one * 6 });
    const id = await controller.open('a.pdf', bytes), log = await work(id, steps);
    expect(controller.memoryUsed(), steps).toBeLessThanOrEqual(one * 6);
    expect(await oneByOne(id, log, steps), steps).toBeGreaterThanOrEqual(2);
    controller.close(id); drawings.close(id);
  }
}, 90_000);

it('the number of versions is limited too, with no step left out between two others', async () => {
  limit({ maxRevisions: 5 });
  const id = await controller.open('a.pdf', await pdf(1)), log = await work(id, 'fffffffr');
  expect(controller.get(id).revisions.length).toBe(5);
  expect(await oneByOne(id, log, 'fffffffr')).toBe(4);
}, 60_000);

it('the last flatten can be undone in a file larger than the limit', async () => {
  limit({ maxRevisionBytes: 1000 });
  const id = await controller.open('a.pdf', await pdf()), log = await work(id, 'ff');
  expect(await oneByOne(id, log, 'ff')).toBe(1);
}, 60_000);

it('a file at rest gives up whole steps to the limit all files share', async () => {
  const bytes = await pdf(), one = bytes.byteLength;
  limit({ maxTotalBytes: one * 9, maxRevisionBytes: 1e9 });
  const rest = await controller.open('rest.pdf', bytes), log = await work(rest, 'frffr');
  const front = await controller.open('front.pdf', bytes);
  await work(front, 'ffrff');
  expect(controller.memoryUsed()).toBeLessThanOrEqual(one * 9);
  expect(walk(rest, log).undone).toBeGreaterThan(0);
}, 60_000);

it('flattened versions undone and then changed are let go', async () => {
  const id = await controller.open('a.pdf', await pdf()), gone: WeakRef<Uint8Array>[] = [];
  await (async () => { for (let i = 0; i < 3; i++) { await flatten(id); gone.push(new WeakRef(controller.current(id).bytes)); } })();
  for (let i = 0; i < 3; i++) controller.undo(id);
  drawings.load(id, new Map());
  await controller.apply(id, rotate([1], 90));
  await swept();
  expect(gone.filter(r => r.deref()).length).toBe(0);
}, 60_000);

it('Draw keeps its copy of the last two versions, and makes an older one again', async () => {
  const id = await controller.open('a.pdf', await pdf()), versions: Uint8Array[] = [], copies: WeakRef<Uint8Array>[] = [];
  for (let i = 0; i < 4; i++) {
    draw(id); expect(await commitDrawings(id, 'editable', true)).toBe(true);
    const b = controller.current(id).bytes; versions.push(b); copies.push(new WeakRef(await withoutArt(b)));
  }
  await swept();
  expect(copies.map(r => !!r.deref())).toEqual([false, false, true, true]);
  const same = withoutArt(versions[3]);
  expect(withoutArt(versions[3])).toBe(same);
  const again = await withoutArt(versions[0]);
  expect(again).not.toBe(versions[0]);
  expect((await PDFDocument.load(again)).getPageCount()).toBe(2);
}, 60_000);

it('a closed file is let go by the glyph reader', async () => {
  const { byFonts, closeChars } = await import('../src/engine/text-chars'), { glyphDoc } = await import('../src/text/glyph-map');
  const bytes = await pdf(1), other = await pdf(1);
  await byFonts('doc77@1', bytes, 0, { w: 300, h: 300, rot: 0, chars: [], rules: [], across: [] } as never);
  const kept = glyphDoc('doc77@1', bytes), next = glyphDoc('doc78@1', other);
  expect(glyphDoc('doc77@1', bytes)).toBe(kept);
  closeChars('doc77@');
  expect(glyphDoc('doc78@1', other)).toBe(next);
  expect(glyphDoc('doc77@1', bytes)).not.toBe(kept);
}, 60_000);

it('what an Office file lost is forgotten when it closes', async () => {
  const { closeDoc } = await import('../src/app/actions'), { rememberLosses, docLosses } = await import('../src/office/losses');
  const id = await controller.open('a.pdf', await pdf(1));
  rememberLosses(id, ['macros']);
  await closeDoc(id, true);
  await vi.waitFor(() => expect(docLosses(id)).toBeUndefined());
});

it('a part print lets each page picture go once it is drawn', async () => {
  const jpeg = (await import('jpeg-js')).default, px = { data: new Uint8ClampedArray(4 * 4 * 4), width: 4, height: 4 };
  const { picturesOnly } = await import('../src/app/print');
  let open = 0, most = 0, made = 0;
  vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} });
  vi.stubGlobal('createImageBitmap', async () => { made++; most = Math.max(most, ++open); return { close: () => { open--; } }; });
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() { return { fillRect() {}, drawImage() {} }; }
    async convertToBlob() { return new Blob([new Uint8Array(jpeg.encode({ data: Buffer.from(px.data), width: 4, height: 4 }, 90).data)]); }
  });
  vi.spyOn(renderer, 'pixels').mockResolvedValue(px as never);
  vi.spyOn(renderer, 'withDoc').mockImplementation((async (_b: Uint8Array, fn: (e: unknown, d: unknown) => unknown) => fn({}, { pages: [1, 2, 3].map(() => ({ size: { width: 100, height: 100 } })) })) as never);
  await picturesOnly(new Uint8Array(9));
  expect([made, most, open]).toEqual([3, 1, 0]);
});
