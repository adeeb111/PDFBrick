// The start page on a Raspberry Pi: a new document, a new sheet, a file to open, and what was worked on last.
import { icons } from '../src/ui/icons';
import { THEME_ICON } from '../src/app/solo';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const DOC = svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'), GRID = svg('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 10h16M4 15h16M10 4v16"/>'), FOLDER = svg('<path d="M3 6h6l2 2h10v11H3z"/>');

/** `rows`: Recent, as the phone's start page draws it. */
export const home = (rows: string) => `<header class="mb-top"><b class="mb-brand">${icons.logo}PDFBrick</b><button class="mb-icon mb-theme press" data-m="theme" aria-label="Light or dark">${THEME_ICON}</button></header>
  <main class="mb-home pi-home">
    <section class="pi-go">
      <button class="pi-new press" data-make="write"><span class="pi-doc">${DOC}</span><b>Word</b><small>New document</small></button>
      <button class="pi-new press" data-make="sheets"><span class="pi-grid">${GRID}</span><b>Excel</b><small>New sheet</small></button>
      <button class="pi-open press" data-pi="open">${FOLDER}<b>Open a file</b></button>
    </section>
    <section class="pi-last"><h2>Recent</h2>${rows ? `<div class="mb-list">${rows}</div>` : '<p class="mb-none">What you write is kept here by itself.</p>'}</section>
  </main>`;
