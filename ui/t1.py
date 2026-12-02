from h import *
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(); msgs=[]
    pg.on('console', lambda m: msgs.append(m.text[:80]))
    pg.goto(URL); pg.wait_for_timeout(1500)
    for name, js in [('domparser', "new DOMParser().parseFromString('<body><img src=x onerror=alert(4)></body>','text/html'); 1"),
                     ('template', "{const t=document.createElement('template'); t.innerHTML='<img src=x onerror=alert(4)>'; 1}"),
                     ('impl', "{const d=document.implementation.createHTMLDocument(''); d.body.innerHTML='<img src=x onerror=alert(4)>'; 1}")]:
        msgs.clear(); pg.evaluate(js); pg.wait_for_timeout(500); print(name, msgs)
    br.close()
