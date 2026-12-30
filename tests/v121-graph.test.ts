// @vitest-environment happy-dom
// Version 1.2 findings, Brick Graph (BG-01 to BG-06), run through the app's own code with the desktop save calls, the browser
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
  saveAsCalls: [] as { name: string; dir?: string; kind?: string }[],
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
  saveAsPath: async (name: string, bytes: Uint8Array, dir?: string, kind?: string) => { H.saveAsCalls.push({ name, dir, kind }); if (H.gate) await H.gate; if (H.saveError) throw new Error(H.saveError); const p = H.saveAsAnswer; if (p) H.disk.set(p.toLowerCase(), bytes.slice()); return p; },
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
import { controller, state } from '../src/app/state';
import { wireController, closeDoc } from '../src/app/actions';

async function pdf(pages = 1, w = 200) { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([w + i, 300]); return d.save(); }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

state.prefs.openPdf = 'edit' as never;
/* happy-dom has no font loading: laying out a Write document waits on it */
(document as unknown as { fonts?: unknown }).fonts ??= { ready: Promise.resolve(), load: async () => [], check: () => true, add() {}, addEventListener() {}, [Symbol.iterator]: function* () {} };
wireController();
beforeEach(() => { H.toasts.length = 0; H.asked.length = 0; H.gate = null; H.answer = true; H.saveAsAnswer = 'C:\\Docs\\chosen.pdf'; H.saveAsCalls.length = 0; H.saveError = null; H.listFails = 0; H.picks.length = 0; H.pickAnswer = null; });


import * as pr from '../src/project/project'
import {newSheet,bookToJson} from '../src/office/sheet-io'
import {afterEach} from 'vitest'
afterEach(async()=>{vi.useRealTimers();vi.restoreAllMocks();await pr.closeProject(false);for(const d of controller.list())await closeDoc(d.id,true);H.store.clear();H.disk.clear();state.recoveryOffer=[]})
import {openSheet,sheetInFront} from '../src/office/sheet'
import {spanReview,applySpans} from '../src/app/fusion'
import {liveInHtml,liveValueHtml} from '../src/project/live-text'
import {readFileSync} from 'node:fs'
globalThis.fetch=(async (u:string)=>new Response(readFileSync(String(u).includes('harfbuzz-subset.wasm')?'node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm':'public/fonts/'+String(u).split('/').pop()))) as typeof fetch
afterEach(()=>{document.querySelectorAll('.sheetapp,.dialog-wrap,.menu,.newmenu').forEach(e=>e.remove())})
const make=(value='42')=>{
 const s=newSheet('Data');s.id='S1';s.cells.set('0,0',value);s.cells.set('1,0','87');s.cells.set('0,1','95')
 return {id:'W',name:'Budget',book:[s]}
}
const ref=()=>({book:'W',sheet:'Data',sheetId:'S1',range:{r:0,c:0,r2:0,c2:0}})
async function start(mode='both',v='42'){
 const wb=make(v);await pr.keepWorkbook(wb)
 const id=await controller.open('Report.pdf',await pdf())
 drawings.change(id,0,p=>{
 if(mode!=='frame')p.texts.push({id:'T1',text:'42',x:5,y:20,size:12,live:ref()} as any)
 if(mode!=='text')p.frames.push({id:'FR:1',x:10,y:30,w:140,h:60,html:'<p>'+liveValueHtml('W|S1|0|0','42')+'</p>'} as any)
 })
 return {wb,id,page:()=>drawings.page(id,0)}
}
for(const cmd of ['rowins','colins','rowdel','coldel'])for(const undo of [false,true])it(cmd+' undo='+undo,async()=>{
 const {wb,page}=await start();openSheet(undefined,wb)
 const el=document.querySelector('.sheetapp')!
 const click=(k:string)=>(el.querySelector('[data-c="'+k+'"]') as HTMLElement).click()
 click(cmd);if(undo)click('undo')
 const target=sheetInFront()!.sheets[0].cells.get('0,0')
 if(undo)expect(target).toBe('42')
 click('saveas')
 await vi.waitFor(()=>expect(document.querySelector('[data-k="project"]')).toBeTruthy())
 ;(document.querySelector('[data-k="project"]') as HTMLElement).click()
 await vi.waitFor(()=>expect(pr.currentProject()!.books[0]).not.toBe(wb))
 await wait(10)
 const t=page().texts[0],f=liveInHtml(page().frames[0].html)[0]
 const state=await pr.liveState(t)
 expect(state).toBe(!undo&&cmd.endsWith('del')?'broken':'fresh')
 if(undo)expect(f.attr).toBe('W|S1|0|0')
})
it('inline dependency listed',async()=>{
 await start('frame');await pr.keepWorkbook(make('99'));expect(pr.usesOf('W')).toHaveLength(1)
})
it('outside project isolated from fusion',async()=>{
 await start();await pr.closeProject(false)
 const bytes=zipSync({'manifest.json':strToU8(JSON.stringify({kind:'project',v:1,app:'PDFBrick',name:'Second',docs:[],books:[{id:'W',name:'Budget',file:'books/W.json'}]})),'books/W.json':strToU8(JSON.stringify(bookToJson(make('99').book)))})
 await pr.openProject({name:'Second.brick',bytes})
 expect(pr.projectDocs()).toHaveLength(0)
 const review=await spanReview();const result=await applySpans(review.changes)
 expect(result.n).toBe(0)
})
for(const mode of ['both','frame'])it('BG-06: Update all changes live values inside text, '+mode,async()=>{
 const {page}=await start(mode),slot=document.createElement('div');slot.className='live-slot';document.body.append(slot)
 try{
 expect(await pr.keepWorkbook(make('99'))).toBe(mode==='both'?2:1);expect(pr.pendingLive()?.n).toBe(mode==='both'?2:1)
 expect(liveInHtml(page().frames[0].html)[0].text).toBe('42')
 ;(slot.querySelector('[data-live="apply"]') as HTMLElement).click()
 await vi.waitFor(()=>expect(liveInHtml(page().frames[0].html)[0].text).toBe('99'))
 if(mode==='both')expect(page().texts[0].text).toBe('99')
 await vi.waitFor(()=>expect(slot.innerHTML).toBe(''));expect(pr.pendingLive()).toBeNull()
 }finally{slot.remove()}
})
it('BG-06: a value inside text whose cell is empty now keeps what it says',async()=>{
 const {page}=await start('frame');await pr.keepWorkbook(make(''));expect(pr.pendingLive()).toBeNull();expect(liveInHtml(page().frames[0].html)[0].text).toBe('42')
})
it('BG-06: the banner goes on counting a value inside text that is left',async()=>{
 const {id}=await start();await pr.keepWorkbook(make('99'));await pr.refreshLive(undefined,true,new Set([id+':T1']));expect(pr.pendingLive()?.n).toBe(1)
 await applySpans((await spanReview()).changes);expect(pr.pendingLive()).toBeNull()
})
it('source changes after inline review',async()=>{
 await start();await pr.keepWorkbook(make('99'));const review=await spanReview();await pr.keepWorkbook(make('123'));expect((await applySpans(review.changes)).left).toBe(1)
})
import {fieldData} from '../src/viz/data'
import {liveAttr,liveChartHtml} from '../src/project/live-text'
for(const op of ['before','insert','delete','deleteSeries'])it('chart series '+op,async()=>{
 const {wb,page,id}=await start('frame')
 const r={...ref(),range:{r:0,c:0,r2:1,c2:2},chart:{type:'bar',title:'Revenue',w:400,h:240,fields:{label:0,values:[2]}}}
 drawings.change(id,0,p=>{p.frames[0].html=liveChartHtml(liveAttr(r as any)!,'data:image/png;base64,AAAA','Revenue',400)})
 const grid=[['Team','Cost','Revenue'],['North','10','80']]
 const at=op==='before'?0:op==='deleteSeries'?2:1
 const add=op==='before'||op==='insert'
 for(const [i,row] of grid.entries()){
 if(add)row.splice(at,0,i?'29':'Forecast');else row.splice(at,1)
 row.forEach((v,j)=>wb.book[0].cells.set(i+','+j,v))
 }
 pr.noteShift('W',{sheet:'Data',sheetId:'S1',row:false,at,d:add?1:-1})
 await pr.keepWorkbook(wb)
 const x=liveInHtml(page().frames[0].html)[0]
 const cells=await pr.liveCells(x.ref)
 if(!cells){expect(op).toBe('deleteSeries');return}
 const result=fieldData('bar',cells,x.ref.chart!.fields!)
 if(op==='deleteSeries')expect(cells).toBeNull();else expect(result).toEqual({labels:['North'],series:[{name:'Revenue',values:[80]}]})
})
for(const undo of [false,true])it('project roundtrip insert undo='+undo,async()=>{
 const {wb,id}=await start('text');openSheet(undefined,wb)
 const click=(k:string)=>(document.querySelector('.sheetapp [data-c="'+k+'"]') as HTMLElement).click()
 click('rowins');if(undo)click('undo');click('saveas')
 await vi.waitFor(()=>expect(document.querySelector('[data-k="project"]')).toBeTruthy())
 ;(document.querySelector('[data-k="project"]') as HTMLElement).click()
 await vi.waitFor(()=>expect(pr.currentProject()!.books[0]).not.toBe(wb));await wait(10)
 const W=globalThis.Worker;delete (globalThis as any).Worker
 try{
 H.saveAsAnswer='graph.brick';await pr.saveProject()
 const bytes=H.disk.get('graph.brick')!;if(!bytes)throw Error(H.toasts.join(' '))
 await pr.closeProject(false);await closeDoc(id,true)
 await pr.openProject({name:'graph.brick',bytes})
 const restored=pr.projectDocs()[0].id
 const t=()=>drawings.page(restored,0).texts[0]
 await pr.refreshLive()
 expect(t().live).toBeTruthy();expect(t().text).toBe('42')
 }finally{globalThis.Worker=W}
})
it('live formula follows cross sheet change',async()=>{
 const {page}=await start('text');const w=make('=Inputs!A1*2');const s=newSheet('Inputs');s.cells.set('0,0','27');w.book.push(s)
 await pr.keepWorkbook(w);await pr.refreshLive();expect(page().texts[0].text).toBe('54')
})
it('recreated sheet with same name remains broken',async()=>{
 const {page}=await start('text');const w=make('999');w.book[0].id='S2';await pr.keepWorkbook(w);await pr.refreshLive();expect(await pr.liveState(page().texts[0])).toBe('broken');expect(page().texts[0].text).toBe('42')
})
it('rename same id',async()=>{
 const {page}=await start('text');const w=make('123');w.book[0].name='Renamed';await pr.keepWorkbook(w);await pr.refreshLive();expect(pr.liveWhere(page().texts[0].live!)).toContain('Renamed');expect(page().texts[0].text).toBe('123')
})
it('selective refresh leaves other document pending',async()=>{
 const a=await start('text'),b=await start('text');await pr.keepWorkbook(make('90'));await pr.refreshLive(undefined,true,new Set([a.id+':T1']))
 expect(a.page().texts[0].text).toBe('90');expect(b.page().texts[0].text).toBe('42');expect(pr.pendingLive()?.n).toBe(1)
})
it('Used in menu includes live text workbook',async()=>{
 const {wb}=await start('frame');openSheet(undefined,wb)
 ;(document.querySelector('.sheetapp [data-c="usedin"]') as HTMLElement).click()
 await vi.waitFor(()=>expect(document.querySelector('.usedin')).toBeTruthy())
 const actual=document.querySelector('.usedin')!.textContent;
 expect(actual).toContain('Report.pdf')
})
it('selected update after workbook changes during redraw',async()=>{
 const {id,page}=await start('text');state.activeDoc=id;await pr.keepWorkbook(make('99'))
 const {mountSources}=await import('../src/workspaces/sources')
 const host=document.createElement('section');document.body.append(host)
 try{
 mountSources(host);await vi.waitFor(()=>expect(host.querySelector('[data-a="selected"]')).toBeTruthy())
 const preview=host.querySelector('.src-chg')?.textContent
 expect(preview).toContain('99')
 const changing=pr.keepWorkbook(make('123'))
 ;(host.querySelector('[data-a="selected"]') as HTMLElement).click()
 await changing;await wait(60);
 expect(page().texts[0].text).not.toBe('123')
 }finally{host.remove()}
})
for(const doUndo of [false,true])it('undo after keep '+doUndo,async()=>{
 const {wb,page}=await start('text');openSheet(undefined,wb)
 const click=(k:string)=>(document.querySelector('.sheetapp [data-c="'+k+'"]') as HTMLElement).click()
 const save=async()=>{const old=pr.currentProject()!.books[0];click('saveas')
 await vi.waitFor(()=>expect(document.querySelector('[data-k="project"]')).toBeTruthy())
 ;(document.querySelector('[data-k="project"]') as HTMLElement).click()
 await vi.waitFor(()=>expect(pr.currentProject()!.books[0]).not.toBe(old));await wait(10)}
 click('rowins');await save();if(doUndo)click('undo');await save()
 const t=page().texts[0];
 expect(await pr.liveState(t)).toBe('fresh')
})
import {bookCalc,shownText} from '../src/office/book-calc'
for(const [v,style] of [['=DATE(2026,12,17)',{}],['=TIME(12,30,0)',{}],['123',{xl:{code:'000000'}}],['0.125',{fmt:'percent',xl:{fmt:'percent',code:'builtin:9'}}],['0.25',{fmt:'percent'}],['0.25',{}],['=A2+B1',{}],['=1/0',{}]])it('format '+v+JSON.stringify(style),async()=>{
 const w=make(String(v)),s=w.book[0];s.styles.set('0,0',style as any)
 await pr.keepWorkbook(w)
 const expected=shownText(bookCalc(()=>w.book),s,0,0)
 const actual=await pr.liveNext(ref());
 expect(actual?.text).toBe(expected)
})
it('unchanged date formula stays fresh',async()=>{
 const {page,id}=await start('text');const w=make('=DATE(2026,12,17)');const s=w.book[0]
 const expected=shownText(bookCalc(()=>w.book),s,0,0)
 drawings.change(id,0,p=>p.texts[0].text=expected);await pr.keepWorkbook(w)
 await pr.refreshLive();
 expect(page().texts[0].text).toBe(expected)
})
it('two saves at once, both with a drawing to put in, are both written',async()=>{
 const {id}=await start('text');H.saveAsAnswer='twice.brick'
 const W=globalThis.Worker;delete (globalThis as any).Worker
 try{
 const one=pr.saveProject();await pr.keepWorkbook(make('77'));await Promise.all([one,pr.saveProject()])
 expect(H.toasts.filter(x=>x.startsWith('BAD'))).toEqual([]);expect(H.saveAsCalls).toHaveLength(2);expect(drawings.isDirty(id)).toBe(false)
 }finally{globalThis.Worker=W}
})
