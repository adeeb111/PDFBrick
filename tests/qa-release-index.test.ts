// Release check round 2 (GPT, 2026-12-14): the index never puts back words forgotten while it reads (clear, redact,
// recycle, remove a folder), stops queued cloud reads when cleared, and says when a changed file could not be read.
import { it, expect, vi, beforeEach } from 'vitest';
import './fake-idb';
// Synthetic I/O. Real folder refresh, search store, hold and save logic.
// Run in tests/ with Vitest. Tests run in order so the first refresh starts cold.
const mock = vi.hoisted(() => ({
  folder: 'E:\\QA', path: 'E:\\QA\\sample.pdf', modified: 1, raw: 'orchidmarker',
  read: async () => {}, fail: false, active: '', cloud:false, pair:false, calls: [] as string[]
}));
vi.stubGlobal('localStorage', { getItem: (k:string) => mock.cloud && k==="pdfbrick.files.cloud" ? "1" : null, setItem: () => {}, removeItem: () => {} });
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {get:()=>({savedRevisionId:1,revisions:[{id:1}]})} }));
vi.mock('../src/app/dom', () => ({ esc: (s:string)=>s, toast:()=>{} }));
vi.mock('../src/app/native', () => ({ isTauri:()=>true, readPaths:async()=>[] }));
vi.mock('../src/mindbot/client',()=>({forgetRedacted:async()=>{}}));
vi.mock('../src/engine/pdfium',()=>({Renderer:class {
 async sync(_id:string,_v:number,b:Uint8Array){mock.active=new TextDecoder().decode(b);return {doc:{pages:[{}]}}}
 async close(){} dispose(){}
}}));
vi.mock('../src/text/page-text',()=>({pageTextRead:async()=>mock.active}));
vi.mock('@tauri-apps/api/core',()=>({invoke:async(cmd:string,a:any)=>{
 if(cmd==='search_folders')return [mock.folder];
 if(cmd==='list_search_files' && mock.cloud)return [1,2,3].map(i=>({path:mock.folder+'\\cloud'+i+'.pdf',size:50,modified:4-i,cloud:true})); if(cmd==='list_search_files')return [...(mock.pair?[{path:mock.folder+'\\first.pdf',size:10,modified:9}]:[]),{path:mock.path,size:50,modified:mock.modified}];
 if(cmd==='trash_search_file'||cmd==='remove_search_folder')return;
 if(cmd==='read_search_file'){
   mock.calls.push(a.path);
   if(mock.fail)throw Error('locked');
   const b=new TextEncoder().encode(mock.raw).buffer;await mock.read();return b;
 }
 throw Error(cmd);
}}));
const F=await import('../src/search/folders'), S=await import('../src/search/store'), H=await import('../src/secure/redact-hold');
const hits=async()=> (await S.filesWith([await S.wordsFrom('orchidmarker')])).map(x=>x.l.path);
function barrier(){
 let begin!:()=>void, resume!:()=>void;
 const entered=new Promise<void>(r=>begin=r),wait=new Promise<void>(r=>resume=r);
 return {entered,resume,pause:async()=>{begin();await wait}};
}
beforeEach(async()=>{
 await F.forgetIndex();mock.modified=1;mock.raw='orchidmarker';mock.fail=false;mock.read=async()=>{};mock.calls=[];
});
it('01 Clear during cold refresh must leave the index empty',async()=>{
 const run=F.refreshIndex();await F.forgetIndex();await run;
 expect(await hits()).toEqual([]);
});
it('02 Control: normal refresh indexes a file, clearing after completion removes it',async()=>{
 await F.refreshIndex();expect(await hits()).toEqual([mock.path]);await F.forgetIndex();expect(await hits()).toEqual([]);
});
it('03 A read started before redaction must not restore removed terms after Save',async()=>{
 const g=barrier();mock.read=g.pause;const run=F.refreshIndex();await g.entered;
 H.hold('doc',mock.path,{id:1} as any);await F.forgetIndexedFile(mock.path);
 expect(await S.unitsOf(mock.path)).toEqual([]);mock.raw='clean';mock.modified++;
 H.savedTo('doc',mock.path);expect(H.isHeld(mock.path)).toBe(false);g.resume();await run;
 expect(await hits()).toEqual([]);
});
it('04 Changed file that cannot be read must not silently report stale content as current',async()=>{
 await F.refreshIndex();expect(await hits()).toEqual([mock.path]);mock.modified++;mock.fail=true;
 const messages:string[]=[];await F.refreshIndex(s=>messages.push(s));
 expect({matches:await hits(),status:messages.at(-1)}).not.toEqual({matches:[mock.path],status:'Index up to date.'});
});
it('05 Read-ahead should skip a file already held for redaction',async()=>{
 mock.pair=true;H.hold('other',mock.path,{id:2} as any);
 try {await F.refreshIndex();expect(mock.calls).not.toContain(mock.path)}
 finally {mock.pair=false;H.closed('other',mock.path)}
});
it('06 Trash while reading must not restore a recycled file to search',async()=>{
 const g=barrier();mock.read=g.pause;const run=F.refreshIndex();await g.entered;
 await F.trashIndexed(mock.path);expect(await F.indexed()).toEqual([]);
 g.resume();await run;expect(await hits()).toEqual([]);
});
it('07 Clearing the index should cancel cloud reads that have not started',async()=>{
 const g=barrier();mock.cloud=true;mock.read=g.pause;
 try {
   const run=F.refreshIndex();await g.entered;await F.forgetIndex();
   expect(mock.calls).toHaveLength(1);g.resume();await run;
   await new Promise(r=>setTimeout(r,10));expect(mock.calls).toHaveLength(1);
 } finally {mock.cloud=false;g.resume()}
});
it('08 Removing a folder during summary preparation must not restore its content in storage',async()=>{
 const g=barrier();F.summarizeWith('qa',async()=>{await g.pause();return null});
 const run=F.refreshIndex();await g.entered;await F.removeFolder(mock.folder);g.resume();await run;
 expect(await F.indexed()).toEqual([]);expect(await S.unitsOf(mock.path)).toEqual([]);
});


