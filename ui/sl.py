from h import *
import sys
with sync_playwright() as p:
  for w in [1024,1280,1440]:
    br,ctx,pg,errs=start(p,w=w,h=900)
    open_kb(pg,[C+'23-slides-basic.pptx']); pg.wait_for_timeout(4000)
    f=pg.locator('.ork-frame').first; f.dblclick(); pg.wait_for_timeout(800)
    r=pg.evaluate("""()=>{const rb=document.querySelector('.ws .wribbon'); const out=[...document.querySelectorAll('button,.seg')].filter(b=>b.offsetParent&&b.getBoundingClientRect().right>innerWidth+1).map(b=>(b.title||b.innerText).slice(0,20)); return {sw:document.documentElement.scrollWidth, rb: rb&&[rb.scrollWidth, rb.clientWidth, rb.getBoundingClientRect().right], out}}""")
    print(w, r); pg.screenshot(path=f'sl-{w}.png'); br.close()
