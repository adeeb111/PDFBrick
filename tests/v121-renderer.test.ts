// @vitest-environment happy-dom
// Version 1.2 findings, the page reader: R12-01 to R12-03 (with a stand-in engine whose answers are held back).
import {it,vi,expect} from 'vitest'

const mock=vi.hoisted(()=>({open:vi.fn()}))
vi.mock('@embedpdf/pdfium/pdfium.wasm?url',()=>({default:'/pdfium.wasm'}))
vi.mock('@embedpdf/engines/pdfium-worker-engine',()=>({createPdfiumEngine:()=>({openDocumentBuffer:mock.open,closeDocument:()=>({toPromise:async()=>true}),destroy:()=>{}})}))
import {Renderer} from '../src/engine/pdfium'
const success=()=>({toPromise:async()=>({pages:[]})})

it('rejection and restart',async()=>{
 const r:any=new Renderer()
 mock.open.mockImplementation(success)
 await r.sync('a',1,new Uint8Array(8<<20))
 mock.open.mockImplementationOnce(()=>({toPromise:async()=>{throw Error('bad revision')}}))
 await expect(r.sync('a',2,new Uint8Array(4))).rejects.toThrow()
 expect(r.fileOf('a')).toBeNull()
 await r.restart()
 expect(r.fileOf('a')?.key).not.toBe('a@1')
 await r.close('a')
})
it('close during restart',async()=>{ mock.open.mockImplementation(success)
 const r:any=new Renderer()
 await r.sync('a',1,new Uint8Array(2))
 await r.sync('b',1,new Uint8Array(2))
 let resolve:any
 mock.open.mockImplementationOnce(()=>({toPromise:()=>new Promise(res=>resolve=res)}))
 const p=r.restart()
 await r.close('b')
 resolve({pages:[]});await p
 expect(r.fileOf('b')?.key).toBeUndefined()
})
it('dispose in flight',async()=>{ mock.open.mockImplementation(success)
 const r:any=new Renderer()
 let resolve:any
 mock.open.mockImplementationOnce(()=>({toPromise:()=>new Promise(res=>resolve=res)}))
 const p=r.sync('a',1,new Uint8Array(1024))
 r.dispose();resolve({pages:[]});await p.catch(()=>{});await r.page('a',0,1).catch(()=>{})
 expect([r.fileOf('a')?.key,!!r.made]).toEqual([undefined,false])
})



it('a newer revision asked for during a restart is the one shown',async()=>{ mock.open.mockImplementation(success)
 const r:any=new Renderer()
 await r.sync('a',1,new Uint8Array(2));await r.sync('b',1,new Uint8Array(2))
 let resolve:any
 mock.open.mockImplementationOnce(()=>({toPromise:()=>new Promise(res=>resolve=res)}))
 const p=r.restart(),q=r.sync('b',2,new Uint8Array(3))
 resolve({pages:[]});await p;await q
 expect(r.fileOf('b')?.key).toBe('b@2')
 r.dispose()
})
it('a file refused after the reader is let go starts nothing',async()=>{ mock.open.mockImplementation(success)
 const r:any=new Renderer()
 let reject:any
 mock.open.mockImplementationOnce(()=>({toPromise:()=>new Promise((_,rej)=>reject=rej)}))
 const p=r.sync('a',1,new Uint8Array(4));r.dispose();reject(Error('late'));await expect(p).rejects.toThrow()
 expect(!!r.made).toBe(false)
})

it('with the last file closed the app\'s engine is ended and a fresh one started, never while a file is open or lent',async()=>{ mock.open.mockImplementation(success); vi.useFakeTimers()
 try{
  const r:any=new Renderer(true)
  await r.sync('a',1,new Uint8Array(2));await r.sync('b',1,new Uint8Array(2));const first=r.made
  await r.close('a');await vi.advanceTimersByTimeAsync(60_000);expect(r.made).toBe(first)
  let done:any;const lent=r.withDoc(new Uint8Array(2),()=>new Promise<void>(ok=>done=ok));await vi.advanceTimersByTimeAsync(1)
  await r.close('b');await vi.advanceTimersByTimeAsync(60_000);expect(r.made).toBe(first)
  done();await lent;await vi.advanceTimersByTimeAsync(5_000)
  await r.sync('c',1,new Uint8Array(2));await vi.advanceTimersByTimeAsync(60_000);expect(r.made).toBe(first)
  await r.close('c');await vi.advanceTimersByTimeAsync(20_000);expect(r.made).toBeTruthy();expect(r.made).not.toBe(first)
  const fresh=r.made;await vi.advanceTimersByTimeAsync(120_000);expect(r.made).toBe(fresh)
  await r.sync('d',1,new Uint8Array(2));expect(r.get('d')).toBeTruthy();r.dispose()
 }finally{vi.useRealTimers()}
})
