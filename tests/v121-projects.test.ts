// @vitest-environment happy-dom
// Version 1.2 findings, projects and recovery (PR-01 to PR-07), run through the app's own code with the desktop save calls, the browser
// storage and the questions replaced (the tester's own cases).
import { it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({
  store: new Map<string, { key: string; name: string; at: number; bytes: Uint8Array; drawings?: string; states?: string; path?: string }>(),
  toasts: [] as string[],
  disk: new Map<string, Uint8Array>(),
  gate: null as null | Promise<void>,
  answer: true,
  asked: [] as string[],
  saveAsAnswer: 'C:\\Docs\\chosen.pdf' as string | null,
  turns: new Map<string, number>(), saveAsCalls: [] as { name: string; dir?: string; kind?: string }[],
  listFails: 0,
  saveError: null as null | string,
  stamps: [] as (string | undefined)[],
  picks: [] as { name: string; kinds: string[] }[],
  pickAnswer: null as null | string,
}));
vi.mock('../src/core/recovery', () => ({
  MAX_RECOVERY_BYTES: 200 * 1024 * 1024,
  recovery: {
    put: async (e: { key: string; name: string; at: number; bytes: Uint8Array }) => { H.store.set(e.key, { ...e }); return true; },
    remove: async (k: string) => { H.store.delete(k); },
    list: async () => { if (H.listFails > 0) { H.listFails--; throw new Error('held'); } return [...H.store.values()].map(e => ({ key: e.key, name: e.name, at: e.at, size: e.bytes.byteLength, path: e.path })); },
    get: async (k: string) => H.store.get(k) ?? null,
    clear: async () => { H.store.clear(); },
  },
}));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string, k?: string) => { H.toasts.push(`${k === 'bad' ? 'BAD ' : ''}${m}`); }, download: () => undefined }));
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), ask: async (q: string) => { H.asked.push(q); return H.answer; }, askUnsaved: async (q: string) => { H.asked.push(q); return H.answer ? 'discard' : null; }, askForm: async () => (H.answer ? {} : null) }));
vi.mock('../src/app/native', async orig => ({
  ...(await orig<typeof import('../src/app/native')>()),
  isTauri: () => true,
  rememberRecent: () => undefined,
  fileKey: async () => null,
  saveToPath: async (path: string, bytes: Uint8Array, _over?: boolean, stamp?: string) => { H.stamps.push(stamp); if (H.gate) await H.gate; if (H.saveError) throw new Error(H.saveError); H.disk.set(path.toLowerCase(), bytes.slice()); return `written-${H.stamps.length}`; },
  /* (the app's own rule, files.rs not_older: a save older than the one in the file is not written) */
  saveAsPath: async (name: string, bytes: Uint8Array, dir?: string, kind?: string, _got?: unknown, turn = '') => { H.saveAsCalls.push({ name, dir, kind }); if (H.gate) await H.gate; if (H.saveError) throw new Error(H.saveError); const p = H.saveAsAnswer; if (p && turn) { const n = Number(turn.split('.')[1]); if (n < (H.turns.get(p) ?? 0)) throw new Error('A newer save of this file is already in its place, so this older one was not written over it.'); H.turns.set(p, n); } if (p) H.disk.set(p.toLowerCase(), bytes.slice()); return p; },
  /* the dialog that offers more than one type: the type is the chosen name's ending */
  pickSave: async (name: string, kinds: string[]) => { H.picks.push({ name, kinds }); const p = H.pickAnswer; return p ? { token: 't', path: p, kind: p.split('.').pop()!.toLowerCase() } : null; },
  writePlace: async (place: { path: string }, bytes: Uint8Array) => { H.disk.set(place.path.toLowerCase(), bytes.slice()); return place.path; },
}));
// a file whose name starts with "locked" needed a password to open
vi.mock('../src/app/unlock', async orig => {
  const real = await orig<typeof import('../src/app/unlock')>();
  return { ...real, unlockForOpen: async (f: { name: string; bytes: Uint8Array }) => { if (!/^locked/.test(f.name)) return undefined; const out = f.bytes.slice(); real.passwordOf.set(out, 'open-me-please'); return out; } };
});
import { PDFDocument } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { drawings } from '../src/draw/store';
import { rotate } from '../src/core/ops';
import { controller, state } from '../src/app/state';
import { checkRecovery, restoreRecovered, wireController, closeDoc } from '../src/app/actions';

async function pdf(pages = 1, w = 200) { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([w + i, 300]); return d.save(); }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const angle = async (b?: Uint8Array) => (b ? (await PDFDocument.load(b)).getPage(0).getRotation().angle : -1);
const box = (docId: string, t: string, page = 0) => drawings.change(docId, page, p => { p.boxes.push({ id: `DB:${t}`, text: t, shape: 'rect', x: 50, y: 50, w: 40, h: 20 } as never); });
const boxes = (docId: string) => [...drawings.allPages(docId).values()].reduce((n, p) => n + p.boxes.length, 0);
const copyOf = (id: string) => [...H.store.keys()].find(k => k.endsWith(`:${id}`));

state.prefs.openPdf = 'edit' as never;
/* happy-dom has no font loading: laying out a Write document waits on it */
(document as unknown as { fonts?: unknown }).fonts ??= { ready: Promise.resolve(), load: async () => [], check: () => true, add() {}, addEventListener() {}, [Symbol.iterator]: function* () {} };
wireController();
beforeEach(() => { H.toasts.length = 0; H.asked.length = 0; H.gate = null; H.answer = true; H.saveAsAnswer = 'C:\\Docs\\chosen.pdf'; H.saveAsCalls.length = 0; H.turns.clear(); H.saveError = null; H.listFails = 0; H.picks.length = 0; H.pickAnswer = null; });


import {flushCopies} from '../src/app/actions'
import {recovery} from '../src/core/recovery'
import * as pr from '../src/project/project'
import {newSheet,bookFromJson,bookToJson} from '../src/office/sheet-io'
import {unzipSync,strFromU8} from 'fflate'
import {afterEach} from 'vitest'
afterEach(async()=>{vi.useRealTimers();vi.restoreAllMocks();await pr.closeProject(false);for(const d of controller.list())await closeDoc(d.id,true);H.store.clear();H.disk.clear();state.recoveryOffer=[]})
const seed=async(extra={})=>{H.store.set('old:1',{key:'old:1',name:'test.pdf',bytes:await pdf(),at:Date.now(),...extra});await checkRecovery()}
it('restore read failure stays actionable',async()=>{
 await seed();vi.spyOn(recovery,'get').mockResolvedValueOnce(null);await restoreRecovered()
 expect(state.recoveryOffer.length+H.toasts.length).toBeGreaterThan(0)
})
for(const k of ['drawings','states'])it('damaged '+k+' reports incomplete restore',async()=>{
 await seed({[k]:'[{"truncated"'});await restoreRecovered()
 expect(H.toasts.join(' ')).toMatch(/partial|in part|incomplete|could not|damaged/i)
})
it('rekey failure then explicit discard removes the copy',async()=>{
 await seed();vi.spyOn(recovery,'put').mockResolvedValueOnce(false);await restoreRecovered()
 const id=controller.list().at(-1)!.id;await closeDoc(id);await checkRecovery()
 expect(state.recoveryOffer).toHaveLength(0)
})
it('undo while snapshot in flight retains rotation without undone box',async()=>{
 const id=await controller.open('flight.pdf',await pdf())
 vi.useFakeTimers()
 await controller.apply(id,rotate([0],90));box(id,'UNDONE')
 let finish!:()=>void
 vi.spyOn(recovery,'put').mockImplementationOnce(async e=>{await new Promise<void>(r=>finish=r);H.store.set(e.key,e);return true})
 flushCopies();drawings.undo(id);finish();await vi.advanceTimersByTimeAsync(65000);flushCopies()
 const e=H.store.get(copyOf(id)!)!
 expect(boxes(id)).toBe(0);expect(await angle(e.bytes)).toBe(90);expect(e.drawings??'').not.toContain('UNDONE')
})
it('control undo after completed snapshot',async()=>{
 const id=await controller.open('control.pdf',await pdf());await controller.apply(id,rotate([0],90));box(id,'UNDONE');flushCopies();await wait(5);drawings.undo(id);flushCopies();await wait(5);expect(H.store.get(copyOf(id)!)!.drawings??'').not.toContain('UNDONE')
})
it('failed autosave retries on exit after storage returns',async()=>{
 const id=await controller.open('retry.pdf',await pdf());box(id,'RETRY')
 vi.spyOn(recovery,'put').mockResolvedValueOnce(false);flushCopies();await wait(5);flushCopies();await wait(5)
 expect(copyOf(id)).toBeTruthy()
})
const keep=async(v:string)=>{const s=newSheet('Data');s.cells.set('0,0',v);await pr.keepWorkbook({id:'W',name:'Plan',book:[s]})}
for(const overlap of [false,true])it('newer edits remain safe overlap='+overlap,async()=>{
 const W=globalThis.Worker;delete (globalThis as any).Worker
 try{
 await keep('OLD');H.saveAsAnswer='plan.brick';let release!:()=>void;H.gate=new Promise<void>(r=>release=r)
 const first=pr.saveProject();await vi.waitFor(()=>expect(H.saveAsCalls.length).toBe(1))
 H.gate=null;await keep('NEW');if(overlap)await pr.saveProject()
 release();await first
 const stored=strFromU8(unzipSync(H.disk.get('plan.brick')!)['books/W.json'])
 expect(stored.includes('NEW')||pr.currentProject()?.dirty).toBeTruthy()
 /* the older save ended last: the file has the newer work, whole, and nothing is left to warn about */
 if(overlap){expect(stored).toContain('NEW');expect(pr.currentProject()?.dirty).toBe(false);expect(H.toasts.filter(x=>x.startsWith('BAD'))).toEqual([])}
 }finally{globalThis.Worker=W}
})
for(const raw of [[null],[{name:'Data',cells:'broken'}],[]])it('invalid workbook '+JSON.stringify(raw),async()=>{
 const bytes=zipSync({'manifest.json':strToU8(JSON.stringify({kind:'project',v:1,app:'PDFBrick',name:'Lab',docs:[],books:[{id:'W',name:'Budget',file:'books/W.json'}]})),'books/W.json':strToU8(JSON.stringify(raw))})
 await pr.openProject({name:'Lab.brick',bytes});
 expect(pr.currentProject()).toBeFalsy()
})
for(const count of [100000,100001])it('hidden row count '+count,()=>{
 const s=newSheet('Data');s.hiddenRows=Array.from({length:count},(_,i)=>i+1);s.cells.set(count+',0','Hidden')
 const back=bookFromJson(JSON.parse(JSON.stringify(bookToJson([s]))))[0]
 expect(back.hiddenRows?.length).toBe(count)
})
import {packProject} from '../src/project/manifest'
import {applyFilter} from '../src/office/sheet-data'
it('reverse packing with sequential writes and reopen',async()=>{
 const W=globalThis.Worker
 let release!:()=>void,started=0
 globalThis.Worker=class {onmessage:any=null;terminate(){} postMessage(files:any){const done=()=>this.onmessage({data:packProject(files)});if(++started===1)release=done;else done()}} as any
 try{
 H.saveAsAnswer='plan.brick';await keep('OLD');const one=pr.saveProject()
 await vi.waitFor(()=>expect(started).toBe(1))
 await keep('NEW');await pr.saveProject();
 release();await one
 const bytes=H.disk.get('plan.brick')!;
 const dirty=pr.currentProject()?.dirty
 await pr.closeProject(false);await pr.openProject({name:'plan.brick',bytes})
 const v=pr.currentProject()?.books[0]?.book[0]?.cells.get('0,0')
 expect(v==='NEW'||dirty).toBeTruthy()
 }finally{globalThis.Worker=W}
})
for(const count of [100000,100001])it('save and reopen filtered project '+count,async()=>{
 const W=globalThis.Worker;delete (globalThis as any).Worker
 try{
 const s=newSheet('Audit');s.filter={ref:'A1:A'+(count+1),cols:[{c:0,vals:['Keep']}]}
 s.cells.set('0,0','Status');s.cells.set(count+',0','Excluded')
 applyFilter(s,(r,c)=>s.cells.get(r+','+c)??'')
 expect(s.hiddenRows?.length).toBe(count)
 await pr.keepWorkbook({id:'W',name:'Filter',book:[s]});H.saveAsAnswer='filter.brick'
 await pr.saveProject();const bytes=H.disk.get('filter.brick')!;
 await pr.closeProject(false);await pr.openProject({name:'filter.brick',bytes})
 const b=pr.currentProject()!.books[0].book[0]
 expect(b.hiddenRows?.includes(count)).toBe(true)
 }finally{globalThis.Worker=W}
})
it('restore after undo during write',async()=>{
 const id=await controller.open('race.pdf',await pdf())
 await controller.apply(id,rotate([0],90));box(id,'UNDONE')
 let finish!:()=>void
 vi.spyOn(recovery,'put').mockImplementationOnce(async e=>{await new Promise<void>(r=>finish=r);H.store.set(e.key,e);return true})
 flushCopies();drawings.undo(id);finish();await wait(8);flushCopies();await wait(8)
 const e=H.store.get(copyOf(id)!)!
 const before=boxes(id)
 await closeDoc(id,true);H.store.set('crash:copy',{...e,key:'crash:copy'})
 await checkRecovery();await restoreRecovered()
 const restored=controller.list().at(-1)!.id
 expect(boxes(restored)).toBe(before)
})
for(const mode of ['cancel','error','ok'])it('save outcome '+mode,async()=>{
 const W=globalThis.Worker;delete (globalThis as any).Worker
 try{await keep('TEST');H.saveAsAnswer=mode==='cancel'?null:'test.brick';if(mode==='error')H.saveError='disk full'
 await pr.saveProject();expect(H.disk.size).toBe(mode==='ok'?1:0);expect(pr.currentProject()?.dirty).toBe(mode!=='ok')
 }finally{globalThis.Worker=W}
})
import {readFileSync} from 'node:fs'
globalThis.fetch=(async (u:string)=>new Response(readFileSync(String(u).includes('harfbuzz-subset.wasm')?'node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm':'public/fonts/'+String(u).split('/').pop()))) as typeof fetch
it('project PDF contains reopened Unicode workbook',async()=>{
 const W=globalThis.Worker;delete (globalThis as any).Worker
 try{
 await keep('Δοκιμή 測試');H.saveAsAnswer='bundle.pdf';await pr.saveProjectPdf()
 const b=H.disk.get('bundle.pdf')!;expect(b).toBeTruthy()
 const x=await pr.projectInPdf(b);if(!x||!('bytes' in x))throw Error(JSON.stringify(x))
 await pr.closeProject(false);await pr.openProject(x)
 expect(pr.currentProject()?.books[0].book[0].cells.get('0,0')).toBe('Δοκιμή 測試')
 }finally{globalThis.Worker=W}
})
it('expired only removed',async()=>{
 await seed({at:Date.now()-15*86400000});expect(H.store.size).toBe(0)
 await seed({at:Date.now()-13*86400000});expect(state.recoveryOffer).toHaveLength(1)
})
it('double restore opens once',async()=>{
 await seed();await Promise.all([restoreRecovered(),restoreRecovered()]);expect(controller.list().length).toBe(1)
})
it('damaged PDF retained for retry',async()=>{
 await seed({bytes:new Uint8Array([0,1,2])});await restoreRecovered()
 expect(H.store.has('old:1')).toBe(true);expect(H.toasts.length).toBeGreaterThan(0)
})
it('discard after normal restore',async()=>{
 await seed();await restoreRecovered();await closeDoc(controller.list().at(-1)!.id);await checkRecovery()
 expect(H.store.size).toBe(0)
})
it('debounce snapshot at three seconds',async()=>{
 const id=await controller.open('clock.pdf',await pdf());vi.useFakeTimers();box(id,'first')
 await vi.advanceTimersByTimeAsync(2999);expect(copyOf(id)).toBeFalsy()
 await vi.advanceTimersByTimeAsync(1);expect(copyOf(id)).toBeTruthy()
})
it('continuous edits copied by twenty seconds',async()=>{
 const id=await controller.open('clock.pdf',await pdf());vi.useFakeTimers()
 for(let i=0;i<10;i++){box(id,'tick'+i);await vi.advanceTimersByTimeAsync(2000)}
 expect(H.store.get(copyOf(id)!)?.drawings).toContain('tick9')
})