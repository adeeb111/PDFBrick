import json, time
from playwright.sync_api import sync_playwright
URL='http://localhost:4204/'
C='/home/claude/qa/corpus/'
def start(p, w=1440, h=900, offline=False, init=None):
    br=p.chromium.launch(); ctx=br.new_context(viewport={'width':w,'height':h}, accept_downloads=True)
    ctx.add_init_script("localStorage.setItem('pdfbrick.onboarded','1')")
    if init: ctx.add_init_script(init)
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e: errs.append('pageerror: '+str(e)[:250]))
    pg.on('console',lambda m: m.type=='error' and errs.append('console: '+m.text[:250]))
    pg.goto(URL); pg.wait_for_timeout(2500)
    return br,ctx,pg,errs
FOC="""()=>{const e=document.activeElement; if(!e||e===document.body) return 'BODY';
const s=getComputedStyle(e); const r=e.getBoundingClientRect();
const vis = (s.outlineStyle!=='none' && parseFloat(s.outlineWidth)>0) || (s.boxShadow && s.boxShadow!=='none');
return [e.tagName, (e.getAttribute('aria-label')||e.innerText||e.value||'').slice(0,30).replace(/\\n/g,' '), vis?'ring':'NORING', Math.round(r.x)+','+Math.round(r.y)+' '+Math.round(r.width)+'x'+Math.round(r.height), (r.width===0||r.bottom<0||r.top>innerHeight)?'OFFSCREEN':''].join('|')}"""
def toasts(pg): return pg.evaluate("[...document.querySelectorAll('.toast')].map(t=>t.innerText.slice(0,200))")
def open_kb(pg, files):
    got=[]; f=lambda fc: got.append(fc)
    pg.on('filechooser', f); pg.keyboard.press('Control+o')
    for i in range(50):
        if got: break
        pg.wait_for_timeout(100)
    pg.remove_listener('filechooser', f)
    if not got: return False
    got[0].set_files(files); return True
