from h import *
with sync_playwright() as p:
    br,ctx,pg,errs=start(p)
    open_kb(pg,[C+'21-sheet-formulas.xlsx',C+'24-data.csv',C+'forms.csv',C+'02-unicode-text.pdf']); pg.wait_for_timeout(7000)
    info=lambda: pg.evaluate("""()=>({n:document.querySelectorAll('body>.sheetapp').length, top:[...document.querySelectorAll('body>.sheetapp .sname')].at(-1)?.value, title:document.title, sw:[...document.querySelectorAll('body>.sheetapp [data-c=switch]')].map(b=>[b.hidden,b.innerText.trim(),b.getAttribute('aria-label')])})""")
    print(info()); pg.screenshot(path='ms-1.png')
    pg.locator('body>.sheetapp').last.locator('[data-c=switch]').click(); pg.wait_for_timeout(400)
    print('menu', pg.locator('.newmenu button').all_inner_texts()); pg.screenshot(path='ms-2.png')
    pg.locator('.newmenu button').last.click(); pg.wait_for_timeout(600)
    print(info())
    pg.locator('body>.sheetapp').last.locator("button.secondary[data-c=close]").click(); pg.wait_for_timeout(600)
    print('after close', info()); print(errs); br.close()
