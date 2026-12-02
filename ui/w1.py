from h import *
import sys
with sync_playwright() as p:
    br,ctx,pg,errs=start(p)
    open_kb(pg,[C+'20-word-basic.docx']); pg.wait_for_timeout(4000)
    ed=pg.locator('[contenteditable=true]').first
    pg.get_by_text('Normal paragraph with').click(); pg.keyboard.press('End'); pg.keyboard.type(' EDITED-QA')
    pg.wait_for_timeout(500)
    probe="""()=>{const ce=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.offsetParent); const cv=[...document.querySelectorAll('canvas')].filter(c=>c.offsetParent&&c.width>200);
      return {ce: ce.map(e=>e.innerText.length), cv: cv.length, txt: (ce[0]||{innerText:''}).innerText.slice(0,30)}}"""
    pg.evaluate("window.__s=[]; const f=()=>{const ce=[...document.querySelectorAll('[contenteditable=true]')].filter(e=>e.offsetParent); window.__s.push([Math.round(performance.now()), ce.map(e=>e.innerText.length).join(','), [...document.querySelectorAll('canvas')].filter(c=>c.offsetParent&&c.width>200).length]); if(window.__s.length<400) requestAnimationFrame(f)}; requestAnimationFrame(f)")
    pg.get_by_text('Save as Word or PDF').click()
    for i in range(6):
        pg.wait_for_timeout(300); pg.screenshot(path=f'w-{i}.png')
    s=pg.evaluate("window.__s"); prev=None
    for r in s:
        if r[1:]!=prev: print(r); prev=r[1:]
    print(errs)
    br.close()
