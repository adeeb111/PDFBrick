// All tools on a phone: every tool of the PC's ribbon as a list to tap, a part at a time (Home, Insert, Table...), with
// its picture, its name and a short line. Each row presses the ribbon's own button, so nothing is made twice.
import { esc } from '../app/dom';
import { t } from '../i18n/i18n';
import { sheet } from './shell';

export interface Part { id: string; label: string; from: HTMLElement[] }
/** Tools (and parts, as `part:make`) an edition of PDFBrick does not have (pi/): never listed. */
export const leftOut = new Set<string>();
type Tool = { el: HTMLElement; icon: string; name: string; hint: string };

/** A button's name and what it does: the words on it, else its tooltip up to the colon or the shortcut. */
export function toolWords(shown: string, tip: string): { name: string; hint: string } {
  const plain = tip.replace(/\s*\((?:Ctrl|Alt|Shift|F\d)[^)]*\)+\s*$/i, '').trim(), at = /[:：]\s*/.exec(plain);
  const name = shown.trim() || (at ? plain.slice(0, at.index) : plain).trim(), rest = shown.trim() ? plain.toLowerCase().startsWith(`${name.toLowerCase()}:`) ? plain.slice(name.length + 1).trim() : plain : at ? plain.slice(at.index + at[0].length) : '';
  const same = (x: string) => x.replace(/(…|\.\.\.)$/, '').toLowerCase();
  return { name, hint: same(rest) === same(name) ? '' : rest.charAt(0).toUpperCase() + rest.slice(1) };
}

function toolsOf(groups: HTMLElement[], skip: Set<string>): Tool[] {
  const out: Tool[] = [], seen = new Set<string>();
  for (const g of groups) for (const el of g.querySelectorAll<HTMLElement>('button, select, input[type="color"]')) {
    const d = el.dataset, key = d.cmd ?? d.pop ?? d.c ?? (d.ai ? `ai:${d.ai}` : '');
    if (!key || el.hidden || el.closest('.wribbon.deck .doconly') || skip.has(key) || leftOut.has(key) || seen.has(key) || (el as HTMLButtonElement).disabled) continue;
    seen.add(key);
    const face = el.cloneNode(true) as HTMLElement, tip = el.title || el.getAttribute('aria-label') || el.closest<HTMLElement>('label[title]')?.title || '';
    const pic = face.querySelector('svg')?.outerHTML ?? (el.matches('button') ? face.querySelector('.glyph')?.outerHTML : '') ?? '';
    face.querySelectorAll('svg, .glyph, [data-v]').forEach(x => x.remove());
    const w = toolWords(el.matches('button') ? face.textContent ?? '' : '', tip);
    if (w.name) out.push({ el, icon: pic, ...w });
  }
  return out;
}

/** Shows the list; `press` is given the ribbon's own button for the row tapped, once the list has gone. */
export function allTools(parts: Part[], skip: string[], press: (el: HTMLElement) => void) {
  const no = new Set(skip), all = parts.filter(p => !leftOut.has(`part:${p.id}`)).map(p => ({ ...p, tools: toolsOf(p.from, no) })).filter(p => p.tools.length);
  if (!all.length) return;
  sheet(t('All tools'), `<div class="at-parts" role="tablist">${all.map((p, i) => `<button role="tab" class="press" data-part="${i}">${esc(p.label)}</button>`).join('')}</div><div class="mb-scroll at-list"></div>`, (s, close) => {
    const list = s.querySelector<HTMLElement>('.at-list')!; let on = 0;
    s.classList.add('at-sheet');
    const show = (i: number) => {
      on = i; s.querySelectorAll<HTMLElement>('[data-part]').forEach(b => b.setAttribute('aria-selected', String(Number(b.dataset.part) === i)));
      list.innerHTML = all[i].tools.map((x, k) => {
        const words = `<span class="at-ic" aria-hidden="true">${x.icon}</span><span><b>${esc(x.name)}</b>${x.hint ? `<small>${esc(x.hint)}</small>` : ''}</span>`;
        return x.el.matches('button') ? `<button class="mb-row press" data-tool="${k}"${x.el.getAttribute('aria-pressed') === 'true' ? ' aria-pressed="true"' : ''}>${words}</button>` : `<label class="mb-row" data-own="${k}">${words}</label>`;
      }).join('');
      /* (a list or a colour to choose: the same choices, here) */
      list.querySelectorAll<HTMLElement>('[data-own]').forEach(r => {
        const real = all[i].tools[Number(r.dataset.own)].el as HTMLSelectElement | HTMLInputElement, c = real.cloneNode(true) as typeof real;
        c.removeAttribute('data-c'); c.value = real.value; r.append(c);
        c.addEventListener('change', () => { real.value = c.value; real.dispatchEvent(new Event('change', { bubbles: true })); });
      });
      list.scrollTop = 0;
    };
    show(0);
    s.addEventListener('click', e => {
      const p = (e.target as Element).closest<HTMLElement>('[data-part]')?.dataset.part, k = (e.target as Element).closest<HTMLElement>('[data-tool]')?.dataset.tool;
      if (p) show(Number(p));
      if (k) { const el = all[on].tools[Number(k)].el; close(); press(el); }
    });
  });
}
