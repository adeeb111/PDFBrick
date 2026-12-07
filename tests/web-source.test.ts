// @vitest-environment happy-dom
// Web Studio: saving a page changes only what was changed; the rest of the file stays exactly as written.
import { describe, it, expect } from 'vitest';
import { prepare, rebuild, withoutNumbers } from '../src/web/source';

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Shop</title>
  <style>
    .lead { font-size: 20px; }
  </style>
</head>
<body>
  <!-- the top of the page -->
  <header class='top'>
    <h1 id=title>Hello   <b>world</b></h1>
    <p class="lead" onclick="track()">Fresh &amp; local&nbsp;bread</p>
  </header>
  <script>window.x = 1 < 2;</script>
  <ul>
    <li>One</li>
    <li>Two</li>
  </ul>
</body>
</html>
`;
const body = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
const edit = (html: string, fn: (b: HTMLElement) => void) => { const b = body(html); fn(b); return b; };

describe('Web Studio source', () => {
  it('writes the page back unchanged when nothing changed, and keeps scripts and handlers out of the editor', () => {
    const p = prepare(PAGE);
    expect(p.html).not.toMatch(/<script|onclick|track/);
    expect(p.html).toContain('data-pb-keep="0"');
    expect(p.css).toContain('.lead');
    expect(rebuild(p.original, body(p.html), { managed: null })).toBe(PAGE);
  });

  it('changes only the paragraph that was edited', () => {
    const p = prepare(PAGE);
    const out = rebuild(p.original, edit(p.html, b => { b.querySelector('p')!.textContent = 'Fresh bread daily'; }), { managed: null });
    expect(out).toBe(PAGE.replace('Fresh &amp; local&nbsp;bread', 'Fresh bread daily'));
  });

  it('writes a changed tag again, with the page’s own handler put back', () => {
    const p = prepare(PAGE);
    const out = rebuild(p.original, edit(p.html, b => { b.querySelector('p')!.className = 'lead big'; }), { managed: null });
    expect(out).toContain('<p class="lead big" onclick="track()">Fresh &amp; local&nbsp;bread</p>');
    expect(out.replace(/<p class="lead big"[^>]*>/, '')).toBe(PAGE.replace(/<p class="lead"[^>]*>/, ''));
  });

  it('adds and takes away elements, keeping the rest and its spacing', () => {
    const p = prepare(PAGE);
    const out = rebuild(p.original, edit(p.html, b => {
      const ul = b.querySelector('ul')!; ul.querySelectorAll('li')[0].remove();
      const li = b.ownerDocument.createElement('li'); li.textContent = 'Three'; ul.append(li);
    }), { managed: null });
    expect(out).toContain('<ul>\n    <li>Two</li>\n    <li>Three</li>\n  </ul>');
    expect(out).toContain('<!-- the top of the page -->');
    expect(out).toContain('<script>window.x = 1 < 2;</script>');
  });

  it('finds unchanged parts by what they are after the code was edited by hand', () => {
    const p = prepare(PAGE);
    const out = rebuild(p.original, body(withoutNumbers(p.html).replace('Two', 'Deux')), { managed: null });
    expect(out).toContain(`<h1 id=title>Hello   <b>world</b></h1>`);
    expect(out).toContain('Deux');
  });

  it('puts changed CSS in a block of its own, and updates that block next time', () => {
    const p = prepare(PAGE);
    const once = rebuild(p.original, body(p.html), { managed: '.lead{color:red;}' });
    expect(once).toContain('<style data-pdfbrick-studio>\n.lead{color:red;}\n</style>\n</head>');
    const again = prepare(once);
    expect(again.managedCss).toContain('.lead{color:red;}');
    expect(rebuild(again.original, body(again.html), { managed: '.lead{color:blue;}' })).toBe(once.replace('red', 'blue'));
  });

  it('reads a page with no head or body tags', () => {
    const p = prepare('<h1>Hi</h1>\n<p>Text</p>');
    expect(rebuild(p.original, edit(p.html, b => { b.querySelector('p')!.textContent = 'More'; }), { managed: null })).toBe('<h1>Hi</h1>\n<p>More</p>');
  });

  it('keeps the spacing of a moved element, styles in the body, scripts in tables, and text in pre exactly', () => {
    const src = '<body>\n<ul>\n  <li>A</li>\n  <li>B</li>\n  <li>C</li>\n</ul>\n<pre>a  b</pre>\n<style>.a{}</style>\n<p>End</p>\n</body>';
    const p = prepare(src);
    /* (a script in a table stands as a template there: checked in a browser, this test's page reader moves it) */
    expect(prepare('<table><tr><script>x()</script><td>1</td></tr></table>').html).toContain('<template data-pb-keep="0"');
    expect(rebuild(p.original, body(p.html), { managed: null })).toBe(src);
    const moved = rebuild(p.original, edit(p.html, b => { const ul = b.querySelector('ul')!; ul.prepend(ul.querySelectorAll('li')[2]); }), { managed: null });
    expect(moved).toContain('<ul>\n  <li>C</li>\n  <li>A</li>\n  <li>B</li>\n</ul>');
    const pre = rebuild(p.original, edit(p.html, b => { b.querySelector('pre')!.textContent = 'a b'; }), { managed: null });
    expect(pre).toContain('<pre>a b</pre>');
    const css = rebuild(p.original, body(p.html), { managed: null, all: '.b{}' });
    expect(css).toContain('<style>\n.b{}\n</style>\n<p>End</p>\n</body>');
  });

  it('keeps the editor’s own settings and other active attributes out, and writes no duplicate when one is changed', () => {
    const p = prepare('<body><div data-gjs-content="<img src=x onerror=a()>">x</div><a href="javascript:go()" onclick="b()">L</a></body>');
    expect(p.html).not.toMatch(/data-gjs|javascript|onclick/);
    const out = rebuild(p.original, edit(p.html, b => { b.querySelector('a')!.setAttribute('href', 'https://example.com'); }), { managed: null });
    expect(out).toContain('<a href="https://example.com" onclick="b()">L</a>');
    expect(out).toContain('data-gjs-content');
  });

  it('writes nothing for tags the browser made up: a stray </p>, a table body the file never opened', () => {
    for (const PAGE of ['<!DOCTYPE html><html><body>\n<p>a\n<pre>x</pre>\n</p>\n<p>b</p>\n</body></html>', '<html><body><table><tr><td>1</td></tr></table><table><tbody id="rows"></tbody></table></body></html>']) {
      const p = prepare(PAGE);
      expect(rebuild(p.original, body(p.html), { managed: null })).toBe(PAGE);
    }
  });
});
