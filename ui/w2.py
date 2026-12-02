from h import *
INIT="""
const d=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
Object.defineProperty(Element.prototype,'innerHTML',{get:d.get,set(v){ if(window.__watch && (this.classList.contains('ork-frame')||this.classList.contains('editlayer')||this.querySelector?.('.ork-frame'))) console.log('SETHTML', this.className, String(v).length, new Error().stack.split('\\n').slice(2,7).join(' < ')); d.set.call(this,v)}});
new MutationObserver(ms=>{ if(!window.__watch) return; for(const m of ms) for(const n of m.removedNodes) if(n.nodeType==1 && (n.matches('.ork-box')||n.querySelector('.ork-box'))) console.log('REMOVED', n.className, new Error().stack.split('\\n').slice(1,6).join(' < '))}).observe(document,{subtree:true,childList:true});
"""
with sync_playwright() as p:
    br,ctx,pg,errs=start(p, init=INIT)
    pg.on('console', lambda m: ('SETHTML' in m.text or 'REMOVED' in m.text) and print(m.text[:600]))
    open_kb(pg,[C+'20-word-basic.docx']); pg.wait_for_timeout(4000)
    pg.get_by_text('Normal paragraph with').click(); pg.keyboard.press('End'); pg.keyboard.type(' EDITED-QA')
    pg.wait_for_timeout(500); pg.evaluate("window.__watch=1")
    pg.get_by_text('Save as Word or PDF').click(); pg.wait_for_timeout(2500)
    br.close()
