// @vitest-environment happy-dom
// Web Studio sites: pages from layouts with one main heading each, the menu kept in step on every page, readable
// looks, links followed when a page is renamed, and the preview made whole.
import { describe, it, expect } from 'vitest';
import { newSite, syncMenus, pagesOf, textOf, put, fileName, relink, standalone, titleOf } from '../src/web/site';
import { lookCss, lookOf, withLook, readable, contrast, rgbOf, LOOK } from '../src/web/sections';

const t = (s: string) => s;
describe('Web Studio sites', () => {
  it('makes a site whose pages each have one main heading and a menu listing every page', () => {
    const s = newSite('Maple', ['home', 'about', 'contact', 'prices'], t);
    expect(pagesOf(s)).toEqual(['index.html', 'about.html', 'contact.html', 'prices.html']);
    for (const p of pagesOf(s)) {
      const html = textOf(s, p)!;
      expect(html.match(/<h1\b/g)?.length, p).toBe(1);
      expect(html).toContain('<link rel="stylesheet" href="style.css">');
      expect(html.match(/aria-current="page"/g)?.length).toBe(1);
      expect(html).toMatch(new RegExp(`<a href="${p}" aria-current="page">`));
      for (const q of pagesOf(s)) expect(html).toContain(`href="${q}"`);
    }
    /* "Prices" is said once on the prices page */
    expect(textOf(s, 'prices.html')!.match(/>Prices</g)?.length).toBe(2);
  });

  it('keeps the menus in step and changes nothing else when a page comes or goes', () => {
    const s = newSite('Maple', ['home', 'about'], t);
    const before = textOf(s, 'about.html')!;
    put(s, 'team.html', textOf(s, 'about.html')!.replace(/<title>[^<]*<\/title>/, '<title>Team — Maple</title>'));
    syncMenus(s);
    const after = textOf(s, 'about.html')!;
    expect(after).toContain('<a href="team.html">Team</a>');
    expect(after.replace(/<nav[\s\S]*?<\/nav>/, '')).toBe(before.replace(/<nav[\s\S]*?<\/nav>/, ''));
    s.files.delete('team.html'); syncMenus(s);
    expect(textOf(s, 'about.html')).toBe(before);
    expect(fileName(s, 'About')).toBe('about-2.html');
    expect(fileName(s, 'Ça va? Équipe')).toBe('ca-va-equipe.html');
    expect(titleOf('<title>Our team — Maple</title>', 'x.html')).toBe('Our team');
  });

  it('follows links when a page is renamed', () => {
    const s = newSite('Maple', ['home', 'contact'], t);
    relink(s, 'contact.html', 'reach-us.html');
    expect(textOf(s, 'index.html')).toContain('href="reach-us.html"');
    expect(textOf(s, 'index.html')).not.toContain('href="contact.html"');
  });

  it('makes every look readable and reads it back', () => {
    const l = { ...LOOK, accent: '#ffe600', text: '#cccccc', bg: '#ffffff' };
    const css = lookCss(l), v = (k: string) => new RegExp(`--site-${k}: (#[0-9a-f]{6})`).exec(css)![1];
    expect(contrast(rgbOf(v('text'))!, rgbOf(v('bg'))!)).toBeGreaterThanOrEqual(7);
    expect(contrast(rgbOf(v('muted'))!, rgbOf(v('surface'))!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgbOf(v('accent'))!, rgbOf(v('bg'))!)).toBeGreaterThanOrEqual(3);
    expect(contrast(rgbOf(v('on-accent'))!, rgbOf(v('accent'))!)).toBeGreaterThanOrEqual(4.5);
    const back = lookOf(withLook('body{}', { ...LOOK, font: 'serif', radius: 4 }));
    expect([back.font, back.radius]).toEqual(['serif', 4]);
    expect(readable('#777777', '#000000', 4.5)).toBe('#777777');
  });

  it('makes a page whole for the preview, with links between pages handed to it', () => {
    const s = newSite('Maple', ['home'], t);
    s.files.set('img/a.png', new Uint8Array([137, 80, 78, 71]));
    put(s, 'index.html', textOf(s, 'index.html')!.replace('</body>', '<img src="img/a.png" alt=""></body>'));
    const out = standalone(s, 'index.html');
    expect(out).not.toContain('href="style.css"');
    expect(out).toContain('--site-accent');
    expect(out).toContain('src="data:image/png;base64,');
    expect(out).toContain('pbPage');
  });
});
