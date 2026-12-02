"""Ctrl+Shift+S in the web build, end to end (PB-04).

Against a running preview: opens a PDF, presses Ctrl+Shift+S, checks that the Save as menu opens, picks PDF, and
checks that exactly one download happens (a readable .pdf), that nothing else is written (no second download, no
browser save-file or folder picker), and that the opened file on disk is unchanged. Prints one JSON line; exit code 0
when every check passes.

    npm run build && npx vite preview --port 4207 --strictPort
    python3 tools/e2e/web/save_as_keys.py [--url http://localhost:4207/] --pdf path/to/file.pdf [--out dir]
"""
import argparse, hashlib, json, os, sys, tempfile, time
from playwright.sync_api import sync_playwright

# counts the browser's own ways to write a file other than a download (File System Access pickers)
WATCH = """
window.__writes = [];
for (const k of ['showSaveFilePicker', 'showDirectoryPicker']) {
  if (k in window) window[k] = (...a) => { window.__writes.push(k); return Promise.reject(new DOMException('blocked by test', 'AbortError')); };
}
"""


def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://localhost:4207/')
    ap.add_argument('--pdf', required=True, help='a PDF to open (a copy is safest; the script checks it is unchanged)')
    ap.add_argument('--out', default=tempfile.mkdtemp(prefix='pb-saveas-'))
    ap.add_argument('--where', choices=['edit', 'reader'], default='edit',
                    help='edit: in Edit, whose ribbon has the Save as menu (default); reader: in the reader, which has no '
                         'Save as button on screen, so the key falls back to Save as itself (a .pdf download, no menu)')
    ap.add_argument('--headed', action='store_true')
    a = ap.parse_args()
    pdf = os.path.abspath(a.pdf)
    before = sha(pdf)
    r = {'pdf': os.path.basename(pdf), 'checks': {}}
    with sync_playwright() as p:
        br = p.chromium.launch(headless=not a.headed)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        ctx.add_init_script(WATCH)
        pg = ctx.new_page()
        errors, downloads = [], []
        pg.on('pageerror', lambda e: errors.append(str(e)[:200]))

        def got(d):
            path = os.path.join(a.out, d.suggested_filename)
            d.save_as(path)
            downloads.append(path)
        pg.on('download', got)
        pg.goto(a.url)
        pg.wait_for_timeout(2500)
        # open the PDF the way a person does: Ctrl+O and the file chooser
        # (the first key press can come before the page listens for keys: tried again)
        for attempt in range(3):
            try:
                with pg.expect_file_chooser(timeout=8000) as fc:
                    pg.keyboard.press('Control+o')
                break
            except Exception:
                if attempt == 2:
                    raise
                pg.wait_for_timeout(2000)
        fc.value.set_files([pdf])
        pg.locator('.page[data-i]').first.wait_for(timeout=20000)
        pg.wait_for_timeout(1500)
        if a.where == 'edit':
            pg.get_by_role('button', name='Edit', exact=True).first.click()
            pg.locator('[data-pop="saveas"]').first.wait_for(state='visible', timeout=15000)
            pg.wait_for_timeout(1000)
        r['where'] = a.where

        pg.keyboard.press('Control+Shift+S')
        menu = pg.locator('.menu.newmenu [data-k="pdf"], .pop .pitem[data-v="pdf"], .pitem[data-v="pdf"]').first
        try:
            menu.wait_for(state='visible', timeout=5000)
            r['checks']['menu_opened'] = True
        except Exception:
            r['checks']['menu_opened'] = False
        if a.where == 'reader':
            # no Save as menu on screen: the key is Save as itself, a download of the PDF, never a menu
            r['checks']['no_menu_in_reader'] = not r['checks'].pop('menu_opened')
            pg.wait_for_timeout(4000)
        else:
            r['checks']['no_download_before_pick'] = len(downloads) == 0
        if a.where == 'edit' and r['checks'].get('menu_opened'):
            with pg.expect_download(timeout=30000):
                menu.click()
            pg.wait_for_timeout(3000)  # time for any second file to appear
        r['downloads'] = [os.path.basename(d) for d in downloads]
        r['checks']['one_download'] = len(downloads) == 1
        ok_pdf = False
        if downloads:
            head = open(downloads[0], 'rb').read(5)
            ok_pdf = downloads[0].lower().endswith('.pdf') and head == b'%PDF-' and os.path.getsize(downloads[0]) > 100
        r['checks']['download_is_pdf'] = ok_pdf
        r['other_writes'] = pg.evaluate('window.__writes')
        r['checks']['no_other_writes'] = not r['other_writes']
        r['checks']['original_unchanged'] = sha(pdf) == before
        r['checks']['no_page_errors'] = not errors
        r['errors'] = errors
        br.close()
    r['ok'] = all(r['checks'].values())
    print(json.dumps(r))
    sys.exit(0 if r['ok'] else 1)


if __name__ == '__main__':
    main()
