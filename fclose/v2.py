import sys; sys.argv=['x','none']
exec(open('v.py').read().split("which=sys.argv[1]")[0])
with sync_playwright() as p:
    br,pg=start(p,['14-300-pages.pdf'])
    f=pg.locator('.readbar .rsearch input'); f.fill('Page 250'); f.press('Enter')
    for i in range(8):
        pg.wait_for_timeout(1500)
        print(i, pg.locator('.statusbar, .status').first.inner_text().replace('\n',' | ')[:120], '||', pg.locator('.searchpanel, .results, .hits').first.inner_text()[:80] if pg.locator('.searchpanel, .results, .hits').count() else '-')
    print(pg.errs)
    br.close()
