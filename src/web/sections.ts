// Web Studio's site look and its sections. A site's look is a handful of values (colours, type, corners, spacing) kept
// once in its style sheet and used by every page; each section is plain HTML with classes, and its CSS reads those
// values, with fallbacks so a section also looks right dropped into a page that has none. Good choices are made here
// so a new page starts well: text that is easy to read (a clear scale, lines of a comfortable length, colours with
// enough contrast), targets big enough for a finger, keyboard focus that shows, one spacing scale, and movement that
// is quick, moves only position and fading, and stops when the PC asks for less motion.

/** A site's look. Colours as #rrggbb. */
export interface Look { accent: string; text: string; bg: string; font: 'system' | 'serif' | 'rounded' | 'mono'; radius: number; space: number }
export const LOOK: Look = { accent: '#2457c5', text: '#1d1d1f', bg: '#ffffff', font: 'system', radius: 12, space: 8 };

const FONTS: Record<Look['font'], string> = {
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  serif: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, Nunito, system-ui, sans-serif',
  mono: 'ui-monospace, "Cascadia Code", "SF Mono", Menlo, Consolas, monospace',
};

// ---------------------------------------------------------------- colour arithmetic (also used by the design check)
export function rgbOf(c: string): [number, number, number] | null {
  const s = c.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})[0-9a-f]?$/.exec(s); if (m) return [...m[1]].map(x => parseInt(x + x, 16)) as [number, number, number];
  m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(s); if (m) return [0, 2, 4].map(i => parseInt(m![1].slice(i, i + 2), 16)) as [number, number, number];
  m = /^rgba?\(\s*([\d.]+%?)[,\s]+([\d.]+%?)[,\s]+([\d.]+%?)/.exec(s); if (m) return m.slice(1, 4).map(v => (v.endsWith('%') ? parseFloat(v) * 2.55 : Number(v))) as [number, number, number];
  return null;
}
const lum = ([r, g, b]: [number, number, number]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
/** WCAG contrast ratio of two colours (1 to 21). */
export function contrast(a: [number, number, number], b: [number, number, number]) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
const hex = (c: [number, number, number]) => `#${c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: [number, number, number], b: [number, number, number], t: number) => a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];
/** The colour moved towards black or white (whichever reads on `bg`) until it has `want` contrast with it. */
export function readable(fg: string, bg: string, want = 4.5): string {
  const f = rgbOf(fg), b = rgbOf(bg); if (!f || !b) return fg;
  if (contrast(f, b) >= want) return fg;
  const to: [number, number, number] = lum(b) > 0.4 ? [0, 0, 0] : [255, 255, 255];
  for (let t = 0.05; t <= 1; t += 0.05) { const c = mix(f, to, t); if (contrast(c, b) >= want) return hex(c); }
  return hex(to);
}
/** Text to put on a colour: white or near-black, whichever reads better. */
export const onColour = (bg: string) => { const b = rgbOf(bg); return b && contrast([255, 255, 255], b) >= contrast([29, 29, 31], b) ? '#ffffff' : '#1d1d1f'; };

/** The look as the custom properties at the top of the site's style sheet (marked, so it can be found and changed). */
export function lookCss(l: Look): string {
  const bg = rgbOf(l.bg) ?? [255, 255, 255], dark = lum(bg) < 0.4;
  const text = readable(l.text, l.bg, 7);
  const line = hex(mix(bg, rgbOf(text)!, dark ? 0.2 : 0.11)), surface = hex(mix(bg, rgbOf(text)!, dark ? 0.08 : 0.035));
  /* quieter text reads on the page and on the tinted bands and cards alike */
  const muted = readable(readable(hex(mix(rgbOf(text)!, bg, 0.38)), l.bg, 4.6), surface, 4.6);
  /* links are reading text: the accent made darker (or lighter) where it is too faint for that */
  const accent = readable(l.accent, l.bg, 3), link = readable(readable(accent, l.bg, 4.6), surface, 4.6), s = Math.max(4, Math.min(12, Math.round(l.space)));
  return `/* site-look: start (Web Studio keeps the site's look here) */
:root {
  --site-accent: ${accent};
  --site-on-accent: ${onColour(accent)};
  --site-link: ${link};
  --site-text: ${text};
  --site-muted: ${muted};
  --site-bg: ${hex(bg)};
  --site-surface: ${surface};
  --site-line: ${line};
  --site-font: ${FONTS[l.font]};
  --site-radius: ${Math.max(0, Math.min(28, Math.round(l.radius)))}px;
  --site-space: ${s}px;
}
/* site-look: end */`;
}
/** The look a style sheet has, read back from its marked block (or the default). */
export function lookOf(css: string): Look {
  const v = (k: string) => new RegExp(`--site-${k}:\\s*([^;]+);`).exec(css)?.[1].trim();
  const font = (Object.entries(FONTS).find(([, f]) => f === v('font'))?.[0] ?? 'system') as Look['font'];
  /* (0 is a choice: square corners) */
  const px = (k: string, or: number) => { const n = parseInt(v(k) ?? '', 10); return Number.isFinite(n) ? n : or; };
  /* (a site made before the look was written out keeps the accent its styles fall back to) */
  const accent = v('accent') ?? /var\(--site-accent,\s*(#[0-9a-f]{6})\)/i.exec(css)?.[1] ?? LOOK.accent;
  return { accent, text: v('text') ?? LOOK.text, bg: v('bg') ?? LOOK.bg, font, radius: px('radius', LOOK.radius), space: px('space', LOOK.space) };
}
/** The style sheet with its look block put in (or replaced). */
export const withLook = (css: string, l: Look) => /\/\* site-look: start[\s\S]*?site-look: end \*\//.test(css) ? css.replace(/\/\* site-look: start[\s\S]*?site-look: end \*\//, lookCss(l)) : `${lookCss(l)}\n${css}`;

// ---------------------------------------------------------------- the base every site page starts from
/* each value reads the look, with the default after it, so a section stays right in a page without the look */
const V = (k: string, d: string) => `var(--site-${k}, ${d})`;
const SP = (n: number) => `calc(${V('space', '8px')} * ${n})`;
export const BASE_CSS = `*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; font-family: ${V('font', 'system-ui, sans-serif')}; font-size: 1.0625rem; line-height: 1.6; color: ${V('text', '#1d1d1f')}; background: ${V('bg', '#fff')}; text-rendering: optimizeLegibility; }
h1, h2, h3 { line-height: 1.15; letter-spacing: -0.015em; text-wrap: balance; margin: 0 0 ${SP(2)}; }
h1 { font-size: clamp(2.1rem, 1.4rem + 3vw, 3.4rem); }
h2 { font-size: clamp(1.6rem, 1.2rem + 1.6vw, 2.3rem); }
h3 { font-size: 1.25rem; }
p { margin: 0 0 ${SP(2)}; max-width: 68ch; text-wrap: pretty; }
a { color: var(--site-link, ${V('accent', '#2457c5')}); text-underline-offset: 0.18em; }
img { max-width: 100%; height: auto; display: block; }
::selection { background: color-mix(in srgb, ${V('accent', '#2457c5')} 22%, transparent); }
:focus-visible { outline: 2px solid ${V('accent', '#2457c5')}; outline-offset: 3px; border-radius: 4px; }
.site-wrap { max-width: 1120px; margin: 0 auto; padding: 0 ${SP(3)}; }
.site-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: ${SP(1)} ${SP(2)}; min-height: 64px; padding-block: ${SP(1)}; }
.site-brand { display: inline-flex; align-items: center; min-height: 44px; font-weight: 700; font-size: 1.125rem; color: inherit; text-decoration: none; white-space: nowrap; }
.site-menu { display: flex; flex-wrap: wrap; gap: ${SP(0.5)}; }
.site-menu a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 ${SP(1.5)}; border-radius: ${V('radius', '12px')}; color: inherit; text-decoration: none; }
.site-menu a[aria-current="page"] { color: var(--site-link, ${V('accent', '#2457c5')}); font-weight: 600; }
.site-button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 ${SP(2.5)}; border-radius: ${V('radius', '12px')}; background: ${V('accent', '#2457c5')}; color: ${V('on-accent', '#fff')}; font-weight: 600; text-decoration: none; border: 1px solid transparent; transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1); }
.site-button.quiet { background: transparent; color: inherit; border-color: ${V('line', '#e5e5ea')}; }
.site-button:active { transform: scale(0.97); }
.site-section { padding: ${SP(10)} 0; }
.site-title { padding: ${SP(8)} 0 0; }
.site-title h1 { margin: 0; }
.site-muted { color: ${V('muted', '#6e6e73')}; }
.site-footer { padding: ${SP(4)} 0; color: ${V('muted', '#6e6e73')}; font-size: 0.9375rem; border-top: 1px solid ${V('line', '#e5e5ea')}; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; } }`;

// ---------------------------------------------------------------- sections
export interface Section { id: string; label: string; icon: string; html: string; css: string }
/** The sections, in the words of the language chosen (`t`); `name` the site's name. */
export function sections(t: (s: string) => string, name = 'Northwind'): Section[] {
  const s = (id: string, label: string, icon: string, html: string, css = '') => ({ id, label, icon, html, css });
  return [
    s('header', t('Header and menu'), '<path d="M3 6h18M3 12h6M14 12h7"/>', `<header class="site-wrap site-header"><a class="site-brand" href="index.html">${name}</a><nav class="site-menu" data-site-menu aria-label="${t('Pages')}"><a href="index.html" aria-current="page">${t('Home')}</a></nav></header>`),
    s('hero', t('Big opening'), '<rect x="3" y="4" width="18" height="10" rx="1"/><path d="M7 18h10"/>', `<section class="site-section site-hero"><div class="site-wrap"><h1>${t('Say what you do, in one line.')}</h1><p class="site-lead site-muted">${t('One or two sentences on who it is for and why it helps. Keep it short.')}</p><div class="site-actions"><a class="site-button" href="contact.html">${t('Get in touch')}</a><a class="site-button quiet" href="#more">${t('Learn more')}</a></div></div></section>`,
      `.site-hero { padding-top: ${SP(12)}; } .site-lead { font-size: 1.25rem; } .site-actions { display: flex; flex-wrap: wrap; gap: ${SP(1.5)}; margin-top: ${SP(4)}; }`),
    s('features', t('Three features'), '<rect x="3" y="5" width="5" height="14" rx="1"/><rect x="10" y="5" width="5" height="14" rx="1"/><rect x="17" y="5" width="4" height="14" rx="1"/>', `<section class="site-section" id="more"><div class="site-wrap"><h2>${t('Why people choose us')}</h2><div class="site-grid3">${[[t('Simple'), t('Explain the first thing people get.')], [t('Quick'), t('Explain the second thing.')], [t('Yours'), t('Explain the third thing.')]].map(([h, p]) => `<div class="site-card"><h3>${h}</h3><p class="site-muted">${p}</p></div>`).join('')}</div></div></section>`,
      `.site-grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: ${SP(3)}; } .site-card { padding: ${SP(3)}; border: 1px solid ${V('line', '#e5e5ea')}; border-radius: ${V('radius', '12px')}; background: ${V('bg', '#fff')}; } .site-card p { margin: 0; }`),
    s('pricing', t('Prices'), '<path d="M12 3v18M16 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H8"/>', `<section class="site-section site-band"><div class="site-wrap"><h2>${t('Prices')}</h2><div class="site-grid3">${[[t('Starter'), '$0', t('For trying it out')], [t('Plus'), '$9', t('For regular use')], [t('Team'), '$29', t('For a few people together')]].map(([h, p, d], i) => `<div class="site-card${i === 1 ? ' site-pick' : ''}"><h3>${h}</h3><p class="site-price">${p}<span class="site-muted"> ${t('a month')}</span></p><p class="site-muted">${d}</p><a class="site-button${i === 1 ? '' : ' quiet'}" href="contact.html">${t('Choose')}</a></div>`).join('')}</div></div></section>`,
      `.site-band { background: ${V('surface', '#f5f5f7')}; } .site-price { font-size: 2rem; font-weight: 700; margin: ${SP(1)} 0; } .site-price span { font-size: 1rem; font-weight: 400; } .site-pick { border: 2px solid ${V('accent', '#2457c5')}; }`),
    s('quotes', t('What people say'), '<path d="M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6"/>', `<section class="site-section"><div class="site-wrap"><h2>${t('What people say')}</h2><div class="site-grid3">${[1, 2].map(() => `<figure class="site-quote"><blockquote>${t('Write what someone really said about you, with their permission.')}</blockquote><figcaption class="site-muted">${t('Their name, their role')}</figcaption></figure>`).join('')}</div></div></section>`,
      `.site-quote { margin: 0; padding: ${SP(3)}; border-radius: ${V('radius', '12px')}; background: ${V('surface', '#f5f5f7')}; } .site-quote blockquote { margin: 0 0 ${SP(2)}; font-size: 1.125rem; }`),
    s('faq', t('Questions and answers'), '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>', `<section class="site-section"><div class="site-wrap site-narrow"><h2>${t('Questions and answers')}</h2>${[1, 2, 3].map(i => `<details class="site-faq"><summary>${t('A question people ask')} ${i}</summary><p>${t('A short, plain answer.')}</p></details>`).join('')}</div></section>`,
      `.site-narrow { max-width: 760px; } .site-faq { border-bottom: 1px solid ${V('line', '#e5e5ea')}; } .site-faq summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 600; padding: ${SP(1.5)} 0; } .site-faq p { margin: 0 0 ${SP(2)}; }`),
    s('team', t('Team'), '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 19c1-3 3-4 5-4s4 1 5 4M11 19c1-3 3-4 5-4s4 1 5 4"/>', `<section class="site-section"><div class="site-wrap"><h2>${t('The people')}</h2><div class="site-grid3">${[1, 2, 3].map(() => `<div class="site-person"><div class="site-face" role="img" aria-label="${t('Photo')}"></div><h3>${t('Name')}</h3><p class="site-muted">${t('What they do')}</p></div>`).join('')}</div></div></section>`,
      `.site-face { aspect-ratio: 1; border-radius: ${V('radius', '12px')}; background: ${V('surface', '#f5f5f7')}; margin-bottom: ${SP(2)}; } .site-person h3 { margin-bottom: ${SP(0.5)}; }`),
    s('contact', t('Contact form'), '<rect x="4" y="4" width="16" height="4" rx="1"/><rect x="4" y="10" width="16" height="4" rx="1"/><rect x="4" y="16" width="8" height="4" rx="1"/>', `<section class="site-section"><div class="site-wrap site-narrow"><h2>${t('Get in touch')}</h2><p class="site-muted">${t('Say how soon you answer.')}</p><form class="site-form" action="#" method="post"><label>${t('Name')}<input name="name" autocomplete="name" required></label><label>${t('Email')}<input name="email" type="email" autocomplete="email" required></label><label>${t('Message')}<textarea name="message" rows="5" required></textarea></label><button class="site-button" type="submit">${t('Send')}</button></form></div></section>`,
      `.site-form { display: grid; gap: ${SP(2)}; } .site-form label { display: grid; gap: ${SP(0.75)}; font-weight: 600; } .site-form input, .site-form textarea { font: inherit; min-height: 44px; padding: ${SP(1.25)} ${SP(1.5)}; border: 1px solid ${V('line', '#d1d1d6')}; border-radius: ${V('radius', '12px')}; background: ${V('bg', '#fff')}; color: inherit; } .site-form button { justify-self: start; cursor: pointer; }`),
    s('footer', t('Footer'), '<path d="M3 18h18M3 14h10"/>', `<footer class="site-footer"><div class="site-wrap">© ${new Date().getFullYear()} ${name}</div></footer>`),
  ];
}

/** The CSS all sections need, once each (in a site it goes into the style sheet; a page alone keeps it itself). */
export const sectionsCss = (t: (s: string) => string) => sections(t).map(s => s.css).filter(Boolean).join('\n');

/** The layouts a new page can start from: sections in order. */
export const LAYOUTS = (t: (s: string) => string): { id: string; name: string; what: string; sections: string[]; title: string; file: string }[] => [
  { id: 'home', name: t('Home'), what: t('An opening, features, what people say'), sections: ['header', 'hero', 'features', 'quotes', 'footer'], title: t('Home'), file: 'index.html' },
  { id: 'about', name: t('About and team'), what: t('Who you are and the people'), sections: ['header', 'hero', 'team', 'faq', 'footer'], title: t('About'), file: 'about.html' },
  { id: 'contact', name: t('Contact with form'), what: t('A form and how to reach you'), sections: ['header', 'contact', 'footer'], title: t('Contact'), file: 'contact.html' },
  { id: 'prices', name: t('Prices'), what: t('Plans and questions'), sections: ['header', 'pricing', 'faq', 'footer'], title: t('Prices'), file: 'prices.html' },
  { id: 'blank', name: t('Blank page'), what: t('A header and a footer'), sections: ['header', 'footer'], title: t('New page'), file: 'page.html' },
];
