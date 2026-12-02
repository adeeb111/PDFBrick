from h import *
with sync_playwright() as p:
    br,ctx,pg,errs=start(p,w=1024,h=700)
    pg.locator('[data-tile="flow"]').click(); pg.wait_for_timeout(2000)
    pg.screenshot(path='fl-1024.png')
    print('flow open', pg.evaluate("document.querySelectorAll('.flowapp, .studio, [class*=flow]').length"), pg.evaluate("[...document.body.children].map(e=>e.className).join(' | ')"))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(800)
    print('after esc', pg.evaluate("[...document.body.children].map(e=>e.className).join(' | ')"))
    pg.screenshot(path='fl-esc.png')
    br.close()
    br,ctx,pg,errs=start(p,w=1024,h=700)
    pg.locator('[data-tile="draw"]').click(); pg.wait_for_timeout(2500)
    print(pg.evaluate("""()=>[...document.querySelectorAll('.toolbar')].filter(e=>e.offsetParent).map(e=>[e.className,e.scrollWidth,e.clientWidth])"""))
    pg.screenshot(path='dr-1024.png'); print(errs); br.close()
