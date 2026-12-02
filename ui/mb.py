from playwright.sync_api import sync_playwright
URL='http://localhost:4204/'
with sync_playwright() as p:
    br=p.chromium.launch(); ctx=br.new_context(viewport={'width':360,'height':740}, is_mobile=True, has_touch=True, device_scale_factor=2)
    ctx.add_init_script("localStorage.setItem('pdfbrick.onboarded','1');localStorage.setItem('pdfbrick.welcomed','1'); if(!sessionStorage.getItem('once')){sessionStorage.setItem('once','1');localStorage.setItem('pdfbrick.seenVersion','0.7.0');}")
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(3000)
    print('mobile?', pg.evaluate("document.body.classList.contains('mobile')"))
    # More > Full layout
    pg.evaluate("sessionStorage.setItem('pdfbrick.pcview','1')"); pg.reload(); pg.wait_for_timeout(3500)
    print('full: mobile?', pg.evaluate("document.body.classList.contains('mobile')"), 'news', pg.locator('.news-wrap').count(), 'sw', pg.evaluate("document.documentElement.scrollWidth"))
    # open a dialog and press back
    pg.locator('[data-learn]').first.click(); pg.wait_for_timeout(1000)
    print('dialog open', pg.locator('.dialog-wrap').count())
    pg.go_back(); pg.wait_for_timeout(1500)
    print('after back 1: dialog', pg.locator('.dialog-wrap').count(), 'mobile?', pg.evaluate("document.body.classList.contains('mobile')"))
    pg.go_back(); pg.wait_for_timeout(3500)
    print('after back: mobile?', pg.evaluate("document.body.classList.contains('mobile')"), pg.evaluate("sessionStorage.getItem('pdfbrick.pcview')"))
    pg.screenshot(path='mb-back.png'); print(errs); br.close()
