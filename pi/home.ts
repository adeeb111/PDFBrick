// The start page on a Raspberry Pi: something new, a file to open, and what was worked on last.
import { icons } from '../src/ui/icons';
import { THEME_ICON } from '../src/app/solo';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const DOC = svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'), GRID = svg('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 10h16M4 15h16M10 4v16"/>'), FOLDER = svg('<path d="M3 6h6l2 2h10v11H3z"/>');
const NEW = [
  ['draw', 'Draw', 'By finger', svg('<path d="M4 20l1.200-4.500L16.500 4.200a1.800 1.800 0 0 1 2.600 0l.7.7a1.800 1.800 0 0 1 0 2.600L8.500 18.800z"/><path d="M14.500 6.200l3.300 3.300"/>')],
  ['write', 'Word', 'Document', DOC], ['sheets', 'Excel', 'Sheet', GRID],
  ['slides', 'PowerPoint', 'Slides', svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v3M8 21l4-2 4 2"/>')],
  ['notes', 'Notes', 'Notebook', svg('<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6zM6 3v18M10 8h5M10 12h5"/>')],
  ['scan', 'Scan', 'Photo to PDF', svg('<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16"/>')],
] as const;

/** `rows`: Recent, as the phone's start page draws it. */
export const home = (rows: string) => `<header class="mb-top"><b class="mb-brand">${icons.logo}PDFBrick</b><button class="mb-icon mb-theme press" data-m="theme" aria-label="Light or dark">${THEME_ICON}</button></header>
  <main class="mb-home pi-home">
    <section class="pi-go">
      ${NEW.map(([id, name, what, pic]) => `<button class="pi-new press" ${id === 'scan' ? 'data-pi' : 'data-make'}="${id}"><span>${pic}</span><b>${name}</b><small>${what}</small></button>`).join('')}
      <button class="pi-open press" data-pi="open">${FOLDER}<b>Open a file</b></button>
    </section>
    <section class="pi-last"><h2>Recent</h2>${rows ? `<div class="mb-list">${rows}</div>` : '<p class="mb-none">What you make is kept here by itself.</p>'}</section>
  </main>`;
