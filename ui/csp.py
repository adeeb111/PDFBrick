from h import *
INIT="""document.addEventListener('securitypolicyviolation', e => { const t=e.target; console.log('CSPV', e.violatedDirective, e.sample, t && t.outerHTML ? t.outerHTML.slice(0,300) : String(t), e.sourceFile, e.lineNumber); }, true);"""
with sync_playwright() as p:
    br,ctx,pg,errs=start(p, init=INIT)
    pg.on('console', lambda m: 'CSPV' in m.text and print(m.text[:500]))
    for f in ['20-word-basic.docx','23-slides-basic.pptx','35-markdown.md']:
        open_kb(pg,[C+f]); pg.wait_for_timeout(5000)
    print(errs)
    br.close()
