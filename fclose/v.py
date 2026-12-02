import re, json, sys
from playwright.sync_api import sync_playwright
C='/home/claude/qa/corpus/'; O='/home/claude/r81fix/fclose/out/'
def start(p, files):
    br=p.chromium.launch(); ctx=br.new_context(viewport={'width':1440,'height':900},accept_downloads=True); pg=ctx.new_page()
    pg.errs=[]; pg.on('pageerror',lambda e:pg.errs.append(str(e)[:200])); pg.dl=[]
    pg.on('download',lambda d: pg.dl.append(d.suggested_filename))
    pg.goto('http://localhost:4202/'); pg.wait_for_timeout(3000)
    for k in range(4):
        try:
            with pg.expect_file_chooser(timeout=8000) as fc: pg.keyboard.press('Control+o')
            break
        except Exception: pg.wait_for_timeout(1000)
    fc.value.set_files([C+f for f in files]); pg.wait_for_timeout(3500)
    return br, pg
def tool(pg, label):
    if not pg.locator('text="Tools"').first.is_visible():
        pg.get_by_role('button', name='Edit', exact=True).click(); pg.wait_for_timeout(1200)
    pg.locator('text="Tools"').first.click(); pg.wait_for_timeout(1000)
    box = pg.locator('input[placeholder*="Find a tool"]').first
    box.fill(label); pg.wait_for_timeout(600)
    tile = pg.locator('.tool, .tile, button, a').filter(has_text=re.compile('^\\s*' + re.escape(label) + '\\s*$')).first
    if not tile.count(): tile = pg.get_by_text(label, exact=True).first
    tile.click(); pg.wait_for_timeout(1500)
def toasts(pg): return [t.inner_text()[:200] for t in pg.locator('.toast').all()]
def tabs(pg): return pg.locator('.filetab[data-doc] span:not(.dot)').all_inner_texts()
which=sys.argv[1]
with sync_playwright() as p:
    if which=='close':
        br,pg=start(p,['everyday.pdf'])
        tool(pg,'Rotate pages'); d=pg.locator('.dialog-wrap .dialog').last; d.locator('input').first.fill('2'); d.locator('.primary').last.click(); pg.wait_for_timeout(1500)
        print('rotate toasts', toasts(pg))
        pg.locator('[data-close-doc]').first.click(); pg.wait_for_timeout(800)
        d=pg.locator('.dialog-wrap .dialog').last
        print('dialog', d.inner_text().replace('\n',' | '), 'focus:', pg.evaluate("document.activeElement.textContent"))
        pg.screenshot(path=O+'close.png')
        pg.keyboard.press('Enter'); pg.wait_for_timeout(600); print('after Enter tabs', tabs(pg), 'dialogs', pg.locator('.dialog-wrap').count())
        pg.locator('[data-close-doc]').first.click(); pg.wait_for_timeout(600); pg.keyboard.press('Escape'); pg.wait_for_timeout(500); print('after Esc tabs', tabs(pg))
        pg.locator('[data-close-doc]').first.click(); pg.wait_for_timeout(600)
        pg.locator('.dialog-wrap .dialog .primary').last.click(); pg.wait_for_timeout(3000)
        print('after Save tabs', tabs(pg), 'downloads', pg.dl, toasts(pg)[-2:])
        br.close()
        br,pg=start(p,['everyday.pdf'])
        tool(pg,'Remove pages'); d=pg.locator('.dialog-wrap .dialog').last; d.locator('input').first.fill('1'); d.locator('.primary').last.click(); pg.wait_for_timeout(1500)
        pg.locator('[data-close-doc]').first.click(); pg.wait_for_timeout(600)
        pg.locator('[data-also]').click(); pg.wait_for_timeout(1000); print("after Don't save tabs", tabs(pg), pg.dl, pg.errs)
        br.close()
    if which=='page':
        br,pg=start(p,['14-300-pages.pdf'])
        box=pg.locator('[data-r="page"]')
        box.fill('150'); box.press('Enter'); pg.wait_for_timeout(1200)
        for v in ['999','0','abc']:
            box.click(); box.fill(v); box.press('Enter'); pg.wait_for_timeout(500)
            print(v, '->', box.input_value(), 'selected:', pg.evaluate("(()=>{const e=document.querySelector('[data-r=page]');return [e.selectionStart,e.selectionEnd, document.activeElement===e]})()"))
        f=pg.locator('.readbar .rsearch input'); f.fill('Page 250'); f.press('Enter'); pg.wait_for_timeout(5000)
        print('status1', pg.locator('.statusbar, .status').first.inner_text().replace('\n',' | ')[:200])
        f.fill('zzzznotthere'); f.press('Enter'); pg.wait_for_timeout(400)
        print('status during', pg.locator('.statusbar, .status').first.inner_text().replace('\n',' | ')[:200])
        pg.wait_for_timeout(6000)
        print('status after', pg.locator('.statusbar, .status').first.inner_text().replace('\n',' | ')[:200], pg.errs)
        br.close()
    if which=='office':
        br,pg=start(p,['34-macro.docm']); pg.wait_for_timeout(1500)
        print('docm toasts', toasts(pg)); print('tabs', tabs(pg), 'title', pg.title())
        br.close()
        br,pg=start(p,['20-word-basic.docx']); pg.wait_for_timeout(1500)
        print('docx tabs', tabs(pg), 'title', pg.title(), 'toasts', toasts(pg))
        b=pg.get_by_text('Save as Word or PDF').first
        print('next btn', b.count())
        if b.count():
            b.click(); pg.wait_for_timeout(800)
            print('menu items', pg.locator('.pop:not([hidden]) .pitem, .newmenu button').all_inner_texts(), 'downloads', pg.dl)
            pg.screenshot(path=O+'saveas.png')
        br.close()
    if which=='all':
        br,pg=start(p,['everyday.pdf','01-multipage-bookmarks-links.pdf']); pg.wait_for_timeout(1000)
        f=pg.locator('.readbar .rsearch input'); print('placeholder', f.get_attribute('placeholder'))
        pg.locator('.readbar .rall').click(); pg.wait_for_timeout(300)
        print('after toggle', f.get_attribute('placeholder'), pg.locator('.readbar .rall').get_attribute('aria-pressed'))
        f.fill('e'); f.press('Enter'); pg.wait_for_timeout(9000)
        print('groups', pg.locator('.group').all_inner_texts()[:5], pg.errs)
        pg.screenshot(path=O+'all.png')
        br.close()
