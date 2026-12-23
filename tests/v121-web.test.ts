// @vitest-environment happy-dom
// Version 1.2 findings, Web Studio: WS-01 to WS-09.
import {it,expect} from 'vitest'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {prepare,rebuild} from '../src/web/source'
import * as S from '../src/web/site'
import {Archive,writeArchive} from '../src/web/brickweb/archive'
import {Draft} from '../src/web/brickweb/draft'
import {move} from '../src/web/brickweb/refs'
import {memory} from './brickweb-make'
import {fromBytes} from '../src/web/brickweb/zip'
import {unzipSync} from 'fflate'
const enc=new TextEncoder(),dec=new TextDecoder()
const check=(_k:string,a:any,b:any)=>{expect(a).toEqual(b)}
const site=(files:any)=>({name:'Shop',files:new Map(Object.entries(files).map(([p,v])=>[p,enc.encode(String(v))])),changed:new Set<string>()})
const body=(s:string)=>new DOMParser().parseFromString('<body>'+s+'</body>','text/html').body
for(const [id,html] of Object.entries({comment:'<p>Hello<!-- note -->world</p>',inline:'<p>Hi <b>there</b> friend</p>',pre:'<pre>  first\n   second</pre>',textarea:'<textarea>Old &amp; new</textarea>',template:'<template><i>kept</i></template>',optional:'<ul><li>Apple<li>Berry</ul>',svg:'<svg viewBox="0 0 100 100"><circle cx="20" cy="20" r="10"/></svg>'})){
 it(id,()=>{let s='<body>'+html+'<h1>Old</h1></body>',p=prepare(s),b=body(p.html);b.querySelector('h1')!.textContent='New';check(id,rebuild(p.original,b,{managed:null}),s.replace('<h1>Old','<h1>New'))})
}
it('media',()=>{const p=prepare('<head><style>p{color:red}</style><style media="print">p{display:none}</style></head><body><p>Invoice</p></body>');let out=rebuild(p.original,body(p.html),{managed:null,all:p.css.replace('red','blue')});check('media',new DOMParser().parseFromString(out,'text/html').querySelector('style[media]')?.textContent?.trim(),'p{display:none}')})
for(const [id,code] of Object.entries({tight:'<img srcset="a.png 1x,b.png 2x">',spaced:'<img srcset="a.png 1x, b.png 2x">',css:'<style>div{background:url("/a.png")}</style>',fragment:'<img src="a.svg#icon">',quoted:'<style>div{background:url("x(y).png")}</style>'})){
 it(id,()=>{const out=S.standalone(site({'sub/index.html':code,'sub/a.png':'A','sub/b.png':'B','a.png':'ROOT','sub/a.svg':'SVG','sub/x(y).png':'Y'}),'sub/index.html');check(id,id==='css'?out.includes(btoa('ROOT')):id==='fragment'?out.includes('#icon'):(out.match(/base64,/g)||[]).length,id==='css'||id==='fragment'?true:id==='quoted'?1:2)})
}
for(const [k,html] of Object.entries({responsive:'<img srcset="a.png 1x,b.png 2x">',normal:'<img src="b.png">',post:'<form><button formaction="send.html">Go</button></form>',quoteCSS:'<style>div{background:url("b(1).png")}</style>',query:'<img src="b.png?v=2#ok">'})){
 it(k,async()=>{const before=k==='post'?'send.html':k==='quoteCSS'?'b(1).png':'b.png',out=memory();await writeArchive(out,{name:'Shop',generator:'test',start:'index.html',files:new Map([['index.html',{bytes:enc.encode(html),type:'text/html'}],[before,{bytes:enc.encode('B'),type:k==='post'?'text/html':'image/png'}],['a.png',{bytes:enc.encode('A'),type:'image/png'}]])});const a=await Archive.open(fromBytes(out.bytes())),d=new Draft(a);const dest=k==='post'?'next.html':'new.png';await d.step('move',()=>move(d,new Map([[before,dest]])));const next=memory(out.bytes());await writeArchive(next,{name:'Shop',generator:'test',start:'index.html',files:d.now(),was:a});const again=new Draft(await Archive.open(fromBytes(next.bytes())));check(k,[await again.text('index.html'),again.has(before),again.has(dest),d.undo(),d.has(before)],[html.replace(before,dest).replace('1x,new','1x, new'),false,true,'move',true])})
}
it('zip',async()=>{let s=site({'index.html':'hello','café/x.css':'ok','empty.txt':''});let z=unzipSync(await S.zipOf(s));check('zip',Object.values(z).map(b=>dec.decode(b)),['hello','ok',''])})
it('save while typing',async()=>{
 const src=fs.readFileSync('src/web/studio.ts','utf8')
 let fn=src.slice(src.indexOf('const line = new SaveLine()'),src.indexOf('const close = async (ask = true)')).replace("await import('../app/native')","bridge")
 const make=Function('bridge','SaveLine',stripTypeScriptTypes('function build(){let dirty=true,txt="first",site=null,path="page.html",page={},stamp=1,name="page",output=()=>txt,t=x=>x,toast=()=>{},tabChanged=()=>{};'+fn+';return {save,edit(){txt="second";dirty=true},status(){return dirty}}}').concat(';return build()'))
 let saved='',release:any;const app=make({isTauri:()=>true,saveToPath:async(_p:any,b:any)=>{saved=dec.decode(b);await new Promise(r=>release=r);return 2}},SaveLine)
 const done=app.save(false);while(!release)await new Promise(r=>setTimeout(r,1));app.edit();release();await done;check('pendingEdit',[saved,app.status()],['first',true])
})

import {SaveLine} from '../src/core/save-turn'
import {collect,publish} from '../src/web/brickweb/content'
import {Finder} from '../src/web/brickweb/page'
import {checkSite} from '../src/web/brickweb/check'
async function model(files:Record<string,string>){
 const m=memory();await writeArchive(m,{name:'Demo',start:'index.html',generator:'test',files:new Map(Object.entries(files).map(([p,v])=>[p,{bytes:enc.encode(v),type:p.endsWith('.png')?'image/png':'text/html'}]))});return new Draft(await Archive.open(fromBytes(m.bytes())))
}
it('collection sibling',async()=>{
 const files={'index.html':'<h1>Home</h1>','one.html':'<main><h1>One</h1><p>Item one</p><aside>SKU 111</aside></main>','two.html':'<main><h1>Two</h1><p>Item two</p><aside>SKU 222</aside></main>'}
 const d=await model(files),c=await collect(d,'Items','one.html',s=>s)
 c.entries.find(e=>e.page==='one.html')!.values.title='Revised'
 await d.step('publish',()=>publish(d,c));check('sibling',await (await reopen(d)).text('two.html'),files['two.html'])
})
it('draft homepage',async()=>{
 const d=await model({'index.html':'<main><h1>News</h1><p>Old announcement</p></main>'}),c=await collect(d,'News','index.html',s=>s)
 const was=await d.text('index.html');c.entries[0].draft=true;await expect(d.step('News',()=>publish(d,c))).rejects.toThrow('the only page')
 expect(await d.text('index.html')).toBe(was);expect(d.count).toBe(0)
 c.entries=[];await publish(d,c,['index.html']);const re=await reopen(d);check('deletedHome',(await re.text('index.html')).includes('Old announcement'),false)
})
it('draft ordinary page',async()=>{
 const d=await model({'index.html':'Home','post.html':'<main><h1>News</h1><p>Old</p></main>'}),c=await collect(d,'News','post.html',s=>s)
 c.entries[0].draft=true;await publish(d,c);check('draftPage',d.has('post.html'),false)
})
for(const [id,sep] of [['checkTight',','],['checkSpace',', ']])it(id,async()=>{
 const d=await model({'index.html':'<img srcset="good.png 1x'+sep+'absent.png 2x" alt="A">','good.png':'image'})
 const r=await checkSite(new Finder(d));check(id,JSON.stringify(r).includes('absent.png'),true)
})
it('zip save during edit',async()=>{
 const src=fs.readFileSync('src/web/studio.ts','utf8')
 const chunk=src.slice(src.indexOf('async function saveSite('),src.indexOf('if (!site!.dir)')).replace("const { download } = await import('../app/dom');","")+'}'
 const make=Function('S','site','download',stripTypeScriptTypes('function build(){let ctx={rel:"index.html"},dirty=true,toast=()=>{},t=x=>x;'+chunk+';return saveSite}').concat(';return build()'))
 const s=site({'index.html':'old'});let release:any,packed:any
 const save=make({...S,isDesktop:()=>false,zipOf:async(s:any)=>{const b=await S.zipOf(s);await new Promise(r=>release=r);return b}},s,(_:any,b:any)=>packed=b)
 const job=save('first');while(!release)await new Promise(r=>setTimeout(r,1));S.put(s,'index.html','second');release();await job;check('zipPending',[dec.decode(unzipSync(packed)['Shop/index.html']),s.changed.has('index.html')],['first',true])
})
async function reopen(d:Draft){
 const sink=memory();const files=new Map()
 for(const p of d.paths())files.set(p,{type:d.info(p)!.type,bytes:await d.read(p)})
 await writeArchive(sink,{name:'Reopened',generator:'test',start:d.start,files})
 
 return new Draft(await Archive.open(fromBytes(sink.bytes())))
}


it('a page taken offline comes back as it was',async()=>{
 const own='<main><h1>News</h1><p>Old</p><aside>SKU 9</aside></main>',d=await model({'index.html':'Home','post.html':own}),c=await collect(d,'News','post.html',s=>s)
 c.entries[0].draft=true;await publish(d,c);expect(d.has('post.html')).toBe(false)
 c.entries[0].draft=false;await publish(d,c);expect(await d.text('post.html')).toBe(own)
})
it('only the changed words of a page are written, in its own source',async()=>{
 const two='<main>\n<h1>Two</h1><p>Item <b>two</b></p><aside>SKU 222</aside></main>'
 const d=await model({'index.html':'Home','one.html':'<main><h1>One</h1><p>Item one</p><aside>SKU 111</aside></main>','two.html':two}),c=await collect(d,'Items','one.html',s=>s),e=c.entries.find(x=>x.page==='two.html')
 if(!e)throw new Error('two.html was not found to be one of them')
 e.values.title='Second';await publish(d,c);const now=await d.text('two.html')
 expect(now).toContain('<h1>Second</h1>');expect(now).toContain('<p>Item <b>two</b></p><aside>SKU 222</aside>')
})
it('rules typed for paper and for the screen go back to their own blocks',()=>{
 const p=prepare('<head><style>p{color:red}</style><style media="print">p{display:none}</style><style media="(max-width: 600px)">h1{font-size:1em}</style></head><body><p>x</p></body>')
 const out=rebuild(p.original,body(p.html),{managed:null,all:p.css.replace('display:none','color:black')+'\n@media print { a { color: inherit } }'}),st=[...new DOMParser().parseFromString(out,'text/html').querySelectorAll('style')].map(x=>x.textContent!.trim())
 expect(st[1]).toBe('p{color:black}');expect(st[2]).toBe('h1{font-size:1em}');expect(st[0]).toContain('p{color:red}');expect(st[0]).toContain('@media print { a')
})
it('a page with only a print block keeps new screen rules out of it',()=>{
 const p=prepare('<head><style media="print">p{display:none}</style></head><body><p>x</p></body>'),out=rebuild(p.original,body(p.html),{managed:null,all:p.css+'\nh1{color:blue}'}),doc=new DOMParser().parseFromString(out,'text/html')
 expect(doc.querySelector('style[media]')!.textContent!.trim()).toBe('p{display:none}');expect(doc.querySelector('style:not([media])')!.textContent).toContain('h1{color:blue}')
})
it('a page taken offline twice, saved and reopened between, still comes back as it was',async()=>{
 const own='<main><h1>News</h1><p>Old announcement</p><aside>SKU 9</aside></main>',d=await model({'index.html':own,'about.html':'<h1>About</h1>'}),c=await collect(d,'News','index.html',s=>s)
 c.entries[0].draft=true;await publish(d,c);await publish(d,c);const again=await reopen(d);expect(again.has('index.html')).toBe(false)
 const kept=JSON.parse(JSON.stringify(c));kept.entries[0].draft=false;await publish(again,kept);expect(await again.text('index.html')).toBe(own)
})
it('a start page taken offline gives its place to another page',async()=>{
 const d=await model({'index.html':'<main><h1>News</h1><p>Old announcement</p></main>','about.html':'<h1>About</h1>'}),c=await collect(d,'News','index.html',s=>s)
 c.entries[0].draft=true;await publish(d,c);const again=await reopen(d);expect(again.has('index.html')).toBe(false);expect(again.start).toBe('about.html')
})
